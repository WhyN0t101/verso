import {describe, expect, it} from 'vitest';
import * as THREE from 'three';
import {UPLOAD_BUDGET_PX, createUploadBudget} from '../src/scene/uploadBudget';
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
