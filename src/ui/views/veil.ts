/**
 * The cover over the screen in the middle of a jump (flight/portalJump.ts says when): a tunnel in
 * the stop's colour, drawn in chunky pixels on a small canvas stretched over the view. It closes
 * in from the middle as the plane enters the ring and clears from the middle as it leaves the far
 * one; the plane is moved across the city underneath it.
 */
import { ACCENTS, type PaletteKey, hexToRgb } from '../../shared/palette';
import { h, readPixelScale, setHidden } from '../dom';
import { BRIGHT, CLEAR, DARK, MID, veilTone } from '../veilArt';

export interface VeilState {
  close: number;
  open: number;
  color: PaletteKey;
  alt: PaletteKey;
  /** Seconds, any clock: it only drives the rush of the pattern. */
  time: number;
}

const INK: [number, number, number] = [11, 28, 32];

export function createVeil() {
  const el = h('canvas', { class: 'aw-veil', 'aria-hidden': 'true', hidden: true });
  const g = el.getContext('2d');
  let img: ImageData | null = null;
  // Each pixel's distance from the middle (1 at the corners) and angle round it, worked out once a size.
  let radius = new Float32Array(0);
  let turn = new Float32Array(0);
  let sizeKey = '';

  function fit(): void {
    // Twice the size of the world's own pixels: bold enough to read in the half second it is up.
    const cell = readPixelScale() * 2;
    const w = Math.max(16, Math.ceil(innerWidth / cell));
    const hh = Math.max(16, Math.ceil(innerHeight / cell));
    const key = `${w}x${hh}`;
    if (key === sizeKey || !g) return;
    sizeKey = key;
    el.width = w;
    el.height = hh;
    img = g.createImageData(w, hh);
    radius = new Float32Array(w * hh);
    turn = new Float32Array(w * hh);
    const cx = (w - 1) / 2;
    const cy = (hh - 1) / 2;
    const far = Math.hypot(cx, cy) || 1;
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        radius[i] = Math.hypot(x - cx, y - cy) / far;
        turn[i] = Math.atan2(y - cy, x - cx) / (Math.PI * 2) + 0.5;
      }
    }
  }

  return {
    el,
    /** Paint the cover for this moment of a jump, or take it away with null. */
    set(v: VeilState | null): void {
      if (!v || !g || (v.close <= 0 && v.open <= 0) || v.open >= 1) {
        setHidden(el, true);
        return;
      }
      fit();
      if (!img) return;
      const to255 = (c: [number, number, number]): [number, number, number] => [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)];
      const mid = to255(hexToRgb(ACCENTS[v.color]));
      const bright = to255(hexToRgb(ACCENTS[v.alt]));
      const dark: [number, number, number] = [
        Math.round(INK[0] * 0.72 + mid[0] * 0.28),
        Math.round(INK[1] * 0.72 + mid[1] * 0.28),
        Math.round(INK[2] * 0.72 + mid[2] * 0.28),
      ];
      const tones = { [DARK]: dark, [MID]: mid, [BRIGHT]: bright };
      const data = img.data;
      for (let i = 0; i < radius.length; i++) {
        const tone = veilTone(radius[i], turn[i], v.close, v.open, v.time);
        const o = i * 4;
        if (tone === CLEAR) {
          data[o + 3] = 0;
          continue;
        }
        const c = tones[tone as 1 | 2 | 3];
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      setHidden(el, false);
    },
  };
}
