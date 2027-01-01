import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type BuildingRecord, type MapMeta, decodeBuildings, encodeBuildings, latLonToLocal } from '../src/shared/mapFormat';
import { TOWER, cityGlow } from '../src/world/cityGlow';

/** A square building with its south-west corner at (x, z), s metres a side and h metres high. */
const box = (x: number, z: number, s: number, h: number): BuildingRecord => ({ rings: [[x, z, x + s, z, x + s, z - s, x, z - s]], baseY: 0, topY: h, style: 0x21 });
const build = (list: BuildingRecord[]) => decodeBuildings(encodeBuildings(list));

describe('where the city glows', () => {
  it('nowhere, on a map with no towers', () => {
    expect(cityGlow(build([box(0, 0, 10, 8), box(50, 0, 20, TOWER - 1)]))).toBeNull();
    expect(cityGlow(build([]))).toBeNull();
  });

  it('over the middle of the towers, and the houses around them do not count', () => {
    // four towers at the corners of a square 200 m across, and a suburb off to the east
    const towers = [box(-110, -90, 20, 80), box(90, -90, 20, 80), box(-110, 110, 20, 80), box(90, 110, 20, 80)];
    const houses = Array.from({ length: 40 }, (_, k) => box(1000 + k * 15, 0, 10, 6));
    const g = cityGlow(build([...towers, ...houses]))!;
    expect(g.x).toBeCloseTo(0, 0);
    expect(g.z).toBeCloseTo(0, 0);
  });

  it('leans towards the bigger buildings', () => {
    const g = cityGlow(build([box(-10, 10, 20, 50), box(390, 10, 20, 150)]))!;
    // the tall one is at x = 400 and three times the volume: three quarters of the way there
    expect(g.x).toBeCloseTo(300, 0);
  });

  it('is not pulled off by a tower standing miles from the rest', () => {
    const city = [box(-110, -90, 20, 80), box(90, -90, 20, 80), box(-110, 110, 20, 80), box(90, 110, 20, 80)];
    const g = cityGlow(build([...city, box(4000, 4000, 20, 80)]))!;
    expect(Math.hypot(g.x, g.z)).toBeLessThan(5);
  });

  it('reaches as far as the towers spread, within limits', () => {
    const tight = cityGlow(build([box(0, 0, 20, 80), box(30, 0, 20, 80)]))!;
    expect(tight.radius).toBe(300);
    const wide = cityGlow(build([box(-600, 0, 20, 80), box(600, 0, 20, 80), box(0, 600, 20, 80), box(0, -600, 20, 80)]))!;
    expect(wide.radius).toBeGreaterThan(500);
    expect(wide.radius).toBeLessThanOrEqual(1200);
  });

  it('on the real map it is over the middle of town', () => {
    const meta = JSON.parse(readFileSync('public/map/meta.json', 'utf8')) as MapMeta;
    const data = decodeBuildings(new Uint8Array(gunzipSync(readFileSync('public/map/buildings.bin.gz'))));
    const g = cityGlow(data)!;
    // Queen Street at Victoria Street, near enough the middle of the central city
    const town = latLonToLocal(meta.geo, -36.8485, 174.7655);
    expect(Math.hypot(g.x - town.x, g.z - town.z)).toBeLessThan(450);
    expect(g.radius).toBeGreaterThan(300);
    expect(g.radius).toBeLessThan(900);
    console.log(`cityGlow: ${Math.hypot(g.x - town.x, g.z - town.z).toFixed(0)} m from Queen and Victoria, spread ${g.radius.toFixed(0)} m`);
  });
});
