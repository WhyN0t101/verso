import {afterEach, describe, expect, it, vi} from 'vitest';
import * as THREE from 'three';
import {createFrameTimer, geometryBytes, geometryTotals, measureRafRate} from '../src/dev/stats';

describe('geometry totals', () => {
  it('sums attribute and index bytes', () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const expected = Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0) + (g.index?.array.byteLength ?? 0);
    expect(geometryBytes(g)).toBe(expected);
    expect(expected).toBeGreaterThan(0);
  });

  it('counts a geometry shared by two meshes once', () => {
    const shared = new THREE.BoxGeometry(1, 1, 1);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(shared), new THREE.Mesh(shared), new THREE.Mesh(new THREE.PlaneGeometry(1, 1)));
    const totals = geometryTotals(root);
    expect(totals.geometries).toBe(2);
    expect(totals.geometryBytes).toBe(geometryBytes(shared) + geometryBytes(new THREE.PlaneGeometry(1, 1)));
  });
});

describe('frame timer', () => {
  it('starts at the first sample and then smooths', () => {
    const t = createFrameTimer(0.5);
    t.add(10);
    expect(t.ms()).toBe(10);
    t.add(20);
    expect(t.ms()).toBe(15);
    expect(t.frames()).toBe(2);
  });
});

describe('raf rate', () => {
  afterEach(() => vi.useRealTimers());

  it('counts callbacks that run in the window and restores the original', async () => {
    vi.useFakeTimers();
    const pending: FrameRequestCallback[] = [];
    const win = {requestAnimationFrame: (cb: FrameRequestCallback) => pending.push(cb)};
    const original = win.requestAnimationFrame;
    const rate = measureRafRate(2000, win);
    win.requestAnimationFrame(() => {});
    win.requestAnimationFrame(() => {});
    pending.splice(0).forEach((cb) => cb(0));
    vi.advanceTimersByTime(2000);
    expect(await rate).toBe(1);
    expect(win.requestAnimationFrame).toBe(original);
  });

  it('reads 0 when nothing is scheduled', async () => {
    vi.useFakeTimers();
    const win = {requestAnimationFrame: () => 0};
    const rate = measureRafRate(1000, win);
    vi.advanceTimersByTime(1000);
    expect(await rate).toBe(0);
  });
});
