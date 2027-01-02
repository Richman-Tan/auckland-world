import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type BuildingRecord, decodeBuildings, encodeBuildings } from '../src/shared/mapFormat';
import { STYLE_SIZE, extrudeBuildings } from '../src/world/extrude';
import { HEIGHT_BITS, HEIGHT_MASK, LAYER_MAX, LAYER_STEP, SAME_WALL, wallLayers } from '../src/world/wallLayers';

const bounds = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
/** Counter-clockwise on a north-up map, from its south-west corner: w east, d north. */
const rect = (x0: number, z0: number, w: number, d: number) => [x0, z0, x0 + w, z0, x0 + w, z0 - d, x0, z0 - d];
const build = (list: BuildingRecord[]) => decodeBuildings(encodeBuildings(list));
const b = (ring: number[], topY: number): BuildingRecord => ({ rings: [ring], baseY: 0, topY, style: 0x21 });

describe('wallLayers', () => {
  it('leaves buildings that stand apart on layer 0', () => {
    const layers = wallLayers(build([b(rect(0, 0, 20, 20), 30), b(rect(40, 0, 20, 20), 12), b(rect(0, -40, 20, 20), 60)]));
    expect([...layers]).toEqual([0, 0, 0]);
  });

  it('puts a tower in front of the podium whose edge it shares', () => {
    // The podium fills the site; the tower stands in its south-west corner, two of its walls on the podium's.
    const layers = wallLayers(build([b(rect(0, 0, 40, 30), 15), b(rect(0, 0, 16, 16), 90)]));
    expect([...layers]).toEqual([0, 1]);
    // ... whichever of the two is listed first
    expect([...wallLayers(build([b(rect(0, 0, 16, 16), 90), b(rect(0, 0, 40, 30), 15)]))]).toEqual([1, 0]);
  });

  it('stacks three that share one wall, lowest at the back', () => {
    const layers = wallLayers(build([b(rect(0, 0, 40, 30), 15), b(rect(0, 0, 30, 20), 40), b(rect(0, 0, 12, 12), 120)]));
    expect([...layers]).toEqual([0, 1, 2]);
  });

  it('settles two of the same height as well, and always the same way', () => {
    const list = [b(rect(0, 0, 20, 20), 25), b(rect(0, 0, 30, 12), 25)];
    const layers = wallLayers(build(list));
    expect([...layers].sort()).toEqual([0, 1]);
    expect([...wallLayers(build(list))]).toEqual([...layers]);
  });

  it('counts walls a hand apart as one wall, and walls a metre apart as two', () => {
    const close = wallLayers(build([b(rect(0, 0, 40, 30), 15), b(rect(0, -(SAME_WALL - 0.1), 16, 16), 90)]));
    expect(Math.max(...close)).toBe(1);
    const apart = wallLayers(build([b(rect(0, 0, 40, 30), 15), b(rect(1, -1, 16, 16), 90)]));
    expect(Math.max(...apart)).toBe(0);
  });

  it('does not mind neighbours: walls back to back face opposite ways, and walls in a row do not overlap', () => {
    // side by side with a party wall between them, and a terrace in a line along the street
    const layers = wallLayers(build([b(rect(0, 0, 10, 10), 20), b(rect(10, 0, 10, 10), 9), b(rect(20, 0, 10, 10), 9), b(rect(30, 0, 10, 10), 30)]));
    expect([...layers]).toEqual([0, 0, 0, 0]);
  });

  it('ignores buildings that are not drawn', () => {
    const data = build([b(rect(0, 0, 40, 30), 15), b(rect(0, 0, 16, 16), 90)]);
    expect([...wallLayers(data, Uint8Array.from([1, 0]))]).toEqual([0, 0]);
  });

  it('rides beside the height on every vertex of the building, and only there', () => {
    const chunks = extrudeBuildings(build([b(rect(0, 0, 40, 30), 15), b(rect(0, 0, 16, 16), 90), b(rect(80, 0, 10, 10), 50)]), { bounds });
    const seen = new Map<number, Set<number>>();
    for (const c of chunks) {
      for (let v = 0; v < c.style.length / STYLE_SIZE; v++) {
        const word = c.style[v * STYLE_SIZE + 1];
        const height = word & HEIGHT_MASK;
        if (!seen.has(height)) seen.set(height, new Set());
        seen.get(height)!.add(word >> HEIGHT_BITS);
      }
    }
    // (a tower's plant room carries heights of its own, on the tower's layer)
    expect([...seen.get(150)!]).toEqual([0]);
    expect([...seen.get(900)!]).toEqual([1]);
    expect([...seen.get(500)!]).toEqual([0]);
    for (const layers of seen.values()) expect(layers.size).toBe(1);
  });

  it('a layer is a bigger step than the walls it settles can differ by', () => {
    expect(LAYER_STEP).toBeGreaterThan(SAME_WALL);
  });

  it('on the real map: a hundred or so buildings, a few layers, and no comparing every wall with every other', () => {
    const data = decodeBuildings(new Uint8Array(gunzipSync(readFileSync('public/map/buildings.bin.gz'))));
    const t0 = performance.now();
    const layers = wallLayers(data);
    const ms = performance.now() - t0;
    const raised = layers.reduce((n, l) => n + (l > 0 ? 1 : 0), 0);
    const top = Math.max(...layers);
    // Towers and their podiums in the city centre, and not the suburbs at large.
    expect(raised).toBeGreaterThan(40);
    expect(raised).toBeLessThan(data.count * 0.03);
    expect(top).toBeLessThan(LAYER_MAX);
    // About 60 ms alone. The bound is loose because the whole suite runs at once (it has taken 1.5 s
    // then); comparing every wall with every other, which is what it guards against, would take minutes.
    expect(ms).toBeLessThan(15_000);
    console.log(`wallLayers: ${raised} of ${data.count} buildings raised, highest layer ${top}, ${ms.toFixed(0)} ms`);
  });
});
