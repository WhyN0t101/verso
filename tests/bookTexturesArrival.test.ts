import {describe, expect, it, vi} from 'vitest';
import * as THREE from 'three';
import type {Book} from '../src/types';
import type {Entry} from '../src/scene/entry';

// Drawing needs a canvas; the arrival queue is what is under test, so the drawing functions return plain stand-ins.
vi.mock('../src/textures/draw', () => ({
  spineCanvas: () => ({width: 100, height: 400}),
  drawCover: () => ({width: 100, height: 400}),
  paletteOf: () => ({h: 10}),
  sat: () => 50,
  spineLook: () => ({h: 10, s: 50, l: 40}),
}));
const image = {naturalWidth: 400, naturalHeight: 600};
vi.mock('../src/covers', () => ({
  loadCover: vi.fn(async () => image),
  largeCover: (u: string) => u,
}));

const {createBookTextures} = await import('../src/scene/bookTextures');

function entryFor(b: Book): Entry {
  const mats = [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial());
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh());
  return {b, grp, mats, home: new THREE.Vector3(), base: mats.map(() => new THREE.Color()), tint: new THREE.Color(1, 1, 1), hasSpine: false, hasCover: false, caseIndex: 0, picked: false, lean: 0, glow: 0, match: true};
}

describe('cover arrival and the sleeping loop', () => {
  it('stepFades reports a cover that has arrived but not been shown yet, so the loop keeps drawing until update() shows it', async () => {
    const b = {id: 'b1', v: 1, w: 0.4, h: 1.8, d: 1.1, title: 'T', author: 'A', genre: 'G', cover: '/api/cover?id=1'} as Book;
    const e = entryFor(b);
    const entries = new Map([[b.id, e]]);
    const t = createBookTextures({maxAniso: 1, entries, dirty: vi.fn()});
    t.update(e, 10, 0.34, 1.5, 5, 0);
    // Let the mocked cover request resolve; the picture now waits in the queue, no frame has run since.
    await new Promise((r) => setTimeout(r, 0));
    expect(t.stepFades(0.016)).toBeGreaterThan(0);
    // The next frame's update() shows it, which starts a fade: still drawing, now for the fade.
    t.update(e, 10, 0.34, 1.5, 5, 0);
    expect(t.stepFades(0.016)).toBeGreaterThan(0);
  });

  it('reports nothing to draw when no cover is waiting and none fades', () => {
    const t = createBookTextures({maxAniso: 1, entries: new Map(), dirty: vi.fn()});
    expect(t.stepFades(0.016)).toBe(0);
  });
});
