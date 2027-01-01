/**
 * Beacons: an additive light column, a pulsing ground ring and a 16x16 pixel icon billboard per stop.
 * When the plane reaches a stop its beacon flares: the column burns brighter, the ring throws two
 * waves out across the ground and the icon doubles in size for a beat.
 */
import {
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  PlaneGeometry,
  RingGeometry,
  type ShaderMaterial,
  type Texture,
} from 'three';
import type { StopPlacement } from '../app/contracts';
import type { StopId } from '../content/types';
import { createIconTexture } from './icons';
import { createColumnMaterial, createIconMaterial, createRingMaterial } from './materials';
import type { SharedUniforms } from './uniforms';

export const BEACON_HEIGHT = 700;
export const BEACON_RADIUS = 6;
const RING_RADIUS = 50;
/** Icon size on screen, in internal pixels: the 16 x 16 icon at 1:1, so every texel stays one crisp pixel. */
const ICON_PX = 16;
const ICON_LIFT = 45;
/** Seconds a flare lasts, how far the ground ring spreads at its widest, and the first part of it the icon is doubled for. */
const FLARE_S = 1.7;
const FLARE_SPREAD = 2.6;
const FLARE_ICON = 0.28;

interface Entry {
  id: StopId;
  column: ShaderMaterial;
  ring: ShaderMaterial;
  icon: ShaderMaterial;
  tex: Texture;
  ringMesh: Mesh;
  active: number;
  /** 1 when the plane arrives, falling to 0 over FLARE_S. */
  flare: number;
}

export class Beacons {
  readonly group = new Group();
  private entries: Entry[] = [];
  private activeId: StopId | null = null;
  private columnGeo = new CylinderGeometry(BEACON_RADIUS, BEACON_RADIUS, BEACON_HEIGHT, 16, 1, true).translate(0, BEACON_HEIGHT / 2, 0);
  private ringGeo = new RingGeometry(0, RING_RADIUS, 48).rotateX(-Math.PI / 2);
  private iconGeo = new PlaneGeometry(1, 1);

  constructor(private shared: SharedUniforms) {
    this.group.name = 'beacons';
  }

  setStops(stops: StopPlacement[]) {
    this.clear();
    for (const s of stops) {
      const column = createColumnMaterial(this.shared, s.color);
      const ring = createRingMaterial(this.shared, s.color, RING_RADIUS);
      const tex = createIconTexture(s.icon, s.color);
      const icon = createIconMaterial(this.shared, tex, ICON_PX);

      const cm = new Mesh(this.columnGeo, column);
      cm.position.set(s.x, s.baseY, s.z);
      cm.frustumCulled = false;
      cm.renderOrder = 100;
      cm.name = `beacon-column-${s.id}`;

      const rm = new Mesh(this.ringGeo, ring);
      rm.position.set(s.x, s.groundY + 1.2, s.z);
      rm.frustumCulled = false;
      rm.renderOrder = 101;
      rm.name = `beacon-ring-${s.id}`;

      icon.uniforms.uCenter.value.set(s.x, s.baseY + ICON_LIFT, s.z);
      const im = new Mesh(this.iconGeo, icon);
      im.frustumCulled = false;
      im.renderOrder = 102;
      im.name = `beacon-icon-${s.id}`;

      this.group.add(cm, rm, im);
      this.entries.push({ id: s.id, column, ring, icon, tex, ringMesh: rm, active: s.id === this.activeId ? 1 : 0, flare: 0 });
    }
  }

  setActive(id: StopId | null) {
    this.activeId = id;
  }

  /** The plane has just reached this stop. */
  flare(id: StopId) {
    const e = this.entries.find((x) => x.id === id);
    if (e) e.flare = 1;
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 6);
    for (const e of this.entries) {
      const target = e.id === this.activeId ? 1 : 0;
      e.active += (target - e.active) * k;
      e.column.uniforms.uActive.value = e.active;
      e.ring.uniforms.uActive.value = e.active;
      e.icon.uniforms.uActive.value = e.active;
      if (e.flare <= 0 && e.column.uniforms.uFlare.value === 0) continue;
      e.flare = Math.max(0, e.flare - dt / FLARE_S);
      e.column.uniforms.uFlare.value = e.flare;
      e.ring.uniforms.uFlare.value = e.flare;
      // The ring is spread wide while its waves run out, and back to its own size as they fade.
      e.ringMesh.scale.setScalar(1 + (FLARE_SPREAD - 1) * Math.sin(Math.PI * Math.min(1, e.flare * 1.15)) ** 0.6);
      // Twice the size is still one texel to a whole number of pixels, so the icon stays crisp.
      e.icon.uniforms.uPxSize.value = e.flare > 1 - FLARE_ICON ? ICON_PX * 2 : ICON_PX;
    }
  }

  private clear() {
    this.group.clear();
    for (const e of this.entries) {
      (e.column as Material).dispose();
      (e.ring as Material).dispose();
      (e.icon as Material).dispose();
      e.tex.dispose();
    }
    this.entries = [];
  }

  dispose() {
    this.clear();
    this.columnGeo.dispose();
    this.ringGeo.dispose();
    this.iconGeo.dispose();
  }
}
