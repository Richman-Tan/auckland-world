/**
 * The stops' 16 x 16 pixel icons, drawn in code (no image assets). Pure: the beacons turn them into
 * textures (render/icons.ts) and the interface paints them on small canvases (ui/icon.ts), and
 * neither needs the other.
 */
import { ACCENTS, type PaletteKey } from './palette';

export type IconName = 'code' | 'briefcase' | 'cap' | 'chat' | 'peak';
export const ICON_SIZE = 16;
const SIZE = ICON_SIZE;
const OUTLINE = '#0f1c24';
const LIGHT = '#fff7e0';

type Mask = Uint8Array; // 0 empty, 1 accent, 2 light

function set(m: Mask, x: number, y: number, v: number) {
  if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) m[y * SIZE + x] = v;
}
function rect(m: Mask, x0: number, y0: number, x1: number, y1: number, v = 1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(m, x, y, v);
}
/** Bresenham, 2 px wide (horizontal neighbour). */
function line(m: Mask, x0: number, y0: number, x1: number, y1: number, v = 1) {
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    set(m, x0, y0, v);
    set(m, x0 + 1, y0, v);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/** The icon's pixel mask: 0 empty, 1 accent, 2 light. Exported for tests. */
export function drawGlyph(name: IconName): Mask {
  const m: Mask = new Uint8Array(SIZE * SIZE);
  switch (name) {
    case 'code': {
      line(m, 5, 4, 2, 8);
      line(m, 2, 8, 5, 12);
      line(m, 10, 4, 12, 8);
      line(m, 12, 8, 10, 12);
      line(m, 9, 3, 6, 13, 2);
      break;
    }
    case 'briefcase': {
      rect(m, 5, 2, 10, 3);
      rect(m, 5, 4, 6, 5);
      rect(m, 9, 4, 10, 5);
      rect(m, 1, 6, 14, 13);
      rect(m, 1, 9, 14, 9, 0);
      rect(m, 7, 8, 8, 10, 2);
      break;
    }
    case 'cap': {
      // mortarboard: diamond top, bowl below, tassel
      for (let i = 0; i <= 3; i++) rect(m, 7 - i * 2, 3 + i, 8 + i * 2, 3 + i);
      for (let i = 0; i <= 2; i++) rect(m, 3 + i * 2, 7 + i, 12 - i * 2, 7 + i);
      rect(m, 4, 10, 11, 12);
      rect(m, 4, 9, 5, 9);
      rect(m, 10, 9, 11, 9);
      rect(m, 14, 6, 14, 11, 2);
      rect(m, 13, 12, 14, 13, 2);
      rect(m, 7, 5, 8, 6, 2);
      break;
    }
    case 'chat': {
      rect(m, 2, 2, 13, 10);
      rect(m, 1, 3, 1, 9);
      rect(m, 14, 3, 14, 9);
      rect(m, 3, 11, 12, 11);
      rect(m, 4, 12, 6, 12);
      rect(m, 4, 13, 5, 13);
      rect(m, 3, 14, 4, 14);
      set(m, 4, 6, 0);
      set(m, 7, 6, 0);
      set(m, 8, 6, 0);
      set(m, 11, 6, 0);
      break;
    }
    case 'peak': {
      // Main peak (centre x 6) and a smaller one behind it (centre x 11). Both stay inside x 1..14 so
      // the 1 px outline fits on every side; wider slopes used to run off the canvas and look cut off.
      for (let y = 2; y <= 13; y++) {
        const hw = Math.floor((y - 2) * 0.46);
        rect(m, 6 - hw, y, 6 + hw, y);
      }
      for (let y = 7; y <= 13; y++) {
        const hw = Math.floor((y - 7) * 0.6);
        rect(m, 11 - hw, y, 11 + hw, y);
      }
      rect(m, 5, 2, 7, 2, 2);
      rect(m, 4, 3, 8, 4, 2);
      rect(m, 3, 5, 4, 5, 2);
      rect(m, 8, 5, 9, 5, 2);
      break;
    }
  }
  return m;
}

/** An icon as 16 x 16 RGBA bytes: accent fill, light highlights, a dark 1 px outline, clear elsewhere. */
export function iconPixels(name: IconName, color: PaletteKey): Uint8ClampedArray {
  const mask = drawGlyph(name);
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const fill = hexRgb(ACCENTS[color]);
  const light = hexRgb(LIGHT);
  const out = hexRgb(OUTLINE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const v = mask[y * SIZE + x];
      let rgb: [number, number, number] | null = null;
      if (v === 1) rgb = fill;
      else if (v === 2) rgb = light;
      else {
        for (let dy = -1; dy <= 1 && !rgb; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < SIZE && yy < SIZE && mask[yy * SIZE + xx] !== 0) {
              rgb = out;
              break;
            }
          }
      }
      if (rgb) {
        const o = (y * SIZE + x) * 4;
        data[o] = rgb[0];
        data[o + 1] = rgb[1];
        data[o + 2] = rgb[2];
        data[o + 3] = 255;
      }
    }
  }
  return data;
}

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
