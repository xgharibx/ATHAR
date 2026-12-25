/** The far hills, paler with distance, and before them the rise with the mosque and the bostan. Painted once. */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import type { Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { css, fbm, lerp, mixRgb, noise2, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import { bostanPlace, paintBostan, type LitGarden } from "@/components/ufuq/garden/bostan";
import { toneOf } from "@/components/ufuq/garden/gardenModels";
import type { Orchard } from "@/components/ufuq/garden/orchard";
import { gardenPlaces } from "@/components/ufuq/garden/gardenPlaces";

/** Where the mosque stands on this screen. */
export function mosquePlace(w: number, groundY: number): { x: number; y: number; k: number } {
  const x = w * 0.41;
  return { x, y: ridgeAt(x, 0, groundY) - 3, k: Math.min(1.35, Math.max(0.9, w / 368)) };
}

/** Grass, as the model of the bostan has it (tools/garden-models/scene.mjs). */
const LAWN: Rgb = [0.105, 0.182, 0.037];
/** Behind the bostan the far hills stand higher: it runs up to their feet. */
const BEHIND = 34;

function ridgeAt(x: number, i: number, groundY: number): number {
  if (i === 0) return groundY - 30 - 52 * fbm(x * 0.0052 + 3.1, 1.7, 4);
  if (i === 1) return groundY - 6 - 40 * fbm(x * 0.008 + 9.4, 5.2, 4);
  return groundY + 6 - 14 * fbm(x * 0.012 + 2.2, 8.1, 3);
}

/** `garden`: the bostan and the rise with its mosque, where the models could be had, and the trees the reader has on it; without them, a mosque is drawn. */
export function paintLand(g: Ctx2D, w: number, groundY: number, light: SceneLight, garden: LitGarden | null = null, orchard?: Orchard) {
  const rnd = seededRandom(8);
  const dark: Rgb = light.mode === "night" ? [3, 9, 20] : [30, 58, 40];
  const hill = (i: 0 | 1 | 2) => {
    g.beginPath();
    g.moveTo(-2, groundY + 80);
    for (let x = -2; x <= w + 4; x += 2) g.lineTo(x, ridgeAt(x, i, groundY));
    g.lineTo(w + 4, groundY + 80);
    g.closePath();
    const fill = g.createLinearGradient(0, groundY - 90, 0, groundY + 26);
    fill.addColorStop(0, css(light.ridge[i]));
    fill.addColorStop(1, css(mixRgb(light.ridge[i], light.fog, i < 2 ? 0.42 : 0.1)));
    g.fillStyle = fill;
    g.fill();
  };
  /** A soft line of trees along a ridge, a few small palms, and the air in front of them. */
  const trees = (i: 0 | 1, palms: number, k: number, shade: number) => {
    g.strokeStyle = css(mixRgb(light.ridge[i], dark, shade));
    g.lineCap = "round";
    for (let j = 0; j < palms * (w / 390); j++) {
      const x = rnd() * w;
      const y = ridgeAt(x, i, groundY) + 2;
      const h = k * (0.7 + rnd() * 0.7);
      const tx = x + h * 0.1;
      const ty = y - h * 1.3;
      g.lineWidth = Math.max(0.5, h * 0.06);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + h * 0.06, y - h * 0.6, tx, ty);
      for (let f = 0; f < 9; f++) {
        const a = -Math.PI + (f / 8) * Math.PI;
        const L = h * 0.55;
        g.moveTo(tx, ty);
        g.quadraticCurveTo(tx + Math.cos(a) * L * 0.7, ty + Math.sin(a) * L * 0.7 - 1, tx + Math.cos(a) * L, ty + Math.sin(a) * L * 0.5 + L * 0.3);
      }
      g.stroke();
    }
    g.fillStyle = css(mixRgb(light.ridge[i], dark, shade * 0.8));
    g.beginPath();
    g.moveTo(-2, groundY + 60);
    for (let x = -2; x <= w + 3; x += 0.8) {
      const grove = smooth(0.42, 0.7, noise2(x * 0.021 + i * 11, 4.4));
      const crown = Math.sqrt(Math.abs(Math.sin(x * 0.16 * (1.6 - i * 0.5) + 5 * noise2(x * 0.05, i))));
      g.lineTo(x, ridgeAt(x, i, groundY) + 2 - grove * k * (0.42 + 0.62 * crown + 0.34 * noise2(x * 0.9, i * 3)));
    }
    g.lineTo(w + 4, groundY + 60);
    g.fill();
    const air = g.createLinearGradient(0, groundY - 70, 0, groundY + 10);
    air.addColorStop(0, css(light.fog, 0));
    air.addColorStop(1, css(light.fog, i ? 0.22 : 0.32));
    g.fillStyle = air;
    g.fillRect(0, groundY - 70, w, 90);
  };
  if (garden) {
    g.save();
    g.translate(0, -BEHIND);
    hill(0);
    trees(0, 0, 6, 0.3);
    g.translate(0, BEHIND * 0.45);
    hill(1);
    trees(1, 0, 10, 0.42);
    g.restore();
    hill(2);
    // The lawn of the bostan goes on across the ground on both sides of it, and up to the foot of the rise.
    const at = bostanPlace(w, groundY);
    const foot = 58 * at.k;
    const lawn = g.createLinearGradient(0, groundY - foot, 0, groundY + 8);
    lawn.addColorStop(0, css(mixRgb(toneOf(LAWN, light.model, 0.72, 0.5), light.ridge[1], 0.12)));
    lawn.addColorStop(1, css(toneOf(LAWN, light.model, 0.62, 0.2)));
    g.fillStyle = lawn;
    g.beginPath();
    g.moveTo(-2, groundY + 60);
    for (let x = -2; x <= w + 4; x += 3) {
      const rise = lerp(24, foot - 6, smooth(560 * at.k, 220 * at.k, Math.abs(x - at.x)));
      g.lineTo(x, groundY - rise - 9 * fbm(x * 0.009 + 6, 3.3, 3) + 2 * noise2(x * 0.3, 2));
    }
    g.lineTo(w + 4, groundY + 60);
    g.fill();
    paintBostan(g, garden, at, light, orchard);
    return;
  }
  hill(0);
  const at = mosquePlace(w, groundY);
  paintMosque(g, at.x, at.y, at.k, light.mosque.base, light.mosque.edge, light.lamp, light.dir[0] < 0);
  trees(0, 4, 6, 0.3);
  hill(1);
  trees(1, 3, 10, 0.42);
  hill(2);
}

/** The ground under the meadow, and the shadows of the trees on it. `models`: they stand where the models do. */
export function paintGround(g: Ctx2D, w: number, h: number, light: SceneLight, models: boolean) {
  const { groundY, palmH, treeH, grove } = gardenPlaces(w, h);
  const ground = g.createLinearGradient(0, groundY, 0, h);
  const { field } = light;
  ground.addColorStop(0, css(mixRgb(field.far, field.mid, 0.6)));
  ground.addColorStop(0.22, css(mixRgb(field.mid, field.root, 0.5)));
  ground.addColorStop(1, css(field.root));
  g.fillStyle = ground;
  g.beginPath();
  g.moveTo(0, groundY + 10);
  for (let x = 0; x <= w + 10; x += 10) g.lineTo(x, groundY + 6 + Math.sin(x * 0.02) * 4);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.fill();
  // Shadows the trees cast away from the light (the light is to the left): the lower it stands, the longer.
  const long = 1 + smooth(0.6, 0.2, light.dir[1]) * 1.1;
  const shadow = (x: number, y: number, r: number) => {
    const sg = g.createRadialGradient(0, 0, 1, 0, 0, r);
    sg.addColorStop(0, light.mode === "night" ? "rgba(0,0,0,0.42)" : "rgba(20,50,25,0.32)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    g.save();
    g.translate(x + r * 0.55 * long, y);
    g.scale(long, 0.22);
    g.fillStyle = sg;
    g.fillRect(-r, -r, r * 2, r * 2);
    g.restore();
  };
  shadow(grove.palmX, grove.palmY, palmH * 0.3);
  shadow(models ? grove.treeX : w * 0.74, groundY + 10, treeH * 0.42);
  shadow(models ? grove.cypress[0]!.x : w * 0.9, groundY + 14, 40);
  shadow(models ? grove.cypress[1]!.x : w * 0.985, groundY + 14, 34);
}

/** The garden's mosque: a dome, two smaller ones, two minarets with their balconies, and lamps in arched windows. */
export function paintMosque(g: Ctx2D, x: number, y: number, k: number, base: Rgb, edge: Rgb, lamp: number, fromLeft = true) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  const stone = g.createLinearGradient(fromLeft ? -52 : 52, 0, fromLeft ? 52 : -52, 0);
  stone.addColorStop(0, css(edge));
  stone.addColorStop(0.6, css(base));
  stone.addColorStop(1, css(base));
  g.fillStyle = stone;
  g.strokeStyle = css(edge, 0.85);
  g.lineWidth = 0.7;
  const crescent = (cx: number, cy: number, r: number) => {
    g.beginPath();
    g.arc(cx, cy, r, 0.6, TAU - 1.6);
    g.stroke();
  };
  const dome = (cx: number, cy: number, w: number, h: number) => {
    g.beginPath();
    g.moveTo(cx - w, cy);
    g.bezierCurveTo(cx - w * 1.18, cy - h * 0.52, cx - w * 0.34, cy - h * 0.8, cx, cy - h);
    g.bezierCurveTo(cx + w * 0.34, cy - h * 0.8, cx + w * 1.18, cy - h * 0.52, cx + w, cy);
    g.closePath();
    g.fill();
    g.fillRect(cx - 0.5, cy - h - 6, 1, 7);
    crescent(cx, cy - h - 7.6, 1.8);
  };
  g.fillRect(-40, -17, 80, 34);
  g.fillRect(-26, -23, 52, 7);
  dome(0, -22, 21, 34);
  dome(-31, -16, 8, 13);
  dome(31, -16, 8, 13);
  for (const m of [-49, 49]) {
    g.fillRect(m - 2.6, -58, 5.2, 76);
    g.fillRect(m - 4.4, -42, 8.8, 2.2);
    g.fillRect(m - 4, -59, 8, 2);
    g.fillRect(m - 1.9, -66, 3.8, 8);
    g.beginPath();
    g.moveTo(m - 2.5, -66);
    g.quadraticCurveTo(m, -72, m, -78);
    g.quadraticCurveTo(m, -72, m + 2.5, -66);
    g.fill();
    crescent(m, -80, 1.5);
  }
  g.fillStyle = lamp ? `rgba(255,206,130,${0.95 * lamp})` : css(mixRgb(base, [30, 50, 80], 0.4));
  const arch = (cx: number, cy: number, w: number, h: number) => {
    g.beginPath();
    g.moveTo(cx - w, cy);
    g.lineTo(cx - w, cy - h * 0.6);
    g.quadraticCurveTo(cx - w, cy - h * 0.9, cx, cy - h);
    g.quadraticCurveTo(cx + w, cy - h * 0.9, cx + w, cy - h * 0.6);
    g.lineTo(cx + w, cy);
    g.fill();
  };
  for (const a of [-32, -23, -14, 14, 23, 32]) arch(a, -1, 2, 8.5);
  arch(0, 3, 5, 16);
  for (const a of [-12, -4, 4, 12]) arch(a, -18, 0.9, 3.4);
  g.restore();
}
