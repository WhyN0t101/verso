/**
 * Adaptive quality. One switch: set ADAPTIVE_QUALITY to false and the shelf always draws at level 0, the
 * look it had before this module existed.
 */
export const ADAPTIVE_QUALITY = true;

/** What each level gives up, cumulatively. Level 0 is full quality. */
export interface QualityLevel {
  /** Multiplier on the pixel ratio, never taking it below 1. */
  pixelScale: number;
  /** Shadow map size as a fraction of the tier's size. */
  shadowScale: number;
}
export const LEVELS: readonly QualityLevel[] = [
  {pixelScale: 1, shadowScale: 1},
  {pixelScale: 1, shadowScale: 0.5},
  {pixelScale: 0.75, shadowScale: 0.5},
];

/** A frame interval above this (about 40 fps) while the shelf is moving counts as slow. */
export const SLOW_MS = 25;
/** Consecutive slow frames that lower the quality one level. */
export const DEGRADE_AFTER = 20;
/** Consecutive frames at or under FAST_MS that raise it one level; long, so a brief calm does not flip it back. */
export const RECOVER_AFTER = 600;
export const FAST_MS = 18;
/** Frames further apart than this are a wake-up after a rest, not a measure of speed. */
export const GAP_MS = 100;
/** A level that was left for a worse one within this long of being entered is not returned to. */
export const LOCK_MS = 60_000;

export interface Governor {
  /** Feed the time since the previous drawn frame. Returns the new level when it changed, else null. */
  frame(intervalMs: number, nowMs: number): number | null;
  level(): number;
}

/**
 * Picks a quality level from frame intervals. Lowers fast (a stutter is felt at once), raises slowly, and
 * stops raising to a level that proved too heavy, so the picture does not flip back and forth.
 */
export function createGovernor(levels: number, enabled = ADAPTIVE_QUALITY): Governor {
  let level = 0;
  let slow = 0;
  let fast = 0;
  /** Per level: when it was left for being too slow. */
  const failedAt: number[] = Array.from({length: levels}, () => -Infinity);
  return {
    level: () => level,
    frame(intervalMs, nowMs) {
      if (!enabled || intervalMs > GAP_MS) {
        slow = fast = 0;
        return null;
      }
      if (intervalMs > SLOW_MS) {
        fast = 0;
        if (++slow >= DEGRADE_AFTER && level < levels - 1) {
          failedAt[level] = nowMs;
          slow = 0;
          return ++level;
        }
        return null;
      }
      slow = 0;
      if (intervalMs > FAST_MS) {
        fast = 0;
        return null;
      }
      const above = level - 1;
      if (++fast >= RECOVER_AFTER && above >= 0 && nowMs - (failedAt[above] ?? -Infinity) > LOCK_MS) {
        fast = 0;
        return --level;
      }
      return null;
    },
  };
}
