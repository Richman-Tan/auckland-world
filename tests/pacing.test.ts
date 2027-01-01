import { describe, expect, it } from 'vitest';
import { MAX_STEPS_PER_FRAME, STEP, WARP_FALL, WARP_RISE, createPacer } from '../src/app/pacing';

/**
 * A plane on a straight line at a steady speed, paced against a screen: what the app's frame loop
 * does, with the flight model reduced to one number. Returns, for each frame, how long the frame
 * was and how far the *drawn* plane moved in it.
 */
function fly(frames: number[], asked: (t: number) => number, speed = 55) {
  const pacer = createPacer();
  let x = 0;
  let marked = 0;
  let drawn = 0;
  let t = 0;
  const out: { dt: number; moved: number; warp: number; steps: number; lengths: number[] }[] = [];
  for (const dt of frames) {
    t += dt;
    const lengths: number[] = [];
    const paced = pacer.advance(
      dt,
      asked(t),
      () => {
        marked = x;
      },
      (s) => {
        x += speed * s;
        lengths.push(s);
      },
    );
    const now = marked + (x - marked) * paced.blend;
    out.push({ dt, moved: now - drawn, warp: paced.warp, steps: paced.steps, lengths });
    drawn = now;
  }
  return { out, x, drawn };
}

const steady = (hz: number, seconds: number) => Array.from({ length: Math.round(hz * seconds) }, () => 1 / hz);

/** A screen that is never quite on time: each frame up to 12% early or late, the same every run. */
function uneven(hz: number, seconds: number): number[] {
  let a = 20261202;
  const rand = () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
  return Array.from({ length: Math.round(hz * seconds) }, () => (1 / hz) * (0.88 + 0.24 * rand()));
}

describe('the plane as it is drawn', () => {
  for (const warp of [1, 4, 10]) {
    for (const [name, frames] of [
      ['60 Hz', steady(60, 4)],
      ['120 Hz', steady(120, 4)],
      ['144 Hz', steady(144, 4)],
      ['50 Hz', steady(50, 4)],
      ['an uneven 60 Hz', uneven(60, 4)],
      ['an uneven 120 Hz', uneven(120, 4)],
    ] as const) {
      it(`moves on every frame, and by an even amount, at ${name} with time running ${warp} times as fast`, () => {
        const { out } = fly([...frames], () => warp, 55);
        // Leave the start out: the warp is still building, and the first tick has nothing before it.
        const settled = out.slice(Math.round(out.length / 2));
        const pace = settled.map((f) => f.moved / f.dt);
        for (const f of settled) expect(f.moved).toBeGreaterThan(0);
        // Its speed on the screen is its speed in the air times the warp, on every single frame.
        // (This is what failed: with the blend off under warp it was 0 on some frames and double on others.)
        for (const v of pace) expect(Math.abs(v - 55 * warp) / (55 * warp)).toBeLessThan(0.001);
      });
    }
  }

  it('loses no time and gains none: it ends where its speed and the warp put it', () => {
    for (const frames of [steady(60, 5), steady(144, 5), uneven(120, 5)]) {
      const total = frames.reduce((a, b) => a + b, 0);
      const { drawn } = fly(frames, () => 1, 55);
      // What is drawn runs one tick behind the simulation, never more.
      expect(drawn).toBeGreaterThan(55 * (total - 2 * STEP));
      expect(drawn).toBeLessThanOrEqual(55 * total + 1e-6);
    }
  });
});

describe('the time warp', () => {
  it('builds and eases instead of changing gear, and comes all the way back to real time', () => {
    // Real time, then ten times as fast is asked for, then real time again.
    const { out } = fly(steady(60, 6), (t) => (t > 1.008 && t <= 4.008 ? 10 : 1));
    let last = 1;
    for (const f of out) {
      // Never by more than its share of what it was, either way (the last sliver down to 1 is let go).
      expect(f.warp - last).toBeLessThanOrEqual(WARP_RISE * last * f.dt + 1e-9);
      expect(last - f.warp).toBeLessThanOrEqual(WARP_FALL * last * f.dt + 0.03 + 1e-9);
      expect(f.warp).toBeGreaterThanOrEqual(1);
      expect(f.warp).toBeLessThanOrEqual(10);
      last = f.warp;
    }
    expect(out[59].warp).toBe(1);
    expect(out[60 * 4 - 1].warp).toBeCloseTo(10, 6);
    expect(out[out.length - 1].warp).toBe(1);
    // It took a second or two to get there, not a frame.
    const reached = out.findIndex((f) => f.warp > 9.99) / 60 - 1;
    expect(reached).toBeGreaterThan(1);
    expect(reached).toBeLessThan(2);
    // And the plane's pace on the screen never changed by more than a fraction from one frame to the next.
    for (let i = 61; i < out.length; i++) {
      const a = out[i - 1].moved / out[i - 1].dt;
      const b = out[i].moved / out[i].dt;
      expect(Math.abs(b - a) / a).toBeLessThan(0.08);
    }
  });

  it('is cut into steps that are all the same length, and never longer than a tick', () => {
    const { out } = fly(steady(60, 3), () => 2.5);
    const f = out[out.length - 1];
    expect(f.warp).toBeCloseTo(2.5, 6);
    // Two and a half times the pace is three steps of five sixths of a tick.
    expect(f.lengths).toHaveLength(3);
    for (const s of f.lengths) expect(s).toBeCloseTo((STEP * 2.5) / 3, 12);
    for (const frame of out) for (const s of frame.lengths) expect(s).toBeLessThanOrEqual(STEP + 1e-12);
  });
});

describe('a tick', () => {
  it('is marked once, before its steps, and can be ended early', () => {
    const pacer = createPacer();
    const log: string[] = [];
    for (let i = 0; i < 200; i++) pacer.advance(1 / 60, 4, () => {}, () => {});
    const paced = pacer.advance(
      STEP * 2.5,
      4,
      () => log.push('mark'),
      () => {
        log.push('step');
        return log.filter((x) => x === 'step').length === 6;
      },
    );
    // Two ticks owed: four steps, then two and a stop.
    expect(log).toEqual(['mark', 'step', 'step', 'step', 'step', 'mark', 'step', 'step']);
    expect(paced.steps).toBe(6);
    expect(paced.blend).toBeGreaterThanOrEqual(0);
    expect(paced.blend).toBeLessThan(1);
  });

  it('drops the time it cannot make up after a stall', () => {
    const pacer = createPacer();
    let steps = 0;
    const paced = pacer.advance(5, 1, () => {}, () => void steps++);
    expect(steps).toBe(MAX_STEPS_PER_FRAME);
    expect(paced.blend).toBe(0);
  });

  it('can be put back to real time with nothing left over, for when the plane has been moved by other means', () => {
    const pacer = createPacer();
    for (let i = 0; i < 240; i++) pacer.advance(1 / 60, 8, () => {}, () => {});
    const fast = pacer.advance(STEP * 0.5, 8, () => {}, () => {});
    expect(fast.warp).toBeGreaterThan(4);
    pacer.reset();
    let steps = 0;
    const after = pacer.advance(STEP * 0.5, 1, () => {}, () => void steps++);
    expect(after.warp).toBe(1);
    expect(steps).toBe(0);
    expect(after.blend).toBeCloseTo(0.5, 6);
  });

  it('keeps the time left over from one frame for the next, frame after frame', () => {
    // Frames a little shorter than a tick: no single one is long enough for a tick, and yet ticks
    // must come at their proper rate. (Dropping the leftover each frame would mean none ever did.)
    const pacer = createPacer();
    let steps = 0;
    const frame = STEP * 0.9;
    for (let i = 0; i < 1000; i++) pacer.advance(frame, 1, () => {}, () => void steps++);
    // Nine tenths of a tick a frame for a thousand frames is nine hundred ticks, give or take the last one (rounding).
    expect(steps).toBeGreaterThanOrEqual(899);
    expect(steps).toBeLessThanOrEqual(900);
  });
});
