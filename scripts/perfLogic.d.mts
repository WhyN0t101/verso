export const COUNT_KEYS: string[];
export function settleStep(s: {idle: boolean; quiet: number; step: number; needed?: number; maxSteps?: number}): {quiet: number; done: boolean; giveUp: boolean};
export function checkCeilings(
  results: {books: number; run: number; draws: number; triangles: number; geometries: number; textures: number; idle: boolean; rafPerSec: number}[],
  counts: number[],
  ceilings: Record<string, Record<string, number>>,
): string[];
export function elapsed(start: number, now?: number): string;
