/** The bostan at our feet: its pools, hedges, beds and small trees. Metres; it ends where z is about nought, and runs toward us along z. */
import { chance, Mesh } from "./mesh.mjs";
import { bed, cypressFar, hedge, orangeTree, palmFar } from "./plants.mjs";
import { $, posts } from "./scene.mjs";
import { EYE, F } from "./view.mjs";
export { panels, world } from "./scene.mjs";

/** One metre at its far end is about 3.4 points of the screen. */
export const view = { eye: EYE, f: F, scale: +(process.env.SCALE ?? 1.6), left: -230, right: 230, top: 40, bottom: -93 };
export const parts = [{ name: "bostan" }];
export const samples = 256;
/** It stands in a light of its own, without the rise: its last palms are where that begins now, and hide their feet behind the cypresses. */
export function build() {
  const M = new Mesh();
  bostan(M);
  return M;
}

export function bostan(M) {
  const rnd = chance(7);
  // The court, the paths, and the long pool with a round basin at its middle.
  M.quad([-24, 0.03, 14], [24, 0.03, 14], [24, 0.03, 9], [-24, 0.03, 9], $.path); for (const s of [-1, 1]) { const [a, b] = s < 0 ? [-6.3, -3.2] : [3.2, 6.3]; M.quad([a, 0.03, 80], [b, 0.03, 80], [b, 0.03, 14], [a, 0.03, 14], $.path); } M.quad([-26, 0.028, 44], [26, 0.028, 44], [26, 0.028, 40], [-26, 0.028, 40], $.path);
  const pool = (z0, z1) => { M.quad([-2.6, 0.16, z1], [2.6, 0.16, z1], [2.6, 0.16, z0], [-2.6, 0.16, z0], $.water); for (const s of [-1, 1]) M.box(s < 0 ? -3.05 : 2.6, 0, z0 - 0.45, s < 0 ? -2.6 : 3.05, 0.42, z1 + 0.45, $.pale); M.box(-3.05, 0, z0 - 0.45, 3.05, 0.42, z0, $.pale); M.box(-3.05, 0, z1, 3.05, 0.42, z1 + 0.45, $.pale); }; pool(17, 36.8); pool(47.2, 76);
  M.lathe(0, 0, 42, [[4.5, 0], [4.5, 0.55], [4.05, 0.55], [4.05, 0.3]], 8, $.pale, { flat: true, turn: Math.PI / 8 }); M.lathe(0, 0.34, 42, [[4.05, 0], [0.001, 0]], 8, $.water, { flat: true, turn: Math.PI / 8 }); M.lathe(0, 0.3, 42, [[0.7, 0], [0.42, 0.3], [0.3, 1.2], [0.45, 1.35], [1.5, 1.75], [1.55, 1.85], [1.3, 1.82]], 20, $.pale); M.lathe(0, 2.1, 42, [[1.4, 0], [0.001, 0]], 20, $.water, { flat: true }); M.lathe(0, 2.1, 42, [[0.2, 0], [0.12, 0.6], [0.5, 0.85], [0.55, 0.95], [0.1, 1]], 14, $.pale);
  M.quad([-40, 0, 80], [40, 0, 80], [40, 0, 3], [-40, 0, 3], $.lawn);
  // Hedges, beds, orange trees, cypresses, palms and lamps, the same on both sides but never leaf for leaf.
  const flowers = [$.red, $.rose, $.white, $.violet, $.yellow, $.rose, $.red, $.white];
  for (const s of [-1, 1]) { const side = s < 0 ? 0 : 50; for (const [z0, z1] of [[15, 38.8], [45.2, 78]]) { hedge(M, s * 7.3, z0, s * 8.05, z1, 0, 0.72, 11 + side + z0, $.box, $.heart); const [a, b] = s < 0 ? [-10.6, -8.2] : [8.2, 10.6]; bed(M, a, z0 + 0.3, b, z1 - 0.3, 0, 21 + side + z0, $.leaf, flowers); hedge(M, s * 10.75, z0, s * 11.3, z1, 0, 0.5, 31 + side + z0, $.box, $.heart, 34); }
    for (const [i, z] of [17, 25.5, 34, 49.5, 58, 66.5, 75].entries()) orangeTree(M, s * (13.7 + rnd() * 0.3), 0, z, 4 + rnd() * 0.5, 1.72 + rnd() * 0.2, 41 + side + i, { bark: $.bark, leaf: $.leaf, fruit: $.orange });
    for (const [i, z] of [11, 20, 29, 38, 46.5, 55, 63.5, 72].entries()) cypressFar(M, s * 19.6, 0, z, 7.4 + rnd() * 1.3, 0.86, 61 + side + i, { bark: $.bark, leaf: $.dark });
    for (const [i, [x, z, h]] of [[26, 4, 11.5], [27, 17, 10], [25.5, 33, 11], [26.5, 50, 9.6], [31, 26, 9.5], [28.5, -14, 13], [24.5, -30, 12.5], [30, -6, 10]].entries()) palmFar(M, s * x, 0, z, h, 3.7, 81 + side + i, { bark: $.bark, leaf: $.frond, dry: $.dry, dates: $.dates });
    for (const [i, [x, z, h, r]] of [[25, -8, 6, 2.9], [29, -20, 7, 3.4], [22, -38, 7.5, 3.6], [31, 12, 5.6, 2.7], [30, 40, 5, 2.5]].entries()) orangeTree(M, s * x, 0, z, h, r, 101 + side + i, { bark: $.bark, leaf: $.leaf });
  }
  for (const [x, z] of posts) { M.lathe(x, 0, z, [[0.16, 0], [0.07, 0.25], [0.05, 2.4], [0.14, 2.5]], 6, $.iron); M.lathe(x, 2.5, z, [[0.12, 0], [0.2, 0.2], [0.16, 0.46]], 6, $.lantern, { flat: true }); M.lathe(x, 2.96, z, [[0.24, 0], [0.02, 0.3]], 6, $.iron, { flat: true }); }
}
