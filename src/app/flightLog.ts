/**
 * How far and how long a visitor has flown, remembered between visits, for the tour's closing card.
 * Flown means the plane in flight, by hand or on autopilot: a jump through the rings covers ground
 * without flying it, and the time spent circling a stop while reading is not flying either.
 * Pure apart from the injected storage.
 */
import { type StorageLike, readJson, writeJson } from './storage';

export const LOG_KEY = 'aw:log:v1';

export interface FlightLogView {
  readonly metres: number;
  readonly seconds: number;
}

export interface FlightLog extends FlightLogView {
  /** Add a step of flight: the ground covered, and the time it took the visitor (not the simulation). */
  add(metres: number, seconds: number): void;
  /** Write it down. Called when a flight ends, not every frame. */
  save(): void;
}

const amount = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function createFlightLog(storage: StorageLike | null): FlightLog {
  const stored = readJson(storage, LOG_KEY);
  const from = stored && typeof stored === 'object' ? (stored as { metres?: unknown; seconds?: unknown }) : {};
  let metres = amount(from.metres);
  let seconds = amount(from.seconds);
  let dirty = false;
  return {
    get metres() {
      return metres;
    },
    get seconds() {
      return seconds;
    },
    add(m, s) {
      const dm = amount(m);
      const ds = amount(s);
      if (dm === 0 && ds === 0) return;
      metres += dm;
      seconds += ds;
      dirty = true;
    },
    save() {
      if (!dirty) return;
      dirty = false;
      writeJson(storage, LOG_KEY, { metres: Math.round(metres), seconds: Math.round(seconds) });
    },
  };
}

/** Less flown than this and the card leaves the figures out: the visitor jumped or followed links. */
export const LOG_WORTH_SAYING = { metres: 1000, seconds: 20 } as const;

export function worthSaying(log: FlightLogView): boolean {
  return log.metres >= LOG_WORTH_SAYING.metres && log.seconds >= LOG_WORTH_SAYING.seconds;
}
