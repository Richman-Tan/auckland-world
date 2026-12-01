import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CAR_CAP, NEAR_RADIUS, detailLadder } from '../src/shared/detail';
import { type Bounds, type MapMeta, type RoadWay, decodeRoads, decodeTerrain, encodeRoads, latLonToLocal } from '../src/shared/mapFormat';
import { LANE_WIDTH, ROAD_CLASSES, carriagewayHalfWidth, footpathWidth, roadFlags } from '../src/shared/roads';
import { buildRibbons, ribbonLift } from '../src/world/ribbons';
import { sampleTerrainMesh } from '../src/world/terrainMesh';
import { CAR_SIZE, LANE_SIZE, STATION_SIZE, TRAFFIC, TRAFFIC_END_FADE, type TrafficField, buildTraffic, carPose, laneAcross, lanesEachWay, placeTraffic, roadChains } from '../src/world/traffic';
import { REAL_DIR, realMapExists } from './flightWorld';

const cls = (name: (typeof ROAD_CLASSES)[number]) => ROAD_CLASSES.indexOf(name);
const BOUNDS: Bounds = { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000 };
const flat = () => 5;
const roads = (ways: RoadWay[]) => decodeRoads(encodeRoads(ways));
const way = (name: (typeof ROAD_CLASSES)[number], lanes: number, oneway: boolean, line: number[]): RoadWay => ({ cls: cls(name), flags: roadFlags(lanes, oneway, false), line });

/** Every lane's stations, as [x, y, z, d] rows. */
function laneStations(f: TrafficField, l: number): number[][] {
  const rows: number[][] = [];
  for (let s = f.laneStart[l]; s < f.laneStart[l + 1]; s++) rows.push([...f.stations.subarray(s * STATION_SIZE, (s + 1) * STATION_SIZE)]);
  return rows;
}
const laneLength = (f: TrafficField, l: number) => f.lanes[l * LANE_SIZE];
const laneSpeed = (f: TrafficField, l: number) => f.lanes[l * LANE_SIZE + 1];

describe('joining roads into chains', () => {
  it('joins ways that carry straight on, whichever way each was drawn', () => {
    const chains = roadChains(
      roads([
        way('primary', 2, false, [0, 0, 100, 0]),
        // Drawn backwards: it ends where the first one ends.
        way('primary', 2, false, [200, 0, 100, 0]),
        way('primary', 2, false, [200, 0, 300, 10]),
      ]),
    );
    expect(chains).toHaveLength(1);
    expect(chains[0].ways).toEqual([0, 1, 2]);
    expect(chains[0].line).toEqual([0, 0, 100, 0, 200, 0, 300, 10]);
    expect(chains[0].oneway).toBe(false);
  });

  it('never takes a one-way road backwards', () => {
    // Two one-way carriageways that meet head on do not make one road.
    const headOn = roadChains(roads([way('motorway', 3, true, [0, 0, 100, 0]), way('motorway', 3, true, [200, 0, 100, 0])]));
    expect(headOn).toHaveLength(2);
    // One after the other, they do, in the direction of travel, whichever is listed first.
    for (const order of [[0, 1], [1, 0]]) {
      const ways = [way('motorway', 3, true, [0, 0, 100, 0]), way('motorway', 3, true, [100, 0, 200, 0])];
      const chains = roadChains(roads(order.map((i) => ways[i])));
      expect(chains).toHaveLength(1);
      expect(chains[0].line).toEqual([0, 0, 100, 0, 200, 0]);
    }
  });

  it('keeps apart roads of different classes, one-way from two-way, and a road from a side turning', () => {
    expect(roadChains(roads([way('primary', 2, false, [0, 0, 100, 0]), way('secondary', 2, false, [100, 0, 200, 0])]))).toHaveLength(2);
    expect(roadChains(roads([way('primary', 2, false, [0, 0, 100, 0]), way('primary', 1, true, [100, 0, 200, 0])]))).toHaveLength(2);
    // A right angle is a junction, not the road carrying on.
    expect(roadChains(roads([way('primary', 2, false, [0, 0, 100, 0]), way('primary', 2, false, [100, 0, 100, 100])]))).toHaveLength(2);
  });

  it('takes the straighter branch at a fork, and leaves the other as its own road', () => {
    const chains = roadChains(roads([way('trunk', 2, true, [0, 0, 100, 0]), way('trunk', 2, true, [100, 0, 180, 60]), way('trunk', 2, true, [100, 0, 200, 8])]));
    expect(chains).toHaveLength(2);
    const through = chains.find((c) => c.ways.includes(0));
    expect(through?.ways).toEqual([0, 2]);
  });

  it('carries the number of lanes stretch by stretch, and leaves out roads with no traffic', () => {
    const chains = roadChains(
      roads([way('motorway', 3, true, [0, 0, 100, 0, 200, 0]), way('motorway', 4, true, [200, 0, 300, 0]), way('residential', 2, false, [0, 50, 100, 50]), way('rail', 1, false, [0, 90, 100, 90])]),
    );
    expect(chains).toHaveLength(1);
    expect(chains[0].lanes).toEqual([3, 3, 4, 4]);
    expect(TRAFFIC[cls('residential')]).toBeUndefined();
    expect(TRAFFIC[cls('rail')]).toBeUndefined();
  });
});

describe('lanes', () => {
  it('splits a two-way road down the middle and gives a one-way road all its lanes', () => {
    expect(lanesEachWay(2, false)).toEqual({ forward: 1, back: 1 });
    expect(lanesEachWay(4, false)).toEqual({ forward: 2, back: 2 });
    expect(lanesEachWay(3, false)).toEqual({ forward: 1, back: 1 });
    expect(lanesEachWay(1, false)).toEqual({ forward: 1, back: 0 });
    expect(lanesEachWay(3, true)).toEqual({ forward: 3, back: 0 });
  });

  it('puts each lane midway between the lines the ribbon paints', () => {
    // Even: the centre line is at 0 and the lanes sit half a lane either side of each line.
    expect(laneAcross(4, false, 0, true)).toBeCloseTo(-LANE_WIDTH / 2, 6);
    expect(laneAcross(4, false, 1, true)).toBeCloseTo(-LANE_WIDTH * 1.5, 6);
    expect(laneAcross(4, false, 1, false)).toBeCloseTo(LANE_WIDTH * 1.5, 6);
    // Odd: the middle lane straddles the centre and is left empty.
    expect(laneAcross(3, false, 0, true)).toBeCloseTo(-LANE_WIDTH, 6);
    expect(laneAcross(3, false, 0, false)).toBeCloseTo(LANE_WIDTH, 6);
    // One-way: counted from the left kerb, symmetric about the middle.
    expect([0, 1, 2].map((k) => laneAcross(3, true, k, true))).toEqual([-LANE_WIDTH, 0, LANE_WIDTH]);
    expect(laneAcross(1, false, 0, true)).toBe(0);
    // Every lane is inside the seal.
    for (const [lanes, oneway] of [[2, false], [4, false], [6, false], [3, true], [5, true]] as const) {
      const each = lanesEachWay(lanes, oneway);
      const half = carriagewayHalfWidth(cls('motorway'), roadFlags(lanes, oneway, false));
      for (let k = 0; k < each.forward; k++) expect(Math.abs(laneAcross(lanes, oneway, k, true)) + 1.4).toBeLessThan(half + 0.01);
      for (let k = 0; k < each.back; k++) expect(Math.abs(laneAcross(lanes, oneway, k, false)) + 1.4).toBeLessThan(half + 0.01);
    }
  });

  it('keeps left: northbound traffic is on the west side of the road', () => {
    // North is -z and east is +x.
    const f = buildTraffic(roads([way('primary', 2, false, [0, 500, 0, -500])]), flat, BOUNDS);
    expect(f.laneCount).toBe(2);
    for (let l = 0; l < f.laneCount; l++) {
      const st = laneStations(f, l);
      const north = st[st.length - 1][2] < st[0][2];
      for (const [x] of st) expect(x).toBeCloseTo(north ? -LANE_WIDTH / 2 : LANE_WIDTH / 2, 4);
      expect(laneLength(f, l)).toBeCloseTo(1000, 3);
    }
    // One lane each way.
    const ends = [0, 1].map((l) => laneStations(f, l)).map((st) => Math.sign(st[st.length - 1][2] - st[0][2]));
    expect(ends.sort()).toEqual([-1, 1]);
  });

  it('gives a one-way road lanes that all run its way', () => {
    const f = buildTraffic(roads([way('motorway', 3, true, [-400, 0, 400, 0])]), flat, BOUNDS);
    expect(f.laneCount).toBe(3);
    const zs = [0, 1, 2].map((l) => {
      const st = laneStations(f, l);
      expect(st[st.length - 1][0]).toBeGreaterThan(st[0][0]);
      return st[0][2];
    });
    // Heading east, the left kerb is to the north (-z).
    expect(zs.map((z) => Math.round(z * 100) / 100)).toEqual([-LANE_WIDTH, 0, LANE_WIDTH]);
  });

  it('starts and ends a lane where the road widens and narrows, and carries the others through', () => {
    const f = buildTraffic(roads([way('motorway', 2, true, [0, 0, 300, 0]), way('motorway', 3, true, [300, 0, 600, 0]), way('motorway', 2, true, [600, 0, 900, 0])]), flat, BOUNDS);
    const lengths = Array.from({ length: f.laneCount }, (_, l) => Math.round(laneLength(f, l))).sort((a, b) => a - b);
    // Two lanes all the way through, and a third only on the middle stretch.
    expect(lengths[0]).toBeLessThanOrEqual(300);
    expect(lengths[0]).toBeGreaterThan(250);
    expect(lengths.slice(1).every((l) => l >= 899 && l <= 905)).toBe(true);
    expect(f.laneCount).toBe(3);
  });

  it('lies on the ribbon that is drawn for the road, across a slope and round a bend', () => {
    const tilted = (x: number, z: number) => 20 + z * 0.15 + x * 0.04;
    const r = roads([way('primary', 4, false, [-300, -40, -100, 0, 100, 60, 320, 40])]);
    const f = buildTraffic(r, tilted, BOUNDS);
    const ribbon = buildRibbons(r, tilted, BOUNDS);
    expect(f.laneCount).toBe(4);
    // The ribbon is flat from edge to edge at each station, so a lane's height there is on the line between the two edge vertices.
    const edge = carriagewayHalfWidth(cls('primary'), roadFlags(4, false, false)) + footpathWidth(cls('primary'));
    for (let l = 0; l < f.laneCount; l++) {
      for (const [x, y, z] of laneStations(f, l)) {
        // The nearest ribbon station: the pair of edge vertices whose midpoint is closest.
        let best = Infinity;
        let at = 0;
        for (let v = 0; v < ribbon.positions.length / 3; v += 2) {
          const mx = (ribbon.positions[v * 3] + ribbon.positions[v * 3 + 3]) / 2;
          const mz = (ribbon.positions[v * 3 + 2] + ribbon.positions[v * 3 + 5]) / 2;
          const d = Math.hypot(mx - x, mz - z);
          if (d < best) {
            best = d;
            at = v;
          }
        }
        const [lx, ly, lz, rx, ry, rz] = ribbon.positions.subarray(at * 3, at * 3 + 6);
        const t = ((x - lx) * (rx - lx) + (z - lz) * (rz - lz)) / ((rx - lx) ** 2 + (rz - lz) ** 2);
        expect(t).toBeGreaterThan(0);
        expect(t).toBeLessThan(1);
        expect(Math.hypot(lx + (rx - lx) * t - x, lz + (rz - lz) * t - z)).toBeLessThan(0.01);
        expect(y).toBeCloseTo(ly + (ry - ly) * t, 3);
      }
    }
    expect(edge).toBeGreaterThan(2 * LANE_WIDTH);
    // And on flat ground a lane is simply at the road's lift above it.
    const level = buildTraffic(r, flat, BOUNDS);
    for (const [, y] of laneStations(level, 0)) expect(y).toBeCloseTo(5 + ribbonLift(cls('primary')), 5);
  });

  it('leaves out what is off the map', () => {
    const small: Bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
    const f = buildTraffic(roads([way('motorway', 2, true, [-400, 0, 400, 0])]), flat, small);
    for (let l = 0; l < f.laneCount; l++) for (const [x] of laneStations(f, l)) expect(Math.abs(x)).toBeLessThanOrEqual(100);
    expect(f.laneCount).toBe(2);
  });
});

describe('cars', () => {
  const street = roads([way('motorway', 3, true, [-2000, 0, 2000, 0]), way('secondary', 2, false, [0, -1500, 0, 1500])]);
  const f = buildTraffic(street, flat, BOUNDS);

  it('are as far apart as their road says, and never close to the one in front', () => {
    for (let l = 0; l < f.laneCount; l++) {
      const length = laneLength(f, l);
      const at = [...f.carAt.subarray(f.carStart[l], f.carStart[l + 1])].sort((a, b) => a - b);
      const gap = length > 3500 ? TRAFFIC[cls('motorway')].gap : TRAFFIC[cls('secondary')].gap;
      expect(at.length).toBe(Math.floor(length / gap));
      for (let i = 0; i < at.length; i++) {
        // Round the end of the lane and back to the start, too.
        const next = i + 1 < at.length ? at[i + 1] : at[0] + length;
        expect(next - at[i]).toBeGreaterThan(gap * 0.39);
      }
    }
    expect(f.carCount).toBe(f.carStart[f.laneCount]);
  });

  it('drive forwards along their lane at its speed, pointing the way they go', () => {
    for (let l = 0; l < f.laneCount; l++) {
      const i = f.carStart[l];
      const speed = laneSpeed(f, l);
      const rule = laneLength(f, l) > 3500 ? TRAFFIC[cls('motorway')] : TRAFFIC[cls('secondary')];
      expect(speed).toBeGreaterThanOrEqual(rule.speed * 0.9);
      expect(speed).toBeLessThanOrEqual(rule.speed * 1.1);
      // A time when it is in the middle of its lane, well away from the ends.
      const t0 = (laneLength(f, l) / 2 - f.carAt[i]) / speed;
      const a = carPose(f, l, i, t0);
      const b = carPose(f, l, i, t0 + 2);
      expect(Math.hypot(b[0] - a[0], b[2] - a[2])).toBeCloseTo(speed * 2, 2);
      // Heading: 0 is north (-z), clockwise.
      expect((b[0] - a[0]) * Math.sin(a[3]) - (b[2] - a[2]) * Math.cos(a[3])).toBeCloseTo(speed * 2, 2);
      expect(a[4]).toBeCloseTo(0, 6);
      expect(a[5]).toBe(1);
    }
  });

  it('tip up a hill and down the other side', () => {
    const hill = (x: number) => 50 - Math.abs(x) * 0.1;
    const h = buildTraffic(roads([way('primary', 2, true, [-600, 0, 600, 0])]), hill, BOUNDS);
    const speed = laneSpeed(h, 0);
    const i = h.carStart[0];
    const up = carPose(h, 0, i, (300 - h.carAt[i]) / speed);
    const down = carPose(h, 0, i, (900 - h.carAt[i]) / speed);
    expect(up[4]).toBeCloseTo(Math.atan(0.1), 2);
    expect(down[4]).toBeCloseTo(-Math.atan(0.1), 2);
  });

  it('shrink away at the end of a lane and grow in at its start, and come round again', () => {
    const l = 0;
    const i = f.carStart[l];
    const speed = laneSpeed(f, l);
    const length = laneLength(f, l);
    const when = (s: number) => (s - f.carAt[i]) / speed;
    expect(carPose(f, l, i, when(0.001))[5]).toBeLessThan(0.01);
    expect(carPose(f, l, i, when(TRAFFIC_END_FADE / 2))[5]).toBeCloseTo(0.5, 3);
    expect(carPose(f, l, i, when(TRAFFIC_END_FADE + 1))[5]).toBe(1);
    expect(carPose(f, l, i, when(length - TRAFFIC_END_FADE / 2))[5]).toBeCloseTo(0.5, 3);
    // A lap later it is where it was, and it works for times before zero.
    const a = carPose(f, l, i, 12.5);
    const b = carPose(f, l, i, 12.5 + length / speed);
    const c = carPose(f, l, i, 12.5 - length / speed);
    for (const k of [0, 1, 2]) {
      expect(b[k]).toBeCloseTo(a[k], 2);
      expect(c[k]).toBeCloseTo(a[k], 2);
    }
  });

  it('are the same cars every time', () => {
    const again = buildTraffic(street, flat, BOUNDS);
    expect(again.carAt).toEqual(f.carAt);
    expect(again.carLook).toEqual(f.carLook);
    expect(again.stations).toEqual(f.stations);
  });
});

describe('the cars near the camera', () => {
  const street = roads([way('motorway', 3, true, [-2500, 0, 2500, 0]), way('secondary', 2, false, [0, -2500, 0, 2500]), way('primary', 2, false, [-2500, 1800, 2500, 1800])]);
  const f = buildTraffic(street, flat, BOUNDS);
  const out = new Float32Array(2000 * CAR_SIZE);

  it('are all within the radius, and are all of the ones that are', () => {
    for (const time of [0, 7.3, 500, 86400.5]) {
      const n = placeTraffic(f, time, 100, 50, 600, 1, 2000, out);
      expect(n).toBeGreaterThan(20);
      let inside = 0;
      for (let l = 0; l < f.laneCount; l++) {
        for (let i = f.carStart[l]; i < f.carStart[l + 1]; i++) {
          const p = carPose(f, l, i, time);
          const d = Math.hypot(p[0] - 100, p[2] - 50);
          // A car at the very edge has shrunk to nothing and is left out.
          if (d < 600 * 0.99 && p[5] > 0.05) inside++;
        }
      }
      expect(n).toBeGreaterThanOrEqual(inside);
      for (let k = 0; k < n; k++) expect(Math.hypot(out[k * CAR_SIZE] - 100, out[k * CAR_SIZE + 2] - 50)).toBeLessThanOrEqual(600);
    }
  });

  it('shrink over the last part of the radius, so none appears at full size', () => {
    const n = placeTraffic(f, 3, 0, 0, 500, 1, 2000, out);
    let shrunk = 0;
    for (let k = 0; k < n; k++) {
      const d = Math.hypot(out[k * CAR_SIZE], out[k * CAR_SIZE + 2]);
      if (d > 500 * 0.85) {
        expect(out[k * CAR_SIZE + 5]).toBeLessThanOrEqual((500 - d) / (500 * 0.15) + 1e-4);
        shrunk++;
      } else if (Math.abs(out[k * CAR_SIZE]) < 2400 && Math.abs(out[k * CAR_SIZE + 2]) < 2400) expect(out[k * CAR_SIZE + 5]).toBe(1);
    }
    expect(shrunk).toBeGreaterThan(0);
  });

  it('thin out with the share of traffic wanted, keeping the same cars', () => {
    const key = (k: number) => `${out[k * CAR_SIZE].toFixed(2)},${out[k * CAR_SIZE + 2].toFixed(2)}`;
    const at = (share: number) => {
      const n = placeTraffic(f, 40, 0, 0, 2000, share, 2000, out);
      return new Set(Array.from({ length: n }, (_, k) => key(k)));
    };
    const all = at(1);
    const most = at(0.6);
    const few = at(0.3);
    expect(at(0).size).toBe(0);
    expect(most.size).toBeGreaterThan(all.size * 0.45);
    expect(most.size).toBeLessThan(all.size * 0.75);
    expect(few.size).toBeGreaterThan(all.size * 0.18);
    expect(few.size).toBeLessThan(all.size * 0.42);
    for (const c of few) expect(most.has(c)).toBe(true);
    for (const c of most) expect(all.has(c)).toBe(true);
  });

  it('stop at the cap, at the room there is, and at nothing', () => {
    expect(placeTraffic(f, 0, 0, 0, 2000, 1, 25, out)).toBe(25);
    expect(placeTraffic(f, 0, 0, 0, 2000, 1, 2000, new Float32Array(10 * CAR_SIZE))).toBe(10);
    expect(placeTraffic(f, 0, 0, 0, 0, 1, 2000, out)).toBe(0);
    expect(placeTraffic(f, 0, 0, 0, 2000, 1, 0, out)).toBe(0);
    // Nowhere near any road.
    expect(placeTraffic(f, 0, 2600, -2600, 300, 1, 2000, out)).toBe(0);
  });

  it('is turned off by the last step of the detail ladder', () => {
    for (const tier of ['high', 'low'] as const) {
      const last = detailLadder(tier).at(-1);
      expect(placeTraffic(f, 0, 0, 0, NEAR_RADIUS.traffic * (last?.near ?? 1), last?.props ?? 1, CAR_CAP, out)).toBe(0);
    }
  });
});

const roadsFile = resolve(REAL_DIR, 'roads.bin.gz');
describe.runIf(realMapExists && existsSync(roadsFile))('traffic on the real map', () => {
  const meta = JSON.parse(readFileSync(resolve(REAL_DIR, 'meta.json'), 'utf8')) as MapMeta;
  const terrain = decodeTerrain(gunzipSync(readFileSync(resolve(REAL_DIR, meta.terrain.file))));
  const data = decodeRoads(gunzipSync(readFileSync(roadsFile)));
  const heightAt = (x: number, z: number) => sampleTerrainMesh(terrain, x, z, 1);
  const f = buildTraffic(data, heightAt, meta.bounds);
  const chains = roadChains(data);

  it('joins the motorway into long runs', () => {
    const motorway = chains.filter((c) => c.cls === cls('motorway'));
    const length = (c: (typeof chains)[number]) => {
      let d = 0;
      for (let v = 2; v < c.line.length; v += 2) d += Math.hypot(c.line[v] - c.line[v - 2], c.line[v + 1] - c.line[v - 1]);
      return d;
    };
    const longest = Math.max(...motorway.map(length));
    expect(longest).toBeGreaterThan(2500);
    // Far fewer chains than ways: most of the network is joined up.
    const ways = chains.reduce((n, c) => n + c.ways.length, 0);
    expect(chains.length).toBeLessThan(ways * 0.6);
    // Every way that carries traffic is in exactly one chain.
    const seen = new Set<number>();
    for (const c of chains) for (const w of c.ways) {
      expect(seen.has(w)).toBe(false);
      seen.add(w);
    }
  });

  it('has a city’s worth of cars, and room to draw the ones in view anywhere', () => {
    expect(f.carCount).toBeGreaterThan(1500);
    expect(f.carCount).toBeLessThan(9000);
    const out = new Float32Array(4000 * CAR_SIZE);
    // Busy places have plenty: the motorway junction, the city centre, Westhaven.
    for (const [lat, lon] of [[-36.8585, 174.7575], [-36.8485, 174.7635], [-36.8415, 174.7495]]) {
      const p = latLonToLocal(meta.geo, lat, lon);
      expect(placeTraffic(f, 10, p.x, p.z, NEAR_RADIUS.traffic, 1, 4000, out)).toBeGreaterThan(150);
    }
    // And nowhere on the map, at any moment tried, are there more in reach than there is room to draw.
    let most = 0;
    for (const time of [0, 33, 2000]) {
      for (let x = meta.bounds.minX; x <= meta.bounds.maxX; x += 250) {
        for (let z = meta.bounds.minZ; z <= meta.bounds.maxZ; z += 250) most = Math.max(most, placeTraffic(f, time, x, z, NEAR_RADIUS.traffic, 1, 4000, out));
      }
    }
    expect(most).toBeGreaterThan(300);
    expect(most).toBeLessThanOrEqual(CAR_CAP);
  });

  it('keeps every car on the map and on the ground', () => {
    const pose = new Float32Array(CAR_SIZE);
    let checked = 0;
    for (let l = 0; l < f.laneCount; l += 3) {
      for (let i = f.carStart[l]; i < f.carStart[l + 1]; i += 2) {
        for (const time of [0, 61.7]) {
          pose.set(carPose(f, l, i, time));
          expect(pose[0]).toBeGreaterThanOrEqual(meta.bounds.minX - 1);
          expect(pose[0]).toBeLessThanOrEqual(meta.bounds.maxX + 1);
          expect(pose[2]).toBeGreaterThanOrEqual(meta.bounds.minZ - 1);
          expect(pose[2]).toBeLessThanOrEqual(meta.bounds.maxZ + 1);
          // Within a couple of metres of the ground under it: the ribbon spans from kerb to kerb, so on a bank it differs a little.
          expect(Math.abs(pose[1] - heightAt(pose[0], pose[2]))).toBeLessThan(6);
          expect(Math.abs(pose[4])).toBeLessThan(0.6);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('is quick to place: a frame’s worth at the junction, the busiest place, in a few milliseconds at the very worst', () => {
    const out = new Float32Array(CAR_CAP * CAR_SIZE);
    const p = latLonToLocal(meta.geo, -36.8585, 174.7575);
    const t0 = performance.now();
    for (let k = 0; k < 200; k++) placeTraffic(f, k * 0.016, p.x, p.z, NEAR_RADIUS.traffic, 1, CAR_CAP, out);
    const each = (performance.now() - t0) / 200;
    // About a tenth of a millisecond on a laptop; the limit is loose so a busy machine does not fail it.
    expect(each).toBeLessThan(4);
  });
});
