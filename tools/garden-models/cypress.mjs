/** A cypress: a tall flame of upright sprays in long soft plumes. */
import { Mesh, TAU, chance, noise, unit } from "./mesh.mjs";

export const HEIGHT = 380;
export const view = { long: true, scale: 1.5, left: -36, right: 36, top: 392, bottom: -8 };
export const panels = [[0, 1], [1, 0.4], [2, 0.4], [3, 0.3]];
export const parts = [{ name: "tree" }];
export const samples = 196;
const M_ = { bark: { rgb: [0.3, 0.22, 0.16] }, heart: { rgb: [0.012, 0.03, 0.01] }, leaf: { rgb: [0.06, 0.145, 0.045], thin: 0.25 }, fresh: { rgb: [0.12, 0.225, 0.06], thin: 0.3 } };
const names = Object.keys(M_), $ = Object.fromEntries(names.map((n, i) => [n, i]));
export const world = () => ({ materials: names.map((n) => M_[n]), high: unit([-0.5, 0.68, 0.53]), low: unit([-0.82, 0.26, 0.5]) });
/** How wide it is, `t` of the way up, in this direction: fullest a third up, and lobed where its boughs end. */
const wide = (t, a) => 25 * Math.sin(Math.PI * Math.min(1, 0.05 + t * 0.95) ** 0.62) ** 0.78 * (0.5 + 0.62 * noise(Math.sin(a) * 2.1 + 4, t * 7 + noise(Math.cos(a) * 2, t * 3) * 2, Math.cos(a) * 2.1) + 0.3 * noise(Math.sin(a) * 4.4, t * 21, Math.cos(a) * 4.4));
export function build() {
  const M = new Mesh(), rnd = chance(21); M.tube([[0, -6, 0, 5], [0, 20, 0, 4], [0, 330, 0, 0.5]], 9, $.bark);
  for (let i = 0; i < 40; i++) for (let j = 0; j < 14; j++) { const at = (u, v) => { const t = u / 40, a = (v / 14) * TAU, r = wide(t, a) * 0.72; return [Math.sin(a) * r, 2 + t * (HEIGHT - 14), Math.cos(a) * r]; }; M.quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), $.heart); }
  for (let i = 0; i < 30000; i++) {
    const t = rnd() ** 0.85, a = rnd() * TAU, r = wide(t, a) * (0.78 + 0.26 * rnd()) * (1 - 0.3 * t ** 6), out = [Math.sin(a), 0, Math.cos(a)], y = -1 + t * (HEIGHT - 9), up = 1.5 + rnd() * 0.8, d = unit([out[0] * (0.42 + rnd() * 0.5) + (rnd() - 0.5) * 0.5, up, out[2] * (0.42 + rnd() * 0.5) + (rnd() - 0.5) * 0.5]);
    const small = 1 - 0.5 * t ** 3, long = (3.6 + rnd() * 4.4) * small, tip = rnd() < 0.3; for (let k = 0; k < 2; k++) M.leaf([out[0] * r + k * (rnd() - 0.5) * 2.4, y + k * 2, out[2] * r + k * (rnd() - 0.5) * 2.4], unit([d[0] + k * (rnd() - 0.5) * 0.7, d[1], d[2] + k * (rnd() - 0.5) * 0.7]), unit([out[0] + (rnd() - 0.5) * 0.9, 0.3, out[2] + (rnd() - 0.5) * 0.9]), long, (1.1 + rnd() * 0.7) * small, tip ? $.fresh : $.leaf, 0.65 + rnd() * 0.7, 0.1);
  }
  return M;
}
