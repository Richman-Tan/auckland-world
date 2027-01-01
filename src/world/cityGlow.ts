/**
 * Where the city's lights are thickest: the middle of its tall buildings and how far they spread.
 * At night the sky glows over that place (createSkyMaterial), as the haze over a city does, so
 * the centre can be seen from anywhere on the map and the dark is not the same all the way round.
 *
 * Found from the buildings, not put in by hand: each tall building counts for its volume. A few
 * towers stand far from the rest (a suburb's centre, a hospital), so the middle is taken twice,
 * the second time from only those near the first.
 */
import type { BuildingsData } from '../shared/mapFormat';
import { footprintArea } from './extrude';

export interface CityGlow {
  x: number;
  z: number;
  /** How far the tall buildings spread from the middle, metres. */
  radius: number;
}

/** A building this high or higher is one of the city's towers (metres). */
export const TOWER = 40;
/** The second pass only counts towers this near the first pass's middle (metres). */
const NEAR = 1500;

export function cityGlow(b: BuildingsData): CityGlow | null {
  const xs: number[] = [];
  const zs: number[] = [];
  const ws: number[] = [];
  for (let i = 0; i < b.count; i++) {
    const height = b.topY[i] - b.baseY[i];
    if (height < TOWER) continue;
    // where it stands: the middle of its outline's corners
    const v0 = b.ringVertexStart[b.buildingRingStart[i]];
    const v1 = b.ringVertexStart[b.buildingRingStart[i] + 1];
    let x = 0;
    let z = 0;
    for (let v = v0; v < v1; v++) {
      x += b.xz[v * 2];
      z += b.xz[v * 2 + 1];
    }
    xs.push(x / (v1 - v0));
    zs.push(z / (v1 - v0));
    ws.push(height * footprintArea(b, i));
  }
  if (xs.length === 0) return null;
  const middle = (keep: (k: number) => boolean) => {
    let x = 0;
    let z = 0;
    let w = 0;
    for (let k = 0; k < xs.length; k++) {
      if (!keep(k)) continue;
      x += xs[k] * ws[k];
      z += zs[k] * ws[k];
      w += ws[k];
    }
    return w > 0 ? { x: x / w, z: z / w, w } : null;
  };
  const first = middle(() => true);
  if (!first) return null;
  const near = (k: number) => Math.hypot(xs[k] - first.x, zs[k] - first.z) < NEAR;
  const c = middle(near) ?? first;
  let spread = 0;
  let w = 0;
  for (let k = 0; k < xs.length; k++) {
    if (!near(k)) continue;
    spread += ((xs[k] - c.x) ** 2 + (zs[k] - c.z) ** 2) * ws[k];
    w += ws[k];
  }
  const radius = Math.min(1200, Math.max(300, w > 0 ? Math.sqrt(spread / w) : 300));
  return { x: c.x, z: c.z, radius };
}
