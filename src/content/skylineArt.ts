/**
 * What is behind the words in the read-as-page view's header, before dawn: the stars, and the city
 * in silhouette along its foot (far hills, a back row of buildings, and a front row with the Sky
 * Tower). The city is the same made-up skyline the title screen draws while the map loads
 * (ui/boot/skyline.ts), laid out once at build time and written as three SVG layers, so that the
 * page can move them against each other as it scrolls.
 *
 * The stars and the lit windows are each written out in several groups. That is all the page
 * needs to bring them to life with no script: the stylesheet gives every group its own rhythm, so
 * stars twinkle out of step and windows go dark and light up a few at a time.
 *
 * Pure: strings in, strings out.
 */
import { type Block, layoutSkyline, towerHalfWidth, windowLit } from '../ui/boot/skyline';

/** The city drawing's size in its own chunky pixels. The layers share it, so they line up. */
export const SKYLINE = { width: 360, height: 50, ground: 3 } as const;

/** The stars' drawing: finer pixels than the city's, since a star is a small thing. */
export const STARS = { width: 720, height: 400, count: 170 } as const;

/** How many groups the stars are in (the first holds still), and the front row's lit windows. */
export const STAR_GROUPS = 7;
export const WINDOW_GROUPS = 5;

/** Where the tower stands, as a share of the width: between the header's words and its plane. */
const TOWER_AT = 0.64;

/** How much taller than the title screen's the buildings stand here, where they are the whole picture. */
const STOREYS = 1.6;

export interface SkylineLayers {
  far: string;
  mid: string;
  near: string;
}

const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

/** mulberry32: the same seed always gives the same sky. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The stars: scattered, thicker towards the top of the sky and gone before the glow on the
 * horizon. Most are one pixel, some two, and a few are a cross, which is as near as a pixel gets
 * to a glint. One path a group, the steady group first.
 */
export function starField(): string {
  const random = seeded(1769);
  const groups: string[] = Array.from({ length: STAR_GROUPS }, () => '');
  for (let i = 0; i < STARS.count; i++) {
    const x = Math.floor(random() * (STARS.width - 4)) + 1;
    const y = Math.floor(random() ** 1.5 * STARS.height * 0.74) + 1;
    const kind = random();
    const group = Math.floor(random() * STAR_GROUPS);
    groups[group] += kind < 0.07 ? box(x, y + 1, 3, 1) + box(x + 1, y, 1, 3) : kind < 0.26 ? box(x, y, 2, 2) : box(x, y, 1, 1);
  }
  return groups.map((d) => `<path d="${d}"/>`).join('');
}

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
  cone(96, 62, 11);
  cone(246, 40, 6);
  cone(330, 34, 5);
  cone(12, 30, 4);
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
  const towerH = Math.min(city.tower.height, base - 4);
  // Nothing stands as tall as the tower's pod.
  const tall = (b: Block) => Math.max(3, Math.min(Math.round(towerH * 0.56), Math.round(b.height * STOREYS)));

  const row = (blocks: Block[]) =>
    blocks
      .map((b) => {
        const h = tall(b);
        const x = at(b.x);
        // A block cut by the wrap is drawn at both ends.
        return x + b.w > width ? box(x, base - h, width - x, h) + box(0, base - h, x + b.w - width, h) : box(x, base - h, b.w, h);
      })
      .join('');

  /** A row's lit windows: about one in four of them, dealt into groups by the block's own seed. */
  const windows = (blocks: Block[], groups: number) => {
    const lit: string[] = Array.from({ length: groups }, () => '');
    for (const b of blocks) {
      const h = tall(b);
      const x = at(b.x);
      if (x + b.w > width) continue;
      for (let r = 2; r < h; r += 2) {
        for (let c = 1; c < b.w - 1; c += 2) {
          if (!windowLit(b.seed, c, r) || windowLit(b.seed ^ 0x51ed, r + 3, c)) continue;
          const group = ((b.seed >>> 3) + c * 7 + r * 13) % groups;
          lit[group] += box(x + c, base - r, 1, 1);
        }
      }
    }
    return lit;
  };

  const front = city.blocks.filter((b) => !b.back);
  const back = city.blocks.filter((b) => b.back);

  const towerX = at(city.tower.x);
  let tower = '';
  let pod = '';
  for (let y = 0; y < towerH; y++) {
    const half = towerHalfWidth(y, towerH);
    tower += box(towerX - half, base - y - 1, half * 2 + 1, 1);
    if (half >= 3) pod += box(towerX - half + 1, base - y - 1, half * 2 - 1, 1);
  }

  const land = box(0, base, width, ground);
  const lights = (cls: string, groups: string[]) => groups.map((d) => `<path class="${cls}" d="${d}"/>`).join('');
  return {
    far: `<path d="${hills(base)}${land}"/>`,
    mid: `<path d="${row(back)}${land}"/>${lights('hero__lit hero__lit--far', windows(back, 2))}`,
    near: `<path d="${row(front)}${tower}${land}"/>${lights('hero__lit', windows(front, WINDOW_GROUPS))}<path class="hero__pod" d="${pod}"/><path class="hero__beacon" d="${box(towerX, base - towerH - 1, 1, 1)}"/>`,
  };
}
