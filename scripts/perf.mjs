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
  console.error(`perf.mjs: no result after ${TIMEOUT_MS / 1000} s, giving up`);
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

// Settles the shelf (spine textures arrive over several frames), then reads one non-shadow frame's counts.
const SETTLE = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // The dev build needs a cold Vite transform on a fresh runner: wait for the shelf, not a fixed time.
  for (let i = 0; i < 120 && !window.__verso; i++) await sleep(250);
  const v = window.__verso;
  if (!v) {
    const list = document.body && document.body.classList.contains('list-mode');
    throw new Error(list ? 'window.__verso is missing and the page is in list view: WebGL is not available in this browser (try --software-gl)' : 'window.__verso did not appear within 30 s: the dev build did not start the shelf');
  }
  // Settled means idle on two checks 750 ms apart: models and covers arrive late and wake the loop once, and on slow software GL that can be
  // seconds after the first idle, which would otherwise land inside the idle measurement.
  let quiet = 0;
  for (let i = 0; i < 80 && quiet < 2; i++) { v.frames(500); await sleep(750); quiet = v.idle() ? quiet + 1 : 0; }
  v.frames(5);
  v.benchMs(1);
  const stats = v.stats();
  return {stats, ms: v.benchMs(10), msShadow: v.benchMs(5, true), idle: v.idle(), raf: await v.idleRafPerSec(3000)};
})()`;

const results = [];
for (const n of counts) {
  for (let run = 0; run < runs; run++) {
    await send('Page.navigate', {url: `${base}/?books=${n}`});
    const r = await evaluate(SETTLE);
    if (extra) console.log(`${n} books, ${extra}:`, JSON.stringify(await evaluate(extra)));
    if (shot && run === 0) {
      const data = await evaluate('window.__verso.snapshot()');
      writeFileSync(`${shot}-${n}.png`, Buffer.from(data.split(',')[1], 'base64'));
    }
    results.push({books: n, run, draws: r.stats.calls, triangles: r.stats.triangles, geometries: r.stats.geometries, geometryMB: +(r.stats.geometryBytes / 1048576).toFixed(2), textures: r.stats.textures, ms: +r.ms.toFixed(1), msShadow: +r.msShadow.toFixed(1), idle: r.idle, rafPerSec: r.raf});
  }
}
console.table(results);
stop();
ws.close();

if (check) {
  const ceilings = JSON.parse(readFileSync(new URL('./perf-ceilings.json', import.meta.url), 'utf8'));
  const failures = counts.flatMap((n) => {
    const c = ceilings[String(n)];
    if (!c) return [`${n} books: no ceilings in perf-ceilings.json; add them (a count without ceilings would not be checked)`];
    const rows = results.filter((r) => r.books === n);
    const bad = ['draws', 'triangles', 'geometries', 'textures'].map((k) => [k, Math.min(...rows.map((r) => r[k]))]).filter(([k, v]) => v > c[k]).map(([k, v]) => `${n} books: ${k} ${v} (lowest of ${rows.length} runs) > ${c[k]}`);
    for (const r of rows) if (r.rafPerSec !== 0 || !r.idle) bad.push(`${n} books run ${r.run}: idle rAF/s is ${r.rafPerSec} (idle() ${r.idle}), not 0`);
    return bad;
  });
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
}
process.exit(0);
