import * as THREE from 'three';

/** Bytes held by one geometry's vertex attributes and index (CPU-side arrays; the GPU copy is the same size). */
export function geometryBytes(g: THREE.BufferGeometry): number {
  let n = g.index?.array.byteLength ?? 0;
  for (const a of Object.values(g.attributes)) n += a.array.byteLength;
  return n;
}

/** Number of distinct geometries under `root`, and the bytes they hold. A geometry used by two meshes counts once. */
export function geometryTotals(root: THREE.Object3D): {geometries: number; geometryBytes: number} {
  const seen = new Set<THREE.BufferGeometry>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) seen.add(o.geometry);
  });
  let bytes = 0;
  seen.forEach((g) => (bytes += geometryBytes(g)));
  return {geometries: seen.size, geometryBytes: bytes};
}

/** Smooths per-frame CPU time (tick plus render call) so one slow frame does not decide a reading. */
export function createFrameTimer(alpha = 0.1): {add(ms: number): void; ms(): number; frames(): number} {
  let avg = 0;
  let n = 0;
  return {
    add(ms) {
      avg = n === 0 ? ms : avg + (ms - avg) * alpha;
      n++;
    },
    ms: () => avg,
    frames: () => n,
  };
}

/**
 * Counts every requestAnimationFrame callback the page runs for `ms` milliseconds and returns the rate per second.
 * Idle means 0. The wrapper is removed afterwards, whatever happens.
 */
export function measureRafRate(ms: number, win: Pick<Window, 'requestAnimationFrame'>): Promise<number> {
  const original = win.requestAnimationFrame;
  let count = 0;
  win.requestAnimationFrame = (cb) =>
    original.call(win, (t) => {
      count++;
      cb(t);
    });
  return new Promise((resolve) => {
    setTimeout(() => {
      win.requestAnimationFrame = original;
      resolve((count * 1000) / ms);
    }, ms);
  });
}
