/** Pure formatting helpers for the HUD and views (unit-tested). */

export function pad3(n: number): string {
  const d = ((Math.round(n) % 360) + 360) % 360;
  return String(d).padStart(3, '0');
}

export function formatDistance(m: number): string {
  if (!Number.isFinite(m)) return '--';
  if (m < 1000) return `${Math.max(0, Math.round(m / 10) * 10)} M`;
  return `${(m / 1000).toFixed(1)} KM`;
}

export function formatEta(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '--:--';
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/** A distance flown, for reading in a sentence: "14.2 km", "0.8 km", "112 km". */
export function formatKm(m: number): string {
  const km = Number.isFinite(m) && m > 0 ? m / 1000 : 0;
  return `${km >= 100 ? Math.round(km) : km.toFixed(1)} km`;
}

/** A length of time as a clock reads it: "6:12", and past the hour "1:02:05". */
export function formatDuration(s: number): string {
  const t = Number.isFinite(s) && s > 0 ? Math.round(s) : 0;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function formatMb(bytes: number): string {
  return (bytes / 1_000_000).toFixed(1);
}

export function loadingFraction(loaded: number, total: number): number | null {
  if (!(total > 0)) return null;
  return Math.min(1, Math.max(0, loaded / total));
}

export function loadingText(loaded: number, total: number): string {
  return total > 0 ? `${formatMb(loaded)} / ${formatMb(total)} MB` : `${formatMb(loaded)} MB`;
}

/**
 * The main HUD line in its parts, shown joined by dots ("OVER PONSONBY · HDG 045 · SKY TOWER
 * 1.2 KM"): where the plane is, its heading, and the stop it is making for. The place comes first
 * and stands on its own: where there is no room for the rest, the compass gives the other two.
 */
export function hudLineParts(t: {
  place: string | null;
  headingDeg: number;
  target: { label: string; distanceM: number } | null;
  pullUp?: boolean;
}): string[] {
  if (t.pullUp) return ['PULL UP', 'PULL UP'];
  const parts = [`OVER ${(t.place ?? 'AUCKLAND').toUpperCase()}`, `HDG ${pad3(t.headingDeg)}`];
  if (t.target) parts.push(`${t.target.label} ${formatDistance(t.target.distanceM)}`);
  return parts;
}

/** Cardinal label for a compass bearing that is a multiple of 45, else null. */
export function cardinal(deg: number): string | null {
  const d = ((Math.round(deg) % 360) + 360) % 360;
  const map: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  return map[d] ?? null;
}

/** Signed shortest angle difference b - a, in -180..180. */
export function angleDelta(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

/** Position on an ellipse around the screen centre for an off-screen arrow. relativeDeg: 0 = up. */
export function edgeArrow(relativeDeg: number, w: number, h: number): { x: number; y: number; rotDeg: number } {
  const a = (relativeDeg * Math.PI) / 180;
  const rx = w * 0.4;
  const ry = h * 0.36;
  return { x: w / 2 + Math.sin(a) * rx, y: h * 0.46 - Math.cos(a) * ry, rotDeg: relativeDeg };
}

/**
 * Whether an off-screen arrow for this bearing would sit below the middle of the view (see
 * edgeArrow). On a phone held sideways that is where the stick, the instruments and the buttons
 * are, so the arrow is left out there and the compass marks the way back.
 */
export function arrowSitsLow(relativeDeg: number): boolean {
  return Math.cos((relativeDeg * Math.PI) / 180) < -0.1;
}

/** The plain page's anchor for a stop, or for one of its pages. */
export function stopHash(stop: string, pageId?: string): string {
  return `/page/#${stop}${pageId ? `-${pageId}` : ''}`;
}
