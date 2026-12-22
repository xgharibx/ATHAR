/**
 * The programs the graphics chip runs to make the classic sky. Nothing here is a
 * picture: the Milky Way, the clouds and the mist are worked out from noise, so
 * they never repeat in front of anyone and never stop changing.
 *
 * Order of work: the noise and the Milky Way once, at the start; then for each
 * picture the air (clouds and mist, small), the sky behind, the stars, the Moon,
 * and the air in front of them.
 */
import { CALM_EDGE, QUIET_EDGE } from "./skyMath";

const PRECISION = `precision highp float;
`;

/** A whole sheet; `at` runs from 0 to 1, up. */
export const SHEET_VERTEX = `
attribute vec2 a;
varying vec2 at;
void main() {
  at = a * 0.5 + 0.5;
  gl_Position = vec4(a, 0.0, 1.0);
}`;

/** Noise that joins up with itself after `per` cells. */
const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 slope(vec2 p) { float a = 6.2831853 * hash(p); return vec2(cos(a), sin(a)); }
// Whole cells only: a chip may work out 7 / 7 as a hair under 1, and then the ends do not join.
vec2 turned(vec2 i, vec2 per) { return floor(mod(i + 0.5, per)); }
float wave(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = turned(i, per), b = turned(i + 1.0, per);
  return mix(mix(dot(slope(a), f), dot(slope(vec2(b.x, a.y)), f - vec2(1.0, 0.0)), u.x),
             mix(dot(slope(vec2(a.x, b.y)), f - vec2(0.0, 1.0)), dot(slope(b), f - 1.0), u.x), u.y);
}
float waves(vec2 p, vec2 per) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * wave(p, per); p *= 2.0; per *= 2.0; a *= 0.52; }
  return s;
}`;

/** Red: heaped cloud. Green: smooth mist. Blue: the fine crumble of a cloud's edge. Alpha: where the weather is. */
export const NOISE_SIZE = 512;
export const NOISE_FRAGMENT = `${PRECISION}
varying vec2 at;
${NOISE}
float cells(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)), c = turned(i + o, vec2(per)) + per * 7.0;
    vec2 q = o + vec2(hash(c), hash(c + 57.0)) - f;
    d = min(d, dot(q, q));
  }
  return 1.0 - sqrt(d);
}
float heaps(vec2 p, float k) { return cells(p * k, k) * 0.6 + cells(p * k * 2.0, k * 2.0) * 0.27 + cells(p * k * 4.0, k * 4.0) * 0.13; }
void main() {
  float rolling = waves(at * 4.0, vec2(4.0)) + 0.5, heap = heaps(at, 5.0);
  // Mostly rolling, and only a little heaped: too much of the second and its round cells show.
  float cloud = clamp(rolling * 0.92 + (heap - 0.6) * 0.42 + 0.04, 0.0, 1.0);
  float mist = clamp(waves(at * 3.0 + 0.5, vec2(3.0)) * 1.15 + 0.5, 0.0, 1.0);
  float weather = clamp(wave(at * 2.0, vec2(2.0)) * 0.9 + wave(at * 4.0 + 0.3, vec2(4.0)) * 0.4 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(cloud, mist, heaps(at, 12.0), weather);
}`;

/**
 * The Milky Way, unrolled: across is the way round the pole, up is away from it.
 * Red: the light of stars too many to see apart. Green: dust that hides them.
 * Blue: clouds where stars are born. Alpha: how warm the light is.
 */
export const bandSize = (w: number): [number, number] => (w < 700 ? [1024, 1024] : [2048, 1024]);
export const BAND_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform vec3 size;
uniform vec2 arch;
${NOISE}
void main() {
  // Cells of about 250 pixels, a whole number of them round the slice.
  vec2 c = vec2(at.x * size.z, at.y * size.y / size.x * size.z), per = vec2(size.z, 64.0);
  vec2 warp = vec2(waves(c + 3.7, per), waves(c + vec2(0.0, 21.3), per));
  float bend = waves(vec2(c.x, 40.5), per) * 0.5;
  float y = (at.y * size.y - arch.x) / arch.y - bend;
  float swell = 1.0 + 0.7 * waves(c + vec2(0.0, 33.0), per);
  float body = exp(-y * y / (0.6 * swell)), skirt = exp(-abs(y) * 0.95);
  // Star clouds: broad heaps of light, mottled ever more finely, down to a powder of stars.
  float heap = waves(c * 2.0 + warp * 0.5, per * 2.0), mottle = waves(c * 7.0 + warp, per * 7.0);
  float bright = 0.6 + 0.4 * cos(6.2831853 * (at.x - 0.36));
  float glow = body * (0.3 + 1.15 * smoothstep(-0.34, 0.42, heap)) * (0.5 + 0.6 * bright) + skirt * 0.13 * (0.8 + heap);
  glow *= 0.86 + 0.9 * mottle;
  // The great rift: heaps of dust drawn out along the middle, with soft torn edges.
  float ry = y + waves(c + vec2(0.0, 50.0), per) * 1.1;
  float dark = waves(c * vec2(2.0, 3.0) + warp * 0.8 + vec2(0.0, 9.0), per * vec2(2.0, 3.0)) * 0.95 + waves(c * vec2(5.0, 7.0) + warp * 1.6 + vec2(0.0, 71.0), per * vec2(5.0, 7.0)) * 0.5;
  float dust = smoothstep(-0.06, 0.46, dark + 0.44 * exp(-ry * ry * 5.0) - 0.2) * smoothstep(0.04, 0.5, body);
  glow *= exp(-2.3 * dust);
  float powder = hash(floor(at * size.xy / 1.15) + 5.0);
  glow *= 0.92 + 0.8 * pow(powder, 6.0);
  // The brightest heaps never go flat: light piles up more and more slowly.
  glow = 1.0 - exp(-1.05 * glow);
  float born = smoothstep(0.1, 0.36, waves(c * 4.0 + warp * 0.8 + vec2(0.0, 90.0), per * 4.0)) * body * (0.7 + 1.2 * mottle) * (1.0 - 0.7 * dust);
  gl_FragColor = vec4(clamp(glow, 0.0, 1.0), dust, clamp(born, 0.0, 1.0), clamp(body * bright + 0.4 * heap, 0.0, 1.0));
}`;

/**
 * The air, small. The clouds lie on a ceiling that runs away toward the horizon, so
 * they are large overhead and thin low down, and near ones pass faster than far ones.
 * Red: how thick a cloud is. Green: how much of the Moon's light reaches it.
 * Blue: the mist. Alpha: the thin ice high above.
 */
export const AIR_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform sampler2D noise;
uniform vec2 res;
uniform vec3 orb;
uniform float t, cover;
vec2 ceilingAt(vec2 p) {
  float far = 1.0 / (1.2 - p.y / res.y);
  return vec2((p.x - 0.5 * res.x) / res.y * far, far);
}
float thick(vec2 q, float weather) {
  vec2 torn = (texture2D(noise, q * 0.62 + 0.4).ga - 0.5) * 0.2;
  float d = texture2D(noise, (q + torn) * vec2(0.62, 0.8)).r * 0.6 + texture2D(noise, (q + torn * 0.6) * 1.7 + vec2(0.31 - t * 0.0031, t * 0.0019)).r * 0.27 + texture2D(noise, q * 4.6 + vec2(-t * 0.005, 0.1)).r * 0.13;
  return d - mix(0.7, 0.36, smoothstep(0.2, 0.75, weather)) + cover;
}
void main() {
  vec2 p = vec2(at.x, 1.0 - at.y) * res;
  vec2 q = ceilingAt(p) + vec2(t * 0.0125, t * 0.0042);
  float weather = texture2D(noise, q * 0.21 + vec2(t * 0.0006, 0.17)).a;
  float d = thick(q, weather);
  d -= (1.0 - smoothstep(0.0, 0.3, d)) * texture2D(noise, q * 3.4 - vec2(t * 0.004, 0.0)).b * 0.07;
  float cloud = smoothstep(-0.03, 0.27, d);
  // A step toward the light: the thicker the cloud there, the less comes through.
  vec2 way = ceilingAt(orb.xy) + vec2(t * 0.0125, t * 0.0042) - q;
  way /= max(length(way), 0.02);
  float first = smoothstep(0.0, 0.34, thick(q + way * 0.03, weather)), second = smoothstep(0.0, 0.34, thick(q + way * 0.08, weather));
  float light = exp(-1.3 * first - 1.0 * second);
  // The mist rolls in banks, each at its own pace, and curls as it goes.
  vec2 m = p / res.y;
  vec2 curl = texture2D(noise, m * vec2(0.5, 0.8) + vec2(t * 0.0032, -t * 0.0018)).ga - 0.5;
  float one = texture2D(noise, m * vec2(0.36, 1.0) + curl * 0.17 + vec2(-t * 0.0058, t * 0.0011)).g;
  float two = texture2D(noise, m * vec2(0.74, 1.9) + curl * 0.26 + vec2(t * 0.0083, t * 0.0016) + 0.37).g;
  float bank = smoothstep(0.1, 0.62, m.y) * (1.0 - 0.55 * smoothstep(0.86, 1.02, m.y));
  float mist = smoothstep(0.32, 0.76, one * 0.64 + two * 0.46) * (0.2 + 0.95 * bank);
  // Ice crystals drawn out by the wind.
  vec2 s = mat2(0.94, 0.34, -0.34, 0.94) * m;
  float ice = smoothstep(0.42, 0.95, texture2D(noise, s * vec2(0.32, 1.7) + curl * 0.1 + vec2(t * 0.0038, 0.0)).g * (0.55 + 0.75 * texture2D(noise, s * vec2(0.7, 5.6) + vec2(t * 0.005, 0.2)).g));
  gl_FragColor = vec4(cloud * smoothstep(1.16, 0.62, m.y), light, mist, ice);
}`;

/** So long a slope of so little light would show as steps: a grain finer than one step hides them. */
const GRAIN = `
float grain() { return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; }`;

/** The Milky Way in its place, behind everything. */
export const BACK_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform sampler2D band, hush;
uniform vec2 res, pole, reach;
uniform vec4 turn;
uniform vec3 orb, core, arms, nursery;
uniform float up, much, shown;
${GRAIN}
void main() {
  vec2 p = vec2(at.x, 1.0 - at.y) * res, d = p + vec2(0.0, up) - pole;
  float way = degrees(atan(d.y, d.x));
  if (way > 0.0) way -= 360.0;
  vec2 on = vec2((way - turn.x - turn.z) / turn.y + turn.w, (length(d) - reach.x) / (reach.y - reach.x));
  vec4 m = texture2D(band, on);
  float quiet = texture2D(hush, at).g, calm = mix(0.26, 1.0, quiet);
  // Behind words its fine grain melts into an even light.
  if (quiet < 0.98) {
    vec2 step = vec2(3.0 / (radians(turn.y) * length(d)), 3.0 / (reach.y - reach.x));
    vec4 even = (texture2D(band, on + step) + texture2D(band, on - step) + texture2D(band, on + vec2(step.x, -step.y)) + texture2D(band, on + vec2(-step.x, step.y))) * 0.25;
    m = mix(even, m, quiet);
  }
  // Moonlight drowns the faint light round it, as it does in the real sky.
  float dark = 1.0 - 0.62 * shown * exp(-distance(p, orb.xy) / 210.0);
  // Toward the ground the air swallows some of it.
  float low = 1.0 - 0.45 * smoothstep(0.55, 1.0, p.y / res.y);
  vec3 c = mix(arms, core, smoothstep(0.25, 0.85, m.r * 0.6 + m.a * 0.4)) * (m.r * 0.36 + m.r * m.r * 0.44) + nursery * m.b * 0.34;
  c *= calm * dark * low * much;
  gl_FragColor = vec4(max(c + grain(), 0.0), m.g * 0.44 * calm * much * low);
}`;

/** The clouds and the mist, in front of the stars and the Moon. */
export const FRONT_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform sampler2D air, hush;
uniform vec2 res;
uniform vec3 orb, shade, lining, mist;
uniform float much, halo, shown, day;
${GRAIN}
void main() {
  vec2 p = vec2(at.x, 1.0 - at.y) * res;
  vec4 a = texture2D(air, at);
  float calm = texture2D(hush, at).g, away = distance(p, orb.xy);
  if (day > 0.5) {
    // Over the pale foot of the page a grey underside would only look like a stain.
    float down = smoothstep(0.3, 0.7, p.y / res.y), body = a.r * mix(0.55, 0.96, calm) * (1.0 - 0.75 * down);
    vec3 c = mix(shade, lining, clamp(a.g * 1.2 + 0.24 + 0.6 * down, 0.0, 1.0));
    float veil = a.a * 0.42 + a.b * 0.2;
    gl_FragColor = vec4(c * body + lining * veil * (1.0 - body), body + veil * (1.0 - body)) * much;
    return;
  }
  float soft = mix(0.2, 1.0, calm), low = mix(1.0, 0.34, smoothstep(0.35, 1.0, p.y / res.y));
  float near = exp(-away / 62.0), wide = exp(-away / 185.0);
  // The bright edge of a cloud: thin enough for the Moon to shine through.
  float rim = smoothstep(0.0, 0.45, a.r) * (1.0 - smoothstep(0.35, 1.0, a.r));
  vec3 c = shade * (0.24 + 0.5 * a.g) * low + lining * shown * (near * (0.75 * a.g + 0.22 * rim) + wide * (0.34 * a.g + 0.14 * rim));
  // However thick the cloud, the Moon burns through it.
  float body = a.r * 0.88 * mix(1.0 - 0.45 * shown, 1.0, smoothstep(orb.z * 0.8, orb.z * 1.5, away));
  vec3 light = c * body;
  light += lining * a.a * (0.035 * low + shown * (0.17 * wide + 0.1 * near));
  light += mist * a.b * (0.29 * mix(1.0, 0.86, low) + 0.12 * shown * wide);
  // The Moon's own glow hangs in whatever is in the air, so it is never an even circle.
  // Over its own face it is faint, or the seas would burn out; and a cloud there glows from behind.
  float disc = mix(1.0 - 0.8 * shown * shown, 1.0, smoothstep(orb.z * 0.9, orb.z, away));
  light += lining * shown * exp(-away * away / (orb.z * orb.z * 2.6)) * a.r * (0.34 + 0.2 * a.g);
  float hangs = 0.5 + 0.8 * a.b + 0.7 * a.a + 0.35 * a.r;
  light += lining * shown * halo * (0.34 * exp(-away / 40.0) + 0.17 * wide + 0.05 * exp(-pow((away - 96.0) / 17.0, 2.0))) * hangs * disc;
  light *= soft * much;
  gl_FragColor = vec4(max(light + grain(), 0.0), clamp((body * 0.8 + a.b * 0.34 + a.a * 0.08) * much, 0.0, 1.0));
}`;

// The same sums as starAt (skyMath.ts).
export const STARS_VERTEX = `
attribute vec4 a, b;
uniform vec2 res, pole, reach;
uniform vec4 turn;
uniform vec3 speed, lifted, orb;
uniform float t, scroll, dpr, shown, plain, rich;
varying vec3 col;
varying vec4 k;
varying vec2 at, along;
vec3 heat(float w) {
  vec3 c = mix(vec3(1.0, 0.6, 0.34), vec3(1.0, 0.83, 0.62), smoothstep(0.0, 0.28, w));
  c = mix(c, vec3(1.0, 0.97, 0.93), smoothstep(0.28, 0.55, w));
  return mix(c, vec3(0.67, 0.79, 1.0), smoothstep(0.55, 1.0, w));
}
void main() {
  float depth = a.w, size = a.z, light = b.w, flare = 0.0, soft = 2.0, far = 0.0;
  vec2 p;
  col = b.z < 1.5 ? heat(b.z) : b.z < 2.5 ? vec3(1.0, 0.83, 0.53) : vec3(1.0, 0.66, 0.74);
  if (depth < 2.5) {
    float w = depth < 0.5 ? speed.x : depth < 1.5 ? speed.y : speed.z;
    float up = depth < 0.5 ? lifted.x : depth < 1.5 ? lifted.y : lifted.z;
    float angle = radians(turn.x + mod(a.y + w * t, turn.y));
    p = pole + a.x * vec2(cos(angle), sin(angle)) - vec2(0.0, up);
    soft = step(1.0, size);
    if (b.y < 0.0) light *= 0.72 + 0.28 * sin(t * -b.y + b.x);
    else {
      // The lower a star stands, the more air it shines through and the more it trembles.
      float low = clamp(p.y / res.y, 0.0, 1.0);
      float tremble = sin(t * b.y + b.x) * sin(t * b.y * 1.37 + b.x * 3.0);
      light *= 1.0 - (0.22 + 0.42 * low) * (0.5 + 0.5 * tremble) * (0.35 + 0.65 * soft);
      flare = soft * pow(max(0.0, sin(t * b.y * 0.31 + b.x * 2.0)), 26.0);
      light *= 1.0 + 0.5 * flare;
      // For a moment it splits into colours.
      col *= 1.0 + soft * (0.04 + 0.2 * flare) * sin(t * b.y * 1.9 + b.x + vec3(0.0, 2.1, 4.2));
    }
    far = rich * step(depth, 0.5) * step(size, 1.6);
    along = vec2(a.y / turn.y + turn.w, (a.x - reach.x) / (reach.y - reach.x));
  } else if (depth < 3.5) {
    p = vec2(mod(a.x - b.y * 0.72 * t + 9.0 * sin(t * 0.31 + b.x), res.x + 40.0),
             mod(a.y - b.y * t + 6.0 * sin(t * 0.23 + b.x * 2.0) - scroll * 0.3, res.y + 40.0)) - 20.0;
    light *= 0.45 + 0.55 * sin(t * 0.9 + b.x) * sin(t * 0.53 + b.x * 2.0);
  } else {
    p = a.xy;
    if (depth < 4.5) {
      float age = max(t - b.y, 0.0), born = age < 1.6 ? exp(-age * 3.2) : 0.0;
      soft = 1.0;
      size *= 1.0 + 1.9 * born;
      light *= 0.88 + 0.12 * sin(t * 1.3 + b.x);
      flare = max(born, 0.55 * pow(max(0.0, sin(t * 0.4 + b.x)), 30.0));
    }
  }
  if (orb.z > 0.0 && soft < 1.5) light *= mix(1.0, smoothstep(orb.z * 1.02, orb.z * 3.4, distance(p, orb.xy)), shown);
  float s = soft > 1.5 ? size : soft > 0.5 ? size * 10.5 * (1.0 + 0.9 * flare) : max(size * 2.7, 1.3);
  bool seen = light > 0.003 && p.x > -20.0 && p.y > -20.0 && p.x < res.x + 20.0 && p.y < res.y + 20.0;
  gl_PointSize = seen ? s * dpr : 0.0;
  k = vec4(light, soft, flare, far);
  at = vec2(p.x / res.x, 1.0 - p.y / res.y);
  col = mix(col, vec3(0.9, 0.92, 0.97), plain);
  gl_Position = seen ? vec4(at * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const STARS_FRAGMENT = `${PRECISION}
varying vec3 col;
varying vec4 k;
varying vec2 at, along;
uniform sampler2D hush, band;
void main() {
  // Looked up at the star's own middle, so it goes out as one.
  float open = texture2D(hush, at).r;
  if (open < 0.02) discard;
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = length(q), a;
  vec3 c = col;
  if (k.y < 0.5) a = exp(-d * d * 2.6) * smoothstep(1.0, 0.7, d);
  else if (k.y < 1.5) {
    // A point of light, the glow the air puts round it, and four faint rays.
    float e = d * (1.0 + 0.9 * k.z), core = smoothstep(0.24, 0.07, e), edge = max(0.0, 1.0 - d);
    a = core + edge * edge * 0.34 / (1.0 + 22.0 * e * e);
    vec2 r = abs(q);
    a += (0.1 + k.z) * edge * (exp(-r.y * 40.0 - r.x * 2.2) + exp(-r.x * 40.0 - r.y * 2.2)) * 0.7;
    c = mix(col, vec3(1.0), core * 0.72);
  } else {
    // A mote: a soft light with no edge, the nearer the softer.
    a = exp(-d * d * 4.5) * smoothstep(1.0, 0.6, d);
  }
  float light = k.x;
  if (k.w > 0.5) {
    // Where the Milky Way glows there are more of them; where its dust lies there are none.
    vec4 m = texture2D(band, along);
    light *= (0.55 + 1.7 * m.r) * (1.0 - 0.85 * m.g);
  }
  a = clamp(a * light, 0.0, 1.0) * open;
  gl_FragColor = vec4(c * a, a);
}`;

export const PLATE_VERTEX = `
attribute vec2 a;
uniform vec2 res, mid, size;
uniform float rot;
varying vec2 uv;
void main() {
  uv = a * 0.5 + 0.5;
  vec2 q = a * size * 0.5, p = mid + vec2(q.x * cos(rot) - q.y * sin(rot), q.x * sin(rot) + q.y * cos(rot));
  gl_Position = vec4(p.x / res.x * 2.0 - 1.0, 1.0 - p.y / res.y * 2.0, 0.0, 1.0);
}`;
export const PICTURE = 0;
export const GLOW = 1;
export const STREAK = 2;
export const PLATE_FRAGMENT = `${PRECISION}
varying vec2 uv;
uniform sampler2D im;
uniform float mode, al;
uniform vec3 tint;
void main() {
  float a;
  if (mode < 0.5) { gl_FragColor = texture2D(im, uv) * al; return; }
  if (mode < 1.5) a = al * max(0.0, exp(-length(uv * 2.0 - 1.0) * 4.6) - 0.01);
  else a = al * pow(uv.x, 2.2) * smoothstep(1.0, 0.0, abs(uv.y * 2.0 - 1.0) / (0.12 + 0.88 * uv.x)) * smoothstep(1.0, 0.985, uv.x);
  gl_FragColor = vec4(tint * a, a);
}`;

/**
 * The hush: where the words are. Red: the stars go out, close to them. Green: the
 * mist and the clouds grow calmer, over a way too wide to see. The first is the
 * same sum as openness (skyMath.ts).
 */
export const HUSH_VERTEX = `
attribute vec4 a, b;
uniform vec2 res;
varying vec2 from;
varying vec3 shape;
void main() {
  from = a.zw;
  shape = b.xyz;
  gl_Position = vec4(a.x / res.x * 2.0 - 1.0, 1.0 - a.y / res.y * 2.0, 0.0, 1.0);
}`;
export const HUSH_FRAGMENT = `${PRECISION}
varying vec2 from;
varying vec3 shape;
void main() {
  vec2 q = abs(from) - shape.xy + shape.z;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - shape.z;
  gl_FragColor = vec4(smoothstep(${QUIET_EDGE}.0, 0.0, d), 0.88 * smoothstep(${CALM_EDGE}.0, -4.0, d), 0.0, 0.0);
}`;
