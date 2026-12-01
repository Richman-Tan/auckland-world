import { describe, expect, it } from 'vitest';
import { ATTRACT_CAMERA, ATTRACT_ROUTE, ATTRACT_SPEED, ATTRACT_START, attractAt, attractCamera, attractClear, attractPath } from '../src/shared/attract';
import { latLonToLocal } from '../src/shared/mapFormat';
import { REAL_DIR, loadWorld, realMapExists } from './flightWorld';

/** A square loop 2 km on a side, clockwise on a north-up map, written in metres through a made-up fit. */
const geo = { ref: { lat: 0, lon: 0 }, toLocal: { x: [0, 0, 1, 0, 0, 0], z: [0, -1, 0, 0, 0, 0] }, toLatLon: { lat: [0, 0, 0, 0, 0, 0], lon: [0, 0, 0, 0, 0, 0] }, maxResidualM: 0 } as never;

describe('the flight behind the title screen', () => {
  it('is a closed loop walked at an even pace, through every waypoint', () => {
    const { meta } = loadWorld(REAL_DIR);
    const path = attractPath(meta.geo);
    const n = path.samples.length / 3;
    expect(path.length).toBeGreaterThan(8000);
    expect(path.length).toBeLessThan(16000);
    let longest = 0;
    let shortest = Infinity;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const d = Math.hypot(path.samples[j * 3] - path.samples[i * 3], path.samples[j * 3 + 1] - path.samples[i * 3 + 1], path.samples[j * 3 + 2] - path.samples[i * 3 + 2]);
      longest = Math.max(longest, d);
      shortest = Math.min(shortest, d);
    }
    // Even steps, including the one that closes the loop.
    expect(longest).toBeLessThan(path.step * 1.2);
    expect(shortest).toBeGreaterThan(path.step * 0.8);
    for (const [lat, lon, y] of ATTRACT_ROUTE) {
      const p = latLonToLocal(meta.geo, lat, lon);
      let near = Infinity;
      for (let i = 0; i < n; i++) near = Math.min(near, Math.hypot(path.samples[i * 3] - p.x, path.samples[i * 3 + 1] - y, path.samples[i * 3 + 2] - p.z));
      expect(near).toBeLessThan(path.step);
    }
    // A lap takes a few minutes: long enough that it does not repeat while someone reads the screen.
    expect(path.length / ATTRACT_SPEED).toBeGreaterThan(180);
  });

  it('points the plane the way it is going, level, and banks it into its turns', () => {
    const { meta } = loadWorld(REAL_DIR);
    const path = attractPath(meta.geo);
    let right = 0;
    let left = 0;
    for (let s = 0; s < path.length; s += 40) {
      const a = attractAt(path, s);
      const b = attractAt(path, s + 12);
      // Twelve metres on, it is twelve metres further along its own heading.
      const along = (b.pos.x - a.pos.x) * Math.sin(a.heading) - (b.pos.z - a.pos.z) * Math.cos(a.heading);
      expect(along).toBeGreaterThan(11);
      expect(Math.abs(a.pitch)).toBeLessThan(0.12);
      expect(Math.abs(a.bank)).toBeLessThanOrEqual(0.62);
      if (a.bank > 0.05) right++;
      if (a.bank < -0.05) left++;
    }
    // The loop goes clockwise round the Sky Tower, so it turns right far more than left.
    expect(right).toBeGreaterThan(left * 2);
    // It wraps: a lap later it is in the same place.
    expect(attractAt(path, 100).pos).toEqual(attractAt(path, 100 + path.length).pos);
    expect(attractAt(path, -50).pos.x).toBeCloseTo(attractAt(path, path.length - 50).pos.x, 3);
  });

  it('banks right in a right-hand turn and left in a left-hand one', () => {
    const clockwise = attractPath(geo, [[1000, -1000, 100], [1000, 1000, 100], [-1000, 1000, 100], [-1000, -1000, 100]]);
    const anticlockwise = attractPath(geo, [[1000, -1000, 100], [-1000, -1000, 100], [-1000, 1000, 100], [1000, 1000, 100]]);
    const mean = (p: typeof clockwise) => {
      let sum = 0;
      for (let s = 0; s < p.length; s += 25) sum += attractAt(p, s).bank;
      return sum;
    };
    expect(mean(clockwise)).toBeGreaterThan(1);
    expect(mean(anticlockwise)).toBeLessThan(-1);
  });

  it('puts the camera behind the plane and to one side, looking past it', () => {
    const pose = { pos: { x: 10, y: 80, z: -20 }, heading: Math.PI / 2, pitch: 0, bank: 0 }; // flying east
    const wide = attractCamera(pose, true);
    // Behind (west of it), above, and to its left (north).
    expect(wide.position[0]).toBeCloseTo(10 - ATTRACT_CAMERA.back, 6);
    expect(wide.position[1]).toBeCloseTo(80 + ATTRACT_CAMERA.up, 6);
    expect(wide.position[2]).toBeCloseTo(-20 - ATTRACT_CAMERA.side, 6);
    // Looking ahead of the plane, so the plane is right of the middle of the picture.
    expect(wide.target[0]).toBeGreaterThan(pose.pos.x + 100);
    const forward = [wide.target[0] - wide.position[0], wide.target[2] - wide.position[2]];
    const toPlane = [pose.pos.x - wide.position[0], pose.pos.z - wide.position[2]];
    // (x east, z south: a positive cross product here is to the right of where the camera looks.)
    expect(forward[0] * toPlane[1] - forward[1] * toPlane[0]).toBeGreaterThan(0);
    // On a tall screen it is straight behind, further back and higher, so the plane sits low in the picture.
    const tall = attractCamera(pose, false);
    expect(tall.position[2]).toBeCloseTo(-20, 6);
    expect(tall.position[0]).toBeLessThan(wide.position[0]);
    expect(tall.position[1]).toBeGreaterThan(wide.position[1]);
    // As the city first appears it starts further out and settles in.
    const start = attractCamera(pose, true, 0);
    expect(start.position[0]).toBeLessThan(wide.position[0] - 50);
    expect(start.position[1]).toBeGreaterThan(wide.position[1] + 30);
    expect(attractCamera(pose, true, 1)).toEqual(wide);
  });

  it('refuses a loop that runs into something or off the map', () => {
    const { meta, world } = loadWorld(REAL_DIR);
    const tower = meta.landmarks.skyTower;
    // Straight through the Sky Tower at half its height.
    const through = attractPath(geo, [[-tower.z - 600, tower.x - 600, 150], [-tower.z + 600, tower.x + 600, 150], [-tower.z + 600, tower.x - 600, 150]]);
    expect(attractClear(through, world)).toBe(false);
    // Skimming the roofs.
    const low = attractPath(meta.geo, ATTRACT_ROUTE.map(([lat, lon]) => [lat, lon, 12] as const));
    expect(attractClear(low, world)).toBe(false);
    // Off the edge.
    const off = attractPath(geo, [[0, 0, 300], [0, meta.bounds.maxX + 500, 300], [500, 0, 300]]);
    expect(attractClear(off, world)).toBe(false);
  });
});

describe.runIf(realMapExists)('the flight behind the title screen, on the real map', () => {
  const { meta, world } = loadWorld(REAL_DIR);
  const path = attractPath(meta.geo);

  it('clears the ground, every building and every landmark, for the plane and for the camera beside it', () => {
    expect(attractClear(path, world)).toBe(true);
    let least = Infinity;
    const n = path.samples.length / 3;
    for (let i = 0; i < n; i++) least = Math.min(least, path.samples[i * 3 + 1] - world.solidAt(path.samples[i * 3], path.samples[i * 3 + 2]));
    expect(least).toBeGreaterThan(35);
    // And the camera, wherever on the loop the plane is, on a wide screen and a tall one.
    for (let s = 0; s < path.length; s += 15) {
      for (const wide of [true, false]) {
        const view = attractCamera(attractAt(path, s), wide);
        expect(view.position[1] - world.solidAt(view.position[0], view.position[2]), `camera at ${Math.round(s)} m`).toBeGreaterThan(10);
        expect(world.hitCollider(view.position[0], view.position[1], view.position[2], 4)).toBeNull();
      }
    }
  });

  it('starts coming up on Westhaven, heading for the city', () => {
    const start = attractAt(path, ATTRACT_START);
    const marina = latLonToLocal(meta.geo, ATTRACT_ROUTE[1][0], ATTRACT_ROUTE[1][1]);
    expect(Math.hypot(start.pos.x - marina.x, start.pos.z - marina.z)).toBeLessThan(500);
    // The Sky Tower is ahead of it, not behind: the skyline is in the first picture.
    const tower = meta.landmarks.skyTower;
    const ahead = (tower.x - start.pos.x) * Math.sin(start.heading) - (tower.z - start.pos.z) * Math.cos(start.heading);
    expect(ahead).toBeGreaterThan(500);
  });

  it('flies low: under 200 m all the way, and under 110 m along the waterfront', () => {
    const n = path.samples.length / 3;
    let highest = 0;
    for (let i = 0; i < n; i++) highest = Math.max(highest, path.samples[i * 3 + 1]);
    expect(highest).toBeLessThan(200);
    const marina = latLonToLocal(meta.geo, ATTRACT_ROUTE[1][0], ATTRACT_ROUTE[1][1]);
    let over = Infinity;
    for (let i = 0; i < n; i++) if (Math.hypot(path.samples[i * 3] - marina.x, path.samples[i * 3 + 2] - marina.z) < 40) over = Math.min(over, path.samples[i * 3 + 1]);
    expect(over).toBeLessThan(110);
  });
});
