import { describe, expect, it } from 'vitest';
import { COACH, COACH_KEY, COACH_STEPS, COACH_STEPS_TOUCH, type Coach, type CoachInput, createCoach } from '../src/app/coach';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const FREE: CoachInput = { free: true, steering: 0, jumpTarget: true };
const STEERING: CoachInput = { free: true, steering: 1, jumpTarget: true };
const BUSY: CoachInput = { free: false, steering: 0, jumpTarget: true };
/** Run for a while in small steps, as frames would, and return the line at the end. */
function run(c: Coach, seconds: number, input: CoachInput = FREE) {
  let line = c.tick(0, input);
  for (let t = 0; t < seconds; t += 1 / 30) line = c.tick(1 / 30, input);
  return line;
}
const stored = (m: ReturnType<typeof memory>) => (JSON.parse(m.data.get(COACH_KEY) ?? '{"done":[]}') as { done: string[] }).done;

describe('the coach', () => {
  it('says nothing at first, then how to steer', () => {
    const c = createCoach(memory());
    expect(run(c, COACH.delay - 0.2)).toBeNull();
    expect(run(c, 0.4)).toEqual({ step: 'steer', index: 0, count: 3, done: false });
  });

  it('a line goes once the visitor has done what it says: marked done for a moment, then the next', () => {
    const m = memory();
    const c = createCoach(m);
    run(c, COACH.delay + 0.2);
    // not enough steering yet
    expect(run(c, COACH.steered - 0.3, STEERING)).toMatchObject({ step: 'steer', done: false });
    expect(run(c, 0.5, STEERING)).toMatchObject({ step: 'steer', done: true });
    expect(stored(m)).toEqual(['steer']);
    // it goes, there is a pause, and the map line comes
    expect(run(c, COACH.linger + 0.1)).toBeNull();
    expect(run(c, COACH.gap + 0.2)).toEqual({ step: 'map', index: 1, count: 3, done: false });
  });

  it('a nudge of the stick is not steering', () => {
    const c = createCoach(memory());
    run(c, COACH.delay + 0.2);
    expect(run(c, 5, { ...FREE, steering: COACH.steerThreshold - 0.05 })).toMatchObject({ step: 'steer', done: false });
  });

  it('whoever is steering from the start is never told how', () => {
    const c = createCoach(memory());
    const seen = new Set<string>();
    for (let t = 0; t < 6; t += 1 / 30) {
      const line = c.tick(1 / 30, STEERING);
      if (line) seen.add(line.step);
    }
    expect([...seen]).toEqual(['map']);
  });

  it('opening the map answers the map line, and the jump line follows back in free flight', () => {
    const m = memory({ [COACH_KEY]: JSON.stringify({ done: ['steer'] }) });
    const c = createCoach(m);
    expect(run(c, COACH.delay + 0.2)).toMatchObject({ step: 'map' });
    c.did('map');
    expect(stored(m)).toEqual(['steer', 'map']);
    // while the map is open nothing shows, and no time passes for the coach
    expect(run(c, 30, BUSY)).toBeNull();
    expect(run(c, COACH.gap - 0.3)).toBeNull();
    expect(run(c, 0.6)).toEqual({ step: 'jump', index: 2, count: 3, done: false });
    c.did('jump');
    expect(run(c, 10)).toBeNull();
    expect(c.finished).toBe(true);
    expect(stored(m)).toEqual(['steer', 'map', 'jump']);
  });

  it('a line nobody acts on gives up, and is not said again', () => {
    const m = memory();
    const c = createCoach(m);
    run(c, COACH.delay + 0.2);
    expect(run(c, COACH.patience.steer - 1)).toMatchObject({ step: 'steer' });
    expect(run(c, 1.5)).toBeNull();
    expect(stored(m)).toEqual(['steer']);
    expect(run(c, COACH.gap + 0.2)).toMatchObject({ step: 'map' });
    // (it had been up a little while already: just under its patience more is enough, and leaves the pause unspent)
    expect(run(c, COACH.patience.map - 0.5)).toBeNull();
    expect(stored(m)).toEqual(['steer', 'map']);
    expect(run(c, COACH.gap + 0.2)).toMatchObject({ step: 'jump' });
    expect(run(c, COACH.patience.jump + 0.5)).toBeNull();
    expect(c.finished).toBe(true);
    // ... on the next visit either
    expect(run(createCoach(m), 60)).toBeNull();
  });

  it('only counts time in free flight: a line waits out a briefing or a flight on autopilot', () => {
    const c = createCoach(memory());
    run(c, COACH.delay + 0.2);
    run(c, 10);
    expect(run(c, 120, BUSY)).toBeNull();
    // back in free flight it is still the steering line, with its patience where it was
    expect(run(c, 1)).toMatchObject({ step: 'steer' });
    expect(run(c, COACH.patience.steer - 12)).toMatchObject({ step: 'steer' });
    expect(run(c, 2)).toBeNull();
  });

  it('what was done before its line came up is not said', () => {
    const c = createCoach(memory());
    // the map is opened during the steering line, and a jump taken from it
    run(c, COACH.delay + 0.2);
    c.did('map');
    c.did('jump');
    expect(run(c, 0.1)).toMatchObject({ step: 'steer' });
    run(c, COACH.steered + 0.2, STEERING);
    expect(run(c, 20)).toBeNull();
    expect(c.finished).toBe(true);
  });

  it('does not offer a jump when there is nowhere left to jump to', () => {
    const m = memory({ [COACH_KEY]: JSON.stringify({ done: ['steer', 'map'] }) });
    const c = createCoach(m);
    expect(run(c, 10, { ...FREE, jumpTarget: false })).toBeNull();
    expect(c.finished).toBe(true);
  });

  it('on a touch screen there are two lines, and the map is the last', () => {
    const c = createCoach(memory(), COACH_STEPS_TOUCH);
    expect(run(c, COACH.delay + 0.2)).toEqual({ step: 'steer', index: 0, count: 2, done: false });
    run(c, COACH.steered + 0.2, STEERING);
    run(c, COACH.linger + 0.1);
    expect(run(c, COACH.gap + 0.2)).toEqual({ step: 'map', index: 1, count: 2, done: false });
    c.did('map');
    expect(run(c, 20)).toBeNull();
    expect(c.finished).toBe(true);
  });

  it('a visitor who comes back picks up where they left off', () => {
    const m = memory();
    const first = createCoach(m);
    run(first, COACH.delay + 0.2);
    run(first, COACH.steered + 0.2, STEERING);
    const second = createCoach(m);
    expect(run(second, COACH.delay + 0.2)).toMatchObject({ step: 'map' });
  });

  it('works without storage, and ignores what it cannot read', () => {
    expect(run(createCoach(null), COACH.delay + 0.2)).toMatchObject({ step: 'steer' });
    expect(run(createCoach(memory({ [COACH_KEY]: '{"done":"all"}' })), COACH.delay + 0.2)).toMatchObject({ step: 'steer' });
    expect(run(createCoach(memory({ [COACH_KEY]: 'not json' })), COACH.delay + 0.2)).toMatchObject({ step: 'steer' });
    expect(run(createCoach(memory({ [COACH_KEY]: JSON.stringify({ done: ['steer', 'loop'] }) })), COACH.delay + 0.2)).toMatchObject({ step: 'map' });
  });

  it('the touch lines are a prefix of the keyboard ones', () => {
    expect(COACH_STEPS.slice(0, COACH_STEPS_TOUCH.length)).toEqual([...COACH_STEPS_TOUCH]);
  });
});
