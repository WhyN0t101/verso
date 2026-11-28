import {describe, expect, it} from 'vitest';
import * as THREE from 'three';
import {UPLOAD_BUDGET_PX, createUploadBudget, drainWithinBudget, makeWithinBudget} from '../src/scene/uploadBudget';
import {texturePixels} from '../src/scene/bookTextures';

describe('upload budget', () => {
  it('admits the first texture of a frame even when it alone is over the limit', () => {
    const b = createUploadBudget();
    expect(b.fits(UPLOAD_BUDGET_PX * 3)).toBe(true);
  });

  it('refuses a second large texture in the same frame, and admits it after reset', () => {
    const b = createUploadBudget();
    const large = UPLOAD_BUDGET_PX * 0.7;
    expect(b.fits(large)).toBe(true);
    b.spend(large);
    expect(b.fits(large)).toBe(false);
    b.reset();
    expect(b.fits(large)).toBe(true);
  });

  it('is full once spent to the limit, so spines stop being made', () => {
    const b = createUploadBudget(1000);
    b.spend(999);
    expect(b.full()).toBe(false);
    b.spend(1);
    expect(b.full()).toBe(true);
  });

  it('counts small textures against the same pool as large ones', () => {
    const b = createUploadBudget(1000);
    for (let i = 0; i < 4; i++) b.spend(200);
    expect(b.fits(300)).toBe(false);
    expect(b.fits(200)).toBe(true);
  });
});

describe('texturePixels', () => {
  it('reads width times height of a canvas-like image', () => {
    expect(texturePixels(new THREE.Texture({width: 120, height: 800} as unknown as HTMLCanvasElement))).toBe(96_000); // test double: only width and height are read
  });

  it('is 0 when there is no image', () => {
    expect(texturePixels(new THREE.Texture())).toBe(0);
  });
});

describe('drainWithinBudget', () => {
  it('takes what fits from the front, in order, and leaves the rest queued', () => {
    const b = createUploadBudget(1000);
    const queue = [{px: 400}, {px: 400}, {px: 400}, {px: 100}];
    const taken = drainWithinBudget(queue, (x) => x.px, b);
    expect(taken.map((x) => x.px)).toEqual([400, 400]);
    expect(queue.map((x) => x.px)).toEqual([400, 100]);
  });

  it('always takes the first item of a frame, however big, and an empty queue is fine', () => {
    const b = createUploadBudget(1000);
    expect(drainWithinBudget([{px: 5000}, {px: 1}], (x) => x.px, b)).toHaveLength(1);
    expect(drainWithinBudget([], (x: {px: number}) => x.px, createUploadBudget(1000))).toEqual([]);
  });
});

describe('makeWithinBudget', () => {
  it('stops when the budget is full', () => {
    const b = createUploadBudget(1000);
    const made: number[] = [];
    const n = makeWithinBudget([1, 2, 3, 4], (i) => (made.push(i), 400), b, 1000, () => 0);
    expect(made).toEqual([1, 2, 3]);
    expect(n).toBe(3);
  });

  it('stops when the time is up, after the item that went over', () => {
    let t = 0;
    const made: number[] = [];
    const n = makeWithinBudget([1, 2, 3, 4], (i) => ((t += 5), made.push(i), 1), createUploadBudget(1e9), 8, () => t);
    expect(made).toEqual([1, 2]);
    expect(n).toBe(2);
  });

  it('shares the pool with covers: a cover drained first leaves less for spines', () => {
    const b = createUploadBudget(1000);
    drainWithinBudget([{px: 900}], (x) => x.px, b);
    const made: number[] = [];
    makeWithinBudget([1, 2, 3], (i) => (made.push(i), 200), b, 1000, () => 0);
    expect(made).toEqual([1]);
  });
});
