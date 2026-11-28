// Loads the dev build in headless Chrome or Edge and prints window.__verso.stats() per book count.
// No dependencies: it speaks the DevTools protocol over the WebSocket built into Node.
//   node scripts/perf.mjs [--url http://localhost:5173] [--books 50,200,500] [--runs 3] [--check] [--browser <path>]
// With --check it also fails (exit 1) when, per book count, the lowest reading over the runs exceeds the ceilings in
// scripts/perf-ceilings.json (the minimum, so one noisy high run cannot fail CI), when idle rAF/s is not 0 in any run, or when a
// book count has no ceilings. --software-gl forces SwiftShader for a machine without a GPU (CI); counts do not depend on the GPU.
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkCeilings, elapsed, settleStep} from './perfLogic.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const base = opt('url', 'http://localhost:5173');
const counts = opt('books', '50,200,500').split(',').map(Number);
const runs = Number(opt('runs', '3'));
const check = args.includes('--check');
// --shot <prefix> saves the canvas of each book count's first run as <prefix>-<books>.png, for side-by-side looks.
const shot = opt('shot', '');
// --eval "<js>" runs an expression in the settled page and prints its result, e.g. "window.__verso.contextCycle()".
const extra = opt('eval', '');
const width = Number(opt('width', '1280'));
const height = Number(opt('height', '800'));
const softwareGl = args.includes('--software-gl');
// --counts-only skips the frame timing (benchMs): CI checks counts and idle, not speed, and timing is what a slow software renderer cannot afford.
const countsOnly = args.includes('--counts-only');
const throttle = Number(opt('throttle', '1'));
/** Seconds one page load may take, settle included; a page over it fails the run and names its phase. */
const PAGE_BUDGET_MS = Number(opt('page-budget', '90')) * 1000;
const FRAMES_PER_STEP = 8;
const SETTLE_SLEEP_MS = 500;
const T0 = Date.now();
/** What the script is doing, for the failure message of a timeout. */
let phase = 'start';
const log = (msg) => console.log(`[${elapsed(T0)}s] ${msg}`);

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
];
const browser = opt('browser', CANDIDATES.find((p) => p && existsSync(p)));
if (!browser) throw new Error('No Chrome or Edge found; pass --browser <path> or set CHROME_PATH');

// Port 0 lets the browser pick a free port, so two runs on one machine never collide; it reports the port in DevToolsActivePort.
const profile = mkdtempSync(join(tmpdir(), 'verso-perf-'));
const proc = spawn(browser, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  `--window-size=${width},${height}`, '--no-first-run', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-timer-throttling',
  // Recent Chrome only falls back to software WebGL when asked; without it a GPU-less runner gets no WebGL and the app shows the list view.
  ...(softwareGl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : []),
  'about:blank',
], {stdio: 'ignore'});
const stop = () => proc.kill();
process.on('exit', stop);
// A hung page or browser must fail the run, not hang the CI job.
const TIMEOUT_MS = Number(opt('timeout', '240')) * 1000;
setTimeout(() => {
  console.error(`perf.mjs: no result after ${TIMEOUT_MS / 1000} s, giving up; last phase: ${phase}`);
  stop();
  process.exit(2);
}, TIMEOUT_MS).unref();

async function connect() {
  for (let i = 0; i < 100; i++) {
    try {
      const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // The browser is still starting (no port file or no page yet).
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Browser did not start');
}

const ws = new WebSocket(await connect());
await new Promise((r) => (ws.onopen = r));
let id = 0;
const waiting = new Map();
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  const p = waiting.get(msg.id);
  if (p) {
    waiting.delete(msg.id);
    msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  waiting.set(++id, {resolve, reject});
  ws.send(JSON.stringify({id, method, params}));
});
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'evaluate failed');
  return r.result.value;
};

await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
// --throttle N slows the page's CPU N times (CDP), to rehearse a small CI runner.
if (throttle > 1) await send('Emulation.setCPUThrottlingRate', {rate: throttle});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs one page's work under its own budget; on overrun the failure names the phase it was in. */
function withBudget(label, work) {
  let timer;
  const over = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} took more than ${PAGE_BUDGET_MS / 1000} s, in phase "${phase}"`)), PAGE_BUDGET_MS);
  });
  return Promise.race([work(), over]).finally(() => clearTimeout(timer));
}

/** One page load: wait for the shelf, settle it, read the counts, then (unless --counts-only) time frames, then sample idle. */
async function measure(n, run) {
  const label = `${n} books run ${run}`;
  phase = `${label}: navigate`;
  log(phase);
  await send('Page.navigate', {url: `${base}/?books=${n}`});

  // The dev build needs a cold Vite transform on a fresh runner: wait for the shelf, not a fixed time.
  phase = `${label}: wait for the shelf`;
  for (let i = 0; !(await evaluate('!!window.__verso')); i++) {
    if (i >= 120) {
      const list = await evaluate("!!document.body && document.body.classList.contains('list-mode')");
      throw new Error(list ? 'window.__verso is missing and the page is in list view: WebGL is not available in this browser (try --software-gl)' : 'window.__verso did not appear within 30 s: the dev build did not start the shelf');
    }
    await sleep(250);
  }
  log(`${label}: shelf is up`);

  // Settled means idle on two checks in a row: late models and covers wake the loop once, and on slow software GL that can land
  // seconds after the first idle, inside the idle measurement. A few frames per step keep each call short on a slow renderer.
  phase = `${label}: settle`;
  let state = {quiet: 0, done: false, giveUp: false};
  for (let step = 0; !state.done; step++) {
    const ran = await evaluate(`window.__verso.frames(${FRAMES_PER_STEP})`);
    await sleep(SETTLE_SLEEP_MS);
    state = settleStep({idle: await evaluate('window.__verso.idle()'), quiet: state.quiet, step});
    if (step % 5 === 0 || state.done) log(`${label}: settle step ${step}, ${ran} frames, quiet ${state.quiet}`);
    if (state.giveUp && !state.done) throw new Error(`${label}: the shelf did not settle after ${step + 1} steps`);
  }

  // benchMs(1) is one plain render, so stats() reads a non-shadow frame (a shadow frame reads about twice the draw calls).
  phase = `${label}: counts`;
  const stats = await evaluate('(() => { const v = window.__verso; v.frames(5); v.benchMs(1); return v.stats(); })()');
  let ms = NaN;
  let msShadow = NaN;
  if (!countsOnly) {
    phase = `${label}: frame timing`;
    ms = await evaluate('window.__verso.benchMs(10)');
    msShadow = await evaluate('window.__verso.benchMs(5, true)');
  }
  phase = `${label}: idle sample`;
  const idle = await evaluate('window.__verso.idle()');
  const raf = await evaluate('window.__verso.idleRafPerSec(3000)');
  if (extra) log(`${label}, ${extra}: ${JSON.stringify(await evaluate(extra))}`);
  if (shot && run === 0) {
    const data = await evaluate('window.__verso.snapshot()');
    writeFileSync(`${shot}-${n}.png`, Buffer.from(data.split(',')[1], 'base64'));
  }
  log(`${label}: done`);
  return {books: n, run, draws: stats.calls, triangles: stats.triangles, geometries: stats.geometries, geometryMB: +(stats.geometryBytes / 1048576).toFixed(2), textures: stats.textures, ms: +ms.toFixed(1), msShadow: +msShadow.toFixed(1), idle, rafPerSec: raf};
}

const results = [];
try {
  for (const n of counts) for (let run = 0; run < runs; run++) results.push(await withBudget(`${n} books run ${run}`, () => measure(n, run)));
} catch (err) {
  console.error(`perf.mjs: ${err instanceof Error ? err.message : err}`);
  stop();
  process.exit(2);
}
console.table(results);
stop();
ws.close();

if (check) {
  const ceilings = JSON.parse(readFileSync(new URL('./perf-ceilings.json', import.meta.url), 'utf8'));
  const failures = checkCeilings(results, counts, ceilings);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
}
process.exit(0);
