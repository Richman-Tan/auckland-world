/** The beacons' icons as textures. The drawings themselves are in shared/iconArt.ts. */
import { CanvasTexture, NearestFilter, type Texture } from 'three';
import { ICON_SIZE, type IconName, iconPixels } from '../shared/iconArt';
import type { PaletteKey } from '../shared/palette';

export { drawGlyph, type IconName } from '../shared/iconArt';

/** Draw an icon into a fresh 16x16 canvas: accent fill, light highlights, dark 1 px outline. */
export function drawIconCanvas(name: IconName, color: PaletteKey): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = ICON_SIZE;
  c.height = ICON_SIZE;
  const g = c.getContext('2d');
  if (!g) return c;
  const img = g.createImageData(ICON_SIZE, ICON_SIZE);
  img.data.set(iconPixels(name, color));
  g.putImageData(img, 0, 0);
  return c;
}

export function createIconTexture(name: IconName, color: PaletteKey): Texture {
  const tex = new CanvasTexture(drawIconCanvas(name, color));
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
