/**
 * How the simulation is paced against the screen. The flight is simulated in fixed ticks of STEP
 * and drawn whenever the screen asks, which is rarely on a tick: so each frame draws the plane part
 * way between where it was before the last tick and where it is after it. Under the autopilot's
 * time warp a tick is several steps of the simulation, and the blend runs across all of them.
 *
 * Pure: no DOM, no three.js, nothing of the app but the numbers. It is in a file of its own so that
 * it can be tested at any frame rate, because this is where a stutter comes from: drawn without
 * the blend, the plane stands still on every frame that no tick falls in and jumps on the next.
 */

/** One tick of the simulation, in seconds. */
export const STEP = 1 / 60;

/** Never more steps than this in one frame, however long the frame was: after a stall, time is dropped. */
export const MAX_STEPS_PER_FRAME = 60;

/**
 * How fast the time warp may build and ease off, each second, as a share of what it is now: so the
 * plane's pace changes by the same proportion every frame, which is what looks even. About a second
 * and a half from 1 to 10, and a quarter of a second from 2 back to 1.
 */
export const WARP_RISE = 1.6;
export const WARP_FALL = 3;

export interface Paced {
  /** How far from the pose marked before the last tick to the current one the plane is drawn: 0 to 1. */
  blend: number;
  /** The warp applied this frame: 1 is real time. Not a whole number while it is building or easing. */
  warp: number;
  /** Steps of the simulation run this frame. */
  steps: number;
}

export interface Pacer {
  /**
   * Run the simulation forward by one frame's worth of time.
   *
   *   dt      seconds since the last frame
   *   asked   the time warp wanted (1 or more); the warp applied moves towards it at WARP_RISE and
   *           WARP_FALL, so the plane gathers speed and sheds it instead of changing gear
   *   mark    called before each tick: note the pose to blend from
   *   step    called for each step of a tick with its length in seconds (never more than STEP);
   *           return true to end that tick early
   */
  advance(dt: number, asked: number, mark: () => void, step: (dt: number) => boolean | void): Paced;
  /**
   * Back to real time with nothing left over. Only for when the plane has been put somewhere by
   * other means (a jump): calling it between ordinary frames throws away the time between ticks,
   * which is the stutter this module exists to prevent.
   */
  reset(): void;
}

export function createPacer(): Pacer {
  let acc = 0;
  let warp = 1;
  return {
    advance(dt, asked, mark, step) {
      const want = Math.max(1, asked);
      warp += Math.min(WARP_RISE * warp * dt, Math.max(-WARP_FALL * warp * dt, want - warp));
      // Close enough to real time is real time: no "x1.0" left hanging on the display.
      if (want === 1 && warp < 1.03) warp = 1;
      // A warp of 2.5 is three steps of five sixths of a STEP each: the same ground as two and a
      // half, with every step the same length, so the plane's speed does not flutter.
      const perTick = Math.ceil(warp - 1e-9);
      const each = (STEP * warp) / perTick;
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
        acc -= STEP;
        mark();
        for (let i = 0; i < perTick && steps < MAX_STEPS_PER_FRAME; i++) {
          steps++;
          if (step(each)) break;
        }
      }
      if (steps >= MAX_STEPS_PER_FRAME) acc = 0;
      return { blend: acc / STEP, warp, steps };
    },
    reset() {
      acc = 0;
      warp = 1;
    },
  };
}
