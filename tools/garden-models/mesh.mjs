/** Shapes for the garden's models: triangles with a material, a tint of their own and, where a thing is round, smooth normals. */
export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The same chance every time, so a model never changes by itself. */
export function chance(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cell = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, z = 0) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (v) => v * v * (3 - 2 * v), u = e(x - i), v = e(y - j), w = e(z - k);
  const row = (b, c) => lerp(cell(i, b, c), cell(i + 1, b, c), u), sheet = (c) => lerp(row(j, c), row(j + 1, c), v);
  return lerp(sheet(k), sheet(k + 1), w);
}

export class Mesh {
  constructor() { this.p = []; this.n = []; this.m = []; this.t = []; this.part = []; this.now = 0; }
  get count() { return this.m.length; }
  /** Everything added from here on belongs to this part (a layer of its own in the picture). */
  as(part) { this.now = part; return this; }
  tri(a, b, c, mat, tint = 1, na, nb, nc) {
    this.p.push(...a, ...b, ...c); this.m.push(mat); this.t.push(tint); this.part.push(this.now);
    if (na) this.n.push(...na, ...nb, ...nc); else { const n = unit(cross(add(b, a, -1), add(c, a, -1))); this.n.push(...n, ...n, ...n); }
  }
  quad(a, b, c, d, mat, tint = 1) { this.tri(a, b, c, mat, tint); this.tri(a, c, d, mat, tint); }
  box(x0, y0, z0, x1, y1, z1, mat, tint = 1) {
    const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const [a, b, c, d] of [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2], [0, 1, 5, 4]]) this.quad(v(a), v(b), v(c), v(d), mat, tint);
  }
  /** A profile of [radius, height] turned round an upright axis. `flat`: a prism with that many sides. `rib`: how the radius swells round it. */
  lathe(cx, cy, cz, profile, sides, mat, { flat = false, tint = 1, rib = null, from = 0, to = TAU, turn = 0 } = {}) {
    const at = (i, j) => { const a = turn + from + ((to - from) * j) / sides, [r, y] = profile[i], k = rib ? 1 + rib(a, i / (profile.length - 1)) : 1; return [cx + Math.sin(a) * r * k, cy + y, cz + Math.cos(a) * r * k]; };
    const normal = (i, j) => { const A = at(Math.min(profile.length - 1, i + 1), j), B = at(Math.max(0, i - 1), j), C = at(i, j + 0.01), D = at(i, j - 0.01), up = add(A, B, -1), round = add(C, D, -1); let n = cross(round, up); if (Math.hypot(...n) < 1e-9) n = [0, up[1] >= 0 ? 1 : -1, 0]; return unit(n); };
    for (let i = 0; i + 1 < profile.length; i++) for (let j = 0; j < sides; j++) {
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j);
      if (flat) { if (profile[i][0] > 1e-6) this.tri(a, b, c, mat, tint); if (profile[i + 1][0] > 1e-6) this.tri(a, c, d, mat, tint); }
      else { const na = normal(i, j), nb = normal(i, j + 1), nc = normal(i + 1, j + 1), nd = normal(i + 1, j); if (profile[i][0] > 1e-6) this.tri(a, b, c, mat, tint, na, nb, nc); if (profile[i + 1][0] > 1e-6) this.tri(a, c, d, mat, tint, na, nc, nd); }
    }
  }
  ball(c, r, mat, tint = 1, n = 8, squash = 1) { this.lathe(c[0], c[1], c[2], Array.from({ length: n + 1 }, (_, i) => [r * Math.sin((Math.PI * i) / n) + (i % n ? 0 : 0), -r * squash * Math.cos((Math.PI * i) / n)]), n * 2, mat, { tint }); }
  /** A tube along points of [x, y, z, radius]. */
  tube(pts, sides, mat, tint = 1) {
    let up = [0.3, 0.1, 1]; const rings = pts.map((q, i) => { const d = unit(add(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)], -1)); const s = unit(cross(d, up)), t = unit(cross(s, d)); up = t; return Array.from({ length: sides + 1 }, (_, j) => { const a = (TAU * j) / sides, n = add([s[0] * Math.cos(a), s[1] * Math.cos(a), s[2] * Math.cos(a)], t, Math.sin(a)); return [add(q, n, q[3]), n]; }); });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < sides; j++) { const [a, na] = rings[i][j], [b, nb] = rings[i][j + 1], [c, nc] = rings[i + 1][j + 1], [d, nd] = rings[i + 1][j]; const g = typeof tint === "function" ? tint(i / rings.length, j / sides) : tint; this.tri(a, b, c, mat, g, na, nb, nc); this.tri(a, c, d, mat, g, na, nc, nd); }
  }
  /** One leaf: a blade of four triangles, folded along its middle, from `o` along `d`, facing `up`. */
  leaf(o, d, up, long, wide, mat, tint = 1, fold = 0.25) {
    const D = unit(d), S = unit(cross(D, up)), U = cross(S, D), tip = add(o, D, long), mid = add(add(o, D, long * 0.45), U, -fold * wide), l = add(add(o, D, long * 0.42), S, wide / 2), r = add(add(o, D, long * 0.42), S, -wide / 2);
    this.tri(o, l, mid, mat, tint); this.tri(l, tip, mid, mat, tint); this.tri(o, mid, r, mat, tint); this.tri(mid, tip, r, mat, tint);
  }
}

/** Half the width of a pointed arch, 0 at its middle → 1 at its foot; gives how high it stands above its springing, 1 at the point. */
export const pointed = (u) => 0.72 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.28 * (1 - u);

/**
 * A wall facing us at `z`, from (x0, y0) to (x1, y1), with pointed openings cut through it, `deep` metres to the back.
 * An opening: { x, w: half its width, foot: where it starts, spring: where the arch begins, rise }.
 */
export function archWall(M, x0, x1, y0, y1, z, deep, openings, mat, tint = 1) {
  const cuts = new Set([x0, x1]); const N = 14;
  for (const o of openings) for (let i = 0; i <= N; i++) cuts.add(o.x - o.w * Math.cos((Math.PI * i) / N));
  const xs = [...cuts].filter((x) => x >= x0 - 1e-6 && x <= x1 + 1e-6).sort((a, b) => a - b);
  const over = (o, x) => o.spring + o.rise * pointed(Math.min(1, Math.abs(x - o.x) / o.w));
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1]; if (b - a < 1e-6) continue; const mid = (a + b) / 2, o = openings.find((q) => Math.abs(mid - q.x) < q.w);
    if (!o) { M.quad([a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], mat, tint); continue; }
    const ya = over(o, a), yb = over(o, b);
    M.quad([a, ya, z], [b, yb, z], [b, y1, z], [a, y1, z], mat, tint);
    if (o.foot > y0 + 1e-6) M.quad([a, y0, z], [b, y0, z], [b, o.foot, z], [a, o.foot, z], mat, tint);
    M.quad([a, ya, z], [a, ya, z - deep], [b, yb, z - deep], [b, yb, z], mat, tint * 0.96);
    if (o.foot > y0 + 1e-6) M.quad([a, o.foot, z], [b, o.foot, z], [b, o.foot, z - deep], [a, o.foot, z - deep], mat, tint);
  }
  for (const o of openings) for (const s of [-1, 1]) { const x = o.x + s * o.w, q = [[x, o.foot, z], [x, o.foot, z - deep], [x, o.spring, z - deep], [x, o.spring, z]]; if (s < 0) M.quad(...q, mat, tint * 0.96); else M.quad(q[3], q[2], q[1], q[0], mat, tint * 0.96); }
}
