/**
 * Dev-only: makes the Sky Deck's clip of Hollowtide (public/media/skydeck/hollowtide.mp4) from
 * Hollowtide itself. It uses that project's own test harness, which can draw a frame of the page
 * from any camera at any moment, to render a stretch of its scripted fly-through one frame at a
 * time: real footage, the same every time it is made.
 *
 *   node dev/hollowtide-clip.mjs <hollowtide checkout> --sheet             a contact sheet of the whole fly-through, to choose from
 *   node dev/hollowtide-clip.mjs <hollowtide checkout> --from 12 --seconds 16
 *
 *   --from      where in the fly-through the clip starts, seconds
 *   --seconds   how long it runs before it loops
 *   --mood      noon (the default), dusk or moon
 *   --out       where to write (default: the Sky Deck's clip, or hollowtide-sheet.jpg beside it for --sheet)
 *
 * Needs, in the Hollowtide checkout: `npm install` and `npm run build:harness`. It opens Google
 * Chrome in a window (WebGPU wants the real GPU) for about a minute. Needs ffmpeg on the path.
 *
 * The clip loops without a join: its last half second is cross-faded into the half second before
 * its first frame, so the end runs into the beginning.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const checkout = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--'));
if (!checkout) {
  console.error('usage: node dev/hollowtide-clip.mjs <hollowtide checkout> [--sheet] [--from 12] [--seconds 16] [--mood noon]');
  process.exit(2);
}
const sheet = args.includes('--sheet');
const FPS = 24;
const FADE = 12; // frames of cross-fade at the loop
const from = Number(flag('from', 12));
const seconds = Number(flag('seconds', 16));
const mood = flag('mood', 'noon');
const out = path.resolve(flag('out', path.join(here, sheet ? '../public/media/skydeck/hollowtide-sheet.jpg' : '../public/media/skydeck/hollowtide.mp4')));

const lib = await import(pathToFileURL(path.resolve(checkout, 'tests/browser/lib.mjs')).href);
const page = path.join(lib.root, 'dist/index.harness.html');
lib.need(page, 'run `npm run build:harness` in the Hollowtide checkout');

/** The moments to draw: [seconds into the fly-through, the world's clock]. */
const moments = sheet
  ? Array.from({ length: 30 }, (_, i) => [i * 2, 3 + i * 2])
  : // The fade's worth before the start as well: those frames are what the end fades into.
    Array.from({ length: Math.round(seconds * FPS) + FADE }, (_, i) => [from + (i - FADE) / FPS, 3 + i / FPS]);

const frames = mkdtempSync(path.join(os.tmpdir(), 'hollowtide-clip-'));
const host = await lib.serve(page);
const chrome = await lib.launch({ dpr: 1 });
try {
  const { error } = await chrome.open(`${host.origin}/?mood=${mood}`, { pause: true, tuning: 'tuned' });
  if (error) throw new Error(error);
  await chrome.page.waitForFunction(() => window.__hollowtide.harness.turtles().length > 0 && window.__hollowtide.passage(), null, { timeout: 30_000 });
  for (let i = 0; i < moments.length; i++) {
    const [along, clock] = moments[i];
    const jpeg = await chrome.page.evaluate(
      async ({ along, clock }) => {
        const h = window.__hollowtide.harness;
        const { png } = h.capture(h.flyPose(Math.max(0, along)), clock);
        // Drawn at the window's 1280 x 720 and handed over at 960 x 540: the clip is 640 x 360, so
        // every pixel of it is still made from several of the page's.
        const bitmap = await createImageBitmap(await (await fetch(png)).blob());
        const canvas = new OffscreenCanvas(960, 540);
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(blob);
        });
      },
      { along, clock },
    );
    writeFileSync(path.join(frames, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(jpeg.split(',')[1], 'base64'));
    if (i % 48 === 0) console.log(`frame ${i + 1} of ${moments.length}`);
  }
  if (chrome.errors.length) console.warn('the page reported:', chrome.errors.slice(0, 3));
} finally {
  await chrome.close();
  host.close();
}

const ffmpeg = (...a) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed');
};
const input = path.join(frames, 'f%04d.jpg');
if (sheet) {
  ffmpeg('-i', input, '-vf', 'scale=320:180,tile=6x5', '-frames:v', '1', '-q:v', '4', out);
} else {
  const n = moments.length;
  // The body of the clip, then its last frames fading into the ones from before its first.
  ffmpeg(
    '-framerate', String(FPS), '-start_number', String(FADE), '-i', input,
    '-framerate', String(FPS), '-start_number', '0', '-i', input,
    '-filter_complex',
    `[0:v]trim=end_frame=${n - 2 * FADE},setpts=PTS-STARTPTS[body];` +
      `[0:v]trim=start_frame=${n - 2 * FADE}:end_frame=${n - FADE},setpts=PTS-STARTPTS[tail];` +
      `[1:v]trim=end_frame=${FADE},setpts=PTS-STARTPTS[head];` +
      `[tail][head]blend=all_expr='A*(1-(N+1)/${FADE + 1})+B*((N+1)/${FADE + 1})'[join];` +
      `[body][join]concat=n=2:v=1,scale=640:360:flags=lanczos,format=yuv420p[v]`,
    '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', flag('crf', '29'), '-profile:v', 'main', '-movflags', '+faststart', out,
  );
}
rmSync(frames, { recursive: true, force: true });
console.log(path.relative(process.cwd(), out));
