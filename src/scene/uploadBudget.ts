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
