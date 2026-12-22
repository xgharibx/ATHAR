/**
 * The programs the graphics chip runs to make the classic sky. The clouds and the
 * mist are worked out from a small picture of noise, so they never repeat in front
 * of anyone and never stop changing. The noise itself comes ready (skyPictures.ts),
 * and nothing here makes up chance of its own: not every chip gets that right.
 *
 * Order of work: the noise and the Milky Way are put together once, at the start.
 * The air (how thick the clouds are, where the mist lies) is worked out a few times
 * a second, and what is between two of them is mixed. Then, for each picture: the
 * veil (that air in the Moon's light, small), the Milky Way with the veil over it in
 * one pass, the stars and the Moon. Those two stand behind the veil though they are
 * drawn after it, so each of them takes away what the veil would have hidden.
 *
 * Nothing here is darker behind the words: a dark patch that must follow them can
 * only be late when the page scrolls. The bright stars alone grow faint there.
 */
import { FAINT, QUIET_EDGE } from "./skyMath";

const PRECISION = `precision highp float;
precision highp sampler2D;
`;

/** A whole sheet; `at` runs from 0 to 1, up. */
export const SHEET_VERTEX = `
attribute vec2 a;
varying vec2 at;
void main() {
  at = a * 0.5 + 0.5;
  gl_Position = vec4(a, 0.0, 1.0);
}`;

/**
 * Puts one of the sky's pictures (skyPictures.ts) together: the first of its four at full
 * size on top, the others at half its size below, each inside an edge of two points.
 */
export const JOIN_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform sampler2D im;
uniform vec2 size;
float part(vec2 corner) { return texture2D(im, corner + (at * (size * vec2(0.5, 0.25) - 4.0) + 2.0) / size).r; }
void main() {
  gl_FragColor = vec4(texture2D(im, at * vec2(1.0, 0.5)).r, part(vec2(0.0, 0.5)), part(vec2(0.5)), part(vec2(0.0, 0.75)));
}`;

/**
 * Words stand anywhere on this sky, so no part of it may be brighter than they can stand on. The ceiling is lower at
 * the top, where the theme's own colour is lightest; it holds back only the brightest light and leaves the rest. It
 * belongs to the screen, never to the words: a shade that followed them slid about behind them as the page scrolled.
 */
const CEILING = `
vec3 under(vec3 light, float ceiling) {
  float over = max(light.r, max(light.g, light.b)) / ceiling;
  return light / sqrt(1.0 + over * over);
}`;

/**
 * The air, small. The clouds lie on a ceiling that runs away toward the horizon, so
 * they are large overhead and thin low down, and near ones pass faster than far ones.
 * Red: how thick a cloud is. Green: how much of the Moon's light reaches it.
 * Blue: the mist. Alpha: the thin ice high above.
 *
 * Of the noise, red: heaped cloud. Green: smooth mist. Blue: the fine crumble of a
 * cloud's edge. Alpha: where the weather is.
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
float grain() { return (fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403))) - 0.5) / 255.0; }`;

/** The clouds and the mist, in front of the stars and the Moon: soft, so a small picture of them is enough. */
export const VEIL_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform sampler2D air, air2;
uniform vec2 res;
uniform vec3 orb, shade, lining, mist;
uniform float much, halo, shown, day, between;
${GRAIN}${CEILING}
void main() {
  vec2 p = vec2(at.x, 1.0 - at.y) * res;
  vec4 a = mix(texture2D(air, at), texture2D(air2, at), between);
  float away = distance(p, orb.xy);
  if (day > 0.5) {
    // Over the pale foot of the page a grey underside would only look like a stain.
    float down = smoothstep(0.3, 0.7, p.y / res.y), body = a.r * 0.96 * (1.0 - 0.75 * down);
    vec3 c = mix(shade, lining, clamp(a.g * 1.2 + 0.24 + 0.6 * down, 0.0, 1.0));
    float veil = a.a * 0.42 + a.b * 0.2;
    gl_FragColor = vec4(c * body + lining * veil * (1.0 - body), body + veil * (1.0 - body)) * much;
    return;
  }
  float low = mix(1.0, 0.34, smoothstep(0.35, 1.0, p.y / res.y));
  float near = exp(-away / 62.0), wide = exp(-away / 185.0), ring = (away - 96.0) / 17.0;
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
  light += lining * shown * halo * (0.34 * exp(-away / 40.0) + 0.17 * wide + 0.05 * exp(-ring * ring)) * hangs * disc;
  // Round the Moon it shines as it likes, and further out less and less: a long slope, or the light would end in a circle.
  float open = shown * (1.0 - smoothstep(orb.z * 0.8, orb.z * 4.7, away));
  light = under(light, mix(0.075, 0.25, smoothstep(0.08, 0.5, p.y / res.y)) * exp(open * 2.7));
  gl_FragColor = vec4(max(light * much + grain(), 0.0), clamp((body * 0.8 + a.b * 0.34 + a.a * 0.08) * much, 0.0, 1.0));
}`;

/**
 * The Milky Way as a net laid round the pole: each corner knows its place on the
 * picture, so turning the sky costs the chip nothing for each point of the screen.
 * `a`: how far round, and how far out, 0 to 1. It covers the whole screen.
 */
export const SKY_VERTEX = `
attribute vec2 a;
uniform vec2 res, pole, reach, rim;
uniform vec4 turn;
uniform vec3 orb;
uniform float up, much, shown;
varying vec2 at, on;
varying vec3 dim;
void main() {
  float way = radians(turn.x + a.x * turn.y), far = mix(rim.x, rim.y, a.y);
  vec2 p = pole + far * vec2(cos(way), sin(way)) - vec2(0.0, up);
  at = vec2(p.x / res.x, 1.0 - p.y / res.y);
  on = vec2(a.x - turn.z / turn.y + turn.w, (far - reach.x) / (reach.y - reach.x));
  // Toward the ground the air swallows some of its light, and moonlight drowns what is round it, as in the real sky.
  // Both change slowly, so the net's corners are enough.
  float low = much * (1.0 - 0.45 * smoothstep(0.55, 1.0, p.y / res.y));
  dim = vec3(low * (1.0 - 0.62 * shown * exp(-distance(p, orb.xy) / 210.0)), low * 0.44, mix(0.08, 0.33, smoothstep(0.08, 0.5, p.y / res.y)));
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * The Milky Way, and the veil over it. Of its picture, red: the light of stars too many
 * to see apart. Green: dust that hides them. Blue: clouds where stars are born. Alpha:
 * how warm the light is.
 */
export const SKY_FRAGMENT = `${PRECISION}
varying vec2 at, on;
varying vec3 dim;
uniform sampler2D band, veil;
uniform vec3 core, arms, nursery;
uniform float veiled;
${GRAIN}${CEILING}
void main() {
  vec4 v = texture2D(veil, at) * veiled, m = texture2D(band, on);
  vec3 c = mix(arms, core, smoothstep(0.25, 0.85, m.r * 0.6 + m.a * 0.4)) * (m.r * (0.36 + m.r * 0.44)) + nursery * (m.b * 0.34);
  float open = 1.0 - v.a;
  gl_FragColor = vec4(max(v.rgb + under(c * dim.x, dim.z) * open + grain(), 0.0), v.a + m.g * dim.y * open);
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
varying vec3 at;
varying vec2 along;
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
  // The last third of a bright star's glow is too faint to see, but for the rays of one that flares.
  float room = soft > 0.5 && soft < 1.5 ? 0.68 + 0.32 * min(1.0, flare * 8.0) : 1.0;
  float s = soft > 1.5 ? size : soft > 0.5 ? size * 10.5 * (1.0 + 0.9 * flare) * room : max(size * 2.7, 1.3);
  if (soft < 0.5) {
    // Smaller than this, a drifting star would fall between the points of the screen and blink: the same light, over more of them.
    float wide = max(s * dpr, 2.4), part = s * dpr / wide;
    light *= part * part;
    s = wide / dpr;
  }
  bool seen = light > 0.003 && p.x > -20.0 && p.y > -20.0 && p.x < res.x + 20.0 && p.y < res.y + 20.0;
  gl_PointSize = seen ? s * dpr : 0.0;
  k = vec4(light, soft, flare, far);
  at = vec3(p.x / res.x, 1.0 - p.y / res.y, room);
  col = mix(col, vec3(0.9, 0.92, 0.97), plain);
  gl_Position = seen ? vec4(at.xy * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const STARS_FRAGMENT = `${PRECISION}
varying vec3 col;
varying vec4 k;
varying vec3 at;
varying vec2 along;
uniform sampler2D hush, band, veil;
uniform float veiled;
void main() {
  // Looked up at the star's own middle, so it fades as one.
  float open = texture2D(hush, at.xy).r;
  vec4 v = texture2D(veil, at.xy) * veiled;
  vec2 q = (gl_PointCoord * 2.0 - 1.0) * at.z;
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
  // Behind a word it keeps its place and its shape, too faint to be taken for a dot of a letter. The faintest
  // stay as they are: a hole in the sky, the shape of the words, is what the eye would follow.
  light *= mix(min(1.0, ${FAINT} / max(light, 0.001)), 1.0, open);
  a = clamp(a * light, 0.0, 1.0);
  gl_FragColor = vec4(c * a * (1.0 - v.a) + v.rgb * a, a);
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
uniform sampler2D im, veil;
uniform vec2 sheet;
uniform float mode, al, veiled;
uniform vec3 tint;
void main() {
  vec4 c;
  if (mode < 0.5) c = texture2D(im, uv) * al;
  else {
    float a = mode < 1.5 ? al * max(0.0, exp(-length(uv * 2.0 - 1.0) * 4.6) - 0.01)
      : al * pow(uv.x, 2.2) * smoothstep(1.0, 0.0, abs(uv.y * 2.0 - 1.0) / (0.12 + 0.88 * uv.x)) * smoothstep(1.0, 0.985, uv.x);
    c = vec4(tint * a, a);
  }
  vec4 v = texture2D(veil, gl_FragCoord.xy / sheet) * veiled;
  gl_FragColor = vec4(c.rgb * (1.0 - v.a) + v.rgb * c.a, c.a);
}`;

/** The hush: where the words are, and the stars grow faint. The same sum as openness (skyMath.ts). */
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
  gl_FragColor = vec4(smoothstep(${QUIET_EDGE}.0, 0.0, d));
}`;
/** The hush the stars follow comes after the words themselves, a part of the way at each picture. */
export const FOLLOW_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform sampler2D words;
void main() { gl_FragColor = texture2D(words, at); }`;
