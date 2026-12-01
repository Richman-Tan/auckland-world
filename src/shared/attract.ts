/**
 * The flight behind the title screen: the plane, flying itself round a loop that shows the city off
 * from low down, with the camera following. Pure (no three, no DOM), so the route can be tested
 * against the real map: it must stay well clear of the ground, every building and every landmark.
 *
 * The loop is written as real places and heights. It runs clockwise round the Sky Tower, which so
 * stays in view to the right: out over the harbour beside the bridge, east past Westhaven's
 * marina and the Wynyard silos, along the waterfront to the port's cranes, south over the Domain
 * and the museum, then west across the suburbs and back down to the water at St Marys Bay.
 */
import type { WorldQuery } from './collision';
import { type GeoFit, latLonToLocal } from './mapFormat';

/** Waypoints, in order, joined into a closed loop: latitude, longitude, metres above sea level. */
export const ATTRACT_ROUTE: readonly (readonly [number, number, number])[] = [
  [-36.8372, 174.7362, 78], // over the harbour, south of the bridge's arch
  [-36.8396, 174.7448, 66], // Westhaven marina
  [-36.8398, 174.7545, 76], // the Wynyard silos
  [-36.8396, 174.766, 92], // off the downtown wharves
  [-36.8408, 174.7775, 104], // towards the container terminal
  [-36.8462, 174.787, 124], // past the cranes, over Mechanics Bay
  [-36.8565, 174.7842, 168], // Parnell, climbing to the Domain
  [-36.8622, 174.7742, 182], // over the museum
  [-36.8612, 174.7612, 196], // Grafton, south of the towers
  [-36.8562, 174.7482, 150], // Freemans Bay and Ponsonby
  [-36.8468, 174.7392, 104], // St Marys Bay, coming down to the water
];

/** How fast the plane flies the loop, metres a second: slower than a visitor would, to be looked at. */
export const ATTRACT_SPEED = 36;

/**
 * Where on the loop the plane is when the city first appears, metres round it: coming up on
 * Westhaven, with the marina, the motorway and the skyline all in the picture. It is the first
 * thing a visitor sees, and with reduced motion, where the plane stays.
 */
export const ATTRACT_START = 400;

export interface AttractPath {
  /** The smoothed loop at equal steps along it: x, y, z per sample. The last joins back to the first. */
  samples: Float32Array;
  step: number;
  length: number;
}

export interface AttractPose {
  pos: { x: number; y: number; z: number };
  /** Radians, 0 = north, clockwise. */
  heading: number;
  pitch: number;
  /** Positive leans right, into a right-hand turn. */
  bank: number;
}

/** A point on the closed Catmull-Rom curve through `p`, in segment i (from p[i] to p[i + 1]) at t. */
function spline(p: readonly number[][], i: number, t: number, k: number): number {
  const n = p.length;
  const a = p[(i - 1 + n) % n][k];
  const b = p[i % n][k];
  const c = p[(i + 1) % n][k];
  const d = p[(i + 2) % n][k];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}

/** The loop through `route`, smoothed and cut into equal steps. */
export function attractPath(geo: GeoFit, route: readonly (readonly [number, number, number])[] = ATTRACT_ROUTE, step = 6): AttractPath {
  const pts = route.map(([lat, lon, y]) => {
    const p = latLonToLocal(geo, lat, lon);
    return [p.x, y, p.z];
  });
  // Finely along the curve first, then walked at an even pace.
  const fine: number[][] = [];
  const PER = 48;
  for (let i = 0; i < pts.length; i++) for (let j = 0; j < PER; j++) fine.push([0, 1, 2].map((k) => spline(pts, i, j / PER, k)));
  fine.push(fine[0]);
  const dist = [0];
  for (let i = 1; i < fine.length; i++) dist.push(dist[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1], fine[i][2] - fine[i - 1][2]));
  const length = dist[dist.length - 1];
  const count = Math.max(2, Math.round(length / step));
  const samples = new Float32Array(count * 3);
  let j = 0;
  for (let s = 0; s < count; s++) {
    const d = (s / count) * length;
    while (j < fine.length - 2 && dist[j + 1] < d) j++;
    const t = dist[j + 1] > dist[j] ? (d - dist[j]) / (dist[j + 1] - dist[j]) : 0;
    for (let k = 0; k < 3; k++) samples[s * 3 + k] = fine[j][k] + (fine[j + 1][k] - fine[j][k]) * t;
  }
  return { samples, step: length / count, length };
}

function pointAt(path: AttractPath, s: number): [number, number, number] {
  const count = path.samples.length / 3;
  const f = ((((s % path.length) + path.length) % path.length) / path.step) % count;
  const i = Math.floor(f);
  const j = (i + 1) % count;
  const t = f - i;
  const a = path.samples;
  return [a[i * 3] + (a[j * 3] - a[i * 3]) * t, a[i * 3 + 1] + (a[j * 3 + 1] - a[i * 3 + 1]) * t, a[i * 3 + 2] + (a[j * 3 + 2] - a[i * 3 + 2]) * t];
}

/** Where the plane is, and how it sits, `s` metres round the loop (any s: it wraps). */
export function attractAt(path: AttractPath, s: number, speed = ATTRACT_SPEED): AttractPose {
  const [x, y, z] = pointAt(path, s);
  const heading = (at: number) => {
    const p = pointAt(path, at - 5);
    const q = pointAt(path, at + 5);
    return Math.atan2(q[0] - p[0], -(q[2] - p[2]));
  };
  const back = pointAt(path, s - 5);
  const fwd = pointAt(path, s + 5);
  const run = Math.hypot(fwd[0] - back[0], fwd[2] - back[2]) || 1;
  // How fast the heading is turning, over the next stretch and the last: that is what the plane banks to.
  let turn = heading(s + 45) - heading(s - 45);
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  const rate = (turn / 90) * speed;
  const bank = Math.max(-0.62, Math.min(0.62, Math.atan((rate * speed) / 9.81)));
  return { pos: { x, y, z }, heading: heading(s), pitch: Math.atan2(fwd[1] - back[1], run), bank };
}

/**
 * Whether the whole loop is safe to fly on this map: inside it, at least `margin` above everything
 * solid, and touching no landmark. On a map where these places mean nothing (the made-up test map)
 * it is not, and the title screen falls back to circling the Sky Tower from high up.
 */
export function attractClear(path: AttractPath, query: WorldQuery, margin = 28): boolean {
  const b = query.bounds;
  const count = path.samples.length / 3;
  for (let i = 0; i < count; i++) {
    const x = path.samples[i * 3];
    const y = path.samples[i * 3 + 1];
    const z = path.samples[i * 3 + 2];
    if (x < b.minX + 200 || x > b.maxX - 200 || z < b.minZ + 200 || z > b.maxZ - 200) return false;
    // The plane's own width either side, as well as the line it flies.
    for (const [dx, dz] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) if (y - query.solidAt(x + dx, z + dz) < margin) return false;
    if (query.hitCollider(x, y, z, margin * 0.6)) return false;
    // The camera flies beside the plane (attractCamera): nothing may stand where it goes either.
    const j = (i + 1) % count;
    const fx = path.samples[j * 3] - x;
    const fz = path.samples[j * 3 + 2] - z;
    const len = Math.hypot(fx, fz) || 1;
    for (const side of [-1, 1]) {
      for (const off of [ATTRACT_CAMERA.side * 0.5, ATTRACT_CAMERA.side]) {
        const cx = x - (fz / len) * off * side;
        const cz = z + (fx / len) * off * side;
        if (y + ATTRACT_CAMERA.up - query.solidAt(cx, cz) < 12 || query.hitCollider(cx, y + ATTRACT_CAMERA.up, cz, 8)) return false;
      }
    }
  }
  return true;
}

/**
 * Where the camera sits relative to the plane: behind it, a little above, and off to one side, so
 * the plane flies beside the title's menu rather than behind it.
 */
export const ATTRACT_CAMERA = { back: 58, up: 10, side: 36 } as const;

/**
 * The camera for a pose: its position, and the point it looks at. On a wide screen the plane is
 * put right of the menu; on a tall one, where there is no room beside it, below it. `settle` runs
 * from 0 (as the city first appears: further back and higher) to 1.
 */
export function attractCamera(pose: AttractPose, wide: boolean, settle = 1): { position: [number, number, number]; target: [number, number, number] } {
  const fx = Math.sin(pose.heading);
  const fz = -Math.cos(pose.heading);
  const rx = -fz;
  const rz = fx;
  const away = 1 - Math.min(1, Math.max(0, settle));
  const back = (wide ? ATTRACT_CAMERA.back : 92) + away * 90;
  const up = (wide ? ATTRACT_CAMERA.up : 30) + away * 46;
  const side = wide ? -ATTRACT_CAMERA.side : 0;
  const p = pose.pos;
  // Wide: look a little to the plane's side of straight ahead, and gently down. Tall: look over the
  // plane at the city, so it sits low in the frame.
  const ahead = 140;
  const shift = wide ? -6 : 0;
  const drop = wide ? 14 : -4;
  return {
    position: [p.x - fx * back + rx * side, p.y + up, p.z - fz * back + rz * side],
    target: [p.x + fx * ahead + rx * shift, p.y - drop, p.z + fz * ahead + rz * shift],
  };
}
