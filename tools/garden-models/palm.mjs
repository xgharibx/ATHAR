/**
 * The date palm: a trunk of cut frond bases, a full crown of arching fronds, old dry ones under it, and bunches of dates.
 * Lengths are points of the screen on a tall phone; the foot of the trunk is at (0, 0). The crown is in parts that sway each on its own.
 */
import { Mesh, TAU, add, chance, clamp, cross, lerp, noise, smooth, unit } from "./mesh.mjs";

export const HEIGHT = 330, LEAN = 0.14;
export const view = { long: true, scale: 1.5, left: -190, right: 270, top: 500, bottom: -12 };
export const panels = [[0, 1], [1, 0.6], [2, 0.6], [3, 0.42]];
export const samples = 144, sheet = 1100;
const FROND = 124;
/** Where the trunk's middle is, `t` of the way up: the same line as the drawn palm (gardenSprites.ts). */
const stem = (t) => [2 * (1 - t) * t * LEAN * HEIGHT * 0.15 + t * t * LEAN * HEIGHT, t * HEIGHT, 0];
const TOP = stem(1);
export const parts = ["trunk", "dry", "backLeft", "backRight", "backTop", "left", "right", "leftLow", "rightLow", "top", "frontLeft", "frontRight", "front", "dates0", "dates1", "dates2"].map((name) => ({ name }));
const PART = Object.fromEntries(parts.map((p, i) => [p.name, i]));

const M_ = {
  bark: { rgb: [0.4, 0.29, 0.19], stain: (x, y, z, a, b, c, n) => 0.7 + 0.6 * n(x * 0.35, y * 0.12, z * 0.35) }, base: { rgb: [0.47, 0.35, 0.23], stain: (x, y, z, a, b, c, n) => 0.72 + 0.5 * n(x * 0.6, y * 0.6, z * 0.6) }, fibre: { rgb: [0.3, 0.2, 0.11] },
  young: { rgb: [0.2, 0.32, 0.075], thin: 0.55 }, leaf: { rgb: [0.135, 0.24, 0.07], thin: 0.45 }, old: { rgb: [0.2, 0.25, 0.09], thin: 0.4 }, rib: { rgb: [0.42, 0.44, 0.17] }, dry: { rgb: [0.46, 0.33, 0.17], thin: 0.35 },
  stalk: { rgb: [0.85, 0.46, 0.08] }, date: { rgb: [0.8, 0.31, 0.06], gloss: 0.12, tight: 16 }, ripe: { rgb: [0.96, 0.52, 0.11], gloss: 0.12, tight: 16 },
};
const names = Object.keys(M_), $ = Object.fromEntries(names.map((n, i) => [n, i]));
export const world = () => ({ materials: names.map((n) => M_[n]), high: unit([-0.5, 0.68, 0.53]), low: unit([-0.82, 0.26, 0.5]) });

function frond(M, rnd, a, rise, long, mat, droop, dead = false) {
  const out = [Math.sin(a), 0, Math.cos(a)], side = [out[2], 0, -out[0]]; const N = 46; let p = add(TOP, [out[0] * 5, -4 + Math.max(0, rise) * 7, out[2] * 5]), e = rise; const spine = [], twist = (rnd() - 0.5) * 0.7, bend = (rnd() - 0.5) * 0.35;
  for (let j = 0; j <= N; j++) { const t = j / N, d = unit([out[0] * Math.cos(e) + side[0] * bend * t, Math.sin(e), out[2] * Math.cos(e) + side[2] * bend * t]); spine.push([p, d]); p = add(p, d, long / N); e -= droop * (0.35 + 1.5 * t) / N; }
  M.tube(spine.filter((_, i) => i % 3 === 0 || i === N).map(([q], i, all) => [...q, lerp(2.5, 0.35, (i / (all.length - 1)) ** 0.7)]), 5, dead ? $.dry : $.rib, 0.95);
  for (let j = 4; j < N; j++) for (const s of [-1, 1]) {
    if (dead && rnd() < 0.25) continue; const t = j / N, [q, d] = spine[j], up = unit(cross(side, d)), lift = 0.42 - 0.5 * t + twist * s * 0.35, L = long * 0.225 * Math.sin(Math.PI * clamp(0.1 + t * 0.86)) ** 0.55 * (0.82 + rnd() * 0.36), forward = 0.55 + 0.75 * t;
    const dir = unit([side[0] * s + d[0] * forward + up[0] * lift + (rnd() - 0.5) * 0.3, side[1] * s + d[1] * forward + up[1] * lift - (dead ? 0.7 : 0.16) + (rnd() - 0.5) * 0.3, side[2] * s + d[2] * forward + up[2] * lift + (rnd() - 0.5) * 0.3]), tint = (0.72 + rnd() * 0.5) * (j % 9 === 0 ? 1.12 : 1);
    const half = add(q, dir, L * 0.55), fall = unit([dir[0], dir[1] - (dead ? 0.8 : 0.32) - rnd() * 0.25, dir[2]]); const w = 1.9 + 0.7 * Math.sin(Math.PI * t), S = unit(cross(dir, up)), l = add(half, S, w / 2), r = add(half, S, -w / 2), c = add(half, up, -0.5), tip = add(half, fall, L * 0.45);
    M.tri(add(q, S, w * 0.32), l, c, mat, tint); M.tri(add(q, S, -w * 0.32), c, r, mat, tint); M.tri(add(q, S, w * 0.32), c, add(q, S, -w * 0.32), mat, tint); M.tri(l, tip, c, mat, tint * 1.08); M.tri(c, tip, r, mat, tint * 1.08);
  }
}

export function build() {
  const M = new Mesh(), rnd = chance(613);
  // The trunk: wider where it roots, and wrapped in the stumps of the fronds it once bore.
  M.as(PART.trunk); const wide = (t) => HEIGHT * (0.0285 - t * 0.0045 + 0.012 * Math.exp(-t * 24)); M.tube(Array.from({ length: 41 }, (_, i) => [...stem(i / 40), wide(i / 40)]), 20, $.bark);
  for (let i = 0; i < 1150; i++) {
    const t = (i + 0.5) / 1150, a = i * 2.39996, c = stem(t), out = [Math.sin(a), 0, Math.cos(a)], side = [out[2], 0, -out[0]], r = wide(t), k = (0.85 + rnd() * 0.35) * (t > 0.93 ? 1.3 : 1), w = 3.6 * k, h = 3.4 * k, far = (1.5 + rnd() * 1.3) * k * (0.75 + 0.7 * t), o = add(c, out, r - 0.4), tint = 0.62 + rnd() * 0.6;
    const L = add(add(o, side, -w), [0, h * 0.2, 0]), R = add(add(o, side, w), [0, h * 0.2, 0]), D = add(o, [0, -h * 1.1, 0]), U = add(add(o, out, far), [0, h * 1.15, 0]), B = add(o, [0, h * 1.5, 0]); M.tri(L, D, U, $.base, tint); M.tri(D, R, U, $.base, tint); M.tri(L, U, B, $.base, tint * 0.6); M.tri(U, R, B, $.base, tint * 0.6);
  }
  M.lathe(TOP[0], TOP[1] - 16, 0, [[8.5, 0], [11.5, 7], [11, 15], [6, 24], [0.01, 28]], 16, $.fibre); for (let i = 0; i < 260; i++) { const a = rnd() * TAU, y = rnd() * 26, r = 10.5 - Math.max(0, y - 14) * 0.45; M.leaf([TOP[0] + Math.sin(a) * r, TOP[1] - 16 + y, Math.cos(a) * r], [Math.sin(a) * 0.5, 1 - rnd() * 1.6, Math.cos(a) * 0.5], [Math.sin(a), 0, Math.cos(a)], 6 + rnd() * 6, 1.5, $.fibre, 0.7 + rnd() * 0.8); }
  // The crown: the youngest stand up in the middle, each older ring leans lower and arches more.
  const LIVE = 66;
  for (let i = 0; i < LIVE; i++) {
    const age = i / (LIVE - 1), a = i * 2.39996 + (rnd() - 0.5) * 0.3, rise = lerp(1.42, -0.5, age ** 0.82) + (rnd() - 0.5) * 0.16, long = FROND * (0.7 + 0.36 * smooth(0, 0.35, age)) * (0.92 + rnd() * 0.14), droop = lerp(0.75, 1.75, age) * (0.85 + rnd() * 0.3);
    // Which part it belongs to, by where the middle of it ends up.
    const e = rise - droop * 0.35, x = Math.sin(a) * Math.cos(e), z = Math.cos(a) * Math.cos(e), y = Math.sin(e); let part; if (z < -0.42) part = Math.abs(x) < 0.45 && y > 0.2 ? "backTop" : x < 0 ? "backLeft" : "backRight"; else if (z > 0.42) part = x < -0.42 ? "frontLeft" : x > 0.42 ? "frontRight" : "front"; else part = y > 0.6 ? "top" : x < 0 ? (y > -0.05 ? "left" : "leftLow") : y > -0.05 ? "right" : "rightLow";
    M.as(PART[part]); frond(M, rnd, a, rise, long, age < 0.2 ? $.young : age > 0.82 ? $.old : $.leaf, droop);
  }
  M.as(PART.dry); for (let i = 0; i < 17; i++) frond(M, rnd, i * 2.39996 + 0.5, -1.18 - rnd() * 0.25, FROND * (0.72 + rnd() * 0.24), $.dry, 0.35, true);
  // Dates: a bright stalk arching out, and strands hung with fruit.
  [[-1.05, 0.6], [0.08, 0.9], [1.1, 0.5]].forEach(([a, z], n) => {
    M.as(PART[`dates${n}`]); const from = add(TOP, [Math.sin(a) * 7, -8, 10]), knee = add(TOP, [Math.sin(a) * 26, -26, 26 + z * 8]), hang = add(knee, [Math.sin(a) * 8, n === 1 ? -44 : -30 - n * 4, 4]); M.tube([[...from, 1.9], [...lerp3(from, knee, 0.6), 1.9], [...knee, 1.6], [...lerp3(knee, hang, 0.55), 1.4], [...hang, 1.1]], 6, $.stalk);
    for (let i = 0; i < 34; i++) { const b = rnd() * TAU, spread = Math.sqrt(rnd()) * 12, end = add(hang, [Math.sin(b) * spread, -19 - rnd() * 17, Math.cos(b) * spread]), mid = add(lerp3(hang, end, 0.4), [Math.sin(b) * spread * 0.3, 3, Math.cos(b) * spread * 0.3]); M.tube([[...hang, 0.45], [...mid, 0.4], [...end, 0.3]], 3, $.stalk); for (let k = 0; k < 9; k++) { const u = 0.26 + k * 0.085, q = u < 0.4 ? lerp3(hang, mid, u / 0.4) : lerp3(mid, end, (u - 0.4) / 0.6); M.ball(add(q, [(rnd() - 0.5) * 3, (rnd() - 0.5) * 2, (rnd() - 0.5) * 3]), 1.65 + rnd() * 0.4, rnd() < 0.3 ? $.ripe : $.date, 0.75 + rnd() * 0.5, 5, 1.35); } }
  });
  return M;
}
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export { noise };
