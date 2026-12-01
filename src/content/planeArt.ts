/**
 * The little red plane, drawn by hand on a 16 x 16 grid, from the side and from above. Pure data
 * and a string builder: the site icon is made from the side view (scripts/icon/build.ts), the
 * read-as-page view flies that across its header, and flies the view from above down the page.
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

/**
 * The same plane from above, flying down the page: tailplane, the cockpit behind the wing, the wing
 * with its red tips, the cowl and the propeller at the bottom. It is its own mirror image.
 */
export const PLANE_TOP_ART = [
  '................',
  '................',
  '.....RRRRRR.....',
  '.....rRRRRr.....',
  '.......RR.......',
  '.......RR.......',
  '......RRRR......',
  '......RBBR......',
  '.RCCCCCCCCCCCCR.',
  '.RCCCCCCCCCCCCR.',
  '.rccccccccccccr.',
  '......RRRR......',
  '......CCCC......',
  '.....KKKKKK.....',
  '................',
  '................',
] as const;

/** A drawing as SVG rects, one per horizontal run of a colour, grouped by colour. Nothing behind it. */
export function planeRects(art: readonly string[] = PLANE_ART): string {
  const runs: Record<string, string[]> = {};
  art.forEach((row, y) => {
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
