/**
 * Which of two buildings is drawn in front where they share a wall.
 *
 * The map has buildings that stand in one another: a tower and the podium it rises from, drawn as
 * two outlines with an edge in common; a block surveyed twice. Their walls along that edge are in
 * the same place facing the same way, so the graphics card cannot tell which is nearer and draws
 * them in turns, pixel by pixel and frame by frame. While every building looked alike that did not
 * show. Now that each has windows and lights of its own it shows as a flicker, mostly at the foot
 * of towers, which is where a podium is.
 *
 * So each building is given a layer, 0 for nearly all of them, and the shader draws a building a
 * little nearer the eye for each layer it has (createBuildingMaterial). Of two that share a wall
 * the taller is the higher layer, so a tower's face runs to the ground through its podium's.
 */
import type { BuildingsData } from '../shared/mapFormat';

/**
 * Where the layer is kept: the second of a vertex's four numbers holds the building's height in
 * decimetres in its low thirteen bits (819 m is plenty) and the layer in the three above them.
 */
export const HEIGHT_BITS = 13;
export const HEIGHT_MASK = (1 << HEIGHT_BITS) - 1;
/** The highest layer there is room for. */
export const LAYER_MAX = 7;
/** How much nearer the eye each layer is drawn, in metres, before what the distance adds. More than SAME_WALL. */
export const LAYER_STEP = 0.4;
/** Walls no further than this off one line (metres) are the same wall, as far as the eye can tell. */
export const SAME_WALL = 0.3;
/** Shorter stretches than this (metres) are not worth settling. */
const MIN_SHARED = 1;
const CELL = 16;

export function wallLayers(b: BuildingsData, skip?: Uint8Array): Uint8Array {
  const layers = new Uint8Array(b.count);
  // Every wall, as where it starts, which way it runs and how far. Outlines are wound one way, so
  // two walls that run the same way face the same way.
  let total = 0;
  for (let i = 0; i < b.count; i++) if (!skip?.[i]) total += b.ringVertexStart[b.buildingRingStart[i + 1]] - b.ringVertexStart[b.buildingRingStart[i]];
  const owner = new Uint32Array(total);
  const seg = new Float32Array(total * 5);
  let n = 0;
  for (let i = 0; i < b.count; i++) {
    if (skip?.[i]) continue;
    for (let r = b.buildingRingStart[i]; r < b.buildingRingStart[i + 1]; r++) {
      const vs = b.ringVertexStart[r];
      const ve = b.ringVertexStart[r + 1];
      for (let v = vs; v < ve; v++) {
        const w = v + 1 < ve ? v + 1 : vs;
        const ax = b.xz[v * 2];
        const az = b.xz[v * 2 + 1];
        const dx = b.xz[w * 2] - ax;
        const dz = b.xz[w * 2 + 1] - az;
        const len = Math.hypot(dx, dz);
        if (len < MIN_SHARED) continue;
        owner[n] = i;
        seg.set([ax, az, dx / len, dz / len, len], n * 5);
        n++;
      }
    }
  }

  // Walls by the squares of ground they cross, so each is only compared with its neighbours.
  const cells = new Map<number, number[]>();
  for (let s = 0; s < n; s++) {
    const ax = seg[s * 5];
    const az = seg[s * 5 + 1];
    const bx = ax + seg[s * 5 + 2] * seg[s * 5 + 4];
    const bz = az + seg[s * 5 + 3] * seg[s * 5 + 4];
    const x1 = Math.floor(Math.max(ax, bx) / CELL);
    const z1 = Math.floor(Math.max(az, bz) / CELL);
    for (let x = Math.floor(Math.min(ax, bx) / CELL); x <= x1; x++) {
      for (let z = Math.floor(Math.min(az, bz) / CELL); z <= z1; z++) {
        const key = (x + 32768) * 65536 + (z + 32768);
        const list = cells.get(key);
        if (list) list.push(s);
        else cells.set(key, [s]);
      }
    }
  }

  const height = (i: number) => b.topY[i] - b.baseY[i];
  /** Whether building i goes behind building j where they meet: the lower one does, or of two as tall the earlier. */
  const under = (i: number, j: number) => height(i) < height(j) || (height(i) === height(j) && i < j);
  /** For each building that shares a wall, the buildings that go behind it. */
  const behind = new Map<number, Set<number>>();
  for (const list of cells.values()) {
    for (let p = 0; p < list.length; p++) {
      const s = list[p] * 5;
      for (let q = p + 1; q < list.length; q++) {
        const i = owner[list[p]];
        const j = owner[list[q]];
        if (i === j) continue;
        const t = list[q] * 5;
        // the same way round, to within a couple of degrees
        if (seg[s + 2] * seg[t + 2] + seg[s + 3] * seg[t + 3] < 0.9995) continue;
        // how far the second wall's ends are off the first one's line, and how much of it they run beside
        const ex = seg[t] - seg[s];
        const ez = seg[t + 1] - seg[s + 1];
        const off0 = ex * -seg[s + 3] + ez * seg[s + 2];
        const at0 = ex * seg[s + 2] + ez * seg[s + 3];
        const fx = ex + seg[t + 2] * seg[t + 4];
        const fz = ez + seg[t + 3] * seg[t + 4];
        const off1 = fx * -seg[s + 3] + fz * seg[s + 2];
        const at1 = fx * seg[s + 2] + fz * seg[s + 3];
        if (Math.abs(off0) > SAME_WALL || Math.abs(off1) > SAME_WALL) continue;
        if (Math.min(seg[s + 4], Math.max(at0, at1)) - Math.max(0, Math.min(at0, at1)) < MIN_SHARED) continue;
        const [lo, hi] = under(i, j) ? [i, j] : [j, i];
        const set = behind.get(hi);
        if (set) set.add(lo);
        else behind.set(hi, new Set([lo]));
      }
    }
  }

  // From the lowest up: one layer above the highest thing behind it.
  const order = [...behind.keys()].sort((i, j) => (under(i, j) ? -1 : 1));
  for (const hi of order) {
    let top = 0;
    for (const lo of behind.get(hi)!) top = Math.max(top, layers[lo]);
    layers[hi] = Math.min(LAYER_MAX, top + 1);
  }
  return layers;
}
