import { describe, expect, it } from 'vitest';
import { BANK_DEGREES, LOOP, STRAIGHT_IN, STUNT, WEAVE_STEPS, bankEasing, weave, weaveEasing, weavePath } from '../src/content/flightPath';

/** The stops of a CSS linear() easing. */
const stops = (easing: string) => easing.slice('linear('.length, -1).split(',').map(Number);

describe('the line the plane comes down', () => {
  it('stays inside the lane, and is level in the middle at both ends', () => {
    for (let i = 0; i <= 2000; i++) {
      const x = weave(i / 2000);
      expect(x).toBeGreaterThan(0.03);
      expect(x).toBeLessThan(0.97);
    }
    expect(weave(0)).toBe(0.5);
    expect(weave(1)).toBe(0.5);
    // It comes in to the runway dead straight: the plane leaves its usual height there, and a bend
    // would put it off the line. On a page 9,000 pixels tall that is still a good 700 of them.
    for (let t = 1 - STRAIGHT_IN; t <= 1; t += 0.001) expect(weave(t)).toBe(0.5);
    expect(STRAIGHT_IN * 9000).toBeGreaterThanOrEqual(700);
  });

  it('bends both ways, several times', () => {
    let turns = 0;
    let last = 0;
    for (let i = 1; i <= 2000; i++) {
      const slope = Math.sign(weave(i / 2000) - weave((i - 1) / 2000));
      if (slope && last && slope !== last) turns++;
      if (slope) last = slope;
    }
    expect(turns).toBeGreaterThanOrEqual(10);
  });

  it('is drawn, moved along and leaned on from the same samples', () => {
    const path = [...weavePath().matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const across = stops(weaveEasing());
    const lean = stops(bankEasing());
    expect(path).toHaveLength(WEAVE_STEPS + 1);
    expect(across).toHaveLength(WEAVE_STEPS + 1);
    expect(lean).toHaveLength(WEAVE_STEPS + 1);
    expect(weavePath()).toMatch(/^M50 0L/);
    expect(path[WEAVE_STEPS]).toEqual([50, 1000]);
    path.forEach(([x, y], i) => {
      // The drawing is 100 wide and 1000 tall; the easing runs 0 to 1 over the same steps.
      expect(x / 100).toBeCloseTo(across[i], 3);
      expect(y).toBeCloseTo((i / WEAVE_STEPS) * 1000, 1);
    });
    // It leans against the way it slides (the drawing points down the page), and is level where the line is straight.
    for (let i = 1; i < WEAVE_STEPS; i++) {
      const slide = across[i + 1] - across[i - 1];
      expect(lean[i]).toBeGreaterThanOrEqual(0);
      expect(lean[i]).toBeLessThanOrEqual(1);
      if (Math.abs(slide) > 0.01) expect(Math.sign(0.5 - lean[i])).toBe(Math.sign(slide));
    }
    expect(lean[0]).toBeCloseTo(0.5, 2);
    expect(lean[WEAVE_STEPS]).toBeCloseTo(0.5, 2);
    // At its steepest slide it leans the whole way, one way or the other, and it leans both ways.
    expect(Math.max(Math.max(...lean) - 0.5, 0.5 - Math.min(...lean))).toBeCloseTo(0.5, 2);
    expect(Math.max(...lean)).toBeGreaterThan(0.75);
    expect(Math.min(...lean)).toBeLessThan(0.25);
    expect(BANK_DEGREES).toBeGreaterThan(10);
    expect(BANK_DEGREES).toBeLessThan(35);
  });
});

describe('the loop', () => {
  /** The path's points, in order: the start, then three to a curve (two handles and where it ends). */
  const points = [...STUNT.d.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

  it('is drawn on a straight stretch of the line, long enough for it on any page worth the name', () => {
    expect(LOOP.to).toBeGreaterThan(LOOP.from);
    const x = weave(LOOP.from);
    for (let t = LOOP.from; t <= LOOP.to; t += 0.001) expect(weave(t)).toBeCloseTo(x, 6);
    // The line is furthest left there, so the loop has the lane to its right.
    expect(x).toBeLessThan(0.3);
    // A page 8,000 pixels tall gives the straight at least the drawing's height.
    expect((LOOP.to - LOOP.from) * 8000).toBeGreaterThanOrEqual(STUNT.height);
    // And the bends carry on afterwards from where they stopped.
    expect(Math.abs(weave(LOOP.to + 0.002) - x)).toBeLessThan(0.02);
  });

  it('leaves the straight and comes back to it, heading down the page both times', () => {
    expect(STUNT.d).toMatch(/^M\d+ \d+(C-?\d+ -?\d+ -?\d+ -?\d+ -?\d+ -?\d+)+$/);
    expect((points.length - 1) % 3).toBe(0);
    const last = points.length - 1;
    expect(points[0]).toEqual([STUNT.lineX, 0]);
    expect(points[last]).toEqual([STUNT.lineX, STUNT.height]);
    // The first and last handles are on the straight, so it joins the line without a corner.
    expect(points[1][0]).toBe(STUNT.lineX);
    expect(points[last - 1][0]).toBe(STUNT.lineX);
    for (const [x, y] of points) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(STUNT.width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(STUNT.height);
    }
  });

  it('has no corners: each curve leaves the way the last one arrived', () => {
    for (let i = 3; i < points.length - 1; i += 3) {
      const [ax, ay] = [points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]];
      const [bx, by] = [points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]];
      const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
      expect(turn, `join ${i / 3}`).toBeLessThan(0.08);
    }
  });

  it('goes right round, and crosses its own track', () => {
    // Walk the curves and add up how far the heading turns: a loop is a whole turn more than none.
    const at = (p: number[][], t: number) => {
      const u = 1 - t;
      return [0, 1].map((k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]);
    };
    const walk: number[][] = [];
    for (let i = 0; i + 3 < points.length; i += 3) for (let s = 0; s < 40; s++) walk.push(at(points.slice(i, i + 4), s / 40));
    walk.push(points[points.length - 1]);
    let turned = 0;
    for (let i = 2; i < walk.length; i++) {
      const a = Math.atan2(walk[i - 1][1] - walk[i - 2][1], walk[i - 1][0] - walk[i - 2][0]);
      const b = Math.atan2(walk[i][1] - walk[i - 1][1], walk[i][0] - walk[i - 1][0]);
      let d = b - a;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turned += d;
    }
    // Heading down at both ends, having turned once round on the way (anticlockwise on the screen).
    expect(Math.abs(turned)).toBeCloseTo(2 * Math.PI, 1);
    // It is longer than it is tall, which is what lets the plane run ahead and be carried back.
    let length = 0;
    for (let i = 1; i < walk.length; i++) length += Math.hypot(walk[i][0] - walk[i - 1][0], walk[i][1] - walk[i - 1][1]);
    expect(length).toBeGreaterThan(STUNT.height * 1.4);
    expect(length).toBeLessThan(STUNT.height * 2.2);
    // The oval is not a circle: taller than it is wide, and not centred on the straight.
    const loop = walk.filter(([, y]) => y > 160 && y < 310);
    const xs = loop.map((p) => p[0]);
    expect(Math.max(...xs) - STUNT.lineX).toBeGreaterThan(120);
  });
});
