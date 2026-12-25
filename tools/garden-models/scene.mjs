/** What the bostan, the rise and the mosque are made of, and the lamps in them: one light falls on all of it. Metres; z runs toward us. */
import { smooth, unit } from "./mesh.mjs";
import { LAMPS, TOP, groundAt } from "./rise.mjs";

/** [which light, its brightest]: how much is seen, high sun, low sun, open sky, lamps, the sky in the water. */
export const panels = [[0, 1], [1, 0.95], [2, 0.95], [3, 0.95], [4, 1.6], [5, 1]];

const weather = (x, y, z, nx, ny, nz, noise) => (0.86 + 0.2 * noise(x * 0.33 + 3, y * 0.5, z * 0.33) + 0.1 * noise(x * 2.1, y * 1.3, z * 2.1)) * (((y * 1.25) % 1 + 1) % 1 < 0.13 ? 0.93 : 1) * (0.9 + 0.1 * smooth(0, 3, y));
const grass = (x, y, z, nx, ny, nz, noise) => 0.62 + 0.42 * noise(x * 0.35, z * 0.22) + 0.5 * noise(x * 3.1, z * 2.2) * noise(x * 9, z * 5);
const lattice = (x, y) => { const a = Math.abs(((x * 2.2 + y * 2.2) % 1 + 1) % 1 - 0.5), b = Math.abs(((x * 2.2 - y * 2.2) % 1 + 1) % 1 - 0.5); return a < 0.1 || b < 0.1 ? 0.35 : 1; };
const M_ = {
  stone: { rgb: [0.74, 0.63, 0.48], stain: weather }, pale: { rgb: [0.82, 0.74, 0.6], stain: weather }, shade: { rgb: [0.5, 0.41, 0.31], stain: weather },
  tile: { rgb: [0.07, 0.24, 0.19], gloss: 0.4, tight: 24, stain: (x, y, z, a, b, c, noise) => 0.82 + 0.36 * noise(x * 0.8, y * 0.8, z * 0.8) }, gold: { rgb: [0.86, 0.58, 0.18], gloss: 0.7, tight: 14 },
  window: { rgb: [0.09, 0.1, 0.12], glow: (x, y) => 1.05 * lattice(x, y) }, door: { rgb: [0.2, 0.11, 0.05], glow: (x, y) => 0.95 * (0.65 + 0.5 * smooth(6.5, 1.5, y)) }, small: { rgb: [0.09, 0.1, 0.12], glow: 0.8 },
  path: { rgb: [0.6, 0.53, 0.42], stain: (x, y, z, a, b, c, noise) => (0.86 + 0.24 * noise(x * 0.9, z * 0.7)) * (((z * 0.62) % 1 + 1) % 1 < 0.06 || ((x * 0.62) % 1 + 1) % 1 < 0.06 ? 0.84 : 1) },
  hill: { rgb: [0.122, 0.212, 0.044], stain: (x, y, z, a, b, c, noise) => 0.5 + 0.55 * noise(x * 0.05 + 4, z * 0.07) + 0.3 * noise(x * 0.35, z * 0.5) + 0.85 * noise(x * 1.7, z * 1.2) * noise(x * 4.6, z * 3.4), fade: (x, z, noise, px) => smooth(288, 236, Math.abs(px) + 22 * (noise(z * 0.05, x * 0.04) - 0.5)) * smooth(38, 14, z + 9 * (noise(x * 0.09, z * 0.2) - 0.5)) },
  foam: { rgb: [0.86, 0.92, 0.95] }, wood: { rgb: [0.4, 0.29, 0.18] }, plum: { rgb: [0.2, 0.07, 0.2] }, olive: { rgb: [0.21, 0.26, 0.15], thin: 0.35 }, fig: { rgb: [0.125, 0.25, 0.055], thin: 0.45 }, sidr: { rgb: [0.12, 0.215, 0.05], thin: 0.4 }, almond: { rgb: [0.88, 0.6, 0.68], thin: 0.6 }, jacaranda: { rgb: [0.42, 0.3, 0.74], thin: 0.5 },
  lawn: { rgb: [0.115, 0.2, 0.04], stain: grass, fade: (x, z, noise) => smooth(33, 25, Math.abs(x) + 9 * (noise(z * 0.16, x * 0.12) - 0.5)) * smooth(3, 7, z) },
  water: { rgb: [0.1, 0.16, 0.18], water: 0.022 }, brook: { rgb: [0.1, 0.16, 0.18], water: 0.05, bright: 0.8 }, rock: { rgb: [0.36, 0.33, 0.27], stain: (x, y, z, a, b, c, noise) => 0.6 + 0.7 * noise(x * 1.9, z * 1.9) }, bark: { rgb: [0.24, 0.17, 0.11] }, heart: { rgb: [0.02, 0.045, 0.012] }, leaf: { rgb: [0.085, 0.19, 0.04], thin: 0.35 }, box: { rgb: [0.07, 0.17, 0.035], thin: 0.2 }, dark: { rgb: [0.04, 0.1, 0.034], thin: 0.12 }, frond: { rgb: [0.13, 0.215, 0.065], thin: 0.35 }, dry: { rgb: [0.34, 0.24, 0.12], thin: 0.3 },
  orange: { rgb: [0.9, 0.34, 0.03] }, dates: { rgb: [0.55, 0.22, 0.04] }, red: { rgb: [0.72, 0.05, 0.06] }, rose: { rgb: [0.82, 0.3, 0.42] }, white: { rgb: [0.86, 0.84, 0.76] }, violet: { rgb: [0.36, 0.2, 0.62] }, yellow: { rgb: [0.88, 0.62, 0.08] }, iron: { rgb: [0.06, 0.055, 0.05] }, lantern: { rgb: [0.5, 0.4, 0.25], glow: 2.4 },
};
const names = Object.keys(M_);
/** Each by its number, as the shapes want it. */
export const $ = Object.fromEntries(names.map((n, i) => [n, i]));
/** The lamps of the bostan stand here. */
export const posts = []; for (const s of [-1, 1]) for (const z of [15, 26, 37, 47, 58, 69]) posts.push([s * 6.95, z]);

export const world = () => ({
  materials: names.map((n) => M_[n]), high: unit([-0.5, 0.66, 0.56]), low: unit([-0.8, 0.27, 0.54]),
  lamps: [
    ...posts.map(([x, z]) => ({ at: [x, 2.75, z], power: 2.6, r: 0.18 })),
    // The mosque's own, where it stands now; and those along the way up to it.
    ...[...[-14.75, -10.25, -5.75, 5.75, 10.25, 14.75].map((x) => ({ at: [x, 5, 3], power: 5.5, r: 0.3 })), { at: [0, 6.6, 4.4], power: 12, r: 0.4 }, { at: [0, 3, 8.6], power: 5, r: 0.4 },
    ...[-1, 1].flatMap((s) => [{ at: [s * 20.5, 26.2, 6.6], power: 5, r: 0.25 }, { at: [s * 20.5, 37.4, 3], power: 5, r: 0.25 }, { at: [s * 17, 1.9, 13], power: 26, r: 0.4 }, { at: [s * 9.2, 12.4, 5.2], power: 34, r: 0.6 }, { at: [s * 11, 20, 4], power: 60, r: 0.8 }])].map((l) => ({ ...l, at: [l.at[0] + TOP.x, l.at[1] + TOP.y, l.at[2] + TOP.z] })),
    ...LAMPS.map(([x, z]) => ({ at: [x, groundAt(x, z) + 2.6, z], power: 9, r: 0.2 })),
  ],
});
