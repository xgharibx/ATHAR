/**
 * «كمثل جنّةٍ بربوة»: the garden on the rise beyond the bostan, and the mosque at the top of it, far off. Metres, as in the
 * bostan (scene.mjs): the eye is ten up and 120 toward us from the middle; z runs toward us.
 *
 * What is modelled here is there for everyone: the ground, the stream, the way, flowers, and some trees. Where the reader's
 * own trees will stand is only marked (marks); they are pictures of their own (trees.mjs), and the app plants them (orchard.ts).
 */
import { TAU, chance, clamp, lerp, noise, smooth, unit } from "./mesh.mjs";
import { KINDS, cypressFar, fruitTree } from "./plants.mjs";
import { EYE, F } from "./view.mjs";

/** The mosque's door. */
export const TOP = { x: 0, y: 42, z: -120 };
/** Where the hill has its foot, and where the mosque's court begins. */
const FOOT = 6, COURT = TOP.z + 17, WIDE = 30;
const slope = (z) => { const t = clamp((FOOT - z) / (FOOT - COURT + 6)); return 0.34 * t + 0.66 * smooth(0, 1, t); };
/** It comes down on both sides before the picture ends, sooner the nearer it is. */
const flank = (x, z) => { const out = Math.abs(x + 8 * smooth(FOOT, -60, z)), end = (268 * (EYE[2] - z)) / F; return 1 - smooth(end * 0.16, end, out + 16 * (noise(z * 0.035 + 2, x * 0.02) - 0.5)); };
const knoll = (x, z, cx, cz, r) => Math.exp(-(((x - cx) / r) ** 2) - ((z - cz) / r) ** 2);
const wild = (x, z) => { const f = flank(x, z), rough = noise(x * 0.024 + 5, z * 0.026) + 0.5 * noise(x * 0.06, z * 0.055 + 9) + 0.22 * noise(x * 0.15 + 3, z * 0.13) - 0.86; return Math.max(0, TOP.y * 0.95 * slope(z) * f + (7.5 * rough * smooth(FOOT, -30, z) + 9 * knoll(x, z, -92, -78, 30) + 10 * knoll(x, z, 96, -96, 32) - 6 * knoll(x, z, -52, -92, 20) - 5 * knoll(x, z, 58, -84, 20) + 3.5 * knoll(x, z, -34, -34, 17)) * smooth(0, 0.25, f)); };
export const groundAt = (x, z) => lerp(z > FOOT ? 0 : wild(x, z), TOP.y, smooth(13, 0, Math.max(0, Math.abs(x) - WIDE)) * smooth(COURT + 0.4, COURT, z));
/** A smooth line through [how far down, how far right]. */
const line = (...points) => (u) => { let i = 0; while (i < points.length - 2 && u > points[i + 1][0]) i++; const at = (k) => points[clamp(k, 0, points.length - 1)], [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)], w = p2[0] - p1[0], t = clamp((u - p1[0]) / w), m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * w, m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * w; return p1[1] * (2 * t ** 3 - 3 * t * t + 1) + m1 * (t ** 3 - 2 * t * t + t) + p2[1] * (3 * t * t - 2 * t ** 3) + m2 * (t ** 3 - t * t); };
/** The way up on the left and the stream on the right: how far to the right they are at this distance. */
const down = (z) => clamp((z - COURT) / (FOOT - 2 - COURT)), way = line([0, 0], [0.07, -3], [0.24, -30], [0.38, -31], [0.55, -4], [0.7, 6], [0.84, -7], [1, -9]), stream = line([0, 12], [0.12, 17], [0.27, 11], [0.44, 21], [0.6, 27], [0.75, 17], [0.88, 11], [1, 0]);
export const streamAt = (z) => stream(down(z)), wayAt = (z) => way(down(z));
const bedAt = (z) => 1.3 + 1.1 * down(z) + 0.35 * Math.sin(z * 0.31), WAY = 1.8;
/** How far a place is from the edge of the way, or of the water. Below nought it is on it. */
const clearOf = (x, z) => Math.min(Math.abs(x - wayAt(z)) - WAY, Math.abs(x - streamAt(z)) - bedAt(z) - 0.8);
/** A strip that lies on the ground along `at`, `over` it. */
function ribbon(M, at, half, z0, z1, over, mat, n = 110) {
  const row = (i) => { const z = lerp(z0, z1, i / n), x = at(z), dx = (at(z + 0.4) - at(z - 0.4)) / 0.8, l = Math.hypot(1, dx), w = typeof half === "function" ? half(z) : half; return [[x - w / l, z + (w * dx) / l], [x + w / l, z - (w * dx) / l]].map(([a, b]) => [a, groundAt(a, b) + (typeof over === "function" ? over(b) : over), b]); };
  for (let i = 0; i < n; i++) { const [a, b] = row(i), [c, d] = row(i + 1); M.quad(c, d, b, a, mat); }
}
/** Running water: small pieces of it, drawn out along the way it runs, white over the ledges and here and there between them. */
function running(M, $) {
  const n = 520, m = 15, z0 = COURT + 0.6, z1 = FOOT - 3, at = (i, j) => { const z = lerp(z0, z1, i / n), x = streamAt(z) + (j / m - 0.5) * 2 * bedAt(z); return [x, groundAt(x, z) + 0.17, z]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const z = lerp(z0, z1, i / n), across = (j / m) * 2 * bedAt(z), along = z * 0.2 + 0.35 * noise(across * 1.1, 7), ledge = 1 - Math.abs(((along % 1) + 1) % 1 - 0.5) * 2;
    const white = 0.62 * noise(across * 3.2 + 3, z * 0.42) + 0.38 * noise(across * 5.5, z * 1.1 + 5) + 0.42 * smooth(0.74, 1, ledge) * (0.4 + noise(across * 1.3, z * 0.3 + 40)), foam = white > 0.78;
    M.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), foam ? $.foam : $.brook, foam ? 0.7 + 0.3 * noise(j, z * 3) : 1);
  }
}
/** Something that was made standing on level ground, set on the hill. */
export function stand(M, x, z, make) { const from = M.p.length; make(); const y = groundAt(x, z) - 0.15; for (let i = from + 1; i < M.p.length; i += 3) M.p[i] += y; }

/** Lamps along the way, on its left side. */
export const LAMPS = Array.from({ length: 11 }, (_, i) => { const z = lerp(FOOT - 5, COURT + 9, i / 10); return [wayAt(z) - WAY - 0.7, z]; });

export function rise(M, $) {
  const flowers = [$.red, $.rose, $.white, $.violet, $.yellow, $.rose, $.red, $.white], sweep = (x, z, k, at) => flowers[Math.floor(noise(x * k + at, z * k * 0.8 + at) * 1.7 * flowers.length) % flowers.length], rnd = chance(77);
  const step = 2.5, X = 182, normal = (x, z) => unit([groundAt(x - 0.6, z) - groundAt(x + 0.6, z), 1.2, groundAt(x, z - 0.6) - groundAt(x, z + 0.6)]);
  for (let x = -X; x < X; x += step) for (let z = FOOT + 36.5; z > TOP.z - 60; z -= step) { const q = [[x, z], [x + step, z], [x + step, z - step], [x, z - step]], p = q.map(([a, b]) => [a, groundAt(a, b), b]), n = q.map(([a, b]) => normal(a, b)); M.tri(p[0], p[1], p[2], $.hill, 1, n[0], n[1], n[2]); M.tri(p[0], p[2], p[3], $.hill, 1, n[0], n[2], n[3]); }
  // The mosque's court: a low wall round it, and steps up to it.
  const wall = (x0, z0, x1, z1) => { M.box(x0, TOP.y - 6, z0, x1, TOP.y + 0.35, z1, $.stone); M.box(x0 - 0.12, TOP.y + 0.35, z0 - 0.12, x1 + 0.12, TOP.y + 0.55, z1 + 0.12, $.pale); };
  wall(-WIDE, COURT - 0.6, -5, COURT); wall(5, COURT - 0.6, WIDE, COURT); for (const s of [-1, 1]) wall(s < 0 ? -WIDE - 0.6 : WIDE, COURT - 16, s < 0 ? -WIDE : WIDE + 0.6, COURT);
  for (let i = 0; i < 9; i++) M.box(-5, TOP.y - 6, COURT + i * 0.55 - 0.6, 5, TOP.y - i * 0.36, COURT + (i + 1) * 0.55 - 0.6, $.pale);
  M.quad([-WIDE, TOP.y + 0.04, COURT], [WIDE, TOP.y + 0.04, COURT], [WIDE, TOP.y + 0.04, TOP.z + 6], [-WIDE, TOP.y + 0.04, TOP.z + 6], $.path);
  // The stream falls from under the wall, runs down over its stones, white where it is steep, and rests in a round basin at the foot.
  ribbon(M, streamAt, (z) => bedAt(z) + 0.45, COURT + 0.4, FOOT - 3, 0.08, $.rock); running(M, $);
  const spring = streamAt(COURT + 0.4), pour = groundAt(spring, COURT + 0.9); for (let i = 0; i < 9; i++) { const x0 = spring - 1.35 + i * 0.3; M.quad([x0, pour, COURT + 1], [x0 + 0.3, pour, COURT + 1], [x0 + 0.3, TOP.y - 0.5, COURT + 0.35], [x0, TOP.y - 0.5, COURT + 0.35], i % 4 === 2 ? $.brook : $.foam); }
  for (let i = 0; i < 260; i++) { const z = lerp(COURT + 1, FOOT - 4, rnd()), s = rnd() < 0.5 ? -1 : 1, x = streamAt(z) + s * (bedAt(z) + 0.5 + 0.6 * rnd()); M.ball([x, groundAt(x, z) + 0.1, z], 0.2 + 0.32 * rnd(), rnd() < 0.7 ? $.rock : $.pale, 0.8 + 0.4 * rnd(), 4, 0.7); }
  const end = streamAt(FOOT - 1.5); M.lathe(end, 0, FOOT - 1.5, [[3.6, 0], [3.6, 0.55], [3.15, 0.55], [3.15, 0.3]], 24, $.pale); M.lathe(end, 0.42, FOOT - 1.5, [[3.2, 0], [0.001, 0]], 24, $.water, { flat: true });
  // The way, and its lamps.
  ribbon(M, wayAt, WAY + 0.35, COURT + 4.6, FOOT + 3.4, 0.09, $.pale); ribbon(M, wayAt, WAY, COURT + 4.6, FOOT + 3.4, 0.14, $.path);
  for (const [x, z] of LAMPS) stand(M, x, z, () => { M.lathe(x, 0, z, [[0.16, 0], [0.07, 0.25], [0.05, 2.4], [0.14, 2.5]], 6, $.iron); M.lathe(x, 2.5, z, [[0.14, 0], [0.24, 0.22], [0.18, 0.5]], 6, $.lantern, { flat: true }); M.lathe(x, 3, z, [[0.26, 0], [0.02, 0.3]], 6, $.iron, { flat: true }); });
  // Flowers: along the water, a few along the way (the rest there are the reader's own roses), and in drifts over the grass.
  for (let i = 0; i < 9000; i++) { const z = lerp(COURT + 3, FOOT, rnd()), side = rnd() < 0.5 ? -1 : 1, water = rnd() < 0.86, x = water ? streamAt(z) + side * (bedAt(z) + 0.9 + 2.2 * rnd() ** 2) : wayAt(z) + side * (WAY + 0.5 + 0.9 * rnd()); if (clearOf(x, z) < 0.2 || (water && noise(x * 0.4, z * 0.35 + 60) < 0.34)) continue; M.ball([x, groundAt(x, z) + 0.16 + rnd() * 0.22, z], 0.13 + rnd() * 0.12, sweep(x, z, 0.12, 9), 0.85 + rnd() * 0.3, 3, 0.75); }
  for (let i = 0; i < 52000; i++) { const x = (rnd() * 2 - 1) * 120, z = lerp(TOP.z + 4, FOOT, rnd()), patch = noise(x * 0.055 + 3, z * 0.05 + 8) + 0.35 * noise(x * 0.3, z * 0.3) + 0.34 * (rnd() - 0.5); if (patch < 0.76 || clearOf(x, z) < 0.6 || (Math.abs(x) < WIDE + 2 && z < COURT + 1) || flank(x, z) < 0.04) continue; M.ball([x, groundAt(x, z) + 0.22, z], 0.14 + rnd() * 0.14, sweep(x, z, 0.055, 30), 0.85 + rnd() * 0.3, 3, 0.7); }
  // Low bushes here and there.
  for (let i = 0; i < 230; i++) { const x = (rnd() * 2 - 1) * 125, z = lerp(TOP.z + 6, FOOT - 2, rnd()), r = 0.45 + 0.75 * rnd() ** 2; if (clearOf(x, z) < r + 0.6 || (Math.abs(x) < WIDE + 3 && z < COURT + 3) || flank(x, z) < 0.06) continue; const mat = rnd() < 0.5 ? $.box : rnd() < 0.5 ? $.sidr : $.leaf; stand(M, x, z, () => { for (let k = 0; k < 70 * r + 30; k++) { const a = rnd() * TAU, up = rnd(), w = Math.sqrt(1 - up * up) * r * (0.8 + 0.3 * rnd()); M.leaf([x + Math.sin(a) * w, up * r * 0.9 + 0.1, z + Math.cos(a) * w], [Math.sin(a), 0.6 + rnd(), Math.cos(a)], [Math.sin(a) + rnd() - 0.5, 1, Math.cos(a) + rnd() - 0.5], 0.3 + 0.2 * rnd(), 0.2, mat, 0.7 + 0.6 * rnd()); } }); }
  // Trees that are always there: shade on the shoulders of the hill, almonds and jacarandas in flower, cypresses by the court.
  for (const [i, [x, z, h]] of [[-32.8, COURT - 1, 11.5], [-35.6, COURT - 7, 13], [-38.8, COURT - 3, 9.5], [32.6, COURT - 2, 12.5], [35.8, COURT - 6, 11]].entries()) stand(M, x, z, () => cypressFar(M, x, 0, z, h, 1.15, 61 + i, { bark: $.bark, leaf: $.dark }));
  const always = [["sidr", -56, COURT - 4, 8.5, 5.4], ["sidr", -64, COURT + 4, 6.4, 4], ["sidr", -88, COURT + 21, 8, 5.2], ["sidr", -97, COURT + 27, 6, 3.8], ["sidr", -62, COURT - 24, 9.5, 6], ["sidr", 58, COURT - 8, 9, 5.6], ["sidr", 90, COURT + 7, 8, 5], ["sidr", 99, COURT + 14, 6.4, 4.2], ["sidr", 66, COURT - 26, 9.5, 6], ["sidr", 74, COURT + 34, 6.6, 4.2], ["sidr", -78, -32, 6.8, 4.4],
    ["almond", -47, COURT + 17, 5.6, 3.4], ["almond", -36, -27, 5.2, 3.1], ["almond", 38, -50, 5.6, 3.4], ["almond", 47, COURT + 26, 5, 3], ["jacaranda", -62, -54, 7, 4.4], ["jacaranda", 45, -23, 6.4, 4], ["jacaranda", 31, COURT + 14, 6, 3.7]];
  for (const [i, [kind, x, z, h, r]] of always.entries()) stand(M, x, z, () => fruitTree(M, x, z, h, r, 1, 101 + i * 2, KINDS[kind], $));
}

/** A place on the hill as the picture shows it: right of the middle, below the eye, and how many points make a metre there. */
export const seen = (x, y, z) => { const s = F / (EYE[2] - z); return [x * s, (EYE[1] - y) * s, s].map((v) => Math.round(v * 100) / 100); };
/**
 * Marked for the app: where the reader's own trees go, in the order they are planted, and the line of the stream. A tree is given a
 * place where it hides as little as it can of the way, of the water and of the mosque, first where a phone shows it.
 */
export function marks() {
  const at = (x, z, up = 0) => seen(x, groundAt(x, z) + up, z), many = (n, from, to, x, half) => Array.from({ length: n }, (_, i) => { const z = lerp(from, to, i / (n - 1)); return [...at(x(z), z), half(z)]; });
  const lines = [...many(150, COURT + 5, FOOT + 2, wayAt, () => WAY), ...many(150, COURT + 1, FOOT - 3, streamAt, bedAt)];
  /** How much a crown so high and so wide, over a trunk, hides from here. */
  const hides = ([u, v, s], high, wide) => { const top = v - high * s, r = wide * s; let sum = 0; for (const [a, b, k, half] of lines) if (b < v + 0.5) { const across = Math.max(0, Math.abs(a - u) - half * k), up = b - top; if (across * across + up * up < r * r) sum += 1; } return sum + (Math.abs(u) < 41 + r && top - r < -53 && v < -20 ? 60 : 0); };
  const shown = (u) => (u > -108 && u < 70 ? 1 : u > -150 && u < 118 ? 0.62 : 0.36);
  /** One after another, each where it has room, hides little and is seen. */
  const choose = (places, n, high, wide, apart, worst) => { const left = places.map(([x, z]) => { const p = at(x, z); return { p, hid: hides(p, high, wide) }; }).filter((q) => q.hid <= worst), out = []; while (out.length < n && left.length) { let best = -1, most = -1e9; left.forEach(({ p, hid }, i) => { let room = 40; for (const q of out) room = Math.min(room, Math.hypot(p[0] - q[0], (p[1] - q[1]) * 1.7)); if (room < apart * p[2]) return; const worth = Math.min(room, 24) * shown(p[0]) - hid * 0.7; if (worth > most) { most = worth; best = i; } }); if (best < 0) break; out.push(left.splice(best, 1)[0].p); } return out; };
  const free = (x, z, room) => clearOf(x, z) > room && flank(x, z) > 0.16 && !(Math.abs(x) < WIDE + 3 && z < COURT + 3), grid = (dx, dz, room, seed) => { const list = []; for (let z = FOOT - 3; z > COURT - 14; z -= dz) for (let c = -Math.ceil(110 / dx); c <= 110 / dx; c++) { const x = c * dx + dx * 0.8 * (noise(c * 1.7 + seed, z) - 0.5), q = z + dz * 0.8 * (noise(c * 2.3, z * 1.9 + seed) - 0.5); if (free(x, q, room)) list.push([x, q]); } return list; };
  // Palms: beside the way and the water, and on the shoulders of the hill; fruit trees over all the grass; roses along the way, then along the water.
  const beside = grid(2.6, 3.4, 1.7, 3).filter(([x, z]) => clearOf(x, z) < 5.5), palms = choose(beside, 22, 9.2, 3.2, 3.1, 9), shoulders = grid(4.2, 5, 5, 11).filter(([x, z]) => Math.abs(x) > 34 && z < -46);
  const more = choose(shoulders, 38, 9.2, 3.2, 2.6, 4), all = [...palms.slice(0, 8), ...palms.slice(8).flatMap((p, i) => (more[i] ? [p, more[i]] : [p])), ...more.slice(palms.length - 8)].slice(0, 60);
  const clear = ([u, v, s]) => all.every(([a, b, k]) => Math.abs(a - u) > 1.6 * k || Math.abs(b - v) > 3 * s), fruit = choose(grid(4.4, 4.6, 3.4, 21), 260, 3.6, 2.6, 3.4, 3).filter(clear).slice(0, 120);
  const along = (line, half, n, from, to) => Array.from({ length: n }, (_, i) => { const z = lerp(from, to, Math.floor(i / 2) / (n / 2 - 1)), s = i % 2 ? 1 : -1, d = line(z + 0.5) - line(z - 0.5), l = Math.hypot(1, d), off = half(z) + 0.95; return at(line(z) + (s * off) / l, z - (s * off * d) / l); });
  const roses = [...along(wayAt, () => WAY, 80, FOOT - 1.5, COURT + 7), ...along(streamAt, (z) => bedAt(z) + 0.5, 40, FOOT - 6, COURT + 8)];
  return { mosque: seen(TOP.x, TOP.y, TOP.z), palms: all, fruit, roses, stream: Array.from({ length: 25 }, (_, i) => { const z = lerp(COURT + 1, FOOT - 4, i / 24); return [...at(streamAt(z), z, 0.2), Math.round(bedAt(z) * 100) / 100]; }), lamps: LAMPS.map(([x, z]) => at(x, z, 2.75)) };
}
