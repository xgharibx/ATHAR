/**
 * The stars of the open sky, on the ring they turn on. The pole stands past the left
 * edge, under the hills, so stars rise over them on the right and the Milky Way climbs
 * out of the garden. The shader (skyShaders.ts) turns them; it does the same sums.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { TAU } from "@/components/ufuq/garden/gardenNoise";

/** The slice of the ring that is ever seen, in radians, and where it begins. */
export const SPAN = 1.75;
export const FROM = -1.62;
/** Radians a second: a whole slice in under half an hour. */
export const TURN = 0.0011;
/** Numbers kept for each star: distance from the pole, way round, size, whether it is a bright one; light, warmth, twinkle, phase. */
export const STRIDE = 8;

/** The pole, the Milky Way's distance from it, and half its breadth. A wide screen has the same sky as a phone, in its middle. */
export function ringOf(w: number, ground: number): [number, number, number, number] {
  const s = Math.min(w, ground * 0.9);
  return [Math.min(-40, (w - s) / 2 - 0.72 * s - 40), ground + 90, 1.44 * s + 40 + 0.02 * ground, 0.6 * s + 60];
}

/** الثريا, and الجبّار with its belt, sword, amber shoulder and blue foot. Each: across, down, size, warmth. */
const PLEIADES: Array<[number, number, number, number?]> = [[0, 0, 1.5], [-7, 3, 1.1], [-4, -6, 1.15], [5, -5, 1.1], [9, 1, 1.05], [-11, -3, 0.9], [2, 7, 0.7], [-1, -11, 0.6]];
const ORION: Array<[number, number, number, number?]> = [[-20, -34, 2, 0.08], [16, -30, 1.4, 0.9], [-6, 0, 1.3, 0.95], [0, -2, 1.35, 0.95], [6, -4, 1.3, 0.95], [-14, 32, 1.25, 0.9], [22, 28, 2.1, 1], [1, 8, 0.6, 0.6], [2, 13, 0.75, 0.6]];

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Where a star stands `t` seconds in. */
export function starAt(stars: Float32Array, i: number, w: number, ground: number, t: number): [number, number] {
  const [px, py] = ringOf(w, ground);
  const way = mod(stars[i * STRIDE + 1]! - t * TURN, SPAN) + FROM;
  const far = stars[i * STRIDE]!;
  return [px + far * Math.cos(way), py + far * Math.sin(way)];
}

/** The same stars on every phone of one size, most of them along the Milky Way. `most`: fewer on a phone that cannot keep up. */
export function sowStars(w: number, ground: number, figures: { pleiades: boolean; orion: boolean }, most = 40_000): Float32Array {
  const r = seededRandom(1448);
  const bell = () => r() + r() + r() - 1.5;
  const out: number[] = [];
  const [px, py, arch, breadth] = ringOf(w, ground);
  const near = Math.max(0, -px - 10);
  const far = Math.hypot(w - px + 20, ground + 100);
  const count = Math.min(most, Math.round(((far * far - near * near) * SPAN) / 2 / 38));
  for (let i = 0; i < count; i++) {
    const along = r() < 0.42;
    const dist = along ? arch + (bell() * breadth) / 3 : Math.sqrt(near * near + r() * (far * far - near * near));
    // Ten times fainter, thirty times as many: how light spreads over the stars we see.
    let flux = 0.1 * (1 - r()) ** -0.6;
    if (along) flux = Math.min(flux, 1.4);
    const big = flux > 1.25;
    // The bright ones are mostly blue-white, with a few old amber giants.
    const heat = big ? (r() < 0.24 ? r() * 0.3 : 0.55 + 0.45 * r()) : 0.3 + 0.6 * r();
    out.push(dist, r() * SPAN, big ? Math.min(0.95 + 0.42 * Math.log(flux), 2.3) : 0.48 + 0.42 * flux, big ? 1 : 0, Math.min(1, flux ** 0.7), heat, 1.1 + r() * 2.8, r() * TAU);
  }
  const figure = (cx: number, cy: number, k: number, stars: typeof PLEIADES) => {
    for (const [x, y, size, heat] of stars) {
      const dx = cx + x * k - px;
      const dy = cy + y * k - py;
      out.push(Math.hypot(dx, dy), mod(Math.atan2(dy, dx) - FROM, SPAN), size, size < 0.8 ? 0 : 1, size < 1 ? 0.45 + size * 0.45 : 1, heat ?? 0.9, 1 + r() * 2, r() * TAU);
    }
  };
  // Where they are when the garden opens; from there they turn with the rest.
  if (figures.pleiades) figure(w * 0.785, ground * 0.175, 1, PLEIADES);
  if (figures.orion) figure(w * 0.69, ground * 0.47, 1.3, ORION);
  return new Float32Array(out);
}
