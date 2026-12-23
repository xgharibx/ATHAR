/** The pomegranate tree: low forking stems, a loose crown you can see into, scarlet blossoms, and (a part of its own) its fruit. */
import { Mesh, TAU, add, chance, clamp, lerp, noise, unit } from "./mesh.mjs";

export const HEIGHT = 250;
export const view = { long: true, scale: 1.5, left: -165, right: 165, top: 262, bottom: -10 };
export const panels = [[0, 1], [1, 0.6], [2, 0.6], [3, 0.42]];
export const parts = [{ name: "tree" }, { name: "fruit", among: true }];
export const samples = 196, sheet = 900;
const M_ = {
  bark: { rgb: [0.36, 0.27, 0.2], stain: (x, y, z, a, b, c, n) => 0.55 + 0.85 * n(x * 0.9, y * 0.09, z * 0.9) }, twig: { rgb: [0.27, 0.18, 0.12] }, leaf: { rgb: [0.095, 0.21, 0.045], thin: 0.5, gloss: 0.05, tight: 14 }, fresh: { rgb: [0.2, 0.33, 0.06], thin: 0.6, gloss: 0.04, tight: 14 },
  petal: { rgb: [0.95, 0.11, 0.035], thin: 0.8 }, cup: { rgb: [0.66, 0.1, 0.06] }, heart: { rgb: [0.9, 0.6, 0.12] }, fruit: { rgb: [0.62, 0.07, 0.05], gloss: 0.22, tight: 22, stain: (x, y, z, a, b, c, n) => 0.75 + 0.55 * n(x * 0.22, y * 0.22, z * 0.22) + (b > 0.2 ? 0.15 * b : 0) }, crown: { rgb: [0.62, 0.17, 0.08] },
};
const names = Object.keys(M_), $ = Object.fromEntries(names.map((n, i) => [n, i]));
export const world = () => ({ materials: names.map((n) => M_[n]), high: unit([-0.5, 0.68, 0.53]), low: unit([-0.82, 0.26, 0.5]) });

export function build() {
  const M = new Mesh(), rnd = chance(77), limbs = []; M.as(0);
  /** A crooked limb; its points are kept, so twigs can grow from it. */
  const limb = (from, d, long, r, depth) => { const pts = [[...from, r]]; let p = from; const N = 9; for (let i = 1; i <= N; i++) { d = unit([d[0] + (rnd() - 0.5) * 0.36, d[1] + (rnd() - 0.42) * 0.3, d[2] + (rnd() - 0.5) * 0.36]); p = add(p, d, long / N); pts.push([...p, r * (1 - (0.45 * i) / N)]); } M.tube(pts, depth ? 7 : 11, $.bark, 0.8 + rnd() * 0.3); limbs.push(...pts.slice(depth ? 2 : 6)); if (depth < 3) { const n = depth ? 2 + (rnd() < 0.4 ? 1 : 0) : 3; for (let k = 0; k < n; k++) { const a = (k / n) * TAU + rnd() * 1.4, w = depth ? 0.75 : 0.6; limb(p, unit([d[0] + Math.sin(a) * w, d[1] * 0.75 + 0.2, d[2] + Math.cos(a) * w]), long * (0.68 + rnd() * 0.14), r * 0.56, depth + 1); } } };
  limb([0, -4, 0], [0.1, 1, 0], 62, 8.4, 0); limb([5, -3, 2], [0.52, 1, 0.15], 66, 5.2, 1); limb([-5, -3, -1], [-0.45, 1, 0.1], 70, 5.6, 1); for (let i = 0; i < 7; i++) { const a = i * 0.9; M.tube([[Math.sin(a) * 4, 6, Math.cos(a) * 4, 3.4], [Math.sin(a) * 10, -1, Math.cos(a) * 7, 2], [Math.sin(a) * 18, -7, Math.cos(a) * 11, 0.8]], 6, $.bark, 0.8); }
  // Clusters of leaves, thick toward the outside and in uneven lobes, each on a twig from the nearest limb.
  const middle = [2, 158, 0], size = [100, 82, 78], tips = []; let tries = 0;
  while (tips.length < 980 && tries++ < 20000) { const y = rnd() * 2 - 1, a = rnd() * TAU, s = Math.sqrt(1 - y * y), d = [Math.sin(a) * s, y, Math.cos(a) * s], lobe = 0.74 + 0.5 * noise(d[0] * 1.9 + 5, d[1] * 1.9 + 9, d[2] * 1.9), r = lobe * (0.34 + 0.66 * rnd() ** 0.42), q = [middle[0] + d[0] * size[0] * r, middle[1] + d[1] * size[1] * r * (d[1] < 0 ? 0.86 : 1), middle[2] + d[2] * size[2] * r]; if (noise(q[0] * 0.045 + 3, q[1] * 0.045, q[2] * 0.045) < 0.33) continue; tips.push([q, d, r]); }
  // Those near the stems first: each new twig may carry the next.
  for (const l of limbs.filter((l, i) => i % 8 === 7 && l[1] > 104)) for (let k = 0; k < 2; k++) tips.push([[l[0] + (rnd() - 0.5) * 12, l[1] + 4 + rnd() * 10, l[2] + (rnd() - 0.5) * 12], unit([l[0] - middle[0], (l[1] - middle[1]) * 0.6, l[2] + 10]), 0.8]);
  tips.sort((a, b) => a[2] - b[2]);
  for (const [q, d, r] of tips) {
    let near = limbs[0], best = 1e9; for (const l of limbs) { const D = (l[0] - q[0]) ** 2 + (l[1] - q[1]) ** 2 * 1.3 + (l[2] - q[2]) ** 2; if (D < best) { best = D; near = l; } } const mid = [(near[0] + q[0]) / 2 + (rnd() - 0.5) * 8, (near[1] + q[1]) / 2 + 3, (near[2] + q[2]) / 2 + (rnd() - 0.5) * 8]; limbs.push([...q, 0.6]); if (Math.sqrt(best) < 46) M.tube([[near[0], near[1], near[2], 1.1], [...mid, 0.8], [...q, 0.35]], 4, $.twig, 0.9);
    const way = unit([d[0] + (rnd() - 0.5) * 0.9, d[1] * 0.7 + (rnd() - 0.35) * 0.9, d[2] + (rnd() - 0.5) * 0.9]), end = add(q, way, 13 + rnd() * 8); M.tube([[...q, 0.5], [...end, 0.2]], 3, $.twig, 1); const n = 26 + Math.floor(rnd() * 12), fresh = r > 0.72 && rnd() < 0.4;
    for (let i = 0; i < n; i++) { const t = i / n, o = [lerp(q[0], end[0], t), lerp(q[1], end[1], t), lerp(q[2], end[2], t)], a = i * 2.4 + rnd(), side = unit([Math.sin(a), (rnd() - 0.6) * 0.9, Math.cos(a)]), dir = unit([way[0] * 0.75 + side[0], way[1] * 0.75 + side[1] - 0.12, way[2] * 0.75 + side[2]]); M.leaf(o, dir, unit([d[0] * 0.5 + (rnd() - 0.5), 0.9, d[2] * 0.5 + 0.35 + (rnd() - 0.5)]), 5.2 + rnd() * 3.4, 2.5 + rnd() * 1, fresh && t > 0.4 ? $.fresh : $.leaf, 0.7 + rnd() * 0.6, 0.18); }
    if (r > 0.68 && rnd() < 0.1) blossom(M, rnd, add(end, d, 2), unit([d[0], d[1] * 0.5 - 0.1, d[2] + 0.3]));
  }
  M.as(1); const hung = []; for (const [q, d, r] of tips) { if (hung.length > 25) break; if (r < 0.66 || d[2] < 0.05 || d[1] > 0.55 || hung.some((h) => Math.hypot(h[0] - q[0], h[1] - q[1]) < 23)) continue; hung.push(q); const R = 5.6 + rnd() * 2.6, c = [q[0] + d[0] * 5, q[1] - R - 3, q[2] + d[2] * 5 + 1]; M.tube([[...q, 0.7], [c[0], c[1] + R, c[2], 0.9]], 4, $.twig); M.lathe(c[0], c[1], c[2], Array.from({ length: 15 }, (_, i) => { const a = (Math.PI * i) / 14; return [R * Math.sin(a) * (1 + 0.03 * Math.cos(3 * a)), -R * Math.cos(a) * 0.95]; }), 26, $.fruit, { rib: (a) => 0.018 * Math.cos(6 * a), tint: 0.85 + rnd() * 0.3 }); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; M.leaf([c[0] + Math.sin(a) * 1.4, c[1] - R * 0.93, c[2] + Math.cos(a) * 1.4], [Math.sin(a) * 0.5, -1, Math.cos(a) * 0.5], [Math.sin(a), 0.2, Math.cos(a)], R * 0.52, 2.4, $.crown, 0.9); } }
  return M;
}
/** A crumpled scarlet flower in its red cup. */
function blossom(M, rnd, c, d) { const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = unit([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]), y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]], ring = (a, r, h) => add(add(add(c, x, Math.cos(a) * r), y, Math.sin(a) * r), d, h); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; M.tri(ring(a, 0.8, -4), ring(a + 1.05, 2.1, 0.5), ring(a, 2.1, 0.5), $.cup); M.tri(ring(a, 0.8, -4), ring(a + 1.05, 0.8, -4), ring(a + 1.05, 2.1, 0.5), $.cup); for (const [o, r, h] of [[0, 5.6, 2.2], [0.5, 4.4, 4]]) { const b = a + o + (rnd() - 0.5) * 0.4, tip = ring(b, r * (0.85 + rnd() * 0.3), h + rnd() * 1.6); M.tri(ring(b - 0.6, 1.8, 0.3), ring(b - 0.42, r * 0.72, h * 0.8 + rnd()), tip, $.petal, 0.8 + rnd() * 0.4); M.tri(ring(b - 0.6, 1.8, 0.3), tip, ring(b + 0.42, r * 0.72, h * 0.8 + rnd()), $.petal, 0.8 + rnd() * 0.4); M.tri(ring(b - 0.6, 1.8, 0.3), ring(b + 0.42, r * 0.72, h * 0.8 + rnd()), ring(b + 0.6, 1.8, 0.3), $.petal, 0.9); } } for (let i = 0; i < 7; i++) M.ball(ring(rnd() * TAU, rnd() * 1.4, 3), 0.5, $.heart, 1, 3); }
export { clamp };
