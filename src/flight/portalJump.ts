/**
 * The jump: fast travel to a stop. A ring opens ahead of the plane, and through it is the stop it
 * leads to: the view from a second ring standing beside that stop. The plane gathers speed into
 * the near ring and comes out of the far one, shedding its speed along a straight run that ends
 * on the stop's holding circle, already pointing round it. About two and a half seconds, wherever
 * the stop is.
 *
 * The two rings are one doorway. Whatever is some way in front of the near ring, and facing some
 * way, is carried to the same place in front of the far ring facing the same way (`carry`); that
 * is where the view through the near ring is drawn from, and it is where the plane and the camera
 * are put when they go through. So nothing has to hide the crossing: what was seen through the
 * ring is what is there.
 *
 * Everything here is arithmetic on a plan made once at the start: where the plane is drawn at any
 * moment of the jump and how far open each ring is. Nothing is simulated, so nothing can go wrong
 * half way: the plane is on rails from the first frame to the last, and the flight model is handed
 * it back at the end, at the speed and heading it would have had if it had flown there. Pure: no
 * three.js and no DOM, so a whole jump runs in a test.
 */
import type { FlightState, StopPlacement, Vec3, WorldQuery } from '../app/contracts';
import { FLIGHT } from './flightModel';
import { clamp, colliderTop } from './guidance';

export const JUMP = {
  /** Seconds from the ring opening to the plane reaching it: long enough to see where it leads. */
  approachS: 1.2,
  /** Seconds from the ring to joining the holding circle. */
  emergeS: 1.3,
  /**
   * The camera follows the plane through the ring and is carried across as it gets there. If it
   * has not got there this long after the plane, it is carried across anyway.
   */
  cutByS: 0.4,
  /** For this long before the plane reaches the ring the view through it is redrawn every frame; before that, a few times a second. */
  liveS: 0.4,
  /**
   * While the ring is small, what is seen through it is the stop. Over this stretch before the
   * plane reaches it (seconds before, from and to) that turns into exactly what the camera will
   * see on the far side, whatever size the ring is by then: the plane is about to be drawn there.
   */
  trueFromS: 0.34,
  trueByS: 0.05,
  /** The rings' radius, metres: the plane's wingspan fits through with room to spare, and so does the camera behind it. */
  ringRadius: 20,
  /**
   * The rings are larger the further off the near one opens (a jump out of a time-warped cruise
   * opens it most of a kilometre ahead), so it is always seen from the start: this share of the
   * distance to it, up to a limit.
   */
  ringShare: 0.12,
  ringRadiusMax: 56,
  /** The rings stand this far above the plane's path, so the camera, which rides above the plane, goes through the middle too. */
  ringLift: 3,
  /** Seconds a ring takes to open, and to close again. */
  openS: 0.34,
  closeS: 0.36,
  /** Seconds after the plane has gone through that the far ring starts to close behind it. */
  lingerS: 0.8,
  /** The plane enters the ring at this speed (m/s) at least, and always faster than it was going. */
  entrySpeed: 170,
  entryGain: 1.25,
  /** The fastest the plane is taken to have been going (a time-warped cruise covers ground ten times as fast as it flies). */
  paceMax: 620,
  /** Length of the run out of the far ring, in orbit radii. From its start the landmark is a third of the way across the view. */
  runOrbits: 1.55,
  /** ...and never so short that a plane coming through fast would have to stop dead: this share of the ground it would cover at the mean of its speeds. */
  runShare: 0.84,
  /** Speed (m/s) at the end of the run, which is the speed the holding circle is flown at. */
  holdSpeed: 50,
  /** Metres kept over the ground and rooftops under the rails. */
  clearance: 40,
  /** The steepest the rails climb to get that clearance, as rise over run. */
  maxClimb: 0.4,
  /** Seconds after the ring that the camera starts to pull back to the landmark. */
  settleS: 0.45,
} as const;

/** A point on the rails and the way the plane faces there (grid heading, radians). */
export interface RingPlace extends Vec3 {
  heading: number;
}

export interface JumpPlan {
  /** Where the plane was, and how it was flying, when the jump began. */
  from: { pos: Vec3; heading: number; pitch: number; bank: number };
  /** Speed at the start of the approach and on reaching the ring, m/s. */
  v0: number;
  v1: number;
  /** Ground covered on the approach, metres. */
  approachM: number;
  /** Where the plane goes through the near ring: ahead of it, on its heading. */
  entry: RingPlace;
  /** Where it comes out of the far ring: at the start of the run to the holding circle. */
  exit: RingPlace;
  /** Both rings' radius, metres. */
  radius: number;
  /** Where the run ends: on the stop's holding circle, heading round it. The flight model takes over here. */
  join: RingPlace;
  /** Length of the run out, metres. */
  runM: number;
  /** The moments of the jump, seconds from its start: the plane reaches the ring, the camera must be across, and the plane is on the holding circle. */
  tEnter: number;
  tCutBy: number;
  tEnd: number;
}

export interface JumpFrame {
  /** Where to draw the plane. Not a simulation state: speed here is how fast the rails are moving it. */
  pose: { pos: Vec3; heading: number; pitch: number; bank: number; speed: number };
  /** True once the plane has passed the ring. Until the camera is carried across it is still drawn on the near side, beyond the ring. */
  through: boolean;
  /** True once the plane and the camera have been carried across (see `cut` on jumpAt). */
  far: boolean;
  /** True while the view through the near ring should be redrawn every frame. */
  live: boolean;
  /** How far the view through the near ring must by now be the true one: 0 it may still be looking at the stop, 1 it is what the camera will see. */
  truth: number;
  /** How far open each ring is: 0 closed, 1 open, a little over 1 as it springs open. */
  entryOpen: number;
  exitOpen: number;
  /** True once the camera should start pulling back from the plane to the landmark. */
  settle: boolean;
  /** True when the jump is over and the flight model should be handed the plane at plan.join. */
  done: boolean;
}

const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Springs a little past 1 and settles back: a ring snapping open. */
function backOut(t: number): number {
  const x = clamp(t, 0, 1) - 1;
  const c = 1.70158;
  return 1 + (c + 1) * x * x * x + c * x * x;
}

/** Cubic from (0, y0) with slope m0 to (1, y1) with slope 0, and its derivative. */
function rise(y0: number, m0: number, y1: number, u: number): { y: number; dy: number } {
  const u2 = u * u;
  const u3 = u2 * u;
  return {
    y: (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * y1,
    dy: (6 * u2 - 6 * u) * y0 + (3 * u2 - 4 * u + 1) * m0 + (-6 * u2 + 6 * u) * y1,
  };
}

/** The highest ground, roof or landmark under a straight line and a wingspan either side of it. */
function topUnder(world: WorldQuery, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.ceil(len / 12));
  const px = len > 0 ? (-dz / len) * 14 : 0;
  const pz = len > 0 ? (dx / len) * 14 : 0;
  let top = -Infinity;
  for (let i = 0; i <= n; i++) {
    const x = ax + (dx * i) / n;
    const z = az + (dz * i) / n;
    top = Math.max(top, world.solidAt(x, z), world.solidAt(x + px, z + pz), world.solidAt(x - px, z - pz), colliderTop(world.colliders, x, z, 14));
  }
  return top;
}

/**
 * Where round the holding circle the run out can end, as compass bearings from the stop, best
 * first. The first is the circle's west point: the plane comes up from the south with the landmark
 * ahead and to its right, which is how the stops are best seen (the harbour behind the Sky Tower
 * and the bridge, the city behind Maungawhau). The others are for when something stands in the way.
 */
const JOIN_BEARINGS = [1.5 * Math.PI, Math.PI, 0, 0.5 * Math.PI] as const;

/**
 * Plan a jump from where the plane is to a stop.
 *
 *   pace   how fast the plane is covering ground as the visitor sees it, m/s: its airspeed times
 *          any time warp. A jump that skips a warped cruise starts at that pace, not a crawl.
 */
export function planJump(from: FlightState, pace: number, stop: StopPlacement, world: WorldQuery): JumpPlan {
  const v0 = clamp(Number.isFinite(pace) ? pace : from.speed, FLIGHT.vMin, JUMP.paceMax);
  const v1 = Math.max(JUMP.entrySpeed, v0 * JUMP.entryGain);
  const approachM = ((v0 + v1) / 2) * JUMP.approachS;
  const radius = clamp(approachM * JUMP.ringShare, JUMP.ringRadius, JUMP.ringRadiusMax);
  const hx = Math.sin(from.heading);
  const hz = -Math.cos(from.heading);
  const ex = from.pos.x + hx * approachM;
  const ez = from.pos.z + hz * approachM;
  // Carry on up or down a little the way the plane was already going, but never into a hillside.
  const carried = from.pos.y + Math.tan(clamp(from.pitch, -0.35, 0.35)) * approachM * 0.5;
  const floor = topUnder(world, from.pos.x, from.pos.z, ex, ez) + Math.max(JUMP.clearance, radius + 8);
  const ey = Math.min(Math.max(carried, floor), from.pos.y + approachM * JUMP.maxClimb, FLIGHT.ceilingHard);

  const r = stop.orbitRadius;
  const runM = Math.max(JUMP.runOrbits * r, JUMP.runShare * ((v1 + JUMP.holdSpeed) / 2) * JUMP.emergeS);
  // The view through the near ring is drawn from as far behind the far one as the plane is from
  // the near one, so that stretch wants to be clear too (as much of it as matters).
  const behindM = Math.min(approachM, 320);
  let best: { exit: RingPlace; join: RingPlace; top: number } | null = null;
  for (const bearing of JOIN_BEARINGS) {
    const jx = stop.x + Math.sin(bearing) * r;
    const jz = stop.z - Math.cos(bearing) * r;
    // Clockwise round the circle, seen from above: a quarter turn on from the bearing.
    const heading = bearing + Math.PI / 2;
    const ux = Math.sin(heading);
    const uz = -Math.cos(heading);
    const sx = jx - ux * runM;
    const sz = jz - uz * runM;
    const top = topUnder(world, sx - ux * behindM, sz - uz * behindM, jx, jz);
    if (!best || top < best.top) {
      best = { exit: { x: sx, y: 0, z: sz, heading }, join: { x: jx, y: stop.orbitY, z: jz, heading }, top };
    }
    if (top + JUMP.clearance <= stop.orbitY) break;
  }
  const { exit, join, top } = best as NonNullable<typeof best>;
  // Normally level with the holding circle; over something tall, come out above it and ease down.
  exit.y = Math.max(stop.orbitY, top + JUMP.clearance);

  const tEnter = JUMP.approachS;
  return {
    from: { pos: { ...from.pos }, heading: from.heading, pitch: from.pitch, bank: from.bank },
    v0,
    v1,
    approachM,
    entry: { x: ex, y: ey, z: ez, heading: from.heading },
    exit,
    radius,
    join,
    runM,
    tEnter,
    tCutBy: tEnter + JUMP.cutByS,
    tEnd: tEnter + JUMP.emergeS,
  };
}

/**
 * How far past the ring the plane is `tau` seconds after reaching it, and how fast it is going:
 * out at the speed it went in, a surge as it is flung clear, then braking to the holding speed at
 * the circle. One curve for both sides of the doorway, so that it does not matter at what moment
 * the camera follows the plane through.
 */
export function beyond(plan: JumpPlan, tau: number): { s: number; v: number } {
  const T = JUMP.emergeS;
  const u = clamp(tau / T, 0, 1);
  // The cubic with s(0) = 0, s'(0) = v1, s(T) = runM, s'(T) = holdSpeed.
  const c = plan.v1 * T;
  const a = (JUMP.holdSpeed + plan.v1) * T - 2 * plan.runM;
  const b = 3 * plan.runM - (2 * plan.v1 + JUMP.holdSpeed) * T;
  return { s: ((a * u + b) * u + c) * u, v: ((3 * a * u + 2 * b) * u + c) / T };
}

/** How far past the near ring a point is, metres along the way through it; negative before it. */
export function pastRing(plan: JumpPlan, p: Vec3): number {
  return (p.x - plan.entry.x) * Math.sin(plan.entry.heading) - (p.z - plan.entry.z) * Math.cos(plan.entry.heading);
}

/** Grid headings turn this much going through the doorway. */
export function carryTurn(plan: JumpPlan): number {
  return plan.exit.heading - plan.entry.heading;
}

/** Carry a point through the doorway: where it is in front of (or beyond) the near ring, it is at the far one. */
export function carry(plan: JumpPlan, p: Vec3): Vec3 {
  const dx = p.x - plan.entry.x;
  const dz = p.z - plan.entry.z;
  const hn = plan.entry.heading;
  const hf = plan.exit.heading;
  // Ahead of the ring and to its right, which are the same distances at the other one.
  const ahead = dx * Math.sin(hn) - dz * Math.cos(hn);
  const right = dx * Math.cos(hn) + dz * Math.sin(hn);
  return {
    x: plan.exit.x + Math.sin(hf) * ahead + Math.cos(hf) * right,
    y: plan.exit.y + (p.y - plan.entry.y),
    z: plan.exit.z - Math.cos(hf) * ahead + Math.sin(hf) * right,
  };
}

/**
 * The jump at `t` seconds in. `cut` is the moment the camera went through the ring and the plane
 * was carried across with it (null until then): the app chooses it, by watching the camera, and it
 * makes no difference to where anything is, only to which side it is drawn on. Past the end it
 * holds its last frame.
 */
export function jumpAt(plan: JumpPlan, t: number, cut: number | null = null): JumpFrame {
  const through = t >= plan.tEnter;
  const far = cut !== null && t >= cut && through;
  let pose: JumpFrame['pose'];

  if (!through) {
    // The approach: straight ahead, gathering speed evenly.
    const ta = Math.max(t, 0);
    const accel = (plan.v1 - plan.v0) / JUMP.approachS;
    const s = plan.v0 * ta + (accel * ta * ta) / 2;
    const u = Math.min(1, s / plan.approachM);
    // Height eases from the slope the plane was on to level at the ring.
    const m0 = clamp(Math.tan(clamp(plan.from.pitch, -0.5, 0.5)) * plan.approachM, -0.5 * plan.approachM, 0.5 * plan.approachM);
    const h = rise(plan.from.pos.y, m0, plan.entry.y, u);
    pose = {
      pos: {
        x: plan.from.pos.x + Math.sin(plan.from.heading) * s,
        y: h.y,
        z: plan.from.pos.z - Math.cos(plan.from.heading) * s,
      },
      heading: plan.from.heading,
      pitch: Math.atan2(h.dy, plan.approachM),
      // The wings come level as the ring opens.
      bank: plan.from.bank * Math.exp(-ta / 0.16),
      speed: plan.v0 + accel * ta,
    };
  } else {
    // Past the ring: the run out to the holding circle, drawn beyond whichever ring the camera is
    // still behind.
    const { s, v } = beyond(plan, t - plan.tEnter);
    const ring = far ? plan.exit : plan.entry;
    const u = clamp(s / plan.runM, 0, 1);
    const drop = plan.exit.y - plan.join.y;
    const e = u * u * u * (u * (u * 6 - 15) + 10);
    const de = 30 * u * u * (u - 1) * (u - 1);
    pose = {
      pos: {
        x: ring.x + Math.sin(ring.heading) * s,
        y: ring.y - drop * e,
        z: ring.z - Math.cos(ring.heading) * s,
      },
      heading: ring.heading,
      pitch: Math.atan2(-drop * de, plan.runM),
      bank: 0,
      speed: v,
    };
  }

  const closing = plan.tEnter + JUMP.lingerS;
  const open = backOut(t / JUMP.openS);
  return {
    pose,
    through,
    far,
    live: !far && t >= plan.tEnter - JUMP.liveS,
    truth: smooth((t - (plan.tEnter - JUMP.trueFromS)) / (JUMP.trueFromS - JUMP.trueByS)),
    // Both open together (the far one is there to be looked through from the start); the near one
    // is left behind at the crossing, and the far one closes after the plane.
    entryOpen: far ? 0 : open,
    exitOpen: open * (1 - smooth((t - closing) / JUMP.closeS)),
    settle: far && t - plan.tEnter >= JUMP.settleS,
    done: t >= plan.tEnd,
  };
}
