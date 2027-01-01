/**
 * The two rings of a jump (portalJump.ts plans where they stand and when they open): the near one
 * ahead of the plane, and the far one beside the stop. Through the near one is the stop: the scene
 * drawn a second time, from where the camera would be if it had already gone through, into a
 * picture the near ring shows. While the ring is small that picture is taken looking at the stop;
 * as the ring fills the screen it turns to what the camera will see, so that going through changes
 * nothing on the screen. Two squares and two draw calls, a second drawing of the scene while the
 * near ring is open, and none of it outside a jump.
 */
import {
  type Color,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  type ShaderMaterial,
  type Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import type { StopPlacement, WorldScene } from '../app/contracts';
import { createPortalMaterial } from '../render/materials';
import { ACCENTS, hexToRgb, ringAlt } from '../shared/palette';
import { JUMP, type JumpFrame, type JumpPlan, type RingPlace, carry, carryTurn } from './portalJump';

/** The square reaches one and a half ring radii from its middle, to leave room for the halo (the shader agrees). */
const REACH = 1.5;
/** The hole in the ring, as a share of the square's half-width (the shader agrees). */
const HOLE = 0.58;
/** Frames the rings stay in the picture at no size after loading, so their shader is compiled with the city's and not at the first jump. */
const PRIME_FRAMES = 3;
/** While the ring is small the view through it is redrawn this often, seconds: somewhere a long way off changes slowly. */
const REFRESH_S = 0.1;
/**
 * How large the hole is on the screen, as a share of the screen's shorter side, when the view
 * through it starts to turn from the stop to straight ahead, and when it has finished.
 */
const WIDE = { from: 0.14, to: 0.36 } as const;

const UP = new Vector3(0, 1, 0);

export interface Portals {
  readonly object: Group;
  /** Where the view through the near ring was last drawn from: the far side's stand-in for the camera. */
  readonly view: PerspectiveCamera;
  /** Stand the rings where the plan has them, in the stop's colour. */
  begin(plan: JumpPlan, stop: StopPlacement): void;
  /** Open and close them as the jump goes. */
  update(frame: JumpFrame): void;
  /**
   * Draw what `camera` sees through the near ring, if it is due: every frame once the ring is
   * large or the plane close to it, and a few times a second before that. Call before the frame
   * itself is drawn, with the plane already standing where it belongs in that view, and not at
   * all once the camera has gone through.
   */
  look(camera: PerspectiveCamera, frame: JumpFrame, time: number): void;
  /** Take them out of the picture. */
  end(): void;
  /** Call every frame, jump or not. */
  tick(): void;
}

export function createPortals(world: WorldScene): Portals {
  const geometry = new PlaneGeometry(2, 2);
  const ring = (disc: number) => {
    const material = createPortalMaterial(world.lighting);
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

  // The picture of the far side. It is sized to the screen's own (low) resolution when it is
  // first drawn, and sampled pixel for pixel then, so the filter only matters while it is shown small.
  const picture = new WebGLRenderTarget(16, 16, { depthBuffer: true, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  near.material.uniforms.uView.value = picture.texture;
  const view = new PerspectiveCamera();
  const turn = new Quaternion();
  const aim = new Quaternion();
  const aimAt = new Matrix4();
  const target = new Vector3();
  const towards = new Vector3();
  const centre = new Vector3();

  let active = false;
  let primed = 0;
  let plan: JumpPlan | null = null;
  let drawnAt = -Infinity;

  const stand = (mesh: Mesh, at: RingPlace) => {
    mesh.position.set(at.x, at.y + JUMP.ringLift, at.z);
    // The square faces along the heading (the plane's nose is -z, and so is the ring's far side).
    mesh.rotation.set(0, -at.heading, 0);
  };
  const open = (r: { mesh: Mesh; material: ShaderMaterial }, k: number, radius: number) => {
    r.mesh.visible = k > 0.001;
    r.mesh.scale.setScalar(Math.max(1e-4, radius * REACH * k));
    r.material.uniforms.uOpen.value = Math.min(1, k);
  };

  /** How much of the screen the near ring's hole takes up: 0 while it is small, 1 once it is as good as the whole view. */
  const wide = (camera: PerspectiveCamera): number => {
    camera.getWorldDirection(towards);
    const depth = centre.copy(near.mesh.position).sub(camera.position).dot(towards);
    if (depth < 0.5) return 1;
    // Half the screen's height is 1/tan(half the field of view) deep, which is the projection's [1][1].
    const ofHeight = (HOLE * near.mesh.scale.x * camera.projectionMatrix.elements[5] * 0.5) / depth;
    const ofShorter = ofHeight / Math.min(1, camera.aspect);
    const t = Math.min(1, Math.max(0, (ofShorter - WIDE.from) / (WIDE.to - WIDE.from)));
    return t * t * (3 - 2 * t);
  };

  return {
    object,
    view,
    begin(p, stop) {
      plan = p;
      // One seed for both: they are the same ring seen from either side, down to its wobble.
      const seed = (stop.hotkey * 1.7) % 6.283;
      for (const r of [near, far]) {
        (r.material.uniforms.uColor.value as Color).setRGB(...hexToRgb(ACCENTS[stop.color]));
        (r.material.uniforms.uAlt.value as Color).setRGB(...hexToRgb(ACCENTS[ringAlt(stop.color)]));
        r.material.uniforms.uSeed.value = seed;
      }
      // Aim at the landmark's body rather than the top of its light column (as the wide shot of it does).
      target.set(stop.x, stop.groundY + (stop.baseY - stop.groundY) * 0.65, stop.z);
      turn.setFromAxisAngle(UP, -carryTurn(p));
      near.material.uniforms.uWide.value = 0;
      stand(near.mesh, p.entry);
      stand(far.mesh, p.exit);
      open(near, 0, p.radius);
      open(far, 0, p.radius);
      drawnAt = -Infinity;
      active = true;
      object.visible = true;
    },
    update(frame) {
      if (!active || !plan) return;
      open(near, frame.entryOpen, plan.radius);
      open(far, frame.exitOpen, plan.radius);
    },
    look(camera, frame, time) {
      if (!active || !plan || frame.far) return;
      // The true view once the ring is most of the screen, and in any case by the time the plane reaches it.
      const w = Math.max(wide(camera), frame.truth);
      near.material.uniforms.uWide.value = w;
      if (!(frame.live || w > 0 || time - drawnAt >= REFRESH_S || time < drawnAt)) return;
      drawnAt = time;
      // The camera, carried through the doorway: as far in front of the far ring, facing the same way.
      view.copy(camera, false);
      const at = carry(plan, camera.position);
      view.position.set(at.x, at.y, at.z);
      view.quaternion.copy(camera.quaternion).premultiply(turn);
      if (w < 1) {
        // The ring is still small: what it is there to show is the stop, so look at that.
        aim.setFromRotationMatrix(aimAt.lookAt(view.position, target, UP));
        view.quaternion.slerp(aim, 1 - w);
      }
      world.renderView(picture, view, object);
      (near.material.uniforms.uRes.value as Vector2).set(picture.width, picture.height);
      (far.material.uniforms.uRes.value as Vector2).set(picture.width, picture.height);
    },
    end() {
      active = false;
      plan = null;
      object.visible = false;
    },
    tick() {
      if (!active && primed <= PRIME_FRAMES && ++primed > PRIME_FRAMES) object.visible = false;
    },
  };
}
