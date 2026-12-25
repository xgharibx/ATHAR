/** What does not move in the window of «السبحة» (PlantingBed.ts): its sky, the hills, the mosque beyond them, and the soil. Painted once under each light. */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas } from "@/components/ufuq/garden/canvasKit";
import { css, fbm, mixRgb, noise2, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { paintMosque } from "@/components/ufuq/garden/gardenLand";
import { drawPart, lightModel, type Model } from "@/components/ufuq/garden/gardenModels";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";

/** Where the ground begins in a window this high. */
export const bedHorizon = (h: number) => Math.round(h * 0.4);

/** `hill`: the model of the rise with the mosque at its top, or null to draw a mosque instead. */
export function paintBedStill(w: number, h: number, dpr: number, light: SceneLight, hill: Model | null): AnyCanvas | null {
  const horizon = bedHorizon(h);
  const T = { ...light.bed, ...light.bed.field };
  const canvas = newCanvas(w * dpr, h * dpr);
  const g = context2d(canvas, { alpha: false });
  if (!g) return null;
  g.scale(dpr, dpr);
  const sky = g.createLinearGradient(0, 0, 0, horizon + 6);
  T.sky.forEach((c, i) => sky.addColorStop(i / (T.sky.length - 1), css(c)));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  if (light.stars) {
    const rnd = seededRandom(9);
    for (let i = 0; i < 46; i++) {
      g.fillStyle = `rgba(226,234,255,${(0.15 + Math.pow(rnd(), 3) * 0.75) * Math.min(1, light.stars)})`;
      g.beginPath();
      g.arc(rnd() * w, rnd() * horizon * 0.8, 0.35 + Math.pow(rnd(), 5) * 0.7, 0, TAU);
      g.fill();
    }
  }
  const ridge = (base: number, amp: number, f: number, seed: number, color: Rgb, mist: number) => {
    g.beginPath();
    g.moveTo(-2, h);
    for (let x = -2; x <= w + 3; x += 2) {
      const trees = smooth(0.44, 0.7, noise2(x * 0.03 + seed, 4.4)) * (2 + 3 * noise2(x * 0.5, seed));
      g.lineTo(x, base - amp * fbm(x * f + seed, 1.7, 3) - trees);
    }
    g.lineTo(w + 3, h);
    g.closePath();
    const fill = g.createLinearGradient(0, base - amp, 0, base + 10);
    fill.addColorStop(0, css(color));
    fill.addColorStop(1, css(mixRgb(color, T.fog, mist)));
    g.fillStyle = fill;
    g.fill();
  };
  ridge(horizon - 1, 16, 0.012, 3.1, T.ridge[0], 0.35);
  if (hill) {
    const { lit, jobs } = lightModel(hill, { ...light.model, airA: light.model.airA + 0.08 }, () => 1);
    for (const job of jobs) job();
    g.save();
    g.translate(w * 0.74, horizon + 31);
    g.imageSmoothingQuality = "high";
    drawPart(g, lit, "hill", 0.63);
    g.restore();
  } else paintMosque(g, w * 0.76, horizon - 7, 0.42, T.mosque, mixRgb(T.mosque, T.fog, 0.18), light.lamp);
  ridge(horizon + 5, 12, 0.017, 9.4, T.ridge[1], 0.12);
  const soil = g.createLinearGradient(0, horizon, 0, h);
  soil.addColorStop(0, css(mixRgb(T.far, T.mid, 0.5)));
  soil.addColorStop(0.2, css(mixRgb(T.mid, T.root, 0.45)));
  soil.addColorStop(1, css(T.root));
  g.fillStyle = soil;
  g.fillRect(0, horizon + 2, w, h);
  return canvas;
}
