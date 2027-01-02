/**
 * The coach: what a first-time visitor is told in free flight, one line at a time.
 *
 * "Fly over Auckland" is the first button on the title screen, and whoever pressed it was shown a
 * plane, a city and not a word about the keys, the map or the jump until they happened on a
 * beacon. The coach says three things, each once: how to steer, that there is a map, and that a
 * stop is one key away. A line goes when the visitor has done what it says, and only then does
 * the next one come. A line nobody acts on gives up after a while, so nothing sits on the screen,
 * and what has been said is remembered, so a returning visitor is not told again.
 *
 * Pure: time comes in through `tick` and memory through the injected storage.
 */
import { type StorageLike, readJson, writeJson } from './storage';

export type CoachStep = 'steer' | 'map' | 'jump';

export const COACH_KEY = 'aw:coach:v1';

/** With a keyboard. A touch screen has no jump key: its map offers the jump, so the map line is its last. */
export const COACH_STEPS: readonly CoachStep[] = ['steer', 'map', 'jump'];
export const COACH_STEPS_TOUCH: readonly CoachStep[] = ['steer', 'map'];

export const COACH = {
  /** Free flight for this long before the first line (s): the view settles, and whoever is already steering needs no telling. */
  delay: 1.2,
  /** Steering for this long in all is steering learned (s). */
  steered: 1.0,
  /** How hard the controls must be held to count as steering (0 to 1). */
  steerThreshold: 0.25,
  /** A line that has just been done stays this long, marked done, before it goes (s). */
  linger: 0.9,
  /** Between one line going and the next coming (s). */
  gap: 1.4,
  /** A line nobody acts on gives up after this long on screen (s). */
  patience: { steer: 24, map: 14, jump: 14 },
} as const;

export interface CoachLine {
  step: CoachStep;
  /** Which line of how many, for the pips. */
  index: number;
  count: number;
  /** The visitor has just done it: shown for a moment before the line goes. */
  done: boolean;
}

export interface CoachInput {
  /** Free flight with nothing else asking for attention: not on autopilot, no prompt at a beacon, nothing open. */
  free: boolean;
  /** How hard the visitor is steering, 0 to 1. */
  steering: number;
  /** Whether there is a stop to offer a jump to (the jump line names one). */
  jumpTarget: boolean;
}

export interface Coach {
  /** Advance by dt seconds. Returns the line to show, or null. */
  tick(dt: number, input: CoachInput): CoachLine | null;
  /** The visitor opened the map, or jumped: that line need not be said (or has been answered). */
  did(what: 'map' | 'jump'): void;
  /** The line on screen after the last tick, or null. */
  readonly line: CoachLine | null;
  /** Everything has been said. */
  readonly finished: boolean;
}

export function createCoach(storage: StorageLike | null, steps: readonly CoachStep[] = COACH_STEPS): Coach {
  const done = new Set<CoachStep>();
  const stored = readJson(storage, COACH_KEY);
  if (stored && typeof stored === 'object' && Array.isArray((stored as { done?: unknown }).done)) {
    for (const s of (stored as { done: unknown[] }).done) {
      if (typeof s === 'string' && (COACH_STEPS as readonly string[]).includes(s)) done.add(s as CoachStep);
    }
  }
  const nextStep = (): CoachStep | null => steps.find((s) => !done.has(s)) ?? null;

  let current = nextStep();
  /** waiting: counting down to the line. showing: it is up. lingering: it is up, marked done. */
  let phase: 'waiting' | 'showing' | 'lingering' = 'waiting';
  let wait: number = COACH.delay;
  let shown = 0;
  let steered = 0;
  let linger = 0;
  let visible: CoachLine | null = null;

  function learn(step: CoachStep) {
    if (done.has(step)) return;
    done.add(step);
    writeJson(storage, COACH_KEY, { done: COACH_STEPS.filter((s) => done.has(s)) });
  }
  function advance() {
    current = nextStep();
    phase = 'waiting';
    wait = COACH.gap;
    shown = 0;
  }
  /** `seen`: the visitor did it while the line was up, so it is worth a moment marked done. */
  function complete(step: CoachStep, seen: boolean) {
    learn(step);
    if (step !== current) return;
    if (seen && phase === 'showing') {
      phase = 'lingering';
      linger = COACH.linger;
    } else advance();
  }

  function tick(dt: number, input: CoachInput): CoachLine | null {
    visible = null;
    if (!current) return null;
    if (!input.free) {
      // Something else has the screen. A line that was only waiting to go, goes.
      if (phase === 'lingering') advance();
      return null;
    }
    // Steering counts whenever it happens, whether or not its line has come up yet.
    if (current === 'steer' && phase !== 'lingering' && input.steering > COACH.steerThreshold) {
      steered += dt;
      if (steered >= COACH.steered) complete('steer', true);
    }
    if (!current) return null;
    if (phase === 'lingering') {
      linger -= dt;
      if (linger <= 0) {
        advance();
        return null;
      }
    } else if (phase === 'waiting') {
      wait -= dt;
      if (wait > 0) return null;
      if (current === 'jump' && !input.jumpTarget) {
        // Nowhere to offer: every stop has been seen, by someone who plainly knows the way round.
        complete('jump', false);
        return null;
      }
      phase = 'showing';
      shown = 0;
    } else {
      shown += dt;
      if (shown > COACH.patience[current]) {
        complete(current, false);
        return null;
      }
    }
    visible = { step: current, index: steps.indexOf(current), count: steps.length, done: phase === 'lingering' };
    return visible;
  }

  return {
    tick,
    did(what) {
      complete(what, false);
    },
    get line() {
      return visible;
    },
    get finished() {
      return current === null;
    },
  };
}
