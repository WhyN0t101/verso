/** Texture pixels the GPU is asked to take in one frame, summed over spines, covers and edits. About one large cover plus a few spines. */
export const UPLOAD_BUDGET_PX = 600_000;

export interface UploadBudget {
  /** Starts a frame with the whole budget available. */
  reset(): void;
  /** Whether a texture of `px` fits now. The first of a frame always fits, so one big texture is late by at most a frame, never stuck. */
  fits(px: number): boolean;
  /** Records a texture made this frame. */
  spend(px: number): void;
  /** True once the frame's budget is used up. */
  full(): boolean;
}

/** Removes from the front of `queue` the items whose pixels fit the frame's budget, spends them, and returns them. The rest wait for the next frame. */
export function drainWithinBudget<T>(queue: T[], pixels: (item: T) => number, budget: UploadBudget): T[] {
  const taken: T[] = [];
  for (let next = queue[0]; next !== undefined; next = queue[0]) {
    const px = pixels(next);
    if (!budget.fits(px)) break;
    queue.shift();
    budget.spend(px);
    taken.push(next);
  }
  return taken;
}

/**
 * Makes textures for `todo` in order, until the budget is full or `limitMs` of time has passed. `make` returns the
 * pixels it uploaded. Returns how many were made, so the caller knows whether work is left.
 */
export function makeWithinBudget<T>(todo: readonly T[], make: (item: T) => number, budget: UploadBudget, limitMs: number, now: () => number): number {
  const start = now();
  let made = 0;
  for (const item of todo) {
    if (budget.full()) break;
    budget.spend(make(item));
    made++;
    if (now() - start > limitMs) break;
  }
  return made;
}

/** One budget per frame, shared by everything that makes a texture: edits, imports and cover arrival draw from the same pool. */
export function createUploadBudget(limit = UPLOAD_BUDGET_PX): UploadBudget {
  let used = 0;
  return {
    reset: () => void (used = 0),
    fits: (px) => used === 0 || used + px <= limit,
    spend: (px) => void (used += px),
    full: () => used >= limit,
  };
}
