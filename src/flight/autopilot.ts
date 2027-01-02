/**
 * Autopilot: a planner plus a controller that outputs the same Controls a player would. It never
 * touches the simulation state. See docs/PLAN.md for the phase rules.
 */
import type { Autopilot, AutopilotStatus, Collider, Controls, FlightState, StopPlacement, WorldQuery } from '../app/contracts';
import { SKY_TOWER } from '../shared/collision';
import { FLIGHT } from './flightModel';
import {
  DEG,
  altitudePitch,
  clamp,
  colliderTop,
  createTerrainGuard,
  headingTo,
  nearbyColliders,
  orbitControls,
  turnFor,
  wrapPi,
} from './guidance';

export const AUTOPILOT = {
  corridor: 60,
  sampleStep: 12,
  cruiseClearance: 60,
  cruiseMin: 150,
  cruiseMax: 520,
  towerAvoid: 150,
  towerSide: 200,
  /**
   * The time warp on the cruise: one for every this many metres still to go, up to warpMax. The
   * warp is what shortens a crossing. The boost is not used for it: its reserve gives a second of
   * boost in every four, and at eight times the pace that is the plane surging and sagging twice a
   * second, with the camera pulling back and in each time.
   */
  warpPerM: 260,
  warpMax: 10,
  /**
   * Never slower than this on the cruise. The descent that follows runs at twice the pace, and
   * slowing below that only to speed up again reads as a hitch; and a short hop, which never has
   * far enough to go to earn more, should still not crawl.
   */
  warpCruiseMin: 3,
  descentAngle: 10 * DEG,
  arriveFactor: 1.2,
  waypointReach: 90,
} as const;

interface Plan {
  waypoint: { x: number; z: number } | null;
  cruiseY: number;
  totalM: number;
  colliders: Collider[];
}

function segPointDistance(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  return { d: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t, x: ax + dx * t, z: az + dz * t };
}

function plan(target: StopPlacement, world: WorldQuery, from: FlightState): Plan {
  const fx = from.pos.x;
  const fz = from.pos.z;
  let waypoint: { x: number; z: number } | null = null;

  const tower = world.colliders.find((c) => c.name.startsWith('Sky Tower') && c.kind === 'cylinder');
  if (tower && tower.kind === 'cylinder' && target.id !== 'projects') {
    const near = segPointDistance(fx, fz, target.x, target.z, tower.x, tower.z);
    if (near.d - SKY_TOWER.podRadius < AUTOPILOT.towerAvoid) {
      // Put the waypoint 200 m from the tower axis on the side the route already passes it on,
      // so the detour is the short way round.
      const dx = target.x - fx;
      const dz = target.z - fz;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len; // left normal in xz (arbitrary but fixed)
      const nz = dx / len;
      const side = (tower.x - near.x) * nx + (tower.z - near.z) * nz >= 0 ? -1 : 1;
      waypoint = { x: tower.x + nx * side * AUTOPILOT.towerSide, z: tower.z + nz * side * AUTOPILOT.towerSide };
    }
  }

  const legs: Array<[number, number, number, number]> = waypoint
    ? [
        [fx, fz, waypoint.x, waypoint.z],
        [waypoint.x, waypoint.z, target.x, target.z],
      ]
    : [[fx, fz, target.x, target.z]];
  const colliders = nearbyColliders(world, [...legs, [target.x, target.z, target.x, target.z]], AUTOPILOT.corridor + 700);

  let top = -Infinity;
  let totalM = 0;
  for (const [ax, az, bx, bz] of legs) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    totalM += len;
    if (len < 1) continue;
    const ux = dx / len;
    const uz = dz / len;
    for (let s = 0; s <= len; s += AUTOPILOT.sampleStep) {
      const x = ax + ux * s;
      const z = az + uz * s;
      for (const off of [-AUTOPILOT.corridor, -AUTOPILOT.corridor / 2, 0, AUTOPILOT.corridor / 2, AUTOPILOT.corridor]) {
        const sx = x - uz * off;
        const sz = z + ux * off;
        top = Math.max(top, world.solidAt(sx, sz), colliderTop(colliders, sx, sz, 0));
      }
    }
  }
  const cruiseY = clamp(top + AUTOPILOT.cruiseClearance, AUTOPILOT.cruiseMin, AUTOPILOT.cruiseMax);
  return { waypoint, cruiseY, totalM, colliders };
}

/** The climb is flown at between 10 and 22 degrees; for reckoning how far it takes, in between. */
const CLIMB_ANGLE = 16 * DEG;
/** The pace of the climb when it is heading the right way, and of the descent. */
const SIDE_WARP = 2;
/** Once inside the stop's circle the plane has to settle on it before it has arrived (s). */
const SETTLE_S = 1.5;
/** ...and be within this of the circle's height (m). */
const SETTLE_Y = 25;

/**
 * Real seconds to settle onto the stop's circle, coming into it `offY` metres above or below. On
 * the circle the plane closes the gap at the descent angle and in real time, so a short hop to a
 * high stop (the Sky Tower's is 300 m up) is mostly this: a spiral up, a turn at a time.
 */
export function settleSeconds(offY: number, speed: number): number {
  return Math.max(SETTLE_S, (Math.abs(offY) - SETTLE_Y) / (speed * Math.sin(AUTOPILOT.descentAngle)));
}

/**
 * Real seconds of cruise from `from` metres out down to `to`. The cruise runs the clock faster the
 * further there is to go: one for every warpPerM metres, between warpCruiseMin and warpMax. So
 * the time is the sum of three stretches: at the most, at a pace that falls with the distance
 * left (which sums to a logarithm), and at the least.
 */
export function cruiseSeconds(from: number, to: number, speed: number): number {
  const lo = AUTOPILOT.warpCruiseMin * AUTOPILOT.warpPerM;
  const hi = AUTOPILOT.warpMax * AUTOPILOT.warpPerM;
  const toZero = (r: number) =>
    r <= lo ? r / AUTOPILOT.warpCruiseMin : lo / AUTOPILOT.warpCruiseMin + AUTOPILOT.warpPerM * Math.log(Math.min(r, hi) / lo) + Math.max(0, r - hi) / AUTOPILOT.warpMax;
  return Math.max(0, toZero(Math.max(0, from)) - toZero(Math.max(0, to))) / speed;
}

/**
 * Real seconds left in a flight with `remaining` metres to go to the stop, up to the edge of its
 * circle (`arriveR` out from the stop: the flight is to that, not to the stop itself): what is
 * left of the climb and the descent at their pace, and the cruise between them at its own.
 */
export function flightSeconds(remaining: number, climbM: number, descentM: number, arriveR: number, speed: number): number {
  const beyond = Math.max(0, remaining - arriveR);
  const down = Math.min(beyond, descentM);
  const up = Math.min(beyond - down, climbM);
  return up / speed / SIDE_WARP + cruiseSeconds(remaining - up, arriveR + down, speed) + down / speed / SIDE_WARP;
}

export function createAutopilot(target: StopPlacement, world: WorldQuery, from: FlightState): Autopilot {
  const p = plan(target, world, from);
  const guard = createTerrainGuard(p.colliders);
  const arriveR = AUTOPILOT.arriveFactor * target.triggerRadius;
  let phase: AutopilotStatus['phase'] = from.pos.y >= p.cruiseY - 25 ? 'cruise' : 'climb';
  let waypoint = p.waypoint;
  let warp = 1;
  let etaS = 0;
  let progress = 0;
  let arrived = false;
  let arriveT = 0;

  function update(state: FlightState, w: WorldQuery): Controls {
    const { x, y, z } = state.pos;
    const dTarget = Math.hypot(target.x - x, target.z - z);
    if (waypoint && Math.hypot(waypoint.x - x, waypoint.z - z) < AUTOPILOT.waypointReach) waypoint = null;
    const aim = waypoint ?? target;
    const remaining = dTarget + (waypoint ? Math.hypot(waypoint.x - x, waypoint.z - z) : 0);

    // ---- phase transitions (arrive is latched)
    if (phase !== 'arrive') {
      if (dTarget < arriveR) phase = 'arrive';
      else if (phase === 'climb' && y >= p.cruiseY - 25) phase = 'cruise';
      else if (phase === 'cruise') {
        const dAlt = Math.abs(y - target.orbitY);
        if (dTarget - arriveR < dAlt / Math.tan(AUTOPILOT.descentAngle) && !waypoint) phase = 'descend';
      }
    }

    let controls: Controls;
    if (phase === 'arrive') {
      arriveT += 1 / 60;
      const needed = guard.pitchNeeded(state, w, 0.3);
      controls = orbitControls(state, target.x, target.z, target.orbitRadius, target.orbitY, needed);
      const radial = Math.abs(dTarget - target.orbitRadius) < 0.25 * target.orbitRadius;
      if (!arrived && arriveT > SETTLE_S && Math.abs(y - target.orbitY) < SETTLE_Y && radial) arrived = true;
      if (!arrived && arriveT > 12 && radial && Math.abs(y - target.orbitY) < 60) arrived = true;
      warp = 1;
    } else {
      const err = wrapPi(headingTo(aim.x - x, aim.z - z) - state.heading);
      const turn = turnFor(err);
      const needed = guard.pitchNeeded(state, w, turn);
      let pitch: number;
      if (phase === 'descend') {
        pitch = altitudePitch(state, target.orbitY, AUTOPILOT.descentAngle, AUTOPILOT.descentAngle, needed);
        warp = needed > 5 * DEG ? 1 : 2;
      } else if (phase === 'climb') {
        pitch = altitudePitch(state, p.cruiseY, 10 * DEG, 22 * DEG, needed);
        warp = Math.abs(err) < 0.4 ? 2 : 1;
      } else {
        pitch = altitudePitch(state, p.cruiseY, 12 * DEG, 12 * DEG, needed);
        warp = clamp(remaining / AUTOPILOT.warpPerM, AUTOPILOT.warpCruiseMin, AUTOPILOT.warpMax);
      }
      controls = { turn, pitch, boost: false };
    }

    // Along the way to the stop's circle, where the flight ends: measured to the stop itself, a short
    // hop finished with a quarter of its line unflown.
    progress = arrived ? 1 : clamp(1 - Math.max(0, remaining - arriveR) / Math.max(p.totalM - arriveR, 1), 0, 1);
    const spd = Math.max(state.speed, FLIGHT.vCruise);
    if (arrived) etaS = 0;
    else if (phase === 'arrive') etaS = Math.max(SETTLE_S - arriveT, (Math.abs(y - target.orbitY) - SETTLE_Y) / (spd * Math.sin(AUTOPILOT.descentAngle)), 0);
    else {
      // The way still to go, each part at the pace it will be flown at, not all of it at the pace
      // of this moment: that said 40 seconds during the climb and 5 a moment later.
      const beyond = Math.max(0, remaining - arriveR);
      let way: number;
      let slope: number = AUTOPILOT.descentAngle;
      if (phase === 'descend') way = beyond / spd / Math.max(warp, 1);
      else {
        const climbing = phase === 'climb';
        const climbM = climbing ? Math.max(0, p.cruiseY - 25 - y) / Math.tan(CLIMB_ANGLE) : 0;
        const descentM = Math.abs((climbing ? p.cruiseY : y) - target.orbitY) / Math.tan(AUTOPILOT.descentAngle);
        // A climb that is still turning towards the stop is flown in real time until it faces it.
        const turnS = climbing ? Math.max(0, Math.abs(wrapPi(headingTo(aim.x - x, aim.z - z) - state.heading)) - 0.4) / FLIGHT.yawRateMax : 0;
        way = turnS + flightSeconds(remaining, climbM, descentM, arriveR, spd);
        if (climbing && target.orbitY > y) slope = CLIMB_ANGLE;
      }
      // What the way there cannot close of the gap in height is left for the circle.
      const offY = Math.max(0, Math.abs(target.orbitY - y) - beyond * Math.tan(slope));
      etaS = way + settleSeconds(offY, spd);
    }
    return controls;
  }

  return {
    target,
    update,
    status(): AutopilotStatus {
      return { phase, warp, etaS, progress, arrived };
    },
  };
}
