import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CollisionGrid } from '../src/shared/collision';
import type { MapMeta, TerrainGrid } from '../src/shared/mapFormat';
import { buildWorld, transferables } from '../src/world/buildWorld';
import { SKYLINE_LEVELS, SKYLINE_UNIT, type Skyline, buildSkyline } from '../src/world/skyline';

/** Flat ground at a height, big enough to cover the grid. */
const flat = (h: number): TerrainGrid => ({ cols: 2, rows: 2, cell: 1000, x0: -500, z0: -500, minH: h, maxH: h, heights: new Float32Array(4).fill(h) });
/** A collision grid of cols x rows six-metre squares at a height (metres), with some squares raised. */
function grid(cols: number, rows: number, ground: number, tops: Array<[number, number, number]>): CollisionGrid {
  const data = new Int16Array(cols * rows).fill(Math.round(ground * 10));
  for (const [c, r, top] of tops) data[r * cols + c] = Math.round(top * 10);
  return { cols, rows, cell: 6, x0: -cols * 3, z0: -rows * 3, data };
}
/** What a level holds at a square: its top above the water and how much of it is building, in metres. */
function at(s: Skyline, level: number, c: number, r: number): [number, number] {
  const [x, y] = [s.levels[level * 4], s.levels[level * 4 + 1]];
  const i = ((y + r) * s.width + x + c) * 2;
  return [s.data[i] * SKYLINE_UNIT, s.data[i + 1] * SKYLINE_UNIT];
}

describe('the skyline the harbour mirrors', () => {
  it('open water is nothing at all', () => {
    const s = buildSkyline(grid(16, 16, 0, []), flat(-5), 0);
    expect(s.data.every((v) => v === 0)).toBe(true);
    expect(s.tallest).toBe(0);
  });

  it('tells a building from the ground it stands on', () => {
    // Ground 9 m above the water, and on it one square of building 30 m high.
    const s = buildSkyline(grid(16, 16, 9, [[5, 7, 39]]), flat(9), 0);
    expect(at(s, 0, 5, 7)).toEqual([39, 30]);
    // the ground beside it has a top and nothing built on it
    expect(at(s, 0, 6, 7)).toEqual([9, 0]);
    expect(s.tallest).toBe(39);
  });

  it('measures from the water, wherever that is', () => {
    const s = buildSkyline(grid(8, 8, 2, [[1, 1, 32]]), flat(-4), 2);
    // over the sea: the building is 30 m above the water, all of it building
    expect(at(s, 0, 1, 1)).toEqual([30, 30]);
    expect(at(s, 0, 2, 2)).toEqual([0, 0]);
  });

  it('a low kerb or a rounding error is not a building, but anything taller is, however short', () => {
    const s = buildSkyline(grid(8, 8, 9, [[1, 1, 9.6], [2, 2, 10.5]]), flat(9), 0);
    expect(at(s, 0, 1, 1)[1]).toBe(0);
    expect(at(s, 0, 2, 2)[1]).toBeGreaterThan(0);
  });

  it('each coarser square holds the highest of the four beneath it', () => {
    const tops: Array<[number, number, number]> = [[5, 7, 60], [20, 3, 120], [31, 31, 45], [0, 0, 15]];
    const s = buildSkyline(grid(37, 33, 0, tops), flat(-3), 0);
    expect(s.levels.length).toBe(SKYLINE_LEVELS * 4);
    for (let l = 1; l < SKYLINE_LEVELS; l++) {
      const [cols, rows] = [s.levels[l * 4 + 2], s.levels[l * 4 + 3]];
      const [below, belowRows] = [s.levels[(l - 1) * 4 + 2], s.levels[(l - 1) * 4 + 3]];
      expect(cols).toBe(Math.ceil(below / 2));
      expect(rows).toBe(Math.ceil(belowRows / 2));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          let top = 0;
          let built = 0;
          for (let k = 0; k < 4; k++) {
            const [cc, rr] = [c * 2 + (k & 1), r * 2 + (k >> 1)];
            if (cc >= below || rr >= belowRows) continue;
            const v = at(s, l - 1, cc, rr);
            top = Math.max(top, v[0]);
            built = Math.max(built, v[1]);
          }
          expect(at(s, l, c, r)).toEqual([top, built]);
        }
      }
    }
    // and so the coarsest level still knows the tallest thing on the map
    let seen = 0;
    const last = SKYLINE_LEVELS - 1;
    for (let r = 0; r < s.levels[last * 4 + 3]; r++) for (let c = 0; c < s.levels[last * 4 + 2]; c++) seen = Math.max(seen, at(s, last, c, r)[0]);
    expect(seen).toBe(120);
  });

  it('the levels sit side by side in the picture without overlapping', () => {
    const s = buildSkyline(grid(37, 33, 0, []), flat(-3), 0);
    expect(s.data.length).toBe(s.width * s.height * 2);
    const used = new Uint8Array(s.width * s.height);
    for (let l = 0; l < SKYLINE_LEVELS; l++) {
      const [x, y, cols, rows] = s.levels.slice(l * 4, l * 4 + 4);
      expect(x + cols).toBeLessThanOrEqual(s.width);
      expect(y + rows).toBeLessThanOrEqual(s.height);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) used[(y + r) * s.width + x + c]++;
    }
    expect(Math.max(...used)).toBe(1);
  });

  it('what is too tall for a byte is as tall as a byte can say', () => {
    const s = buildSkyline(grid(8, 8, 0, [[1, 1, 900]]), flat(-3), 0);
    expect(at(s, 0, 1, 1)[0]).toBe(255 * SKYLINE_UNIT);
    expect(s.tallest).toBe(255 * SKYLINE_UNIT);
  });

  it('is built with the world, except on the lowest tier, which does not mirror', async () => {
    const dir = resolve(import.meta.dirname, '../public/map-fake');
    const meta = JSON.parse(readFileSync(resolve(dir, 'meta.json'), 'utf8')) as MapMeta;
    const args = () => ({
      terrain: new Uint8Array(readFileSync(resolve(dir, meta.terrain.file))),
      buildings: new Uint8Array(readFileSync(resolve(dir, meta.buildings.file))),
      bounds: meta.bounds,
      collisionCell: meta.collision.cell,
      waterLevel: meta.water.level,
    });
    const high = await buildWorld({ ...args(), quality: 'high' });
    expect(high.skyline).not.toBeNull();
    expect(high.skyline!.levels.slice(2, 4)).toEqual([high.grid.cols, high.grid.rows]);
    expect(high.skyline!.tallest).toBeGreaterThan(10);
    expect(transferables(high)).toContain(high.skyline!.data.buffer);
    const low = await buildWorld({ ...args(), quality: 'low' });
    expect(low.skyline).toBeNull();
  });
});
