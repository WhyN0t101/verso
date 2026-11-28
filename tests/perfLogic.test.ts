import {describe, expect, it} from 'vitest';
import {checkCeilings, elapsed, settleStep} from '../scripts/perfLogic.mjs';

const row = (o: Partial<{books: number; run: number; draws: number; triangles: number; geometries: number; textures: number; idle: boolean; rafPerSec: number}> = {}) => ({books: 50, run: 0, draws: 215, triangles: 24321, geometries: 60, textures: 64, idle: true, rafPerSec: 0, ...o});
const ceilings = {'50': {draws: 215, triangles: 24321, geometries: 60, textures: 64}};

describe('settleStep', () => {
  it('needs two idle readings in a row, and a busy reading starts over', () => {
    let s = settleStep({idle: true, quiet: 0, step: 0});
    expect(s).toEqual({quiet: 1, done: false, giveUp: false});
    s = settleStep({idle: false, quiet: s.quiet, step: 1});
    expect(s.quiet).toBe(0);
    s = settleStep({idle: true, quiet: s.quiet, step: 2});
    s = settleStep({idle: true, quiet: s.quiet, step: 3});
    expect(s.done).toBe(true);
  });

  it('gives up after the step limit, never before', () => {
    expect(settleStep({idle: false, quiet: 0, step: 118, maxSteps: 120}).giveUp).toBe(false);
    expect(settleStep({idle: false, quiet: 0, step: 119, maxSteps: 120}).giveUp).toBe(true);
  });
});

describe('checkCeilings', () => {
  it('passes at the ceilings and fails above them', () => {
    expect(checkCeilings([row()], [50], ceilings)).toEqual([]);
    expect(checkCeilings([row({draws: 216})], [50], ceilings)).toEqual(['50 books: draws 216 (lowest of 1 runs) > 215']);
  });

  it('judges the lowest of the runs, so one high run does not fail', () => {
    expect(checkCeilings([row({draws: 230}), row({run: 1, draws: 215})], [50], ceilings)).toEqual([]);
    expect(checkCeilings([row({draws: 230}), row({run: 1, draws: 220})], [50], ceilings)).toHaveLength(1);
  });

  it('fails when any run is not idle, when a count has no ceilings, and when a count has no readings', () => {
    expect(checkCeilings([row(), row({run: 1, rafPerSec: 0.7})], [50], ceilings)[0]).toMatch(/run 1: idle rAF\/s is 0.7/);
    expect(checkCeilings([row({idle: false})], [50], ceilings)[0]).toMatch(/idle\(\) false/);
    expect(checkCeilings([row({books: 77})], [77], ceilings)[0]).toMatch(/no ceilings/);
    expect(checkCeilings([], [50], ceilings)).toEqual(['50 books: no readings']);
  });
});

describe('elapsed', () => {
  it('formats seconds with one decimal', () => {
    expect(elapsed(1000, 13_540)).toBe('12.5');
  });
});
