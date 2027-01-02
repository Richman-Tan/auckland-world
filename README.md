# auckland-world

[![CI](https://github.com/Richman-Tan/auckland-world/actions/workflows/ci.yml/badge.svg)](https://github.com/Richman-Tan/auckland-world/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Richman-Tan/auckland-world)](https://github.com/Richman-Tan/auckland-world/releases)

**Live at [richmantan.dev](https://richmantan.dev/).** Richman Tan's portfolio as a little flight over real central Auckland. Fly a pixel plane to the beacons for projects, work, study and the rest, land inside the Sky Tower, chat on the Harbour Bridge, or read it all as a plain page at [`/page/`](https://richmantan.dev/page/).

[![The title screen: the name as a logo over a low flight along Westhaven marina, a menu of three under it and the five stops in a row along the bottom](docs/screenshots/title.jpg)](https://richmantan.dev/)

The city is real: about 33,000 buildings from OpenStreetMap on terrain from LINZ's 1 m LiDAR survey, 7.2 by 8 km, packed into about 2.4 MB of map data (1.8 MB of it needed before the city is shown) and drawn at low resolution with dithered, toon-stepped shaders. There is no framework and no game engine, just TypeScript, [three.js](https://threejs.org/) and Vite. The title screen is interactive after 35 KB of gzipped JavaScript; three.js and the map load behind it.

Concept inspired by [dvlan.dev](https://dvlan.dev). All code, art and copy here are original.

## What you can do

- **Fly.** A small flight model with boost, a chase camera, a cockpit HUD with radar and compass, and collisions with every building, the Sky Tower and the Harbour Bridge.
- **Be shown how, once.** The first time you fly, three lines come up one at a time above the instruments: the keys that steer, the key for the map, and the key that jumps to the first stop. Each goes when you have done what it says.
- **Take the tour.** One button flies you to each of the five stops in turn on autopilot. Stops you have seen are remembered and ticked off. While it flies, one line above the instruments says where to, how far along and how long is left, and how to skip the rest or take the plane back. When you have seen all five and leave the last, a closing card thanks you, shows how far you flew, and offers the email and the CV.
- **Or jump.** Press J and a ring opens ahead of the plane in the stop's colour, with the stop itself in view through it; fly in, and two and a half seconds after the key you are there. From the map, from any briefing, or in the middle of a flight to skip the rest of it.
- **Read.** Each stop opens a paged briefing beside its landmark. Every stop, page and room has its own link, and the browser's Back button works.
- **Land.** At the Sky Tower you can walk around the Sky Deck, where screens play short clips of each project.
- **Talk.** The stop on the Harbour Bridge is a chat: scripted answers for the suggested questions, Claude for anything you type, grounded only in the site's own content.
- **Watch the city.** The light follows the real time of day in Auckland. At night the windows come on across the whole skyline, a few of them changing as you watch, and the Sky Tower is floodlit; at dusk the glass towers catch the sun. Ferries cross the harbour, and there is traffic on the motorways, the main streets and the bridge.
- **Wait well.** The title is on screen before any script runs, and while the map loads a blueprint of the skyline goes up with it.
- **Or skip all of it.** [`/page/`](https://richmantan.dev/page/) is the same content as one static page with no JavaScript, and it is where you land without WebGL.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/flying.jpg" alt="Flying over Victoria Quarter towards the city centre, the Sky Tower on the left, with the HUD showing speed, radar, heading and altitude"><br><sub>Over Victoria Quarter, heading into the city.</sub></td>
<td width="50%"><img src="docs/screenshots/briefing.jpg" alt="A project briefing docked on the right while the camera circles the Sky Tower"><br><sub>A briefing opens beside its landmark while the plane holds a circle.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/jump.jpg" alt="Over the motorway at Westhaven: a hand-drawn red ring hangs in the air ahead, the Sky Tower and the city towers are seen through it, and the plane is flying into it with its engine flaring"><br><sub>A jump: the ring to Projects opens over Westhaven, with the Sky Tower already in it.</sub></td>
<td><img src="docs/screenshots/arrival.jpg" alt="Arriving at Maungawhau: rings of green light spread over the summit from the beacon, a title card reads Off the clock, and the briefing is docked on the right"><br><sub>Arriving: the beacon flares, a card names the stop, and the panel slides in.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/marina.jpg" alt="Over St Marys Bay: the motorway with its lane markings, trees on the cliff, Westhaven marina full of boats and the Harbour Bridge beyond"><br><sub>St Marys Bay: a marked motorway, trees where LiDAR says they are, Westhaven's boats and the bridge.</sub></td>
<td><img src="docs/screenshots/suburb.jpg" alt="Over Arch Hill: street after street of houses with hip roofs, L-shaped ones with two ridges, street trees, cars on the road below and the Sky Tower on the skyline"><br><sub>Arch Hill: a roof on nearly every house, whatever its shape.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/port.jpg" alt="The container terminal: blue-grey cranes on the quay, some with booms raised, and blocks of coloured containers"><br><sub>The port, with its cranes where they really stand.</sub></td>
<td><img src="docs/screenshots/night-harbour.jpg" alt="Westhaven marina at night under the stars, with the Harbour Bridge floodlit along its length"><br><sub>The marina at night, the bridge floodlit behind it.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/night.jpg" alt="The city at night from low over the harbour off Princes Wharf: every tower lit floor by floor in warm and cool windows, bands of light round the tops of some, and all of it mirrored in the water as broken rows of light"><br><sub>Night, on the real Auckland clock or with <code>?time=night</code>.</sub></td>
<td><img src="docs/screenshots/dusk-chat.jpg" alt="The chat panel at dusk, with traffic crossing the Harbour Bridge"><br><sub>The chat on the Harbour Bridge at dusk, with traffic on the deck.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/sky-deck.jpg" alt="Inside the Sky Deck: the lift and a screen playing a project clip, sunset through the windows"><br><sub>Inside the Sky Deck. The windows look out on the same city.</sub></td>
<td><img src="docs/screenshots/map.jpg" alt="The destinations map: a list of the five stops with two ticked as seen, beside a map of central Auckland"><br><sub>The destinations map, with the stops already seen ticked off.</sub></td>
</tr>
</table>

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer and pitch | W A S D or arrows, or drag with the mouse | Left stick | Stick, bottom left |
| Boost | Shift | RT or RB | BOOST |
| Read or talk at a beacon | Space | A | READ, or the prompt |
| Land at the Sky Tower, use what you face | E | X | The prompt |
| Destinations map | Tab or M | Y | MAP |
| Pick a stop, then fly there | 1 to 5, then Enter | D-pad, then A | Tap it twice |
| Jump there instead, or skip a flight | J | LT | The Jump and Skip buttons |
| Page through a briefing | Left and right, or A and D | D-pad | Buttons |
| Next stop, from a briefing | N | LB | Button |
| Back | Esc | B | Buttons |
| Pause menu and settings | Esc while flying | Start | MENU |

The settings (graphics, time of day, sound, pitch direction, reduced motion) are in the pause menu. H shows the keys in flight, and a first-time visitor is shown the three that matter without asking (see the coach, below).

## Links and parameters

| Address | Opens |
|---|---|
| `/?stop=projects` | A stop's briefing. Stops: `projects`, `work`, `study`, `talk`, `offclock`. |
| `/?stop=projects&page=wie-academy` | One page of it. |
| `/?stop=projects&room=skydeck` | Inside the Sky Deck. |
| `/?time=dusk` | A time of day: `morning`, `afternoon`, `dusk`, `night`, or a solar hour such as `22`. |
| `/?quality=low` | The lighter map tier (`low` or `high`) for this visit. |
| `/?map=fake` | The synthetic test map instead of Auckland. |
| `/?debug` | `window.__aw`: state, teleports, frame statistics, and `bench()` for what a frame costs the graphics card. |

## Run it

```sh
nvm use               # Node 22
npm install
npm run dev           # http://localhost:5173
npm run typecheck     # src, scripts, api and the dev harnesses
npm test              # about 300 tests, a few seconds
npm run build         # typecheck, tests, then vite build (this is what Vercel runs)
npm run check:bundle  # after a build: the title page and /page/ load no three.js up front, and stay in budget
npm run cv:web -- ~/Documents/cv/cv.tex   # rebuild the public copy of the CV (needs LaTeX)
```

`npm run dev` has no chat API, so the chat is scripted locally. The built map is committed in `public/map/`, so nothing needs fetching to run the site. To rebuild it:

```sh
npm run map:fake   # the synthetic world in public/map-fake (no network)
npm run map        # fetch (cached in data/), build public/map, check
```

## Testing and deploying

GitHub Actions (`.github/workflows/ci.yml`) runs the typecheck, the tests, a build and the bundle check on every push to `master` and every pull request. The tests are plain Vitest in Node: the flight model, the autopilot flown headless to every stop on the real map, the state machine, routing, the content rules, the chat server and the map pipeline. There are no browser tests; the dev harnesses in `dev/*.html` are for looking at things by hand.

The Vercel project is connected to this repository: a push to `master` builds and deploys to production, and other branches and pull requests get preview deployments. Vercel builds with `npm run build`, so a type error or a failing test stops the deploy and the site stays on the last good build. `vercel --prod` from a clean checkout still works for a manual deploy.

Node is pinned to 22 in three places that must agree: `.nvmrc` (local, and what CI reads), and `engines` in `package.json` (what Vercel reads).

Set `ANTHROPIC_API_KEY` in the Vercel project for the AI chat; without it the chat stays scripted.

## How it works

`docs/PLAN.md` is the original design and milestones, kept as a record. This README describes the code as it is. `ATTRIBUTION.md` has the data licences.

### Layout

- `src/app/` state machine, contracts, stop placement, routing, progress, the flight log, the first-visit coach, settings, the frame-rate governor and the app loop (`app.ts`)
- `src/world/`, `src/render/` map loading, worker extrusion, low-res renderer, terrain, water, landmarks, beacons, ambient traffic
- `src/audio/` the synthesised sound, loaded on demand
- `src/flight/`, `src/input/` flight model, autopilot, the jump (`portalJump.ts` plans it, `portal.ts` draws its rings), orbit, proximity, chase camera, plane, keyboard, mouse, touch and gamepad
- `src/ui/` title, HUD, nav, briefing, chat, the arrival card, the tour's closing card, pause and error views
- `src/room/` the Sky Deck: layout and hotspots, walking, and the runtime (screens, signs, first-person camera); the room's mesh is `src/world/landmarks/skyDeck.ts`
- `src/chat/` bridge chat: scripted matching, the AI backend (`remote.ts`), the `/api/chat` handler and its system prompt
- `api/chat.ts` Vercel Node.js function for the AI chat; `api/_site.ts` is its generated prompt (`npm run chat:site`)
- `scripts/icon/build.ts` the site icon (the little red plane from the side on a teal tile, drawn by hand on a 16 x 16 grid in `src/content/planeArt.ts`); `npm run icon` rewrites `public/favicon.svg` and the two PNGs
- `src/content/` everything the site says (one source for the 3D view, `/page/` and the chat prompt), and `rules.ts`, what it never says
- `src/shared/` binary map formats, collision, the Harbour Bridge's shape (`bridge.ts`, read by its model, its colliders and its traffic alike), palette, time of day, detail ladder and ambient paths (pure; shared by the pipeline, the runtime and the tests)
- `scripts/` map pipeline (fetch, build, check), the synthetic map generator, and the public CV build (`scripts/cv/`)
- `dev/*.html` dev-only harnesses for the world, flight, UI and the social card (`dev/og.html`), and `dev/frame.html`, which shows the site in frames of any size (phone shapes side by side, or one bare frame to capture a picture from)

### First paint, loading and the reveal

The title screen is in `index.html` itself. The build prerenders it from the content (`titleHtml` in `src/ui/views/titleHtml.ts`, written in by `scripts/vite/pagePrerender.ts`), so the name, the pitch and every button are painted from the first response, with no script. When the script arrives it takes over those same elements (`src/ui/views/title.ts`) rather than drawing new ones, and the buttons, dim until then, light up in turn. "Read it as a page" is a plain link and works from the start.

It is laid out as a game's title screen: the name as a logo in the middle, a menu of three under it (fly, take the tour, read it as a page), the five stops as a row along the bottom, and nothing in a box. The arrow keys move through the menu and along the stops (`menuMove` in `title.ts`), and Enter starts whatever the cursor is on. All of it is set in the two pixel faces, each with a one-pixel ink outline so it stays readable over a bright city (`src/ui/styles/title.css`).

Behind it the plane flies itself: a twelve-kilometre loop round the city, low along the waterfront and over the suburbs (`src/shared/attract.ts`), with the camera behind and to one side so the plane sits clear of the menu, or straight behind and higher on a tall screen. The loop is checked against the ground, every building and every landmark before it is used, for the plane and for the camera's own track, and a test flies the whole of it on the real map; if it ever fails that check, the camera circles the Sky Tower instead. Pressing Fly hands you the plane where it is, and the camera swings in behind it.

- **No jump.** The two typefaces are preloaded, and the display face waits rather than showing the name in a stand-in. A few lines in the head set the pixel scale before the first paint, by the same rule the renderer uses later (`src/shared/pixelScale.ts`; a test holds the two together).
- **Loading.** Behind the title is the boot scene (`src/ui/boot/`): a blueprint of the skyline on a small 2D canvas that goes up as the map arrives, with the Sky Tower as the gauge. Its mast is finished when the load is. The loader under the menu gives the stage in words, a percentage and the megabytes. The download reports real bytes and takes most of the bar; building the geometry and compiling the shaders report nothing of their own, so the bar holds at a mark for each instead of pretending to move (`src/ui/loadStage.ts`).
- **The reveal.** Once the live city has really been drawn, the blueprint dissolves away from the Sky Tower outwards in an ordered dither, and the title camera eases in from high and wide onto the plane. With reduced motion it is a cut, and the plane and the camera hold still.
- **Never a gate.** Every button works while the map loads: flying early goes to the loading view over the same scene. A link straight to a stop skips the title from the first paint. If the map fails, the loader says so and points at the page version.

<img src="docs/screenshots/loading.jpg" alt="The title screen while the map loads: a blueprint skyline along the bottom with the Sky Tower part built on the right, and under the menu a loader reading Building the city 86%" width="720">

Beside the place name the title shows the time in Auckland and the part of the day, because that is what the city is lit for; it hides when a fixed time of day is chosen.

### Tour, progress and links

- **Tour.** "Take the tour" on the title screen loads the world and flies to the first stop on autopilot. Every briefing and the chat then offer "Next stop" (N in a briefing), which flies to the next stop not yet seen, in `TOUR_ORDER` (`src/app/progress.ts`), ending at the chat.
- **Pacing** (`src/app/pacing.ts`). The flight is simulated in fixed ticks of a sixtieth of a second and drawn whenever the screen asks, so each frame draws the plane part way between the last two ticks. The autopilot shortens a crossing by running time faster (from three times up to ten, in proportion to the distance left), and the blend runs across the whole of a warped tick: without that the plane stood still on every frame that no tick fell in and jumped on the next, which was a stutter on more than a quarter of the frames. The warp builds and eases by a share of itself each second instead of changing gear, a part-warp is cut into equal steps, and the autopilot does not use the boost (its reserve gives a second in four, which sped up is the plane surging twice a second). Tests fly it at 50, 60, 120 and 144 Hz, on time and not.
- **Progress.** Opening a stop's briefing, chat or room marks it seen. The set is kept in `localStorage` (`aw:progress:v1`) and shown as ticks on the title and the destinations map; the site works the same with storage blocked.
- **One strip on autopilot** (`setTransit` in `src/ui/hud/hud.ts`). A flight on autopilot used to be announced in three places at once: a chip under the compass, a striped tape across the middle of the view with a "×8.6" nobody explained, and a prompt above the instruments; with the compass and the instruments' own line, the stop was named five times. It is now one line above the instruments, in the coach's place: the stop, the route as a dotted line with the part flown filled in, the time left, J to skip and "or steer to take over". The pace is said in words ("fast forward"), held for a moment after it ends so it cannot flash, and the strip is as wide as its longest wording so it never changes size. On a phone it is one short row with the skip as a button, and on a phone on its side it goes under the compass, since there is no room between the plane and the instruments. The arrow that points at a stop off screen is hidden for the flight. The time left is reckoned from how the rest will be flown (`flightSeconds`, `cruiseSeconds` and `settleSeconds` in `src/flight/autopilot.ts`): what is left of the climb and the descent at twice the pace, the cruise at a pace that falls with the distance left (which sums to a logarithm), a turn towards the stop in real time, and a spiral up or down on the stop's circle when the way there is too short to reach its height. Before, it was the distance left at the pace of the moment, which said 40 seconds during the climb and 5 a moment later. Over 70 flights on the real map, what it says is within half a second of what the flight then takes for half of them and within 1.3 s for nine in ten; the worst, a short hop to the Sky Tower's stop 300 m up, is 6.5 s out on a 21 s flight. The route's line is measured to the stop's circle, where the flight ends, so it fills.
- **The end of the tour** (`src/ui/views/finale.ts`, the `finale` state in `src/app/fsm.ts`). The tour used to end by not offering a next stop: the fifth stop looked like the other four, and closing it put the visitor back in the air with nothing said. A review by use called it a tour with no end. Now, the first time a visitor leaves a stop for free flight with all five seen (closing a briefing or the chat, or walking out of the room), a closing card comes up across the foot of the view while the plane goes on circling that stop above it: "Thanks for flying", the five stops' icons landing one at a time in the order of the tour, how far and how long the visitor flew, and one main thing to do next, "Email me", with the CV, "Keep flying" (Esc) and the plain page beside it. It is shown once (`ended` beside the visited stops in `aw:progress:v1`), so someone who had seen every stop before the card existed is shown it the next time they close one. Going on to another stop instead of closing does not lead to it, so "Next stop" is never interrupted. The figures come from a flight log (`src/app/flightLog.ts`, kept in `aw:log:v1`): the ground covered in flight, by hand or on autopilot, counted at the simulation's pace so the fast forward's kilometres count, and the visitor's own seconds in the air. A jump covers ground without flying it and is not counted, nor is the time spent circling a stop while reading; under a kilometre or twenty seconds the line is left out, since the visitor jumped or followed links. On a phone the stops' names give way to their icons and the buttons stack.
- **The coach** (`src/app/coach.ts`). "Fly over Auckland" is the first button on the title screen, and a review by use found that whoever pressed it saw a plane, a city and no word about the keys, the map or the jump until they happened on a beacon: 20 to 37 seconds to the first thing to read. Now three lines come up in free flight, one at a time, in the place the prompt at a beacon takes and never with it: W A S D drawn as keys, which light as they are held; Tab for the map; and J, "jump straight to the first stop", naming it. A line goes when the visitor has done what it says (a second of steering; the map opened; a jump), marked done for a moment, and only then does the next come. One that is ignored gives up after 14 seconds on screen (24 for steering), and the clock only runs in free flight, so a briefing or a flight on autopilot does not use it up. Whoever is already steering when they take off is never told how, and a stop reached some other way is not offered again. The map and jump lines are buttons as well, and while the jump line is up J is that jump, in one press (otherwise J opens the map on the next stop, and a second press goes). On a touch screen there are two lines, in its own words: the stick, and the MAP button, whose map offers the jump. What has been said is kept in `localStorage` (`aw:coach:v1`), so it is said once per visitor; with storage blocked it is said once per visit. The logic is a pure module with its own tests; the HUD only draws what it is handed.
- **Links.** The address follows what is open (`src/app/route.ts`). Moving to another stop adds a history entry and a page turn rewrites the current one, so the browser's Back and Forward walk the visit a stop at a time (cutting to the stop rather than flying). A flight or a jump carries its stop's address from the moment it sets out, so Back in the middle of one leads to where it set out from and Forward still leads on to the stop; a flight given up on the way hands its entry back to plain flying. "Copy link" in a briefing copies the address, and without WebGL the same link leads to that spot on `/page/`.

### The jump, and arriving

Flying to a stop takes ten to twenty seconds, which is the point of the site the first time and a wait the fifth. So there is a second way to travel.

- **The jump** (`src/flight/portalJump.ts`). A ring opens ahead of the plane, and through it is the stop it leads to. The plane gathers speed into it and comes out of a second ring beside the stop, where it sheds its speed along a straight run that ends on the stop's holding circle, already heading round it. It takes two and a half seconds wherever the stop is. None of it is simulated: the whole thing is arithmetic on a plan made once at the start (`planJump`), and `jumpAt(plan, t)` says where the plane is drawn and how far open each ring is at any moment, so the plane is on rails from the first frame to the last and the flight model is handed it back at the end at the speed and heading it would have had if it had flown there. The rails are planned to clear everything beneath them by 40 m, and the tests run every frame of two hundred jumps over the real map to see that the plane is never drawn in a hillside or a building.
- **One doorway.** The two rings are treated as one opening between two places: whatever is some way in front of the near ring, facing some way, is the same way in front of the far one (`carry`). The view through the near ring is the scene drawn a second time, from where the camera would be if it were already through (`renderView` in `src/render/worldScene.ts`, into a picture the ring's shader shows). While the ring is small on the screen that second camera looks at the stop, so a ring two kilometres from the Sky Tower has the Sky Tower in it; as the ring grows it turns to exactly what the camera will see, pixel for pixel. So nothing has to hide the crossing: when the camera reaches the ring it and the plane are carried to the same place at the far one, and the picture does not change. The plane goes first and is drawn in the far view from the moment it is through.
- **From anywhere.** J (or LT, or the buttons) jumps to the stop picked on the map; from a briefing, a page in the Sky Deck or the chat (when nothing is being typed) it jumps to the next stop of the tour; and during a flight on autopilot it skips the rest of that flight. A jump out of a time-warped cruise starts at the pace the city was already going past at, not at the plane's airspeed, and its rings open larger and further off to suit. The flight is still the default: "Take the tour", "Fly me there" and "Next stop" all fly.
- **The rings** are one square and one draw call each (`createPortalMaterial` in `src/render/materials.ts`), drawn as if by hand: never quite round, redrawn a few times a second the way a held line wavers, in the stop's colour with a light line inside and a dark one outside, a halo of dither and flecks flying off. Hard pixels throughout, like everything else here. The second drawing of the scene costs about as much as the first and lasts for the second and a bit that the near ring is open (ten times a second while the ring is small, every frame once it is large). three.js counts a drawing into a picture as a different program of each shader, so those are compiled in the background with the city's own and used once during loading; without that the first jump stopped for a tenth of a second.
- **Arriving**, by jump or by flight: the stop's beacon flares (its column brightens, two waves run out across the ground from it, the icon doubles for a beat); a card across the free part of the view names the place and the stop, with a pip for each stop of the tour filled in as they are seen; and the panel slides in from its edge with its contents arriving as it does. The card opens from its middle with the name already on it, and closes the same way. A page's headline figures are set large under its title.
- **Reduced motion**: no rings. A jump cuts to the stop through black, as a flight does.

### A living city

- **Time of day** (`src/shared/timeOfDay.ts`). The sky, the three steps of light, fog, water, window lights and stars all come from one `Look`, blended between keyframes on a solar clock where 6 is sunrise, 12 noon and 18 sunset. On Auto the real wall-clock time in Auckland is mapped onto that clock using the day's sunrise and sunset, so it is light at 8 pm in December and dark by 6 in June. The settings can pin Morning, Afternoon, Dusk or Night, and `?time=` takes a solar hour or one of those names. Afternoon is the look the site was first drawn in, and a test holds it to those colours.
- **The city glows at night** (`src/world/cityGlow.ts`, `cityGlow` in the sky's shader). The haze over a city is lit from below, so the night sky is not the same dark all the way round: there is a warm dome on the horizon where the towers are, which shows where town is from anywhere on the map and puts the skyline in silhouette from the suburbs. In among the towers it is all around and low, and overhead stays dark and keeps its stars; the faint ones near the glow are drowned by it, and clouds passing over the city are lit from beneath. Where it goes is found from the buildings: the middle of everything 40 m or taller, each counted by its volume, taken twice so that a tower standing far from the rest does not pull it off. On the real map that is 109 m from the corner of Queen and Victoria Streets. It is a few lines in the sky's shader and is on at every tier.
- **At night** about four in ten of a tower's windows are lit (more in some buildings than others), the Sky Tower's pod and mast are floodlit (faces marked with `ALPHA_FLOOD` or `ALPHA_WINDOW` in `src/world/landmarks/builder.ts`), the Sky Deck is lit from inside, and traffic shows head and tail lights.
- **Ambient traffic** (`src/world/ambient.ts`, paths in `src/shared/ambientPaths.ts`): ferries on the Devonport and Bayswater runs, a boat that passes under the Harbour Bridge's main span, and cars on the bridge keeping left. Two instanced meshes, so two draw calls. A ferry route is only used if every point along it is over water on the loaded map, which is why the synthetic map gets no boats sailing over land. None of it can be hit.
- **Traffic on the roads** (`src/world/traffic.ts`): about 4,800 cars on the motorways, their ramps and the main streets, keeping left. See below.
- **Sound** (`src/audio/index.ts`) is off until switched on, from the HUD or the settings. It is synthesised with Web Audio (an engine note and wind that follow the airspeed, a room hum on the Sky Deck, a few short cues), so there are no audio files; the module is its own chunk, fetched on first use.
- `dev/world.html?map=real&view=bridge&time=18` previews any hour; `[` and `]` scrub half an hour at a time.

### Roads, and detail that loads after the city

From the air the roads are paint in the ground image, at three metres a pixel. Near the plane they are geometry: every road and railway within about 700 m is a ribbon lying on the terrain, and its material (`createRibbonMaterial`) paints the seal with its patches, kerbs and jointed footpaths, edge lines, centre lines and lane dashes, rail with its sleepers, and at night the pools of light under the lamps of main roads. Lanes come from OpenStreetMap where recorded and from the road's class where not (`src/shared/roads.ts`).

- **The data** is `roads.bin.gz` (118 KB: 10,430 ways, 807 km), written by the `roads` stage of the pipeline from the same roads the ground image paints. The roadway on the Harbour Bridge is left out; its deck is modelled on its own.
- **It loads after the first view.** `WorldScene.startDetail()` is called once the city has been drawn. The file is fetched then, turned into ribbons in the worker (`src/world/buildDetail.ts`, `ribbons.ts`), compiled, and faded in. Nothing in it is required: without it, or for a visitor whose browser asks to save data, the city is simply as it was. `npm run map:check` holds the first-view download to 1.8 MB whatever is added later.
- **Only what is near is drawn.** The ribbons are grouped by 500 m tile; the tiles around the camera (`src/world/nearSet.ts`, with some slack so a boundary does not flicker) have their triangles copied to the front of one index buffer, so the whole network is one draw call and about ten thousand triangles.
- **On the ground.** Ribbons take their height from the terrain mesh as drawn, triangle by triangle (`sampleTerrainMesh`), not from the smoother grid behind it, and bigger roads sit a few centimetres above smaller ones so junctions sort themselves by depth.
- **No sparkle.** A painted line is drawn by how much of a pixel it covers and is dropped once a pixel is wider than a marking can survive; every repeating pattern fades to its average first.

The detail ladder (`src/shared/detail.ts`) carries two more numbers for all of this, `near` (how far the close-up detail reaches) and `props` (how many small things are drawn). The low tier starts with a shorter reach and no service lanes; the last rung turns close-up detail off.

### Traffic

<img src="docs/screenshots/traffic.jpg" alt="Flying along the motorway at St Marys Bay: cars in their lanes on both carriageways, the marina on the left and the city ahead" width="720">

Cars drive the motorways, their ramps and the main streets (tertiary roads and up), from the same `roads.bin` the ribbons are drawn from. No new data, one more draw call.

- **Roads are joined up first.** The map's roads come as about 2,650 short ways that carry traffic. `roadChains` joins them end to end into 648 chains wherever a road of the same class carries more or less straight on (at a fork, the straighter branch), so a car drives a whole carriageway, 5.5 km at the longest, rather than vanishing every few hundred metres. A two-way road may be taken in either direction; a one-way never backwards.
- **Lanes.** Each chain gives a line of stations for every traffic lane, midway between the lane lines the ribbon paints (`laneAcross`), at the ribbon's own height from kerb to kerb, so cars sit on the road even where it is cut into a slope. On a two-way road the lanes left of the centre line run with the chain and the ones right of it run back: New Zealand drives on the left. Where a road widens, the extra lane starts there. 513 km of lanes in all.
- **Cars are not simulated.** Each has a place along its lane at time zero, and every car in a lane goes at that lane's speed (about 90 km/h on the motorway, 45 on a main street, a little different in each lane), so they never catch each other and where a car is at any moment is one multiplication (`placeTraffic`). Gaps average 62 m a lane on the motorway and up to 170 m on a tertiary street, and no car is ever closer than two fifths of that to the one in front. At a lane's end a car shrinks away, and the next grows in at the start.
- **Only the near ones are drawn**: those within 700 m, which is as far as the road ribbons go, as one instanced mesh of the bridge's car model (one in six stretched into a van), with room for 720. The motorway junction, the busiest place on the map, has about 560 in reach, and nowhere has more than about 620. The detail ladder thins them by rank, so the same cars stay as there get to be fewer, and the last rung turns them off.
- **At night** they have headlights and tail lights, like the cars on the bridge.
- **Tests** (`tests/traffic.test.ts`) hold the joining rules, the side of the road, the spacing, that a lane lies on the ribbon drawn for it, and that there is room to draw every car in reach anywhere on the real map. Placing a frame's cars takes about a tenth of a millisecond at the junction. Like the ferries, none of it can be hit.

### The ground up close

The ground image says what colour the land is, at three metres a pixel. That is right from the air and a field of flat squares from fifty metres up, so within about 420 m of the plane the terrain is drawn from what the land *is* instead.

- **The data** is `land.bin.gz` (271 KB), written by the `land` stage: a grid of 6 m cells, each with a class (plain land, residential, commercial, industrial, car park, park, pitch, wood, scrub, sand, rock, water; `src/shared/land.ts`) and a tree-canopy class. Classes come from the same OpenStreetMap areas, painted in the same order, as the ground image, so the two agree. It loads after the first view, with the roads.
- **Canopy is measured, not guessed.** A cell is canopy where LiDAR's surface stands three metres or more above its ground, away from buildings, carriageways and the sea, and is as rough as foliage: a roof or a stack of containers is high but flat. The thresholds were set from the map itself (nine in ten high cells in mapped woodland are rough over 70% of their area; the container terminal is spread evenly from 0 to 100%), and the result covers 17.8% of the land, close to the 18% that Auckland Council's urban forest surveys report. `npm run map:check` holds it there, and checks that the Domain is green and the container terminal is not.
- **Drawing it** (`src/render/groundChunks.ts`). The class at a pixel is voted between the four nearest cells from a position that wanders a metre or two (`voteClass`, with a tested copy in `shared/land.ts`), so a park's edge is a soft line and not a staircase. Each class is painted in the ground image's colour for it and broken up the way that kind of land is: tufts in grass, mown stripes on a pitch, plots of lawn and paving in a suburb, bays and parked cars in a car park, slabs in paving, grain in sand. Canopy is a dark, leafy patch with a sunlit edge and a shadow on the ground beyond it.
- **No seam.** Every pattern varies around the class's own colour, and the hill shading baked into the image is recomputed from the same light, so near and far agree where they meet, behind a dithered edge. Beyond it, canopy tints the painted ground in three dithered steps, which is what makes the suburbs as green from a distance as they really are.
- **The shoreline.** Near the plane the land ends where the image's edge falls *between* its pixels. The sea reads the same edge from the image's smaller copies, which the sampler smooths, so the foam and the pale shallows follow the shore in bands rather than in three-metre blocks, and a jetty a few metres wide raises no surf.
- **The harbour mirrors the city** (`src/world/skyline.ts`, and `skylineHit` in the water's shader). Pale shapes under the buildings by day, and their lit windows by night. There is no second drawing of the scene upside down, which would double the work of every frame. The worker makes a picture from the collision grid instead: the top of whatever stands on each 6 m square, above the water, and how much of that is building, with five coarser copies beside it in which each square holds the highest of the four beneath. For each pixel of water the shader follows the ray that bounces off it through that picture, crossing open water 192 m at a step and looking closely only where something stands in the way, and what it meets is drawn: a window lit or dark by where on the wall the ray landed, or the glow of as many as would be lit once a window is smaller than a pixel. The image is broken the way ripples break one: each row of the screen looks slightly to one side, swaying slowly, and loses stretches that drift along it. Nothing in it is rolled afresh from frame to frame. It costs about 0.2 ms a frame over open harbour on a laptop, and is left out on the lowest tier, along with the picture (4.8 MB).
- **How it arrives.** The terrain starts with a material that knows only the image, as before. When `land.bin` has loaded, a second material is compiled off-screen and swapped in, and fades up; nothing about it can delay the first view.

### Landmarks

Five places are modelled by hand instead of being left as plain boxes: Auckland Museum, Eden Park, the Wynyard silos, the Wynyard Crossing footbridge and the port's container cranes. As with the Harbour Bridge, each is built from what the map measures of it, not from numbers typed in. The `landmarks` stage finds them in OpenStreetMap by name or kind and reads their sizes and heights from LiDAR into `meta.json`:

- **Auckland Museum**: its outline's rectangle, the height of its roof and of its dome. Drawn as the stone block with its rounded southern end, the portico of columns on the north front, the hall behind it and the copper dome over the atrium; floodlit at night.
- **Eden Park**: its four stands, each with its own measured height, and the pitch between the two long ones. Tiers of seats step up and back from mown turf, the two big stands carry their pale roofs, and a floodlight tower stands beyond each corner of the pitch.
- **The Wynyard silos**: seven cylinders (Silo 7 and the six-pack), each at its mapped place and measured height. **Wynyard Crossing**: the footbridge end to end, with the masts and stays of its two lifting spans.
- **The cranes are where LiDAR saw them.** Anything standing more than 40 m over the container terminal's quays is a crane: seven of them, three on the north quay and four on the west. Which way a boom points is the long axis of what was seen, from the part over land towards the part over water; one that reaches very high (over 95 m) is drawn with its boom raised, as they are parked, and a lower one with it down over the water.
- **Containers**: about 730 stacks in the terminal's yard, in blocks of rows along its longest quay, clear of the quays themselves and of every building (`containerStacks`). One instanced draw call.

`src/shared/landmarkSites.ts` holds their shapes, and three things read it: the plain buildings standing on a site are left out of the mesh and the collision grid; `src/world/landmarks/sites.ts` draws all five as one mesh of about 3,500 triangles; and `landmarkColliders` makes every part of them solid, with the container stacks put into the collision grid like buildings. A test flies a point into the top of each and just over it.

### The harbour

The ground image paints a marina pier as a few specks of land, which is all three metres a pixel can do. `harbour.bin.gz` (24 KB, from the `harbour` stage) keeps the real outlines of the 297 piers OpenStreetMap maps here, and the berths along them.

- **Berths are found in the outlines** (`src/shared/harbour.ts`). A marina pier is drawn as a walkway with a comb of fingers; a finger shows in the outline as a short edge between two long ones running back the other way, and a boat lies along each side of it. That finds 2,358 berths. The pipeline keeps a boat only where it would float (over the sea, on no pier, touching no boat already placed), and leaves about one berth in six empty, which leaves 1,594 boats, more than half of them at Westhaven. `npm run map:check` holds every boat afloat and apart.
- **Piers** are raised into low decks with a skirt to the water, pontoons lower than piers on piles, as one mesh of about 23,000 triangles. The terrain no longer draws slivers of land a few metres wide, so the specks the piers used to be are gone.
- **Boats** are yachts and launches, each drawn to its berth's length with its own hull paint, instanced like the trees: the nearest 800 within a kilometre, two draw calls. Nobody is aboard, so they are dark at night. A test keeps the ferries and the bridge cruise at least ten metres clear of every one.

### Trees

The map does not list trees; it says where the canopy is (`land.bin`, above). Trees are stood in those cells by rule when the detail loads (`scatterTrees` in `src/world/trees.ts`, 35 ms in the worker): the same 70,550 trees every visit, because every choice is a hash of the cell. A tall canopy gets fewer and bigger trees, a low one more and smaller, each as tall as the LiDAR says the canopy there is.

- **Three kinds**, each a trunk and a chunky crown of 26 to 30 triangles: round-crowned broadleaves everywhere, Norfolk pines here and there where the canopy is tall, and pohutukawa, mostly within 70 m of the sea.
- **Pohutukawa flower for Christmas.** `pohutukawaBloom(date)` goes by the date in Auckland: the first crimson shows in the last week of November, they are at their height from the second week of December into the new year, and it is gone by the end of January.
- **Only the nearest are drawn**: up to 1,600 within 340 m, as three instanced meshes (three draw calls, at most about 42,000 triangles in the densest bush). They are grouped by 150 m tile, and the instance buffers are refilled, nearest tile first, when the set of near tiles changes or the plane has moved 45 m. Further out, the canopy is the dark, leafy patch on the ground it always was, which is also what reads as each tree's shadow up close.
- The detail ladder's `props` number thins them out and its last rung removes them.

### Buildings up close

The map gives each building a footprint, a base, a top and one byte of style (wall and roof colour, which also says whether it is a house, a shop, a tower or a shed). Everything else is worked out when the page loads, so none of this added a byte to the download.

- **Roofs** (`src/shared/roofs.ts`). A house whose footprint is close to a rectangle gets a hip roof or a gable: the ridge runs along the long side at the height the map records as the building's top, and the walls stop lower, at the eaves. 12,515 of the real map's houses qualify (10,282 hipped, 2,233 gabled). Because nothing is taller than the map says, collision needs no knowledge of roofs. High tier only.
- **Roofs for every other shape** (`roofShell`). An L, a T, a house with a porch or a bay gets a roof folded in from every wall at one pitch, which is what a builder's hip roof over that plan is: on an L, two ridges of different heights joined by a valley. It is found by moving all the walls inwards together. When a wall shortens to nothing (the end of a wing closing to its ridge) what is left is tidied and carried on; when a corner that points indoors reaches the wall opposite (a wing meeting the body it grows from) the outline is cut in two there and each piece carries on alone. Real footprints are crooked, a quarter of a metre off square, so corners that have all but met count as met and a sliver too thin to matter is closed off. A roof corner is only made where one of those things happens, so each wall's plane is a short fan of triangles: a rectangle comes out as the six triangles of a hip roof, and the average roof is about two dozen. About 13,800 more houses get one, 95% of them coming to a ridge everywhere and the rest keeping a small flat top; every roof is checked to cover its footprint, seen from above, to within 3%, or the house keeps its flat roof. That leaves about 3,900 of these buildings flat: the 2,700 that stand over 11 m, and about 1,200 too low, too narrow or too awkward for a roof to be worth it.
- **Plant rooms.** 127 towers carry one: a dark box a third of the roof's size. It is the one thing that adds height, so the collision grid is told (`plantRoom` is called by both the mesh and the grid, and a test holds them together).
- **Walls and roofs** are drawn by the building shader (`createBuildingMaterial`) from four numbers every vertex of a building carries: its style and its own seed, its height, where its base is and where its eaves are. Within 500 m a house has weatherboards, a window in most bays of each floor and a front door; a shop has a glazed front between piers under an awning; a shed has ribbed cladding and roller doors; iron roofs have ribs and a ridge cap, tiled ones their courses, flat ones the odd unit and skylight. At night about half a house's windows are lit, and from further off than its detail is drawn the same windows still are.
- **Towers, at any distance** (`tower` in the same shader). Far buildings used to be one flat colour each, so the skyline across the harbour was a row of blank slabs, and at night a row of grey ones. A building over 12 m is now faced with what its colour says it is made of: a curtain wall of tinted glass that takes more of the sky the higher it goes, ribbons of window between bands of concrete, or a window to each bay, at a bay width and floor height of its own. Its floors are counted from its own ground floor, with a lobby at the bottom and a plain parapet at the top. The windows are drawn at whatever scale a pixel can hold: the pitch doubles with distance, along the wall and up it separately, and a block of windows is lit if the window at its corner is, so the lights seen from across the harbour are the ones found on flying up to them.
- **Lights.** Warm mostly, cool in offices, no two quite as bright. One window in twelve changes its mind every ten seconds or so; here and there an office floor is on from end to end; some of the tallest carry a band of light round the top and a red lamp winking on the roof. When the sun is low, the glass that faces it catches it. Every wall darkens a little towards the ground, and at night the street's light climbs it.
- **Without glitter.** A window two pixels across drawn with hard edges flickers as the camera moves, because each pixel is wholly one window or wholly the next. Past the point where a window is a few pixels, a pixel takes its share of what it lies across: of the frame and the glass (`cover`), and of the two or four windows it straddles (`lampIn`). Measured on two frames a sixtieth of a second apart over the city at night, the lit skyline now changes about as much from frame to frame as the blank one did.
- **One wall, one building** (`src/world/wallLayers.ts`). The map has buildings that stand in one another: a tower and the podium it rises from, drawn as two outlines with an edge in common. Their walls along that edge are in the same place facing the same way, so the graphics card cannot tell which is nearer and draws them in turns, pixel by pixel and frame by frame. While every building looked alike that did not show; once each had windows and lights of its own it showed as a flicker at the foot of towers. When the city is built, every wall is compared with its neighbours (60 ms for 33,000 buildings), and of two buildings with walls within 30 cm of one line the taller is put a layer above the other: 62 buildings in all, three layers at most. The shader draws a building nearer the eye along the line of sight for each layer it has, which moves nothing on the screen, by 40 cm and by a little more than the depth buffer's grain at that distance.
- **Windows that hold still.** Where a pixel is along a wall used to be worked out from the wall's direction, which is only known per pixel and slightly wrong; multiplied by a position thousands of metres from the map's origin, that scattered every window edge on a near wall. It now uses whichever of east or south the wall runs closer to, which is exact.
- **From far away** a pitched roof is lit as if it were flat, so a distant suburb is roofs of one colour each rather than a field of two-tone specks. And beyond about a kilometre it *is* flat: every chunk of buildings has a far version in which each pitched roof is replaced by a flat one at its eaves, in the same index buffer as the near one (roofs first, then everything else, then the stand-ins), so the scene swaps between them by choosing a range (`ROOF_LOD`, `farIndices`). At that distance the roof's rise is under a pixel. Without it the new roofs took the worst views to 734,000 triangles; with it, 678,000.

### The Harbour Bridge

One description (`src/shared/bridge.ts`) is read by the model, the colliders, the traffic and the road layer, so what is drawn, what can be hit and where the cars drive cannot drift apart. It is built from two things measured in the map pipeline along the bridge's line: the height of the road and of the steel above it, from LiDAR's surface, and the ground beneath, from LiDAR's bare earth.

- **The structure is found, not placed by hand.** The steel bridge is the stretch over the water under the crest, shore to shore and a little inland while there is room for a truss: 1,010 m on the real map, against the real bridge's 1,020. Its two main piers stand half a navigation span (244 m) either side of the middle of the arch, and the rest are spaced evenly under the southern approach, which gives six, all in the water, as there are. The truss hangs under the road, 8 m deep along the approaches and 16 m at the main piers, arching up to 3 m at the crown; that leaves 43 m under the middle of the navigation span, which is the clearance shipping is given. Beyond each shore the road is a viaduct on rows of columns, placed wherever the deck is far enough off the ground to need them (the long one runs north over Stokes Point).
- **The model** (`src/world/landmarks/harbourBridge.ts`, about 15,000 triangles in one draw call): the road slab with parapets, a median barrier and the kerbs the truss stands on; the truss below the road and the arch above it, at the measured height; haunched box girders for the clip-ons; piers of two tapered legs with a beam across their tops and brackets under the clip-ons; the viaducts' columns. Lamp posts and the two flags on the crown are a second small mesh, drawn only within 900 m.
- **Eight lanes.** The road layer paints them on three strips laid on the deck (`bridgeStrips` in `src/world/ribbons.ts`): the four original lanes between the trusses and two on each clip-on. The traffic drives down the middle of those lanes (`BRIDGE_LANES`), and a test holds every car clear of the truss, the median barrier and the parapet.
- **At night** the parapets and the top of the arch are floodlit, the lamps and their pools of light come on, and a red light blinks on the crown.
- **What you see is what you hit.** The deck's colliders reach down to the underside of the truss, each pier has one for its legs and one for its cap, and each row of columns has its own. You can still fly under any span.

### The plane

One mesh of about ninety coloured boxes (`src/flight/plane.ts`), and one draw call. Each box says which part it belongs to and where that part hinges, and the plane's material (`createPlaneMaterial` in `src/render/materials.ts`) moves the ailerons, elevator, rudder, propeller and boost flame from that in the vertex stage. It is lit by the same sun or moon as the city, with a little light of its own so it never sinks into the night, and carries nav lights, a strobe and a landing light. The registration on the wing is `ZK`, New Zealand's prefix, and the pilot's initials.

- **Control surfaces** follow what the flight model just did rather than the keys: the change in bank, pitch and heading since the last frame (`surfaceDeflections` in `src/flight/planeMotion.ts`), clamped so an autopilot time-warp holds them at full travel instead of thrashing.
- **The shadow** is not a shape on the ground. The plane writes its position and axes into the uniforms every material shares, and one function in the shared shader code (`planeShadow`) darkens whatever lies along the light from it, so it falls correctly on roofs, the bridge deck and the water. The light it is cast from is the sun's or moon's bearing but never lower than 65 degrees (`shadowDirection`), so it stays under the plane and says how high you are. From the chase view it shows mostly on low passes and in the orbit around a stop.

### Settings and performance

- **Settings** live in the pause menu (Esc) and are kept in `localStorage` (`aw:settings:v1`, `src/app/settings.ts`): graphics (Auto, Sharp, Fast), time of day, sound, which way W or stick-up pitches, and reduced motion.
- **Two kinds of quality.** The tier (`high` or `low`) decides what is loaded: the ground texture, and whether small buildings are built. It is picked once per visit from `?quality=`, else a pinned graphics setting, else the device (touch or four cores and under means low). Detail is adjusted while running, on a ladder in `src/shared/detail.ts`: first a shorter draw distance, then coarser 3D pixels. The HUD keeps its size throughout, because only the canvas changes scale.
- **The governor** (`src/app/governor.ts`) drives that ladder when graphics is Auto. It steps down after about three seconds under 45 fps, tries stepping back up after twelve clean seconds, settles on the lower level if that brings the stutter back, and gives the detail back entirely if lowering it made frames no faster (a 30 Hz power-saving mode, say). `window.__aw.info().detail` shows the level.
- **Budgets.** At most 60 draw calls and 700,000 triangles in view (today about 52 and 678,000 in the worst of 140 views sampled across the map, looking over Kingsland and Grey Lynn; terrain that lies wholly under the sea is not drawn), a 250 KB gzip ceiling on the title page's JavaScript with no three.js in it, and 3 MB of map data. `npm run check:bundle` and `npm run map:check` enforce the last two.
- **Reduced motion** (the device preference, or the setting): the title backdrop and the briefing camera hold still, the view does not roll with the bank, and "Fly me there" and a jump both cut to the stop instead of crossing the city.
- **Idle.** Under the pause menu the scene is drawn twice and then left alone until something changes.
- **Touch.** The stick and buttons show only while flying or walking, each action in the approach prompt is its own button, and MENU (top left) opens the pause menu and settings, which have no other way in without a keyboard. The touch layout is driven by `(pointer: coarse)` media queries, so a narrow desktop window does not show it.
- **A phone on its side.** The stick has the bottom left corner and the buttons the bottom right, and everything the HUD says keeps to the column between them (the `(pointer: coarse) and (orientation: landscape)` rules in `src/ui/styles/ui.css`). The instruments sit at its foot, small, with only the place on their line; the heading and the stop are on the compass just above (`hudLineParts` in `src/ui/format.ts` gives the line in parts so a layout can drop some). Under the compass is the one place for whatever is being said: the coach's line, the prompt at a beacon, the autopilot's strip or the jump's chip, never two at once, and PULL UP takes it from any of them. Toasts go above the buttons, and the arrow to a stop off screen is left out when it would point down among the controls (`arrowSitsLow`). Before, the instruments ran under MAP and BOOST, and the prompt at a beacon covered the plane, the stick and BOOST.
- **The briefing on a phone** (`src/ui/views/briefing.ts`). The sheet is short, so its heading scrolls away with the text (docked at the side on a desktop the heading stays put, as before), and its footer is the buttons alone: the pages, and "Next stop" with its jump on every page. That row used to wait for a stop's last page on phones, which at the first stop was five taps in. The link to the plain page moves to the end of the text. A stop with one page has no paging row on any screen, and the page dots give way before the Back and Next buttons do, so six pages fit a 320 px screen.

### The page version

<img src="docs/screenshots/page-leg.jpg" alt="The page version at the Projects leg: a sheet of paper on a morning sky, a wide picture of the Sky Tower from the plane across its head, and beside it the plane from above on a red dotted line, with clouds and birds behind" width="720">

[`/page/`](https://richmantan.dev/page/) is everything the flight says, as one page with no JavaScript at all (`renderPageHtml` in `src/content/renderHtml.ts`, written into `page/index.html` at build time; `src/ui/styles/page.css`). It is laid out as the flight's log, and read from top to bottom it is one flight through one day, from before dawn to a landing at night:

- **A header before dawn**, which is never still. The name set as large as it will go, the role, the pitch and the links, over a sky of stars, a glow on the horizon and the city in silhouette in three layers (`src/content/skylineArt.ts`, the same made-up skyline the title screen draws while the map loads), with the icon's own plane crossing it. The stars and the lit windows are written out in groups, and the stylesheet gives each group its own rhythm: stars twinkle out of step and now and then one falls, windows go dark and light up a few at a time, the Sky Tower's light blinks and its crown changes colour, and two clouds go by. This goes by the clock, not the scroll, and only for a visitor who has not asked for reduced motion.
- **The route** as a strip of the five stops, numbered, that stays at the top of the screen. The stop last jumped to is marked, by `:has(:target)` rather than a script.
- **One leg a stop, each a sheet of paper lying on the sky.** Across its head is the place as the flight sees it at that hour (`scene` on a stop: the Sky Tower at 08:00, Ponsonby Road at noon, the university at 15:30, the Harbour Bridge at sunset, Maungawhau at 22:00; taken with `dev/place.html`). Its number, name and place stay pinned on the left while its entries scroll past on the right; on a narrow screen they sit above instead.
- **Projects are case studies**: the screenshot first, then what it is and when, the headline figures set large (`stats` on a page of content: only numbers the writing below also states, which a test checks), the writing with its bold phrases highlighted for a reader who skims, any more pictures side by side, the tech as chips and the links as buttons.
- **Work and study run down a timeline**, the contact stop is a call to action, and the hobbies are a handful of stickers.
- It prints as a plain document, with no sky.

<img src="docs/screenshots/page-dusk.jpg" alt="Further down the same page at dusk: the sky gone orange and purple behind the sheet for the Harbour Bridge, whose picture shows the bridge at sunset, and the plane lower on its line" width="720">

**What moves, and how.** Everything below is CSS tied to the scroll position (scroll-driven animations, in Chrome and Edge since 115, Safari since 26 and Firefox since 159), and all of it sits in one block at the end of the stylesheet that a browser without them, a visitor who asked for reduced motion and a printer never enter. For them the page is the same sheets on a still morning sky, with the plane held on a straight line.

- **The sky's light changes leg by leg**, in the flight's own colours for each hour (`src/shared/timeOfDay.ts`): layers that fade in as the next leg arrives (each leg is a named view timeline, and `timeline-scope` lets the sky watch them). Clouds pass at three depths, the nearer the faster.
- **The plane comes down a lane beside the sheets**, seen from above (`PLANE_TOP_ART`). It is `position: sticky`, so it holds its height while the page passes, and it is moved across the lane by an animation whose timing function is the line itself: `weave()` in `src/content/flightPath.ts` is sampled once into the SVG path that is drawn, into a CSS `linear()` easing for where the plane is across the lane, and into another for how it leans. One curve, so the plane cannot leave the line; a test checks the three agree, and in the browser it sits within a tenth of a pixel of it. (View timelines leave out the room `scroll-padding` keeps clear unless told not to, which put it 30 pixels out until `view-timeline-inset: 0`.)
- **It loops once.** For one stretch the line is a drawing of its own (`STUNT`: a run of curves drawn by hand, a leaning oval that crosses its own track), and the plane is swapped for one that is moved along that same path with `offset-path`, turning with it. The path is longer than the drawing is tall, so the plane runs ahead of the page on the way in, is carried up the screen as it goes round and settles back after, without the page saying so anywhere.
- **It lands.** Over the last screen it leaves its height, comes down onto a runway at the foot of the page and runs two thirds of its length, its shadow closing in under it. The line is dead straight for that stretch, so that it need not turn while it is off its usual height.
- **An altimeter in the route strip counts down** from 450 m to 0 (a registered custom property, shown with a CSS counter), the strip fills in along its lower edge, and it marks the leg being read. Where there is no room for a lane, a small plane rides that edge instead.
- **Entries lift into place** as they arrive, their pictures come up off the page, their figures click in a step at a time, and each place picture passes more slowly than its sheet.
- **Birds**, like the header, go by the clock rather than the scroll, so the sky is never still: seven of them, each with its own height, size, pace and wingbeat, four of which glide between beats.

The layout came from looking at how award-listed portfolios present the same kind of information: a numbered index that stays in reach, a fact row and big figures under each piece of work, the picture before the words. The motion came from a second look: the best scroll-led flight piece keeps its plane still and moves the world past it, and the portfolios that feel deep get there with layers moving at different speeds, not with 3D.

### Search and sharing

The flight is a canvas, so what a crawler or a script-less browser needs is put there at build time by `scripts/vite/pagePrerender.ts`, from the same content as everything else:

- `index.html` gets a summary inside `<noscript>`: who this is, and a link to every stop on `/page/`.
- Both pages get schema.org data (a `Person` and a `WebSite`) in the head. It carries only what the site already says, and no contact address.
- `public/sitemap.xml` lists the two pages and `public/robots.txt` points at it and keeps crawlers off `/api/`.
- Each page has its own picture for a link preview, 1200 by 630: `public/og.jpg` for the flight (`dev/og.html`) and `public/og-page.jpg` for the page version, which is that page's own header (`dev/og-page.html`).
- `public/googlec206d6d9faa205c9.html` and the `google-site-verification` meta tag in `index.html` each prove ownership of the site to Google Search Console. Leave them where they are: Google re-checks, and the property is unverified again if both go.

The site's address is `SITE_URL` in `src/content/links.ts`; a test checks that the canonical links, the sitemap and `robots.txt` all agree with it.

### The CV

The "CV" link serves `public/Richman-Tan-CV.pdf`. It is not the CV sent to employers. `npm run cv:web -- <cv.tex>` rebuilds it from that CV's LaTeX source in a temporary directory, with three things taken out (`scripts/lib/cvWeb.ts`):

- the phone number;
- the status (citizenship, work rights, relocation, availability), wherever the CV carries it: as a row under the contact line, or, since December 2026, as parts of the subtitle under the name, where the parts that are status go and the rest (the job title) stays;
- the Sandfield bullets, which are replaced by the wording on the site's own Sandfield page, because the site names no figures, products, clients or internal projects there (`src/content/rules.ts`). Where the CV lists two roles there, each with its own bullets, the copy keeps both titles and dates under the one heading and puts the site's wording beneath.

The script then reads the finished PDF back and refuses to publish it if any of those is still in it, or if it runs past one page. `tests/cv.test.ts` makes the same checks on the committed file, so a CV copied into `public/` by hand fails the build.

### Keyboard focus and recovery

While flying, the input layer owns the keys (`src/input/core.ts`). In any dialog (title, map, briefing, pause) Tab belongs to the browser so focus can move between the buttons, M still toggles the map, and Enter or Space on a focused button only activates that button.

If the browser drops the WebGL context, a notice shows while it recovers; if it does not come back within five seconds the error screen offers a reload and the plain page. `window.__aw.loseContext()` and `restoreContext()` simulate it.

### Bridge chat

Suggested questions and job-hunting questions are always answered from `src/content/chat.ts`. Typed questions go to `POST /api/chat`, which asks Claude Haiku 5.5 using a system prompt built only from the site's content (`src/chat/prompt.ts`, generated into `api/_site.ts` by `npm run chat:site`; a test fails if it is stale, so rerun it after editing content). If the endpoint is off, rate limited or failing, the chat quietly falls back to the scripted answers. The panel says which mode it is in, and every reply to a typed question is marked "AI-written" or "Pre-written".

The answer is streamed. The browser asks for `text/event-stream` and the handler sends the answer a sentence at a time (`text` events, then `done`), so it starts typing as soon as the first sentence exists. Each sentence is put into house style before it is sent (`houseStyle` in `src/chat/server.ts`): no em dashes, links only to URLs the site already uses, and no other square brackets, so nothing sent can be joined into a link afterwards. If Claude declines or the connection fails part-way, the stream ends with `error`, and the browser drops what it had shown and uses the scripted answer instead. An answer stops at the last full sentence when it reaches 600 characters or nine seconds. Without the `Accept` header the endpoint still answers with one JSON object; the contract is written out at the top of `src/chat/server.ts`.

If the visitor closes the tab mid-answer, the request to Claude is aborted so nothing more is generated. On Vercel that depends on `supportsCancellation` for `api/chat.ts` in `vercel.json`, which also means the function is ended there and then, so an abandoned answer may not get its usage line in the logs.

- Without `ANTHROPIC_API_KEY`, `GET /api/chat` reports `{ "enabled": false }` and everything stays scripted.
- The hard cost cap is the monthly spend limit on the Anthropic account. The handler also limits each visitor (12 questions per 10 minutes) and each instance (400 per hour), and caps answers at 1024 tokens.
- Vercel logs one line per answer with token usage only; visitor text is never logged.

### Sky Deck

Near the Sky Tower (or from the projects briefing) press E to land inside the pod. Walk with the flight controls; the screens on the core play short muted loops from `public/media/skydeck/` (Hollowtide's is a stretch of its own fly-through, drawn a frame at a time by its test harness: `dev/hollowtide-clip.mjs`), and facing one shows a prompt that opens that project's briefing page beside it. Esc closes the page, Esc again (or the lift, or Leave) puts you back in the plane on the holding circle.

- Screens, their pages and videos are listed in `SKY_DECK_SPOTS` (`src/room/layout.ts`); a test checks each one points at a real projects page.
- Nothing for the room is downloaded until the first visit.

### Map pipeline

`npm run map` = `map:fetch` (cached in `$AW_DATA_DIR`, default `./data`; a second run makes 0 network requests; `-- --only=osm|linz`, `--refresh`) then `map:build` (`-- --stage=water,terrain,landmarks,places,buildings,roads,land,harbour,ground,minimap,meta`) then `map:check`. Outputs go to `public/map/`; the report and debug PNGs (water, hillshade, heights, height-sources, land) go to `$AW_DATA_DIR/work/`.

- Sources: OpenStreetMap via Overpass (three endpoints, 2 s spacing, 5/15/45 s backoff, 2x2 split on timeout) and the LINZ Auckland 2024 LiDAR 1 m DEM and DSM (public S3, checksum-verified against the STAC `file:checksum` multihash). Tiles that merely touch the world rectangle are not fetched.
- **LERC decode path:** the LINZ tiles are Float32 COGs with TIFF compression 34887 (LERC). `geotiff@2.1.3`'s built-in LERC decoder reads them directly (`GeoTIFF.fromFile` + `readRasters` on a window), so the `lerc@4` WASM fallback and GDAL were not needed. Spike check: `BA32_10000_0401` decodes in about 1 s with max 195.743 and mean 21.919, matching its header statistics. `scripts/build/mosaic.ts` reads each tile in 1024-row strips into one 7200 x 8000 Float32 mosaic per kind (nodata becomes NaN); nothing at full resolution is written to disk.
- `osmtogeojson` is not used; multipolygons are assembled in `scripts/lib/geom.ts` (`assembleRings`).
- **Caching.** Every map file is fetched at an address that carries the start of its hash (`mapFileUrl`), and `meta.json`, which holds those hashes, at an address stamped into the page at build time (`withMapVersion` in `scripts/vite/pagePrerender.ts`). A deploy that changes the map is therefore seen at once, and unchanged files stay cached.

## Licence and credits

© 2026 Richman Tan, all rights reserved: the code, art and copy are public to be read, not reused. See [`LICENSE`](LICENSE). The map data and fonts are third-party and keep their own open licences.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Elevation and building heights from the Auckland LiDAR 1 m DEM and DSM (2024), Toitū Te Whenua LINZ (CC BY 4.0). Fonts: Jersey 10 and Departure Mono (SIL OFL 1.1). Details are in [`ATTRIBUTION.md`](ATTRIBUTION.md). The idea of a portfolio you fly over comes from [dvlan.dev](https://dvlan.dev).
