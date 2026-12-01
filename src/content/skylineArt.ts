/**
 * The city in silhouette along the foot of the read-as-page view's header, before dawn: far hills,
 * a back row of buildings, and a front row with the Sky Tower and a few lit windows. It is the
 * same made-up skyline the title screen draws while the map loads (ui/boot/skyline.ts), laid out
 * once at build time and written as three SVG layers, so that the page can move them against each
 * other as it scrolls. Pure: strings in, strings out.
 */
import { type Block, layoutSkyline, towerHalfWidth, windowLit } from '../ui/boot/skyline';

/** The drawing's size in its own chunky pixels. The layers share it, so they line up. */
export const SKYLINE = { width: 360, height: 50, ground: 6 } as const;

/** Where the tower stands, as a share of the width: between the header's words and its plane. */
const TOWER_AT = 0.64;

export interface SkylineLayers {
  far: string;
  mid: string;
  near: string;
}

const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

/** Rangitoto and the low hills either side of it: a long shallow cone, stepped a pixel at a time. */
function hills(base: number): string {
  let d = '';
  const cone = (centre: number, half: number, top: number) => {
    for (let row = 0; row < top; row++) {
      const reach = Math.round(half * (1 - row / top) ** 0.8);
      // The ones at the edges run off the picture, and are cut there.
      const left = Math.max(0, centre - reach);
      const right = Math.min(SKYLINE.width, centre + reach);
      if (right > left) d += box(left, base - row - 1, right - left, 1);
    }
  };
  cone(96, 62, 9);
  cone(246, 40, 5);
  cone(330, 34, 4);
  cone(12, 30, 3);
  return d;
}

export function skylineLayers(): SkylineLayers {
  const { width, height, ground } = SKYLINE;
  const base = height - ground;
  // The title screen puts its tower well to the right; here everything is slid along, wrapping
  // round, so that it stands where this header has room for it.
  const city = layoutSkyline(width, 70);
  const slide = Math.round(TOWER_AT * width) - city.tower.x;
  const at = (x: number) => (((x + slide) % width) + width) % width;
  const scale = (base - 4) / (city.tower.height + 0.0001);
  const tall = Math.min(1, scale);

  const row = (blocks: Block[]) =>
    blocks
      .map((b) => {
        const h = Math.max(2, Math.round(b.height * tall));
        const x = at(b.x);
        // A block cut by the wrap is drawn at both ends.
        return x + b.w > width ? box(x, base - h, width - x, h) + box(0, base - h, x + b.w - width, h) : box(x, base - h, b.w, h);
      })
      .join('');

  const front = city.blocks.filter((b) => !b.back);
  let windows = '';
  for (const b of front) {
    const h = Math.max(2, Math.round(b.height * tall));
    const x = at(b.x);
    if (x + b.w > width) continue;
    for (let r = 2; r < h - 1; r += 2) for (let c = 1; c < b.w - 1; c += 2) if (windowLit(b.seed, c, r) && windowLit(b.seed ^ 0x51ed, r, c)) windows += box(x + c, base - r, 1, 1);
  }

  const towerX = at(city.tower.x);
  const towerH = Math.round(city.tower.height * tall);
  let tower = '';
  let pod = '';
  for (let y = 0; y < towerH; y++) {
    const half = towerHalfWidth(y, towerH);
    tower += box(towerX - half, base - y - 1, half * 2 + 1, 1);
    if (half >= 3) pod += box(towerX - half + 1, base - y - 1, half * 2 - 1, 1);
  }

  const land = box(0, base, width, ground);
  return {
    far: `<path d="${hills(base)}${land}"/>`,
    mid: `<path d="${row(city.blocks.filter((b) => b.back))}${land}"/>`,
    near: `<path d="${row(front)}${tower}${land}"/><path class="hero__lit" d="${windows}${pod}"/><path class="hero__beacon" d="${box(towerX, base - towerH - 1, 1, 1)}"/>`,
  };
}
