/** The mosque and the bostan before it: metres, the door at the middle, the garden running toward us along z. */
import { Mesh, TAU, archWall, chance, clamp, lerp, pointed, smooth, unit } from "./mesh.mjs";
import { bed, cypressFar, hedge, orangeTree, palmFar } from "./plants.mjs";

/** We stand ten metres up, 120 from the door. One metre of the mosque is about 3.4 points of the screen. */
export const view = { eye: [0, 10, 120], f: 396, scale: 1.6, left: -230, right: 230, top: 134, bottom: -93 };
export const parts = [{ name: "mosque" }];
/** [which light, its brightest]: how much is seen, high sun, low sun, open sky, lamps, the sky in the water. */
export const panels = [[0, 1], [1, 0.95], [2, 0.95], [3, 0.95], [4, 1.6], [5, 1]];
export const samples = 256;

const weather = (x, y, z, nx, ny, nz, noise) => (0.86 + 0.2 * noise(x * 0.33 + 3, y * 0.5, z * 0.33) + 0.1 * noise(x * 2.1, y * 1.3, z * 2.1)) * (((y * 1.25) % 1 + 1) % 1 < 0.13 ? 0.93 : 1) * (0.9 + 0.1 * smooth(0, 3, y));
const grass = (x, y, z, nx, ny, nz, noise) => 0.62 + 0.42 * noise(x * 0.35, z * 0.22) + 0.5 * noise(x * 3.1, z * 2.2) * noise(x * 9, z * 5);
const lattice = (x, y) => { const a = Math.abs(((x * 2.2 + y * 2.2) % 1 + 1) % 1 - 0.5), b = Math.abs(((x * 2.2 - y * 2.2) % 1 + 1) % 1 - 0.5); return a < 0.1 || b < 0.1 ? 0.35 : 1; };
const M_ = {
  stone: { rgb: [0.74, 0.63, 0.48], stain: weather }, pale: { rgb: [0.82, 0.74, 0.6], stain: weather }, shade: { rgb: [0.5, 0.41, 0.31], stain: weather },
  tile: { rgb: [0.07, 0.24, 0.19], gloss: 0.4, tight: 24, stain: (x, y, z, a, b, c, noise) => 0.82 + 0.36 * noise(x * 0.8, y * 0.8, z * 0.8) }, gold: { rgb: [0.86, 0.58, 0.18], gloss: 0.7, tight: 14 },
  window: { rgb: [0.09, 0.1, 0.12], glow: (x, y) => 1.05 * lattice(x, y) }, door: { rgb: [0.2, 0.11, 0.05], glow: (x, y) => 0.95 * (0.65 + 0.5 * smooth(6.5, 1.5, y)) }, small: { rgb: [0.09, 0.1, 0.12], glow: 0.8 },
  path: { rgb: [0.6, 0.53, 0.42], stain: (x, y, z, a, b, c, noise) => (0.86 + 0.24 * noise(x * 0.9, z * 0.7)) * (((z * 0.62) % 1 + 1) % 1 < 0.06 || ((x * 0.62) % 1 + 1) % 1 < 0.06 ? 0.84 : 1) },
  lawn: { rgb: [0.115, 0.2, 0.04], stain: grass, fade: (x, z, noise) => smooth(33, 25, Math.abs(x) + 9 * (noise(z * 0.16, x * 0.12) - 0.5)) * smooth(-46, -36, z) },
  water: { rgb: [0.1, 0.16, 0.18], water: 0.022 }, bark: { rgb: [0.24, 0.17, 0.11] }, heart: { rgb: [0.02, 0.045, 0.012] }, leaf: { rgb: [0.085, 0.19, 0.04], thin: 0.35 }, box: { rgb: [0.07, 0.17, 0.035], thin: 0.2 }, dark: { rgb: [0.04, 0.1, 0.034], thin: 0.12 }, frond: { rgb: [0.13, 0.215, 0.065], thin: 0.35 }, dry: { rgb: [0.34, 0.24, 0.12], thin: 0.3 },
  orange: { rgb: [0.9, 0.34, 0.03] }, dates: { rgb: [0.55, 0.22, 0.04] }, red: { rgb: [0.72, 0.05, 0.06] }, rose: { rgb: [0.82, 0.3, 0.42] }, white: { rgb: [0.86, 0.84, 0.76] }, violet: { rgb: [0.36, 0.2, 0.62] }, yellow: { rgb: [0.88, 0.62, 0.08] }, iron: { rgb: [0.06, 0.055, 0.05] }, lantern: { rgb: [0.5, 0.4, 0.25], glow: 2.4 },
};
const names = Object.keys(M_), $ = Object.fromEntries(names.map((n, i) => [n, i]));
const posts = []; for (const s of [-1, 1]) for (const z of [15, 26, 37, 47, 58, 69]) posts.push([s * 6.95, z]);

export const world = () => ({
  materials: names.map((n) => M_[n]), high: unit([-0.5, 0.66, 0.56]), low: unit([-0.8, 0.27, 0.54]),
  lamps: [
    ...posts.map(([x, z]) => ({ at: [x, 2.75, z], power: 2.6, r: 0.18 })),
    ...[-14.75, -10.25, -5.75, 5.75, 10.25, 14.75].map((x) => ({ at: [x, 5, 3], power: 5.5, r: 0.3 })), { at: [0, 6.6, 4.4], power: 12, r: 0.4 }, { at: [0, 3, 8.6], power: 5, r: 0.4 },
    ...[-1, 1].flatMap((s) => [{ at: [s * 20.5, 26.2, 6.6], power: 5, r: 0.25 }, { at: [s * 20.5, 37.4, 3], power: 5, r: 0.25 }, { at: [s * 17, 1.9, 13], power: 26, r: 0.4 }, { at: [s * 9.2, 12.4, 5.2], power: 34, r: 0.6 }, { at: [s * 11, 20, 4], power: 60, r: 0.8 }]),
  ],
});

/** A dome that swells a little before it closes to a point, its ribs, and the gold above it. */
function dome(M, x, y, z, r, tall, mat, sides, ribs, gold) {
  const N = 26, profile = Array.from({ length: N + 1 }, (_, i) => { const t = i / N, a = t * Math.PI * 0.5; return [r * (Math.cos(a) ** 0.86 - 0.075 * (1 - smooth(0, 0.2, t)) + 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.9)) * (1 - t)) * (1 - 0.12 * t * t), tall * (0.84 * Math.sin(a) + 0.16 * t ** 6)]; }); profile[N][0] = 0;
  M.lathe(x, y, z, profile, sides, mat, ribs ? { rib: (a, t) => 0.016 * (Math.abs(Math.sin((a * ribs) / 2)) - 0.6) * (1 - t) } : {}); M.lathe(x, y - 0.02, z, [[r * 1.05, 0], [r * 1.09, 0.12 * Math.min(1, r / 4)], [r * 1.04, 0.3 * Math.min(1, r / 4)]], sides, $.pale); finial(M, x, y + tall * 0.985, z, gold);
}
/** Balls, a point and a crescent open to the sky. */
function finial(M, x, y, z, k) {
  M.lathe(x, y - 0.12 * k, z, [[0.2 * k, 0], [0.1 * k, 0.2 * k], [0.08 * k, 0.4 * k]], 8, $.gold); M.ball([x, y + 0.5 * k, z], 0.3 * k, $.gold, 1, 6); M.ball([x, y + 1.02 * k, z], 0.2 * k, $.gold, 1, 6); M.lathe(x, y + 1.1 * k, z, [[0.07 * k, 0], [0.05 * k, 0.5 * k]], 6, $.gold);
  const c = y + 2.05 * k, R = 0.5 * k; let last = null; for (let i = 0; i <= 18; i++) { const a = lerp(-2.45, 2.45, i / 18) - Math.PI / 2, w = 0.16 * k * Math.cos((i / 18 - 0.5) * Math.PI) ** 0.7 + 0.015 * k, o = [x + Math.cos(a) * R, c + Math.sin(a) * R], n = [Math.cos(a), Math.sin(a)], q = [[o[0] - n[0] * w, o[1] - n[1] * w], [o[0] + n[0] * w * 0.4, o[1] + n[1] * w * 0.4]]; if (last) { M.quad([...last[0], z + 0.1 * k], [...q[0], z + 0.1 * k], [...q[1], z + 0.1 * k], [...last[1], z + 0.1 * k], $.gold); } last = q; }
}
/** A pointed pane of light. */
function pane(M, x, y, z, w, spring, rise, mat, back = 0) { const N = 10; for (let i = 0; i < N; i++) { const a = -w * Math.cos((Math.PI * i) / N), b = -w * Math.cos((Math.PI * (i + 1)) / N), h = (v) => spring + rise * pointed(Math.min(1, Math.abs(v) / w)); M.quad([x + a, y, z - back], [x + b, y, z - back], [x + b, h(b), z - back], [x + a, h(a), z - back], mat); } }
function merlons(M, x0, x1, y, z, size, mat) { const n = Math.round((x1 - x0) / (size * 1.7)); for (let i = 0; i < n; i++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / n; M.box(x - size / 2, y, z - 0.35, x + size / 2, y + size * 0.8, z, mat); M.tri([x - size / 2, y + size * 0.8, z], [x + size / 2, y + size * 0.8, z], [x, y + size * 1.35, z], mat); M.tri([x + size / 2, y + size * 0.8, z - 0.35], [x - size / 2, y + size * 0.8, z - 0.35], [x, y + size * 1.35, z - 0.35], mat); } }
const ledge = (M, x0, x1, y, z, tall = 0.4, out = 0.35, mat = $.pale) => { M.box(x0 - out, y, z - 0.5, x1 + out, y + tall, z + out, mat); M.box(x0 - out * 0.5, y - tall * 0.6, z - 0.5, x1 + out * 0.5, y, z + out * 0.5, mat); };

function minaret(M, x, z) {
  M.box(x - 2.5, 0, z - 2.5, x + 2.5, 1.6, z + 2.5, $.pale); M.box(x - 2.2, 1.6, z - 2.2, x + 2.2, 11, z + 2.2, $.stone); ledge(M, x - 2.2, x + 2.2, 11, z + 2.2, 0.45, 0.35); M.box(x - 2.55, 11, z - 2.55, x + 2.55, 11.45, z + 2.2, $.pale);
  pane(M, x, 5, z + 2.22, 0.55, 7.4, 0.9, $.window); archWall(M, x - 1.1, x + 1.1, 4.2, 9.4, z + 2.42, 0.2, [{ x, w: 0.62, foot: 5, spring: 7.4, rise: 1 }], $.pale);
  const eight = { flat: true, turn: Math.PI / 8 }; M.lathe(x, 11.45, z, [[2.5, 0], [2.0, 0.9], [1.92, 1.1], [1.86, 12.2]], 8, $.stone, eight); for (const y of [17.2, 22.6]) M.lathe(x, y, z, [[1.86, 0], [2.12, 0.14], [2.12, 0.4], [1.86, 0.55]], 8, $.pale, eight);
  for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, w = 0.34; const at = (u, y, r = 1.76) => [x + Math.sin(a) * r + Math.cos(a) * u, y, z + Math.cos(a) * r - Math.sin(a) * u]; for (const [y0, y1] of [[13.4, 16], [18.7, 21.4]]) { M.quad(at(-w, y0), at(w, y0), at(w, y1), at(-w, y1), $.shade); M.tri(at(-w, y1), at(w, y1), at(0, y1 + 0.55), $.shade); } }
  const balcony = (y, r, out) => { for (let i = 0; i < 4; i++) M.lathe(x, y + i * 0.42, z, [[lerp(r, out, i / 4), 0], [lerp(r, out, (i + 0.85) / 4), 0.34], [lerp(r, out, (i + 1) / 4), 0.42]], 16, i % 2 ? $.pale : $.stone, { flat: true }); const top = y + 1.68; M.lathe(x, top, z, [[0.1, 0.2], [out + 0.12, 0.2], [out + 0.12, 0], [out, 0]].reverse(), 16, $.pale, { flat: true }); for (let i = 0; i < 16; i++) { const a = ((i + 0.5) * TAU) / 16; M.lathe(x + Math.sin(a) * out * 0.97, top + 0.2, z + Math.cos(a) * out * 0.97, [[0.1, 0], [0.1, 0.95]], 4, $.pale, { flat: true }); } M.lathe(x, top + 1.05, z, [[out, 0], [out + 0.06, 0.08], [out + 0.06, 0.2], [out - 0.1, 0.22]], 16, $.pale, { flat: true }); M.lathe(x, top + 0.2, z, [[out - 0.12, 0], [out - 0.12, 0.85]], 16, $.shade, { flat: true }); return top; };
  const first = balcony(23.6, 1.9, 3); M.lathe(x, first, z, [[1.5, 0], [1.46, 9]], 24, $.stone, { rib: (a) => 0.05 * Math.abs(Math.sin(a * 6)) }); pane(M, x, first + 0.4, z + 1.56, 0.42, first + 1.9, 0.5, $.window); M.lathe(x, first + 5.2, z, [[1.5, 0], [1.68, 0.1], [1.68, 0.3], [1.5, 0.4]], 24, $.pale);
  const second = balcony(first + 8.6, 1.5, 2.3); for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * TAU) / 8; M.lathe(x + Math.sin(a) * 1.12, second + 0.2, z + Math.cos(a) * 1.12, [[0.2, 0], [0.14, 0.25], [0.13, 2.5], [0.24, 2.9]], 7, $.pale); } M.lathe(x, second + 3, z, [[1.5, 0], [1.6, 0.12], [1.5, 0.4], [1.2, 0.5]], 20, $.pale); M.ball([x, second + 1.7, z], 0.3, $.lantern, 1, 5);
  dome(M, x, second + 3.4, z, 1.25, 2.9, $.tile, 24, 0, 0.62);
}

export function build() {
  const M = new Mesh(), rnd = chance(7);
  // The hall, the square that carries the drum, the drum and its ring of windows, and the great dome.
  M.box(-19.5, 0, -32, 19.5, 1.2, 9, $.pale); for (let i = 0; i < 4; i++) M.box(-9 + i * 0.3, 0, 9, 9 - i * 0.3, 1.2 - (i + 1) * 0.24, 9.7 + i * 0.7, $.pale);
  M.box(-16, 1.2, -31, 16, 10.6, -0.7, $.stone); archWall(M, -16, 16, 1.2, 10.6, 0, 0.6, [...[-14.75, -10.25, -5.75, 5.75, 10.25, 14.75].map((x) => ({ x, w: 0.95, foot: 2.1, spring: 4.3, rise: 1.25 })), { x: 0, w: 1.8, foot: 1.2, spring: 4.6, rise: 2.1 }], $.stone);
  for (const x of [-14.75, -10.25, -5.75, 5.75, 10.25, 14.75]) pane(M, x, 2.1, -0.45, 0.95, 4.3, 1.25, $.window); pane(M, 0, 1.2, -0.45, 1.8, 4.6, 2.1, $.door); ledge(M, -16, 16, 10.6, 0, 0.45); merlons(M, -16.2, 16.2, 11.05, 0.2, 0.62, $.stone);
  M.box(-10.4, 10.6, -25.4, 10.4, 13.6, -4.6, $.stone); ledge(M, -10.4, 10.4, 13.6, -4.6, 0.4, 0.3); M.box(-10.7, 13.6, -25.7, 10.7, 14, -4.6, $.pale); for (const x of [-8, -4.8, -1.6, 1.6, 4.8, 8]) { pane(M, x, 11.4, -4.57, 0.5, 12.5, 0.6, $.window); }
  M.lathe(0, 14, -15, [[9.3, 0], [9.3, 0.35], [8.75, 0.5], [8.7, 4.3], [9.2, 4.5], [9.35, 4.75], [9.3, 5]], 72, $.stone); for (let i = 0; i < 24; i++) { const a = (i * TAU) / 24, c = Math.cos(a), s = Math.sin(a), at = (u, y, r) => [s * r + c * u, y, -15 + c * r - s * u]; for (let j = 0; j < 6; j++) { const u0 = -0.52 * Math.cos((Math.PI * j) / 6), u1 = -0.52 * Math.cos((Math.PI * (j + 1)) / 6), h = (u) => 16.7 + 0.75 * pointed(Math.min(1, Math.abs(u) / 0.52)); M.quad(at(u0, 15, 8.79), at(u1, 15, 8.79), at(u1, h(u1), 8.79), at(u0, h(u0), 8.79), $.window); } const b = a + TAU / 48, C = Math.cos(b), S = Math.sin(b), q = (u, y, r) => [S * r + C * u, y, -15 + C * r - S * u]; M.quad(q(-0.3, 14.4, 9.05), q(0.3, 14.4, 9.05), q(0.3, 18.4, 9.05), q(-0.3, 18.4, 9.05), $.pale); for (const e of [-1, 1]) { const f = [q(0.3 * e, 14.4, 8.7), q(0.3 * e, 14.4, 9.05), q(0.3 * e, 18.4, 9.05), q(0.3 * e, 18.4, 8.7)]; M.quad(...(e < 0 ? f : f.reverse()), $.stone); } }
  dome(M, 0, 19, -15, 8.9, 11.4, $.tile, 144, 36, 1.5);
  for (const x of [-12.6, 12.6]) for (const z of [-3.6, -26.5]) { M.lathe(x, 10.6, z, [[2.9, 0], [2.9, 1.5], [3.1, 1.6], [3.1, 1.9]], 32, $.stone); for (let i = -2; i <= 2; i++) { const a = i * 0.62; pane(M, x + Math.sin(a) * 2.93, 11, z + Math.cos(a) * 2.93, 0.24, 11.7, 0.25, $.small); } dome(M, x, 12.5, z, 2.85, 3.7, $.tile, 48, 20, 0.75); }
  // The arcade before it, a small dome over every bay, and the tall gate at its middle.
  const bays = [5.75, 10.25, 14.75].flatMap((x) => [-x, x]); archWall(M, -17, -3.5, 1.2, 7.4, 6, 0.7, bays.filter((x) => x < 0).map((x) => ({ x, w: 1.72, foot: 1.2, spring: 4.1, rise: 2.05 })), $.stone); archWall(M, 3.5, 17, 1.2, 7.4, 6, 0.7, bays.filter((x) => x > 0).map((x) => ({ x, w: 1.72, foot: 1.2, spring: 4.1, rise: 2.05 })), $.stone);
  for (const x of bays) { archWall(M, x - 2.05, x + 2.05, 3.7, 6.6, 6.12, 0.12, [{ x, w: 1.74, foot: 3.7, spring: 4.12, rise: 2.07 }], $.pale); M.lathe(x, 7.4, 3, [[2.05, 0], [2.05, 0.4]], 28, $.stone); dome(M, x, 7.8, 3, 1.92, 2, $.tile, 32, 0, 0.42); M.ball([x, 5, 3], 0.2, $.lantern, 1, 4); }
  for (const x of [-17, -12.5, -8, -3.7, 3.7, 8, 12.5, 17]) { M.lathe(x, 1.2, 6.25, [[0.42, 0], [0.42, 0.3], [0.3, 0.45], [0.26, 2.5], [0.42, 2.8], [0.46, 3.05]], 14, $.pale); }
  for (const s of [-1, 1]) { M.quad([s * 17, 1.2, 0], [s * 17, 1.2, 6], [s * 17, 7.4, 6], [s * 17, 7.4, 0], $.stone); ledge(M, s < 0 ? -17 : 3.6, s < 0 ? -3.6 : 17, 7.4, 6, 0.4, 0.3); merlons(M, s < 0 ? -17.2 : 3.6, s < 0 ? -3.6 : 17.2, 7.8, 6.2, 0.5, $.stone); } for (const [a, b] of [[-17, -3.7], [3.7, 17]]) { M.quad([a, 7.42, 0], [b, 7.42, 0], [b, 7.42, 6], [a, 7.42, 6], $.shade); M.quad([a, 7.35, 0], [a, 7.35, 6], [b, 7.35, 6], [b, 7.35, 0], $.pale); }
  archWall(M, -3.7, 3.7, 1.2, 11.6, 7.4, 2.4, [{ x: 0, w: 2.35, foot: 1.2, spring: 5.4, rise: 3.1 }], $.stone); archWall(M, -2.95, 2.95, 1.2, 10.4, 7.55, 0.15, [{ x: 0, w: 2.5, foot: 1.2, spring: 5.42, rise: 3.25 }], $.pale); for (const s of [-1, 1]) { const f = [[s * 3.7, 1.2, 0], [s * 3.7, 1.2, 7.4], [s * 3.7, 11.6, 7.4], [s * 3.7, 11.6, 0]]; M.quad(...(s > 0 ? f.reverse() : f), $.stone); M.lathe(s * 3.45, 1.2, 7.6, [[0.36, 0], [0.3, 0.4], [0.26, 8.2], [0.4, 8.7]], 12, $.pale); } ledge(M, -3.7, 3.7, 11.6, 7.4, 0.45, 0.35); M.quad([-3.7, 11.6, 0], [3.7, 11.6, 0], [3.7, 11.6, 7.4], [-3.7, 11.6, 7.4], $.stone); merlons(M, -3.9, 3.9, 12.05, 7.6, 0.5, $.stone);
  minaret(M, -20.5, 3); minaret(M, 20.5, 3);

  // The court, the paths, and the long pool with a round basin at its middle.
  M.quad([-24, 0.03, 14], [24, 0.03, 14], [24, 0.03, 9], [-24, 0.03, 9], $.path); for (const s of [-1, 1]) { const [a, b] = s < 0 ? [-6.3, -3.2] : [3.2, 6.3]; M.quad([a, 0.03, 80], [b, 0.03, 80], [b, 0.03, 14], [a, 0.03, 14], $.path); } M.quad([-26, 0.028, 44], [26, 0.028, 44], [26, 0.028, 40], [-26, 0.028, 40], $.path);
  const pool = (z0, z1) => { M.quad([-2.6, 0.16, z1], [2.6, 0.16, z1], [2.6, 0.16, z0], [-2.6, 0.16, z0], $.water); for (const s of [-1, 1]) M.box(s < 0 ? -3.05 : 2.6, 0, z0 - 0.45, s < 0 ? -2.6 : 3.05, 0.42, z1 + 0.45, $.pale); M.box(-3.05, 0, z0 - 0.45, 3.05, 0.42, z0, $.pale); M.box(-3.05, 0, z1, 3.05, 0.42, z1 + 0.45, $.pale); }; pool(17, 36.8); pool(47.2, 76);
  M.lathe(0, 0, 42, [[4.5, 0], [4.5, 0.55], [4.05, 0.55], [4.05, 0.3]], 8, $.pale, { flat: true, turn: Math.PI / 8 }); M.lathe(0, 0.34, 42, [[4.05, 0], [0.001, 0]], 8, $.water, { flat: true, turn: Math.PI / 8 }); M.lathe(0, 0.3, 42, [[0.7, 0], [0.42, 0.3], [0.3, 1.2], [0.45, 1.35], [1.5, 1.75], [1.55, 1.85], [1.3, 1.82]], 20, $.pale); M.lathe(0, 2.1, 42, [[1.4, 0], [0.001, 0]], 20, $.water, { flat: true }); M.lathe(0, 2.1, 42, [[0.2, 0], [0.12, 0.6], [0.5, 0.85], [0.55, 0.95], [0.1, 1]], 14, $.pale);
  M.quad([-40, 0, 80], [40, 0, 80], [40, 0, -48], [-40, 0, -48], $.lawn);
  // Hedges, beds, orange trees, cypresses, palms and lamps, the same on both sides but never leaf for leaf.
  const flowers = [$.red, $.rose, $.white, $.violet, $.yellow, $.rose, $.red, $.white];
  for (const s of [-1, 1]) { const side = s < 0 ? 0 : 50; for (const [z0, z1] of [[15, 38.8], [45.2, 78]]) { hedge(M, s * 7.3, z0, s * 8.05, z1, 0, 0.72, 11 + side + z0, $.box, $.heart); const [a, b] = s < 0 ? [-10.6, -8.2] : [8.2, 10.6]; bed(M, a, z0 + 0.3, b, z1 - 0.3, 0, 21 + side + z0, $.leaf, flowers); hedge(M, s * 10.75, z0, s * 11.3, z1, 0, 0.5, 31 + side + z0, $.box, $.heart, 34); }
    for (const [i, z] of [17, 25.5, 34, 49.5, 58, 66.5, 75].entries()) orangeTree(M, s * (13.7 + rnd() * 0.3), 0, z, 4 + rnd() * 0.5, 1.72 + rnd() * 0.2, 41 + side + i, { bark: $.bark, leaf: $.leaf, fruit: $.orange });
    for (const [i, z] of [11, 20, 29, 38, 46.5, 55, 63.5, 72].entries()) cypressFar(M, s * 19.6, 0, z, 7.4 + rnd() * 1.3, 0.86, 61 + side + i, { bark: $.bark, leaf: $.dark });
    for (const [i, [x, z, h]] of [[26, 4, 11.5], [27, 17, 10], [25.5, 33, 11], [26.5, 50, 9.6], [28.5, -14, 13], [24.5, -30, 12.5], [30, -6, 10], [16, -40, 14], [31, 26, 9.5]].entries()) palmFar(M, s * x, 0, z, h, 3.7, 81 + side + i, { bark: $.bark, leaf: $.frond, dry: $.dry, dates: $.dates });
    for (const [i, [x, z, h, r]] of [[25, -8, 6, 2.9], [29, -20, 7, 3.4], [22, -38, 7.5, 3.6], [31, 12, 5.6, 2.7], [30, 40, 5, 2.5], [10, -44, 8, 3.8]].entries()) orangeTree(M, s * x, 0, z, h, r, 101 + side + i, { bark: $.bark, leaf: $.leaf });
  }
  for (const [x, z] of posts) { M.lathe(x, 0, z, [[0.16, 0], [0.07, 0.25], [0.05, 2.4], [0.14, 2.5]], 6, $.iron); M.lathe(x, 2.5, z, [[0.12, 0], [0.2, 0.2], [0.16, 0.46]], 6, $.lantern, { flat: true }); M.lathe(x, 2.96, z, [[0.24, 0], [0.02, 0.3]], 6, $.iron, { flat: true }); }
  return M;
}
export { clamp };
