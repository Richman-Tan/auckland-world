/**
 * Dev-only: renders the real city behind the social-preview card at whatever size the page is
 * opened at (open it in a 1200x630 frame, dev/frame.html?bare&sizes=1200x630&src=/dev/og.html, then
 * capture). The shot is the title screen's own: the plane on its loop round the city
 * (shared/attract.ts), seen by the camera that follows it. ?s= says how far round the loop, in
 * metres, and ?time= the time of day; changing the address's #fragment to a number moves the plane
 * there without a reload, for choosing a frame. public/og.jpg is ?s=1500&time=afternoon.
 */
import '../src/app/base.css';
import '../src/ui/styles/fonts.css';
import { placeStops } from '../src/app/placement';
import { content } from '../src/content/index';
import { createChaseCamera, createPlane } from '../src/flight/index';
import { ATTRACT_SPEED, attractAt, attractCamera, attractPath } from '../src/shared/attract';
import { loadWorld } from '../src/world/index';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const world = await loadWorld({ canvas, baseUrl: '/map/', quality: 'high' });
world.setStops(placeStops(content, world.meta, world.query.groundAt));
// The icons over the beacons would sit on the card's text.
world.setIconClip(1);
world.startDetail();
const cam = createChaseCamera().camera;
const plane = createPlane(world.lighting);
world.add(plane.object);

const params = new URLSearchParams(location.search);
const path = attractPath(world.meta.geo);
let pose = attractAt(path, Number(params.get('s') ?? 1500));
const flightAt = () => ({ pos: pose.pos, heading: pose.heading, pitch: pose.pitch, bank: pose.bank, speed: ATTRACT_SPEED, vy: 0, boost: 1, boosting: false });
let flight = flightAt();

function place() {
  world.resize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  const view = attractCamera(pose, true);
  cam.position.set(...view.position);
  cam.up.set(0, 1, 0);
  cam.lookAt(...view.target);
}
place();
addEventListener('resize', place);
addEventListener('hashchange', () => {
  const s = Number(location.hash.slice(1));
  if (!Number.isFinite(s)) return;
  pose = attractAt(path, s);
  flight = flightAt();
  place();
});

function frame(t: number) {
  plane.update(flight, t / 1000);
  world.update(1 / 60, t / 1000, cam);
  world.render(cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.body.dataset.ready = '1';
