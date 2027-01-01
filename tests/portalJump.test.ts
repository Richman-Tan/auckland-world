import { describe, expect, it } from 'vitest';
import type { FlightState } from '../src/app/contracts';
import { createFlightSim } from '../src/flight/flightModel';
import { colliderTop } from '../src/flight/guidance';
import { JUMP, type JumpPlan, carry, carryTurn, jumpAt, pastRing, planJump } from '../src/flight/portalJump';
import { FAKE_DIR, REAL_DIR, loadWorld, realMapExists, rng } from './flightWorld';

const DT = 1 / 60;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function startAt(x: number, z: number, y: number, heading: number, extra: Partial<FlightState> = {}): FlightState {
  const sim = createFlightSim();
  sim.reset({ pos: { x, y, z }, heading });
  return Object.assign(sim.state, extra);
}

/** Every frame of a jump at 60 a second, with the camera following the plane through the ring `after` seconds behind it. */
function play(plan: JumpPlan, after = 0.1) {
  const frames = [];
  for (let t = 0; t <= plan.tEnd + DT; t += DT) frames.push({ t, f: jumpAt(plan, t, plan.tEnter + after) });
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

    it('takes two and a half seconds, wherever from and wherever to', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          expect(plan.tEnd).toBeCloseTo(JUMP.approachS + JUMP.emergeS, 6);
          expect(plan.tEnd).toBeLessThan(2.8);
          expect(plan.tEnter).toBeLessThan(plan.tCutBy);
          expect(plan.tCutBy).toBeLessThan(plan.tEnd);
        }
      }
    });

    it('ends on the holding circle, at its height, heading round it, at the speed it is flown at', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          const end = jumpAt(plan, plan.tEnd, plan.tEnter);
          expect(end.done).toBe(true);
          expect(end.pose.pos).toEqual({ x: expect.closeTo(plan.join.x, 3), y: expect.closeTo(plan.join.y, 3), z: expect.closeTo(plan.join.z, 3) });
          expect(Math.hypot(plan.join.x - stop.x, plan.join.z - stop.z)).toBeCloseTo(stop.orbitRadius, 3);
          expect(plan.join.y).toBe(stop.orbitY);
          expect(end.pose.speed).toBeCloseTo(JUMP.holdSpeed, 6);
          expect(end.pose.heading).toBe(plan.join.heading);
          // Clockwise seen from above: the stop is square off the right wing.
          const toStop = Math.atan2(stop.x - plan.join.x, -(stop.z - plan.join.z));
          expect(angle(toStop - plan.join.heading)).toBeCloseTo(Math.PI / 2, 6);
          // And it holds its last frame if asked for a later one.
          expect(jumpAt(plan, plan.tEnd + 5, plan.tEnter).pose).toEqual(end.pose);
        }
      }
    });

    it('never puts the plane in the ground, a building or a landmark where it is seen', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          // Seen before the near ring, and from the moment it is through on the far side of the
          // far one (in the view through the ring at first, and then for real).
          for (const { t, f } of play(plan, 0)) {
            const p = f.pose.pos;
            const top = Math.max(world.solidAt(p.x, p.z), colliderTop(world.colliders, p.x, p.z, 8));
            // The start is wherever the visitor had flown to; from there the rails only climb away.
            const had = state.pos.y - Math.max(world.solidAt(state.pos.x, state.pos.z), colliderTop(world.colliders, state.pos.x, state.pos.z, 8));
            expect(p.y - top, `${stop.id} at ${t.toFixed(2)}s`).toBeGreaterThan(Math.min(12, had - 1));
          }
        }
      }
    });

    it('moves the plane smoothly, and never backwards, on each side of the one crossing', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          const frames = play(plan);
          let crossings = 0;
          for (let i = 1; i < frames.length; i++) {
            const a = frames[i - 1];
            const z = frames[i];
            if (z.f.far !== a.f.far) {
              crossings++;
              continue;
            }
            const moved = Math.hypot(z.f.pose.pos.x - a.f.pose.pos.x, z.f.pose.pos.y - a.f.pose.pos.y, z.f.pose.pos.z - a.f.pose.pos.z);
            // No further in a frame than its speed takes it (with room for the climb).
            expect(moved).toBeLessThan(Math.max(a.f.pose.speed, z.f.pose.speed) * DT * 1.25 + 0.01);
            // Out of the ring it only ever slows to the speed the circle is flown at, never below it on the way.
            if (z.f.through) expect(z.f.pose.speed).toBeGreaterThan(JUMP.holdSpeed * 0.9);
            expect(Math.abs(z.f.pose.pitch)).toBeLessThan(0.7);
          }
          expect(crossings).toBe(1);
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
        expect(first.through).toBe(false);
        expect(first.far).toBe(false);
        // The wings are level by the ring.
        expect(Math.abs(jumpAt(plan, plan.tEnter).pose.bank)).toBeLessThan(0.01);
      }
    });

    it('goes into the near ring faster than it was going, through its middle, and out of the middle of the far one at the same speed', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          expect(plan.v1).toBeGreaterThan(plan.v0);
          expect(plan.v1).toBeGreaterThanOrEqual(JUMP.entrySpeed);
          const into = jumpAt(plan, plan.tEnter - 1e-9).pose;
          expect(Math.hypot(into.pos.x - plan.entry.x, into.pos.y - plan.entry.y, into.pos.z - plan.entry.z)).toBeLessThan(0.01);
          expect(into.speed).toBeCloseTo(plan.v1, 3);
          const out = jumpAt(plan, plan.tEnter, plan.tEnter).pose;
          expect(Math.hypot(out.pos.x - plan.exit.x, out.pos.y - plan.exit.y, out.pos.z - plan.exit.z)).toBeLessThan(0.01);
          expect(out.speed).toBeCloseTo(plan.v1, 3);
          // The rings are big enough to be seen from where the near one opens.
          expect(plan.radius).toBeGreaterThanOrEqual(JUMP.ringRadius);
          expect(plan.radius).toBeLessThanOrEqual(JUMP.ringRadiusMax);
          expect(plan.radius / plan.approachM).toBeGreaterThan(0.06);
        }
      }
    });

    it('comes out with the stop ahead and inside the view', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts) {
          const plan = planJump(state, pace, stop, world);
          const bearing = Math.atan2(stop.x - plan.exit.x, -(stop.z - plan.exit.z));
          // To the right of the nose (the circle is flown clockwise), and well inside a wide screen's 45 degrees.
          const off = angle(bearing - plan.exit.heading);
          expect(off).toBeGreaterThan(0);
          expect(off).toBeLessThan((40 * Math.PI) / 180);
        }
      }
    });

    it('is one doorway: what is some way past the near ring is the same way past the far one', () => {
      for (const stop of stops) {
        for (const { state, pace } of starts.slice(0, 12)) {
          const plan = planJump(state, pace, stop, world);
          const at = carry(plan, plan.entry);
          expect(Math.hypot(at.x - plan.exit.x, at.y - plan.exit.y, at.z - plan.exit.z)).toBeLessThan(1e-6);
          expect(carryTurn(plan)).toBe(plan.exit.heading - plan.entry.heading);
          // The plane is drawn beyond the near ring until the camera follows it through, and
          // where that is carried to is where it is drawn from then on: nothing moves on the screen.
          for (const after of [0.05, 0.2, 0.39]) {
            const t = plan.tEnter + after;
            const before = jumpAt(plan, t, null);
            const since = jumpAt(plan, t, t);
            expect(before.through).toBe(true);
            expect(before.far).toBe(false);
            expect(since.far).toBe(true);
            const moved = carry(plan, before.pose.pos);
            expect(Math.hypot(moved.x - since.pose.pos.x, moved.y - since.pose.pos.y, moved.z - since.pose.pos.z)).toBeLessThan(1e-6);
            expect(angle(before.pose.heading + carryTurn(plan) - since.pose.heading)).toBeCloseTo(0, 9);
            expect(since.pose.speed).toBe(before.pose.speed);
            expect(since.pose.pitch).toBe(before.pose.pitch);
            expect(pastRing(plan, before.pose.pos)).toBeGreaterThan(0);
          }
          // Distances are kept: two points a wingspan apart are still a wingspan apart.
          const p = { x: plan.entry.x + 7, y: plan.entry.y + 2, z: plan.entry.z - 11 };
          const q = { x: plan.entry.x - 6, y: plan.entry.y - 1, z: plan.entry.z + 4 };
          const cp = carry(plan, p);
          const cq = carry(plan, q);
          expect(Math.hypot(cp.x - cq.x, cp.y - cq.y, cp.z - cq.z)).toBeCloseTo(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), 9);
          // Short of the ring on the approach, by as much as there is left to fly.
          expect(pastRing(plan, jumpAt(plan, 0).pose.pos)).toBeCloseTo(-plan.approachM, 6);
        }
      }
    });
  });
}

describe('the rings through a jump', () => {
  const { world, stops } = loadWorld(FAKE_DIR);
  const plan = planJump(startAt(0, 0, world.solidAt(0, 0) + 150, 1), 55, stops[0], world);
  const frames = play(plan);

  it('both spring open together; the near one is left behind at the crossing and the far one closes after the plane', () => {
    expect(jumpAt(plan, 0).entryOpen).toBeCloseTo(0, 6);
    expect(Math.max(...frames.map((x) => x.f.entryOpen))).toBeGreaterThan(1);
    expect(jumpAt(plan, plan.tEnter).entryOpen).toBeCloseTo(1, 3);
    for (const { f } of frames) {
      if (f.far) expect(f.entryOpen).toBe(0);
      // The far one is what is looked through from the start, so it is as open as the near one.
      else expect(f.exitOpen).toBe(f.entryOpen);
    }
    expect(jumpAt(plan, plan.tEnter + JUMP.lingerS, plan.tEnter).exitOpen).toBe(1);
    expect(jumpAt(plan, plan.tEnd, plan.tEnter).exitOpen).toBe(0);
  });

  it('the view through the ring is redrawn every frame for the last stretch, and not at all once the camera is through', () => {
    for (const { t, f } of frames) expect(f.live).toBe(!f.far && t >= plan.tEnter - JUMP.liveS);
    expect(frames.some((x) => x.f.live && !x.f.through)).toBe(true);
    expect(frames.some((x) => x.f.live && x.f.through)).toBe(true);
  });

  it('what is seen through the ring is the true view by the time the plane gets there, and only the stop before that', () => {
    expect(jumpAt(plan, 0).truth).toBe(0);
    expect(jumpAt(plan, plan.tEnter - JUMP.trueFromS).truth).toBe(0);
    expect(jumpAt(plan, plan.tEnter - JUMP.trueByS).truth).toBe(1);
    for (let i = 1; i < frames.length; i++) expect(frames[i].f.truth).toBeGreaterThanOrEqual(frames[i - 1].f.truth);
    for (const { f } of frames) if (f.through) expect(f.truth).toBe(1);
    // It is being redrawn every frame for all of that turn.
    expect(JUMP.liveS).toBeGreaterThanOrEqual(JUMP.trueFromS);
  });

  it('the camera is carried across no earlier than the plane, whenever it is said to have gone', () => {
    // A camera that was somehow past the ring before the plane: the plane still goes first.
    expect(jumpAt(plan, plan.tEnter - 0.2, 0).far).toBe(false);
    expect(jumpAt(plan, plan.tEnter, 0).far).toBe(true);
    // And until it is said to have gone, it has not.
    expect(jumpAt(plan, plan.tEnd, null).far).toBe(false);
  });

  it('the camera is told to pull back only once it is through and the plane is well clear of the ring', () => {
    for (const { t, f } of frames) expect(f.settle).toBe(f.far && t - plan.tEnter >= JUMP.settleS);
  });

  it('a jump out of a time-warped cruise keeps that pace, up to a limit, and gets a longer run out to lose it in', () => {
    const fast = planJump(startAt(0, 0, 300, 1), 55 * 10, stops[0], world);
    expect(fast.v0).toBe(550);
    expect(jumpAt(fast, 0).pose.speed).toBe(550);
    expect(fast.runM).toBeGreaterThanOrEqual(plan.runM);
    expect(planJump(startAt(0, 0, 300, 1), 5000, stops[0], world).v0).toBe(JUMP.paceMax);
    expect(planJump(startAt(0, 0, 300, 1), Number.NaN, stops[0], world).v0).toBeGreaterThan(0);
  });
});
