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

/** A date palm: young, its fronds spring from the ground; the trunk comes with the years, and the dates last. */
export function palmOf(M, x, z, tall, long, age, seed, $) {
  const rnd = chance(seed), H = 0.25 + tall * Math.max(0, age - 0.12) ** 0.85 * 1.11, lean = (rnd() - 0.5) * 0.8 * age, top = [x + lean, H, z], L0 = long * (0.42 + 0.58 * Math.min(1, age * 1.5)), n = Math.round(lerp(13, 60, Math.min(1, age * 1.35)));
  M.tube(Array.from({ length: 9 }, (_, i) => [x + lean * (i / 8) ** 2, (H * i) / 8, z, (0.34 - 0.1 * (i / 8) + (i % 2) * 0.03) * (0.6 + 0.4 * age)]), 7, $.bark);
  for (let i = 0; i < n; i++) { const old = age > 0.6 && i < 8, a = i * 2.39996 + rnd() * 0.3, rise = old ? -0.95 - rnd() * 0.4 : lerp(1.3, age < 0.3 ? 0.35 : -0.4, (i / n) ** 0.85) + (rnd() - 0.5) * 0.2, L = L0 * (old ? 0.6 : 0.85 + rnd() * 0.25), side = [Math.sin(a), 0, Math.cos(a)]; let p = top, e = rise; const N = 11;
    for (let j = 0; j < N; j++) { const t = j / N; e -= (old ? 0.04 : 0.15) * (0.5 + t); const d = unit([side[0] * Math.cos(e), Math.sin(e), side[2] * Math.cos(e)]), q = add(p, d, L / N); if (j > 0) for (const s of [-1, 1]) { const across = [side[2] * s, 0.12, -side[0] * s], w = L * 0.23 * Math.sin(Math.PI * Math.min(0.97, 0.12 + t * 0.85)) ** 0.6; M.leaf(p, unit([d[0] * 0.75 + across[0], d[1] * 0.75 - 0.3, d[2] * 0.75 + across[2]]), [0, 1, 0], w, 0.24, old ? $.dry : $.frond, 0.75 + rnd() * 0.5, 0.15); } p = q; } }
  if (age > 0.82) for (let i = 0; i < 5; i++) { const a = i * 1.3 + rnd(), c = add(top, [Math.sin(a) * 0.8, -0.85, Math.cos(a) * 0.8]); for (let j = 0; j < 16; j++) M.ball(add(c, [(rnd() - 0.5) * 0.5, (rnd() - 0.6) * 0.95, (rnd() - 0.5) * 0.5]), 0.1, $.dates, 1, 3); }
}

/** A fruit tree: its crown is made of a few rounded boughs, so no two look clipped alike. `kind`: leaf, how long and wide a leaf is, how open the crown is, its fruit. */
export function fruitTree(M, x, z, tall, wide, age, seed, kind, $) {
  const rnd = chance(seed), k = 0.22 + 0.78 * age, H = tall * k, R = wide * k, foot = H - R * 1.02 * kind.squat; const boughs = Array.from({ length: 6 }, (_, i) => { const a = (i / 5) * TAU + rnd(), r = i ? 0.52 : 0; return [x + Math.sin(a) * r * R, foot + R * (0.5 + (i ? (rnd() - 0.3) * 0.5 : 0.62)) * kind.squat, z + Math.cos(a) * r * R, R * (i ? 0.56 + rnd() * 0.14 : 0.66)]; });
  M.tube([[x, 0, z, 0.2 * k], [x + 0.12 * kind.bent, foot * 0.5, z, 0.15 * k], [x - 0.08 * kind.bent, foot, z, 0.12 * k]], 6, $.bark); for (const b of boughs) M.tube([[x - 0.08 * kind.bent, foot * 0.92, z, 0.09 * k], [b[0], b[1], b[2], 0.03]], 4, $.bark);
  const leaves = Math.round(kind.leaves * (0.25 + 0.75 * age) * Math.max(1, (wide / 2.9) ** 2)); for (let i = 0; i < leaves; i++) { const b = boughs[i % 6], d = around(rnd), lump = 0.82 + 0.36 * noise(d[0] * 2.4 + seed, d[1] * 2.4, d[2] * 2.4), r = b[3] * lump * (0.62 + 0.38 * rnd() ** 0.5), at = [b[0] + d[0] * r, b[1] + d[1] * r * kind.squat, b[2] + d[2] * r]; if (at[1] < 0.25) continue; M.leaf(at, jitter([d[0], d[1] * 0.5 - kind.hang, d[2]], rnd, 1.4), jitter([d[0], d[1] + 0.6, d[2]], rnd, 0.9), kind.long * (0.8 + rnd() * 0.4) * (0.7 + 0.3 * k), kind.across, $[kind.leaf], 0.72 + rnd() * 0.56); }
  if (kind.fruit && age > 0.62) for (let i = 0; i < kind.many * Math.min(1, (age - 0.55) * 2.6); i++) { const b = boughs[i % 6], d = around(rnd); if (d[1] > 0.75) continue; const r = b[3] * (0.94 + 0.1 * rnd()); M.ball([b[0] + d[0] * r, b[1] + d[1] * r * kind.squat, b[2] + d[2] * r], kind.round, $[kind.fruit], 0.85 + rnd() * 0.3, 4); }
  if (kind.flower && age > 0.35 && age < 0.8) for (let i = 0; i < 46; i++) { const b = boughs[i % 6], d = around(rnd), r = b[3] * 1.02; M.ball([b[0] + d[0] * r, b[1] + d[1] * r * kind.squat, b[2] + d[2] * r], 0.09, $[kind.flower], 1, 3); }
}
export const KINDS = {
  pomegranate: { leaf: "leaf", long: 0.42, across: 0.2, leaves: 1500, squat: 0.95, bent: 1, hang: 0.1, fruit: "red", many: 38, round: 0.27, flower: "red" },
  orange: { leaf: "leaf", long: 0.46, across: 0.25, leaves: 1650, squat: 0.92, bent: 0.3, hang: 0.05, fruit: "orange", many: 54, round: 0.25, flower: "white" },
  olive: { leaf: "olive", long: 0.42, across: 0.13, leaves: 1900, squat: 0.86, bent: 2.2, hang: 0, fruit: "dark", many: 0, round: 0.08 },
  fig: { leaf: "fig", long: 0.72, across: 0.55, leaves: 900, squat: 0.78, bent: 1.6, hang: 0.18, fruit: "plum", many: 26, round: 0.15 },
  almond: { leaf: "almond", long: 0.32, across: 0.25, leaves: 2300, squat: 0.86, bent: 1.6, hang: 0.05, round: 0.1 },
  jacaranda: { leaf: "jacaranda", long: 0.36, across: 0.24, leaves: 2300, squat: 0.72, bent: 1.2, hang: 0.15, round: 0.1 },
  sidr: { leaf: "sidr", long: 0.38, across: 0.22, leaves: 2100, squat: 0.74, bent: 1.2, hang: 0.3, fruit: "gold", many: 30, round: 0.12 },
};
/** A rose bush. */
export function rose(M, x, z, r, age, seed, colour, $) { const rnd = chance(seed), R = r * (0.35 + 0.65 * age); for (let i = 0; i < 90 * (0.4 + 0.6 * age); i++) { const d = around(rnd), k = R * (0.6 + 0.4 * rnd()); M.leaf([x + d[0] * k, R * 0.85 + d[1] * k * 0.8, z + d[2] * k], jitter([d[0], d[1], d[2]], rnd, 1.3), jitter([d[0], d[1] + 0.5, d[2]], rnd, 0.8), 0.24, 0.17, $.box, 0.75 + rnd() * 0.5); } if (age > 0.25) for (let i = 0; i < 26 * age; i++) { const d = around(rnd); if (d[1] < -0.35) continue; M.ball([x + d[0] * R * 1.04, R * 0.85 + d[1] * R * 0.86, z + d[2] * R * 1.04], 0.12 + rnd() * 0.05, colour, 0.85 + rnd() * 0.3, 4); } }
