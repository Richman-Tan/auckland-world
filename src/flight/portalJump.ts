/**
 * The jump: fast travel to a stop. A ring opens ahead of the plane and the plane gathers speed
 * into it; the screen is covered for a moment; the cover clears on a second ring beside the stop,
 * with the stop seen through it; and the plane goes through that and sheds its speed along a
 * straight run that ends on the stop's holding circle, already pointing round it. About three
 * seconds, wherever the stop is.
 *
 * Everything here is arithmetic on a plan made once at the start: where the plane is drawn at any
 * moment of the jump, how far open each ring is, and how much of the screen is covered. Nothing is
 * simulated, so nothing can go wrong half way: the plane is on rails from the first frame to the
 * last, and the flight model is handed it back at the end, at the speed and heading it would have
 * had if it had flown there. Pure: no three.js and no DOM, so a whole jump runs in a test.
 */
import type { FlightState, StopPlacement, Vec3, WorldQuery } from '../app/contracts';
import { FLIGHT } from './flightModel';
import { clamp, colliderTop } from './guidance';

export const JUMP = {
  /** Seconds from the ring opening to the plane reaching it. */
  approachS: 1.0,
  /** Seconds from the plane entering the near ring to the cover starting to clear. The screen is covered for all of it. */
  tunnelS: 0.62,
  /** Seconds after entering that the plane is moved across the city. The cover is complete before then. */
  cutS: 0.24,
  /** Seconds from the cover starting to clear to the plane going through the far ring: long enough to see it coming. */
  revealS: 0.3,
  /** Seconds from the far ring to joining the holding circle. */
  emergeS: 1.1,
  /** The rings' radius, metres: the plane's wingspan fits through with room to spare. */
  ringRadius: 15,
  /**
   * The near ring is larger the further off it opens (a jump out of a time-warped cruise opens it
   * most of a kilometre ahead), so it is always seen from the start: this share of the distance
   * to it, up to a limit.
   */
  ringShare: 0.09,
  ringRadiusMax: 48,
  /** Seconds a ring takes to open, and to close again. */
  openS: 0.34,
  closeS: 0.36,
  /** Seconds after the plane has gone through the far ring that it starts to close. */
  lingerS: 0.5,
  /** The cover starts this long before the plane reaches the ring, takes this long to close, and this long to clear. */
  coverLeadS: 0.03,
  coverCloseS: 0.2,
  coverOpenS: 0.38,
  /** The plane enters the ring at this speed (m/s) at least, and always faster than it was going. */
  entrySpeed: 170,
  entryGain: 1.25,
  /** The fastest the plane is taken to have been going (a time-warped cruise covers ground ten times as fast as it flies). */
  paceMax: 620,
  /** Length of the run out of the far ring, in orbit radii. From its start the landmark is a third of the way across the view. */
  runOrbits: 1.55,
  /** Speed (m/s) at the end of the run, which is the speed the holding circle is flown at. */
  holdSpeed: 50,
  /** Metres kept over the ground and rooftops under the rails. */
  clearance: 40,
  /** The steepest the rails climb to get that clearance, as rise over run. */
  maxClimb: 0.4,
  /** Seconds after the far ring that the camera starts to pull back to the landmark. */
  settleS: 0.3,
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
  /** The near ring: ahead of the plane, facing back along its heading, and its radius in metres. */
  entry: RingPlace;
  entryRadius: number;
  /** The far ring: at the start of the run to the holding circle. */
  exit: RingPlace;
  /** Where the run ends: on the stop's holding circle, heading round it. The flight model takes over here. */
  join: RingPlace;
  /** Length of the run out, metres, and the speed at its start. */
  runM: number;
  v2: number;
  /**
   * The moments of the jump, seconds from its start: into the near ring, moved across the city,
   * the cover starts to clear, through the far ring, and onto the holding circle.
   */
  tEnter: number;
  tCut: number;
  tExit: number;
  tRing: number;
  tEnd: number;
}

export interface JumpFrame {
  /** Where to draw the plane. Not a simulation state: speed here is how fast the rails are moving it. */
  pose: { pos: Vec3; heading: number; pitch: number; bank: number; speed: number };
  /** True once the plane has been moved across the city (the first frame it is true, cut the camera). */
  far: boolean;
  /** How far open each ring is: 0 closed, 1 open, a little over 1 as it springs open. */
  entryOpen: number;
  exitOpen: number;
  /** The cover over the screen: `close` runs 0 to 1 as it closes in from the middle, `open` 0 to 1 as it clears from the middle. */
  close: number;
  open: number;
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
  const hx = Math.sin(from.heading);
  const hz = -Math.cos(from.heading);
  const ex = from.pos.x + hx * approachM;
  const ez = from.pos.z + hz * approachM;
  // Carry on up or down a little the way the plane was already going, but never into a hillside.
  const carry = from.pos.y + Math.tan(clamp(from.pitch, -0.35, 0.35)) * approachM * 0.5;
  const entryRadius = clamp(approachM * JUMP.ringShare, JUMP.ringRadius, JUMP.ringRadiusMax);
  const floor = topUnder(world, from.pos.x, from.pos.z, ex, ez) + Math.max(JUMP.clearance, entryRadius + 8);
  const ey = Math.min(Math.max(carry, floor), from.pos.y + approachM * JUMP.maxClimb, FLIGHT.ceilingHard);

  const r = stop.orbitRadius;
  const runM = JUMP.runOrbits * r;
  const v2 = (2 * runM) / JUMP.emergeS - JUMP.holdSpeed;
  const leadM = v2 * JUMP.revealS;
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
    // Clear all the way from where the plane is first seen, short of the ring, to the circle.
    const top = topUnder(world, sx - ux * leadM, sz - uz * leadM, jx, jz);
    if (!best || top < best.top) {
      best = { exit: { x: sx, y: 0, z: sz, heading }, join: { x: jx, y: stop.orbitY, z: jz, heading }, top };
    }
    if (top + JUMP.clearance <= stop.orbitY) break;
  }
  const { exit, join, top } = best as NonNullable<typeof best>;
  // Normally level with the holding circle; over something tall, come out above it and ease down.
  exit.y = Math.max(stop.orbitY, top + JUMP.clearance);

  const tEnter = JUMP.approachS;
  const tCut = tEnter + JUMP.cutS;
  const tExit = tEnter + JUMP.tunnelS;
  const tRing = tExit + JUMP.revealS;
  return {
    from: { pos: { ...from.pos }, heading: from.heading, pitch: from.pitch, bank: from.bank },
    v0,
    v1,
    approachM,
    entry: { x: ex, y: ey, z: ez, heading: from.heading },
    entryRadius,
    exit,
    join,
    runM,
    v2,
    tEnter,
    tCut,
    tExit,
    tRing,
    tEnd: tRing + JUMP.emergeS,
  };
}

/** The jump at `t` seconds in. Past the end it holds its last frame. */
export function jumpAt(plan: JumpPlan, t: number): JumpFrame {
  const far = t >= plan.tCut;
  let pose: JumpFrame['pose'];

  if (!far) {
    // The approach: straight ahead, gathering speed evenly, then on through the ring at that speed.
    const ta = Math.min(Math.max(t, 0), plan.tEnter);
    const accel = (plan.v1 - plan.v0) / JUMP.approachS;
    const past = Math.max(0, t - plan.tEnter);
    const s = plan.v0 * ta + (accel * ta * ta) / 2 + plan.v1 * past;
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
      pitch: u < 1 ? Math.atan2(h.dy, plan.approachM) : 0,
      // The wings come level as the ring opens.
      bank: plan.from.bank * Math.exp(-Math.max(t, 0) / 0.16),
      speed: plan.v0 + accel * ta,
    };
  } else {
    // The run out: up to the far ring at full speed (the cover clears on the way), through it, then
    // braking evenly all the way to the holding circle.
    const tau = Math.min(t - plan.tRing, JUMP.emergeS);
    const brake = (plan.v2 - JUMP.holdSpeed) / JUMP.emergeS;
    const s = tau < 0 ? plan.v2 * tau : plan.v2 * tau - (brake * tau * tau) / 2;
    const u = clamp(s / plan.runM, 0, 1);
    const drop = plan.exit.y - plan.join.y;
    const e = u * u * u * (u * (u * 6 - 15) + 10);
    const de = 30 * u * u * (u - 1) * (u - 1);
    pose = {
      pos: {
        x: plan.exit.x + Math.sin(plan.exit.heading) * s,
        y: plan.exit.y - drop * e,
        z: plan.exit.z - Math.cos(plan.exit.heading) * s,
      },
      heading: plan.exit.heading,
      pitch: Math.atan2(-drop * de, plan.runM),
      bank: 0,
      speed: tau < 0 ? plan.v2 : plan.v2 - brake * tau,
    };
  }

  const closing = plan.tRing + JUMP.lingerS;
  return {
    pose,
    far,
    entryOpen: far ? 0 : backOut(t / JUMP.openS),
    exitOpen: far ? 1 - smooth((t - closing) / JUMP.closeS) : 0,
    close: clamp((t - (plan.tEnter - JUMP.coverLeadS)) / JUMP.coverCloseS, 0, 1),
    open: clamp((t - plan.tExit) / JUMP.coverOpenS, 0, 1),
    settle: far && t - plan.tRing >= JUMP.settleS,
    done: t >= plan.tEnd,
  };
}
