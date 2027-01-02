import { describe, expect, it } from 'vitest';
import { LOG_KEY, LOG_WORTH_SAYING, createFlightLog, worthSaying } from '../src/app/flightLog';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  let writes = 0;
  return {
    data,
    get writes() {
      return writes;
    },
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      writes++;
      data.set(k, v);
    },
  };
}

describe('the flight log', () => {
  it('adds up the ground covered and the time in the air, and writes them down when told to', () => {
    const store = memory();
    const log = createFlightLog(store);
    expect([log.metres, log.seconds]).toEqual([0, 0]);
    // a second of flight at 55 m/s, a sixtieth at a time
    for (let i = 0; i < 60; i++) log.add(55 / 60, 0);
    log.add(0, 1);
    expect(log.metres).toBeCloseTo(55, 6);
    expect(log.seconds).toBe(1);
    // nothing is written until asked: this runs every frame
    expect(store.writes).toBe(0);
    log.save();
    expect(JSON.parse(store.data.get(LOG_KEY)!)).toEqual({ metres: 55, seconds: 1 });
    // and not again until there is something new
    log.save();
    expect(store.writes).toBe(1);
  });

  it('carries on from the last visit', () => {
    const store = memory({ [LOG_KEY]: JSON.stringify({ metres: 12000, seconds: 300 }) });
    const log = createFlightLog(store);
    expect([log.metres, log.seconds]).toEqual([12000, 300]);
    log.add(500, 10);
    log.save();
    expect(JSON.parse(store.data.get(LOG_KEY)!)).toEqual({ metres: 12500, seconds: 310 });
    expect(createFlightLog(store).metres).toBe(12500);
  });

  it('takes nothing it cannot count: bad steps and a spoiled record are nothing flown', () => {
    const log = createFlightLog(null);
    for (const bad of [Number.NaN, -5, Number.POSITIVE_INFINITY]) log.add(bad, bad);
    expect([log.metres, log.seconds]).toEqual([0, 0]);
    expect(() => log.save()).not.toThrow();
    for (const raw of ['not json', '42', '[]', '{"metres":"far","seconds":null}', '{"metres":-3,"seconds":1e999}']) {
      const l = createFlightLog(memory({ [LOG_KEY]: raw }));
      expect([l.metres, l.seconds]).toEqual([0, 0]);
    }
    const half = createFlightLog(memory({ [LOG_KEY]: '{"metres":800}' }));
    expect([half.metres, half.seconds]).toEqual([800, 0]);
  });

  it('is worth saying only when there is a flight to speak of', () => {
    expect(worthSaying({ metres: 0, seconds: 0 })).toBe(false);
    // jumped everywhere: a few hundred metres between rings
    expect(worthSaying({ metres: 400, seconds: 90 })).toBe(false);
    // a moment on fast forward is far but no time at all
    expect(worthSaying({ metres: 5000, seconds: 8 })).toBe(false);
    expect(worthSaying(LOG_WORTH_SAYING)).toBe(true);
    expect(worthSaying({ metres: 14200, seconds: 372 })).toBe(true);
  });
});
