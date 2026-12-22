/**
 * The same sky on an ordinary canvas: a glimpse of its stars before the graphics
 * chip is ready, and the whole of it, simpler, on a phone that has none. The sky
 * is painted once and kept; as the page scrolls only the quiet behind the words is
 * worked out again.
 */
import { css, fbm, mixRgb, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { DUST, GOLD, lerp, MINE, QUIET_EDGE, QUIET_PAD, smooth, starAt, STRIDE } from "./skyMath";
import type { SkyScene } from "./skyScene";

const AMBER: Rgb = [255, 153, 87];
const SAND: Rgb = [255, 212, 158];
const PLAIN_WHITE: Rgb = [255, 247, 237];
const BLUE: Rgb = [171, 201, 255];
const GOLDEN: Rgb = [255, 212, 135];
const ROSY: Rgb = [255, 168, 189];
const PLAIN: Rgb = [230, 235, 247];
/** The first picture is only a glimpse: the brightest stars, so a phone is not kept waiting as the app opens. */
const GLIMPSE = 0.3;
/** The Milky Way and the mist are soft: one pixel for so many of the page's. */
const COARSE = 4;

/** A star's colour from its warmth, as in the shader. */
export function starTint(heat: number): Rgb {
  if (heat >= GOLD) return heat > GOLD ? ROSY : GOLDEN;
  const warm = mixRgb(AMBER, SAND, smooth(0, 0.28, heat));
  return mixRgb(mixRgb(warm, PLAIN_WHITE, smooth(0.28, 0.55, heat)), BLUE, smooth(0.55, 1, heat));
}

function sheet(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
}

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: Rgb, alpha: number) {
  if (alpha <= 0.002) return;
  const fill = g.createRadialGradient(x, y, 0, x, y, r);
  for (const at of [0, 0.12, 0.25, 0.45, 0.7, 1]) fill.addColorStop(at, css(color, alpha * Math.max(0, Math.exp(-at * 4.6) - 0.01)));
  g.fillStyle = fill;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

export class SkyStill {
  private kept: { stars: HTMLCanvasElement; soft: HTMLCanvasElement | null; key: unknown[] } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** `whole`: every star, the Milky Way and the mist, not only a glimpse. */
  paint(s: SkyScene, dpr: number, whole: boolean): boolean {
    const { canvas } = this;
    const g = canvas.getContext("2d");
    if (!g) return false;
    const { w, h } = s.shape;
    const { stars, soft } = this.sky(s, dpr, whole);
    if (canvas.width !== stars.width || canvas.height !== stars.height) {
      canvas.width = stars.width;
      canvas.height = stars.height;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(stars, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let o = 0; o < s.near.length; o += STRIDE) if (s.near[o + 3] === MINE) this.star(g, s.near[o]!, s.near[o + 1]!, s.near[o + 2]!, GOLDEN, 1);
    this.hush(g, s, w, h, 3, 1);

    const { orb, palette } = s;
    // Behind the stars, and never cut out sharply: it only dims round the words, and the moonlight not at all.
    g.globalCompositeOperation = "destination-over";
    if (soft) {
      const calm = sheet(soft.width, soft.height);
      const m = calm.getContext("2d");
      if (m) {
        m.drawImage(soft, 0, 0);
        m.scale(soft.width / w, soft.height / h);
        this.hush(m, s, w, h, 16, 0.55);
        g.drawImage(calm, 0, 0, w, h);
      }
    }
    if (orb && !orb.sun) this.halo(g, orb.x, orb.y, 380, palette.haze, 0.4 * palette.glow * (0.4 + 0.6 * orb.lit));
    g.globalCompositeOperation = "source-over";
    if (orb?.sun) {
      this.halo(g, orb.x, orb.y, 280, [255, 240, 200], 0.75 * orb.show);
      for (let i = 0; i < 2; i++) this.halo(g, orb.x, orb.y, 75, [255, 252, 238], orb.show);
    } else if (orb && s.moon && orb.show > 0) {
      this.halo(g, orb.x, orb.y, 150, palette.moon, 0.5 * orb.show * orb.lit * Math.max(palette.glow, 0.25));
      const side = (s.moon.canvas.width / (s.moon.canvas.width - 4)) * orb.r * 2;
      g.globalAlpha = orb.show;
      g.drawImage(s.moon.canvas, orb.x - side / 2, orb.y - side / 2, side, side);
      g.globalAlpha = 1;
    }
    return true;
  }

  private readonly halos = new Map<string, HTMLCanvasElement>();
  /** A round glow, painted small once for each colour and only drawn larger after that. */
  private halo(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: Rgb, alpha: number) {
    if (alpha <= 0.002) return;
    const name = css(color);
    let small = this.halos.get(name);
    if (!small) {
      small = sheet(128, 128);
      const m = small.getContext("2d");
      if (m) glow(m, 64, 64, 64, color, 1);
      this.halos.set(name, small);
    }
    g.globalAlpha = Math.min(1, alpha);
    g.drawImage(small, x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }

  /** The words' places, taken out of what is painted: a small picture drawn large, so the smaller it is the softer its edge. */
  private hush(g: CanvasRenderingContext2D, s: SkyScene, w: number, h: number, scale: number, much: number) {
    if (!s.boxes.length) return;
    const small = sheet(w / scale, h / scale);
    const m = small.getContext("2d");
    if (!m) return;
    m.scale(small.width / w, small.height / h);
    if (scale < 8) {
      m.fillStyle = "rgba(0,0,0,0.42)";
      for (const reach of [QUIET_EDGE * 0.8, QUIET_EDGE * 0.4]) for (const b of s.boxes) this.round(m, b, QUIET_PAD + reach);
    }
    m.fillStyle = "#000";
    for (const b of s.boxes) this.round(m, b, QUIET_PAD);
    const before = g.globalCompositeOperation;
    g.globalCompositeOperation = "destination-out";
    g.globalAlpha = much;
    g.drawImage(small, 0, 0, w, h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = before;
  }

  private round(g: CanvasRenderingContext2D, b: SkyScene["boxes"][number], grow: number) {
    g.beginPath();
    g.roundRect(b.x - b.hw - grow, b.y - b.hh - grow, (b.hw + grow) * 2, (b.hh + grow) * 2, b.round + grow);
    g.fill();
  }

  private star(g: CanvasRenderingContext2D, x: number, y: number, size: number, color: Rgb, light: number) {
    g.fillStyle = css(color);
    g.globalAlpha = Math.min(1, light * 0.85);
    g.beginPath();
    g.arc(x, y, size >= 1 ? size * 0.9 : Math.max(0.5, size * 0.8), 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    if (size >= 1) glow(g, x, y, size * 5, color, light * 0.4);
  }

  private sky(s: SkyScene, dpr: number, whole: boolean) {
    const { palette, orb, shape, map } = s;
    // Never the Moon's place: it moves as the page scrolls, and thousands of stars would be painted again at every step.
    const key = [map, palette, dpr, whole];
    if (this.kept && this.kept.key.every((k, i) => k === key[i])) return this.kept;
    const { w, h } = shape;
    const canvas = sheet(w * dpr, h * dpr);
    this.kept = { stars: canvas, soft: whole && (palette.milky || palette.clouds) ? this.soft(s) : null, key };
    const g = canvas.getContext("2d");
    if (!g) return this.kept;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < map.length / STRIDE; i++) {
      const o = i * STRIDE;
      let light = map[o + 7]!;
      if (light < (whole ? 0.1 : GLIMPSE)) continue;
      const [x, y] = starAt(map, i, shape, s.t);
      if (x < -12 || y < -12 || x > w + 12 || y > h + 12) continue;
      if (orb && !orb.sun) light *= 1 - orb.show * orb.lit * (1 - smooth(orb.r * 1.02, orb.r * 3.4, Math.hypot(x - orb.x, y - orb.y)));
      if (light < 0.03) continue;
      const size = map[o + 2]!;
      const color = palette.plain ? PLAIN : starTint(map[o + 6]!);
      if (map[o + 3] === DUST) glow(g, x, y, size / 2, color, light * 0.7);
      else this.star(g, x, y, size, color, light);
    }
    return this.kept;
  }

  /** The Milky Way's light and the mist, coarse and still. By day, a few clouds. */
  private soft(s: SkyScene): HTMLCanvasElement | null {
    const { shape, palette } = s;
    const canvas = sheet(shape.w / COARSE, shape.h / COARSE);
    const g = canvas.getContext("2d");
    if (!g) return null;
    const image = g.createImageData(canvas.width, canvas.height);
    const day = palette.kind === "day";
    for (let j = 0, o = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++, o += 4) {
      const [x, y] = [i * COARSE, j * COARSE];
      const v = y / shape.h;
      let color = palette.mist;
      let a: number;
      if (day) a = smooth(0.52, 0.74, fbm(x * 0.007 + 3, y * 0.013 + 3, 5)) * smooth(1, 0.5, v) * 0.85;
      else {
        const off = (Math.hypot(x - shape.pole[0], y - shape.pole[1]) - shape.arch) / shape.breadth;
        const light = Math.exp(-off * off * 1.5) * smooth(0.28, 0.72, fbm(x * 0.011, y * 0.011, 5)) * palette.milky;
        const mist = smooth(0.4, 0.8, fbm(x * 0.004 + 9, y * 0.011 + 9, 4)) * lerp(0.2, 1, smooth(0.2, 0.7, v)) * palette.clouds;
        a = light * 0.3 + mist * 0.13;
        color = mixRgb(palette.mist, palette.core, a ? (light * 0.3) / a : 0);
      }
      image.data[o] = color[0];
      image.data[o + 1] = color[1];
      image.data[o + 2] = color[2];
      image.data[o + 3] = a * 255;
    }
    g.putImageData(image, 0, 0);
    return canvas;
  }
}
