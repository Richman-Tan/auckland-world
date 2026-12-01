/**
 * Traffic: cars on the main roads. Pure (no three, no DOM): the lanes are laid out once, in the
 * worker, from the same roads.bin the ribbons are drawn from, and each frame the scene asks where
 * the cars near the camera are.
 *
 * The map's roads come as many short ways, so first they are joined end to end into chains (a
 * motorway carriageway, a main street), or a car would vanish every few hundred metres. Each chain
 * gives one line of stations per traffic lane, on the ribbon's own surface and offset to the lane's
 * middle. New Zealand drives on the left, so on a two-way road the lanes left of the centre line run
 * the way the chain does and the ones right of it run back.
 *
 * Cars are not simulated. Each has a place along its lane at time zero and every car in a lane goes
 * at that lane's speed, so they never catch each other, and where a car is at any moment is one
 * multiplication. At a lane's end a car shrinks away and its lane's next one grows in at the start.
 * Like the ferries and the bridge traffic, it is scenery: nothing here can be hit.
 */
import type { Bounds, RoadsData } from '../shared/mapFormat';
import { LANE_WIDTH, ROAD_CLASSES, ROAD_ONEWAY, carriagewayHalfWidth, footpathWidth, lanesOf } from '../shared/roads';
import { ribbonLift } from './ribbons';

const code = (name: (typeof ROAD_CLASSES)[number]) => ROAD_CLASSES.indexOf(name);

/** What each class of road carries: how far apart its cars are on average (metres), and how fast they go (m/s). */
export const TRAFFIC: Readonly<Record<number, { gap: number; speed: number }>> = {
  [code('tertiary')]: { gap: 170, speed: 10.5 },
  [code('secondary')]: { gap: 120, speed: 12 },
  [code('primary')]: { gap: 90, speed: 13 },
  [code('trunk_link')]: { gap: 130, speed: 14 },
  [code('trunk')]: { gap: 80, speed: 19 },
  [code('motorway_link')]: { gap: 120, speed: 16 },
  [code('motorway')]: { gap: 62, speed: 25 },
};

/** Two ways are one road carrying on if they meet end to end within this of straight (cosine of the turn). */
const STRAIGHT_ON = 0.6;
/** A car takes this long a stretch of its lane to shrink away at the end or grow in at the start, metres. */
export const TRAFFIC_END_FADE = 9;
/** Cars in a lane are never closer than this share of the lane's average gap. */
const CLOSEST = 0.4;

/** A run of ways joined end to end: its centre line, and how many lanes each stretch has. */
export interface RoadChain {
  cls: number;
  oneway: boolean;
  /** x, z per vertex, in the direction of the chain. */
  line: number[];
  /** Lanes kerb to kerb on the stretch that starts at each vertex (the last entry repeats). */
  lanes: number[];
  /** The ways it was made of, in order. */
  ways: number[];
}

/** Lanes each way on a stretch with `lanes` in all: every lane if it is one-way, half of them (rounded down, but at least one going forward) if not. */
export function lanesEachWay(lanes: number, oneway: boolean): { forward: number; back: number } {
  if (oneway) return { forward: lanes, back: 0 };
  return { forward: Math.max(1, Math.floor(lanes / 2)), back: Math.floor(lanes / 2) };
}

/**
 * Where lane `k` runs, in signed metres from the centre line (positive is to the right of the
 * chain's direction), matching the lane lines the ribbon paints. On a one-way road k counts from
 * the left kerb; on a two-way road it counts outwards from the centre line, and the forward lanes
 * are the ones on the left.
 */
export function laneAcross(lanes: number, oneway: boolean, k: number, forward: boolean): number {
  if (oneway) return (k - (lanes - 1) / 2) * LANE_WIDTH;
  // A single lane shared by both directions.
  if (lanes < 2) return 0;
  // With an odd count the middle lane is the centre: a turning lane or a median, left empty.
  const out = lanes % 2 === 0 ? (k + 0.5) * LANE_WIDTH : (k + 1) * LANE_WIDTH;
  return forward ? -out : out;
}

/**
 * Joins the roads that carry traffic into chains. Two ways join where one ends and the other
 * begins, if they are the same class and both one-way or both two-way, and the road carries
 * more or less straight on (at a fork, the straighter branch is taken). A two-way way may be
 * taken backwards; a one-way never is.
 */
export function roadChains(roads: RoadsData): RoadChain[] {
  const usable: number[] = [];
  for (let w = 0; w < roads.count; w++) if (TRAFFIC[roads.cls[w]] && roads.wayStart[w + 1] - roads.wayStart[w] >= 2) usable.push(w);
  const first = (w: number) => roads.wayStart[w];
  const last = (w: number) => roads.wayStart[w + 1] - 1;
  const key = (v: number) => `${Math.round(roads.xz[v * 2] * 8)},${Math.round(roads.xz[v * 2 + 1] * 8)}`;
  // Which ways touch each end point, and by which end.
  const at = new Map<string, { way: number; start: boolean }[]>();
  for (const w of usable) {
    for (const start of [true, false]) {
      const k = key(start ? first(w) : last(w));
      const list = at.get(k);
      if (list) list.push({ way: w, start });
      else at.set(k, [{ way: w, start }]);
    }
  }
  const used = new Uint8Array(roads.count);
  const oneway = (w: number) => (roads.flags[w] & ROAD_ONEWAY) !== 0;
  /** The unit direction a way leaves vertex `from` in, towards its neighbour `to`. */
  const dir = (from: number, to: number): [number, number] => {
    const dx = roads.xz[to * 2] - roads.xz[from * 2];
    const dz = roads.xz[to * 2 + 1] - roads.xz[from * 2 + 1];
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };

  interface Part {
    way: number;
    reversed: boolean;
  }
  const chains: RoadChain[] = [];
  // Bigger roads first, so a motorway's chain is not cut short by what was joined before it.
  const order = [...usable].sort((a, b) => roads.cls[b] - roads.cls[a] || a - b);
  for (const seed of order) {
    if (used[seed]) continue;
    used[seed] = 1;
    const parts: Part[] = [{ way: seed, reversed: false }];
    const cls = roads.cls[seed];
    const one = oneway(seed);
    for (const onwards of [true, false]) {
      for (;;) {
        // The end being extended, and the way the chain is travelling as it gets there.
        const tip = onwards ? parts[parts.length - 1] : parts[0];
        const leaving = onwards !== tip.reversed;
        const node = leaving ? last(tip.way) : first(tip.way);
        const [hx, hz] = leaving ? dir(node - 1, node) : dir(node + 1, node);
        // Going onwards the chain leaves by this node; going back, it arrived by it, so the heading there is reversed.
        const [tx, tz] = onwards ? [hx, hz] : [-hx, -hz];
        let best: Part | null = null;
        let bestDot = STRAIGHT_ON;
        for (const c of at.get(key(node)) ?? []) {
          if (used[c.way] || roads.cls[c.way] !== cls || oneway(c.way) !== one) continue;
          // Travelling onwards the next way is entered at this node; going back, the previous one is left at it.
          const reversed = onwards ? !c.start : c.start;
          if (one && reversed) continue;
          const v = c.start ? first(c.way) : last(c.way);
          // The candidate's own direction away from the node, turned to the chain's sense.
          const [cx, cz] = c.start ? dir(v, v + 1) : dir(v, v - 1);
          const dot = onwards ? cx * tx + cz * tz : -(cx * tx + cz * tz);
          if (dot > bestDot) {
            bestDot = dot;
            best = { way: c.way, reversed };
          }
        }
        if (!best) break;
        used[best.way] = 1;
        if (onwards) parts.push(best);
        else parts.unshift(best);
      }
    }
    const line: number[] = [];
    const lanes: number[] = [];
    for (const p of parts) {
      const n = lanesOf(cls, roads.flags[p.way]);
      const a = first(p.way);
      const b = last(p.way);
      // The vertex shared with the part before is not repeated.
      const skip = line.length ? 1 : 0;
      for (let i = skip; i <= b - a; i++) {
        const v = p.reversed ? b - i : a + i;
        line.push(roads.xz[v * 2], roads.xz[v * 2 + 1]);
        lanes.push(n);
      }
      // The joining vertex starts the new part's stretch.
      if (skip) lanes[lanes.length - (b - a) - 1] = n;
    }
    chains.push({ cls, oneway: one, line, lanes, ways: parts.map((p) => p.way) });
  }
  return chains;
}

export interface TrafficField {
  laneCount: number;
  carCount: number;
  /** Four numbers a station: x, y, z, and metres along its lane. */
  stations: Float32Array;
  /** Lane l owns stations [laneStart[l], laneStart[l + 1]). */
  laneStart: Uint32Array;
  /** Six numbers a lane: its length, its cars' speed, and the box it lies in (min x, max x, min z, max z). */
  lanes: Float32Array;
  /** Lane l owns cars [carStart[l], carStart[l + 1]). */
  carStart: Uint32Array;
  /** Where each car is along its lane at time zero, metres. */
  carAt: Float32Array;
  /** Two bytes a car: its rank (a car is drawn when its rank is under the share of traffic wanted) and its looks. */
  carLook: Uint8Array;
}
export const STATION_SIZE = 4;
export const LANE_SIZE = 6;

/** 0..1 from three whole numbers, the same every time. */
function chance(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export interface TrafficOptions {
  /** Longest stretch between two stations, metres: the ribbons' own, so a lane lies on the drawn road. */
  maxStep?: number;
  /** More or fewer cars: the gaps in TRAFFIC are divided by this. */
  density?: number;
}

/**
 * Lays out every lane and its cars. `heightAt` is the drawn ground (the ribbons use the same), and
 * a lane's height is taken across the ribbon from kerb to kerb the way the ribbon itself is drawn,
 * so the cars sit on the road even where it is cut into a slope.
 */
export function buildTraffic(roads: RoadsData, heightAt: (x: number, z: number) => number, bounds: Bounds, opts: TrafficOptions = {}): TrafficField {
  const maxStep = opts.maxStep ?? 12;
  const density = opts.density ?? 1;
  const stations: number[] = [];
  const laneStart: number[] = [0];
  const lanes: number[] = [];
  const carStart: number[] = [0];
  const starts: number[] = [];
  const carLook: number[] = [];

  roadChains(roads).forEach((chain, c) => {
    const rule = TRAFFIC[chain.cls];
    // The chain's stations: its vertices, with extra ones so no stretch is longer than maxStep.
    const sx: number[] = [];
    const sz: number[] = [];
    const sl: number[] = [];
    const nv = chain.line.length / 2;
    for (let v = 0; v < nv; v++) {
      const x = chain.line[v * 2];
      const z = chain.line[v * 2 + 1];
      if (v > 0) {
        const px = chain.line[v * 2 - 2];
        const pz = chain.line[v * 2 - 1];
        const len = Math.hypot(x - px, z - pz);
        if (len < 1e-3) continue;
        const parts = Math.ceil(len / maxStep);
        for (let k = 1; k < parts; k++) {
          sx.push(px + ((x - px) * k) / parts);
          sz.push(pz + ((z - pz) * k) / parts);
          sl.push(chain.lanes[v - 1]);
        }
      }
      sx.push(x);
      sz.push(z);
      sl.push(chain.lanes[v]);
    }
    const n = sx.length;
    if (n < 2) return;
    // Across each station (to the right of travel), how far the ribbon's corner mitre stretches it, and the ribbon's surface there.
    const nx = new Float64Array(n);
    const nz = new Float64Array(n);
    const stretch = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      let ax = 0;
      let az = 0;
      if (k > 0) {
        const l = Math.hypot(sx[k] - sx[k - 1], sz[k] - sz[k - 1]);
        ax = (sx[k] - sx[k - 1]) / l;
        az = (sz[k] - sz[k - 1]) / l;
      }
      let bx = 0;
      let bz = 0;
      if (k < n - 1) {
        const l = Math.hypot(sx[k + 1] - sx[k], sz[k + 1] - sz[k]);
        bx = (sx[k + 1] - sx[k]) / l;
        bz = (sz[k + 1] - sz[k]) / l;
      }
      let dx = ax + bx;
      let dz = az + bz;
      let dl = Math.hypot(dx, dz);
      if (dl < 1e-6) {
        dx = bx || ax;
        dz = bz || az;
        dl = Math.hypot(dx, dz) || 1;
      }
      dx /= dl;
      dz /= dl;
      nx[k] = -dz;
      nz[k] = dx;
      stretch[k] = 1 / (k > 0 && k < n - 1 ? Math.max(0.5, Math.abs(dx * bx + dz * bz)) : 1);
    }
    const flags = (l: number) => (l << 4) | (chain.oneway ? ROAD_ONEWAY : 0);
    const lift = ribbonLift(chain.cls);
    /** The ribbon's surface at station k, `across` metres from the centre line. */
    const surface = (k: number, across: number): [number, number, number] => {
      const edge = carriagewayHalfWidth(chain.cls, flags(sl[k])) + footpathWidth(chain.cls);
      const reach = edge * stretch[k];
      const hl = heightAt(sx[k] - nx[k] * reach, sz[k] - nz[k] * reach);
      const hr = heightAt(sx[k] + nx[k] * reach, sz[k] + nz[k] * reach);
      const f = (across + edge) / (2 * edge);
      return [sx[k] + nx[k] * across * stretch[k], hl + (hr - hl) * f + lift, sz[k] + nz[k] * across * stretch[k]];
    };
    const inside = (x: number, z: number) => x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;

    let most = 0;
    for (const l of sl) most = Math.max(most, l);
    for (const forward of [true, false]) {
      for (let k = 0; k < most; k++) {
        // A lane exists along each unbroken run of stations where the road is wide enough to have it.
        let run: number[] = [];
        const close = () => {
          if (run.length >= 2) addLane(forward ? run : run.reverse(), k, forward);
          run = [];
        };
        for (let s = 0; s < n; s++) {
          const each = lanesEachWay(sl[s], chain.oneway);
          if (k < (forward ? each.forward : each.back) && inside(sx[s], sz[s])) run.push(s);
          else close();
        }
        close();
      }
    }

    function addLane(run: number[], k: number, forward: boolean) {
      const lane = lanes.length / LANE_SIZE;
      let d = 0;
      let px = 0;
      let pz = 0;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      run.forEach((s, i) => {
        const [x, y, z] = surface(s, laneAcross(sl[s], chain.oneway, k, forward));
        if (i > 0) d += Math.hypot(x - px, z - pz);
        stations.push(x, y, z, d);
        px = x;
        pz = z;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      });
      laneStart.push(stations.length / STATION_SIZE);
      // Each lane has its own pace, a little either side of the road's.
      const speed = rule.speed * (0.9 + 0.2 * chance(c, k, forward ? 1 : 2));
      lanes.push(d, speed, minX, maxX, minZ, maxZ);
      // Cars: evenly spread, then each nudged, but never closer than CLOSEST of the gap. A lane
      // shorter than the gap has one car some of the time.
      const gap = rule.gap / density;
      let count = Math.floor(d / gap);
      if (count === 0 && d > 2 * TRAFFIC_END_FADE && chance(c, k, forward ? 3 : 4) < d / gap) count = 1;
      const even = count > 0 ? d / count : 0;
      for (let i = 0; i < count; i++) {
        const nudge = (chance(lane, i, 5) - 0.5) * (1 - CLOSEST) * even;
        starts.push((((i + 0.5) * even + nudge) % d + d) % d);
        carLook.push(Math.floor(chance(lane, i, 6) * 256), Math.floor(chance(lane, i, 7) * 256));
      }
      carStart.push(starts.length);
    }
  });

  return {
    laneCount: lanes.length / LANE_SIZE,
    carCount: starts.length,
    stations: Float32Array.from(stations),
    laneStart: Uint32Array.from(laneStart),
    lanes: Float32Array.from(lanes),
    carStart: Uint32Array.from(carStart),
    carAt: Float32Array.from(starts),
    carLook: Uint8Array.from(carLook),
  };
}

export function trafficTransferables(f: TrafficField): ArrayBuffer[] {
  return [f.stations, f.laneStart, f.lanes, f.carStart, f.carAt, f.carLook].map((a) => a.buffer as ArrayBuffer);
}

/** Numbers written for each car placed: x, y, z, heading (0 = north, clockwise), pitch (nose up), size (0..1) and its looks byte. */
export const CAR_SIZE = 7;

/** Which stretch of lane `l` car `i` is on at `time` (the offset of its first station) and how far through it (0..1), and how far along the lane. */
const found = { a: 0, t: 0, s: 0 };
function seek(f: TrafficField, l: number, i: number, time: number): void {
  const length = f.lanes[l * LANE_SIZE];
  const s = (((f.carAt[i] + f.lanes[l * LANE_SIZE + 1] * time) % length) + length) % length;
  // The last station at or before s.
  let lo = f.laneStart[l];
  let hi = f.laneStart[l + 1] - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (f.stations[mid * STATION_SIZE + 3] <= s) lo = mid;
    else hi = mid - 1;
  }
  const a = lo * STATION_SIZE;
  found.a = a;
  found.t = (s - f.stations[a + 3]) / (f.stations[a + STATION_SIZE + 3] - f.stations[a + 3] || 1);
  found.s = s;
}

/** Writes the car that seek() found: CAR_SIZE numbers at out[at...]. Its size is its fade at the lane's ends only. */
function write(f: TrafficField, l: number, i: number, out: Float32Array | number[], at: number): void {
  const st = f.stations;
  const a = found.a;
  const b = a + STATION_SIZE;
  const dx = st[b] - st[a];
  const dy = st[b + 1] - st[a + 1];
  const dz = st[b + 2] - st[a + 2];
  out[at] = st[a] + dx * found.t;
  out[at + 1] = st[a + 1] + dy * found.t;
  out[at + 2] = st[a + 2] + dz * found.t;
  out[at + 3] = Math.atan2(dx, -dz);
  out[at + 4] = Math.atan2(dy, Math.hypot(dx, dz) || 1);
  const length = f.lanes[l * LANE_SIZE];
  const fade = Math.min(TRAFFIC_END_FADE, length * 0.3);
  out[at + 5] = Math.min(1, found.s / fade, (length - found.s) / fade);
  out[at + 6] = f.carLook[i * 2 + 1];
}

/** Where car `i` of lane `l` is at `time`: CAR_SIZE numbers. */
export function carPose(f: TrafficField, l: number, i: number, time: number): number[] {
  const out = new Array<number>(CAR_SIZE).fill(0);
  seek(f, l, i, time);
  write(f, l, i, out, 0);
  return out;
}

/**
 * The cars within `radius` of (x, z) at `time`, CAR_SIZE numbers each, into `out`; returns how
 * many. `share` (0..1) is how much of the traffic to draw: each car has a fixed rank, so the same
 * cars are there at a lower share, only fewer of them. A car's size also falls away over the last
 * part of the radius, so none blinks in at the edge. Stops at `cap` cars.
 */
export function placeTraffic(f: TrafficField, time: number, x: number, z: number, radius: number, share: number, cap: number, out: Float32Array): number {
  const limit = Math.min(cap, Math.floor(out.length / CAR_SIZE));
  if (radius <= 0 || share <= 0 || limit <= 0) return 0;
  const under = share * 256;
  const r2 = radius * radius;
  const inner = radius * 0.85;
  const st = f.stations;
  let n = 0;
  for (let l = 0; l < f.laneCount; l++) {
    const o = l * LANE_SIZE;
    if (f.carStart[l + 1] === f.carStart[l]) continue;
    // Skip a lane whose box is out of reach.
    const bx = Math.max(f.lanes[o + 2] - x, 0, x - f.lanes[o + 3]);
    const bz = Math.max(f.lanes[o + 4] - z, 0, z - f.lanes[o + 5]);
    if (bx * bx + bz * bz > r2) continue;
    for (let i = f.carStart[l]; i < f.carStart[l + 1]; i++) {
      if (f.carLook[i * 2] >= under) continue;
      seek(f, l, i, time);
      const a = found.a;
      const cx = st[a] + (st[a + STATION_SIZE] - st[a]) * found.t - x;
      const cz = st[a + 2] + (st[a + STATION_SIZE + 2] - st[a + 2]) * found.t - z;
      const d2 = cx * cx + cz * cz;
      if (d2 > r2) continue;
      const at = n * CAR_SIZE;
      write(f, l, i, out, at);
      const d = Math.sqrt(d2);
      if (d > inner) out[at + 5] *= (radius - d) / (radius - inner);
      if (out[at + 5] <= 0.02) continue;
      if (++n >= limit) return n;
    }
  }
  return n;
}
