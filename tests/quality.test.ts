import {describe, expect, it} from 'vitest';
import {DEGRADE_AFTER, FAST_MS, GAP_MS, LOCK_MS, RECOVER_AFTER, SLOW_MS, createGovernor} from '../src/scene/quality';

/** Feeds `n` frames of `ms` each and returns the last level change, if any. */
function feed(g: ReturnType<typeof createGovernor>, n: number, ms: number, start: number): {changed: number | null; now: number} {
  let changed: number | null = null;
  let now = start;
  for (let i = 0; i < n; i++) {
    now += ms;
    const r = g.frame(ms, now);
    if (r !== null) changed = r;
  }
  return {changed, now};
}

describe('quality governor', () => {
  it('lowers a level after a run of slow frames, not before', () => {
    const g = createGovernor(3);
    expect(feed(g, DEGRADE_AFTER - 1, SLOW_MS + 5, 0).changed).toBeNull();
    expect(feed(g, 1, SLOW_MS + 5, 0).changed).toBe(1);
  });

  it('a single good frame resets the slow run', () => {
    const g = createGovernor(3);
    feed(g, DEGRADE_AFTER - 1, SLOW_MS + 5, 0);
    g.frame(FAST_MS, 1000);
    expect(feed(g, DEGRADE_AFTER - 1, SLOW_MS + 5, 1000).changed).toBeNull();
  });

  it('ignores a gap after a rest', () => {
    const g = createGovernor(3);
    expect(feed(g, DEGRADE_AFTER * 3, GAP_MS + 1, 0).changed).toBeNull();
    expect(g.level()).toBe(0);
  });

  it('never goes past the last level', () => {
    const g = createGovernor(2);
    feed(g, DEGRADE_AFTER * 5, SLOW_MS + 5, 0);
    expect(g.level()).toBe(1);
  });

  it('recovers after a long calm, but not to a level that failed a minute ago', () => {
    const g = createGovernor(3);
    const down = feed(g, DEGRADE_AFTER, SLOW_MS + 5, 0);
    expect(g.level()).toBe(1);
    expect(feed(g, RECOVER_AFTER, FAST_MS, down.now).changed).toBeNull();
    expect(g.level()).toBe(1);
    // After the lock has passed, the same calm raises it again.
    expect(feed(g, RECOVER_AFTER, FAST_MS, down.now + LOCK_MS).changed).toBe(0);
  });

  it('stays at level 0 when disabled', () => {
    const g = createGovernor(3, false);
    feed(g, DEGRADE_AFTER * 3, SLOW_MS + 5, 0);
    expect(g.level()).toBe(0);
  });
});
