import {afterEach, describe, expect, it, vi} from 'vitest';
import * as THREE from 'three';
import {createWood, stainTint} from '../src/scene/wood';
import {WOODS} from '../src/presets';

/** A 2D context where every drawing call does nothing; reading pixels gives mid grey. */
const context = new Proxy(
  {},
  {
    get: (_t, prop) => {
      if (prop === 'getImageData') return () => ({data: new Uint8ClampedArray(8 * 8 * 4).fill(128)});
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({addColorStop: () => undefined});
      return () => undefined;
    },
  },
);

function stubDocument(): void {
  vi.stubGlobal('document', {createElement: () => ({width: 0, height: 0, getContext: () => context})});
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('createWood', () => {
  it('shares one wood texture between boards and back panel while only the stand-in exists, and a new preset repaints it', () => {
    stubDocument();
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockReturnValue(new Promise(() => undefined));
    const wood = createWood(4, () => undefined);
    expect(wood.woodMat.map).toBe(wood.backMat.map);
    expect(wood.woodMat.map?.anisotropy).toBe(4);
    const first = wood.woodMat.map;
    wood.apply('honey');
    expect(wood.woodMat.map).not.toBe(first);
    expect(wood.woodMat.map).toBe(wood.backMat.map);
    expect(wood.woodMat.bumpMap).toBe(wood.woodMat.map);
  });

  it('tints the photographed grain towards each preset once the photo is there, and darkens the back panel', async () => {
    stubDocument();
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture({} as HTMLImageElement) as THREE.Texture<HTMLImageElement>); // pixels come from the stubbed context
    let arrived = false;
    const wood = createWood(1, () => (arrived = true));
    await vi.waitFor(() => expect(arrived).toBe(true));
    wood.apply('honey');
    const mean = new THREE.Color().setRGB(128 / 255, 128 / 255, 128 / 255, THREE.SRGBColorSpace);
    const want = stainTint(new THREE.Color(WOODS.honey.base), mean, WOODS.honey.stain ?? 0.55);
    expect(wood.woodMat.color.r).toBeCloseTo(want.r, 5);
    expect(wood.woodMat.color.g).toBeCloseTo(want.g, 5);
    expect(wood.backMat.color.r).toBeCloseTo(want.r * 0.5, 5);
    wood.apply('walnut');
    expect(wood.woodMat.color.equals(want)).toBe(false);
  });

  it('keeps working with the painted grain when the photo fails to load, and says so', async () => {
    stubDocument();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockRejectedValue(new Error('404'));
    const onPhoto = vi.fn();
    const wood = createWood(1, onPhoto);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(() => wood.apply('oak')).not.toThrow();
    expect(onPhoto).not.toHaveBeenCalled();
    expect(wood.woodMat.map).not.toBeNull();
  });
});
