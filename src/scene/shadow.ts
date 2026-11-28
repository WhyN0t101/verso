import * as THREE from 'three';

/** Orthographic shadow-camera bounds in light space. */
export interface ShadowFrustum {
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
}

/** Shadow map sizes: the high tier is today's look; the medium tier is a quarter of the texels. */
export const SHADOW_SIZES = {high: 2048, medium: 1024} as const;
export type ShadowTier = keyof typeof SHADOW_SIZES;

/** The one switch: set a tier here to force it everywhere (for example 'high' to undo the mobile reduction). Null picks by screen. */
export const SHADOW_TIER_OVERRIDE: ShadowTier | null = null;

/** Phones and narrow windows (the width at which isMobile() is true) get the medium map, everything else the high one. Adaptive quality can still halve either. */
export const shadowTierFor = (mobile: boolean, override: ShadowTier | null = SHADOW_TIER_OVERRIDE): ShadowTier => override ?? (mobile ? 'medium' : 'high');

/** Casters this far (world units) in front of the box along the light direction still cast into it. */
const NEAR_MARGIN = 3;
const FAR_MARGIN = 1;

const corner = new THREE.Vector3();
const axisX = new THREE.Vector3();
const axisY = new THREE.Vector3();
const axisZ = new THREE.Vector3();

/**
 * Smallest light-space frustum of a directional light that holds a world-space box: the box's eight corners
 * are expressed in the light's own axes. A tight frustum puts every texel of the map where a shadow can fall.
 */
export function fitShadowFrustum(eye: THREE.Vector3, target: THREE.Vector3, box: THREE.Box3): ShadowFrustum {
  // The same axes DirectionalLight's shadow camera derives from lookAt with +y up.
  axisZ.subVectors(eye, target).normalize();
  axisX.crossVectors(THREE.Object3D.DEFAULT_UP, axisZ).normalize();
  axisY.crossVectors(axisZ, axisX);
  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let top = -Infinity;
  let near = Infinity;
  let far = -Infinity;
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(eye);
    const x = corner.dot(axisX);
    const y = corner.dot(axisY);
    const depth = -corner.dot(axisZ);
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
    near = Math.min(near, depth);
    far = Math.max(far, depth);
  }
  return {left, right, top, bottom, near: Math.max(0.1, near - NEAR_MARGIN), far: far + FAR_MARGIN};
}

/** Applies a frustum to a light's shadow camera. */
export function applyFrustum(shadow: THREE.DirectionalLightShadow, f: ShadowFrustum): void {
  Object.assign(shadow.camera, f);
  shadow.camera.updateProjectionMatrix();
}

/** Changes the shadow map's size. The old map must be released, or three keeps rendering into it. */
export function resizeShadowMap(shadow: THREE.LightShadow, size: number): void {
  if (shadow.mapSize.x === size) return;
  shadow.mapSize.set(size, size);
  shadow.map?.dispose();
  shadow.map = null;
}
