/** Small trees, hedges and beds for the bostan: seen from far off, so each has only as many leaves as show. */
import { TAU, add, chance, lerp, noise, unit } from "./mesh.mjs";

const around = (rnd) => { const y = rnd() * 2 - 1, a = rnd() * TAU, r = Math.sqrt(1 - y * y); return [Math.sin(a) * r, y, Math.cos(a) * r]; };
const jitter = (d, rnd, k) => unit([d[0] + (rnd() - 0.5) * k, d[1] + (rnd() - 0.5) * k, d[2] + (rnd() - 0.5) * k]);

/** A clipped orange tree: a clear stem, a round crown, and its fruit. */
export function orangeTree(M, x, y, z, tall, r, seed, { bark, leaf, fruit }) {
  const rnd = chance(seed), top = tall - r; M.tube([[x, y, z, 0.13], [x + 0.05, y + top * 0.6, z, 0.1], [x, y + top, z, 0.08]], 5, bark);
  for (let i = 0; i < 760; i++) { const d = around(rnd), lump = 0.86 + 0.3 * noise(d[0] * 2.3 + seed, d[1] * 2.3, d[2] * 2.3), k = r * lump * (0.74 + 0.26 * rnd()); const at = [x + d[0] * k, y + top + 0.12 * r + d[1] * k * 0.92, z + d[2] * k]; M.leaf(at, jitter([d[0], d[1] * 0.6 - 0.1, d[2]], rnd, 1.5), jitter([d[0], d[1] + 0.5, d[2]], rnd, 0.9), 0.34 + rnd() * 0.14, 0.2, leaf, 0.75 + rnd() * 0.5); }
  if (fruit !== undefined) for (let i = 0; i < 26; i++) { const d = around(rnd); if (d[2] < -0.3) continue; const k = r * (0.92 + 0.08 * rnd()); M.ball([x + d[0] * k, y + top + 0.1 * r + d[1] * k * 0.85, z + d[2] * k], 0.12, fruit, 1, 4); }
}

/** A cypress of the bostan. */
export function cypressFar(M, x, y, z, tall, r, seed, { bark, leaf }) {
  const rnd = chance(seed); M.tube([[x, y, z, 0.12], [x, y + tall * 0.14, z, 0.1]], 5, bark);
  for (let i = 0; i < 1500; i++) { const t = rnd() ** 0.8, a = rnd() * TAU, wide = r * Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94) ** 0.6) ** 0.8 * (0.82 + 0.36 * noise(Math.sin(a) * 2 + seed, t * tall * 0.9, Math.cos(a) * 2)), k = wide * (0.75 + 0.25 * rnd()); M.leaf([x + Math.sin(a) * k, y + tall * (0.05 + 0.92 * t), z + Math.cos(a) * k], [Math.sin(a) * 0.5 + (rnd() - 0.5) * 0.4, 1.3, Math.cos(a) * 0.5 + (rnd() - 0.5) * 0.4], jitter([Math.sin(a), 0.2, Math.cos(a)], rnd, 0.5), 0.55 + rnd() * 0.3, 0.17, leaf, 0.7 + rnd() * 0.6); }
}

/** A date palm of the bostan: a slim trunk and a round head of arching fronds. */
export function palmFar(M, x, y, z, tall, long, seed, { bark, leaf, dry, dates }) {
  const rnd = chance(seed), lean = (rnd() - 0.5) * 0.8, top = [x + lean, y + tall, z]; M.tube(Array.from({ length: 9 }, (_, i) => [x + lean * (i / 8) ** 2, y + (tall * i) / 8, z, 0.3 - 0.08 * (i / 8) + (i % 2) * 0.025]), 7, bark);
  for (let i = 0; i < 64; i++) {
    const old = i < 9, a = i * 2.39996 + rnd() * 0.3, rise = old ? -0.9 - rnd() * 0.4 : lerp(1.25, -0.35, ((i - 9) / 55) ** 0.85) + (rnd() - 0.5) * 0.2, L = long * (old ? 0.6 : 0.85 + rnd() * 0.25), side = [Math.sin(a), 0, Math.cos(a)]; let p = top, e = rise; const N = 15;
    for (let j = 0; j < N; j++) { const t = j / N; e -= (old ? 0.03 : 0.115) * (0.5 + t); const d = unit([side[0] * Math.cos(e), Math.sin(e), side[2] * Math.cos(e)]), q = add(p, d, L / N); if (j > 1) for (const s of [-1, 1]) { const across = [side[2] * s, 0.12, -side[0] * s], long2 = L * 0.2 * Math.sin(Math.PI * Math.min(0.97, 0.12 + t * 0.85)) ** 0.6; M.leaf(p, unit([d[0] * 0.75 + across[0], d[1] * 0.75 - 0.3, d[2] * 0.75 + across[2]]), [0, 1, 0], long2, 0.17, old ? dry : leaf, 0.75 + rnd() * 0.5, 0.1); } M.tri(add(p, [0, 0.035, 0]), add(p, [0, -0.035, 0]), q, old ? dry : leaf, 1.2); p = q; }
  }
  if (dates !== undefined) for (let i = 0; i < 5; i++) { const a = i * 1.3 + rnd(), c = add(top, [Math.sin(a) * 0.75, -0.75, Math.cos(a) * 0.75]); for (let j = 0; j < 22; j++) M.ball(add(c, [(rnd() - 0.5) * 0.45, (rnd() - 0.6) * 0.8, (rnd() - 0.5) * 0.45]), 0.075, dates, 1, 3); }
}

/** A clipped hedge between two corners: leaves over a dark heart. */
export function hedge(M, x0, z0, x1, z1, y, tall, seed, leaf, heart, thick = 46) {
  const rnd = chance(seed), [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [az, bz] = [Math.min(z0, z1), Math.max(z0, z1)]; M.box(ax + 0.06, y, az + 0.06, bx - 0.06, y + tall - 0.06, bz - 0.06, heart);
  const w = bx - ax, l = bz - az, faces = [[w * l, () => [ax + rnd() * w, y + tall, az + rnd() * l], [0, 1, 0]], [l * tall, () => [ax, y + rnd() * tall, az + rnd() * l], [-1, 0, 0]], [l * tall, () => [bx, y + rnd() * tall, az + rnd() * l], [1, 0, 0]], [w * tall, () => [ax + rnd() * w, y + rnd() * tall, bz], [0, 0, 1]]];
  for (const [area, at, n] of faces) for (let i = 0; i < area * thick; i++) M.leaf(at(), jitter(n, rnd, 1.7), jitter(n, rnd, 0.8), 0.17 + rnd() * 0.07, 0.11, leaf, 0.7 + rnd() * 0.6);
}

/** A bed of flowers in sweeps of one colour, on their own leaves. */
export function bed(M, x0, z0, x1, z1, y, seed, leaf, colours, thick = 15) {
  const rnd = chance(seed), w = x1 - x0, l = z1 - z0; for (let i = 0; i < Math.abs(w * l) * thick; i++) { const x = x0 + rnd() * w, z = z0 + rnd() * l, h = 0.16 + rnd() * 0.2; M.leaf([x, y, z], jitter([0, 1, 0.2], rnd, 1.2), jitter([0, 0.4, 1], rnd, 0.6), h + 0.1, 0.09, leaf, 0.8 + rnd() * 0.4); if (rnd() < 0.62) { const c = colours[Math.floor(noise(x * 0.5 + seed, z * 0.28) * 1.7 * colours.length) % colours.length]; M.ball([x, y + h + 0.08, z], 0.075 + rnd() * 0.045, c, 0.85 + rnd() * 0.3, 3, 0.7); } }
}
