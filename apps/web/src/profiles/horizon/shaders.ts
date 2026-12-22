export const MAX_SUNS = 24;

export const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Lights the scene once per dither cell and decides which cells are on. Lengths are CSS pixels. */
export const FIELD_SHADER = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uCell, uApex, uRadius, uTurn, uTime, uDark;
uniform vec3 uInk, uWarn, uFail;
uniform vec3 uFace[2];   // ground colour of the two worlds nearest the view
uniform float uSeam;     // where the first gives way to the second, in u
uniform int uCount;
uniform vec4 uSun[${MAX_SUNS}];   // x, y, energy, clock offset
uniform vec3 uColor[${MAX_SUNS}];
uniform vec3 uMood[${MAX_SUNS}];  // working, calling, failed
out vec4 cellOut;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, gain = 0.5;
  for (int i = 0; i < 4; i++) { sum += gain * noise(p); p = p * 2.03 + 17.0; gain *= 0.5; }
  return sum;
}
float bell(float d, float width) { d /= width; return exp(-d * d); }
float bayer(ivec2 c) {
  int v = 0;
  for (int bit = 0; bit < 3; bit++) {
    int x = (c.x >> bit) & 1, y = (c.y >> bit) & 1;
    v |= (((x ^ y) << 1) | y) << (2 * (2 - bit));
  }
  return (float(v) + 0.5) / 64.0;
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec2 p = vec2((float(cell.x) + 0.5) * uCell, uSize.y - (float(cell.y) + 0.5) * uCell);
  float W = uSize.x, H = uSize.y;

  // A failed role tears the picture: rows around it slip sideways.
  for (int i = 0; i < uCount; i++) {
    float torn = uMood[i].z * bell(p.y - uSun[i].y, 0.05 * H) * bell(p.x - uSun[i].x, 0.13 * W);
    float slip = hash(vec2(floor(float(cell.y) / 2.0), 7.0)) - 0.5;
    p.x += torn * slip * step(0.3, abs(slip)) * 80.0;
  }

  float R = uRadius * W, fromCenter = p.x - 0.5 * W;
  float limb = uApex * H + R - sqrt(max(R * R - fromCenter * fromCenter, 0.0));
  float h = limb - p.y;
  float depth = max(-h, 0.0) / H;
  float ground = step(h, 0.0);
  float u = p.x / W - 0.5 + uTurn;

  // The planet by night. Clouds flatten towards the horizon, as seen from orbit.
  float clouds = fbm(vec2(u * 4.0, sqrt(depth) * 13.0));
  float light = mix(
    0.34 * exp(-h / (0.055 * H)) * (0.45 + 0.75 * noise(vec2(u * 3.0, 2.0))),
    0.30 * exp(-depth / 0.012) + (0.05 + 0.95 * clouds * clouds) * exp(-depth * 3.6) * 0.8,
    ground);

  // Stars turn slower than the ground.
  vec2 sky = vec2(float(cell.x) + floor(uTurn * W * 0.22 / uCell), float(cell.y));
  float star = step(0.9984, hash(sky * 0.137)) * step(0.09 * H, h);

  vec3 color = vec3(0.0);
  float colored = 0.0, core = 0.0, signal = 0.0;
  for (int i = 0; i < uCount; i++) {
    vec2 sun = uSun[i].xy;
    float energy = uSun[i].z;
    float working = uMood[i].x, calling = uMood[i].y, failed = uMood[i].z;
    float dx = p.x - sun.x, r = distance(p, sun);

    // Low suns smear along the crest; a risen one is a round star with a flare.
    float sunFromCenter = sun.x - 0.5 * W;
    float above = uApex * H + R - sqrt(max(R * R - sunFromCenter * sunFromCenter, 0.0)) - sun.y;
    vec2 blob = vec2(dx / mix(2.4, 1.0, calling), h - above);
    float disc = 2.3 * bell(length(blob), 0.0165 * H * (0.45 + 0.55 * energy)) * smoothstep(0.1, 0.6, energy) * (1.0 - failed);
    disc += calling * (1.5 * exp(-abs(dx) / (0.022 * W)) * bell(p.y - sun.y, 0.004 * H)
      + 1.3 * exp(-abs(p.y - sun.y) / (0.026 * H)) * bell(dx, 0.0028 * W));
    float halo = 0.55 * exp(-r / (0.075 * W)) * mix(1.0, 0.7, ground);
    float crest = (0.55 + 0.75 * working) * exp(-abs(dx) / (0.11 * W)) * bell(h, 0.005 * H);
    float glints = ground * (0.9 + 0.7 * working) * exp(-abs(dx) / (0.15 * W)) * exp(-depth / 0.085)
      * smoothstep(0.42, 0.68, fbm(vec2(u * 2.6 + float(i), depth * 62.0 - abs(dx) / W * 7.0)));
    float lit = energy * (halo + crest + glints) + energy * disc;

    // Working: light runs out along the crest.
    float run = fract(uTime * 0.17 + uSun[i].w);
    lit += working * 1.5 * (1.0 - run) * bell(abs(dx) - run * 0.27 * W, 0.012 * W) * bell(h + 0.003 * H, 0.012 * H);

    // Calling: a beam holds the sun up, and rings go out from it.
    float ring = fract(uTime * 0.24 + uSun[i].w);
    float beam = step(sun.y, p.y) * (1.0 - ground) * bell(dx, 0.0035 * W);
    float beacon = calling * (0.9 * beam
      + 0.85 * (1.0 - ring) * bell(r - ring * 0.2 * W, 0.007 * W) * mix(1.0, 0.35, ground));

    // Failed: an eclipse.
    float rim = 0.032 * H;
    float eclipse = failed * 1.3 * bell(r - rim, 0.006 * H);
    light *= 1.0 - failed * smoothstep(rim, rim * 0.75, r);
    lit *= 1.0 - failed * smoothstep(rim, rim * 0.75, r);

    light += lit + beacon + eclipse;
    core = max(core, energy * disc);
    signal = max(signal, max(energy * disc, max(beacon, eclipse)));
    color += uColor[i] * lit + uWarn * beacon + uFail * (eclipse + failed * 0.5 * lit);
    colored += lit + beacon + eclipse + failed * 0.5 * lit;
  }

  // Quiet behind the headline and the composer.
  vec2 q = (p - vec2(0.5 * W, 0.45 * H)) / vec2(min(0.48 * W, 440.0), 0.2 * H);
  light *= mix(0.1, 1.0, smoothstep(0.75, 1.3, length(q)));
  star *= smoothstep(0.9, 1.3, length(q));

  float on = max(step(bayer(cell), light), star);
  // The colour belongs to the ground, so it turns in with its world.
  vec3 base = mix(uFace[0], uFace[1], smoothstep(uSeam - 0.22, uSeam + 0.22, u));
  vec3 paint = mix(base, color / max(colored, 1e-4), smoothstep(0.02, 0.4, colored) * 0.9);
  // On dark the middle of a sun burns out to white; on light it stays pure colour.
  paint = mix(paint, uInk, uDark * smoothstep(0.7, 1.5, core));
  float level = max(0.26 + 0.74 * min(light / 1.9, 1.0), star * 0.5);

  // The composer's column is veiled down to the bottom, a sun's own light less than the planet.
  float column = 1.0 - smoothstep(min(180.0, 0.15 * W), min(600.0, 0.5 * W), abs(fromCenter));
  float veil = mix(1.0, mix(0.3, 0.7, smoothstep(0.15, 0.7, signal)), column);
  // Alpha carries the dot's size in its top two bits: a veiled dot fades without shrinking.
  float size = floor(smoothstep(0.7, 0.98, level) * 3.0 + 0.5);
  cellOut = vec4(paint, on * (size * 64.0 + floor(level * veil * 63.0 + 0.5)) / 255.0);
}`;

/** Draws each lit cell as a dot; the brightest cells fill and join. */
export const DOT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform float uCellPx, uStrength;
out vec4 pixel;
void main() {
  vec2 at = gl_FragCoord.xy / uCellPx;
  vec4 cell = texelFetch(uField, ivec2(at), 0);
  vec2 off = abs(fract(at) - 0.5);
  float bits = floor(cell.a * 255.0 + 0.5);
  float size = mix(0.25, 0.5, floor(bits / 64.0) / 3.0);
  float inside = step(max(off.x, off.y), size);
  float alpha = mod(bits, 64.0) / 63.0 * inside * uStrength;
  pixel = vec4(cell.rgb * alpha, alpha);
}`;
