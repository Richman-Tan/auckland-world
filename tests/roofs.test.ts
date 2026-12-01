import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildCollisionGrid } from '../src/shared/collision';
import { type BuildingRecord, decodeBuildings, decodeTerrain, encodeBuildings } from '../src/shared/mapFormat';
import { makeStyle } from '../src/shared/palette';
import { ROOF_LOD } from '../src/shared/detail';
import { PITCHED, PLANT_ROOM, type RoofShell, SHELL, boundingRectangle, buildingSeed, pitchedStyle, plantRoom, roofPlan, roofShell, seeded } from '../src/shared/roofs';
import { PLANT_ROOM_STYLE, STYLE_SIZE, extrudeBuildings, shellFaces } from '../src/world/extrude';

const bounds = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
/** A rectangle w (east-west) by d (north-south) with its south-west corner at (x, z), counter-clockwise on a north-up map. */
const rect = (x: number, z: number, w: number, d: number) => [x, z, x + w, z, x + w, z - d, x, z - d];
const HOUSE = makeStyle(6, 0); // weatherboard under red iron
const TOWER = makeStyle(0, 5); // glass under flat concrete
const build = (list: BuildingRecord[]) => decodeBuildings(encodeBuildings(list));

/** A seed that gives the roof kind asked for on a long rectangle. */
function seedFor(kind: 'hip' | 'gable'): number {
  for (let s = 0; s < 256; s++) if (roofPlan(rect(0, 0, 14, 8), 7, s, true).kind === kind) return s;
  throw new Error(`no seed gives a ${kind} roof`);
}

describe('the smallest rectangle round a footprint', () => {
  it('finds the long axis of a rectangle however it is turned', () => {
    const r = boundingRectangle(rect(10, 5, 14, 8));
    expect(r.halfLength).toBeCloseTo(7, 6);
    expect(r.halfWidth).toBeCloseTo(4, 6);
    expect([r.cx, r.cz]).toEqual([17, 1]);
    expect(Math.abs(r.ux)).toBeCloseTo(1, 6);
    expect(r.area).toBeCloseTo(112, 6);
    // Turned 30 degrees: the same rectangle, the axis turned with it.
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    const turned = rect(-7, 4, 14, 8).map((_, i, a) => (i % 2 === 0 ? a[i] * c - a[i + 1] * s : a[i - 1] * s + a[i] * c));
    const t = boundingRectangle(turned);
    expect(t.halfLength).toBeCloseTo(7, 5);
    expect(t.halfWidth).toBeCloseTo(4, 5);
    expect(Math.abs(t.ux * c + t.uz * s)).toBeCloseTo(1, 5);
  });
});

describe('working out a roof', () => {
  it('gives a house a hip or a gable, with the ridge along the long side and over the building', () => {
    for (const kind of ['hip', 'gable'] as const) {
      const p = roofPlan(rect(0, 0, 14, 8), 7, seedFor(kind), true);
      expect(p.kind).toBe(kind);
      // Along the middle of the 14 m side.
      expect(p.a[1]).toBeCloseTo(-4, 6);
      expect(p.b[1]).toBeCloseTo(-4, 6);
      const ridge = Math.abs(p.b[0] - p.a[0]);
      if (kind === 'hip') expect(ridge).toBeCloseTo(14 - 8, 6);
      else expect(ridge).toBeGreaterThan(13);
      for (const x of [p.a[0], p.b[0]]) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(14);
      }
      // A pitch between 22 and 32 degrees over half the 8 m width.
      expect(p.rise).toBeGreaterThan(4 * Math.tan((22 * Math.PI) / 180) - 1e-6);
      expect(p.rise).toBeLessThan(4 * Math.tan((32 * Math.PI) / 180) + 1e-6);
      // Two corners run to each end.
      expect(Array.from(p.end).sort()).toEqual([0, 0, 1, 1]);
    }
  });

  it('brings a square roof to a point', () => {
    const p = roofPlan(rect(0, 0, 9, 9), 7, 3, true);
    expect(p.kind).toBe('hip');
    expect(p.a).toEqual(p.b);
  });

  it('never leaves the walls too short, and gives up on a roof that would be too low', () => {
    // 3.6 m to the top: 2.3 m of wall leaves 1.3 m of roof at most.
    const low = roofPlan(rect(0, 0, 14, 8), 3.6, 0, true);
    expect(low.kind).not.toBe('flat');
    expect(low.rise).toBeCloseTo(3.6 - PITCHED.minWall, 6);
    expect(roofPlan(rect(0, 0, 14, 8), 3, 0, true).kind).toBe('flat');
  });

  it('leaves alone what the rule does not fit', () => {
    const ok = rect(0, 0, 14, 8);
    expect(roofPlan(ok, 7, 0, false).kind).toBe('flat'); // not a house
    expect(roofPlan(ok, PITCHED.maxHeight + 1, 0, true).kind).toBe('flat'); // too tall
    expect(roofPlan(rect(0, 0, 14, 3), 7, 0, true).kind).toBe('flat'); // too narrow
    expect(roofPlan(rect(0, 0, 60, 12), 7, 0, true).kind).toBe('flat'); // too long
    expect(roofPlan([0, 0, 5, 0, 0, -5], 7, 0, true).kind).toBe('flat'); // a triangle
    // An L: it fills too little of its bounding rectangle.
    expect(roofPlan([0, 0, 14, 0, 14, -4, 5, -4, 5, -12, 0, -12], 7, 0, true).kind).toBe('flat');
  });

  it('is the same roof every time, and different houses get different ones', () => {
    expect(roofPlan(rect(0, 0, 14, 8), 7, 41, true)).toEqual(roofPlan(rect(0, 0, 14, 8), 7, 41, true));
    const kinds = new Set<string>();
    const rises = new Set<number>();
    for (let s = 0; s < 64; s++) {
      const p = roofPlan(rect(0, 0, 14, 8), 9, s, true);
      kinds.add(p.kind);
      rises.add(Math.round(p.rise * 100));
    }
    expect(kinds).toEqual(new Set(['hip', 'gable']));
    expect(rises.size).toBeGreaterThan(20);
    expect(seeded(5, 1)).toBe(seeded(5, 1));
    expect(buildingSeed(12.25, -3.5)).toBe(buildingSeed(12.25, -3.5));
    expect(buildingSeed(12.25, -3.5)).toBeLessThan(256);
  });

  it('knows which styles are pitched: houses and small shops under iron or tile', () => {
    expect(pitchedStyle(makeStyle(6, 0))).toBe(true);
    expect(pitchedStyle(makeStyle(12, 4))).toBe(true);
    expect(pitchedStyle(makeStyle(3, 2))).toBe(true);
    expect(pitchedStyle(makeStyle(6, 5))).toBe(false); // a flat concrete roof
    expect(pitchedStyle(makeStyle(0, 0))).toBe(false); // a glass tower
    expect(pitchedStyle(makeStyle(13, 3))).toBe(false); // a shed
  });
});

interface Tri {
  /** Corner positions. */
  p: [number, number, number][];
  /** Normal, not normalised. */
  n: [number, number, number];
}
function triangles(chunk: { positions: Float32Array; indices: ArrayLike<number> }): Tri[] {
  const out: Tri[] = [];
  for (let t = 0; t < chunk.indices.length; t += 3) {
    const p = [0, 1, 2].map((k) => {
      const v = chunk.indices[t + k] * 3;
      return [chunk.positions[v], chunk.positions[v + 1], chunk.positions[v + 2]] as [number, number, number];
    });
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const w = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    out.push({ p, n: [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]] });
  }
  return out;
}

describe('a house with a pitched roof', () => {
  for (const kind of ['hip', 'gable'] as const) {
    const seedWanted = seedFor(kind);
    // Find where to put the house so that its own seed (from its first corner) gives this kind.
    let x0 = 0;
    while (roofPlan(rect(x0, 0, 14, 8), 7, buildingSeed(x0, 0), true).kind !== kind) x0 += 0.25;
    void seedWanted;
    const house: BuildingRecord = { rings: [rect(x0, 0, 14, 8)], baseY: 20, topY: 27, style: HOUSE };
    const [chunk] = extrudeBuildings(build([house]), { bounds });
    const plan = roofPlan(rect(x0, 0, 14, 8), 7, buildingSeed(x0, 0), true);
    const eave = 27 - plan.rise;
    const tris = triangles(chunk);

    it(`${kind}: ten vertices, eight wall triangles and six of roof`, () => {
      expect(chunk.positions.length / 3).toBe(10);
      expect(tris).toHaveLength(8 + 6);
    });

    it(`${kind}: the ridge is at the height the map records, and the walls stop at the eaves`, () => {
      const ys = new Set<number>();
      for (let v = 0; v < chunk.positions.length / 3; v++) ys.add(Math.round(chunk.positions[v * 3 + 1] * 1000) / 1000);
      expect([...ys].sort((a, b) => a - b)).toEqual([20, Math.round(eave * 1000) / 1000, 27]);
      // Nothing is above the recorded top: collision needs no knowledge of the roof.
      for (let v = 0; v < chunk.positions.length / 3; v++) expect(chunk.positions[v * 3 + 1]).toBeLessThanOrEqual(27);
      // Every vertex says where the eaves are.
      for (let v = 0; v < chunk.positions.length / 3; v++) {
        expect(chunk.style[v * STYLE_SIZE + 1]).toBe(70);
        expect(chunk.style[v * STYLE_SIZE + 3]).toBe(Math.round((7 - plan.rise) * 10));
      }
    });

    it(`${kind}: every face of the roof faces the sky or stands upright, and the walls face out`, () => {
      const centre = [x0 + 7, -4];
      let sloped = 0;
      for (const t of tris) {
        const top = Math.max(...t.p.map((q) => q[1]));
        const bottom = Math.min(...t.p.map((q) => q[1]));
        const len = Math.hypot(...t.n);
        expect(len).toBeGreaterThan(1e-6);
        if (bottom >= eave - 1e-3) {
          // Roof: sloping faces up; a gable's end wall may be all but upright, leaning in.
          expect(t.n[1] / len).toBeGreaterThan(-1e-6);
          if (t.n[1] / len > 0.5) sloped++;
          expect(top).toBeCloseTo(27, 6);
        } else {
          // Wall: upright and facing away from the middle of the house.
          expect(Math.abs(t.n[1] / len)).toBeLessThan(1e-6);
          const c = [(t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3, (t.p[0][2] + t.p[1][2] + t.p[2][2]) / 3];
          expect(t.n[0] * (c[0] - centre[0]) + t.n[2] * (c[1] - centre[1])).toBeGreaterThan(0);
        }
      }
      // A hip has four sloping faces (six triangles); a gable two (four triangles) and two end walls.
      expect(sloped).toBe(kind === 'hip' ? 6 : 4);
    });

    it(`${kind}: the roof covers the footprint exactly`, () => {
      let area = 0;
      for (const t of tris) if (Math.min(...t.p.map((q) => q[1])) >= eave - 1e-3) area += Math.abs(t.n[1]) / 2;
      expect(area).toBeCloseTo(14 * 8, kind === 'hip' ? 6 : 0);
    });
  }

  it('keeps its flat roof on the low tier, and on anything that is not a house', () => {
    const house: BuildingRecord = { rings: [rect(0, 0, 14, 8)], baseY: 0, topY: 7, style: HOUSE };
    const [low] = extrudeBuildings(build([house]), { bounds, quality: 'low' });
    expect(low.positions.length / 3).toBe(8);
    expect(low.indices.length / 3).toBe(10);
    const office: BuildingRecord = { rings: [rect(0, 0, 14, 8)], baseY: 0, topY: 7, style: makeStyle(6, 5) };
    const [flat] = extrudeBuildings(build([office]), { bounds });
    expect(flat.positions.length / 3).toBe(8);
  });
});

describe('a plant room on a tower', () => {
  const ring = rect(0, 0, 30, 24);
  const tower: BuildingRecord = { rings: [ring], baseY: 10, topY: 70, style: TOWER };
  const room = plantRoom(ring, 60, buildingSeed(ring[0], ring[1]));

  it('is a box a few metres high, inside the roof and lined up with the building', () => {
    expect(room).not.toBeNull();
    expect(room!.height).toBeGreaterThanOrEqual(3.5);
    expect(room!.height).toBeLessThanOrEqual(6.2);
    for (const [x, z] of room!.corners) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(30);
      expect(z).toBeLessThan(0);
      expect(z).toBeGreaterThan(-24);
    }
    const [a, b, c] = room!.corners;
    // Right angles, sides along the building's own.
    expect((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])).toBeCloseTo(0, 6);
    expect(Math.min(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))).toBeCloseTo(0, 6);
  });

  it('is only for towers with room for one', () => {
    expect(plantRoom(ring, PLANT_ROOM.minHeight - 1, 0)).toBeNull();
    expect(plantRoom(rect(0, 0, 12, 12), 60, 0)).toBeNull(); // too small a roof
    expect(plantRoom(rect(0, 0, 60, 10), 60, 0)).toBeNull(); // too narrow
  });

  it('is drawn: eight more vertices in its own style, ten more triangles, all above the roof', () => {
    const [chunk] = extrudeBuildings(build([tower]), { bounds });
    expect(chunk.positions.length / 3).toBe(8 + 8);
    expect(chunk.indices.length / 3).toBe(10 + 10);
    let own = 0;
    for (let v = 0; v < chunk.positions.length / 3; v++) {
      if ((chunk.style[v * STYLE_SIZE] & 255) !== PLANT_ROOM_STYLE) continue;
      own++;
      expect(chunk.positions[v * 3 + 1]).toBeGreaterThanOrEqual(70);
      expect(chunk.positions[v * 3 + 1]).toBeLessThanOrEqual(70 + room!.height + 1e-4);
    }
    expect(own).toBe(8);
    // Its walls face out and its roof up.
    const cx = (room!.corners[0][0] + room!.corners[2][0]) / 2;
    const cz = (room!.corners[0][1] + room!.corners[2][1]) / 2;
    for (const t of triangles(chunk)) {
      if (Math.min(...t.p.map((q) => q[1])) < 70) continue;
      const len = Math.hypot(...t.n);
      const flat = Math.abs(t.n[1] / len) > 0.5;
      if (flat) expect(t.n[1]).toBeGreaterThan(0);
      else if (Math.max(...t.p.map((q) => q[1])) > 70 + 1e-3) {
        const c = [(t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3, (t.p[0][2] + t.p[1][2] + t.p[2][2]) / 3];
        expect(t.n[0] * (c[0] - cx) + t.n[2] * (c[1] - cz)).toBeGreaterThan(0);
      }
    }
    // The sphere the chunk is culled by reaches the top of it.
    expect(chunk.sphere.y + chunk.sphere.r).toBeGreaterThanOrEqual(70 + room!.height - 1e-3);
  });

  it('can be hit: the collision grid is as tall as what is drawn', () => {
    const heights = new Float32Array(21 * 21).fill(10);
    const terrain = { cols: 21, rows: 21, cell: 20, x0: -200, z0: -200, minH: 10, maxH: 10, heights };
    const grid = buildCollisionGrid(terrain, build([tower]), bounds, 6);
    let top = 0;
    for (const v of grid.data) top = Math.max(top, v / 10);
    expect(top).toBeCloseTo(70 + room!.height, 1);
  });
});

/* ------------------------------------------------- a roof for any footprint */

/** A shell's corners as [x, z, height above the eaves], the footprint's own first. */
function shellCorners(ring: number[], s: RoofShell): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < ring.length; i += 2) out.push([ring[i], ring[i + 1], 0]);
  for (let i = 0; i < s.points.length; i += 3) out.push([s.points[i], s.points[i + 1], s.points[i + 2]]);
  return out;
}
const ringArea = (ring: ArrayLike<number>) => {
  let a = 0;
  for (let i = 0, n = ring.length / 2, j = n - 1; i < n; j = i++) a += ring[j * 2] * ring[i * 2 + 1] - ring[i * 2] * ring[j * 2 + 1];
  return Math.abs(a) / 2;
};
/** How much of the footprint the shell's triangles cover, seen from above, as a share of it. */
function coverage(ring: number[], s: RoofShell): number {
  const c = shellCorners(ring, s);
  const faces = shellFaces(ring, s);
  let sum = 0;
  for (let t = 0; t < faces.length; t += 3) {
    const [a, b, d] = [c[faces[t]], c[faces[t + 1]], c[faces[t + 2]]];
    sum += Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])) / 2;
  }
  return sum / ringArea(ring);
}
/** The steepness of each sloping triangle: rise over run. */
function slopes(ring: number[], s: RoofShell): number[] {
  const c = shellCorners(ring, s);
  const faces = shellFaces(ring, s);
  const out: number[] = [];
  for (let t = 0; t < faces.length; t += 3) {
    const [a, b, d] = [c[faces[t]], c[faces[t + 1]], c[faces[t + 2]]];
    const u = [b[0] - a[0], b[2] - a[2], b[1] - a[1]];
    const w = [d[0] - a[0], d[2] - a[2], d[1] - a[1]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    // Slivers that close a hair's gap along a ridge say nothing about the pitch.
    if (Math.hypot(n[0], n[1], n[2]) < 0.05) continue;
    out.push(Math.hypot(n[0], n[2]) / Math.abs(n[1]));
  }
  return out;
}
/** Is the point inside the triangle, seen from above? */
const inTriangle = (p: number[], a: number[], b: number[], c: number[]) => {
  const s1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const s2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]);
  const s3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0]);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
};

describe('a roof folded in from the walls of any footprint', () => {
  // x east, z south, as the map has it.
  const shapes: Record<string, number[]> = {
    rectangle: [0, 0, 12, 0, 12, 8, 0, 8],
    'an L with equal wings': [0, 0, 14, 0, 14, 6, 6, 6, 6, 14, 0, 14],
    'an L with a narrow wing': [0, 0, 16, 0, 16, 5, 8, 5, 8, 14, 0, 14],
    'the same L drawn the other way round': [0, 14, 8, 14, 8, 5, 16, 5, 16, 0, 0, 0],
    'a rectangle with a porch': [0, 0, 5, 0, 5, -1.5, 8, -1.5, 8, 0, 14, 0, 14, 9, 0, 9],
    'a rectangle with a notch': [0, 0, 5, 0, 5, 1.5, 8, 1.5, 8, 0, 14, 0, 14, 9, 0, 9],
    'a T': [0, 0, 15, 0, 15, 5, 10, 5, 10, 12, 5, 12, 5, 5, 0, 5],
    // Real houses are not square to anything: corners a quarter of a metre off, wings that taper.
    'a crooked L from the map': [0, 0, 7.25, 2.5, 6, 5.75, 10.25, 7, 14, -3.25, 2.5, -7.25],
    'another, with a wing that widens': [0, 0, 0, 7.75, -11, 7.75, -11, 13.75, 7, 13, 7, 0],
  };

  it('is the ordinary hip roof on a rectangle: two more corners and six triangles', () => {
    const s = roofShell(shapes.rectangle, 6, 3, true)!;
    expect(s.points.length / 3).toBe(2);
    expect(s.triangles.length / 3).toBe(6);
    expect(s.caps).toEqual([]);
    // The ridge runs along the middle, a half-width in from each end, at the full rise.
    const ridge = [0, 1].map((k) => s.points.slice(k * 3, k * 3 + 3)).sort((a, b) => a[0] - b[0]);
    expect(ridge[0][0]).toBeCloseTo(4, 6);
    expect(ridge[1][0]).toBeCloseTo(8, 6);
    for (const r of ridge) {
      expect(r[1]).toBeCloseTo(4, 6);
      expect(r[2]).toBeCloseTo(s.rise, 6);
    }
    // At the pitch a ridge roof beside it would have.
    const pitch = ((22 + 10 * seeded(3, 1)) * Math.PI) / 180;
    expect(s.rise).toBeCloseTo(4 * Math.tan(pitch), 6);
  });

  for (const [name, ring] of Object.entries(shapes)) {
    it(`covers ${name} exactly once, at one pitch, and comes to a ridge`, () => {
      const s = roofShell(ring, 7, 5, true)!;
      expect(s, name).not.toBeNull();
      // Nothing left flat on top.
      expect(s.caps).toEqual([]);
      // Its triangles add up to the footprint...
      expect(coverage(ring, s)).toBeGreaterThan(1 - SHELL.tolerance);
      expect(coverage(ring, s)).toBeLessThan(1 + SHELL.tolerance);
      // ...and a spread of points inside the footprint is each under exactly one of them (give or take one on a seam).
      const c = shellCorners(ring, s);
      const faces = shellFaces(ring, s);
      const random = (k: number) => seeded(k, 77);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < ring.length; i += 2) {
        minX = Math.min(minX, ring[i]);
        maxX = Math.max(maxX, ring[i]);
        minZ = Math.min(minZ, ring[i + 1]);
        maxZ = Math.max(maxZ, ring[i + 1]);
      }
      let inside = 0;
      let once = 0;
      for (let k = 0; k < 400; k++) {
        const p = [minX + random(k * 2) * (maxX - minX), minZ + random(k * 2 + 1) * (maxZ - minZ)];
        let hits = 0;
        for (let t = 0; t < faces.length; t += 3) if (inTriangle(p, c[faces[t]], c[faces[t + 1]], c[faces[t + 2]])) hits++;
        // Is it in the footprint? (Even-odd.)
        let within = false;
        for (let i = 0, n = ring.length / 2, j = n - 1; i < n; j = i++) {
          const [xi, zi, xj, zj] = [ring[i * 2], ring[i * 2 + 1], ring[j * 2], ring[j * 2 + 1]];
          if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) within = !within;
        }
        if (!within) continue;
        inside++;
        if (hits === 1) once++;
        expect(hits, `${name} at ${p}`).toBeGreaterThanOrEqual(1);
      }
      expect(inside).toBeGreaterThan(100);
      expect(once / inside).toBeGreaterThan(0.97);
      // Every corner is between the eaves and the top, and the top is reached.
      let top = 0;
      for (let i = 2; i < s.points.length; i += 3) {
        expect(s.points[i]).toBeGreaterThan(-1e-9);
        expect(s.points[i]).toBeLessThanOrEqual(s.rise + 1e-9);
        top = Math.max(top, s.points[i]);
      }
      expect(top).toBeCloseTo(s.rise, 6);
      // Every plane rises at the same rate: one pitch all round, as a builder would frame it.
      const all = slopes(ring, s);
      const pitch = Math.max(...all);
      for (const sl of all) expect(sl).toBeGreaterThan(pitch * 0.9);
      expect(pitch).toBeGreaterThan(0.2);
      expect(pitch).toBeLessThan(0.7);
      // And it costs about what such a roof must: three triangles a wall at most.
      expect(faces.length / 3).toBeLessThanOrEqual(3 * (ring.length / 2));
    });
  }

  it('gives an L two ridges, the narrow wing\'s lower than the body\'s, and the same roof whichever way it is drawn', () => {
    const a = roofShell(shapes['an L with a narrow wing'], 7, 5, true)!;
    const heights = [...new Set(a.points.filter((_, i) => i % 3 === 2).map((h) => h.toFixed(3)))].map(Number).sort((x, y) => x - y);
    expect(heights).toHaveLength(2);
    // The wing is 5 wide and the body 8: their ridges stand in that proportion.
    expect(heights[0] / heights[1]).toBeCloseTo(5 / 8, 3);
    const b = roofShell(shapes['the same L drawn the other way round'], 7, 5, true)!;
    expect(b.rise).toBeCloseTo(a.rise, 9);
    expect(b.triangles.length).toBe(a.triangles.length);
    expect(b.points.length).toBe(a.points.length);
  });

  it('keeps the walls tall enough to be walls, and gives up where there is no room', () => {
    // A low building: the roof takes what is left above a 2.3 m wall, not its full pitch.
    const low = roofShell(shapes['an L with equal wings'], 3.5, 5, true)!;
    expect(low.rise).toBeCloseTo(3.5 - PITCHED.minWall, 9);
    // Too low for any roof, too tall for a house, not the kind of building, too many corners, too big.
    expect(roofShell(shapes.rectangle, 3, 5, true)).toBeNull();
    expect(roofShell(shapes.rectangle, 14, 5, true)).toBeNull();
    expect(roofShell(shapes.rectangle, 7, 5, false)).toBeNull();
    const many: number[] = [];
    for (let k = 0; k < SHELL.maxVertices + 2; k++) many.push(10 * Math.cos((k / (SHELL.maxVertices + 2)) * 2 * Math.PI), 10 * Math.sin((k / (SHELL.maxVertices + 2)) * 2 * Math.PI));
    expect(roofShell(many, 7, 5, true)).toBeNull();
    expect(roofShell([0, 0, 70, 0, 70, 10, 0, 10], 7, 5, true)).toBeNull();
    expect(roofShell([0, 0, 30, 0, 30, 30, 0, 30], 7, 5, true)).toBeNull();
    // A sliver of a shed: the roof would be lower than is worth drawing.
    expect(roofShell([0, 0, 6, 0, 6, 1.6, 0, 1.6], 7, 5, true)).toBeNull();
  });

  it('caps what it cannot finish flat, and still covers the footprint', () => {
    // Two rooms joined by a neck one metre wide: the neck's walls meet long before the rooms' do.
    const dumbbell = [0, 0, 8, 0, 8, 3.5, 12, 3.5, 12, 0, 20, 0, 20, 8, 12, 8, 12, 4.5, 8, 4.5, 8, 8, 0, 8];
    const s = roofShell(dumbbell, 8, 5, true);
    if (s) {
      expect(coverage(dumbbell, s)).toBeGreaterThan(1 - SHELL.tolerance);
      expect(coverage(dumbbell, s)).toBeLessThan(1 + SHELL.tolerance);
      for (let i = 2; i < s.points.length; i += 3) expect(s.points[i]).toBeLessThanOrEqual(s.rise + 1e-9);
    }
  });

  it('is the same roof every time', () => {
    const ring = shapes['a crooked L from the map'];
    expect(roofShell(ring, 7, 9, true)).toEqual(roofShell(ring, 7, 9, true));
  });
});

describe('a folded roof on a building', () => {
  const ring = [0, 0, 16, 0, 16, -5, 8, -5, 8, -14, 0, -14];
  const house: BuildingRecord = { rings: [ring], baseY: 20, topY: 27, style: HOUSE };
  const [chunk] = extrudeBuildings(build([house]), { bounds, quality: 'high' });
  const b = build([house]);
  const stored = [...b.xz.subarray(0, 12)];
  const shell = roofShell(stored, 7, buildingSeed(stored[0], stored[1]), true)!;

  it('stops the walls at the eaves and puts the highest ridge at the height the map records', () => {
    expect(roofPlan(stored, 7, buildingSeed(stored[0], stored[1]), true).kind).toBe('flat');
    expect(shell).not.toBeNull();
    const ys = [...new Set(Array.from({ length: chunk.positions.length / 3 }, (_, v) => Math.round(chunk.positions[v * 3 + 1] * 1000) / 1000))].sort((x, y) => x - y);
    expect(ys[0]).toBe(20);
    expect(ys[1]).toBeCloseTo(27 - shell.rise, 3);
    expect(ys[ys.length - 1]).toBeCloseTo(27, 3);
    // Every vertex says the same about its building: how tall it is and where its eaves are.
    for (let v = 0; v < chunk.positions.length / 3; v++) {
      expect(chunk.style[v * STYLE_SIZE + 1]).toBe(70);
      expect(chunk.style[v * STYLE_SIZE + 3]).toBe(Math.round((7 - shell.rise) * 10));
    }
    // Twelve walls' worth of triangles and the roof's own.
    expect(chunk.indices.length / 3).toBe(12 + shellFaces(stored, shell).length / 3);
  });

  it('faces every roof triangle to the sky and every wall outwards', () => {
    const eaves = 27 - shell.rise;
    for (const t of triangles(chunk)) {
      const roof = t.p.every((q) => q[1] >= eaves - 1e-3);
      if (roof) expect(t.n[1]).toBeGreaterThan(0);
      else expect(Math.abs(t.n[1])).toBeLessThan(1e-6);
    }
  });

  it('has a far version with a flat roof at the eaves, in the same buffer', () => {
    expect(chunk.farIndices.buffer).toBe(chunk.indices.buffer);
    // The near version starts the buffer and the far one ends it; the walls are in both.
    expect(chunk.indices.byteOffset).toBe(0);
    expect(chunk.farIndices.byteOffset + chunk.farIndices.byteLength).toBe(chunk.indices.buffer.byteLength);
    const eaves = 27 - shell.rise;
    const far = triangles({ positions: chunk.positions, indices: chunk.farIndices });
    // Twelve wall triangles and a flat roof of four (six corners).
    expect(far).toHaveLength(12 + 4);
    let roofArea = 0;
    for (const t of far) {
      for (const q of t.p) expect(q[1]).toBeLessThanOrEqual(eaves + 1e-3);
      if (t.p.every((q) => Math.abs(q[1] - eaves) < 1e-3)) {
        expect(t.n[1]).toBeGreaterThan(0);
        roofArea += t.n[1] / 2;
      }
    }
    expect(roofArea).toBeCloseTo(ringArea(ring), 1);
    // The walls are the very same triangles in both.
    const walls = (list: Tri[]) => list.filter((t) => Math.abs(t.n[1]) < 1e-6).length;
    expect(walls(far)).toBe(walls(triangles(chunk)));
    // Far enough off for the swap to be less than a pixel of roof.
    expect(ROOF_LOD.far).toBeGreaterThan(ROOF_LOD.near);
    expect(ROOF_LOD.near).toBeGreaterThanOrEqual(900);
  });

  it('is left flat on the low tier, where near and far are the same thing', () => {
    const [low] = extrudeBuildings(build([house]), { bounds, quality: 'low' });
    expect(low.indices.length / 3).toBe(12 + 4);
    expect([...low.farIndices]).toEqual([...low.indices]);
    for (let v = 0; v < low.positions.length / 3; v++) expect([20, 27]).toContain(low.positions[v * 3 + 1]);
  });
});

const realDir = new URL('../public/map/', import.meta.url);
describe.runIf(existsSync(new URL('buildings.bin.gz', realDir)))('roofs on the real map', () => {
  const meta = JSON.parse(readFileSync(new URL('meta.json', realDir), 'utf8')) as { bounds: typeof bounds; terrain: { file: string } };
  const b = decodeBuildings(new Uint8Array(gunzipSync(readFileSync(new URL('buildings.bin.gz', realDir)))));
  void decodeTerrain;

  it('gives about twelve thousand houses a roof and a hundred or so towers a plant room', () => {
    let pitched = 0;
    let gables = 0;
    let rooms = 0;
    for (let i = 0; i < b.count; i++) {
      const r0 = b.buildingRingStart[i];
      if (b.buildingRingStart[i + 1] - r0 !== 1) continue;
      const ring = b.xz.subarray(b.ringVertexStart[r0] * 2, b.ringVertexStart[r0 + 1] * 2);
      const h = b.topY[i] - b.baseY[i];
      const seed = buildingSeed(ring[0], ring[1]);
      const p = roofPlan(ring, h, seed, pitchedStyle(b.style[i]));
      if (p.kind !== 'flat') pitched++;
      if (p.kind === 'gable') gables++;
      if (plantRoom(ring, h, seed)) rooms++;
    }
    expect(pitched).toBeGreaterThan(10_000);
    expect(pitched).toBeLessThan(16_000);
    expect(gables).toBeGreaterThan(1_000);
    expect(rooms).toBeGreaterThan(60);
    expect(rooms).toBeLessThan(400);
  });

  it('folds a roof onto about fourteen thousand more houses, each covering its footprint and no taller than the map says', () => {
    let folded = 0;
    let ridged = 0;
    let triangles = 0;
    for (let i = 0; i < b.count; i++) {
      const r0 = b.buildingRingStart[i];
      if (b.buildingRingStart[i + 1] - r0 !== 1 || !pitchedStyle(b.style[i])) continue;
      const ring = [...b.xz.subarray(b.ringVertexStart[r0] * 2, b.ringVertexStart[r0 + 1] * 2)];
      const h = b.topY[i] - b.baseY[i];
      const seed = buildingSeed(ring[0], ring[1]);
      if (roofPlan(ring, h, seed, true).kind !== 'flat') continue;
      const s = roofShell(ring, h, seed, true);
      if (!s) continue;
      folded++;
      if (s.caps.length === 0) ridged++;
      triangles += s.triangles.length / 3;
      // The walls are still walls, and nothing stands above the building's recorded top.
      expect(s.rise).toBeLessThanOrEqual(h - PITCHED.minWall + 1e-6);
      expect(s.rise).toBeGreaterThanOrEqual(PITCHED.minRise);
      // One that comes to a ridge everywhere is wholly its own triangles: they must add up.
      if (s.caps.length === 0) {
        const cover = coverage(ring, s);
        if (Math.abs(cover - 1) > SHELL.tolerance) throw new Error(`building ${i}: roof covers ${cover} of its footprint`);
      }
    }
    expect(folded).toBeGreaterThan(12_500);
    expect(folded).toBeLessThan(16_000);
    // Nearly all of them come to a ridge; a few hundred awkward ones keep a flat top.
    expect(ridged / folded).toBeGreaterThan(0.93);
    // About what the shapes need: some two dozen triangles a roof.
    expect(triangles / folded).toBeLessThan(28);
  });

  it('costs the near version about a quarter of a million triangles, the far version almost none, and the low tier only plant rooms', () => {
    const chunks = extrudeBuildings(b, { bounds: meta.bounds, quality: 'high' });
    const count = (quality: 'high' | 'low') => extrudeBuildings(b, { bounds: meta.bounds, quality }).reduce((n, c) => n + c.indices.length / 3, 0);
    const high = chunks.reduce((n, c) => n + c.indices.length / 3, 0);
    const far = chunks.reduce((n, c) => n + c.farIndices.length / 3, 0);
    // What the same buildings cost with flat roofs: walls two a corner, roof corners minus two (plus two a hole).
    let flat = 0;
    for (let i = 0; i < b.count; i++) {
      let v = 0;
      for (let r = b.buildingRingStart[i]; r < b.buildingRingStart[i + 1]; r++) v += b.ringVertexStart[r + 1] - b.ringVertexStart[r];
      flat += 2 * v + v - 2 + 2 * (b.buildingRingStart[i + 1] - b.buildingRingStart[i] - 1);
    }
    expect(high - flat).toBeGreaterThan(200_000);
    expect(high - flat).toBeLessThan(320_000);
    // From far away every pitched roof is a flat one again: the city costs what it did before it had roofs.
    expect(far - flat).toBeGreaterThanOrEqual(0);
    expect(far - flat).toBeLessThan(400 * 10);
    for (const c of chunks) {
      expect(c.farIndices.buffer).toBe(c.indices.buffer);
      expect(c.farIndices.length).toBeLessThanOrEqual(c.indices.length);
    }
    // The low tier has no pitched roofs (and drops its smallest buildings); plant rooms it must
    // have, because they can be hit.
    expect(count('low')).toBeLessThan(flat + 400 * 10);
    expect(count('low')).toBeLessThan(high - 30_000);
  });
});
