import { describe, expect, it } from 'vitest';
import type { FlightState } from '../src/app/contracts';
import { createFlightSim } from '../src/flight/flightModel';
import { colliderTop } from '../src/flight/guidance';
import { JUMP, type JumpPlan, jumpAt, planJump } from '../src/flight/portalJump';
import { FAKE_DIR, REAL_DIR, loadWorld, realMapExists, rng } from './flightWorld';

const DT = 1 / 60;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function startAt(x: number, z: number, y: number, heading: number, extra: Partial<FlightState> = {}): FlightState {
  const sim = createFlightSim();
  sim.reset({ pos: { x, y, z }, heading });
  return Object.assign(sim.state, extra);
}

/** Every frame of a jump at 60 a second, and the moves between them. */
function play(plan: JumpPlan) {
  const frames = [];
  for (let t = 0; t <= plan.tEnd + DT; t += DT) frames.push({ t, f: jumpAt(plan, t) });
  return frames;
}

for (const [name, dir, present] of [
  ['the test map', FAKE_DIR, true],
  ['the real map', REAL_DIR, realMapExists],
] as const) {
  describe.runIf(present)(`a jump over ${name}`, () => {
    const { world, stops, meta } = loadWorld(dir);
    const rand = rng(20270101);
    const b = meta.bounds;
    /** Starts all over the map: low over the ground, high, banked, climbing, and as fast as a warped cruise. */
    const starts = Array.from({ length: 40 }, (_, i) => {
      const x = b.minX + (b.maxX - b.minX) * (0.08 + 0.84 * rand());
      const z = b.minZ + (b.maxZ - b.minZ) * (0.08 + 0.84 * rand());
      const y = world.solidAt(x, z) + 45 + 300 * rand();
      const state = startAt(x, z, y, rand() * Math.PI * 2, { bank: (rand() - 0.5) * 1.2, pitch: (rand() - 0.5) * 0.5 });
      return { state, pace: i % 3 === 0 ? 55 * 10 : 35 + 90 * rand() };
    });

    it('takes about three seconds, wherever from and wherever to', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          expect(plan.tEnd).toBeCloseTo(JUMP.approachS + JUMP.tunnelS + JUMP.revealS + JUMP.emergeS, 6);
          expect(plan.tEnd).toBeLessThan(3.3);
          expect(plan.tEnter).toBeLessThan(plan.tCut);
          expect(plan.tCut).toBeLessThan(plan.tExit);
          expect(plan.tExit).toBeLessThan(plan.tRing);
        }
      }
    });

    it('ends on the holding circle, at its height, heading round it, at the speed it is flown at', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          const end = jumpAt(plan, plan.tEnd);
          expect(end.done).toBe(true);
          expect(end.pose.pos).toEqual({ x: expect.closeTo(plan.join.x, 3), y: expect.closeTo(plan.join.y, 3), z: expect.closeTo(plan.join.z, 3) });
          expect(Math.hypot(plan.join.x - stop.x, plan.join.z - stop.z)).toBeCloseTo(stop.orbitRadius, 3);
          expect(plan.join.y).toBe(stop.orbitY);
          expect(end.pose.speed).toBeCloseTo(JUMP.holdSpeed, 6);
          // Clockwise seen from above: the stop is square off the right wing.
          const toStop = Math.atan2(stop.x - plan.join.x, -(stop.z - plan.join.z));
          expect(angle(toStop - plan.join.heading)).toBeCloseTo(Math.PI / 2, 6);
          // And it holds its last frame if asked for a later one.
          expect(jumpAt(plan, plan.tEnd + 5).pose).toEqual(end.pose);
        }
      }
    });

    it('never puts the plane in the ground, a building or a landmark while it can be seen', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          for (const { t, f } of play(plan)) {
            // Under the cover the plane is not drawn to anyone; either side of it, it is.
            if (t > plan.tEnter && t < plan.tExit) continue;
            const p = f.pose.pos;
            const top = Math.max(world.solidAt(p.x, p.z), colliderTop(world.colliders, p.x, p.z, 8));
            // The start is wherever the visitor had flown to; from there the rails only climb away.
            const had = state.pos.y - Math.max(world.solidAt(state.pos.x, state.pos.z), colliderTop(world.colliders, state.pos.x, state.pos.z, 8));
            expect(p.y - top, `${stop.id} at ${t.toFixed(2)}s`).toBeGreaterThan(Math.min(12, had - 1));
          }
        }
      }
    });

    it('moves the plane smoothly on each side of the one cut, which the cover hides', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          const frames = play(plan);
          let cuts = 0;
          for (let i = 1; i < frames.length; i++) {
            const a = frames[i - 1];
            const z = frames[i];
            const moved = Math.hypot(z.f.pose.pos.x - a.f.pose.pos.x, z.f.pose.pos.y - a.f.pose.pos.y, z.f.pose.pos.z - a.f.pose.pos.z);
            if (z.f.far !== a.f.far) {
              cuts++;
              // Fully covered on both sides of the cut.
              expect(a.f.close).toBe(1);
              expect(a.f.open).toBe(0);
              expect(z.f.close).toBe(1);
              expect(z.f.open).toBe(0);
              continue;
            }
            // No further in a frame than its speed takes it (with room for the climb).
            expect(moved).toBeLessThan(Math.max(a.f.pose.speed, z.f.pose.speed) * DT * 1.25 + 0.01);
            expect(Math.abs(z.f.pose.speed - a.f.pose.speed)).toBeLessThan(12);
            expect(Math.abs(z.f.pose.pitch)).toBeLessThan(0.7);
          }
          expect(cuts).toBe(1);
        }
      }
    });

    it('starts from exactly where the plane is, as it is flying', () => {
      for (const { state, pace } of starts.slice(0, 8)) {
        const plan = planJump(state, pace, stops[0], world);
        const first = jumpAt(plan, 0);
        expect(first.pose.pos).toEqual({ x: expect.closeTo(state.pos.x, 6), y: expect.closeTo(state.pos.y, 6), z: expect.closeTo(state.pos.z, 6) });
        expect(first.pose.heading).toBe(state.heading);
        expect(first.pose.bank).toBeCloseTo(state.bank, 6);
        expect(first.far).toBe(false);
        expect(first.close).toBe(0);
        // The wings are level by the ring.
        expect(Math.abs(jumpAt(plan, plan.tEnter).pose.bank)).toBeLessThan(0.01);
      }
    });

    it('goes into the near ring faster than it was going, and through the middle of both', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          expect(plan.v1).toBeGreaterThan(plan.v0);
          expect(plan.v1).toBeGreaterThanOrEqual(JUMP.entrySpeed);
          const into = jumpAt(plan, plan.tEnter).pose.pos;
          expect(Math.hypot(into.x - plan.entry.x, into.y - plan.entry.y, into.z - plan.entry.z)).toBeLessThan(0.01);
          const out = jumpAt(plan, plan.tRing).pose.pos;
          expect(Math.hypot(out.x - plan.exit.x, out.y - plan.exit.y, out.z - plan.exit.z)).toBeLessThan(0.01);
          // The near ring is big enough to be seen from where it opens, and clear of the rooftops.
          expect(plan.entryRadius).toBeGreaterThanOrEqual(JUMP.ringRadius);
          expect(plan.entryRadius).toBeLessThanOrEqual(JUMP.ringRadiusMax);
          expect(plan.entryRadius / plan.approachM).toBeGreaterThan(0.06);
        }
      }
    });

    it('shows the far ring ahead of the plane when the cover starts to clear, with the stop beyond it', () => {
      for (const stop of stops) {
        const plan = planJump(starts[0].state, starts[0].pace, stop, world);
        const seen = jumpAt(plan, plan.tExit);
        const ahead = (plan.exit.x - seen.pose.pos.x) * Math.sin(plan.exit.heading) - (plan.exit.z - seen.pose.pos.z) * Math.cos(plan.exit.heading);
        expect(ahead).toBeGreaterThan(40);
        expect(seen.exitOpen).toBe(1);
        expect(seen.open).toBe(0);
        // The stop is in front of the plane, not behind it.
        const toStop = (stop.x - seen.pose.pos.x) * Math.sin(plan.exit.heading) - (stop.z - seen.pose.pos.z) * Math.cos(plan.exit.heading);
        expect(toStop).toBeGreaterThan(plan.runM * 0.5);
      }
    });
  });
}

describe('the cover and the rings through a jump', () => {
  const { world, stops } = loadWorld(FAKE_DIR);
  const plan = planJump(startAt(0, 0, world.solidAt(0, 0) + 150, 1), 55, stops[0], world);
  const frames = play(plan);

  it('the cover closes once and clears once, and is gone by the end', () => {
    let closed = false;
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].f.close).toBeGreaterThanOrEqual(frames[i - 1].f.close);
      expect(frames[i].f.open).toBeGreaterThanOrEqual(frames[i - 1].f.open);
      if (frames[i].f.close === 1 && frames[i].f.open === 0) closed = true;
    }
    expect(closed).toBe(true);
    expect(frames[0].f.close).toBe(0);
    expect(frames[frames.length - 1].f.open).toBe(1);
    // It starts to close just before the plane reaches the ring, not after.
    expect(jumpAt(plan, plan.tEnter).close).toBeGreaterThan(0);
    expect(jumpAt(plan, plan.tEnter - 0.1).close).toBe(0);
  });

  it('the near ring springs open ahead and is gone after the cut; the far ring closes behind the plane', () => {
    expect(jumpAt(plan, 0).entryOpen).toBeCloseTo(0, 6);
    expect(Math.max(...frames.map((x) => x.f.entryOpen))).toBeGreaterThan(1);
    expect(jumpAt(plan, plan.tEnter).entryOpen).toBeCloseTo(1, 3);
    for (const { f } of frames) {
      if (f.far) expect(f.entryOpen).toBe(0);
      else expect(f.exitOpen).toBe(0);
    }
    expect(jumpAt(plan, plan.tRing + JUMP.lingerS).exitOpen).toBe(1);
    expect(jumpAt(plan, plan.tEnd).exitOpen).toBe(0);
  });

  it('the camera is told to pull back only once the plane is through the far ring', () => {
    for (const { t, f } of frames) expect(f.settle).toBe(t - plan.tRing >= JUMP.settleS);
  });

  it('a jump out of a time-warped cruise keeps that pace, up to a limit', () => {
    const fast = planJump(startAt(0, 0, 300, 1), 55 * 10, stops[0], world);
    expect(fast.v0).toBe(550);
    expect(jumpAt(fast, 0).pose.speed).toBe(550);
    expect(planJump(startAt(0, 0, 300, 1), 5000, stops[0], world).v0).toBe(JUMP.paceMax);
    expect(planJump(startAt(0, 0, 300, 1), Number.NaN, stops[0], world).v0).toBeGreaterThan(0);
  });
});
