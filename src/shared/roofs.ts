/**
 * What stands on top of a building: a pitched roof on a house, a plant room on a tower. Pure (no
 * DOM, no three), because two things must agree on it: the mesh that is drawn (world/extrude.ts)
 * and the grid the plane collides with (collision.ts).
 *
 * The map gives every building a footprint, a base and a top, and nothing about its roof. Houses
 * here have hip and gable roofs, so one is worked out for any low building whose footprint is close
 * to a rectangle: the ridge runs along the long side at the building's recorded top, and the walls
 * stop lower, at the eaves. A house of any other shape (an L, a T, one with a porch or a bay) gets
 * a roof folded in from every wall at one pitch (roofShell), which is what a builder's hip roof
 * over that plan is. Nothing is ever taller than the map says, so collision stays right without
 * knowing about roofs at all. Anything neither rule fits keeps its flat roof.
 *
 * A plant room is the one thing that adds height, and collision is told (roofExtra).
 */

/** Wall kinds, by the low four bits of the style byte (scripts/lib/style.ts sets them). */
export const WALL_KIND = { glass: [0, 2], commercial: [3, 5], house: [6, 12], industrial: [13, 13] } as const;
/** Roof kinds, by the high four bits: iron and tile are pitched where the footprint allows. */
export const ROOF_PITCHED_MAX = 4;

export interface RoofPlan {
  kind: 'flat' | 'hip' | 'gable';
  /** How far the ridge stands above the eaves, metres (0 for a flat roof). */
  rise: number;
  /** The two ends of the ridge, (x, z). They coincide on a square hip roof, which comes to a point. */
  a: [number, number];
  b: [number, number];
  /** For each footprint vertex, which end of the ridge its hip or rafter runs to: 0 for a, 1 for b. */
  end: Uint8Array;
}

const FLAT: RoofPlan = { kind: 'flat', rise: 0, a: [0, 0], b: [0, 0], end: new Uint8Array(0) };

/** The limits a footprint must be inside for a pitched roof to be worked out for it. */
export const PITCHED = {
  maxVertices: 32,
  /** Shorter side of the bounding rectangle, metres. */
  minWidth: 4.5,
  maxWidth: 16,
  maxLength: 45,
  /** The footprint must fill this much of its bounding rectangle. */
  minFill: 0.82,
  /** Walls are never left shorter than this. */
  minWall: 2.3,
  /** A roof lower than this is not worth its triangles. */
  minRise: 0.9,
  /** Buildings up to this tall (base to top) can have one. */
  maxHeight: 11,
} as const;

/** A gable's ridge stops this far short of the end of the building, so its end wall leans in a hair rather than out. */
const GABLE_INSET = 0.25;

/** 0..1 from a seed and a salt, the same every time. */
export function seeded(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** A building's own number, 0 to 255, from where its first corner is: the same on every load. */
export function buildingSeed(x: number, z: number): number {
  return Math.floor(seeded(Math.round(x * 4), Math.round(z * 4)) * 256) & 255;
}

function inside(ring: ArrayLike<number>, n: number, px: number, pz: number): boolean {
  let hit = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i * 2];
    const zi = ring[i * 2 + 1];
    const xj = ring[j * 2];
    const zj = ring[j * 2 + 1];
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** The smallest rectangle round a ring, trying each edge's direction: centre, long axis, half sizes, and the ring's area. */
export function boundingRectangle(ring: ArrayLike<number>): { cx: number; cz: number; ux: number; uz: number; halfLength: number; halfWidth: number; area: number } {
  const n = ring.length >> 1;
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += ring[j * 2] * ring[i * 2 + 1] - ring[i * 2] * ring[j * 2 + 1];
  area = Math.abs(area) / 2;
  let best = { cx: 0, cz: 0, ux: 1, uz: 0, halfLength: 0, halfWidth: 0, area };
  let bestArea = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    let ux = ring[j * 2] - ring[i * 2];
    let uz = ring[j * 2 + 1] - ring[i * 2 + 1];
    const len = Math.hypot(ux, uz);
    if (len < 1e-6) continue;
    ux /= len;
    uz /= len;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let k = 0; k < n; k++) {
      const u = ring[k * 2] * ux + ring[k * 2 + 1] * uz;
      const v = -ring[k * 2] * uz + ring[k * 2 + 1] * ux;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const a = (maxU - minU) * (maxV - minV);
    if (a >= bestArea) continue;
    bestArea = a;
    const cu = (minU + maxU) / 2;
    const cv = (minV + maxV) / 2;
    const long = maxU - minU >= maxV - minV;
    best = {
      cx: cu * ux - cv * uz,
      cz: cu * uz + cv * ux,
      ux: long ? ux : -uz,
      uz: long ? uz : ux,
      halfLength: (long ? maxU - minU : maxV - minV) / 2,
      halfWidth: (long ? maxV - minV : maxU - minU) / 2,
      area,
    };
  }
  return best;
}

/**
 * The roof for a footprint (one ring, flat x, z pairs) on a building `height` tall, base to top.
 * `pitched` says whether the building is the kind that has one at all. Returns a flat roof for
 * anything the rule does not fit; that is always safe.
 */
export function roofPlan(ring: ArrayLike<number>, height: number, seed: number, pitched: boolean): RoofPlan {
  const n = ring.length >> 1;
  if (!pitched || n < 4 || n > PITCHED.maxVertices || height > PITCHED.maxHeight) return FLAT;
  const r = boundingRectangle(ring);
  const width = r.halfWidth * 2;
  const length = r.halfLength * 2;
  if (width < PITCHED.minWidth || width > PITCHED.maxWidth || length > PITCHED.maxLength) return FLAT;
  if (r.area < PITCHED.minFill * width * length) return FLAT;
  // Between 22 and 32 degrees, and never so tall that the walls under it are too short to be walls.
  const pitch = ((22 + 10 * seeded(seed, 1)) * Math.PI) / 180;
  const rise = Math.min(r.halfWidth * Math.tan(pitch), height - PITCHED.minWall);
  if (rise < PITCHED.minRise) return FLAT;
  // Nearly square: a hip roof (it comes almost to a point). Otherwise two in five are gabled, with
  // the ridge running to just inside each end wall; a footprint too crooked for that gets a hip.
  let ringArea = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) ringArea += ring[j * 2] * ring[i * 2 + 1] - ring[i * 2] * ring[j * 2 + 1];
  const sign = Math.sign(ringArea);
  const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const end = new Uint8Array(n);
  for (let i = 0; i < n; i++) end[i] = (ring[i * 2] - r.cx) * r.ux + (ring[i * 2 + 1] - r.cz) * r.uz < 0 ? 0 : 1;
  // Each end needs corners of its own, or the roof would fold over.
  let ones = 0;
  for (let i = 0; i < n; i++) ones += end[i];
  if (ones < 2 || n - ones < 2) return FLAT;

  const attempt = (kind: 'hip' | 'gable'): RoofPlan | null => {
    const reach = kind === 'gable' ? r.halfLength - GABLE_INSET : Math.max(0, r.halfLength - r.halfWidth);
    if (reach < 0) return null;
    const a: [number, number] = [r.cx - r.ux * reach, r.cz - r.uz * reach];
    const b: [number, number] = [r.cx + r.ux * reach, r.cz + r.uz * reach];
    // The ridge has to be over the building.
    for (const t of [-1, 0, 1]) if (!inside(ring, n, r.cx + r.ux * reach * t, r.cz + r.uz * reach * t)) return null;
    // Every face must face the sky (a gable's end wall may stand upright): with the footprint
    // wound one way, each face's corners, seen from above, must be wound that way too.
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const xi = ring[i * 2];
      const zi = ring[i * 2 + 1];
      const xj = ring[j * 2];
      const zj = ring[j * 2 + 1];
      const ei = end[i] ? b : a;
      const ej = end[j] ? b : a;
      // (i, j, ridge end of j), and where the two corners go to different ends, (i, ridge of j, ridge of i).
      if (cross(xi, zi, xj, zj, ej[0], ej[1]) * sign < -1e-6) return null;
      if (end[i] !== end[j] && cross(xi, zi, ej[0], ej[1], ei[0], ei[1]) * sign < -1e-6) return null;
    }
    return { kind, rise, a, b, end };
  };
  const wantGable = length / width > 1.25 && seeded(seed, 2) < 0.4;
  return (wantGable ? attempt('gable') : null) ?? attempt('hip') ?? FLAT;
}

/** The limits a footprint must be inside for a roof to be folded in from its walls (roofShell). */
export const SHELL = {
  maxVertices: 32,
  /** Shorter and longer sides of the bounding rectangle, metres. */
  maxWidth: 22,
  maxLength: 60,
  /** Steps of folding in, over all the pieces an outline splits into, before whatever is left is capped flat. */
  maxSteps: 28,
  /** A sliver left between two walls that have all but met is closed off once it is this narrow, metres. */
  sliver: 0.3,
  /** The roof, seen from above, must come this close to the footprint's own area, as a share of it. */
  tolerance: 0.03,
} as const;

/** A roof given outright, as corners above the eaves and the triangles between them. */
export interface RoofShell {
  /** How far its highest point stands above the eaves, metres. */
  rise: number;
  /** The corners added above the eaves: x, z and height above the eaves, three numbers each. */
  points: number[];
  /**
   * Triangles, three indices each, wound either way. An index below the footprint's number of
   * corners is that corner, at the eaves; from there on it is one of `points`.
   */
  triangles: number[];
  /** Flat tops, where the roof does not come to a ridge: each an outline, as indices in order. Usually none. */
  caps: number[][];
}

/** A corner of the outline as it moves in: where it is now, and the last roof corner made on its path. */
interface Corner {
  x: number;
  z: number;
  id: number;
}

/** Twice the signed area of the triangle a, b, c: positive when c is to the left of a to b. */
const turn = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);

/**
 * A roof for a footprint of any shape (one ring, flat x, z pairs): every wall's roof plane rises
 * inwards at the same pitch, and where two meet there is a hip, a valley or a ridge. On a
 * rectangle that is the ordinary hip roof; on an L it is two ridges of different heights joined
 * by a valley.
 *
 * It is found by moving every wall inwards together and watching for two things. A wall shortens
 * to nothing (the end of a wing closing to its ridge): what is left is tidied and carried on.
 * Or a corner that points indoors reaches the wall opposite (a wing meeting the body it grows
 * from): the outline is cut in two there and each piece is carried on by itself. After
 * SHELL.maxSteps of that, or if an outline ever crosses itself, what is left is capped flat.
 *
 * A corner travels in a straight line between such moments, so a roof corner is only made where
 * one happens, and each wall's plane is built up as a fan from whichever of its two sides has
 * just gained a corner. A rectangle comes out as the six triangles of a hip roof.
 *
 * Returns null where there is no room for one (too low, too small, too big, not the kind), and
 * where the result does not add up to the footprint it was made for.
 */
export function roofShell(ring: ArrayLike<number>, height: number, seed: number, pitched: boolean): RoofShell | null {
  const n0 = ring.length >> 1;
  if (!pitched || n0 < 3 || n0 > SHELL.maxVertices || height > PITCHED.maxHeight) return null;
  const allowed = height - PITCHED.minWall;
  if (allowed < PITCHED.minRise) return null;
  const box = boundingRectangle(ring);
  if (box.halfWidth * 2 > SHELL.maxWidth || box.halfLength * 2 > SHELL.maxLength || box.area < 6) return null;
  let area = 0;
  for (let i = 0, j = n0 - 1; i < n0; j = i++) area += ring[j * 2] * ring[i * 2 + 1] - ring[i * 2] * ring[j * 2 + 1];
  // Which side of each wall is indoors: the left of it when the ring runs anticlockwise in (x, z).
  const side = Math.sign(area);
  if (side === 0) return null;

  const start: Corner[] = [];
  for (let i = 0; i < n0; i++) {
    const j = (i + 1) % n0;
    // A corner given twice is left out; its twin stands for it.
    if (Math.hypot(ring[j * 2] - ring[i * 2], ring[j * 2 + 1] - ring[i * 2 + 1]) > 1e-6) start.push({ x: ring[i * 2], z: ring[i * 2 + 1], id: i });
  }
  const points: number[] = [];
  const triangles: number[] = [];
  const caps: number[][] = [];
  let deepest = 0;
  let steps = 0;

  const at = (id: number): [number, number] => (id < n0 ? [ring[id * 2], ring[id * 2 + 1]] : [points[(id - n0) * 3], points[(id - n0) * 3 + 1]]);
  /** A new roof corner at (x, z), `depth` in from the walls. */
  const make = (x: number, z: number, depth: number): number => {
    points.push(x, z, depth);
    return n0 + points.length / 3 - 1;
  };
  /** A triangle of roof, unless its corners are in a line. */
  const tri = (a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return;
    const [ax, az] = at(a);
    const [bx, bz] = at(b);
    const [cx, cz] = at(c);
    if (Math.abs(turn(ax, az, bx, bz, cx, cz)) > 1e-7) triangles.push(a, b, c);
  };
  /** The roof corner where this corner of the outline is now: a new one, unless it has not moved since its last. */
  const here = (c: Corner, depth: number): number => {
    const [x, z] = at(c.id);
    return Math.hypot(c.x - x, c.z - z) < 1e-6 ? c.id : make(c.x, c.z, depth);
  };
  const convex = (a: Corner, b: Corner, c: Corner) => turn(a.x, a.z, b.x, b.z, c.x, c.z) * side >= 0;

  /**
   * Tidies an outline after a step. Two corners that have met, or all but met, become one roof
   * corner, which closes the wall between them. A wing that has closed to a line, or to a sliver
   * too thin to matter, is taken off: its tip and its root become the two ends of a ridge.
   */
  const tidy = (poly: Corner[], depth: number): Corner[] => {
    for (let changed = true; changed && poly.length >= 3; ) {
      changed = false;
      for (let i = 0; i < poly.length && poly.length >= 3; i++) {
        const m = poly.length;
        const a = poly[(i + m - 1) % m];
        const b = poly[i];
        const c = poly[(i + 1) % m];
        const d = poly[(i + 2) % m];
        const ux = b.x - a.x;
        const uz = b.z - a.z;
        const wx = c.x - b.x;
        const wz = c.z - b.z;
        const lu = Math.hypot(ux, uz);
        const lw = Math.hypot(wx, wz);
        if (lw < SHELL.sliver) {
          // b and c are one corner now, midway between them: the walls either side run up to it, and the wall between ends at it.
          const node = make((b.x + c.x) / 2, (b.z + c.z) / 2, depth);
          tri(a.id, b.id, node);
          tri(b.id, c.id, node);
          tri(c.id, d.id, node);
          b.x = (b.x + c.x) / 2;
          b.z = (b.z + c.z) / 2;
          b.id = node;
          poly.splice((i + 1) % m, 1);
          changed = true;
          break;
        }
        const cross = Math.abs(ux * wz - uz * wx);
        // b is the tip of a spike: the outline goes out to it and comes straight back.
        if (ux * wx + uz * wz < 0 && cross < 0.1 * lu * lw && cross / Math.max(lu, lw) < SHELL.sliver && convex(a, b, c)) {
          const tip = here(b, depth);
          tri(a.id, b.id, tip);
          tri(b.id, c.id, tip);
          if (lw <= lu) {
            // The way back is the shorter: its wall ends on the ridge from the tip to c, and the way out carries on past it.
            const root = here(c, depth);
            tri(tip, c.id, root);
            tri(c.id, d.id, root);
            tri(a.id, tip, root);
            c.id = root;
          } else {
            const z = poly[(i + m - 2) % m];
            const root = here(a, depth);
            tri(z.id, a.id, root);
            tri(a.id, tip, root);
            tri(tip, c.id, root);
            a.id = root;
          }
          poly.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    // Down to a ridge: bring both of its ends up to date, which closes the two walls either side of it.
    if (poly.length === 2) {
      const [a, b] = poly;
      const nb = here(b, depth);
      // (Both ends at one place is a roof that comes to a point: one corner serves for both.)
      const [bx, bz] = at(nb);
      const na = Math.hypot(a.x - bx, a.z - bz) < 1e-6 ? nb : here(a, depth);
      tri(a.id, b.id, nb);
      tri(a.id, nb, na);
      tri(b.id, a.id, na);
      tri(b.id, na, nb);
    }
    return poly;
  };
  /** Ends an outline where it is: every wall's plane is brought up to it, and it is left as a flat top. */
  const cap = (poly: Corner[], depth: number) => {
    if (poly.length < 3) return;
    const top = poly.map((c) => here(c, depth));
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      tri(poly[i].id, poly[j].id, top[j]);
      tri(poly[i].id, top[j], top[i]);
    }
    let twice = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) twice += poly[j].x * poly[i].z - poly[i].x * poly[j].z;
    if (Math.abs(twice) > 0.02) caps.push(top);
  };

  const queue: { poly: Corner[]; depth: number }[] = [{ poly: start, depth: 0 }];
  while (queue.length) {
    const { poly, depth } = queue.pop() as { poly: Corner[]; depth: number };
    const n = poly.length;
    if (n < 3) continue;
    if (steps++ >= SHELL.maxSteps) {
      cap(poly, depth);
      continue;
    }
    // Each wall: its direction, its length, and the way indoors.
    const ex = new Float64Array(n);
    const ez = new Float64Array(n);
    const len = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const q = poly[(i + 1) % n];
      len[i] = Math.hypot(q.x - poly[i].x, q.z - poly[i].z);
      ex[i] = (q.x - poly[i].x) / len[i];
      ez[i] = (q.z - poly[i].z) / len[i];
    }
    // Each corner moves along the mitre of its two walls, so both stay on their own lines.
    const vx = new Float64Array(n);
    const vz = new Float64Array(n);
    const reflex: number[] = [];
    let stuck = false;
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n;
      const ax = -ez[p] * side;
      const az = ex[p] * side;
      const bx = -ez[i] * side;
      const bz = ex[i] * side;
      const fold = 1 + ax * bx + az * bz;
      // Two walls folded flat against each other from outside: nothing sensible moves from here.
      if (fold < 1e-4) stuck = true;
      vx[i] = (ax + bx) / fold;
      vz[i] = (az + bz) / fold;
      if ((ex[p] * ez[i] - ez[p] * ex[i]) * side < -1e-9) reflex.push(i);
    }
    if (stuck) {
      cap(poly, depth);
      continue;
    }
    // How far before the first wall has shortened to nothing...
    let step = Infinity;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const rate = (vx[j] - vx[i]) * ex[i] + (vz[j] - vz[i]) * ez[i];
      if (rate < -1e-9) step = Math.min(step, len[i] / -rate);
    }
    // ...or before a corner that points indoors has reached a wall across from it.
    let split: { corner: number; wall: number } | null = null;
    for (const i of reflex) {
      for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n;
        if (j === i || j1 === i) continue;
        const nx = -ez[j] * side;
        const nz = ex[j] * side;
        const gap = (poly[i].x - poly[j].x) * nx + (poly[i].z - poly[j].z) * nz;
        const closing = 1 - (vx[i] * nx + vz[i] * nz);
        if (gap <= 1e-9 || closing <= 1e-9) continue;
        const d = gap / closing;
        if (d >= step - 1e-9) continue;
        // Only if it lands on the wall itself, as the wall is by then, not on its line beyond an end.
        const ax = poly[j].x + vx[j] * d;
        const az = poly[j].z + vz[j] * d;
        const bx = poly[j1].x + vx[j1] * d;
        const bz = poly[j1].z + vz[j1] * d;
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
        if (l2 < 1e-8) continue;
        const along = ((poly[i].x + vx[i] * d - ax) * (bx - ax) + (poly[i].z + vz[i] * d - az) * (bz - az)) / l2;
        if (along < -0.02 || along > 1.02) continue;
        step = d;
        split = { corner: i, wall: j };
      }
    }
    if (!Number.isFinite(step)) {
      cap(poly, depth);
      continue;
    }

    /** Whether the outline, moved in by d, is still an outline: nothing crossed, nothing turned inside out. */
    const sound = (d: number): boolean => {
      const qx = new Float64Array(n);
      const qz = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        qx[i] = poly[i].x + vx[i] * d;
        qz[i] = poly[i].z + vz[i] * d;
      }
      const tiny = 1e-9;
      for (let i = 0; i < n; i++) {
        const i1 = (i + 1) % n;
        for (let j = i + 2; j < n; j++) {
          const j1 = (j + 1) % n;
          if (j1 === i) continue;
          const o1 = turn(qx[i], qz[i], qx[i1], qz[i1], qx[j], qz[j]);
          const o2 = turn(qx[i], qz[i], qx[i1], qz[i1], qx[j1], qz[j1]);
          if (!((o1 > tiny && o2 < -tiny) || (o1 < -tiny && o2 > tiny))) continue;
          const o3 = turn(qx[j], qz[j], qx[j1], qz[j1], qx[i], qz[i]);
          const o4 = turn(qx[j], qz[j], qx[j1], qz[j1], qx[i1], qz[i1]);
          if ((o3 > tiny && o4 < -tiny) || (o3 < -tiny && o4 > tiny)) return false;
        }
      }
      // Two walls that have passed through each other cross nothing, but what lies just indoors
      // of each is then no longer inside the outline.
      for (let i = 0; i < n; i++) {
        const i1 = (i + 1) % n;
        if (Math.hypot(qx[i1] - qx[i], qz[i1] - qz[i]) < 0.25) continue;
        // A tenth of a millimetre indoors: closer than two walls about to meet are when this is asked.
        const px = (qx[i] + qx[i1]) / 2 - ez[i] * side * 1e-4;
        const pz = (qz[i] + qz[i1]) / 2 + ex[i] * side * 1e-4;
        let wind = 0;
        for (let k = 0; k < n; k++) {
          const k1 = (k + 1) % n;
          if (qz[k] <= pz) {
            if (qz[k1] > pz && turn(qx[k], qz[k], qx[k1], qz[k1], px, pz) > 0) wind++;
          } else if (qz[k1] <= pz && turn(qx[k], qz[k], qx[k1], qz[k1], px, pz) < 0) wind--;
        }
        if (wind !== side) return false;
      }
      return true;
    };

    // A last guard, for whatever the two rules above did not foresee: asked a little short of the
    // step, where nothing has yet closed to a point or a line, the outline must still be sound.
    // If it is not, go only as far as it is, and stop there.
    let last = false;
    const probe = step - Math.max(4e-4, Math.min(0.02, step * 0.02));
    if (reflex.length > 0 && probe > 0 && !sound(probe)) {
      let lo = 0;
      let hi = probe;
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        if (sound(mid)) lo = mid;
        else hi = mid;
      }
      if (lo < 0.05) {
        cap(poly, depth);
        continue;
      }
      step = lo;
      split = null;
      last = true;
    }
    const now = depth + step;
    deepest = Math.max(deepest, now);
    for (let i = 0; i < n; i++) {
      poly[i].x += vx[i] * step;
      poly[i].z += vz[i] * step;
    }

    if (last) cap(tidy(poly, now), now);
    else if (split) {
      // The corner has met the wall: it becomes a roof corner, its own two walls run up to it,
      // and the wall it met is cut there into the two it will be from now on.
      const c = poly[split.corner];
      const node = here(c, now);
      const before = poly[(split.corner + n - 1) % n];
      const after = poly[(split.corner + 1) % n];
      const from = poly[split.wall];
      const to = poly[(split.wall + 1) % n];
      tri(before.id, c.id, node);
      tri(c.id, after.id, node);
      tri(from.id, to.id, node);
      c.id = node;
      // One piece from the corner round to the wall's start, the other from the wall's end round
      // to the corner. The corner belongs to both.
      const one: Corner[] = [];
      for (let k = split.corner; ; k = (k + 1) % n) {
        one.push(poly[k]);
        if (k === split.wall) break;
      }
      const two: Corner[] = [{ x: c.x, z: c.z, id: node }];
      for (let k = (split.wall + 1) % n; k !== split.corner; k = (k + 1) % n) two.push(poly[k]);
      queue.push({ poly: tidy(one, now), depth: now }, { poly: tidy(two, now), depth: now });
    } else queue.push({ poly: tidy(poly, now), depth: now });
  }

  if (deepest < 0.3) return null;
  // The same pitch as a house beside it, and never so tall that the walls under it are too short to be walls.
  const pitch = ((22 + 10 * seeded(seed, 1)) * Math.PI) / 180;
  const rise = Math.min(deepest * Math.tan(pitch), allowed);
  if (rise < PITCHED.minRise) return null;

  // It must add up: seen from above, the triangles and the flat tops together are the footprint.
  let covered = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [ax, az] = at(triangles[t]);
    const [bx, bz] = at(triangles[t + 1]);
    const [cx, cz] = at(triangles[t + 2]);
    covered += Math.abs(turn(ax, az, bx, bz, cx, cz)) / 2;
  }
  for (const c of caps) {
    let twice = 0;
    for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
      const [px, pz] = at(c[j]);
      const [qx, qz] = at(c[i]);
      twice += px * qz - qx * pz;
    }
    covered += Math.abs(twice) / 2;
  }
  if (Math.abs(covered - Math.abs(area) / 2) > SHELL.tolerance * (Math.abs(area) / 2)) return null;
  for (let k = 2; k < points.length; k += 3) points[k] *= rise / deepest;
  return { rise, points, triangles, caps };
}

/** Whether a style byte is one of the kinds that has a pitched roof: a house or a small shop under iron or tile. */
export function pitchedStyle(style: number): boolean {
  const wall = style & 15;
  const roof = (style >> 4) & 15;
  return roof <= ROOF_PITCHED_MAX && wall >= WALL_KIND.commercial[0] && wall <= WALL_KIND.house[1];
}

/** Towers this tall, with this much roof, carry a plant room. */
export const PLANT_ROOM = { minHeight: 42, minArea: 320, minWidth: 14 } as const;

export interface PlantRoom {
  /** Its footprint: four corners, (x, z), wound like the building's ring. */
  corners: [number, number][];
  /** How far it stands above the building's top, metres. */
  height: number;
}

/**
 * The plant room on a tower's roof, or null: a box a third of the roof's size, set off-centre,
 * lined up with the building. Only for simple footprints, where the box is sure to be on the roof.
 */
export function plantRoom(ring: ArrayLike<number>, height: number, seed: number): PlantRoom | null {
  const n = ring.length >> 1;
  if (height < PLANT_ROOM.minHeight || n < 4 || n > 12) return null;
  const r = boundingRectangle(ring);
  if (r.area < PLANT_ROOM.minArea || r.halfWidth * 2 < PLANT_ROOM.minWidth || r.area < 0.75 * 4 * r.halfLength * r.halfWidth) return null;
  const hl = r.halfLength * (0.3 + 0.12 * seeded(seed, 3));
  const hw = r.halfWidth * (0.3 + 0.12 * seeded(seed, 4));
  const ou = (seeded(seed, 5) - 0.5) * r.halfLength * 0.5;
  const ov = (seeded(seed, 6) - 0.5) * r.halfWidth * 0.5;
  const vx = -r.uz;
  const vz = r.ux;
  const cx = r.cx + r.ux * ou + vx * ov;
  const cz = r.cz + r.uz * ou + vz * ov;
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => [cx + r.ux * hl * su + vx * hw * sv, cz + r.uz * hl * su + vz * hw * sv]);
  for (const [x, z] of corners) if (!inside(ring, n, x, z)) return null;
  // Wound the way the ring is.
  let ringArea = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) ringArea += ring[j * 2] * ring[i * 2 + 1] - ring[i * 2] * ring[j * 2 + 1];
  let own = 0;
  for (let i = 0, j = 3; i < 4; j = i++) own += corners[j][0] * corners[i][1] - corners[i][0] * corners[j][1];
  if (Math.sign(own) !== Math.sign(ringArea)) corners.reverse();
  return { corners, height: 3.6 + Math.round(seeded(seed, 7) * 5) * 0.5 };
}
