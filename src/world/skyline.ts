/**
 * The city as the harbour sees it: how high the top of whatever stands on each square of ground is
 * above the water, and how much of that is building. The water's shader follows a ray off its
 * surface through this to find what is mirrored in it (createWaterMaterial).
 *
 * Made from the collision grid, which already holds the top of everything solid on six-metre
 * squares, so what is mirrored is what is there to be hit. The finest level is that grid; above it
 * are five more, each square the highest of the four beneath it, so a ray over open water crosses
 * two hundred metres in one step and only looks closely where something stands in its way.
 *
 * All six are laid side by side in one picture of two bytes a square: the finest on the left, the
 * others stacked in a column to its right.
 */
import type { CollisionGrid } from '../shared/collision';
import { type TerrainGrid, sampleTerrain } from '../shared/mapFormat';

/** Metres to a step of either byte: 255 of them reach 382 m. */
export const SKYLINE_UNIT = 1.5;
export const SKYLINE_LEVELS = 6;
/** Less than this above the ground is the ground (metres). */
const BUILT = 1;

export interface Skyline {
  /** The picture: two bytes a square, row by row from the north. */
  data: Uint8Array;
  width: number;
  height: number;
  /** For each level, where it sits in the picture and how big it is: x, y, columns, rows. */
  levels: number[];
  /** The finest level's square, in metres, and the corner it is measured from. */
  cell: number;
  x0: number;
  z0: number;
  /** The highest top there is, in metres above the water. */
  tallest: number;
}

export function buildSkyline(grid: CollisionGrid, terrain: TerrainGrid, waterLevel: number): Skyline {
  const cols: number[] = [grid.cols];
  const rows: number[] = [grid.rows];
  for (let l = 1; l < SKYLINE_LEVELS; l++) {
    cols.push(Math.ceil(cols[l - 1] / 2));
    rows.push(Math.ceil(rows[l - 1] / 2));
  }
  const width = cols[0] + cols[1];
  const height = Math.max(rows[0], rows.slice(1).reduce((a, b) => a + b, 0));
  const data = new Uint8Array(width * height * 2);
  const levels: number[] = [0, 0, cols[0], rows[0]];
  let y = 0;
  for (let l = 1; l < SKYLINE_LEVELS; l++) {
    levels.push(cols[0], y, cols[l], rows[l]);
    y += rows[l];
  }
  const at = (l: number, c: number, r: number) => ((levels[l * 4 + 1] + r) * width + levels[l * 4] + c) * 2;
  const byte = (metres: number) => Math.min(255, Math.max(0, Math.round(metres / SKYLINE_UNIT)));

  let tallest = 0;
  for (let r = 0; r < grid.rows; r++) {
    const z = grid.z0 + (r + 0.5) * grid.cell;
    for (let c = 0; c < grid.cols; c++) {
      const top = grid.data[r * grid.cols + c] / 10;
      // The grid's own ground: the terrain at the middle of the square, or the water over it.
      const ground = Math.max(waterLevel, sampleTerrain(terrain, grid.x0 + (c + 0.5) * grid.cell, z));
      const i = at(0, c, r);
      data[i] = byte(top - waterLevel);
      data[i + 1] = top - ground > BUILT ? Math.max(1, byte(top - ground)) : 0;
      if (top - waterLevel > tallest) tallest = top - waterLevel;
    }
  }
  for (let l = 1; l < SKYLINE_LEVELS; l++) {
    for (let r = 0; r < rows[l]; r++) {
      for (let c = 0; c < cols[l]; c++) {
        let top = 0;
        let built = 0;
        for (let k = 0; k < 4; k++) {
          const cc = c * 2 + (k & 1);
          const rr = r * 2 + (k >> 1);
          if (cc >= cols[l - 1] || rr >= rows[l - 1]) continue;
          const j = at(l - 1, cc, rr);
          if (data[j] > top) top = data[j];
          if (data[j + 1] > built) built = data[j + 1];
        }
        const i = at(l, c, r);
        data[i] = top;
        data[i + 1] = built;
      }
    }
  }
  return { data, width, height, levels, cell: grid.cell, x0: grid.x0, z0: grid.z0, tallest: Math.min(tallest, 255 * SKYLINE_UNIT) };
}
