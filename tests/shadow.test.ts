import {describe, expect, it} from 'vitest';
import * as THREE from 'three';
import {SHADOW_SIZES, applyFrustum, fitShadowFrustum, resizeShadowMap, shadowTierFor} from '../src/scene/shadow';

function lightAt(cx: number): THREE.DirectionalLight {
  const light = new THREE.DirectionalLight();
  light.position.set(cx - 5, 9, 13);
  light.target.position.set(cx, 0, 0);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  return light;
}

describe('fitShadowFrustum', () => {
  const box = new THREE.Box3(new THREE.Vector3(-7, -5.4, -1.45), new THREE.Vector3(7, 6, 1.35));

  it('keeps every corner of the box inside the shadow camera', () => {
    const light = lightAt(0);
    applyFrustum(light.shadow, fitShadowFrustum(light.position, light.target.position, box));
    light.shadow.updateMatrices(light);
    const cam = light.shadow.camera;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1.0001);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(1.0001);
      expect(p.z).toBeGreaterThanOrEqual(-1);
      expect(p.z).toBeLessThanOrEqual(1);
    }
  });

  it('is smaller than a fixed 26-unit square for a wall seen from a normal window', () => {
    const light = lightAt(0);
    const f = fitShadowFrustum(light.position, light.target.position, box);
    expect((f.right - f.left) * (f.top - f.bottom)).toBeLessThan(26 * 26);
  });

  it('follows the box when the camera moves to another case', () => {
    const moved = box.clone().translate(new THREE.Vector3(24, 0, 0));
    const a = lightAt(0);
    const b = lightAt(24);
    const fa = fitShadowFrustum(a.position, a.target.position, box);
    const fb = fitShadowFrustum(b.position, b.target.position, moved);
    expect(fb.right - fb.left).toBeCloseTo(fa.right - fa.left, 6);
    expect(fb.far - fb.near).toBeCloseTo(fa.far - fa.near, 6);
  });
});

describe('shadowTierFor', () => {
  it('gives 1024 on mobile and 2048 on desktop', () => {
    expect(SHADOW_SIZES[shadowTierFor(true, null)]).toBe(1024);
    expect(SHADOW_SIZES[shadowTierFor(false, null)]).toBe(2048);
  });

  it('an override wins over the screen', () => {
    expect(shadowTierFor(true, 'high')).toBe('high');
    expect(shadowTierFor(false, 'medium')).toBe('medium');
  });
});

describe('resizeShadowMap', () => {
  it('releases the old map when the size changes and keeps it otherwise', () => {
    const shadow = new THREE.DirectionalLight().shadow;
    shadow.mapSize.set(2048, 2048);
    let disposed = 0;
    shadow.map = {dispose: () => disposed++} as unknown as THREE.WebGLRenderTarget; // test double: only dispose() is called
    resizeShadowMap(shadow, 2048);
    expect(disposed).toBe(0);
    expect(shadow.map).not.toBeNull();
    resizeShadowMap(shadow, 1024);
    expect(disposed).toBe(1);
    expect(shadow.map).toBeNull();
    expect(shadow.mapSize.x).toBe(1024);
  });
});
