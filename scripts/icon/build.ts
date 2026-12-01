/**
 * The site icon: the little red plane from the side, on a deep teal tile. Drawn by hand on a
 * 16 x 16 grid, so it is sharp in a browser tab, and scaled by whole numbers for everything larger.
 *
 *   npm run icon
 *
 * writes public/favicon.svg, public/favicon-32.png and public/apple-touch-icon.png.
 */
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PLANE_ART, PLANE_PAINT, planeRects } from '../../src/content/planeArt';

/** The tile the plane flies on. */
export const TILE = '#0f4c5c';

/** The four corner pixels are left clear in a tab, so the tile reads as rounded. */
const corner = (x: number, y: number) => (x === 0 || x === 15) && (y === 0 || y === 15);

/** The grid as colours: the drawing over the tile. */
export function iconPixels(): string[][] {
  return PLANE_ART.map((row) => [...row].map((ch) => PLANE_PAINT[ch] ?? TILE));
}

/** The icon as an SVG: the tile, with its corners off, then the plane. */
export function iconSvg(): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">' +
    `<path fill="${TILE}" d="M1 0h14v1h1v14h-1v1H1v-1H0V1h1z"/>` +
    planeRects() +
    '</svg>\n'
  );
}

/**
 * A PNG `size` pixels square: the grid scaled by a whole number and centred on the tile. `bleed`
 * fills the whole square (a phone rounds a home-screen icon itself); without it the corners are clear.
 */
export function iconPng(size: number, scale: number, bleed = false): Buffer {
  const canvas = createCanvas(size, size);
  const g = canvas.getContext('2d');
  if (bleed) {
    g.fillStyle = TILE;
    g.fillRect(0, 0, size, size);
  }
  const off = Math.floor((size - 16 * scale) / 2);
  iconPixels().forEach((row, y) =>
    row.forEach((c, x) => {
      if (!bleed && corner(x, y)) return;
      g.fillStyle = c;
      g.fillRect(off + x * scale, off + y * scale, scale, scale);
    }),
  );
  return canvas.toBuffer('image/png');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = resolve(import.meta.dirname, '../../public');
  writeFileSync(resolve(out, 'favicon.svg'), iconSvg());
  writeFileSync(resolve(out, 'favicon-32.png'), iconPng(32, 2));
  // Home-screen icon: phones round the corners, so the tile fills the square and the plane keeps a margin.
  writeFileSync(resolve(out, 'apple-touch-icon.png'), iconPng(180, 10, true));
  console.log('wrote favicon.svg, favicon-32.png and apple-touch-icon.png');
}
