/**
 * All materials: custom GLSL3 ShaderMaterials sharing one set of uniforms and the chunks in
 * shaderChunks.ts. Colours are written straight to the framebuffer (no tone mapping, no
 * colour-space conversion), so palette hex values appear as authored.
 */
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  FrontSide,
  GLSL3,
  Matrix4,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { LAND_CLASSES, LAND_COLOUR } from '../shared/land';
import { ACCENTS, GROUND, type PaletteKey, SKY, WATER, hexToRgb } from '../shared/palette';
import { SKYLINE_LEVELS, SKYLINE_UNIT } from '../world/skyline';
import { HEIGHT_BITS, HEIGHT_MASK, LAYER_STEP } from '../world/wallLayers';
import { LAND_LIB, LAND_UNIFORMS } from './groundChunks';
import { COMMON_UNIFORMS, FRAG_OUT, PIXEL_LIB, VERT_WORLD } from './shaderChunks';
import type { SharedUniforms } from './uniforms';

const col = (hex: string) => new Color(...hexToRgb(hex));

type Own = Record<string, { value: unknown }>;

function make(
  shared: SharedUniforms,
  vertexShader: string,
  fragmentShader: string,
  own: Own = {},
  extra: Partial<ConstructorParameters<typeof ShaderMaterial>[0]> = {},
): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { ...shared, ...own },
    vertexShader,
    fragmentShader: `${COMMON_UNIFORMS}${FRAG_OUT}${PIXEL_LIB}${fragmentShader}`,
    ...extra,
  });
}

/** Clamp clip-space depth so geometry beyond the camera's far plane is not clipped (backdrops, beacons). */
const FAR_CLAMP = /* glsl */ `gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999);`;

/* --------------------------------------------------------------------- sky */

export function createSkyMaterial(shared: SharedUniforms, city?: { x: number; z: number; radius: number } | null): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
    /* glsl */ `
in vec2 vNdc;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uZenith;
uniform vec3 uSunColor;
uniform vec3 uDiscColor;
uniform float uCloud;
uniform vec4 uCity; // the middle of the city's towers (x, z), how far they spread, and 1 if there are any

// The city's lights on the haze above it. The haze is a low mound over the towers, wider than
// they spread and a third as high, thickest in the middle; what comes back is how near this line
// of sight passes to its middle, so from the suburbs it is a dome of light on the horizon where
// the city is, and from in among the towers it is all around and brightest inward.
const vec3 CITY_GLOW = vec3(0.98, 0.64, 0.4);
float cityGlow(vec3 dir) {
  vec3 squash = vec3(1.0, 2.8, 1.0);
  float reach = uCity.z * 1.7;
  vec3 o = (cameraPosition - vec3(uCity.x, 100.0, uCity.y)) * squash / reach;
  vec3 d = normalize(dir * squash);
  float near = length(o + d * max(-dot(o, d), 0.0));
  // Haze is lit from below and thins upward: overhead stays dark, and keeps its stars.
  float low = mix(1.0, 0.12, smoothstep(0.03, 0.5, dir.y));
  return exp(-1.5 * near * near) * low * uCity.w * uNight;
}

void main() {
  vec4 v = uInvProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize((uCamWorld * vec4(v.xyz / v.w, 0.0)).xyz);
  float b = bayer4(gl_FragCoord.xy);
  float e = max(dir.y, 0.0);
  float t = pow(e, 0.5);
  t = floor(t * 7.0 + b) / 7.0;
  vec3 col = mix(uFogColor, uZenith, clamp(t, 0.0, 1.0));
  // in dithered steps, like the rest of the sky
  float city = uCity.w * uNight > 0.01 ? floor(cityGlow(dir) * 5.0 + b) / 5.0 : 0.0;
  col = mix(col, CITY_GLOW, 0.34 * city);

  // Stars: one pixel each, on a grid fixed to the sky, a few of them twinkling. Night only.
  if (uNight > 0.01 && dir.y > 0.02) {
    vec2 sp = dir.xz / (dir.y + 0.25) * 60.0;
    float h = hash21(floor(sp));
    vec2 f = abs(fract(sp) - 0.5);
    // one screen pixel on each axis, however the grid is stretched towards the horizon
    float dot1 = step(f.x, fwidth(sp.x) * 0.6) * step(f.y, fwidth(sp.y) * 0.6);
    float twinkle = 0.55 + 0.45 * step(0.5, fract(h * 91.0 + uTime * 0.35));
    // sparse, and only once it is properly dark (not at dusk)
    float star = step(0.955, h) * dot1 * twinkle * smoothstep(0.45, 0.95, uNight) * smoothstep(0.06, 0.4, dir.y);
    // the glow drowns the faint ones near it
    star *= 1.0 - min(1.0, city * 1.6);
    col = mix(col, vec3(0.92, 0.95, 1.0), star);
  }

  // Clouds: two bands of drifting noise in three dithered steps, taking their colour from the
  // horizon and the sun so they turn gold at dusk and grey-blue at night.
  if (uCloud > 0.01 && dir.y > 0.0) {
    vec2 cp = dir.xz / (dir.y + 0.12);
    float n = vnoise(cp * 1.3 + vec2(uTime * 0.006, 0.0)) * 0.65 + vnoise(cp * 3.1 - vec2(uTime * 0.01, uTime * 0.004)) * 0.35;
    float th = mix(0.85, 0.35, uCloud);
    float cover = smoothstep(th, th + 0.18, n) * smoothstep(0.0, 0.12, dir.y);
    cover = floor(cover * 3.0 + b) / 3.0;
    // ... and are lit from below where they pass over the city at night
    col = mix(col, mix(mix(uFogColor, uSunColor, 0.45), CITY_GLOW, 0.45 * city), clamp(cover, 0.0, 1.0) * 0.85);
  }

  float s = dot(dir, uSunDir);
  float glow = smoothstep(0.80, 0.995, s);
  glow = floor(glow * 4.0 + b * 0.8) / 4.0;
  col = mix(col, uSunColor, glow * 0.35);
  float disc = step(0.9988, s);
  float ring = step(0.9965, s);
  col = mix(col, uSunColor, ring * 0.55);
  col = mix(col, uDiscColor, disc);
  outColor = vec4(col, 1.0);
}`,
    {
      uInvProj: { value: new Matrix4() },
      uCamWorld: { value: new Matrix4() },
      uZenith: { value: col(SKY.zenith) },
      uSunColor: { value: col(SKY.sun) },
      uDiscColor: { value: new Color(1.0, 0.97, 0.85) },
      uCloud: { value: 0 },
      uCity: { value: city ? new Vector4(city.x, city.z, city.radius, 1) : new Vector4(0, 0, 1, 0) },
    },
    { depthTest: false, depthWrite: false, side: FrontSide },
  );
}

/* ----------------------------------------------------------------- terrain */

/** What the close-up ground is drawn from: the land grid as a texture, and where it lies. */
export interface LandSource {
  texture: Texture;
  /** The map's north-west corner. */
  minX: number;
  minZ: number;
  /** Cell size, metres. */
  cell: number;
}

/**
 * The terrain. Without `land` it is the painted ground image and nothing else, which is what is
 * shown first. With it (the material is swapped once land.bin has loaded) the ground within
 * uGroundR of the camera is drawn from the land grid instead (groundChunks.ts), behind a dithered
 * edge, and tree canopy tints the painted ground beyond.
 */
export function createTerrainMaterial(shared: SharedUniforms, ground: Texture, land?: LandSource, shoreLod = 1): ShaderMaterial {
  const vertex = /* glsl */ `
out vec2 vUv;
${VERT_WORLD.replace('void main() {', 'void main() {\n  vUv = uv;')}`;
  if (!land) {
    return make(
      shared,
      vertex,
      /* glsl */ `
in vec3 vWorld;
in vec2 vUv;
uniform sampler2D uGround;
uniform float uShoreLod;
void main() {
  vec4 t = texture(uGround, vUv);
  // Sea, or a sliver of land a few metres wide: a jetty, which is drawn as a pier, not as ground.
  if (t.a < 0.5 || textureLod(uGround, vUv, uShoreLod + 1.6).a < 0.2) discard;
  vec3 n = flatNormal(vWorld);
  vec3 lit = mix(uAmbient, lambert3(n), 0.45);
  vec3 c = t.rgb * lit * planeShadow(vWorld);
  float d = length(vWorld - cameraPosition);
  outColor = vec4(pixelFog(c, d, 1.0), 1.0);
}`,
      { uGround: { value: ground }, uShoreLod: { value: shoreLod } },
    );
  }
  return make(
    shared,
    vertex,
    /* glsl */ `
in vec3 vWorld;
in vec2 vUv;
uniform sampler2D uGround;
uniform float uShoreLod;
${LAND_UNIFORMS}
${LAND_LIB}
void main() {
  // A sliver of land a few metres wide is a jetty, which is drawn as a pier, not as ground.
  if (textureLod(uGround, vUv, uShoreLod + 1.6).a < 0.2) discard;
  // Everything that needs screen-space derivatives is read before the branch below.
  vec4 t = texture(uGround, vUv);
  vec2 p = vWorld.xz;
  vec2 q = (p - uLandGrid.xy) * uLandGrid.z;
  float canopy = texture(uLand, q / vec2(textureSize(uLand, 0))).g;
  vec2 fw = fwidth(p);
  float px = max(max(fw.x, fw.y), 0.0001);
  vec3 n = flatNormal(vWorld);
  float d = length(vWorld - cameraPosition);
  float dither = bayer4(gl_FragCoord.xy);

  float nearK = uGroundR > 1.0 ? uDetail * (1.0 - smoothstep(0.7 * uGroundR, uGroundR, d)) : 0.0;
  vec3 c;
  if (nearK > dither) {
    float shore = shoreAt(uGround, vUv);
    if (shore < 0.5) discard;
    // The class is read from a position that wanders a metre or two, so boundaries are not ruled lines.
    vec2 wander = (vec2(vnoise(p * 0.13), vnoise(p * 0.13 + 23.1)) - 0.5) * 0.55;
    int cls = voteClass(q + wander);
    c = landColour(cls, p, px) * hillBand(n);
    if (cls != ${LAND_CLASSES.indexOf('water')}) {
      // Canopy, given some height by the light: its sunward edge is bright, and the ground just
      // beyond its far edge is in its shadow. One more reading, three metres towards the sun.
      vec2 sunward = normalize(uSunDir.xz + vec2(1e-4, 0.0)) * 3.0;
      float crown = crownAt(canopy, p);
      float crownSunward = crownAt(textureLod(uLand, (q + sunward * uLandGrid.z) / vec2(textureSize(uLand, 0)), 0.0).g, p + sunward);
      c *= 1.0 - 0.24 * (1.0 - crown) * crownSunward;
      c = mix(c, crownColour(p, px) * (1.0 + 0.2 * (1.0 - crownSunward)), crown);
    }
    // The water's edge: a line of wet foam where the land stops.
    c = mix(c, uShoreCol, step(shore, 0.72));
  } else {
    if (t.a < 0.5) discard;
    // Canopy over the painted ground: three dithered steps of green, by how much of it there is.
    float cover = smoothstep(0.2, 0.8, canopy);
    c = mix(t.rgb, uCanopyCol, 0.85 * uDetail * floor(cover * 3.0 + dither) / 3.0);
  }
  vec3 lit = mix(uAmbient, lambert3(n), 0.45);
  c *= lit * planeShadow(vWorld);
  outColor = vec4(pixelFog(c, d, 1.0), 1.0);
}`,
    {
      uGround: { value: ground },
      uShoreLod: { value: shoreLod },
      uLand: { value: land.texture },
      uLandGrid: { value: new Vector4(land.minX, land.minZ, 1 / land.cell, 0) },
      uGroundR: { value: 0 },
      uDetail: { value: 0 },
      uLandCol: { value: LAND_CLASSES.map((k) => col(GROUND[LAND_COLOUR[k]])) },
      uCanopyCol: { value: col(GROUND.canopy) },
      uShoreCol: { value: col(GROUND.foam) },
    },
  );
}

/** The coarse ring beyond the world rectangle: low mip of the ground texture, clamped UVs, heavily fogged. */
export function createOutskirtsMaterial(shared: SharedUniforms, ground: Texture): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
out vec2 vUv;
${VERT_WORLD.replace('void main() {', 'void main() {\n  vUv = uv;')}`,
    /* glsl */ `
in vec3 vWorld;
in vec2 vUv;
uniform sampler2D uGround;
void main() {
  vec4 t = textureLod(uGround, clamp(vUv, 0.001, 0.999), 6.0);
  if (t.a < 0.5) discard;
  vec3 n = flatNormal(vWorld);
  vec3 c = t.rgb * mix(uAmbient, lambert3(n), 0.45) * 0.92;
  float d = length(vWorld - cameraPosition);
  outColor = vec4(pixelFog(c, d * 1.35, 1.0), 1.0);
}`,
    { uGround: { value: ground } },
  );
}

/* ------------------------------------------------------------------- water */

/**
 * The sea. Where the land is comes from the ground image's alpha, read from its smaller copies
 * (`shoreLod`: the level whose pixels are about six metres), which the sampler blends between their
 * pixels: so the foam and the pale shallows follow the shore as smooth bands rather than as the
 * image's squares.
 */
export interface Mirror {
  /** The skyline picture (world/skyline.ts). */
  texture: Texture;
  /** x0, z0, the finest square in metres, and the tallest top above the water. */
  grid: Vector4;
  /** For each level: where it sits in the picture and its size in squares. */
  levels: Vector4[];
}

export function createWaterMaterial(shared: SharedUniforms, ground: Texture, rect: Vector4, shoreLod = 1, mirror?: Mirror): ShaderMaterial {
  return make(
    shared,
    VERT_WORLD,
    /* glsl */ `
in vec3 vWorld;
uniform sampler2D uGround;
uniform vec4 uRect; // minX, minZ, width, depth of the ground texture
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uSparkle;
uniform float uShoreLod;
uniform sampler2D uSkyline;
uniform vec4 uSkyGrid;
uniform vec4 uSkyLevel[${SKYLINE_LEVELS}];
uniform float uMirror;

// What a ray off the water meets first: from p, along d over the ground, rising m for each metre.
// It starts on coarse squares, each holding the highest top within it, and only looks at finer
// ones where that top is above the ray; past a square it moves to the square's far edge. Returns
// how far the ray went, or -1, and what the square holds: its top above the water and how much
// of that is building, in metres.
float skylineHit(vec2 p, vec2 d, float m, float tMax, out vec2 found) {
  found = vec2(0.0);
  vec2 inv = 1.0 / max(abs(d), vec2(1e-4));
  vec2 fwd = step(vec2(0.0), d);
  int lod = 2;
  float t = 1.0;
  for (int i = 0; i < 40; i++) {
    if (t > tMax) break;
    float size = uSkyGrid.z * exp2(float(lod));
    vec2 g = (p + d * t - uSkyGrid.xy) / size;
    vec2 gi = floor(g);
    vec4 lv = uSkyLevel[lod];
    vec2 s = vec2(0.0);
    if (gi.x >= 0.0 && gi.y >= 0.0 && gi.x < lv.z && gi.y < lv.w) s = texelFetch(uSkyline, ivec2(lv.xy + gi), 0).rg * ${(255 * SKYLINE_UNIT).toFixed(1)};
    if (s.x > m * t + 1.0) {
      if (lod == 0) {
        found = s;
        return t;
      }
      lod--;
    } else {
      vec2 f = g - gi;
      vec2 toEdge = mix(f, 1.0 - f, fwd) * inv;
      t += (min(toEdge.x, toEdge.y) + 0.01) * size;
      // Out of the square four of these make up: look more coarsely again.
      vec2 next = floor((p + d * t - uSkyGrid.xy) / size);
      if (lod < ${SKYLINE_LEVELS - 1} && floor(next * 0.5) != floor(gi * 0.5)) lod++;
    }
  }
  return -1.0;
}

void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;

  // slow, quantised wave bands
  float w = sin(p.x * 0.031 + p.y * 0.017 + t * 0.45)
          + sin(p.x * -0.013 + p.y * 0.043 - t * 0.33)
          + sin(p.x * 0.083 + p.y * 0.061 + t * 0.7) * 0.6;
  w = w / 2.6;
  float q = floor(w * 2.0 + 2.0) / 4.0;

  // How much land is close by: within a few metres (nearL) and within fifteen or so (farL), each
  // rising smoothly from 0 out at sea to about a half at the shoreline.
  float nearL = 0.0;
  float farL = 0.0;
  // Read from a position that wanders a few metres, so the bands are not the sampler's straight lines.
  vec2 sway = (vec2(vnoise(p * 0.06), vnoise(p * 0.06 + 7.3)) - 0.5) * 7.0;
  vec2 uv = (p + sway - uRect.xy) / uRect.zw;
  if (dist < 2400.0 && uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) {
    nearL = textureLod(uGround, uv, uShoreLod).a;
    farL = textureLod(uGround, uv, uShoreLod + 1.6).a;
  }
  float dither = bayer4(gl_FragCoord.xy);
  vec3 c = mix(uDeep, uShallow, 0.30 + 0.45 * q);
  // The shallows: paler in three dithered steps towards the shore.
  float shallow = clamp(farL * 1.7 + nearL * 0.3, 0.0, 0.8);
  c = mix(c, uShallow * 1.08, floor(shallow * 3.0 + dither) / 3.0);

  // Foam: a solid fringe at the shore that the swell pushes in and out a little, and a faint
  // moving band just outside it.
  float band = step(0.35, sin((p.x + p.y) * 0.05 - t * 1.4) * 0.5 + 0.5);
  float lap = 0.1 + 0.04 * sin(t * 0.8 + p.x * 0.07 + p.y * 0.05);
  // Only against real shore: a jetty or a pontoon a few metres wide is land in the image but has
  // no surf, and shows up here as very little land in the wider reading.
  float shore = step(0.2, farL);
  float fringe = step(lap, nearL) * shore;
  float foam = fringe + (1.0 - fringe) * shore * band * 0.45;
  foam *= 1.0 - smoothstep(1400.0, 2400.0, dist);
  c = mix(c, uFoam * uAmbient, clamp(foam, 0.0, 1.0));

  vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
  // The city in the water: its buildings as pale shapes by day and their windows as lights by
  // night, upside down and broken up the way ripples break a reflection. Each row of the screen
  // looks a little to one side of true, swaying slowly, and loses stretches that drift along it.
  // Nothing in it is rolled afresh from one moment to the next: it moves, and does not flicker.
  if (uMirror > 0.5 && dist < 3000.0 && R.y > 0.004) {
    float row = floor(gl_FragCoord.y);
    float own = hash21(vec2(row, 3.0));
    float jig = 0.5 * sin(row * 0.45 + t * 1.1);
    float lost = step(0.26, hash21(vec2(row, floor((gl_FragCoord.x + t * (own - 0.5) * 8.0) / 14.0 + own * 14.0))));
    vec2 d2 = normalize(R.xz);
    d2 = normalize(d2 + vec2(-d2.y, d2.x) * jig * 0.02);
    float m = R.y / max(length(R.xz), 1e-4) * (1.0 + 0.3 * (q - 0.5));
    float tMax = min(1700.0, uSkyGrid.w / m);
    vec2 found;
    float th = skylineHit(p, d2, m, tMax, found);
    if (th > 0.0) {
      // Stronger the lower the eye is to the water, and fading out towards the tops.
      float grazing = 0.3 + 0.7 * pow(1.0 - clamp(V.y, 0.0, 1.0), 2.0);
      float k = grazing * lost * (1.0 - smoothstep(0.65 * tMax, tMax, th)) * (1.0 - smoothstep(2200.0, 3000.0, dist));
      if (found.y > 0.0) {
        // A building: which window of it, by three metres along the wall and a storey up it. The
        // lights are not the building's own (this knows its height and nothing else about it),
        // but they are as many, as warm, and in the same place every time.
        vec2 hit = p + d2 * th;
        vec2 win = floor(hit / 3.0);
        float storey = floor((m * th - (found.x - found.y)) / 3.2);
        float block = hash21(floor(hit / 18.0));
        c = mix(c, mix(uFogColor, vec3(0.56, 0.6, 0.62) * uLightMid, 0.6), 0.42 * k);
        float share = 0.4 * (0.35 + 1.3 * block);
        float lit = step(1.0 - share, hash21(win + storey * 7.3));
        vec3 lamp = mix(vec3(1.0, 0.82, 0.45), vec3(0.62, 0.74, 0.86), step(0.72, hash21(win.yx + storey)));
        // From far enough that a pixel holds a window or more, single windows would be a different
        // roll of the dice every frame the camera moved. There the water takes the glow of as many
        // as are lit instead, and the broken rows are what is left of the pattern.
        float px = (dist + th) * 0.7 * length(fwidth(V));
        float far = smoothstep(0.3, 0.8, px / 3.0);
        lit = mix(lit, share, far);
        lamp = mix(lamp, vec3(0.89, 0.8, 0.56), far);
        c = mix(c, lamp, 0.85 * lit * k * uNight);
      } else {
        // the shore itself, as a darker edge
        c *= 1.0 - 0.18 * k;
      }
    }
  }

  // sparse sparkles
  float h = hash21(floor(p / 4.0) + floor(t * 4.0) * 17.0);
  float glint = max(dot(R, uSunDir), 0.0);
  float thr = 0.9993 - 0.004 * step(0.7, glint) - 0.004 * step(0.9, glint);
  float spark = step(thr, h) * (1.0 - smoothstep(300.0, 1100.0, dist));
  // sun glitter fades out with the daylight
  c = mix(c, uSparkle, spark * (1.0 - uNight));

  // lighter towards the horizon
  float up = clamp(V.y, 0.0, 1.0);
  c = mix(c, uFogColor, pow(1.0 - up, 3.0) * 0.4);
  c *= planeShadow(vWorld);

  outColor = vec4(pixelFog(c, dist, 1.0), 1.0);
}`,
    {
      uGround: { value: ground },
      uRect: { value: rect },
      uDeep: { value: col(WATER.deep) },
      uShallow: { value: col(WATER.shallow) },
      uFoam: { value: col(WATER.foam) },
      uSparkle: { value: col(WATER.sparkle) },
      uShoreLod: { value: shoreLod },
      uSkyline: { value: mirror?.texture ?? ground },
      uSkyGrid: { value: mirror?.grid ?? new Vector4(0, 0, 6, 1) },
      uSkyLevel: { value: mirror?.levels ?? Array.from({ length: SKYLINE_LEVELS }, () => new Vector4(0, 0, 0, 0)) },
      uMirror: { value: mirror ? 1 : 0 },
    },
  );
}

/* --------------------------------------------------------------- buildings */

/**
 * Buildings. Every vertex of a building carries the same four numbers (world/extrude.ts): its style
 * byte and its own seed, its height, where its base is, and how high its eaves are. From those and
 * the surface's own normal this works out what is being drawn, a wall or a roof, of a house, a
 * shop, an office tower or a shed, and how far up it the pixel is.
 *
 * A tall building is faced with what its colour says it is made of (shared/palette.ts): a curtain
 * wall of tinted glass, ribbons of window between bands of concrete, or a window to each bay. Its
 * windows are drawn at whatever scale the pixel can hold (`tower`): the pitch doubles with distance,
 * each way on its own, and a block of windows is lit if the one at its corner is, so a tower across
 * the harbour still has floors and lights and they are the same lights close to. By night four
 * windows in ten are lit, more in some buildings than others, warm mostly and cool in offices; a
 * few change their minds every so often; here and there a whole floor is on; some of the tallest
 * carry a band of light round the top and a red lamp on the roof. At dusk the glass that faces the
 * sun catches it.
 *
 * A low building within uNearB of the camera is drawn as what it is: weatherboards, windows and a
 * front door on a house; a glazed shopfront under an awning; ribbed cladding and roller doors on a
 * shed; corrugated iron or tile on a pitched roof; plant on a flat one. Every pattern fades out as
 * its period nears a pixel, to the colour it averages to. Further off it is one colour, with the
 * same windows still lit at night.
 *
 * Every wall darkens a little towards the ground, and at night the street's light climbs it.
 */
export function createBuildingMaterial(shared: SharedUniforms): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
in vec4 aStyle;
out vec3 vWorld;
flat out vec4 vStyle;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vStyle = aStyle;
  // Where the map has two buildings sharing a wall (a tower and the podium it stands on), the two
  // faces are at one depth and were drawn in turns, pixel by pixel and frame by frame: a flicker
  // at the foot of a tower, once no two buildings looked alike. The few buildings that share one
  // carry a layer (world/wallLayers.ts), and each layer is drawn nearer the eye along the line of
  // sight, which moves nothing on the screen: by more than the walls can differ by, and by more
  // than the depth buffer's grain, which grows as the square of the distance.
  float layer = float(int(aStyle.y + 0.5) >> ${HEIGHT_BITS});
  if (layer > 0.0) {
    vec3 toEye = cameraPosition - wp.xyz;
    float d = length(toEye);
    wp.xyz += toEye / d * layer * (${LAYER_STEP.toFixed(2)} + 6e-7 * d * d);
  }
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    /* glsl */ `
in vec3 vWorld;
flat in vec4 vStyle;
uniform vec3 uWall[16];
uniform vec3 uRoof[16];
uniform float uNearB;

const vec3 GLASS = vec3(0.16, 0.34, 0.38);
const vec3 LAMP = vec3(1.0, 0.82, 0.45);
const vec3 COOL = vec3(0.62, 0.74, 0.86);
const vec3 STREET = vec3(1.0, 0.72, 0.38);

// The share of a pixel (f - h to f + h, measured in windows) that lies between a and b of a window,
// the windows repeating. What a hard edge becomes when a window is only a pixel or two across.
float cover(float f, float h, float a, float b) {
  float lo = f - h;
  float hi = f + h;
  float c = clamp(hi, a, b) - clamp(lo, a, b);
  c += clamp(hi - 1.0, a, b) - clamp(lo - 1.0, a, b);
  c += clamp(hi + 1.0, a, b) - clamp(lo + 1.0, a, b);
  return c / (hi - lo);
}

// What shines in the window, or block of windows, named id: its colour times how strongly, and
// how strongly. A lamp at night, or a low sun caught in the glass (glint).
vec4 lampIn(vec2 id, int kind, float seed, float share, float glint) {
  // Ribbons light three bays at a time, as the rooms behind them run.
  vec2 lid = kind == 1 ? vec2(floor(id.x / 3.0), id.y) : id;
  float roll = hash21(lid + vec2(seed * 0.37, 0.0));
  // One window in twelve changes its mind every ten seconds or so.
  float fickle = step(0.92, hash21(lid + 5.3));
  float turn = floor(uTime / (7.0 + 9.0 * hash21(lid + 1.9)) + roll * 8.0);
  roll = mix(roll, hash21(lid + vec2(turn * 0.731, seed)), fickle);
  float lit = step(1.0 - share, roll);
  vec3 lamp = mix(LAMP, COOL, step(kind == 0 ? 0.5 : 0.76, hash21(lid.yx + seed))) * (0.6 + 0.4 * hash21(lid + 3.7));
  if (kind <= 1) {
    // An office floor left on, end to end.
    float whole = step(1.0 - 0.045 * uNight, hash21(vec2(id.y, seed + 40.0)));
    lit = max(lit, whole);
    lamp = mix(lamp, COOL, whole);
  }
  float a = lit * (0.3 + 0.7 * uNight);
  float g = glint * step(kind == 0 ? 0.35 : 0.7, hash21(lid + 11.3));
  return g > a ? vec4(vec3(1.0, 0.7, 0.4) * g, g) : vec4(lamp * a, a);
}

// The wall of a tall building, at the scale it is seen at.
vec3 tower(vec3 alb, vec3 shade, vec3 n, float along, float up, float height, int wallI, float seed, float pxA, float pxY) {
  float b1 = fract(seed * 0.381);
  float b2 = fract(seed * 0.723);
  vec3 wall = alb * shade;
  // 0 a glass curtain wall, 1 ribbons of window, 2 a window to each bay
  int kind = wallI <= 2 ? (b1 < 0.72 ? 0 : 1) : (wallI <= 5 ? (b1 < 0.5 ? 1 : 2) : (b1 < 0.14 ? 1 : 2));
  // No two buildings are set out quite alike.
  vec2 pitch = vec2(2.5 + 0.9 * b2, 3.05 + 0.75 * fract(seed * 0.157));
  vec2 px = vec2(pxA, pxY);
  // The pitch doubles, each way on its own, until a window is a couple of pixels.
  vec2 s = exp2(max(vec2(0.0), ceil(log2(px * 1.7 / pitch))));
  vec2 q = vec2(along, up - 0.8) / (pitch * s);
  // A block of windows is named for the window at its corner.
  vec2 id = floor(q) * s;
  vec2 f = fract(q);
  // Half a pixel, in windows; and how far the hard edges have given way to shares of a pixel,
  // which is what keeps a far wall from glittering as the camera moves.
  vec2 h = max(0.5 * px / (pitch * s), vec2(0.0005));
  float soft = smoothstep(0.08, 0.18, max(h.x, h.y));

  // The opening in each bay: glass nearly to the edges, a ribbon between mullions, or a window.
  vec2 a = kind == 0 ? vec2(0.10, 0.18) : (kind == 1 ? vec2(0.08, 0.28) : vec2(0.18, 0.28));
  vec2 b = kind == 0 ? vec2(1.0, 1.0) : (kind == 1 ? vec2(1.0, 0.80) : vec2(0.82, 0.80));
  float hard = step(a.x, f.x) * step(f.x, b.x) * step(a.y, f.y) * step(f.y, b.y);
  float win = mix(hard, cover(f.x, h.x, a.x, b.x) * cover(f.y, h.y, a.y, b.y), soft);
  win *= step(0.8, up) * step(up, height - 1.0);

  // By day: glass takes a tint of its own and more of the sky the higher it goes, and a pane here
  // and there is a shade off its neighbours, as blinds make them.
  float rise = clamp(up / max(height, 1.0), 0.0, 1.0);
  vec3 tint = b2 < 0.4 ? vec3(0.17, 0.4, 0.47) : (b2 < 0.75 ? vec3(0.2, 0.31, 0.5) : vec3(0.36, 0.32, 0.27));
  float blind = 1.0 + (0.24 * hash21(id + 9.1) - 0.12) * (1.0 - 0.6 * soft);
  vec3 glass = (kind == 0 ? mix(tint, uFogColor, 0.08 + 0.34 * rise) * mix(shade, vec3(1.0), 0.32) : mix(alb * 0.42, GLASS, 0.65) * shade) * blind;

  // Who is in, and a low sun in the glass that faces it. A pixel that lies across two windows
  // takes its share of each.
  float share = mix(0.1, 0.4, uNight) * (0.35 + 1.3 * b2);
  float low = (1.0 - smoothstep(0.2, 0.5, uSunDir.y)) * (1.0 - uNight);
  float glint = 0.8 * low * smoothstep(0.35, 0.8, dot(normalize(n.xz + 0.0001), normalize(uSunDir.xz + 0.0001)));
  vec4 L = lampIn(id, kind, seed, share, glint);
  vec2 w = clamp((h - min(f, 1.0 - f)) / (2.0 * h), 0.0, 0.5) * soft;
  if (w.x + w.y > 0.002) {
    vec2 side = (step(0.5, f) * 2.0 - 1.0) * s;
    L = L * (1.0 - w.x) * (1.0 - w.y)
      + lampIn(id + vec2(side.x, 0.0), kind, seed, share, glint) * w.x * (1.0 - w.y)
      + lampIn(id + vec2(0.0, side.y), kind, seed, share, glint) * (1.0 - w.x) * w.y
      + lampIn(id + side, kind, seed, share, glint) * w.x * w.y;
  }
  vec3 c = mix(wall, glass * (1.0 - L.a) + L.rgb, win);

  // A band of light round the top of some of the tallest.
  if (height > 45.0 && b2 > 0.68 && up > height - max(2.4, 1.8 * pxY)) {
    vec3 crown = b1 < 0.3 ? vec3(0.3, 0.9, 0.85) : (b1 < 0.55 ? vec3(1.0, 0.75, 0.35) : (b1 < 0.8 ? vec3(0.95, 0.95, 1.0) : vec3(1.0, 0.35, 0.6)));
    c = mix(wall * 1.2, crown, uNight);
  }
  return c;
}

// Whether the light is on in the window of a house named bay; past the first scale, in the block of
// windows it stands for, which is lit less often because all of it shows.
float homeLit(vec2 bay, float litAbove, float coarse) {
  return step(hash21(bay), 0.72) * step(litAbove, hash21(bay + 7.0)) * max(1.0 - coarse, step(0.72, hash21(bay + 31.0)));
}

// One window, dark by day; lit ones glow at night. w is 1 inside the pane.
vec3 pane(vec3 wall, vec3 alb, vec3 shade, float w, float lit) {
  vec3 glass = mix(mix(alb * 0.42, GLASS, 0.65), LAMP, lit * 0.8);
  return mix(wall, glass * mix(shade, vec3(1.0), lit), w);
}

void main() {
  // Everything that needs screen-space derivatives first.
  vec3 n = flatNormal(vWorld);
  // How far along a wall a pixel is. Not the true distance along it: that needs the wall's
  // direction, and the only one to hand is worked out per pixel, whose small error, multiplied
  // by a position thousands of metres from the map's origin, scatters every window edge. Whichever
  // of east or south the wall runs closer to is exact, and merely spaces things up to 1.4 times
  // wider on a wall at 45 degrees.
  float along = abs(n.x) > abs(n.z) ? vWorld.z : vWorld.x;
  float pxA = max(abs(n.x) > abs(n.z) ? fwidth(vWorld.z) : fwidth(vWorld.x), 0.0001);
  float pxY = max(fwidth(vWorld.y), 0.0001);
  vec2 fwR = fwidth(vWorld.xz);
  float pxR = max(max(fwR.x, fwR.y), 0.0001);
  float dist = length(vWorld - cameraPosition);

  int word = int(vStyle.x + 0.5);
  int st = word & 255;
  float seed = float(word >> 8);
  float height = float(int(vStyle.y + 0.5) & ${HEIGHT_MASK}) * 0.1;
  float up = vWorld.y - (vStyle.z * 0.1 - ${(1000 / 10).toFixed(1)});
  float eave = vStyle.w * 0.1;
  int wallI = st & 15;
  int roofI = (st >> 4) & 15;
  bool roof = n.y > 0.5;
  vec3 alb = roof ? uRoof[roofI] : uWall[wallI];
  // Far away a pitched roof is lit as if it were flat, so a suburb is not a field of two-tone specks.
  vec3 shade = lambert3(roof ? normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(450.0, 1000.0, dist))) : n);
  // No two buildings quite the same tone.
  alb *= 0.9 + 0.2 * fract(seed * 0.381);
  vec3 c = alb * shade;
  float near = uNearB > 1.0 ? 1.0 - smoothstep(0.75 * uNearB, uNearB, dist) : 0.0;
  // About one window in seven is lit in the afternoon; by night half of them are.
  float litAbove = mix(0.86, 0.5, uNight);

  if (roof) {
    if (near > 0.0) {
      vec3 r = c;
      if (roofI <= 3) {
        // Corrugated iron: ribs down the fall of the roof, and a pale cap along the ridge.
        bool sloping = length(n.xz) > 0.2;
        float across = sloping ? along : vWorld.x * 0.8 + vWorld.z * 0.6;
        r *= 1.0 - 0.1 * (step(fract(across / 0.9), 0.32) - 0.32) * keep(sloping ? pxA : pxR, 0.9);
        if (sloping && height - eave > 0.5) r = mix(r, r * 1.22, step(height - 0.22, up) * (1.0 - smoothstep(0.25, 0.6, pxY)));
      } else if (roofI == 4) {
        // Tile: courses across the fall.
        r *= 1.0 - 0.12 * (step(fract(up / 0.3), 0.3) - 0.3) * keep(pxY, 0.3);
      } else if (roofI == 8) {
        // A glass roof: glazing bars.
        vec2 g = fract(vWorld.xz / 2.4);
        r *= 1.0 - 0.18 * max(step(g.x, 0.1), step(g.y, 0.1)) * keep(pxR, 2.4);
      } else if (roofI == 13) {
        r *= 1.0 + 0.2 * (floor(vnoise(vWorld.xz / 2.5) * 3.0) / 3.0 - 0.33) * keep(pxR, 2.5);
      } else if (roofI != 15) {
        // A flat roof: a unit or a skylight here and there, each with its shadow.
        vec2 cell = floor(vWorld.xz / 5.5);
        vec2 f = fract(vWorld.xz / 5.5) * 5.5;
        float h = hash21(cell + seed);
        float unit = step(0.84, h) * step(1.2, f.x) * step(f.x, 3.0) * step(1.2, f.y) * step(f.y, 3.0);
        float shadow = step(0.84, h) * step(3.0, f.x) * step(f.x, 3.5) * step(1.5, f.y) * step(f.y, 3.3);
        r = mix(r, r * (h > 0.92 ? 1.28 : 0.72), unit * keep(pxR, 5.5));
        r *= 1.0 - 0.25 * shadow * keep(pxR, 5.5);
      }
      c = mix(c, r, near);
    }
  } else if (n.y > -0.5) {
    bool tall = height > 12.0;
    if (tall && wallI != 15) {
      c = tower(alb, shade, n, along, up, height, wallI, seed, pxA, pxY);
      if (wallI <= 5 && up < 4.0 + pxY) {
        // The lobby: glass from the pavement up, between piers, lit at night in most buildings. A
        // pixel takes its share of pier and glass, as with the windows above, so the piers do not
        // come and go as the camera moves.
        float bayX = fract(along / 2.8);
        float hx = max(0.5 * pxA / 2.8, 0.0005);
        float hy = max(0.5 * pxY, 0.0005);
        float softL = smoothstep(0.08, 0.18, hx);
        float across = mix(step(0.12, bayX) * step(bayX, 0.88), cover(bayX, hx, 0.12, 0.88), softL);
        float glazed = across * (clamp(up + hy, 0.5, 3.5) - clamp(up - hy, 0.5, 3.5)) / (2.0 * hy);
        float zone = clamp((4.0 - (up - hy)) / (2.0 * hy), 0.0, 1.0);
        float on = uNight * (fract(seed * 0.157) < 0.7 ? 0.9 : 0.25);
        c = mix(c, pane(alb * shade, alb, shade, glazed, on), zone);
      }
    } else if (near > 0.0) {
      vec3 w = c;
      float fineY = 1.0 - smoothstep(0.25, 0.6, pxY);
      if (wallI == 15) {
        // A plant room: louvres.
        w *= 1.0 - 0.16 * (step(fract(up / 0.6), 0.4) - 0.4) * keep(pxY, 0.6);
      } else if (wallI == 13) {
        // A shed: ribbed cladding, and a roller door in some of its bays.
        w *= 1.0 - 0.08 * (step(fract(along / 1.4), 0.3) - 0.3) * keep(pxA, 1.4);
        vec2 bay = vec2(floor(along / 9.0), seed);
        float in_ = fract(along / 9.0) * 9.0;
        float door = step(hash21(bay), 0.3) * step(2.4, in_) * step(in_, 6.6) * step(up, min(4.4, eave - 0.6));
        vec3 slats = alb * shade * (0.62 - 0.1 * step(fract(up / 0.5), 0.3) * fineY);
        w = mix(w, slats, door * keep(pxA, 9.0));
      } else if (wallI >= 6) {
        // A house. Weatherboards (brick is left plain), then a window in most bays of each floor
        // and, in a few bays at ground level, the front door.
        if (wallI <= 10) w *= 1.0 - 0.09 * (step(fract(up / 0.5), 0.16) - 0.16) * keep(pxY, 0.5);
        float floorY = (up - 0.35) / 2.8;
        float level = floor(floorY);
        float inFloor = fract(floorY) * 2.8;
        vec2 bay = vec2(floor(along / 3.3), level + seed);
        float in_ = fract(along / 3.3) * 3.3;
        float h = hash21(bay);
        float room = step(up, eave - 0.25) * step(0.35, up);
        float win = step(h, 0.72) * step(0.95, in_) * step(in_, 2.35) * step(0.95, inFloor) * step(inFloor, 2.1) * room;
        float isDoor = step(0.86, h) * step(level, 0.5) * step(-0.5, level);
        float door = isDoor * step(1.15, in_) * step(in_, 2.15) * step(inFloor, 2.15) * room;
        float show = keep(pxA, 3.3);
        w = pane(w, alb, shade, win * show, step(litAbove, hash21(bay + 7.0)));
        float paint = fract(seed * 0.618);
        vec3 doorC = paint < 0.3 ? vec3(0.45, 0.14, 0.13) : (paint < 0.55 ? vec3(0.15, 0.22, 0.34) : (paint < 0.8 ? vec3(0.2, 0.2, 0.22) : vec3(0.2, 0.33, 0.25)));
        w = mix(w, doorC * shade, door * show);
        // The foundation, and the shadow under the eaves.
        w *= 1.0 - 0.2 * step(up, 0.35) * fineY;
        w *= 1.0 - 0.16 * step(eave - 0.3, up) * step(up, eave) * fineY;
      } else {
        // A shop or a low office: a glazed front between piers under a coloured awning, and a
        // row of windows to each floor above.
        float bayX = fract(along / 3.4);
        float show = keep(pxA, 3.4);
        float front = step(0.45, up) * step(up, 2.75) * step(0.07, bayX) * step(bayX, 0.93);
        w = pane(w, alb, shade, front * show, uNight * 0.85);
        float stripe = fract(seed * 0.618);
        vec3 awning = stripe < 0.25 ? vec3(0.62, 0.2, 0.18) : (stripe < 0.5 ? vec3(0.2, 0.36, 0.3) : (stripe < 0.75 ? vec3(0.18, 0.26, 0.42) : vec3(0.8, 0.72, 0.5)));
        w = mix(w, awning * shade, step(2.9, up) * step(up, 3.45) * step(3.6, eave) * fineY);
        float floorY = (up - 3.9) / 3.2;
        vec2 cell = vec2(floor(along / 3.4), floor(floorY));
        float inFloor = fract(floorY) * 3.2;
        float win = step(3.9, up) * step(up, eave - 0.5) * step(0.18, bayX) * step(bayX, 0.82) * step(0.9, inFloor) * step(inFloor, 2.3);
        w = pane(w, alb, shade, win * show, step(litAbove, hash21(cell + seed)));
      }
      c = mix(c, w, near);
    }
  }
  if (!roof && n.y > -0.5) {
    if (height <= 12.0 && wallI != 15 && wallI != 13) {
      // A house or a shop too far off for its detail still has its lights on at night: the same
      // windows as close to, and past that a block of them for the one at its corner.
      vec2 pitch = vec2(3.3, 2.8);
      vec2 px = vec2(pxA, pxY);
      float s2 = exp2(max(0.0, ceil(log2(max(px.x / pitch.x, px.y / pitch.y) * 1.7))));
      float coarse = step(1.5, s2);
      vec2 q2 = vec2(along, up - 0.35) / (pitch * s2);
      vec2 cell = floor(q2) * s2;
      vec2 in2 = fract(q2);
      vec2 h2 = max(0.5 * px / (pitch * s2), vec2(0.0005));
      vec2 off = vec2(0.0, seed);
      float lit = homeLit(cell + off, litAbove, coarse);
      // One window in its wall, then the whole block; either way a pixel takes its share.
      float shape = (clamp(in2.x + h2.x, 0.29, 0.71) - clamp(in2.x - h2.x, 0.29, 0.71)) * (clamp(in2.y + h2.y, 0.34, 0.75) - clamp(in2.y - h2.y, 0.34, 0.75)) / (4.0 * h2.x * h2.y);
      if (coarse > 0.5) {
        vec2 w2 = clamp((h2 - min(in2, 1.0 - in2)) / (2.0 * h2), 0.0, 0.5);
        vec2 side = (step(0.5, in2) * 2.0 - 1.0) * s2;
        lit = lit * (1.0 - w2.x) * (1.0 - w2.y)
          + homeLit(cell + off + vec2(side.x, 0.0), litAbove, 1.0) * w2.x * (1.0 - w2.y)
          + homeLit(cell + off + vec2(0.0, side.y), litAbove, 1.0) * (1.0 - w2.x) * w2.y
          + homeLit(cell + off + side, litAbove, 1.0) * w2.x * w2.y;
        shape = 1.0;
      }
      float room = step(0.35, up) * step(up, eave - 0.25);
      c = mix(c, LAMP * 0.92, lit * shape * room * uNight * (1.0 - near));
    }
    // Darker towards the ground, and at night the street's light climbing the wall. Both are plain
    // gradients: broken into dithered steps they crawled up and down the wall as the camera moved.
    c *= mix(0.8, 1.0, smoothstep(0.0, min(9.0, 0.5 * height), up));
    c += STREET * 0.18 * uNight * (1.0 - smoothstep(0.0, min(7.0, 0.6 * height), up));
  } else if (roof && height > 55.0) {
    // A red lamp or two on the roofs of the tallest, winking.
    float size = max(9.0, 3.0 * pxR);
    vec2 at = abs(fract(vWorld.xz / size) - 0.5) * size;
    float on = step(0.86, hash21(floor(vWorld.xz / size) + seed)) * step(max(at.x, at.y), max(0.7, 0.75 * pxR));
    c = mix(c, vec3(1.0, 0.16, 0.1), on * uNight * step(0.45, fract(uTime * 0.6 + fract(seed * 0.381))));
  }
  c *= planeShadow(vWorld);
  outColor = vec4(pixelFog(c, dist, 1.0), 1.0);
}`,
    { uWall: shared.uWall, uRoof: shared.uRoof, uNearB: { value: 0 } },
  );
}

/* --------------------------------------------------------------- landmarks */

/**
 * Vertex-coloured, flat-lit. The colour's alpha says what kind of surface it is (see the ALPHA_*
 * constants in world/landmarks/builder.ts): 1 is normal, ~0.5 the blinking aircraft light, ~0.69 a
 * window band and ~0.82 a floodlit face. The last two look ordinary by day and light up at night.
 * `fogCap` limits the fog amount (Rangitoto keeps a readable silhouette). `interior` marks a room,
 * which is lit by its own lamps whatever the hour.
 */
export function createLandmarkMaterial(shared: SharedUniforms, fogCap = 1.0, interior = false): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
in vec4 aColor;
out vec3 vWorld;
out vec4 vColor;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    /* glsl */ `
in vec3 vWorld;
in vec4 vColor;
uniform float uFogCap;
uniform float uInterior;
void main() {
  float dist = length(vWorld - cameraPosition);
  if (vColor.a < 0.6) {
    float blink = step(0.55, fract(uTime * 0.8));
    vec3 e = mix(vec3(0.25, 0.02, 0.03), vec3(1.0, 0.18, 0.15), blink);
    outColor = vec4(e, 1.0);
    return;
  }
  vec3 n = flatNormal(vWorld);
  vec3 c = vColor.rgb * lambert3(n);
  vec3 lamp = vColor.rgb * vec3(1.06, 1.0, 0.9);
  if (vColor.a < 0.9) {
    // window bands glow warm at night; floodlit faces show in their own light instead of the moon's
    c = mix(c, vColor.a < 0.75 ? vec3(1.0, 0.82, 0.45) : lamp, uNight);
  }
  c = mix(c, lamp, uInterior * uNight);
  // Out of doors only: nothing flies over the inside of a room.
  if (uInterior < 0.5) c *= planeShadow(vWorld);
  outColor = vec4(pixelFog(c, dist, uFogCap), 1.0);
}`,
    { uFogCap: { value: fogCap }, uInterior: { value: interior ? 1 : 0 } },
  );
}

/* ----------------------------------------------------------------- ambient */

/**
 * Boats and bridge traffic: instanced box models (render/boxes.ts with display colours), flat-lit and
 * fogged like everything else. aGlow marks a model's lamps, which are just paint by day and shine
 * at night: 1 a white head or mast light, 2 a red tail light, 3 a warm cabin window. An instance
 * colour, when the mesh has one, tints the paint (aGlow 0) but not the lamps, and not the parts
 * marked 4: fittings that keep their own colour whatever the hull is painted.
 */
export function createAmbientMaterial(shared: SharedUniforms): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
in vec3 aTint;
in float aGlow;
out vec3 vWorld;
out vec3 vColor;
out float vGlow;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vGlow = aGlow;
  vColor = aTint;
#ifdef USE_INSTANCING_COLOR
  if (aGlow < 0.5) vColor *= instanceColor;
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    /* glsl */ `
in vec3 vWorld;
in vec3 vColor;
in float vGlow;
void main() {
  float dist = length(vWorld - cameraPosition);
  vec3 c = vColor * lambert3(flatNormal(vWorld));
  if (vGlow > 0.5 && vGlow < 3.5) {
    vec3 lamp = vGlow < 1.5 ? vec3(1.0, 0.96, 0.78) : (vGlow < 2.5 ? vec3(1.0, 0.16, 0.12) : vec3(1.0, 0.82, 0.45));
    c = mix(c, lamp, uNight);
  } else {
    c *= planeShadow(vWorld);
  }
  outColor = vec4(pixelFog(c, dist, 1.0), 1.0);
}`,
  );
}

/* ------------------------------------------------------------------- roads */

/**
 * Road ribbons (world/ribbons.ts). The mesh is a plain strip; everything that makes it a road is
 * painted here from two numbers on each vertex, how far across the road it is and how far along:
 * the seal with its patches, the kerb and footpath, edge lines, the centre line and lane dashes,
 * rail with its sleepers, and at night the pools of light under the lamps of main roads.
 *
 * Only what is near the camera is drawn (uRibbonR, with a dithered edge); beyond that the roads
 * painted into the ground image take over. Painted lines are drawn by how much of a pixel they
 * cover and are dropped once a pixel is wider than a lane marking can survive, so nothing sparkles.
 */
export function createRibbonMaterial(shared: SharedUniforms): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
in float aAcross;
in float aAlong;
in float aHalf;
in vec4 aInfo;
out vec3 vWorld;
out float vAcross;
out float vAlong;
out float vHalf;
flat out vec4 vInfo;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vAcross = aAcross;
  vAlong = aAlong;
  vHalf = aHalf;
  vInfo = aInfo;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    /* glsl */ `
in vec3 vWorld;
in float vAcross;
in float vAlong;
in float vHalf;
flat in vec4 vInfo;
uniform float uRibbonR;
uniform float uDetail;
const float LANE = 3.3;

void main() {
  float dist = length(vWorld - cameraPosition);
  float dither = bayer4(gl_FragCoord.xy);
  float gate = uDetail * (1.0 - smoothstep(0.72 * uRibbonR, uRibbonR, dist));
  if (gate <= dither) discard;

  int cls = int(vInfo.x + 0.5);
  float lanes = vInfo.y;
  int flags = int(vInfo.z + 0.5);
  bool oneway = (flags & 1) != 0;
  bool marked = (flags & 2) != 0;
  float path = vInfo.w * 0.1;
  float a = abs(vAcross);
  float pxA = max(fwidth(vAcross), 0.0001);
  float pxL = max(fwidth(vAlong), 0.0001);
  // Markings are 10 to 25 cm wide: past this they are gone, not a scatter of dots.
  float fine = 1.0 - smoothstep(0.3, 0.7, pxA);

  vec3 c;
  float line = 0.0;
  vec3 paint = vec3(0.9, 0.89, 0.84);
  if (cls == 15) {
    // Rail: ballast, sleepers, and the two rails.
    c = vec3(0.45, 0.42, 0.38);
    float sleeper = step(0.55, fract(vAlong / 1.5)) * step(a, 1.3);
    c *= 1.0 - 0.28 * sleeper * keep(pxL, 1.5);
    line = painted(a - 0.72, 0.1, pxA) * fine;
    paint = vec3(0.66, 0.67, 0.7);
  } else {
    // Seal: newer on motorways, greyer on back streets, in patches a lane wide and a few metres long.
    c = cls >= 13 ? vec3(0.4, 0.37, 0.36) : (cls >= 8 ? vec3(0.32, 0.32, 0.35) : (cls <= 1 ? vec3(0.43, 0.42, 0.42) : vec3(0.36, 0.36, 0.39)));
    float worn = hash21(floor(vec2(vAlong / 6.0, (vAcross + 60.0) / LANE)) + vInfo.xy);
    c *= 1.0 + (worn - 0.5) * 0.1 * keep(pxL, 6.0);
    if (path > 0.0) {
      if (a > vHalf) {
        // Footpath: pale concrete with a joint every two metres.
        float joint = step(fract(vAlong / 2.0), 0.1) * keep(pxL, 2.0);
        c = vec3(0.7, 0.68, 0.63) * (1.0 - 0.14 * joint);
      }
      // The kerb between them.
      float kerb = painted(a - vHalf, 0.14, pxA) * (1.0 - smoothstep(0.5, 1.4, pxA));
      c = mix(c, vec3(0.82, 0.81, 0.76), kerb);
    }
    if (marked) {
      // Edge lines on main roads.
      if (cls >= 8) line = painted(a - (vHalf - 0.45), 0.1, pxA);
      // Lane boundaries sit every lane-width across; with an even number of lanes one is the centre.
      float even = 1.0 - mod(lanes, 2.0);
      float shift = even > 0.5 ? 0.0 : LANE * 0.5;
      float d = abs(mod(a + shift + LANE * 0.5, LANE) - LANE * 0.5);
      float dash = mix(0.3, step(fract(vAlong / 10.0), 0.3), keep(pxL, 10.0));
      if (a < vHalf - 1.2) {
        float on = painted(d, 0.12, pxA);
        bool centre = !oneway && even > 0.5 && a < LANE * 0.5;
        if (centre) on *= cls >= 6 ? (lanes > 3.5 ? 1.0 : dash) : 0.0;
        else on *= (lanes > 2.5 || (oneway && lanes > 1.5)) ? dash : 0.0;
        line = max(line, on);
      }
      line *= fine;
    }
  }
  c = mix(c, paint, step(dither, line * 0.999));

  vec3 n = flatNormal(vWorld);
  c *= mix(uAmbient, lambert3(n), 0.45);
  if (cls >= 8 && cls != 15) {
    // Street lamps: a warm pool every forty metres, alternate sides.
    float along = mod(vAlong, 40.0) - 20.0;
    float side = mod(floor(vAlong / 40.0), 2.0) < 0.5 ? 1.0 : -1.0;
    float pool = (1.0 - smoothstep(3.0, 15.0, length(vec2(along, vAcross - side * vHalf * 0.6))));
    c = mix(c, c * vec3(2.6, 2.1, 1.3) + vec3(0.05, 0.035, 0.01), pool * uNight * 0.85);
  }
  c *= planeShadow(vWorld);
  outColor = vec4(pixelFog(c, dist, 1.0), 1.0);
}`,
    { uRibbonR: { value: 0 }, uDetail: { value: 0 } },
    { side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 },
  );
}

/* ------------------------------------------------------------------- trees */

/**
 * Trees (world/trees.ts): one mesh per species, drawn once for every tree near the camera. Each
 * instance is a place, a height and the tree's own number; the vertex stage stands the unit tree
 * there, as tall as that, turned and widened a little by its number. Crowns are lit in the same
 * three steps as everything else. `bloom` (pohutukawa only) scatters crimson over the crown.
 */
export function createTreeMaterial(shared: SharedUniforms, crown: string, bloom = 0): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
in float aTone;
in vec4 aTree;
in float aSeed;
out vec3 vWorld;
out vec3 vLocal;
out float vTone;
flat out float vSeed;
void main() {
  float s = aSeed / 255.0;
  float a = s * 6.2832;
  float wide = aTree.w * (0.85 + 0.3 * fract(s * 7.31));
  vec3 p = vec3(position.x * cos(a) - position.z * sin(a), position.y, position.x * sin(a) + position.z * cos(a));
  vLocal = vec3(p.x * wide, p.y * aTree.w, p.z * wide);
  vec4 wp = modelMatrix * vec4(aTree.xyz + vLocal, 1.0);
  vWorld = wp.xyz;
  vTone = aTone;
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    /* glsl */ `
in vec3 vWorld;
in vec3 vLocal;
in float vTone;
flat in float vSeed;
uniform vec3 uCrown;
uniform float uBloom;
uniform float uTreeR;
uniform float uDetail;
void main() {
  float dist = length(vWorld - cameraPosition);
  // They come in through a dither at the edge of their reach, not all at once.
  float gate = uDetail * (1.0 - smoothstep(0.8 * uTreeR, uTreeR, dist));
  if (gate <= bayer4(gl_FragCoord.xy)) discard;
  vec3 n = flatNormal(vWorld);
  vec3 c;
  if (vTone < 0.01) {
    c = vec3(0.36, 0.27, 0.2);
  } else {
    // No two trees quite the same green.
    c = uCrown * vTone * (0.88 + 0.24 * fract(vSeed * 0.618));
    if (uBloom > 0.0) {
      // Flowers: crimson in patches over the outside of the crown, more of them as the season comes on.
      float h = hash21(floor(vLocal.xz * 1.6 + vLocal.y * 2.3) + vSeed);
      c = mix(c, vec3(0.72, 0.08, 0.16), step(1.0 - 0.5 * uBloom, h));
    }
  }
  c *= lambert3(n) * planeShadow(vWorld);
  outColor = vec4(pixelFog(c, dist, 1.0), 1.0);
}`,
    { uCrown: { value: col(crown) }, uBloom: { value: bloom }, uTreeR: { value: 0 }, uDetail: { value: 0 } },
  );
}

/* ------------------------------------------------------------------- plane */

/**
 * The plane: one mesh of coloured boxes (flight/plane.ts), lit by the same three steps of light as
 * the city. Each vertex says which part it belongs to and where that part hinges, so the control
 * surfaces, the propeller and the boost flame all move here, in the vertex stage, in one draw call.
 *
 *   aPart  0 airframe  1 propeller  2 left aileron  3 right aileron  4 elevator  5 rudder
 *          6 boost flame  7 propeller disc
 *   aGlow  0 paint  1 red nav light  2 green nav light  3 strobe  4 landing light  5 flame
 *
 * uSurf is (aileron, elevator, rudder) in radians: positive rolls right, pitches up, yaws right.
 */
export function createPlaneMaterial(shared: SharedUniforms): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
in vec3 aTint;
in float aGlow;
in float aPart;
in vec3 aPivot;
uniform float uProp;
uniform vec3 uSurf;
uniform float uBoost;
out vec3 vWorld;
out vec3 vColor;
out float vGlow;
out float vPart;
out vec2 vDisc;
vec3 turnX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 turnY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
vec3 turnZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
void main() {
  vec3 p = position - aPivot;
  int part = int(aPart + 0.5);
  // Every surface hinges at its leading edge and trails towards the tail (+z).
  if (part == 1) p = turnZ(p, uProp);
  else if (part == 2) p = turnX(p, uSurf.x);
  else if (part == 3) p = turnX(p, -uSurf.x);
  else if (part == 4) p = turnX(p, -uSurf.y);
  else if (part == 5) p = turnY(p, uSurf.z);
  else if (part == 6) p *= vec3(step(0.001, uBoost), step(0.001, uBoost), uBoost);
  vDisc = p.xy;
  vec4 wp = modelMatrix * vec4(p + aPivot, 1.0);
  vWorld = wp.xyz;
  vColor = aTint;
  vGlow = aGlow;
  vPart = aPart;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    /* glsl */ `
in vec3 vWorld;
in vec3 vColor;
in float vGlow;
in float vPart;
in vec2 vDisc;
void main() {
  if (vPart > 6.5) {
    // The spinning propeller as a see-through disc: a ring of scattered pixels.
    float r = length(vDisc);
    if (r > 2.3 || r < 0.55 || bayer4(gl_FragCoord.xy) > 0.22) discard;
    outColor = vec4(vec3(0.2, 0.21, 0.24) * mix(vec3(1.0), uAmbient, 0.6), 1.0);
    return;
  }
  // Mostly the world's light, with a little of its own so it never sinks into the night.
  vec3 own = mix(vec3(1.0), uAmbient, 0.5);
  vec3 c = vColor * mix(lambert3(flatNormal(vWorld)), own, 0.25);
  if (vGlow > 0.5) {
    float blink = 0.55 + 0.45 * sin(uTime * 9.0);
    if (vGlow < 1.5) c = vec3(1.0, 0.19, 0.19) * (0.6 + 0.4 * blink);
    else if (vGlow < 2.5) c = vec3(0.21, 1.0, 0.48) * (0.6 + 0.4 * (1.0 - blink));
    else if (vGlow < 3.5) c = mix(c, vec3(1.0), step(0.88, fract(uTime * 0.8)));
    else if (vGlow < 4.5) c = mix(c, vec3(1.0, 0.96, 0.8), uNight);
    else c = vColor;
  }
  outColor = vec4(c, 1.0);
}`,
    { uProp: { value: 0 }, uSurf: { value: new Vector3() }, uBoost: { value: 0 } },
  );
}

/* ------------------------------------------------------------------ portal */

/**
 * A ring of the jump (flight/portal.ts): one square facing along the plane's path, drawn as a
 * ring of the stop's colour that is not quite round, with a halo of dither and flecks flying off
 * it. Two of them make a doorway (flight/portalJump.ts). Through the near one (uDisc 1) is the
 * view from the far one: a picture of the scene drawn from the other side (uView), shown small
 * while the ring is far off and pixel for pixel by the time it fills the screen, which is the
 * moment the camera is carried across. The far one (uDisc 0) is clear, with the same rim, so the
 * one takes over from the other without a join. Hard pixels throughout: what thins out does it
 * by dither, as everything else here does.
 */
export function createPortalMaterial(shared: SharedUniforms): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
out vec2 vP;
flat out vec2 vCentre;
flat out float vRpx;
uniform vec2 uRes;
void main() {
  vP = position.xy;
  mat4 mv = viewMatrix * modelMatrix;
  vec4 c = projectionMatrix * mv * vec4(0.0, 0.0, 0.0, 1.0);
  // The hole's middle and its radius on the screen, in pixels. Right at the ring (or past it)
  // there is no middle to speak of: the hole is the whole view.
  float depth = -(mv * vec4(0.0, 0.0, 0.0, 1.0)).z;
  vCentre = c.w > 0.5 ? (c.xy / c.w * 0.5 + 0.5) * uRes : uRes * 0.5;
  vRpx = 0.58 * length(modelMatrix[0].xyz) * projectionMatrix[1][1] * uRes.y * 0.5 / max(depth, 0.5);
  gl_Position = projectionMatrix * mv * vec4(position, 1.0);
}`,
    /* glsl */ `
in vec2 vP;
flat in vec2 vCentre;
flat in float vRpx;
uniform vec3 uColor;
uniform vec3 uAlt;
uniform float uOpen;
uniform float uDisc;
uniform float uSeed;
uniform vec2 uRes;
uniform float uWide;
uniform sampler2D uView;
const vec3 INK = vec3(0.043, 0.110, 0.125);
void main() {
  float d = bayer4(gl_FragCoord.xy);
  if (uOpen < 0.97 && d > uOpen * 1.15) discard;
  // Drawn by hand: a little squashed, a little tilted, never quite round, and redrawn a few
  // times a second the way a held line wavers. (The square is one and a half ring radii from
  // middle to edge: q is 1 at the ring's outer edge.)
  vec2 p = vP * 1.5;
  vec2 r = vec2((p.x * 0.9759 + p.y * 0.2182) / 0.95, -p.x * 0.2182 + p.y * 0.9759);
  float th = atan(r.y, r.x);
  float beat = floor(uTime * 9.0) * 0.37;
  float wob = 1.0 + 0.03 * sin(3.0 * th + 0.7 + uSeed + beat) + 0.018 * sin(5.0 * th + 2.1 + uSeed * 2.0 - beat * 1.7) + 0.01 * sin(9.0 * th + 4.0 + uSeed + beat * 2.3);
  float q = length(r) / wob;
  float inner = 0.87 + 0.02 * sin(7.0 * th + uSeed * 3.0);
  vec3 c;
  float a = 1.0;
  if (q > 1.0) {
    // The halo: hard pixels thinning out from the rim, and flecks in some of 36 directions,
    // each flying out and shrinking as it goes.
    float g = 1.0 - (q - 1.0) / 0.5;
    float turn = th / 6.2831853 + 0.5;
    float lane = floor(turn * 36.0);
    float across = abs(fract(turn * 36.0) - 0.5);
    float seed = hash21(vec2(lane, 3.0 + uSeed));
    float along = fract(seed * 17.0 + uTime * (0.6 + seed));
    bool fleck = seed > 0.5 && across < 0.22 && abs(q - (1.04 + along * 0.42)) < 0.05 * (1.0 - along);
    if (fleck) c = mix(uAlt, uColor, step(0.45, along));
    else if (g > 0.0 && g * g * 0.8 > d) c = g > 0.8 ? uAlt : uColor;
    else discard;
  } else if (q > inner) {
    // The rim: a light line inside, the stop's colour, and a dark line outside.
    float k = (q - inner) / (1.0 - inner);
    c = k < 0.22 ? uAlt : (k > 0.84 ? mix(uColor, INK, 0.55) : ((k < 0.42 && d > 0.5) ? uAlt : uColor));
  } else {
    float qn = q / inner;
    // Light catching the inside of the rim, on both rings alike.
    bool lit = qn > 0.9 && (qn - 0.9) / 0.1 > d;
    if (uDisc < 0.5) {
      if (!lit) discard;
      c = uAlt;
      a = 0.55;
    } else {
      // The other place. While the ring is small on the screen (uWide 0) it holds the middle
      // of the picture, drawn small: the picture is then taken looking at the stop, so that is
      // the stop and what is round it. As the ring grows (uWide to 1) that eases to the picture
      // as it is, pixel for pixel, which it must be by the time the camera goes through.
      float m = max(1.0, mix(0.42 * min(uRes.x, uRes.y) / vRpx, 1.0, uWide));
      vec2 focus = mix(uRes * 0.5, vCentre, uWide);
      // It bends a little at the edge, like a lens, until it is a window.
      float bend = 1.0 + 0.1 * (1.0 - uWide) * max(0.0, qn - 0.7) / 0.3;
      vec2 at = focus + (gl_FragCoord.xy - vCentre) * m * bend;
      c = texture(uView, clamp(at / uRes, vec2(0.002), vec2(0.998))).rgb;
      // Drawn small it would come out smooth, which nothing else here is: back to a few tones, dithered.
      if (m > 1.02) c = floor(c * 11.0 + d) / 11.0;
      if (lit) c = mix(c, uAlt, 0.55);
    }
  }
  outColor = vec4(c, a);
}`,
    {
      uColor: { value: col(ACCENTS.kowhai) },
      uAlt: { value: col(ACCENTS.cream) },
      uOpen: { value: 0 },
      uDisc: { value: 1 },
      uSeed: { value: 0 },
      uRes: { value: new Vector2(640, 360) },
      uWide: { value: 0 },
      uView: { value: null },
    },
    // Drawn with the see-through things, and last of them (flight/portal.ts), so that the icons of
    // other stops, which ignore depth, do not show on the ring's surface.
    { side: DoubleSide, transparent: true },
  );
}

/* ----------------------------------------------------------------- beacons */

export interface BeaconUniforms {
  uColor: { value: Color };
  uActive: { value: number };
  /** 1 the moment the plane reaches the stop, falling to 0 over a second or two (render/beacons.ts). */
  uFlare: { value: number };
}

export function createColumnMaterial(shared: SharedUniforms, color: PaletteKey): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
out vec3 vWorld;
out float vH;
out vec3 vNrm;
uniform float uHeight;
void main() {
  vH = position.y / uHeight;
  vNrm = normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${FAR_CLAMP}
}`,
    /* glsl */ `
in vec3 vWorld;
in float vH;
in vec3 vNrm;
uniform vec3 uColor;
uniform float uActive;
uniform float uFlare;
uniform float uHeight;
void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec2 hv = normalize(toCam.xz + vec2(1e-5));
  float rim = abs(dot(normalize(vNrm.xz + vec2(1e-5)), hv));
  // On arrival the stripes race up the column and it burns brighter.
  float stripe = step(0.5, fract(vWorld.y / 16.0 - uTime * (0.4 + 2.6 * uFlare)));
  float pulse = 0.5 + 0.5 * sin(uTime * 3.0);
  float boost = 1.0 + uActive * (0.55 + 0.45 * pulse) + 1.6 * uFlare;
  float a = (0.20 + 0.26 * stripe) * pow(max(1.0 - vH, 0.0), 1.2);
  a *= (0.4 + 0.6 * rim) * boost;
  a *= mix(1.0, 0.75, smoothstep(1500.0, 4500.0, dist));
  a = clamp(a, 0.0, 1.0);
  a = floor(a * 6.0 + bayer4(gl_FragCoord.xy)) / 6.0;
  vec3 c = uColor * (1.0 + 0.35 * stripe + 0.25 * uActive + 0.5 * uFlare);
  outColor = vec4(c, a);
}`,
    {
      uColor: { value: col(ACCENTS[color]) },
      uActive: { value: 0 },
      uFlare: { value: 0 },
      uHeight: { value: 700 },
    },
    {
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    },
  );
}

export function createRingMaterial(shared: SharedUniforms, color: PaletteKey, radius: number): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
out vec3 vWorld;
out vec2 vLocal;
void main() {
  vLocal = position.xz;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  ${FAR_CLAMP}
}`,
    /* glsl */ `
in vec3 vWorld;
in vec2 vLocal;
uniform vec3 uColor;
uniform float uActive;
uniform float uFlare;
uniform float uRadius;
void main() {
  float dist = length(cameraPosition - vWorld);
  float r = length(vLocal) / uRadius;
  float ph = fract(uTime * 0.5);
  float rp = 0.25 + 0.75 * ph;
  float pulse = step(abs(r - rp), 0.05 + 0.02 * uActive) * (1.0 - ph);
  float edge = step(0.9, r) * step(r, 1.0);
  float disc = 0.12 * step(r, 1.0);
  // On arrival: two rings run out from the middle to the edge, one behind the other (the ring
  // itself is drawn larger for the moment, in render/beacons.ts, so they travel a long way).
  float out1 = 1.0 - uFlare;
  float out2 = out1 * 1.6 - 0.35;
  float burst = uFlare * (step(abs(r - out1), 0.05) + step(abs(r - out2), 0.035) * step(0.0, out2));
  float a = (disc + edge * 0.6 + pulse * 0.8) * (1.0 + uActive * 0.8) + burst;
  a = clamp(a, 0.0, 1.0);
  a = floor(a * 5.0 + bayer4(gl_FragCoord.xy)) / 5.0;
  outColor = vec4(uColor * 1.2, a);
}`,
    {
      uColor: { value: col(ACCENTS[color]) },
      uActive: { value: 0 },
      uFlare: { value: 0 },
      uRadius: { value: radius },
    },
    { transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide },
  );
}

export function createIconMaterial(shared: SharedUniforms, tex: Texture, pxSize: number): ShaderMaterial {
  return make(
    shared,
    /* glsl */ `
out vec2 vUv;
uniform vec3 uCenter;
uniform float uPxSize;
void main() {
  vUv = uv;
  vec4 cv = viewMatrix * vec4(uCenter, 1.0);
  float dist = max(-cv.z, 0.5);
  float worldPerPx = 2.0 * dist / (projectionMatrix[1][1] * uResY);
  // Where the icon's centre lands on screen, before the quad is spread around it.
  vec4 centre = projectionMatrix * cv;
  cv.xy += position.xy * uPxSize * worldPerPx;
  gl_Position = projectionMatrix * cv;
  ${FAR_CLAMP}
  // Under the title card: drop the whole icon (all four corners agree, so it never half-shows).
  if (centre.w > 0.0 && centre.x / centre.w < uIconClipLeft) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`.replace('void main', 'uniform float uResY;\nuniform float uIconClipLeft;\nvoid main'),
    /* glsl */ `
in vec2 vUv;
uniform sampler2D uTex;
uniform float uActive;
void main() {
  vec4 t = texture(uTex, vUv);
  if (t.a < 0.5) discard;
  float pulse = 0.5 + 0.5 * sin(uTime * 4.0);
  vec3 c = t.rgb * (1.0 + uActive * (0.25 + 0.35 * pulse));
  outColor = vec4(c, 1.0);
}`,
    {
      uTex: { value: tex },
      uCenter: { value: new Vector3() },
      uPxSize: { value: pxSize },
      uActive: { value: 0 },
    },
    // Drawn over the scene so a building or hill in front never clips the icon.
    { transparent: true, depthWrite: false, depthTest: false, side: DoubleSide },
  );
}
