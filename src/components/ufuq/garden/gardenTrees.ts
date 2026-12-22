/**
 * The trees, painted once under the light of the hour. The palm keeps its own
 * drawing (gardenSprites.ts) and only its light changes; the pomegranate is an
 * open crown of real leaves with the sky showing through; the cypresses are
 * round columns with a feathery edge.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { clamp, css, hex, mixRgb, noise2, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { modelBlossom, modelFruit } from "@/components/ufuq/garden/flowerModel";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import type { Sprite } from "@/components/ufuq/garden/gardenSprites";

type Ramp = Array<[number, Rgb]>;

function ramp(stops: Ramp, t: number): Rgb {
  const v = clamp(t);
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) return mixRgb(stops[i - 1][1], stops[i][1], (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  }
  return stops[stops.length - 1][1];
}

/**
 * A plant painted in daylight, put under this light: tinted by it, with a thin
 * lit edge on the side that faces it. `across`: how much of that edge is
 * sideways; `edge`: how strong it is; `dark`: for what stands behind.
 */
export function relight(s: Sprite | null, light: SceneLight, dpr: number, across: number, edge: number, dark = 1): Sprite | null {
  if (!s) return null;
  const { width, height } = s.canvas;
  const canvas = newCanvas(width, height);
  const mask = newCanvas(width, height);
  const g = context2d(canvas);
  const m = context2d(mask);
  if (!g || !m) return s;
  g.drawImage(s.canvas, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = css([light.mult[0] * dark, light.mult[1] * dark, light.mult[2] * dark]);
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(s.canvas, 0, 0);
  const shift = 1.1 * dpr;
  m.drawImage(s.canvas, 0, 0);
  m.globalCompositeOperation = "destination-out";
  m.drawImage(s.canvas, -Math.sign(light.dir[0]) * shift * across, shift * 0.8);
  m.globalCompositeOperation = "source-in";
  m.fillStyle = css(light.rim);
  m.fillRect(0, 0, width, height);
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = light.rimA * edge;
  g.drawImage(mask, 0, 0);
  return { ...s, canvas };
}

const CYPRESS: Ramp = [[0, hex("#0f2a18")], [0.45, hex("#2c5a30")], [0.8, hex("#5f8e3e")], [1, hex("#a8c766")]];
const LEAVES: Ramp = [[0, hex("#0d2414")], [0.38, hex("#28552a")], [0.7, hex("#568c36")], [0.92, hex("#9cc653")], [1, hex("#d2e88a")]];

function lighting(light: SceneLight) {
  const l = Math.hypot(...light.dir);
  const D = light.dir.map((v) => v / l);
  const tint = (c: Rgb): Rgb => [(c[0] * light.mult[0]) / 255, (c[1] * light.mult[1]) / 255, (c[2] * light.mult[2]) / 255];
  return { D, tint };
}

export function paintCypress(width: number, height: number, light: SceneLight, dpr: number, seed: number): Sprite | null {
  const w = width * 1.6;
  const h = height + 12;
  const canvas = newCanvas(w * dpr, h * dpr);
  const g = context2d(canvas);
  if (!g) return null;
  g.scale(dpr, dpr);
  const rnd = seededRandom(seed);
  const { D, tint } = lighting(light);
  const half = (t: number) => Math.pow(Math.sin(Math.pow(t, 0.56) * Math.PI), 0.85) * width * 0.47 * (1 - t * 0.12);
  // The shaded heart of the column, so no sky shows through it.
  g.fillStyle = css(tint(CYPRESS[0][1]));
  g.beginPath();
  for (let i = 0; i <= 80; i++) {
    const t = i <= 40 ? i / 40 : (80 - i) / 40;
    g.lineTo(w / 2 + (i <= 40 ? -1 : 1) * half(t) * 0.9, height + 6 - t * height);
  }
  g.fill();
  const sprays = Array.from({ length: Math.round(height * 10) }, () => {
    const u = Math.sin((rnd() - 0.5) * Math.PI);
    return { t: Math.pow(rnd(), 0.85), u, deep: Math.sqrt(1 - u * u) * (0.4 + rnd() * 0.6), r: rnd() };
  }).sort((a, b) => a.deep - b.deep);
  for (const { t, u, deep, r } of sprays) {
    // A round column: each spray faces outward, in loose lobes.
    const lobe = noise2(u * 3 + t * 2 + seed, t * 26) - 0.5;
    const nx = u + lobe * 0.8;
    const ny = 0.3 + lobe;
    const nz = deep * 0.9;
    const l = clamp(((nx * D[0] + ny * D[1] + nz * D[2]) / (Math.hypot(nx, ny, nz) || 1) + 0.15) / 1.15) * (0.35 + deep * 0.65);
    g.fillStyle = css(mixRgb(tint(ramp(CYPRESS, l * 0.95 + (r - 0.5) * 0.16)), light.rim, clamp((l - 0.62) * 1.1) * light.rimA * 0.8));
    const s = 1 + r * 1.5;
    g.beginPath();
    g.ellipse(w / 2 + u * half(t) * (1 + (r - 0.5) * 0.16), height + 6 - t * height, s * 0.7, s * 2.1, u * 0.5 + (r - 0.5) * 0.4, 0, TAU);
    g.fill();
  }
  return { canvas, w, h, ax: w / 2, ay: height + 6 };
}

export function paintPomegranate(height: number, light: SceneLight, dpr: number, fruit: boolean): Sprite | null {
  const w = height * 1.24;
  const h = height * 1.2;
  const canvas = newCanvas(w * dpr, h * dpr);
  const g = context2d(canvas);
  if (!g) return null;
  g.scale(dpr, dpr);
  g.lineCap = "round";
  const rnd = seededRandom(77);
  const { D, tint } = lighting(light);
  const bx = w / 2;
  const by = h - 6;
  const bark = [mixRgb(tint([176, 140, 108]), light.rim, light.rimA * 0.3), tint([112, 82, 62]), tint([42, 28, 24])];
  const limb = (x: number, y: number, a: number, len: number, thick: number, depth: number) => {
    const n = 7;
    for (let i = 0; i < n; i++) {
      a += (rnd() - 0.5) * 0.34 - a * 0.05;
      const nx = x + (Math.sin(a) * len) / n;
      const ny = y - (Math.cos(a) * len) / n;
      const wide = thick * (1 - (i / n) * 0.4);
      const fill = g.createLinearGradient(x - wide / 2, 0, x + wide / 2, 0);
      bark.forEach((c, j) => fill.addColorStop([0, 0.45, 1][j], css(c)));
      g.strokeStyle = fill;
      g.lineWidth = wide;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      x = nx;
      y = ny;
    }
    if (depth < 3) for (const s of depth ? [-1, 1] : [-1, 0, 1]) limb(x, y, a + s * (0.46 + rnd() * 0.22), len * (0.6 + rnd() * 0.14), thick * 0.58, depth + 1);
  };
  limb(bx, by, 0.06, height * 0.3, height * 0.062, 0);

  const cx = bx + 2;
  const cy = by - height * 0.68;
  const lobes = Array.from({ length: 34 }, (_, i) => {
    const a = i * 2.39996;
    const r = Math.sqrt((i + 0.5) / 34);
    return { x: cx + Math.cos(a) * r * height * 0.37, y: cy + Math.sin(a) * r * height * 0.27 + r * r * height * 0.035, z: (rnd() - 0.35) * (1 - r * r), r: height * (0.082 + rnd() * 0.05) };
  }).sort((a, b) => a.z - b.z - (a.y - b.y) * 0.0006);
  const leaf = (x: number, y: number, a: number, L: number) => {
    const dx = Math.cos(a) * L;
    const dy = Math.sin(a) * L;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + dx * 0.5 - dy * 0.3, y + dy * 0.5 + dx * 0.3, x + dx, y + dy);
    g.quadraticCurveTo(x + dx * 0.5 + dy * 0.3, y + dy * 0.5 - dx * 0.3, x, y);
    g.fill();
  };
  const blossoms: Array<AnyCanvas | null> = [1, 2].map((s) => modelBlossom(s, light.mode, dpr));
  const pomegranate = fruit ? modelFruit(light.mode, dpr) : null;
  const stamp = (image: AnyCanvas | null, x: number, y: number, size: number) => {
    if (!image) return;
    // By night the crown's own shade lies over them.
    (g as Ctx2D).globalAlpha = light.mode === "night" ? 0.72 : 1;
    g.drawImage(image, x - size / 2, y - size / 2, size, size);
    g.globalAlpha = 1;
  };
  lobes.forEach((c, i) => {
    // Each lobe is lit on the side that faces the light, and so is the whole crown.
    const whole = clamp(0.62 + (((c.x - cx) / height) * D[0] - ((c.y - cy) / height) * D[1]) * 1.15 + c.z * 0.2, 0.2, 1.15);
    const leaves = Array.from({ length: 92 }, () => {
      const a = rnd() * TAU;
      const r = Math.pow(rnd(), 0.55);
      const X = Math.cos(a) * r;
      const Y = Math.sin(a) * r;
      const Z = Math.sqrt(Math.max(0, 1 - r * r));
      const l = clamp(((X + (rnd() - 0.5) * 0.5) * D[0] - (Y + (rnd() - 0.5) * 0.5) * D[1] + Z * D[2] + 0.2) / 1.2);
      return { x: c.x + X * c.r, y: c.y + Y * c.r * 0.86, l: l * whole, a: a + (rnd() - 0.5) * 1.6, L: height * (0.026 + rnd() * 0.02) };
    }).sort((a, b) => a.l - b.l);
    for (const f of leaves) {
      g.fillStyle = css(mixRgb(tint(ramp(LEAVES, f.l * 1.02)), light.rim, clamp((f.l - 0.66) * 1.2) * light.rimA * 0.6));
      leaf(f.x, f.y, f.a, f.L);
    }
    const spots = [rnd(), rnd(), rnd(), rnd(), rnd(), rnd()];
    if (i > 7 && i % 4) for (let n = 0; n < 1 + (spots[0] < 0.6 ? 1 : 0); n++) stamp(blossoms[(i + n) % 2], c.x + (spots[1 + n] - 0.7) * c.r * 1.1, c.y + (spots[3 + n] - 0.7) * c.r, 13 + spots[5] * 4);
    if (i > 9 && i % 3 === 0) stamp(pomegranate, c.x + (spots[1] - 0.5) * c.r, c.y + c.r * (0.2 + spots[2] * 0.4), 17);
  });
  return { canvas, w, h, ax: bx, ay: by };
}
