/**
 * The date palm of «الحديقة الحيّة», painted once in full detail and then only
 * moved by GardenEngine: a curved trunk with the criss-cross leaf bases of a
 * real date palm, pinnate fronds of tapered leaflets, darker at the base, and
 * hanging bunches of dates. Painted in daylight, lit from the upper left;
 * gardenTrees.ts puts it under the light of the hour.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D, type Picture } from "@/components/ufuq/garden/canvasKit";

export type SpriteMode = "day" | "night";

export type Sprite = { canvas: Picture; w: number; h: number; ax: number; ay: number };

function sprite(w: number, h: number, dpr: number, ax: number, ay: number, paint: (g: Ctx2D) => void): Sprite | null {
  const canvas = newCanvas(Math.ceil(w * dpr), Math.ceil(h * dpr));
  const g = context2d(canvas);
  if (!g) return null;
  g.scale(dpr, dpr);
  g.lineCap = "round";
  g.lineJoin = "round";
  paint(g);
  return { canvas, w, h, ax, ay };
}

/**
 * Flatten several sprites that share one anchor into a single image, cut to
 * what is actually painted, so it costs one small draw a frame instead of
 * several large ones.
 */
export function composeSprites(layers: Array<Sprite | null>, dpr: number): Sprite | null {
  const first = layers.find((l): l is Sprite => Boolean(l));
  if (!first) return null;
  const full = newCanvas(first.canvas.width, first.canvas.height);
  const g = context2d(full, { willReadFrequently: true });
  if (!g) return first;
  for (const l of layers) if (l) g.drawImage(l.canvas, 0, 0);
  let x0 = full.width;
  let y0 = full.height;
  let x1 = 0;
  let y1 = 0;
  try {
    const px = g.getImageData(0, 0, full.width, full.height).data;
    for (let y = 0; y < full.height; y++) {
      for (let x = 0; x < full.width; x++) {
        if (px[(y * full.width + x) * 4 + 3]! > 2) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
  } catch {
    return { canvas: full, w: first.w, h: first.h, ax: first.ax, ay: first.ay };
  }
  if (x1 < x0 || y1 < y0) return null;
  const cut = newCanvas(x1 - x0 + 1, y1 - y0 + 1);
  context2d(cut)?.drawImage(full, -x0, -y0);
  return { canvas: cut, w: cut.width / dpr, h: cut.height / dpr, ax: first.ax - x0 / dpr, ay: first.ay - y0 / dpr };
}

/** Mix two #rrggbb colours (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const p = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  const k = Math.max(0, Math.min(1, t));
  const ch = (i: number) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k).toString(16).padStart(2, "0");
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}

type Foliage = { dark: string; mid: string; light: string; rim: string };

export const FOLIAGE: Record<SpriteMode, Foliage> = {
  day: { dark: "#1f4a24", mid: "#3c7a35", light: "#8cbf55", rim: "#d8f0a0" },
  night: { dark: "#06120c", mid: "#10281c", light: "#23463a", rim: "#7f9fc0" },
};

// ───────────────────────── Date palm ─────────────────────────

/** One frond, drawn from its base at (0, h·0.25) out to the right, drooping. */
/** An old frond, dried to straw and hanging under the crown. */
const DRY: Record<SpriteMode, Foliage> = {
  day: { dark: "#5a4426", mid: "#9a7a48", light: "#c9a86a", rim: "#f0dca8" },
  night: { dark: "#141210", mid: "#2a2620", light: "#3e3a32", rim: "#7f8aa0" },
};

export function paintFrond(len: number, mode: SpriteMode, dpr: number, seed: number, shade = 0, dry = false): Sprite | null {
  const h = len * 0.62;
  const rnd = seededRandom(seed);
  const f = (dry ? DRY : FOLIAGE)[mode];
  const dark = mix(f.dark, "#000000", shade * 0.5);
  const mid = mix(f.mid, f.dark, shade);
  const tip = mix(f.light, f.mid, shade * 0.8);
  return sprite(len + 8, h, dpr, 4, h * 0.25, (g) => {
    g.translate(4, 0);
    const p0 = { x: 0, y: h * 0.25 };
    const droop = 0.42 + rnd() * 0.18;
    const p1 = { x: len * 0.5, y: h * 0.08 };
    const p2 = { x: len, y: h * droop + h * 0.2 };
    const at = (t: number) => ({
      x: (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x,
      y: (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y,
    });
    const tangent = (t: number) => Math.atan2(
      2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
      2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    );
    // Leaflets: pairs along the rachis, longest in the middle, angled forward.
    const pairs = 46;
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 2; i < pairs; i++) {
        const t = i / pairs;
        const p = at(t);
        const a = tangent(t);
        const L = len * 0.24 * Math.pow(Math.sin(Math.PI * Math.min(0.98, t * 0.92 + 0.06)), 0.65) * (0.85 + rnd() * 0.3);
        const spread = (0.95 - t * 0.45) * side + (rnd() - 0.5) * 0.12;
        // Upper leaflets catch the light; lower ones hang in shade.
        const lit = side < 0 ? 1 : 0.55;
        const ang = a + spread + (side > 0 ? 0.25 : 0) * t;
        const tx = p.x + Math.cos(ang) * L;
        const ty = p.y + Math.sin(ang) * L + L * 0.18;
        const nx = Math.cos(ang + Math.PI / 2);
        const ny = Math.sin(ang + Math.PI / 2);
        const wB = len * 0.011 * (1 - t * 0.5);
        const grad = g.createLinearGradient(p.x, p.y, tx, ty);
        grad.addColorStop(0, dark);
        grad.addColorStop(0.45, mix(mid, tip, 0.25 * lit));
        grad.addColorStop(1, mix(tip, mid, 1 - lit));
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(p.x + nx * wB, p.y + ny * wB);
        g.quadraticCurveTo((p.x + tx) / 2 + nx * wB * 1.6, (p.y + ty) / 2 + ny * wB * 1.6 + L * 0.06, tx, ty);
        g.quadraticCurveTo((p.x + tx) / 2 - nx * wB * 0.4, (p.y + ty) / 2 - ny * wB * 0.4 + L * 0.06, p.x - nx * wB, p.y - ny * wB);
        g.closePath();
        g.fill();
        // A midrib catches the light on the upper leaflets.
        if (side < 0 && i % 2 === 0) {
          g.strokeStyle = mode === "night" ? "rgba(140,170,210,0.18)" : "rgba(230,250,190,0.22)";
          g.lineWidth = 0.6;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x + (tx - p.x) * 0.8, p.y + (ty - p.y) * 0.8);
          g.stroke();
        }
      }
    }
    // The rachis: thick at the base, tapering out.
    for (let i = 0; i < 24; i++) {
      const t0 = i / 24;
      const t1 = (i + 1) / 24;
      const a = at(t0);
      const b = at(t1);
      g.strokeStyle = mix(mode === "night" ? "#141a14" : "#5e6a30", dark, 0.25 + t0 * 0.6);
      g.lineWidth = Math.max(0.5, len * 0.014 * (1 - t0 * 0.85));
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
  });
}

/** The trunk of a date palm: curved, tapering, with its criss-cross leaf bases. */
export function paintPalmTrunk(height: number, lean: number, mode: SpriteMode, dpr: number): Sprite | null {
  const w = height * 0.32;
  const night = mode === "night";
  return sprite(w, height + 10, dpr, w * 0.3, height + 6, (g) => {
    const baseX = w * 0.3;
    const topX = baseX + lean * height;
    const ctrlX = baseX + lean * height * 0.15;
    const at = (t: number) => ({
      x: (1 - t) * (1 - t) * baseX + 2 * (1 - t) * t * ctrlX + t * t * topX,
      y: height + 6 - t * height,
    });
    // Wider where it roots, as a real palm is.
    const width = (t: number) => height * (0.068 - t * 0.026 + 0.03 * Math.exp(-t * 22));
    // Silhouette path.
    const left: Array<{ x: number; y: number }> = [];
    const right: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const p = at(t);
      const ww = width(t) * (1 + Math.sin(t * 60) * 0.03);
      left.push({ x: p.x - ww / 2, y: p.y });
      right.push({ x: p.x + ww / 2, y: p.y });
    }
    g.beginPath();
    for (const p of left) g.lineTo(p.x, p.y);
    for (const p of [...right].reverse()) g.lineTo(p.x, p.y);
    g.closePath();
    // Lit on the left, in shade on the right.
    const body = g.createLinearGradient(baseX - width(0.3) / 2, 0, baseX + width(0.3) / 2, 0);
    body.addColorStop(0, night ? "#3a3c44" : "#b3946a");
    body.addColorStop(0.35, night ? "#24262c" : "#8a6c48");
    body.addColorStop(1, night ? "#0b0c10" : "#4a3624");
    g.fillStyle = body;
    g.fill();
    g.save();
    g.clip();
    // Leaf bases: rows of overlapping chevrons, alternating.
    const rnd = seededRandom(11);
    for (let i = 0; i < 70; i++) {
      const t = i / 70;
      const p = at(t);
      const ww = width(t);
      const row = ww * 0.42;
      for (let k = -2; k <= 2; k++) {
        const cx = p.x + (k + (i % 2) * 0.5) * row;
        const lightness = 0.5 - (cx - p.x) / ww; // left lit
        g.fillStyle = night
          ? `rgba(${120 + lightness * 50},${125 + lightness * 50},${140 + lightness * 50},${0.1 + rnd() * 0.08})`
          : `rgba(${210 + lightness * 30},${170 + lightness * 30},${110 + lightness * 20},${0.16 + rnd() * 0.1})`;
        g.beginPath();
        g.moveTo(cx - row * 0.55, p.y);
        g.lineTo(cx, p.y - row * 0.7);
        g.lineTo(cx + row * 0.55, p.y);
        g.lineTo(cx, p.y - row * 0.25);
        g.closePath();
        g.fill();
        g.strokeStyle = night ? "rgba(0,0,0,0.45)" : "rgba(50,30,15,0.38)";
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(cx - row * 0.55, p.y);
        g.lineTo(cx, p.y - row * 0.25);
        g.lineTo(cx + row * 0.55, p.y);
        g.stroke();
      }
    }
    g.restore();
    // Moonlight or sunlight along the lit edge.
    g.strokeStyle = night ? "rgba(150,175,215,0.35)" : "rgba(255,235,190,0.3)";
    g.lineWidth = 1.2;
    g.beginPath();
    left.forEach((p, i) => (i ? g.lineTo(p.x + 0.8, p.y) : g.moveTo(p.x + 0.8, p.y)));
    g.stroke();
  });
}

/** A bunch of dates hanging under the crown. */
export function paintDates(size: number, mode: SpriteMode, dpr: number, seed: number): Sprite | null {
  const rnd = seededRandom(seed);
  const night = mode === "night";
  return sprite(size, size * 1.3, dpr, size / 2, 2, (g) => {
    // Strands.
    g.strokeStyle = night ? "#3a2c18" : "#c99a3a";
    g.lineWidth = 0.9;
    const tips: Array<[number, number]> = [];
    for (let i = 0; i < 9; i++) {
      const x1 = size / 2 + (rnd() - 0.5) * size * 0.8;
      const y1 = size * (0.55 + rnd() * 0.65);
      g.beginPath();
      g.moveTo(size / 2, 2);
      g.quadraticCurveTo(size / 2 + (x1 - size / 2) * 0.3, y1 * 0.45, x1, y1);
      g.stroke();
      tips.push([x1, y1]);
    }
    // Dates along the strands, each with light on its upper left.
    for (const [tx, ty] of tips) {
      for (let k = 0; k < 7; k++) {
        const s = 0.35 + k * 0.1;
        const x = size / 2 + (tx - size / 2) * s + (rnd() - 0.5) * 3;
        const y = 2 + (ty - 2) * s + (rnd() - 0.5) * 3;
        const rx = size * 0.045;
        const ry = size * 0.07;
        const grad = g.createRadialGradient(x - rx * 0.4, y - ry * 0.4, 0.5, x, y, ry);
        if (night) {
          grad.addColorStop(0, "#5a3a20");
          grad.addColorStop(1, "#1e1208");
        } else {
          grad.addColorStop(0, "#f2a24a");
          grad.addColorStop(0.55, "#c4621e");
          grad.addColorStop(1, "#6e2a0c");
        }
        g.fillStyle = grad;
        g.beginPath();
        g.ellipse(x, y, rx, ry, (rnd() - 0.5) * 0.6, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

// ───────────────────────── Flowers: modelled in flowerModel.ts ─────────────────────────

export type FlowerKind = "rose" | "tulip" | "daisy" | "lavender" | "poppy" | "jasmine";
