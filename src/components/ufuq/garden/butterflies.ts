/**
 * The butterflies: five kinds, each with its own wings, painted once. They
 * flutter and glide from flower to flower, sometimes only to look, and rest with
 * slow wings. Each wing turns about the body in three dimensions, the hind pair a
 * little after the fore pair, and darkens as it turns from the light.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { clamp, css, hex, lerp, mixRgb, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { Meadow, Plant } from "@/components/ufuq/garden/meadow";

type Kind = { near: Rgb; far: Rgb; edge: Rgb; veins: number; tail: boolean; mark: "spots" | "bands" | "eyes" | "tips" | "none"; spot: Rgb; size: number };
export const KINDS: Kind[] = [
  // The orange one with black veins, the yellow one with tails, the blue, the white, and the one with eyes on its wings.
  { near: hex("#c4561a"), far: hex("#f4932e"), edge: hex("#1d1512"), veins: 0.95, tail: false, mark: "spots", spot: [255, 246, 230], size: 1.06 },
  { near: hex("#e9b93c"), far: hex("#fbe07c"), edge: hex("#201a14"), veins: 0.5, tail: true, mark: "bands", spot: [92, 132, 214], size: 1.18 },
  { near: hex("#3a63c4"), far: hex("#8bb8f6"), edge: hex("#1a2146"), veins: 0.34, tail: false, mark: "none", spot: [236, 244, 255], size: 0.82 },
  { near: hex("#e6e8dc"), far: hex("#fffef6"), edge: hex("#4c4a46"), veins: 0.22, tail: false, mark: "tips", spot: [60, 58, 54], size: 0.92 },
  { near: hex("#7c2c1a"), far: hex("#c8552e"), edge: hex("#241612"), veins: 0.3, tail: false, mark: "eyes", spot: [120, 160, 222], size: 1 },
];
/** One wing's square on the sheet. The body is at its left edge, halfway down. */
const CELL = 72;
/** A wing's length near the eye. */
const LONG = 14.6;

type Butterfly = {
  kind: number;
  x: number;
  y: number;
  from: { x: number; y: number };
  to: Plant | null;
  /** Where it goes when only to look: no flower. */
  air: { x: number; y: number } | null;
  u: number;
  long: number;
  rest: number;
  ph: number;
  turn: number;
  k: number;
  px: number;
};

/** How far the wings are raised, in turns of the shoulder: quick beats, then a glide on wings held a little up. */
export function wingLift(t: number, ph: number): number {
  const beating = smooth(-0.35, 0.05, Math.sin(t * 1.7 + ph) + 0.35 * Math.sin(t * 0.63 + ph * 2));
  return lerp(0.3, 0.42 + 0.92 * Math.sin(t * 25 + ph * 7), beating);
}

export class Butterflies {
  private all: Butterfly[] = [];
  private sheet: AnyCanvas | null = null;
  private w = 0;
  private groundY = 0;
  private groundH = 1;

  constructor(private readonly meadow: Meadow) {}

  arrange(w: number, groundY: number, groundH: number) {
    Object.assign(this, { w, groundY, groundH });
    const rnd = seededRandom(271);
    const many = w < 700 ? 6 : 9;
    this.all = Array.from({ length: many }, (_, i) => {
      const x = rnd() * w;
      return { kind: i % KINDS.length, x, y: groundY - 40 - rnd() * 90, from: { x, y: groundY }, to: null, air: null, u: 1, long: 1, rest: rnd() * 4, ph: rnd() * 10, turn: 0, k: 1, px: x };
    });
  }

  /** A flower open enough to land on, that no other has chosen. */
  private flowerFor(b: Butterfly): Plant | null {
    const free = this.meadow.plants.filter((p) => p.age === null && p.fade > 0.9 && p.plan.kind !== "jasmine" && !this.all.some((o) => o.to === p));
    if (!free.length) return null;
    // The next one is near, more often than not.
    const near = free.sort((p, q) => Math.abs(p.tx - b.x) - Math.abs(q.tx - b.x)).slice(0, 10);
    return near[Math.floor(Math.random() * near.length)];
  }

  private setOff(b: Butterfly, live: boolean): boolean {
    b.from = { x: b.x, y: b.y };
    // Now and then it only looks round, and comes down later.
    if (live && !b.air && Math.random() < 0.42) {
      b.to = null;
      b.air = { x: clamp(b.x + (Math.random() - 0.5) * 240, 16, this.w - 16), y: this.groundY - 24 - Math.random() * 130 };
    } else {
      b.air = null;
      b.to = this.flowerFor(b);
      if (!b.to) return false;
    }
    const end = b.to ? { x: b.to.tx, y: b.to.ty } : b.air!;
    b.long = clamp(Math.hypot(end.x - b.x, end.y - b.y) / 44, 1.5, 7);
    b.u = live ? 0 : 1;
    b.rest = b.to ? 4 + Math.random() * 7 : 0;
    return true;
  }

  draw(g: Ctx2D, t: number, dt: number, live: boolean, few: boolean) {
    this.sheet ??= paintWings();
    if (!this.sheet) return;
    for (const b of few ? this.all.slice(0, 2) : this.all) {
      if (b.to && !this.meadow.plants.includes(b.to)) {
        b.to = null;
        b.u = 1;
        b.rest = 0;
      }
      if ((!b.to && !b.air) || (b.u >= 1 && (b.rest -= dt) <= 0)) if (!this.setOff(b, live)) continue;
      const end = b.to ? { x: b.to.tx, y: b.to.ty - b.to.size * 0.24 } : b.air!;
      let lift: number;
      let late: number;
      let turn: number;
      if (b.u < 1) {
        b.u = Math.min(1, b.u + dt / b.long);
        const e = smooth(0, 1, b.u);
        const air = Math.sin(Math.PI * b.u) ** 0.8;
        lift = wingLift(t, b.ph);
        late = wingLift(t - 0.022, b.ph);
        b.x = lerp(b.from.x, end.x, e) + (Math.sin(t * 2.1 + b.ph) * 11 + Math.sin(t * 5.3 + b.ph * 3) * 3) * air;
        // Every beat throws it up a little.
        b.y = lerp(b.from.y, end.y, e) - air * (b.to ? 20 + 8 * b.long : 10) + (Math.sin(t * 3.3 + b.ph) * 6 - lift * 2.2) * air;
        turn = clamp((b.x - b.px) / Math.max(dt, 0.02) / 60, -1, 1) * 0.95;
      } else {
        b.x = end.x;
        b.y = end.y;
        // Slowly open, slowly closed, now and then quite still.
        lift = lerp(0.16, 1.26, smooth(-0.5, 0.9, Math.sin(t * 1.05 + b.ph) * Math.max(0.25, Math.sin(t * 0.23 + b.ph))));
        late = lift * 0.94;
        turn = (b.to?.s ?? 0) * 0.2 + Math.sin(b.ph * 5) * 0.5;
      }
      b.px = b.x;
      b.turn = live ? lerp(b.turn, turn, Math.min(1, dt * 5)) : turn;
      const depth = b.to ? clamp((b.to.y - this.groundY) / this.groundH) : 0.25;
      b.k = lerp(b.k, 0.66 + 0.55 * depth, live ? Math.min(1, dt * 1.5) : 1);
      this.drawOne(g, b, lift, late);
    }
    g.globalAlpha = 1;
  }

  private drawOne(g: Ctx2D, b: Butterfly, lift: number, late: number) {
    const kind = KINDS[b.kind];
    const size = LONG * b.k * kind.size;
    g.save();
    g.translate(b.x, b.y);
    g.rotate(b.turn);
    // Seen from behind and a little above.
    g.scale(1, 0.86);
    const wing = (hind: boolean, side: number, a: number) => {
      const out = Math.cos(a);
      const up = -Math.sin(a) * 0.72;
      g.save();
      g.transform(side * out, up, 0, 1, 0, 0);
      const row = b.kind * CELL;
      g.drawImage(this.sheet as CanvasImageSource, (hind ? CELL : 0) + 1, row + 1, CELL - 2, CELL - 2, 0, -size / 2, size, size);
      // Turned from the light, it darkens.
      const shade = clamp(Math.abs(Math.sin(a)) * 0.5 - 0.06 + (side > 0 ? 0.08 : 0));
      if (shade > 0.03) {
        g.globalAlpha = shade;
        g.drawImage(this.sheet as CanvasImageSource, (hind ? 3 : 2) * CELL + 1, row + 1, CELL - 2, CELL - 2, 0, -size / 2, size, size);
        g.globalAlpha = 1;
      }
      g.restore();
    };
    for (const side of [1, -1]) wing(true, side, late * 0.92);
    for (const side of [1, -1]) wing(false, side, lift);
    const k = size / 13.5;
    g.fillStyle = "#241b14";
    g.beginPath();
    g.ellipse(0, 1.5 * k, 0.62 * k, 2.9 * k, 0, 0, TAU);
    g.ellipse(0, -1.5 * k, 0.85 * k, 1.3 * k, 0, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(36,27,20,0.9)";
    g.lineWidth = 0.32 * k;
    g.beginPath();
    for (const side of [-1, 1]) {
      g.moveTo(side * 0.3 * k, -2.5 * k);
      g.quadraticCurveTo(side * 0.7 * k, -4 * k, side * 1.8 * k, -5 * k);
    }
    g.stroke();
    g.restore();
  }
}

/** The outlines of the right pair, the body at (0, 0.5) of a square: a pointed fore wing, a rounded hind wing. */
const FORE: Array<[number, number]> = [[0, 0.46], [0.1, 0.27], [0.45, 0.02], [0.82, -0.02], [0.96, 0.05], [1, 0.16], [0.93, 0.32], [0.86, 0.45], [0.62, 0.55], [0.3, 0.56], [0, 0.53]];
const HIND: Array<[number, number]> = [[0, 0.5], [0.3, 0.44], [0.62, 0.46], [0.8, 0.56], [0.84, 0.72], [0.74, 0.87], [0.56, 0.95], [0.38, 0.97], [0.2, 0.88], [0.07, 0.72], [0, 0.56]];
const TAILED: Array<[number, number]> = [[0, 0.5], [0.3, 0.44], [0.62, 0.46], [0.78, 0.56], [0.8, 0.7], [0.7, 0.8], [0.62, 0.84], [0.6, 0.99], [0.51, 0.99], [0.48, 0.86], [0.3, 0.88], [0.09, 0.72], [0, 0.56]];

function outline(g: Ctx2D, points: Array<[number, number]>, k = 1) {
  // Smooth through the points; `k` < 1 draws it smaller, held at the shoulder.
  const p = points.map(([x, y]) => [x * k * CELL, (0.5 + (y - 0.5) * k) * CELL]);
  g.beginPath();
  g.moveTo((p[0][0] + p[p.length - 1][0]) / 2, (p[0][1] + p[p.length - 1][1]) / 2);
  p.forEach(([x, y], i) => {
    const [nx, ny] = p[(i + 1) % p.length];
    g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  });
  g.closePath();
}

/** Every kind on one sheet: fore wing, hind wing, and the shadow of each. */
export function paintWings(): AnyCanvas | null {
  const canvas = newCanvas(CELL * 4, CELL * KINDS.length);
  const g = context2d(canvas);
  if (!g) return null;
  g.lineCap = "round";
  KINDS.forEach((kind, row) => {
    for (const hind of [false, true]) {
      const points = hind ? (kind.tail ? TAILED : HIND) : FORE;
      const rnd = seededRandom(row * 9 + (hind ? 1 : 0));
      g.save();
      g.translate((hind ? 3 : 2) * CELL, row * CELL);
      g.fillStyle = "#0c0a10";
      outline(g, points, 0.98);
      g.fill();
      g.restore();
      g.save();
      g.translate(hind ? CELL : 0, row * CELL);
      g.fillStyle = css(kind.edge);
      outline(g, points, 0.98);
      g.fill();
      g.clip();
      const fill = g.createRadialGradient(0, CELL * 0.5, 2, 0, CELL * 0.5, CELL);
      fill.addColorStop(0, css(mixRgb(kind.near, kind.edge, 0.45)));
      fill.addColorStop(0.22, css(kind.near));
      fill.addColorStop(0.75, css(kind.far));
      fill.addColorStop(1, css(mixRgb(kind.far, kind.near, 0.35)));
      g.fillStyle = fill;
      outline(g, points, kind.mark === "tips" ? 0.97 : kind.mark === "none" ? 0.9 : 0.86);
      g.fill();
      const at = (a: number, r: number): [number, number] => [Math.cos(a) * r * CELL, (0.5 + Math.sin(a) * r) * CELL];
      const [from, to] = hind ? [0.02, 1.35] : [-0.92, 0.05];
      // Veins run out from the shoulder and part once.
      g.strokeStyle = css(kind.edge, kind.veins);
      for (let i = 0; i < 6; i++) {
        const a = lerp(from, to, (i + 0.5) / 6);
        const [mx, my] = at(a * 0.92, 0.42);
        g.lineWidth = 1.5 * kind.veins + 0.4;
        g.beginPath();
        g.moveTo(1, CELL * 0.5);
        g.quadraticCurveTo(...at(a * 0.8, 0.25), mx, my);
        g.lineTo(...at(a + 0.05, 1.05));
        g.moveTo(mx, my);
        g.lineTo(...at(a - 0.1, 1.05));
        g.stroke();
      }
      if (kind.mark === "bands") {
        g.strokeStyle = css(kind.edge, 0.95);
        g.lineWidth = 5;
        for (const x of hind ? [0.7] : [0.36, 0.58, 0.78]) {
          g.beginPath();
          g.moveTo(...at(from - 0.1, x));
          g.quadraticCurveTo(...at((from + to) / 2, x * 1.04), ...at(lerp(from, to, hind ? 1 : 0.62), x * 0.95));
          g.stroke();
        }
      }
      if (kind.mark === "tips" && !hind) {
        g.fillStyle = css(kind.spot, 0.9);
        g.beginPath();
        g.ellipse(CELL * 0.95, CELL * 0.03, CELL * 0.24, CELL * 0.15, 0.7, 0, TAU);
        g.fill();
        g.beginPath();
        g.arc(CELL * 0.56, CELL * 0.33, CELL * 0.05, 0, TAU);
        g.fill();
      }
      if (kind.mark === "eyes") {
        const [x, y] = hind ? [0.55, 0.72] : [0.76, 0.17];
        for (const [r, c] of [[0.17, [236, 196, 110]], [0.125, kind.edge], [0.08, kind.spot], [0.028, [250, 250, 255]]] as Array<[number, Rgb]>) {
          g.fillStyle = css(c, 0.96);
          g.beginPath();
          g.ellipse(x * CELL, y * CELL, r * CELL, r * CELL * 0.92, 0, 0, TAU);
          g.fill();
        }
      }
      if (kind.mark === "spots" || kind.mark === "bands" || kind.mark === "eyes") {
        // Pale spots along the dark edge.
        g.fillStyle = css(kind.mark === "eyes" ? [226, 186, 140] : kind.mark === "bands" ? (hind ? kind.spot : mixRgb(kind.far, [255, 255, 255], 0.2)) : kind.spot, 0.95);
        for (const k of kind.mark === "spots" ? [0.92, 0.85] : [0.9]) {
          points.slice(3, -3).forEach(([px, py], i) => {
            for (const s of [0, 0.5]) {
              const [nx, ny] = points[i + 4];
              const x = lerp(px, nx, s) * k;
              const y = 0.5 + (lerp(py, ny, s) - 0.5) * k;
              g.beginPath();
              g.arc(x * CELL, y * CELL, CELL * (0.013 + rnd() * 0.007), 0, TAU);
              g.fill();
            }
          });
        }
      }
      // A sheen from the shoulder outward, and fine scales that break the colour.
      const sheen = g.createLinearGradient(0, 0, CELL, CELL);
      sheen.addColorStop(0, "rgba(255,255,255,0.22)");
      sheen.addColorStop(0.5, "rgba(255,255,255,0)");
      sheen.addColorStop(1, "rgba(0,0,0,0.16)");
      g.fillStyle = sheen;
      g.fillRect(0, 0, CELL, CELL);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
        g.fillRect(rnd() * CELL, rnd() * CELL, 1.4, 1);
      }
      g.restore();
    }
  });
  return canvas;
}
