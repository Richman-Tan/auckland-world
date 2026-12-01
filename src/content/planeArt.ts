/**
 * The little red plane from the side, drawn by hand on a 16 x 16 grid. Pure data and a string
 * builder: the site icon is made from it (scripts/icon/build.ts) and the read-as-page view flies
 * it across its header.
 */

/** What each letter of the drawing is. */
export const PLANE_PAINT: Record<string, string> = {
  R: '#d7263d', // the body
  r: '#9c1a2c', // its underside
  C: '#f4ecd8', // wings and cowl
  c: '#c9bfa6', // their shaded side
  K: '#f2c230', // the propeller
  B: '#2a7f8f', // the windscreen
  I: '#0b1c20', // the wheels
};

/** One character per pixel; a dot is empty. Flying right: tail, two wings, cowl, propeller, wheels. */
export const PLANE_ART = [
  '................',
  '................',
  '................',
  '.RR.............',
  '.RRR..CCCCCCCCC.',
  '.RRR..ccccccccc.',
  '.RRRR...BB...K..',
  '.RRRRRRRRRRRCK..',
  '.rRRRRRRRRRRCK..',
  '..rrrrrrrrrrcK..',
  '.....CCCCCCC.K..',
  '.....ccccccc....',
  '.......I..I.....',
  '................',
  '................',
  '................',
] as const;

/** The drawing as SVG rects, one per horizontal run of a colour, grouped by colour. Nothing behind it. */
export function planeRects(): string {
  const runs: Record<string, string[]> = {};
  PLANE_ART.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const ch = row[x];
      let w = 1;
      while (x + w < row.length && row[x + w] === ch) w++;
      const fill = PLANE_PAINT[ch];
      if (fill) (runs[fill] ??= []).push(`<rect x="${x}" y="${y}" width="${w}" height="1"/>`);
      x += w;
    }
  });
  return Object.entries(runs)
    .map(([fill, list]) => `<g fill="${fill}">${list.join('')}</g>`)
    .join('');
}
