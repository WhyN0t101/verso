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

/** Camera sway towards the pointer, in world units (aimCamera moves it by up to 0.5). */
const POINTER_SWAY = 0.5;
/** Extra world units kept on each side so an edge of the map is never on screen. */
const EDGE_MARGIN = 1;

/**
 * How far from the nearest bookcase's centre the shadow map must reach in x. The camera sees `camDist * fovT * aspect`
 * to each side at the wall's front plane, and a little more at the back wall (`depth / 2` further away); the map is only
 * re-aimed when the nearest case changes, so the view may sit half a pitch off its centre; the pointer sways the camera.
 * Trade-off (accepted by the owner): the map covers what is visible, so texels per world unit fall as the window widens, about 65 at
 * 1280 px, 53 at 1920 px and 42 at 2560 px with the 2048 map, and half of that at the 1024 tier. Adaptive quality governs the cost.
 */
export function shadowHalfWidth(camDist: number, fovT: number, aspect: number, pitch: number, depth: number): number {
  const seenAtBackWall = (camDist + depth / 2) * fovT * aspect;
  return seenAtBackWall + pitch * 0.5 + POINTER_SWAY + EDGE_MARGIN;
}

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
