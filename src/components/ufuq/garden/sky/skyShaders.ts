/**
 * The programs the graphics chip runs to draw the open sky over the garden: one light,
 * one horizon, one weather. Everything runs away toward the mosque: clouds are large
 * overhead and thin over the hills, and the Milky Way stands behind them.
 *
 * Order of work. The air (how thick the clouds are, how much light reaches them) is
 * worked out six times a second, at half the size, from a small picture of noise; what
 * is between two of them is mixed. Then, for each picture: the veil (that air in the
 * light of the hour), small as well; the sky with the Milky Way and the sun; the stars;
 * the Moon; and the veil over them all.
 *
 * Nothing here makes up chance of its own: not every chip gets that right, and one of
 * them drew squares. The noise comes ready (skyPictures.ts).
 *
 * `ring`: the pole the stars turn round, the Milky Way's distance from it, and half its
 * breadth (skyStars.ts).
 */
import { FROM, SPAN } from "@/components/ufuq/garden/sky/skyStars";

const PRECISION = `precision highp float;
precision highp sampler2D;
`;
/** So long a slope of so little light would show as steps: a grain finer than one step hides them. */
const GRAIN = `
float grain() { return (fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403))) - 0.5) / 255.0; }
`;

/**
 * Red: how thick a cloud is. Green: how much light reaches it. Blue: the thin ice high
 * above. Alpha: how deep in the cloud this is.
 */
export const AIR_FRAGMENT = `${PRECISION}
varying vec2 at;
uniform sampler2D noise;
uniform vec2 res, orb;
uniform float ground, t, cover, ice, edge;
// The clouds lie on a ceiling that runs away to the horizon, over the mosque.
vec2 ceilingAt(vec2 p) {
  float far = 1.0 / (1.13 - min(p.y / ground, 1.0));
  return vec2((p.x - 0.42 * res.x) / ground * far, far);
}
// Far off, where a cloud is seen from its side, fine detail would only draw lines across it.
float close(vec2 q) { return smoothstep(3.0, 1.3, q.y); }
float heap(vec2 q, float weather, float near) {
  vec2 torn = (texture2D(noise, q * 0.31 + 0.4).ga - 0.5) * 0.3;
  float big = texture2D(noise, (q + torn) * vec2(0.23, 0.3)).r;
  float mid = texture2D(noise, (q + torn * 0.7) * 0.66 + vec2(0.31 - t * 0.0026, t * 0.0016)).r;
  float small = mix(0.5, texture2D(noise, q * 1.7 + vec2(-t * 0.0042, 0.1)).r, 0.4 + 0.6 * near);
  float fine = mix(0.5, texture2D(noise, q * 4.1 + vec2(t * 0.005, 0.7)).r, near);
  return big * 0.54 + mid * 0.27 + small * 0.13 + fine * 0.06 - mix(0.7, 0.43, smoothstep(0.18, 0.8, weather)) + cover;
}
void main() {
  vec2 p = vec2(at.x * res.x, (1.0 - at.y) * ground);
  vec2 wind = vec2(t * 0.0105, t * 0.0036);
  vec2 q = ceilingAt(p);
  float near = close(q);
  q += wind;
  float weather = texture2D(noise, q * 0.17 + vec2(t * 0.0005, 0.17)).a;
  float d = heap(q, weather, near);
  // The edge crumbles.
  d -= (1.0 - smoothstep(0.0, 0.2, d)) * (texture2D(noise, q * 1.9 - vec2(t * 0.0035, 0.0)).b * (0.03 + 0.04 * near) + texture2D(noise, q * 5.3).b * 0.035 * near);
  float low = smoothstep(1.0, 0.72, p.y / ground);
  float cloud = smoothstep(-0.012, edge, d) * mix(0.5, 1.0, low);
  // Steps toward the light: the thicker the cloud there, the less comes through.
  vec2 way = ceilingAt(orb) + wind - q;
  way /= max(length(way), 0.02);
  float a = smoothstep(0.0, 0.32, heap(q + way * 0.05, weather, near));
  float b = smoothstep(0.0, 0.32, heap(q + way * 0.13, weather, near));
  float c = smoothstep(0.0, 0.32, heap(q + way * 0.27, weather, near));
  float light = exp(-1.05 * a - 0.85 * b - 0.5 * c);
  // Drawn out by the wind, far above everything else.
  vec2 s = mat2(0.96, 0.27, -0.27, 0.96) * (p / ground);
  vec2 curl = texture2D(noise, s * vec2(0.5, 0.8) + vec2(t * 0.002, 0.0)).ga - 0.5;
  float combed = texture2D(noise, s * vec2(0.34, 1.5) + curl * 0.13 + vec2(t * 0.0026, 0.0)).g * (0.5 + 0.8 * texture2D(noise, s * vec2(0.8, 5.2) + curl * 0.05 + vec2(t * 0.0034, 0.2)).g);
  gl_FragColor = vec4(cloud, light, smoothstep(0.4, 0.92, combed) * ice, clamp(d * 1.7, 0.0, 1.0));
}`;

/** The clouds in the light of the hour, the glow round the Moon, sunbeams between the clouds, and the haze over the hills. */
export const VEIL_FRAGMENT = `${PRECISION}${GRAIN}
varying vec2 at;
uniform sampler2D air, air2;
uniform vec2 res, sunPx, moonPx;
uniform float ground, high, between, sun, moonR, moonlit, dark, body, lowOn, rays;
uniform vec3 lit, shade, low, gleam, fog;
vec4 airAt(vec2 p) {
  vec2 u = vec2(p.x / res.x, 1.0 - clamp(p.y / ground, 0.0, 1.0));
  return mix(texture2D(air, u), texture2D(air2, u), between);
}
void main() {
  vec2 p = vec2(at.x * res.x, (1.0 - at.y) * high);
  float y = clamp(p.y / ground, 0.0, 1.0);
  vec4 a = airAt(p);
  float bySun = distance(p, sunPx), byMoon = distance(p, moonPx);
  // Less of it over the Moon's own face, or a cloud there would burn its seas away.
  float face = mix(0.6, 0.95, smoothstep(moonR * 0.5, moonR * 1.4, byMoon));
  float near = sun * 0.26 * exp(-bySun / 60.0) + moonlit * face * exp(-byMoon / 60.0);
  float wide = sun * 0.2 * exp(-bySun / 190.0) + moonlit * face * exp(-byMoon / 190.0);
  // The edge of a cloud, thin enough for the light to shine through.
  float rim = smoothstep(0.0, 0.4, a.r) * (1.0 - smoothstep(0.3, 1.0, a.r));
  // Low clouds take the colour of the horizon, high ones the colour of the sky.
  vec3 bright = mix(lit, mix(lit, low, 0.8) * 1.04, lowOn * smoothstep(0.12, 0.75, y));
  vec3 under = mix(shade, mix(shade, low, 0.3), lowOn * smoothstep(0.4, 1.0, y));
  float open = clamp(a.g * 1.18 + 0.1, 0.0, 1.0);
  vec3 c = mix(under, bright, open * open * (3.0 - 2.0 * open));
  // A thick heart is a little greyer from below.
  c = mix(c, under, 0.34 * smoothstep(0.45, 1.0, a.a) * (1.0 - dark * 0.6));
  c += gleam * (near * (0.6 * a.g + 0.5 * rim) + wide * (0.26 * a.g + 0.3 * rim));
  // However thick the cloud, the light burns through it.
  float burns = max(moonlit * smoothstep(60.0, 18.0, byMoon), sun * 0.7 * smoothstep(60.0, 18.0, bySun));
  float thick = a.r * body * (1.0 - 0.42 * burns);
  vec3 light = c * thick;
  float ice = a.b * (0.24 + 0.3 * max(moonlit * exp(-byMoon / 190.0), sun * exp(-bySun / 190.0))) * (1.0 - thick);
  light += mix(bright, vec3(1.0), 0.15) * ice;
  float alpha = thick + ice;
  // The Moon's glow hangs in whatever is in the air, so it is never an even circle. It spares the bright face, and
  // only that: the dark side of a crescent is sky, not a black disc.
  float ring = (byMoon - moonR * 3.0) / 17.0, spared = max(smoothstep(moonR * 0.62, moonR, byMoon), smoothstep(0.97, 0.75, moonlit));
  light += gleam * moonlit * (0.3 * exp(-byMoon / 60.0) + 0.12 * exp(-byMoon / 190.0) + 0.05 * exp(-ring * ring)) * (0.55 + 0.7 * a.b + 0.5 * a.r) * spared;
  // The sun dazzles, in front of everything.
  float dazzle = sun * sun * (0.62 * exp(-bySun * bySun / 700.0) + 0.24 * exp(-bySun / 46.0)) * (1.0 - 0.35 * thick);
  light = light * (1.0 - dazzle) + mix(vec3(1.0, 1.0, 0.98), gleam, 0.6 * smoothstep(8.0, 70.0, bySun)) * dazzle;
  alpha = alpha * (1.0 - dazzle) + dazzle;
  if (rays > 0.0) {
    // Light between the clouds: looked for along the way to the sun.
    float through = 0.0;
    vec2 part = (sunPx - p) / 9.0;
    for (int i = 1; i < 9; i++) through += 1.0 - airAt(p + part * float(i)).r;
    float beam = pow(through / 8.0, 2.4) * rays * sun * exp(-bySun / 330.0) * smoothstep(20.0, 120.0, bySun);
    light += gleam * beam * 0.2;
    alpha += beam * 0.1;
  }
  float haze = smoothstep(0.8, 1.0, y) * 0.26;
  light = light * (1.0 - haze) + fog * haze * 0.9;
  alpha = alpha * (1.0 - haze) + haze * 0.9;
  gl_FragColor = vec4(max(light + grain(), 0.0), clamp(alpha, 0.0, 1.0));
}`;

/**
 * The colours of the hour, the glow behind the mosque, the Milky Way and the sun. Of the
 * Milky Way's picture, red: the light of stars too many to see apart. Green: dust that
 * hides them. Blue: clouds where stars are born. Alpha: how warm the light is.
 */
export const SKY_FRAGMENT = `${PRECISION}${GRAIN}
varying vec2 at;
uniform sampler2D band;
uniform vec2 res, sunPx, moonPx;
uniform vec4 ring;
uniform float ground, high, turn, stars, moonlit, glowA, glowR, lowA, sun, warm, unrolled, middle;
uniform vec3 c0, c1, c2, c3, c4, c5, glow, low;
uniform vec4 down;
void main() {
  vec2 p = vec2(at.x * res.x, (1.0 - at.y) * high);
  float y = p.y / ground;
  vec3 c = mix(c0, c1, smoothstep(0.0, down.x, y));
  c = mix(c, c2, smoothstep(down.x, down.y, y));
  c = mix(c, c3, smoothstep(down.y, down.z, y));
  c = mix(c, c4, smoothstep(down.z, down.w, y));
  c = mix(c, c5, smoothstep(down.w, 1.0, y));
  float bySun = distance(p, sunPx), byMoon = distance(p, moonPx), by = mix(byMoon, bySun, sun);
  float spread = glowA * (exp(-by / (glowR * 0.36)) * 0.62 + exp(-by * by / (glowR * glowR * 0.5)) * 0.38);
  // Yellow laid over blue turns green, so sunlight is added to the sky, and only a little of it covers it.
  c = mix(mix(c, glow, spread), 1.0 - (1.0 - c) * (1.0 - glow * spread * 0.8), (0.7 - 0.35 * warm) * sun);
  vec2 h = (p - vec2(res.x * 0.41, ground - 8.0)) / vec2(res.x * 0.95, ground * 0.36);
  c = mix(c, low, lowA * exp(-dot(h, h) * 1.9));
  // It waits until the sun is all but gone: over a blue sky its dust would only look like smoke.
  float milky = min(1.2, stars) * 0.92 * unrolled * (1.0 - sun) * (1.0 - sun) * (1.0 - sun);
  if (milky > 0.0) {
    vec2 v = p - ring.xy;
    float out1 = (length(v) - ring.z) / ring.w;
    vec4 m = texture2D(band, vec2((atan(v.y, v.x) + turn) * 0.62, middle - out1 * 0.5));
    float inside = smoothstep(1.0, 0.72, abs(out1)) * milky * smoothstep(1.0, 0.62, y);
    vec3 star = mix(vec3(0.52, 0.62, 0.95), vec3(1.0, 0.84, 0.66), smoothstep(0.25, 0.85, m.r * 0.6 + m.a * 0.4)) * m.r * (0.34 + m.r * 0.5) + vec3(0.95, 0.42, 0.62) * m.b * 0.2;
    // Moonlight drowns what is round it, as in the real sky.
    c = c * (1.0 - m.g * 0.42 * inside) + star * inside * (1.0 - 0.66 * moonlit * exp(-byMoon / 170.0));
  }
  if (sun > 0.0) {
    vec3 round1 = mix(vec3(1.0, 0.985, 0.92), vec3(1.0, 0.86, 0.55), warm), core = mix(vec3(1.0), vec3(1.0, 0.97, 0.86), warm);
    c = mix(c, round1, clamp(0.9 * exp(-bySun * bySun / 1500.0) + 0.5 * exp(-bySun / 62.0), 0.0, 1.0) * sun * sun);
    c = mix(c, core, smoothstep(24.0, 12.0, bySun) * sun * sun);
  }
  gl_FragColor = vec4(c + grain(), 1.0);
}`;

/** `a`: how far from the pole, how far round, its size, whether it is a bright one. `b`: its light, warmth, twinkle and phase. */
export const STARS_VERTEX = `${PRECISION}
attribute vec4 a, b;
uniform vec2 res, moonPx;
uniform vec4 ring;
uniform float ground, high, turn, dpr, t, stars, moonlit, sun;
varying vec3 k;
varying vec3 col;
void main() {
  float way = mod(a.y - turn, ${SPAN.toFixed(3)}) + (${FROM.toFixed(3)});
  vec2 p = ring.xy + a.x * vec2(cos(way), sin(way));
  float y = clamp(p.y / ground, 0.0, 1.0);
  // The haze hides those near the hills, and the Moon those beside it.
  float light = b.x * min(1.25, stars * 1.05) * (1.0 - sun) * (1.0 - 0.9 * smoothstep(0.62, 0.99, y));
  light *= mix(1.0, smoothstep(34.0, 190.0, distance(p, moonPx)), moonlit);
  // Two unrelated rhythms: calm overhead, restless near the hills.
  light *= 1.0 - (0.16 + 0.5 * y) * (0.5 + 0.5 * sin(t * b.z + b.w) * sin(t * b.z * 1.37 + b.w * 3.0));
  float flare = a.w * pow(max(0.0, sin(t * b.z * 0.29 + b.w * 2.0)), 24.0);
  light *= 1.0 + 0.6 * flare;
  float size = a.z * 10.0 * (1.0 + 0.8 * flare);
  if (a.w < 0.5) {
    // Smaller than a point of the screen it would blink as it turns: drawn wider, and fainter by as much.
    float own = max(a.z * 2.6, 1.3) * dpr, wide = max(own, 2.2);
    light *= own * own / (wide * wide);
    size = wide / dpr;
  }
  vec3 cool = vec3(0.7, 0.81, 1.0), mild = vec3(1.0, 0.97, 0.92), old = vec3(1.0, 0.72, 0.46);
  col = b.y < 0.5 ? mix(old, mild, b.y * 2.0) : mix(mild, cool, b.y * 2.0 - 1.0);
  k = vec3(light, a.w, flare);
  gl_PointSize = size * dpr;
  bool seen = light > 0.004 && p.x > -14.0 && p.x < res.x + 14.0 && p.y > -14.0 && p.y < ground;
  gl_Position = seen ? vec4(p.x / res.x * 2.0 - 1.0, 1.0 - p.y / high * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const STARS_FRAGMENT = `${PRECISION}
varying vec3 k;
varying vec3 col;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0, r = abs(q);
  float d = length(q), a = exp(-d * d * 2.6) * smoothstep(1.0, 0.7, d);
  vec3 c = col;
  if (k.y > 0.5) {
    // A bright one: its heart, its glow, and four fine rays.
    float core = smoothstep(0.24, 0.07, d), edge = max(0.0, 1.0 - d);
    a = core + edge * edge * 0.34 / (1.0 + 22.0 * d * d) + (0.1 + k.z) * edge * (exp(-r.y * 40.0 - r.x * 2.2) + exp(-r.x * 40.0 - r.y * 2.2)) * 0.7;
    c = mix(col, vec3(1.0), core * 0.7);
  }
  gl_FragColor = vec4(c * clamp(a * k.x, 0.0, 1.0), 0.0);
}`;

/** A picture laid on the sky: the Moon, or the veil over all of it. */
export const PLATE_VERTEX = `
attribute vec2 a;
uniform vec4 box;
varying vec2 at;
void main() {
  at = a * 0.5 + 0.5;
  gl_Position = vec4(box.xy + a * box.zw, 0.0, 1.0);
}`;
export const PLATE_FRAGMENT = `${PRECISION}${GRAIN}
varying vec2 at;
uniform sampler2D im;
uniform float al;
void main() {
  vec4 c = texture2D(im, at);
  gl_FragColor = vec4(max(c.rgb + grain() * c.a, 0.0), c.a) * al;
}`;
