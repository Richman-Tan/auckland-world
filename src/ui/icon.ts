/** A stop's 16 x 16 pixel icon on a canvas of its own, for the interface to scale up with hard edges. */
import { ICON_SIZE, type IconName, iconPixels } from '../shared/iconArt';
import type { PaletteKey } from '../shared/palette';
import { h } from './dom';

export function createIcon(cls = ''): { el: HTMLCanvasElement; set(name: IconName, color: PaletteKey): void } {
  const el = h('canvas', { class: `aw-icon ${cls}`.trim(), width: ICON_SIZE, height: ICON_SIZE, 'aria-hidden': 'true' });
  const g = el.getContext('2d');
  let shown = '';
  return {
    el,
    set(name, color) {
      const key = `${name}:${color}`;
      if (!g || key === shown) return;
      shown = key;
      const img = g.createImageData(ICON_SIZE, ICON_SIZE);
      img.data.set(iconPixels(name, color));
      g.putImageData(img, 0, 0);
    },
  };
}
