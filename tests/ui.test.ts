import { describe, expect, it } from 'vitest';
import { arrowSitsLow, cardinal, angleDelta, edgeArrow, formatDistance, formatDuration, formatEta, formatKm, hudLineParts, loadingFraction, loadingText, pad3 } from '../src/ui/format';
import { mapToWorld, radarPoint, worldToMap } from '../src/ui/minimap';

describe('format', () => {
  it('pads headings', () => {
    expect(pad3(45)).toBe('045');
    expect(pad3(359.6)).toBe('000');
    expect(pad3(-10)).toBe('350');
  });
  it('formats distance and eta', () => {
    expect(formatDistance(1234)).toBe('1.2 KM');
    expect(formatDistance(480)).toBe('480 M');
    expect(formatEta(65)).toBe('1:05');
  });
  it('formats what was flown, for the closing card', () => {
    expect(formatKm(14230)).toBe('14.2 km');
    expect(formatKm(800)).toBe('0.8 km');
    expect(formatKm(99949)).toBe('99.9 km');
    expect(formatKm(112400)).toBe('112 km');
    expect(formatKm(Number.NaN)).toBe('0.0 km');
    expect(formatKm(-5)).toBe('0.0 km');
    expect(formatDuration(372)).toBe('6:12');
    expect(formatDuration(59.6)).toBe('1:00');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(Number.NaN)).toBe('0:00');
  });
  it('builds the HUD line', () => {
    expect(hudLineParts({ place: 'Ponsonby', headingDeg: 45, target: { label: 'SKY TOWER', distanceM: 1200 } })).toEqual(['OVER PONSONBY', 'HDG 045', 'SKY TOWER 1.2 KM']);
    // The place is first and complete on its own: it is all a phone on its side has room for.
    expect(hudLineParts({ place: null, headingDeg: 0, target: null })).toEqual(['OVER AUCKLAND', 'HDG 000']);
    expect(hudLineParts({ place: 'x', headingDeg: 0, target: null, pullUp: true })[0]).toBe('PULL UP');
  });
  it('loading text', () => {
    expect(loadingText(1_500_000, 3_000_000)).toBe('1.5 / 3.0 MB');
    expect(loadingFraction(1, 0)).toBeNull();
    expect(loadingFraction(5, 10)).toBe(0.5);
  });
  it('angles', () => {
    expect(angleDelta(350, 10)).toBe(20);
    expect(angleDelta(10, 350)).toBe(-20);
    expect(cardinal(90)).toBe('E');
    expect(cardinal(10)).toBeNull();
  });
  it('places the off-screen arrow', () => {
    expect(edgeArrow(0, 1000, 800).y).toBeLessThan(400);
    expect(edgeArrow(90, 1000, 800).x).toBeGreaterThan(500);
    expect(edgeArrow(-90, 1000, 800).x).toBeLessThan(500);
  });
  it('knows when the arrow would sit below the middle of the view', () => {
    // Ahead and to either side it is level with the plane or above it; behind, it is below.
    for (const deg of [0, 45, -45, 90, -90, 450]) expect(arrowSitsLow(deg)).toBe(false);
    for (const deg of [100, -100, 135, 180, -180, 225]) expect(arrowSitsLow(deg)).toBe(true);
    // The same line the arrow's own place is worked out from.
    for (const deg of [-170, -120, -60, 0, 60, 120, 170]) expect(arrowSitsLow(deg)).toBe(edgeArrow(deg, 800, 400).y > 400 * 0.46 + 400 * 0.036);
  });
});

describe('minimap geometry', () => {
  const b = { minX: -100, maxX: 100, minZ: -200, maxZ: 200 };
  it('maps bounds exactly, north up', () => {
    expect(worldToMap(b, 200, 400, -100, -200)).toEqual({ x: 0, y: 0 });
    expect(worldToMap(b, 200, 400, 100, 200)).toEqual({ x: 200, y: 400 });
    const back = mapToWorld(b, 200, 400, 50, 100);
    expect(worldToMap(b, 200, 400, back.x, back.z)).toEqual({ x: 50, y: 100 });
  });
  it('radar is heading-up', () => {
    // heading north (0): a point to the north (-z) is up (negative y)
    const n = radarPoint({ x: 0, z: 0, headingRad: 0 }, 0, -500, 1000, 48);
    expect(n.y).toBeLessThan(0);
    expect(Math.abs(n.x)).toBeLessThan(1e-9);
    // heading east: a point to the east is up
    const e = radarPoint({ x: 0, z: 0, headingRad: Math.PI / 2 }, 500, 0, 1000, 48);
    expect(e.y).toBeLessThan(0);
    expect(Math.abs(e.x)).toBeLessThan(1e-9);
    // out of range is clamped
    expect(radarPoint({ x: 0, z: 0, headingRad: 0 }, 0, -9000, 1000, 48).clamped).toBe(true);
  });
});
