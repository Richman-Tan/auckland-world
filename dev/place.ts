/**
 * Dev-only: the plane on its way in to one stop, at one hour of the day, with the camera behind
 * it. These are the wide pictures that open each leg of the read-as-page view (the scenes in
 * src/content/stops.ts). Open it in a frame of the picture's size and capture:
 *
 *   dev/frame.html?bare&sizes=1440x600&src=/dev/place.html%3Fstop%3Dprojects%26time%3D8
 *
 *   ?stop=     which stop (its id)
 *   ?time=     the hour by the sun, or morning, afternoon, dusk, night
 *   ?bearing=  the way the plane is heading, degrees clockwise from north
 *   ?back= ?up= ?side=   where the plane is: metres short of the stop, above its ground, and to
 *              the right of the line through it
 *   ?bank=     how the plane leans, degrees
 *   ?cb= ?cu= ?cs= ?drop=   the camera: metres behind the plane, above it and to its right, and
 *              how far below the plane's height it looks
 */
import '../src/app/base.css';
import { placeStops } from '../src/app/placement';
import { content } from '../src/content/index';
import { createChaseCamera, createPlane } from '../src/flight/index';
import { chosenSolarHour, lookAtSolar } from '../src/shared/timeOfDay';
import { loadWorld } from '../src/world/index';

const params = new URLSearchParams(location.search);
const num = (key: string, fallback: number) => {
  const v = Number(params.get(key));
  return params.has(key) && Number.isFinite(v) ? v : fallback;
};

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const world = await loadWorld({ canvas, baseUrl: '/map/', quality: 'high' });
const stops = placeStops(content, world.meta, world.query.groundAt);
world.setStops(stops);
world.startDetail();
world.setLook(lookAtSolar(chosenSolarHour('afternoon', params.get('time'), new Date())));

const stop = stops.find((s) => s.id === params.get('stop')) ?? stops[0];
world.setActiveStop(stop.id);
const heading = (num('bearing', 0) * Math.PI) / 180 + world.meta.crs.trueNorthAngleRad;
const fx = Math.sin(heading);
const fz = -Math.cos(heading);
const rx = -fz;
const rz = fx;
const back = num('back', 520);
const side = num('side', 0);
const pos = { x: stop.x - fx * back + rx * side, y: stop.groundY + num('up', 170), z: stop.z - fz * back + rz * side };
const flight = { pos, heading, pitch: 0, bank: (num('bank', 0) * Math.PI) / 180, speed: 45, vy: 0, boost: 1, boosting: false };

const cam = createChaseCamera().camera;
const plane = createPlane(world.lighting);
world.add(plane.object);

function place() {
  world.resize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  const cb = num('cb', 62);
  const cs = num('cs', -26);
  cam.position.set(pos.x - fx * cb + rx * cs, pos.y + num('cu', 14), pos.z - fz * cb + rz * cs);
  cam.up.set(0, 1, 0);
  cam.lookAt(pos.x + fx * 160, pos.y - num('drop', 26), pos.z + fz * 160);
}
place();
addEventListener('resize', place);

function frame(t: number) {
  plane.update(flight, t / 1000);
  world.update(1 / 60, t / 1000, cam);
  world.render(cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.body.dataset.ready = '1';
