/** Distance under which an easing value lands on its target, so the loop can sleep; far below a pixel. */
export const SETTLE_EPS = 1e-4;

/** Fraction of the remaining distance covered in `dt` seconds at easing rate `r` (frame-rate independent). */
export const ease = (dt: number, r: number): number => 1 - Math.exp(-dt * r);

/**
 * One easing step of `cur` towards `target`. Inside `eps` it lands on the target exactly: an exponential
 * ease never arrives, so without the snap the shelf would keep drawing for many seconds over an invisible gap.
 */
export function approach(cur: number, target: number, rate: number, dt: number, eps: number): number {
  const gap = target - cur;
  return Math.abs(gap) < eps ? target : cur + gap * ease(dt, rate);
}

/** What one frame found out about the scene. */
export interface FrameActivity {
  /** Sum of the changes this frame made (positions, camera, tints, glow): above 0 while anything is still easing. */
  moved: number;
  /** Something outside the loop changed what is on screen since the last draw. */
  forced: boolean;
  /** Cover cross-fades still running. */
  fades: number;
}

/** Whether the loop must run another frame. False means the picture is final and the loop may sleep. */
export const needsAnotherFrame = (a: FrameActivity): boolean => a.moved > 0 || a.forced || a.fades > 0;

export interface FrameLoop {
  /** Starts the loop if it is asleep. Safe to call from anywhere, any number of times. */
  wake(): void;
  /** True while a frame is scheduled. */
  running(): boolean;
}

/**
 * A requestAnimationFrame loop that sleeps. `step` runs once per frame and returns whether another frame is
 * needed; when it returns false nothing stays scheduled, and the next `wake()` starts it again.
 */
export function createFrameLoop(
  step: (now: number) => boolean,
  schedule: (cb: (now: number) => void) => number = (cb) => requestAnimationFrame(cb),
): FrameLoop {
  let pending = 0;
  const run = (now: number): void => {
    pending = 0;
    // A wake() during the step has already scheduled the next frame; do not schedule a second one.
    if (step(now) && !pending) pending = schedule(run);
  };
  return {
    wake() {
      if (!pending) pending = schedule(run);
    },
    running: () => pending !== 0,
  };
}

/** Longest step the clock reports, in seconds: a tab that was in the background must not make the first frame back one huge step. */
const MAX_STEP_S = 0.05;

export interface Redraw {
  /** Starts the loop if it sleeps. The clock restarts first, so the first frame after a rest is not one long step. */
  wake(): void;
  /** Something changed what is on screen: draw at least once more, and make sure the loop is awake to do it. */
  dirty(): void;
  /** True when something outside the loop changed the picture since the last draw. */
  forced(): boolean;
  /** The frame that draws calls this: the forced draw has happened. */
  clearForced(): void;
  /** Seconds since the previous lap (capped), and starts the next one. */
  lap(nowMs: number): number;
  /** Sets the clock by hand; for tests and measurement that step the loop themselves. */
  setClock(nowMs: number): void;
}

/**
 * The state every wake source shares: the "something changed" flag and the frame clock. Each part of the shelf that
 * changes what is on screen calls `dirty()`; input calls `wake()`. Kept apart from the shelf so the wake rules are testable with a fake scheduler.
 */
export function createRedraw(loop: FrameLoop, now: () => number = () => performance.now()): Redraw {
  let force = true;
  let last = now();
  const wake = (): void => {
    if (!loop.running()) last = now();
    loop.wake();
  };
  return {
    wake,
    dirty() {
      force = true;
      wake();
    },
    forced: () => force,
    clearForced: () => void (force = false),
    lap(nowMs) {
      const dt = Math.min((nowMs - last) / 1000, MAX_STEP_S);
      last = nowMs;
      return dt;
    },
    setClock: (nowMs) => void (last = nowMs),
  };
}

/** Calls `wake` for each of the event types on `target`, in the capture phase so it runs before the page's own handlers change state. */
export function wakeOn(target: EventTarget, types: readonly string[], wake: () => void): void {
  for (const type of types) target.addEventListener(type, wake, {capture: true, passive: true});
}
