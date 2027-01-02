import { describe, expect, it } from 'vitest';
import { AUTOPILOT, createAutopilot, cruiseSeconds, flightSeconds, settleSeconds } from '../src/flight/autopilot';
import { createFlightSim } from '../src/flight/flightModel';
import { FAKE_DIR, loadWorld, rng } from './flightWorld';

const { meta, world, stops } = loadWorld(FAKE_DIR);
const DT = 1 / 60;
const byId = (id: string) => stops.find((s) => s.id === id)!;

describe('autopilot behaviour', () => {
  it('goes through climb, cruise, descend, arrive; never teleports; warp stays in range', () => {
    const target = byId('study');
    const sim = createFlightSim();
    sim.reset({ pos: { x: -2400, y: world.solidAt(-2400, 1800) + 80, z: 1800 }, heading: 0 });
    const ap = createAutopilot(target, world, sim.state);
    const phases: string[] = [];
    let maxJump = 0;
    let lastProgress = 0;
    let maxWarp = 0;
    let t = 0;
    const cruise: number[] = [];
    while (!ap.status().arrived && t < 120) {
      const before = { ...sim.state.pos };
      const controls = ap.update(sim.state, world);
      // It never boosts: time warp is what shortens the trip, and a boost that comes and goes would
      // be the plane surging and sagging several times a second once time is sped up.
      expect(controls.boost).toBe(false);
      sim.step(DT, controls, world);
      if (ap.status().phase === 'cruise' && t > 6) cruise.push(sim.state.speed);
      t += DT;
      maxJump = Math.max(maxJump, Math.hypot(sim.state.pos.x - before.x, sim.state.pos.y - before.y, sim.state.pos.z - before.z));
      const s = ap.status();
      if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
      expect(s.warp).toBeGreaterThanOrEqual(1);
      expect(s.warp).toBeLessThanOrEqual(AUTOPILOT.warpMax);
      expect(s.etaS).toBeGreaterThanOrEqual(0);
      expect(s.progress).toBeGreaterThanOrEqual(lastProgress - 0.02);
      lastProgress = s.progress;
      maxWarp = Math.max(maxWarp, s.warp);
    }
    expect(ap.status().arrived).toBe(true);
    expect(ap.status().progress).toBe(1);
    expect(phases).toEqual(['climb', 'cruise', 'descend', 'arrive']);
    expect(maxJump).toBeLessThan(130 / 60 + 0.5); // no teleporting
    expect(maxWarp).toBeGreaterThan(4);
    // On the cruise its speed holds steady, within a few metres a second.
    expect(cruise.length).toBeGreaterThan(60);
    expect(Math.max(...cruise) - Math.min(...cruise)).toBeLessThan(8);
  });

  it('detours around the Sky Tower when it is on the straight line', () => {
    const st = meta.landmarks.skyTower;
    const target = byId('talk'); // north-west of the tower
    // start south-east of the tower on the line through it to the target
    const dx = target.x - st.x;
    const dz = target.z - st.z;
    const l = Math.hypot(dx, dz);
    const sx = st.x - (dx / l) * 1500;
    const sz = st.z - (dz / l) * 1500;
    const sim = createFlightSim();
    sim.reset({ pos: { x: sx, y: world.solidAt(sx, sz) + 250, z: sz }, heading: Math.atan2(dx, -dz) });
    const ap = createAutopilot(target, world, sim.state);
    let minD = Infinity;
    let collisions = 0;
    let t = 0;
    while (!ap.status().arrived && t < 120) {
      if (sim.step(DT, ap.update(sim.state, world), world).collided) collisions++;
      t += DT;
      minD = Math.min(minD, Math.hypot(sim.state.pos.x - st.x, sim.state.pos.z - st.z));
    }
    expect(ap.status().arrived).toBe(true);
    expect(collisions).toBe(0);
    expect(minD).toBeGreaterThan(110);
  });

  it('flies to the Sky Tower stop itself and holds the orbit without touching it', () => {
    const target = byId('projects');
    const sim = createFlightSim();
    sim.reset({ pos: { x: 1800, y: world.solidAt(1800, 1500) + 80, z: 1500 }, heading: 3 });
    const ap = createAutopilot(target, world, sim.state);
    let t = 0;
    let collisions = 0;
    while (!ap.status().arrived && t < 120) {
      if (sim.step(DT, ap.update(sim.state, world), world).collided) collisions++;
      t += DT;
    }
    expect(ap.status().arrived).toBe(true);
    expect(collisions).toBe(0);
  });
});

describe('the time to go', () => {
  it('the cruise is timed at the pace it will be flown at: the sum of small steps says the same', () => {
    const speed = 55;
    const bySteps = (from: number, to: number) => {
      let t = 0;
      for (let r = from; r > to; r -= 0.5) t += 0.5 / speed / Math.min(AUTOPILOT.warpMax, Math.max(AUTOPILOT.warpCruiseMin, r / AUTOPILOT.warpPerM));
      return t;
    };
    for (const [from, to] of [[6000, 0], [6000, 3000], [2600, 780], [2000, 900], [700, 100], [3100, 500]]) {
      expect(cruiseSeconds(from, to, speed)).toBeCloseTo(bySteps(from, to), 1);
    }
    // nothing to fly is no time, and it adds up
    expect(cruiseSeconds(500, 500, speed)).toBe(0);
    expect(cruiseSeconds(500, 900, speed)).toBe(0);
    expect(cruiseSeconds(5000, 2000, speed) + cruiseSeconds(2000, 300, speed)).toBeCloseTo(cruiseSeconds(5000, 300, speed), 6);
  });

  it('a flight is its climb, its cruise and its descent; the flight is to the circle, not the stop', () => {
    const speed = 50;
    // at the edge of the circle already, or inside it: nothing left to fly
    expect(flightSeconds(200, 0, 0, 200, speed)).toBe(0);
    expect(flightSeconds(120, 300, 300, 200, speed)).toBe(0);
    // 400 m of descent beyond the circle, at twice the pace: 4 s
    expect(flightSeconds(600, 0, 400, 200, speed)).toBeCloseTo(4, 6);
    // a climb is slower than the cruise it delays
    expect(flightSeconds(4000, 600, 400, 200, speed)).toBeGreaterThan(flightSeconds(4000, 0, 400, 200, speed));
    // and a short hop cannot descend further than there is to go
    expect(flightSeconds(300, 0, 5000, 200, speed)).toBeCloseTo(1, 6);
  });

  it('settling onto the circle is a moment at the right height, and a spiral when it is far above or below', () => {
    const speed = 55;
    const moment = settleSeconds(0, speed);
    expect(moment).toBeGreaterThan(1);
    expect(moment).toBeLessThan(2);
    // near enough in height is the same moment, above or below
    expect(settleSeconds(20, speed)).toBe(moment);
    expect(settleSeconds(-20, speed)).toBe(moment);
    // 300 m to gain at the descent angle, in real time: about half a minute
    const spiral = settleSeconds(300, speed);
    expect(spiral).toBeGreaterThan(20);
    expect(spiral).toBeLessThan(40);
    expect(settleSeconds(-300, speed)).toBe(spiral);
    expect(settleSeconds(150, speed)).toBeLessThan(spiral);
  });

  it('says about what the flight then takes, from its first second to its last', () => {
    // It used to be the distance left at the pace of the moment: a second into a flight it said
    // three times too long (the climb is slow), and a third of the way through, half what was left.
    // The hardest are short hops to the Sky Tower's stop, 300 m up: most of those is the spiral.
    const rand = rng(11);
    const b = meta.bounds;
    const off: number[] = [];
    for (let i = 0; i < 6; i++) {
      const x = b.minX + 400 + rand() * (b.maxX - b.minX - 800);
      const z = b.minZ + 400 + rand() * (b.maxZ - b.minZ - 800);
      for (const stop of stops) {
        const sim = createFlightSim();
        sim.reset({ pos: { x, y: world.solidAt(x, z) + 80, z }, heading: rand() * Math.PI * 2 });
        const ap = createAutopilot(stop, world, sim.state);
        const said: { real: number; etaS: number }[] = [];
        // The seconds a visitor waits: a step of the simulation at a warp of 10 takes a tenth as long.
        let real = 0;
        for (let t = 0; t < 120 && !ap.status().arrived; t += DT) {
          sim.step(DT, ap.update(sim.state, world), world);
          const s = ap.status();
          real += DT / Math.max(1, s.warp);
          said.push({ real, etaS: s.etaS });
        }
        expect(ap.status().arrived).toBe(true);
        if (real < 4) continue; // begun beside the stop: nothing to estimate
        for (const at of [1, real / 3, (real * 2) / 3]) {
          const e = said.find((l) => l.real >= at)!;
          off.push(Math.abs(e.etaS - (real - e.real)));
        }
      }
    }
    off.sort((p, q) => p - q);
    expect(off.length).toBeGreaterThan(30);
    // half of them within a second, nine in ten within three, and none wildly out
    expect(off[Math.floor(off.length / 2)]).toBeLessThan(1);
    expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(3);
    expect(off[off.length - 1]).toBeLessThan(10);
  });
});
