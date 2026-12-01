/**
 * The plane's way down the read-as-page view: how far across its lane it is at each point of the
 * descent. One function gives the dotted line drawn down the page, the easing that moves the plane
 * along it and the easing that banks it, so the three cannot drift apart. Pure, no DOM.
 *
 * The page has no script. The line is an SVG path stretched over the lane; the plane is moved by a
 * CSS animation tied to the scroll position, from the lane's left edge to its right, whose timing
 * function is this curve sampled into a CSS linear() easing.
 */

/** How many straight pieces the curve is cut into, for the line and for the easings alike. */
export const WEAVE_STEPS = 240;

/** The steepest the plane banks, in degrees: the two ends of the banking animation. */
export const BANK_DEGREES = 22;

const TURNS = 7;

/** How much of the end of the descent the line runs straight down the middle of the lane. */
export const STRAIGHT_IN = 0.08;

/**
 * The loop. For this stretch of the descent the line is not the weave but a drawing of its own, of
 * a fixed size in CSS pixels: it leaves the straight, swings out to the right, curls round in a
 * leaning, uneven oval that crosses its own track, and comes back to the straight further down.
 * It is drawn by hand as a run of curves (each joins the last without a corner), and the plane is
 * moved along the very same path, so it cannot leave it.
 *
 *   lineX   where the straight is, across the drawing: the path starts and ends on it
 *   height  how far down the page the drawing runs, which is also how far the page scrolls while
 *           the plane flies it. The path is longer than that, so the plane runs ahead of the page
 *           on the way in, is carried up the screen as it goes round, and settles back after.
 */
export const STUNT = {
  width: 200,
  height: 600,
  lineX: 30,
  d: 'M30 0C30 90 55 170 95 250C112 284 138 300 160 296C182 292 192 262 188 236C184 204 170 172 146 170C118 168 104 212 95 250C86 288 72 320 70 360C68 420 30 500 30 600',
} as const;

/**
 * Where the loop is: the weave holds still (so the line is straight) from `from` to `to`, and the
 * drawing starts at `from`. The straight is as long as the drawing on any page at least 8,000
 * pixels tall. It is put where the line is furthest left, so the loop has the lane to its right.
 */
export const LOOP = { from: 2.75 / TURNS, to: 2.75 / TURNS + 0.075 } as const;

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Across the lane, 0 (its left edge) to 1 (its right), at t from 0 (the top of the page) to 1
 * (touchdown). Seven S-bends of uneven width, flattening to the middle at both ends: the line
 * leaves the top straight, and is dead straight for the last of the way (STRAIGHT_IN), where the
 * plane leaves its usual height to come down on the runway and so must not be asked to turn.
 */
export function weave(t: number): number {
  const level = smooth((t - 0.01) / 0.03) * smooth((1 - STRAIGHT_IN - t) / 0.1);
  // The bends stand still for the straight the loop is drawn on, and carry on from where they were.
  const along = t < LOOP.from ? t : Math.max(LOOP.from, t - (LOOP.to - LOOP.from));
  const swing = 0.33 * Math.sin(2 * Math.PI * TURNS * along) + 0.11 * Math.sin(2 * Math.PI * 2.3 * along + 1.1);
  return 0.5 + level * swing;
}

const samples = (f: (t: number) => number) => Array.from({ length: WEAVE_STEPS + 1 }, (_, i) => f(i / WEAVE_STEPS));
const short = (n: number, places: number) => String(Number(n.toFixed(places)));

/** The line, for an SVG with viewBox "0 0 100 1000" and preserveAspectRatio "none". */
export function weavePath(): string {
  return samples(weave)
    .map((x, i) => `${i ? 'L' : 'M'}${short(x * 100, 2)} ${short((i / WEAVE_STEPS) * 1000, 2)}`)
    .join('');
}

/** The weave as a CSS easing: the output is how far across the lane, the input how far down the page. */
export function weaveEasing(): string {
  return `linear(${samples(weave).map((x) => short(x, 4)).join(',')})`;
}

/**
 * How the plane leans, as a CSS easing between -BANK_DEGREES (0) and +BANK_DEGREES (1): level is
 * 0.5. It leans the way it is sliding, most where the line crosses the lane fastest. The drawing
 * points down the page, and CSS turns clockwise, so sliding right is a turn the other way.
 */
export function bankEasing(): string {
  const h = 1 / WEAVE_STEPS;
  const slope = samples((t) => (weave(Math.min(1, t + h)) - weave(Math.max(0, t - h))) / (2 * h));
  const steepest = Math.max(...slope.map(Math.abs)) || 1;
  return `linear(${slope.map((s) => short(0.5 - 0.5 * (s / steepest), 4)).join(',')})`;
}
