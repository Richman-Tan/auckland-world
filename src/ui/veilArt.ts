/**
 * What the cover in the middle of a jump looks like: a tunnel of rings and spokes rushing outwards
 * from a bright middle, in the stop's colour. Pure (one pixel at a time, numbers in and a tone
 * out), so the pattern and its edges can be tested without a canvas.
 */

/** Tones of the tunnel, as indexes into the palette the view paints with. CLEAR leaves the world showing. */
export const CLEAR = 0;
export const DARK = 1;
export const MID = 2;
export const BRIGHT = 3;

/** The cover reaches a little past the farthest corner, so it is complete when `close` is 1. */
const REACH = 1.06;
/** Width of the bright line along the cover's moving edge, as a share of the half-diagonal. */
const EDGE = 0.035;

/** How far out the hole has got while the cover clears: fast at first, then easing to the corners. */
export function clearedRadius(open: number): number {
  if (open <= 0) return -1;
  const x = Math.min(1, open);
  return (1 - (1 - x) * (1 - x)) * REACH;
}

/**
 * The tone of one pixel.
 *
 *   r      distance from the middle of the screen: 0 there, 1 at the farthest corner
 *   turn   angle round the middle, 0 to 1
 *   close  0 to 1 as the cover closes in from the middle
 *   open   0 to 1 as it clears again, also from the middle
 *   time   seconds, for the rush outwards
 */
export function veilTone(r: number, turn: number, close: number, open: number, time: number): number {
  const edge = Math.min(1, close) * REACH;
  const hole = clearedRadius(open);
  if (r > edge || r < hole) return CLEAR;
  // A bright line on whichever edge is moving: the ring's rim sweeping over the view, then away.
  if (close < 1 && r > edge - EDGE) return BRIGHT;
  if (hole > 0 && r < hole + EDGE) return BRIGHT;
  if (r < 0.055) return BRIGHT;
  // Rings that come out of the middle and spread as they go, crossed by 20 spokes: a chequered tube.
  // The spokes lean further round the deeper in they go, and the whole tube turns, so it winds the
  // way the ring's surface does. (An even number of spokes: the pattern meets itself at the seam.)
  const depth = 0.42 / (r + 0.05);
  const ring = Math.floor(depth + time * 5.5);
  const spoke = Math.floor((turn + depth * 0.035 + time * 0.3) * 20);
  const lit = (ring + spoke) % 2 === 0;
  // Nearer the middle is further down the tunnel, and brighter.
  if (r < 0.16) return lit ? BRIGHT : MID;
  return lit ? MID : DARK;
}
