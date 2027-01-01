/**
 * The two rings of a jump (portalJump.ts plans where they stand and when they open): the near one
 * ahead of the plane, with a surface the plane flies into, and the far one beside the stop, left
 * clear so the stop is seen through it on the way out. Each is one square and one draw call, and
 * neither is drawn at all outside a jump.
 */
import { Color, Group, Mesh, PlaneGeometry, type ShaderMaterial } from 'three';
import { createPortalMaterial } from '../render/materials';
import type { SharedUniforms } from '../render/uniforms';
import { ACCENTS, type PaletteKey, hexToRgb, ringAlt } from '../shared/palette';
import { JUMP, type JumpFrame, type JumpPlan, type RingPlace } from './portalJump';

/** The square reaches one and a half ring radii from its middle, to leave room for the sparks (the shader agrees). */
const REACH = 1.5;
/** Frames the rings stay in the picture at no size after loading, so their shader is compiled with the city's and not at the first jump. */
const PRIME_FRAMES = 3;

export interface Portals {
  readonly object: Group;
  /** Stand the rings where the plan has them, in the stop's colour. */
  begin(plan: JumpPlan, color: PaletteKey): void;
  /** Open and close them as the jump goes. */
  update(frame: JumpFrame): void;
  /** Take them out of the picture. */
  end(): void;
  /** Call every frame, jump or not. */
  tick(): void;
}

export function createPortals(shared: SharedUniforms): Portals {
  const geometry = new PlaneGeometry(2, 2);
  const ring = (disc: number) => {
    const material = createPortalMaterial(shared);
    material.uniforms.uDisc.value = disc;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    // After the beacons (render/beacons.ts draws theirs at 100 to 102).
    mesh.renderOrder = 110;
    mesh.scale.setScalar(1e-4);
    return { mesh, material };
  };
  const near = ring(1);
  const far = ring(0);
  const object = new Group();
  object.name = 'portals';
  object.add(near.mesh, far.mesh);
  let active = false;
  let primed = 0;
  let nearRadius: number = JUMP.ringRadius;

  const stand = (mesh: Mesh, at: RingPlace) => {
    mesh.position.set(at.x, at.y, at.z);
    // The square faces along the heading (the plane's nose is -z, and so is the ring's far side).
    mesh.rotation.set(0, -at.heading, 0);
  };
  const open = (r: { mesh: Mesh; material: ShaderMaterial }, k: number, radius: number) => {
    r.mesh.visible = k > 0.001;
    r.mesh.scale.setScalar(Math.max(1e-4, radius * REACH * k));
    r.material.uniforms.uOpen.value = Math.min(1, k);
  };

  return {
    object,
    begin(plan, color) {
      for (const r of [near, far]) {
        (r.material.uniforms.uColor.value as Color).setRGB(...hexToRgb(ACCENTS[color]));
        (r.material.uniforms.uAlt.value as Color).setRGB(...hexToRgb(ACCENTS[ringAlt(color)]));
      }
      nearRadius = plan.entryRadius;
      stand(near.mesh, plan.entry);
      stand(far.mesh, plan.exit);
      open(near, 0, nearRadius);
      open(far, 0, JUMP.ringRadius);
      active = true;
      object.visible = true;
    },
    update(frame) {
      if (!active) return;
      open(near, frame.entryOpen, nearRadius);
      open(far, frame.exitOpen, JUMP.ringRadius);
    },
    end() {
      active = false;
      object.visible = false;
    },
    tick() {
      if (!active && primed <= PRIME_FRAMES && ++primed > PRIME_FRAMES) object.visible = false;
    },
  };
}
