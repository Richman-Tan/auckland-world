import { describe, expect, it } from 'vitest';
import { ringAlt } from '../src/shared/palette';
import { BRIGHT, CLEAR, DARK, MID, clearedRadius, veilTone } from '../src/ui/veilArt';

/** Every pixel of a small screen: distance from the middle (1 at the corners) and angle round it. */
function pixels(w = 64, h = 36) {
  const out: { r: number; turn: number }[] = [];
  const half = Math.hypot(w / 2, h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - w / 2;
      const dy = y + 0.5 - h / 2;
      out.push({ r: Math.hypot(dx, dy) / half, turn: Math.atan2(dy, dx) / (Math.PI * 2) + 0.5 });
    }
  }
  return out;
}
const covered = (close: number, open: number) => pixels().filter((p) => veilTone(p.r, p.turn, close, open, 0.3) !== CLEAR).length;

describe('the cover in the middle of a jump', () => {
  it('leaves the whole view clear before it closes and after it has cleared', () => {
    expect(covered(0, 0)).toBe(0);
    expect(covered(1, 1)).toBe(0);
  });

  it('covers every pixel, corners included, when closed', () => {
    expect(covered(1, 0)).toBe(pixels().length);
  });

  it('closes outwards from the middle and clears outwards from the middle, a little at a time', () => {
    let last = 0;
    for (let c = 0; c <= 1.0001; c += 0.05) {
      const n = covered(c, 0);
      expect(n).toBeGreaterThanOrEqual(last);
      last = n;
    }
    last = pixels().length;
    for (let o = 0; o <= 1.0001; o += 0.05) {
      const n = covered(1, o);
      expect(n).toBeLessThanOrEqual(last);
      last = n;
    }
    // Half closed, the middle is covered and the corners are not.
    expect(veilTone(0.1, 0.2, 0.5, 0, 0)).not.toBe(CLEAR);
    expect(veilTone(0.95, 0.2, 0.5, 0, 0)).toBe(CLEAR);
    // Half cleared, the other way round.
    expect(veilTone(0.1, 0.2, 1, 0.5, 0)).toBe(CLEAR);
    expect(veilTone(0.95, 0.2, 1, 0.5, 0)).not.toBe(CLEAR);
  });

  it('has a bright line on its moving edge, and a bright middle', () => {
    expect(veilTone(0.5 * 1.06 - 0.01, 0.3, 0.5, 0, 0)).toBe(BRIGHT);
    expect(veilTone(clearedRadius(0.4) + 0.01, 0.3, 1, 0.4, 0)).toBe(BRIGHT);
    expect(veilTone(0.01, 0.3, 1, 0, 0)).toBe(BRIGHT);
  });

  it('is a pattern of all three tones that moves with time', () => {
    const at = (time: number) => pixels().map((p) => veilTone(p.r, p.turn, 1, 0, time));
    const a = at(0);
    expect(new Set(a)).toEqual(new Set([DARK, MID, BRIGHT]));
    const b = at(0.05);
    expect(a.filter((tone, i) => tone !== b[i]).length).toBeGreaterThan(a.length * 0.1);
  });

  it('meets itself at the seam where the angle wraps round', () => {
    for (const r of [0.1, 0.3, 0.6, 0.9]) expect(veilTone(r, 0.0001, 1, 0, 0.2)).toBe(veilTone(r, 0.9999, 1, 0, 0.2));
  });

  it('clears quickly at first and reaches the corners by the end', () => {
    expect(clearedRadius(0)).toBeLessThan(0);
    expect(clearedRadius(0.5)).toBeGreaterThan(0.7);
    expect(clearedRadius(1)).toBeGreaterThan(1);
    expect(clearedRadius(2)).toBe(clearedRadius(1));
  });
});

describe('the tone set against a stop colour', () => {
  it('is cream, except for the stop that is cream itself', () => {
    expect(ringAlt('kowhai')).toBe('cream');
    expect(ringAlt('cream')).not.toBe('cream');
  });
});
