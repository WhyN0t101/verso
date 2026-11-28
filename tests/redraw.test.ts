import {describe, expect, it} from 'vitest';
import {approach, createFrameLoop, createRedraw, needsAnotherFrame, wakeOn} from '../src/scene/loop';

/** A fake requestAnimationFrame fired by hand, and a clock the test moves. */
function rig(step: (now: number) => boolean = () => false) {
  const queue: ((n: number) => void)[] = [];
  let clock = 1000;
  const loop = createFrameLoop(step, (cb) => queue.push(cb));
  const redraw = createRedraw(loop, () => clock);
  return {loop, redraw, queue, fire: () => queue.shift()?.(clock), tick: (ms: number) => (clock += ms), now: () => clock};
}

describe('createRedraw', () => {
  it('starts forced, so the first frame draws', () => {
    expect(rig().redraw.forced()).toBe(true);
  });

  it('dirty() on a sleeping loop schedules exactly one frame and marks the picture changed', () => {
    const r = rig();
    r.redraw.clearForced();
    expect(r.loop.running()).toBe(false);
    r.redraw.dirty();
    r.redraw.dirty();
    expect(r.queue).toHaveLength(1);
    expect(r.redraw.forced()).toBe(true);
  });

  it('wake() alone schedules a frame but does not claim the picture changed', () => {
    const r = rig();
    r.redraw.clearForced();
    r.redraw.wake();
    expect(r.queue).toHaveLength(1);
    expect(r.redraw.forced()).toBe(false);
  });

  it('a change that arrives from a timer after the loop went to sleep wakes it again', () => {
    let draws = 0;
    const r = rig(() => {
      draws++;
      return false;
    });
    r.redraw.wake();
    r.fire();
    expect(r.loop.running()).toBe(false);
    r.tick(5000);
    // A cover arriving, a model loading, a settings change: none of them is input, all call dirty().
    r.redraw.dirty();
    expect(r.loop.running()).toBe(true);
    r.fire();
    expect(draws).toBe(2);
  });

  it('restarts the clock on waking from rest, so the first step is small', () => {
    const r = rig();
    r.redraw.wake();
    r.fire();
    r.tick(60_000);
    r.redraw.wake();
    expect(r.redraw.lap(r.now())).toBe(0);
  });

  it('does not restart the clock while frames are running, and caps one step', () => {
    const r = rig(() => true);
    r.redraw.wake();
    r.tick(16);
    expect(r.redraw.lap(r.now())).toBeCloseTo(0.016, 6);
    r.tick(2000);
    r.redraw.wake();
    expect(r.redraw.lap(r.now())).toBe(0.05);
  });

  it('sleeps once a forced draw has happened and nothing moves', () => {
    const r = rig();
    r.redraw.dirty();
    expect(needsAnotherFrame({moved: 0, forced: r.redraw.forced(), fades: 0})).toBe(true);
    r.redraw.clearForced();
    expect(needsAnotherFrame({moved: 0, forced: r.redraw.forced(), fades: 0})).toBe(false);
  });
});

describe('wake sources used by the shelf', () => {
  it('input events wake a sleeping loop, in the capture phase', () => {
    const r = rig();
    const target = new EventTarget();
    wakeOn(target, ['pointerdown', 'keydown'], r.redraw.wake);
    target.dispatchEvent(new Event('keydown'));
    expect(r.queue).toHaveLength(1);
  });

  it('a webglcontextrestored style event can mark the picture changed', () => {
    const r = rig();
    r.redraw.clearForced();
    const canvas = new EventTarget();
    wakeOn(canvas, ['webglcontextrestored'], r.redraw.dirty);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(r.redraw.forced()).toBe(true);
    expect(r.queue).toHaveLength(1);
  });

  it('easing that has not landed keeps the loop going until it does', () => {
    let v = 0;
    const r = rig(() => {
      const before = v;
      v = approach(v, 1, 10, 1 / 60, 1e-4);
      return needsAnotherFrame({moved: Math.abs(v - before), forced: r.redraw.forced(), fades: 0});
    });
    r.redraw.dirty();
    let frames = 0;
    while (r.queue.length && frames < 1000) {
      r.redraw.clearForced();
      r.fire();
      frames++;
    }
    expect(v).toBe(1);
    expect(r.loop.running()).toBe(false);
  });
});
