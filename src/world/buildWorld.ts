/**
 * The heavy, DOM-free part of loading: inflate, decode, extrude, collision grid, terrain mesh.
 * Called from geometry.worker.ts; also runs in Node (tests).
 */
import { type CollisionGrid, buildCollisionGrid } from '../shared/collision';
import { excludedBuildings } from '../shared/landmarkSites';
import { type Bounds, type MapMeta, type TerrainGrid, decodeBuildings, decodeTerrain, isGzip } from '../shared/mapFormat';
import { type CityGlow, cityGlow } from './cityGlow';
import { type ChunkGeometry, type QualityTier, extrudeBuildings } from './extrude';
import { type Skyline, buildSkyline } from './skyline';
import { type MeshArrays, buildOutskirtsMesh, buildTerrainMesh } from './terrainMesh';

export interface BuildInput {
  /** terrain.bin.gz as fetched (may or may not still be gzipped). */
  terrain: Uint8Array;
  buildings: Uint8Array;
  bounds: Bounds;
  collisionCell: number;
  waterLevel: number;
  quality: QualityTier;
  /** The map's landmarks: the plain buildings a modelled one replaces are left out, and the port's containers put in. */
  landmarks?: MapMeta['landmarks'];
}

export interface BuildOutput {
  terrain: TerrainGrid;
  terrainMesh: MeshArrays;
  outskirts: MeshArrays;
  chunks: ChunkGeometry[];
  grid: CollisionGrid;
  /** The tops of the city over the water, for what the harbour mirrors. None on the lowest tier, which does not mirror. */
  skyline: Skyline | null;
  /** Where the city's towers are, for the glow in the night sky over them. None on a map without towers. */
  city: CityGlow | null;
  buildingCount: number;
}

export async function inflateIfGzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isGzip(bytes)) return bytes;
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function buildWorld(input: BuildInput): Promise<BuildOutput> {
  const terrain = decodeTerrain(await inflateIfGzip(input.terrain));
  const buildings = decodeBuildings(await inflateIfGzip(input.buildings));
  const stride = input.quality === 'low' ? 2 : 1;
  const terrainMesh = buildTerrainMesh(terrain, input.bounds, stride, input.waterLevel);
  const outskirts = buildOutskirtsMesh(terrain, input.bounds, input.waterLevel);
  const chunks = extrudeBuildings(buildings, { bounds: input.bounds, quality: input.quality, exclude: excludedBuildings(buildings, input.landmarks) });
  const grid = buildCollisionGrid(terrain, buildings, input.bounds, input.collisionCell, input.waterLevel, input.landmarks);
  const skyline = input.quality === 'low' ? null : buildSkyline(grid, terrain, input.waterLevel);
  return { terrain, terrainMesh, outskirts, chunks, grid, skyline, city: cityGlow(buildings), buildingCount: buildings.count };
}

/** Everything that can be handed over to the main thread without a copy. */
export function transferables(out: BuildOutput): ArrayBuffer[] {
  const list: ArrayBuffer[] = [];
  const add = (a: { buffer: ArrayBufferLike }) => list.push(a.buffer as ArrayBuffer);
  add(out.terrain.heights);
  add(out.terrainMesh.positions);
  add(out.terrainMesh.uvs);
  add(out.terrainMesh.indices);
  add(out.outskirts.positions);
  add(out.outskirts.uvs);
  add(out.outskirts.indices);
  add(out.grid.data);
  if (out.skyline) add(out.skyline.data);
  if (out.grid.containers) add(out.grid.containers);
  for (const c of out.chunks) {
    add(c.positions);
    add(c.style);
    // (farIndices is another view of the same buffer.)
    add(c.indices);
  }
  return list;
}
