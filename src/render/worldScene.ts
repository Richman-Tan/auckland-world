/** The assembled 3D world: implements WorldScene on top of the low-res renderer. */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InstancedMesh,
  InterleavedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  RGFormat,
  Scene,
  type ShaderMaterial,
  Sphere,
  type Texture,
  UnsignedByteType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type { StopPlacement, WorldDetail, WorldScene, WorldStats } from '../app/contracts';
import type { StopId } from '../content/types';
import { GRID_STACK_SIZE, type WorldQuery } from '../shared/collision';
import { CONTAINER, CONTAINER_COLOURS, yardAxis } from '../shared/landmarkSites';
import { BOAT_CAP, CAR_CAP, FOG_FAR, NEAR_RADIUS, ROOF_LOD, TREE_CAP } from '../shared/detail';
import type { MapMeta } from '../shared/mapFormat';
import { GROUND } from '../shared/palette';
import { type Look, pohutukawaBloom } from '../shared/timeOfDay';
import { type Ambient, CAR_PAINT, HULL_PAINT, MOORED_LENGTH, carModel, createAmbient, mooredBoatModels } from '../world/ambient';
import type { DetailOutput, LandImage } from '../world/buildDetail';
import { STYLE_SIZE } from '../world/extrude';
import { BOAT_KINDS, type PierMesh, berthHash } from '../world/harbour';
import type { BuildOutput } from '../world/buildWorld';
import { buildHarbourBridge, buildHarbourBridgeDetail } from '../world/landmarks/harbourBridge';
import { buildRangitoto } from '../world/landmarks/rangitoto';
import { buildSkyDeck } from '../world/landmarks/skyDeck';
import { buildSites } from '../world/landmarks/sites';
import { buildSkyTower } from '../world/landmarks/skyTower';
import { type NearSet, createNearSet, gatherIndices } from '../world/nearSet';
import { CAR_SIZE, type TrafficField, placeTraffic } from '../world/traffic';
import type { RibbonMesh } from '../world/ribbons';
import { INSTANCE_SIZE, POHUTUKAWA, SPECIES, type TreeField, gatherTrees, treeShape } from '../world/trees';
import { Beacons } from './beacons';
import {
  createAmbientMaterial,
  type Mirror,
  createBuildingMaterial,
  createLandmarkMaterial,
  createOutskirtsMaterial,
  createRibbonMaterial,
  createSkyMaterial,
  createTerrainMaterial,
  createTreeMaterial,
  createWaterMaterial,
} from './materials';
import { PixelRenderer } from './pixelRenderer';
import { type SharedUniforms, applyLook, createSharedUniforms } from './uniforms';

export { FOG_FAR } from '../shared/detail';
/** Rangitoto is drawn at most this far from the camera (inside the 3500 m far plane), scaled to keep its angular size. */
const BACKDROP_DISTANCE = 3300;

export interface WorldParts {
  canvas: HTMLCanvasElement;
  meta: MapMeta;
  query: WorldQuery;
  quality: keyof typeof FOG_FAR;
  ground: Texture;
  built: BuildOutput;
  /** Fetches and builds the close-up detail; called once, after the city is on screen. */
  detail?: () => Promise<DetailOutput>;
}

function meshGeometry(m: { positions: Float32Array; uvs: Float32Array; indices: Uint32Array }): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.positions, 3));
  g.setAttribute('uv', new BufferAttribute(m.uvs, 2));
  g.setIndex(new BufferAttribute(m.indices, 1));
  g.computeBoundingSphere();
  return g;
}

export class WorldSceneImpl implements WorldScene {
  readonly meta: MapMeta;
  readonly query: WorldQuery;
  readonly renderer: PixelRenderer['renderer'];
  readonly scene = new Scene();
  readonly shared: SharedUniforms;
  get lighting(): SharedUniforms {
    return this.shared;
  }
  private px: PixelRenderer;
  private beacons: Beacons;
  private disposables: { dispose(): void }[] = [];
  private chunkMeshes: Mesh[] = [];
  private rangitoto: Mesh;
  private rangitotoBase = new Vector3();
  /** A picture of no size to speak of: drawing into it is how the shaders for renderView are asked for ahead of time. */
  private probe = new WebGLRenderTarget(1, 1);
  private prepCamera = new PerspectiveCamera(60, 16 / 9, 0.5, 3500);
  private sky: Mesh;
  private water: Mesh;
  private fogFar: number;
  private skyDeck: Mesh;
  private ambient: Ambient;
  /** Close-up detail: where it comes from, whether it has been asked for, and how far out it reaches. */
  private detailSource: (() => Promise<DetailOutput>) | null = null;
  private detailAsked = false;
  private near = 1;
  private disposed = false;
  private ribbons: { mesh: Mesh; material: ShaderMaterial; geometry: BufferGeometry; index: BufferAttribute; data: RibbonMesh; set: NearSet; fade: number } | null = null;
  /** The terrain and its ground image, kept so the close-up ground can take the terrain over once it has loaded. */
  private terrain: Mesh;
  private groundImage: Texture;
  private land: { material: ShaderMaterial; fade: number } | null = null;
  private buildingMaterial: ShaderMaterial;
  /** How many of the small things are drawn, as a share of the full count (the detail ladder's `props`). */
  private props = 1;
  private trees: {
    field: TreeField;
    set: NearSet;
    species: { mesh: Mesh; geometry: InstancedBufferGeometry; material: ShaderMaterial; buffer: InstancedInterleavedBuffer; array: Float32Array }[];
    fade: number;
    /** What the instance buffers were last filled for: where the camera was, and the cap. */
    at: { x: number; z: number; cap: number } | null;
  } | null = null;
  /** Moored boats: one instanced mesh a kind, refilled with the nearest as the plane moves, like the trees. */
  private boats: {
    field: TreeField;
    set: NearSet;
    kinds: { mesh: InstancedMesh; scratch: Float32Array }[];
    at: { x: number; z: number; cap: number } | null;
  } | null = null;
  /** Cars on the main roads: one instanced mesh, refilled every frame with the ones near the camera. */
  private traffic: { field: TrafficField; mesh: InstancedMesh; scratch: Float32Array; paints: Color[]; fade: number } | null = null;
  private landmarkMaterial: ShaderMaterial;
  private shoreLod = 1;
  private bridgeDetail: Mesh;
  private bridgeLine: { ax: number; az: number; bx: number; bz: number };
  private lastRender = 0;
  private fps = 60;
  private frameMs = 0;
  private tmp = new Vector3();
  private dummy = new Object3D();
  private paint = new Color();

  constructor(parts: WorldParts) {
    this.meta = parts.meta;
    this.query = parts.query;
    this.detailSource = parts.detail ?? null;
    this.px = new PixelRenderer(parts.canvas);
    this.renderer = this.px.renderer;
    this.fogFar = FOG_FAR[parts.quality];
    this.shared = createSharedUniforms(this.fogFar);
    const sh = this.shared;
    const meta = parts.meta;
    const track = <T extends { dispose(): void }>(o: T): T => {
      this.disposables.push(o);
      return o;
    };
    track(this.probe);
    const ground = track(parts.ground);
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    ground.anisotropy = maxAniso;

    // Sky: one full-screen triangle, drawn first, no depth.
    const skyGeo = track(new BufferGeometry());
    skyGeo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const skyMat = track(createSkyMaterial(sh, parts.built.city));
    this.sky = new Mesh(skyGeo, skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1000;
    this.sky.name = 'sky';
    this.scene.add(this.sky);

    // Terrain and outskirts.
    const terrainGeo = track(meshGeometry(parts.built.terrainMesh));
    // The level of the ground image whose pixels are about six metres (never the full-size one,
    // which is read unsmoothed): what the shoreline is read from.
    const groundWidth = (ground.image as { width?: number } | null)?.width ?? meta.ground.width;
    this.shoreLod = Math.max(0.6, Math.log2(6 / ((meta.bounds.maxX - meta.bounds.minX) / Math.max(1, groundWidth))));
    const terrain = new Mesh(terrainGeo, track(createTerrainMaterial(sh, ground, undefined, this.shoreLod)));
    terrain.name = 'terrain';
    this.scene.add(terrain);
    this.terrain = terrain;
    this.groundImage = ground;
    const outGeo = track(meshGeometry(parts.built.outskirts));
    const outskirts = new Mesh(outGeo, track(createOutskirtsMaterial(sh, ground)));
    outskirts.name = 'outskirts';
    this.scene.add(outskirts);

    // Water: a big plane at the water level, drawn after the opaque objects.
    const b = meta.bounds;
    const rect = new Vector4(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
    const waterGeo = track(new PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2));
    // What the water mirrors: the tops of the city, as a picture the shader can follow a ray through.
    // Left out on the lowest tier, where every pixel's work counts.
    const sky = parts.built.skyline;
    let mirror: Mirror | undefined;
    if (sky) {
      const picture = track(new DataTexture(sky.data, sky.width, sky.height, RGFormat, UnsignedByteType));
      picture.minFilter = NearestFilter;
      picture.magFilter = NearestFilter;
      picture.generateMipmaps = false;
      picture.unpackAlignment = 1;
      picture.needsUpdate = true;
      const levels: Vector4[] = [];
      for (let l = 0; l < sky.levels.length / 4; l++) levels.push(new Vector4(sky.levels[l * 4], sky.levels[l * 4 + 1], sky.levels[l * 4 + 2], sky.levels[l * 4 + 3]));
      mirror = { texture: picture, grid: new Vector4(sky.x0, sky.z0, sky.cell, Math.max(1, sky.tallest)), levels };
    }
    const water = new Mesh(waterGeo, track(createWaterMaterial(sh, ground, rect, this.shoreLod, mirror)));
    water.position.set(0, meta.water.level, 0);
    water.frustumCulled = false;
    water.renderOrder = 10;
    water.name = 'water';
    this.water = water;
    this.scene.add(water);

    // Buildings: one mesh per 1 km chunk.
    const buildingMat = track(createBuildingMaterial(sh));
    this.buildingMaterial = buildingMat;
    for (const c of parts.built.chunks) {
      const g = track(new BufferGeometry());
      g.setAttribute('position', new BufferAttribute(c.positions, 3));
      g.setAttribute('aStyle', new BufferAttribute(c.style, STYLE_SIZE, false));
      // The whole index buffer: the near and far versions of the chunk are two ranges of it (world/extrude.ts).
      const Index = c.indices instanceof Uint16Array ? Uint16Array : Uint32Array;
      g.setIndex(new BufferAttribute(new Index(c.indices.buffer as ArrayBuffer), 1));
      g.boundingSphere = new Sphere(new Vector3(c.sphere.x, c.sphere.y, c.sphere.z), c.sphere.r);
      const m = new Mesh(g, buildingMat);
      m.name = `buildings-${c.key}`;
      m.userData.roofs = { near: [0, c.indices.length], far: [c.farIndices.byteOffset / Index.BYTES_PER_ELEMENT, c.farIndices.length], isFar: false };
      g.setDrawRange(0, c.indices.length);
      this.chunkMeshes.push(m);
      this.scene.add(m);
    }

    // Landmarks.
    const lmMat = track(createLandmarkMaterial(sh, 1));
    this.landmarkMaterial = lmMat;
    const tower = new Mesh(track(buildSkyTower(meta)), lmMat);
    tower.name = 'sky-tower';
    this.scene.add(tower);
    // The Sky Deck interior, shown only while visiting. Its own material: a room is lit by its own
    // lamps at night, not by the moon.
    this.skyDeck = new Mesh(track(buildSkyDeck(meta)), track(createLandmarkMaterial(sh, 1, true)));
    this.skyDeck.name = 'sky-deck';
    this.skyDeck.visible = false;
    this.scene.add(this.skyDeck);
    const bridge = new Mesh(track(buildHarbourBridge(meta)), lmMat);
    bridge.name = 'harbour-bridge';
    this.scene.add(bridge);
    // The museum, Eden Park, the silos, the footbridge and the port's cranes: one mesh, where the map has them.
    const sites = buildSites(meta);
    if (sites) {
      const mesh = new Mesh(track(sites), lmMat);
      mesh.name = 'landmarks';
      this.scene.add(mesh);
    }
    // The port's container stacks: the same ones the collision grid was given, one box each.
    const stacks = parts.built.grid.containers;
    if (stacks && stacks.length && meta.landmarks.port) {
      const n = stacks.length / GRID_STACK_SIZE;
      const boxGeo = track(new BoxGeometry(1, 1, 1));
      // The ambient shader's own attributes: white paint, no lamp.
      boxGeo.setAttribute('aTint', new BufferAttribute(new Float32Array(boxGeo.getAttribute('position').count * 3).fill(1), 3));
      boxGeo.setAttribute('aGlow', new BufferAttribute(new Float32Array(boxGeo.getAttribute('position').count), 1));
      const yard = new InstancedMesh(boxGeo, track(createAmbientMaterial(sh)), n);
      yard.name = 'containers';
      const { ux, uz } = yardAxis(meta.landmarks.port.ring);
      const turn = -Math.atan2(ux, -uz);
      const o = new Object3D();
      const paint = new Color();
      for (let i = 0; i < n; i++) {
        const levels = stacks[i * GRID_STACK_SIZE + 2];
        const high = levels * CONTAINER.height;
        o.position.set(stacks[i * GRID_STACK_SIZE], stacks[i * GRID_STACK_SIZE + 4] + high / 2, stacks[i * GRID_STACK_SIZE + 1]);
        o.rotation.set(0, turn, 0);
        o.scale.set(CONTAINER.width, high, CONTAINER.length);
        o.updateMatrix();
        yard.setMatrixAt(i, o.matrix);
        const v = parseInt(CONTAINER_COLOURS[stacks[i * GRID_STACK_SIZE + 3] % CONTAINER_COLOURS.length].slice(1), 16);
        yard.setColorAt(i, paint.setRGB(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255));
      }
      yard.computeBoundingSphere();
      this.disposables.push(yard);
      this.scene.add(yard);
    }
    // Its lamp posts and flags, which are only drawn from close by (see update).
    const hb = meta.landmarks.harbourBridge;
    this.bridgeLine = { ax: hb.a.x, az: hb.a.z, bx: hb.b.x, bz: hb.b.z };
    this.bridgeDetail = new Mesh(track(buildHarbourBridgeDetail(meta)), lmMat);
    this.bridgeDetail.name = 'harbour-bridge-detail';
    this.bridgeDetail.visible = false;
    this.scene.add(this.bridgeDetail);

    const rMat = track(createLandmarkMaterial(sh, 0.72));
    this.rangitoto = new Mesh(track(buildRangitoto(meta)), rMat);
    this.rangitoto.name = 'rangitoto';
    this.rangitoto.frustumCulled = false;
    this.rangitotoBase.set(meta.landmarks.rangitoto.x, 0, meta.landmarks.rangitoto.z);
    this.rangitoto.position.copy(this.rangitotoBase);
    this.scene.add(this.rangitoto);

    this.beacons = new Beacons(sh);
    this.disposables.push(this.beacons);
    this.scene.add(this.beacons.group);

    // Ferries and bridge traffic.
    this.ambient = track(createAmbient(meta, parts.query, sh, parts.quality));
    this.scene.add(this.ambient.group);
  }

  /** Compile all shaders once, off the critical path. */
  async warmUp(): Promise<void> {
    const cam = new PerspectiveCamera(60, 16 / 9, 0.5, 3500);
    cam.position.set(0, 300, 0);
    cam.updateMatrixWorld();
    await this.ready(this.scene, cam);
    this.touch();
  }

  /**
   * Draw the scene once into the probe. A program is only finished by the browser the first time
   * it is used, so this is what moves that moment from the first jump to the loading.
   */
  private touch(): void {
    if (this.disposed || this.px.contextLost) return;
    this.prepCamera.position.set(0, 1200, 0);
    this.prepCamera.lookAt(0, 0, -1);
    this.renderer.setRenderTarget(this.probe);
    this.renderer.render(this.scene, this.prepCamera);
    this.renderer.setRenderTarget(null);
  }

  /**
   * Compile what it takes to draw `object`, without holding up a frame: for the screen, and for a
   * picture drawn off it (renderView), which three.js counts as a different program of the same
   * shader. Without the second, the first jump would stop for a tenth of a second to make them.
   */
  private async ready(object: Object3D, cam: Camera, within: Scene | null = null): Promise<void> {
    const onScreen = this.renderer.compileAsync(object, cam, within);
    this.renderer.setRenderTarget(this.probe);
    const offScreen = this.renderer.compileAsync(object, cam, within);
    this.renderer.setRenderTarget(null);
    await Promise.all([onScreen, offScreen]);
  }

  /**
   * Fetch and add the close-up detail (roads, so far). Safe to call more than once; does nothing
   * for a visitor who has asked their browser to save data. Failure is only a warning: the city is
   * complete without it.
   */
  startDetail(): void {
    if (this.detailAsked || !this.detailSource) return;
    this.detailAsked = true;
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    this.detailSource()
      .then((d) => this.installDetail(d))
      .catch((e: unknown) => console.warn('Close-up detail did not load:', e));
  }

  private async installDetail(d: DetailOutput): Promise<void> {
    await Promise.all([
      d.land ? this.installLand(d.land) : undefined,
      d.ribbons ? this.installRibbons(d.ribbons) : undefined,
      d.trees ? this.installTrees(d.trees) : undefined,
      d.piers ? this.installPiers(d.piers) : undefined,
      d.boats ? this.installBoats(d.boats) : undefined,
      d.traffic ? this.installTraffic(d.traffic) : undefined,
    ]);
    this.touch();
  }

  /** The piers: one mesh, lit like the landmarks. */
  private async installPiers(piers: PierMesh): Promise<void> {
    if (this.disposed || piers.triangles === 0) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(piers.positions, 3));
    geometry.setAttribute('aColor', new BufferAttribute(piers.colors, 4, true));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, this.landmarkMaterial);
    mesh.name = 'piers';
    this.disposables.push(geometry);
    this.scene.add(mesh);
  }

  /** Traffic: room for every car that may be drawn at once. */
  private async installTraffic(field: TrafficField): Promise<void> {
    if (this.disposed || field.carCount === 0) return;
    const material = createAmbientMaterial(this.shared);
    const geometry = carModel();
    const mesh = new InstancedMesh(geometry, material, CAR_CAP);
    mesh.name = 'traffic';
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // The cars move every frame; culling by a stale bounding sphere would make them blink out.
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    // Display colours, as written: the ambient shader does no colour conversion.
    const paints = CAR_PAINT.map((hex) => {
      const v = parseInt(hex.slice(1), 16);
      return new Color().setRGB(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
    });
    // Every instance needs a colour before the first draw, so the attribute exists when the shader is compiled.
    mesh.setColorAt(0, paints[0]);
    mesh.instanceColor?.setUsage(DynamicDrawUsage);
    this.disposables.push(geometry, material, mesh);
    await this.ready(mesh, new PerspectiveCamera(60, 16 / 9, 0.5, 3500), this.scene);
    if (this.disposed) return;
    this.scene.add(mesh);
    // A car turns to its heading and then tips to the slope of its road.
    this.dummy.rotation.order = 'YXZ';
    this.traffic = { field, mesh, scratch: new Float32Array(CAR_CAP * CAR_SIZE), paints, fade: 0 };
  }

  /** Moored boats: room for every boat that may be drawn at once, of either kind. */
  private async installBoats(field: TreeField): Promise<void> {
    if (this.disposed || field.count === 0) return;
    const material = createAmbientMaterial(this.shared);
    const paint = new Color();
    const kinds = mooredBoatModels().map((geometry, k) => {
      const mesh = new InstancedMesh(geometry, material, BOAT_CAP);
      mesh.name = `boats-${BOAT_KINDS[k]}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      // Every instance needs a colour before the first draw, so the attribute exists when the shader is compiled.
      mesh.setColorAt(0, paint.setRGB(1, 1, 1));
      this.disposables.push(geometry, mesh);
      return { mesh, scratch: new Float32Array(BOAT_CAP * INSTANCE_SIZE) };
    });
    this.disposables.push(material);
    const cam = new PerspectiveCamera(60, 16 / 9, 0.5, 3500);
    await Promise.all(kinds.map((k) => this.ready(k.mesh, cam, this.scene)));
    if (this.disposed) return;
    for (const k of kinds) this.scene.add(k.mesh);
    this.boats = { field, set: createNearSet(field.tiles), kinds, at: null };
  }

  /** Trees: one instanced mesh a species, each with room for every tree that may be drawn at once. */
  private async installTrees(field: TreeField): Promise<void> {
    if (this.disposed || field.count === 0) return;
    const crowns = [GROUND.treeBroadleaf, GROUND.treePine, GROUND.treePohutukawa];
    const bloom = pohutukawaBloom(new Date());
    const species = SPECIES.map((name, s) => {
      const shape = treeShape(s);
      const geometry = new InstancedBufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(shape.positions, 3));
      geometry.setAttribute('aTone', new BufferAttribute(shape.tone, 1));
      const array = new Float32Array(TREE_CAP * INSTANCE_SIZE);
      const buffer = new InstancedInterleavedBuffer(array, INSTANCE_SIZE, 1);
      buffer.setUsage(DynamicDrawUsage);
      geometry.setAttribute('aTree', new InterleavedBufferAttribute(buffer, 4, 0));
      geometry.setAttribute('aSeed', new InterleavedBufferAttribute(buffer, 1, 4));
      geometry.instanceCount = 0;
      const material = createTreeMaterial(this.shared, crowns[s], s === POHUTUKAWA ? bloom : 0);
      const mesh = new Mesh(geometry, material);
      mesh.name = `trees-${name}`;
      // Where the instances are is known only to the shader.
      mesh.frustumCulled = false;
      return { mesh, geometry, material, buffer, array };
    });
    const cam = new PerspectiveCamera(60, 16 / 9, 0.5, 3500);
    await Promise.all(species.map((s) => this.ready(s.mesh, cam, this.scene)));
    if (this.disposed) {
      for (const s of species) {
        s.geometry.dispose();
        s.material.dispose();
      }
      return;
    }
    for (const s of species) {
      this.disposables.push(s.geometry, s.material);
      this.scene.add(s.mesh);
    }
    this.trees = { field, set: createNearSet(field.tiles), species, fade: 0, at: null };
  }

  /** The close-up ground: the terrain's material is replaced by the one that reads the land grid. */
  private async installLand(land: LandImage): Promise<void> {
    if (this.disposed) return;
    const texture = new DataTexture(land.pixels, land.width, land.height, RGFormat, UnsignedByteType);
    texture.unpackAlignment = 1;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    // Smoothed for the canopy channel; the class channel is read cell by cell in the shader.
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    const b = this.meta.bounds;
    const material = createTerrainMaterial(this.shared, this.groundImage, { texture, minX: b.minX, minZ: b.minZ, cell: land.cell }, this.shoreLod);
    // Compiled on a stand-in first, so the swap costs the frame it happens on nothing.
    const cam = new PerspectiveCamera(60, 16 / 9, 0.5, 3500);
    await this.ready(new Mesh(this.terrain.geometry, material), cam, this.scene);
    if (this.disposed) {
      texture.dispose();
      material.dispose();
      return;
    }
    this.disposables.push(texture, material);
    this.terrain.material = material;
    this.land = { material, fade: 0 };
  }

  private async installRibbons(data: RibbonMesh): Promise<void> {
    if (this.disposed || data.indices.length === 0) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
    geometry.setAttribute('aAcross', new BufferAttribute(data.across, 1));
    geometry.setAttribute('aAlong', new BufferAttribute(data.along, 1));
    geometry.setAttribute('aHalf', new BufferAttribute(data.half, 1));
    geometry.setAttribute('aInfo', new BufferAttribute(data.info, 4));
    // Only the tiles near the camera are drawn: their triangles are copied to the front of this.
    const index = new BufferAttribute(new Uint32Array(data.indices.length), 1);
    index.setUsage(DynamicDrawUsage);
    geometry.setIndex(index);
    geometry.setDrawRange(0, 0);
    const material = createRibbonMaterial(this.shared);
    const mesh = new Mesh(geometry, material);
    mesh.name = 'roads';
    mesh.frustumCulled = false;
    // Compile before it is shown, so its first frame costs nothing extra.
    const cam = new PerspectiveCamera(60, 16 / 9, 0.5, 3500);
    await this.ready(mesh, cam, this.scene);
    if (this.disposed) {
      geometry.dispose();
      material.dispose();
      return;
    }
    this.disposables.push(geometry, material);
    this.scene.add(mesh);
    this.ribbons = { mesh, material, geometry, index, data, set: createNearSet(data.tiles), fade: 0 };
  }

  add(object: Object3D): void {
    this.scene.add(object);
    // What is added may turn up in the view through a jump's ring too (the plane does).
    if (!this.px.contextLost) {
      this.ready(object, this.prepCamera, this.scene)
        .then(() => this.touch())
        .catch(() => undefined);
    }
  }

  setStops(stops: StopPlacement[]): void {
    this.beacons.setStops(stops);
  }

  setActiveStop(id: StopId | null): void {
    this.beacons.setActive(id);
  }

  flareStop(id: StopId): void {
    this.beacons.flare(id);
  }

  /** Inside the Sky Deck: show the room, hide the beacons (their columns run through the tower). */
  setInterior(on: boolean): void {
    this.skyDeck.visible = on;
    this.beacons.group.visible = !on;
  }

  update(dt: number, time: number, camera: Camera, detail: Camera = camera): void {
    this.shared.uTime.value = time;
    this.beacons.update(dt);
    this.ambient.update(time);
    camera.getWorldPosition(this.tmp);
    this.placeFor(this.tmp);
    detail.getWorldPosition(this.tmp);
    const cp = this.tmp;
    // Roads: fade in once loaded, and keep only the tiles around the camera in the index buffer.
    if (this.ribbons) {
      const r = this.ribbons;
      const radius = NEAR_RADIUS.roads * this.near;
      r.fade = Math.min(1, r.fade + dt / 0.9);
      r.material.uniforms.uDetail.value = r.fade;
      r.material.uniforms.uRibbonR.value = radius;
      r.mesh.visible = radius > 0;
      if (r.set.update(cp.x, cp.z, radius)) {
        const n = gatherIndices(r.data.indices, r.data.tileStart, r.set.tiles, r.index.array as Uint32Array);
        r.geometry.setDrawRange(0, n);
        r.index.clearUpdateRanges();
        r.index.addUpdateRange(0, n);
        r.index.needsUpdate = true;
      }
    }
    // The close-up ground fades in the same way, and reaches as far as the detail level allows.
    if (this.land) {
      const l = this.land;
      l.fade = Math.min(1, l.fade + dt / 0.9);
      l.material.uniforms.uDetail.value = l.fade;
      l.material.uniforms.uGroundR.value = NEAR_RADIUS.ground * this.near;
    }
    // Trees: the nearest ones, regathered when the near tiles change or the plane has moved on.
    if (this.trees) {
      const t = this.trees;
      const radius = NEAR_RADIUS.trees * this.near;
      const cap = Math.round(TREE_CAP * this.props);
      t.fade = Math.min(1, t.fade + dt / 0.9);
      const changed = t.set.update(cp.x, cp.z, cap > 0 ? radius : 0);
      const moved = !t.at || t.at.cap !== cap || Math.hypot(cp.x - t.at.x, cp.z - t.at.z) > 45;
      if (changed || moved) {
        const counts = gatherTrees(t.field, t.set.tiles, cp.x, cp.z, cap, t.species.map((s) => s.array));
        t.species.forEach((s, i) => {
          s.geometry.instanceCount = counts[i];
          s.mesh.visible = counts[i] > 0;
          s.buffer.clearUpdateRanges();
          s.buffer.addUpdateRange(0, counts[i] * INSTANCE_SIZE);
          s.buffer.needsUpdate = true;
        });
        t.at = { x: cp.x, z: cp.z, cap };
      }
      for (const s of t.species) {
        s.material.uniforms.uDetail.value = t.fade;
        s.material.uniforms.uTreeR.value = radius;
      }
    }
    // Moored boats: the nearest, placed afresh when the near tiles change or the plane has moved on.
    if (this.boats) {
      const b = this.boats;
      const cap = Math.round(BOAT_CAP * this.props);
      const changed = b.set.update(cp.x, cp.z, cap > 0 ? NEAR_RADIUS.boats * this.near : 0);
      const moved = !b.at || b.at.cap !== cap || Math.hypot(cp.x - b.at.x, cp.z - b.at.z) > 60;
      if (changed || moved) {
        const counts = gatherTrees(b.field, b.set.tiles, cp.x, cp.z, cap, b.kinds.map((k) => k.scratch));
        b.kinds.forEach((k, i) => {
          const a = k.scratch;
          for (let n = 0; n < counts[i]; n++) {
            const x = a[n * INSTANCE_SIZE];
            const z = a[n * INSTANCE_SIZE + 2];
            this.dummy.position.set(x, a[n * INSTANCE_SIZE + 1], z);
            this.dummy.rotation.set(0, -(a[n * INSTANCE_SIZE + 4] / 256) * Math.PI * 2, 0);
            this.dummy.scale.setScalar(a[n * INSTANCE_SIZE + 3] / MOORED_LENGTH);
            this.dummy.updateMatrix();
            k.mesh.setMatrixAt(n, this.dummy.matrix);
            const hex = HULL_PAINT[Math.floor(berthHash(x, z, 2) * HULL_PAINT.length) % HULL_PAINT.length];
            const v = parseInt(hex.slice(1), 16);
            k.mesh.setColorAt(n, this.paint.setRGB(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255));
          }
          k.mesh.count = counts[i];
          k.mesh.visible = counts[i] > 0;
          k.mesh.instanceMatrix.needsUpdate = true;
          if (k.mesh.instanceColor) k.mesh.instanceColor.needsUpdate = true;
        });
        b.at = { x: cp.x, z: cp.z, cap };
      }
    }
    // Traffic: wherever each car near the camera has got to by now.
    if (this.traffic) {
      const t = this.traffic;
      t.fade = Math.min(1, t.fade + dt / 0.9);
      const a = t.scratch;
      const n = placeTraffic(t.field, time, cp.x, cp.z, NEAR_RADIUS.traffic * this.near, this.props, CAR_CAP, a);
      for (let i = 0; i < n; i++) {
        const o = i * CAR_SIZE;
        const look = a[o + 6];
        const size = a[o + 5] * t.fade;
        this.dummy.position.set(a[o], a[o + 1], a[o + 2]);
        this.dummy.rotation.set(a[o + 4], -a[o + 3], 0);
        // One in six is a van: taller and a little longer. The rest differ a little in length.
        const van = (look >> 3) % 6 === 0;
        this.dummy.scale.set(size, size * (van ? 1.4 : 1), size * (van ? 1.12 : 0.9 + ((look >> 6) & 3) * 0.05));
        this.dummy.updateMatrix();
        t.mesh.setMatrixAt(i, this.dummy.matrix);
        t.mesh.setColorAt(i, t.paints[look % t.paints.length]);
      }
      t.mesh.count = n;
      t.mesh.visible = n > 0;
      if (n > 0) {
        t.mesh.instanceMatrix.clearUpdateRanges();
        t.mesh.instanceMatrix.addUpdateRange(0, n * 16);
        t.mesh.instanceMatrix.needsUpdate = true;
        if (t.mesh.instanceColor) {
          t.mesh.instanceColor.clearUpdateRanges();
          t.mesh.instanceColor.addUpdateRange(0, n * 3);
          t.mesh.instanceColor.needsUpdate = true;
        }
      }
      this.dummy.rotation.set(0, 0, 0);
    }
    // Wall and roof detail reaches as far as the detail level allows.
    this.buildingMaterial.uniforms.uNearB.value = NEAR_RADIUS.buildings * this.near;
  }

  /**
   * What depends on where the viewer is and costs next to nothing to change: which chunks are
   * drawn and how, the bridge's fine detail, and the island on the horizon. Done for every view
   * drawn, unlike what update gathers.
   */
  private placeFor(cp: Vector3): void {
    // Skip chunks entirely inside fully-fogged distance.
    for (const m of this.chunkMeshes) {
      const s = m.geometry.boundingSphere;
      if (!s) continue;
      const d = Math.hypot(s.center.x - cp.x, s.center.y - cp.y, s.center.z - cp.z);
      m.visible = d - s.radius < this.fogFar;
      // Far chunks draw their pitched roofs flat (two ranges of one index buffer), with some slack so a chunk does not flick between the two.
      const roofs = m.userData.roofs as { near: [number, number]; far: [number, number]; isFar: boolean };
      const far = roofs.isFar ? d - s.radius > ROOF_LOD.near : d - s.radius > ROOF_LOD.far;
      if (far !== roofs.isFar) {
        roofs.isFar = far;
        const [start, count] = far ? roofs.far : roofs.near;
        m.geometry.setDrawRange(start, count);
      }
    }
    // The bridge's lamp posts and flags: only from near the bridge.
    {
      const l = this.bridgeLine;
      const dx = l.bx - l.ax;
      const dz = l.bz - l.az;
      const t = Math.min(1, Math.max(0, ((cp.x - l.ax) * dx + (cp.z - l.az) * dz) / (dx * dx + dz * dz || 1)));
      this.bridgeDetail.visible = Math.hypot(cp.x - (l.ax + dx * t), cp.z - (l.az + dz * t)) < NEAR_RADIUS.bridge * this.near;
    }
    // Rangitoto: scaled towards the camera so it sits inside the far plane at the same angular size.
    const base = this.rangitotoBase;
    const dist = Math.hypot(base.x - cp.x, base.y - cp.y, base.z - cp.z);
    const k = Math.min(1, BACKDROP_DISTANCE / Math.max(dist, 1));
    this.rangitoto.scale.setScalar(k);
    this.rangitoto.position.set(cp.x + (base.x - cp.x) * k, cp.y + (base.y - cp.y) * k, cp.z + (base.z - cp.z) * k);
  }

  renderView(target: WebGLRenderTarget, camera: PerspectiveCamera, without: Object3D): void {
    if (this.px.contextLost) return;
    if (target.width !== this.px.width || target.height !== this.px.height) target.setSize(this.px.width, this.px.height);
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.tmp);
    this.placeFor(this.tmp);
    const sky = (this.sky.material as ShaderMaterial).uniforms;
    sky.uInvProj.value.copy(camera.projectionMatrixInverse);
    sky.uCamWorld.value.copy(camera.matrixWorld);
    const shown = without.visible;
    without.visible = false;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, camera);
    this.renderer.setRenderTarget(null);
    without.visible = shown;
  }

  /**
   * Draw the view n times without waiting for the screen, and say how many milliseconds each took:
   * what the picture costs the graphics card. For `window.__aw.bench()` only.
   */
  timeDraws(camera: Camera, n: number): number {
    const gl = this.renderer.getContext();
    const px = new Uint8Array(4);
    const run = (count: number) => {
      const t0 = performance.now();
      for (let i = 0; i < count; i++) this.render(camera);
      // Reading a pixel back waits for everything drawn so far.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return (performance.now() - t0) / count;
    };
    run(20);
    return run(n);
  }

  render(camera: Camera): void {
    if (this.px.contextLost) return;
    const t0 = performance.now();
    camera.updateMatrixWorld();
    const mat = this.sky.material as ShaderMaterial;
    const proj = camera as PerspectiveCamera;
    mat.uniforms.uInvProj.value.copy(proj.projectionMatrixInverse);
    mat.uniforms.uCamWorld.value.copy(camera.matrixWorld);
    this.renderer.render(this.scene, camera);
    const t1 = performance.now();
    this.frameMs += (t1 - t0 - this.frameMs) * 0.1;
    if (this.lastRender > 0) {
      const dt = t1 - this.lastRender;
      if (dt > 0) this.fps += (1000 / dt - this.fps) * 0.1;
    }
    this.lastRender = t1;
  }

  setIconClip(left: number | null): void {
    this.shared.uIconClipLeft.value = left ?? -2;
  }

  setLook(look: Look): void {
    applyLook(this.shared, look);
    const sky = (this.sky.material as ShaderMaterial).uniforms;
    sky.uZenith.value.setRGB(...look.zenith);
    sky.uSunColor.value.setRGB(...look.sun);
    sky.uDiscColor.value.setRGB(...look.disc);
    sky.uCloud.value = look.cloud;
    const water = (this.water.material as ShaderMaterial).uniforms;
    water.uDeep.value.setRGB(...look.waterDeep);
    water.uShallow.value.setRGB(...look.waterShallow);
  }

  setDetail(d: WorldDetail): void {
    if (d.fogFar !== this.fogFar) {
      // Fog distance is also the cull distance (see update), so less is drawn as well as less shown.
      this.fogFar = d.fogFar;
      this.shared.uFogFar.value = d.fogFar;
      this.shared.uFogNear.value = Math.round(d.fogFar * 0.1);
    }
    if (d.extraScale !== this.px.extraScale) this.shared.uResY.value = this.px.setExtraScale(d.extraScale).height;
    this.near = d.near;
    this.props = d.props;
  }

  onContextChange(cb: (lost: boolean) => void): void {
    this.px.onContextChange = cb;
  }

  resize(cssWidth: number, cssHeight: number): { width: number; height: number } {
    const r = this.px.resize(cssWidth, cssHeight);
    this.shared.uResY.value = r.height;
    return r;
  }

  stats(): WorldStats {
    const info = this.renderer.info.render;
    return {
      fps: Math.round(this.fps * 10) / 10,
      frameMs: Math.round(this.frameMs * 100) / 100,
      drawCalls: info.calls,
      triangles: info.triangles,
      internalWidth: this.px.width,
      internalHeight: this.px.height,
      pixelScale: this.px.scale,
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.scene.clear();
    this.px.dispose();
  }
}
