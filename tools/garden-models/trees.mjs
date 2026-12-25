/** The reader's own trees, small as they are seen on the hill: each kind as a young plant, half grown and grown, and the rose bushes. */
import { Mesh } from "./mesh.mjs";
import { KINDS, fruitTree, palmOf, rose } from "./plants.mjs";
import { $, world as garden } from "./scene.mjs";
export { panels } from "./scene.mjs";

const APART = 40, KIND = ["orange", "olive", "pomegranate", "almond", "fig"], AGE = [0.32, 0.66, 1];
const all = [
  ...AGE.map((age, i) => [`palm-${i + 1}`, (M, x) => palmOf(M, x, 0, 9.4, 3.7, age, 7 + i, $)]), ["palm-3b", (M, x) => palmOf(M, x, 0, 8.6, 3.9, 1, 23, $)],
  ...KIND.flatMap((kind, k) => [...AGE.map((age, i) => [`${kind}-${i + 1}`, (M, x) => fruitTree(M, x, 0, 5.4, 2.8, age, 31 + k * 9 + i, KINDS[kind], $)]), [`${kind}-3b`, (M, x) => fruitTree(M, x, 0, 5, 2.9, 1, 57 + k * 7, KINDS[kind], $)]]),
  ...["red", "rose", "white"].map((colour, i) => [`rose-${i + 1}`, (M, x) => rose(M, x, 0, 0.92, 1, 91 + i, $[colour], $)]),
];
export const view = { long: true, scale: 10, left: -10, right: all.length * APART, top: 15, bottom: -1 };
export const parts = all.map(([name], i) => ({ name, at: i * APART }));
export const sheet = 460;
export const samples = 256;
export const world = () => ({ ...garden(), lamps: all.map((_, i) => ({ at: [i * APART - 2.6, 2.4, 3], power: 9, r: 0.2 })) });
export function build() {
  const M = new Mesh();
  all.forEach(([, make], i) => make(M.as(i), i * APART));
  return M;
}
