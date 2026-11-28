// Pure decisions of scripts/perf.mjs, kept apart so tests/perfLogic.test.ts can run them without a browser.

/** Counts that must not exceed their ceilings. */
export const COUNT_KEYS = ['draws', 'triangles', 'geometries', 'textures'];

/**
 * One step of "wait until the shelf is at rest". The shelf counts as settled after `needed` idle readings in a row: late models and
 * covers wake the loop once, so a single idle reading is not enough. Gives up after `maxSteps` steps.
 * @param {{idle: boolean, quiet: number, step: number, needed?: number, maxSteps?: number}} s
 * @returns {{quiet: number, done: boolean, giveUp: boolean}}
 */
export function settleStep({idle, quiet, step, needed = 2, maxSteps = 120}) {
  const q = idle ? quiet + 1 : 0;
  if (q >= needed) return {quiet: q, done: true, giveUp: false};
  return {quiet: q, done: false, giveUp: step + 1 >= maxSteps};
}

/**
 * Failures of a set of runs against the ceilings. Per book count the lowest reading over the runs is compared (so one noisy high run
 * cannot fail), idle must be 0 in every run, and a count without ceilings fails.
 * @param {{books: number, run: number, draws: number, triangles: number, geometries: number, textures: number, idle: boolean, rafPerSec: number}[]} results
 * @param {number[]} counts
 * @param {Record<string, Record<string, number>>} ceilings
 * @returns {string[]}
 */
export function checkCeilings(results, counts, ceilings) {
  return counts.flatMap((n) => {
    const c = ceilings[String(n)];
    if (!c) return [`${n} books: no ceilings in perf-ceilings.json; add them (a count without ceilings would not be checked)`];
    const rows = results.filter((r) => r.books === n);
    if (!rows.length) return [`${n} books: no readings`];
    const bad = COUNT_KEYS.map((k) => [k, Math.min(...rows.map((r) => r[k]))])
      .filter(([k, v]) => v > c[k])
      .map(([k, v]) => `${n} books: ${k} ${v} (lowest of ${rows.length} runs) > ${c[k]}`);
    for (const r of rows) if (r.rafPerSec !== 0 || !r.idle) bad.push(`${n} books run ${r.run}: idle rAF/s is ${r.rafPerSec} (idle() ${r.idle}), not 0`);
    return bad;
  });
}

/** Seconds since `start`, one decimal, for progress lines. */
export const elapsed = (start, now = Date.now()) => ((now - start) / 1000).toFixed(1);
