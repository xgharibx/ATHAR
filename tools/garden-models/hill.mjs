/** The rise beyond the bostan, and the mosque at the top of it: a picture of its own, for the reader's trees stand before it and behind the bostan. */
import { Mesh } from "./mesh.mjs";
import { bostan } from "./bostan.mjs";
import { mosque } from "./mosque.mjs";
import { TOP, marks, rise } from "./rise.mjs";
import { $ } from "./scene.mjs";
import { EYE, F } from "./view.mjs";
export { panels, world } from "./scene.mjs";

/** One metre of the mosque is about 1.65 points of the screen. */
export const view = { eye: EYE, f: F, scale: +(process.env.SCALE ?? 2.2), left: -290, right: 290, top: 128, bottom: -48 };
/** Only what is in the first layer is seen; the bostan is there for the light it takes and gives. */
export const parts = [{ name: "hill", layer: 0 }];
export const samples = 256;
export const also = () => ({ marks: marks() });
export function build() {
  const M = new Mesh();
  M.as(0); rise(M, $); mosque(M, TOP);
  M.as(1); bostan(M);
  return M;
}
