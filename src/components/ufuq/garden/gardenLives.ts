/**
 * The small lives of the garden: fireflies that flash and fade as each likes,
 * butterflies that go from flower to flower (butterflies.ts), a loose flock that flaps and glides, blossom petals that turn in the air and settle
 * in the grass, and pollen in the sunlight. Quiet, and few.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { css, lerp, mixRgb, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { Brush } from "@/components/ufuq/garden/chip/Brush";
import { dot, onChip, type Pen } from "@/components/ufuq/garden/pen";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import { Butterflies } from "@/components/ufuq/garden/butterflies";
import type { Meadow } from "@/components/ufuq/garden/meadow";

type Firefly = { x: number; y: number; ph: number; sp: number; rx: number; ry: number; every: number; at: number; size: number };
type Petal = { x: number; y: number; fall: number; ph: number; turn: number; s: number; color: Rgb; land: number; lain: number };
type Mote = { x: number; y: number; ph: number; sp: number; r: number };
type Flock = { at: number; y: number; dir: 1 | -1; birds: Array<{ x: number; y: number; ph: number; k: number }> };

const BLOSSOM: Rgb[] = [[232, 69, 42], [255, 122, 80], [240, 90, 58], [255, 160, 122]];
const POLLEN: Rgb = [255, 246, 216];
/** Seconds a firefly's light takes to come, and to leave. */
const FLASH = 0.16;
const FADE = 1.5;

/** A firefly's light, `u` seconds after it began to shine: quick to come, slow to go. */
export function fireflyLight(u: number): number {
  if (u < 0 || u > FLASH + FADE) return 0;
  return u < FLASH ? smooth(0, FLASH, u) : (1 - (u - FLASH) / FADE) ** 2;
}

/** A bird's wings: a few beats, then a glide on still wings. */
export function wingBeat(age: number, ph: number): number {
  const beating = smooth(-0.15, 0.25, Math.sin(age * 1.15 + ph));
  return lerp(0.35, Math.sin(age * 11 + ph * 5), beating);
}

function petalShape(g: Ctx2D, s: number, colour: string) {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(-s, 0);
  g.bezierCurveTo(-s * 0.5, -s, s * 0.9, -s * 0.95, s, -s * 0.12);
  g.quadraticCurveTo(s * 0.72, 0, s, s * 0.16);
  g.bezierCurveTo(s * 0.9, s * 0.95, -s * 0.5, s, -s, 0);
  g.fill();
}
/** One petal, white, for the chip to lay down in any colour; with a little room round it. */
const PETAL_ROOM = 1.2;
function paintPetal(): AnyCanvas {
  const canvas = newCanvas(24, 24);
  const g = context2d(canvas);
  if (g) {
    g.translate(12, 12);
    petalShape(g, 12 / PETAL_ROOM, "#fff");
  }
  return canvas;
}

export class GardenLives {
  private w = 0;
  private h = 0;
  private groundY = 0;
  private groundH = 0;
  private fireflies: Firefly[] = [];
  private readonly butterflies: Butterflies;
  private petals: Petal[] = [];
  private motes: Mote[] = [];
  private flock: Flock | null = null;
  private nextFlock = 4;
  private glow: AnyCanvas | null = null;
  private petal: AnyCanvas | null = null;
  /** A slow phone keeps fewer of them. */
  few = false;

  constructor(private readonly meadow: Meadow) {
    this.butterflies = new Butterflies(meadow);
  }

  arrange(w: number, h: number, groundY: number, groundH: number) {
    Object.assign(this, { w, h, groundY, groundH });
    const rnd = seededRandom(271);
    this.fireflies = Array.from({ length: 22 }, () => ({
      x: rnd() * w,
      y: groundY + groundH * 0.45 - Math.pow(rnd(), 1.3) * h * 0.3,
      ph: rnd() * 100,
      sp: 0.12 + rnd() * 0.24,
      rx: 24 + rnd() * 56,
      ry: 8 + rnd() * 20,
      every: 3.4 + rnd() * 4.2,
      at: rnd() * 8,
      size: 5.5 + rnd() * 7,
    }));
    this.butterflies.arrange(w, groundY, groundH);
    this.petals = Array.from({ length: 7 }, () => this.newPetal(rnd, true));
    this.motes = Array.from({ length: 26 }, () => ({ x: rnd() * w, y: groundY * 0.25 + rnd() * h * 0.55, ph: rnd() * 100, sp: 0.2 + rnd() * 0.4, r: 0.6 + rnd() * 1.1 }));
    this.flock = null;
  }

  /** Behind the trees. */
  drawBehind(g: Pen, t: number, light: SceneLight, live: boolean) {
    if (live && light.dark < 0.7) this.drawFlock(g, t, light);
  }

  /** In front of the meadow. */
  draw(g: Pen, t: number, dt: number, light: SceneLight, blooms: number, live: boolean) {
    if (light.dark) this.drawFireflies(g, t, light, blooms);
    if (light.mode === "day") {
      this.drawPetals(g, t, dt, light);
      this.butterflies.draw(g, t, dt, live, this.few);
      this.drawMotes(g, t);
    }
  }

  // ───────────────────────── Fireflies ─────────────────────────

  /** Each has its own rhythm. It rises a little as it shines, and lights the grass beneath it. */
  private drawFireflies(g: Pen, t: number, light: SceneLight, blooms: number) {
    this.glow ??= this.paintGlow();
    const count = Math.round(Math.min(this.fireflies.length, 11 + blooms / 6) * light.dark * (this.few ? 0.5 : 1));
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < count; i++) {
      const f = this.fireflies[i];
      const u = (t + f.at) % f.every;
      const lit = fireflyLight(u);
      if (lit < 0.02) continue;
      const x = f.x + Math.sin(t * f.sp + f.ph) * f.rx + Math.sin(t * f.sp * 2.3 + f.ph) * 7;
      const rest = f.y + Math.cos(t * f.sp * 1.3 + f.ph) * f.ry;
      const y = rest - 13 * smooth(0, FLASH + FADE, u) - this.meadow.touchAt(x, rest, 60) * 34;
      const r = f.size * (0.75 + 0.35 * lit);
      g.globalAlpha = lit;
      g.drawImage(this.glow, x - r, y - r, r * 2, r * 2);
      // Its light on what stands under it.
      const ground = Math.max(this.groundY + 12, rest + 16);
      if (ground - y < 90) {
        g.globalAlpha = lit * 0.2 * (1 - (ground - y) / 90);
        g.drawImage(this.glow, x - r * 3, ground - r * 0.8, r * 6, r * 1.8);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }

  private paintGlow(): AnyCanvas {
    const canvas = newCanvas(48, 48);
    const g = context2d(canvas);
    if (g) {
      const fill = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      fill.addColorStop(0, "rgba(255,250,206,1)");
      fill.addColorStop(0.13, "rgba(246,250,170,0.95)");
      fill.addColorStop(0.32, "rgba(216,240,120,0.32)");
      fill.addColorStop(1, "rgba(190,230,110,0)");
      g.fillStyle = fill;
      g.fillRect(0, 0, 48, 48);
    }
    return canvas;
  }

  // ───────────────────────── Birds ─────────────────────────

  private drawFlock(g: Pen, t: number, light: SceneLight) {
    if (!this.flock) {
      if (t < this.nextFlock) return;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const birds = Array.from({ length: 5 + Math.floor(Math.random() * 3) }, (_, i) => ({ x: -i * 15 - Math.random() * 12, y: (Math.random() - 0.5) * 34 + (i % 2 ? -1 : 1) * i * 3, ph: i * 0.5 + Math.random() * 0.9, k: 0.8 + Math.random() * 0.4 }));
      this.flock = { at: t, y: this.groundY * (0.12 + Math.random() * 0.16), dir, birds };
    }
    const { at, y, dir, birds } = this.flock;
    const age = t - at;
    const gone = this.w + 170;
    if (age * 30 > gone) {
      this.flock = null;
      this.nextFlock = t + 22 + Math.random() * 22;
      return;
    }
    const colour = mixRgb(light.ridge[1], [24, 34, 62], 0.62);
    const c = onChip(g) ? null : (g as Ctx2D);
    if (c) {
      c.fillStyle = css(colour, 0.66);
      c.beginPath();
    }
    for (const b of birds) {
      const along = age * 30 + b.x + Math.sin(age * 0.5 + b.ph) * 7;
      const x = dir > 0 ? along - 20 : this.w + 20 - along;
      const beat = wingBeat(age, b.ph);
      const by = y + b.y - age * 1.6 + Math.sin(age * 0.8 + b.ph) * 5;
      const span = 5.4 * b.k;
      const lift = -beat * 3.1 * b.k;
      // Two wings as one thin shape, bent at the shoulder.
      if (!c) {
        const X = [-1, -0.7, -0.45, -0.22, 0, 0.22, 0.45, 0.7, 1];
        const up = X.map((u) => by + 0.75 * b.k * (1 - Math.abs(u)) + lift * Math.abs(u) - 1.05 * b.k * 2 * Math.abs(u) * (1 - Math.abs(u)));
        const [r, gr, bl, a] = (g as Brush).coloured(colour, 0.66);
        (g as Brush).ribbon(X.map((u) => x + u * span), up, (i) => 1.45 * b.k * (1 - Math.abs(X[i]!) ** 1.6), () => [r, gr, bl, a]);
        continue;
      }
      c.moveTo(x - span, by + lift);
      c.quadraticCurveTo(x - span * 0.45, by + lift * 0.5 - 1.7 * b.k, x, by);
      c.quadraticCurveTo(x + span * 0.45, by + lift * 0.5 - 1.7 * b.k, x + span, by + lift);
      c.quadraticCurveTo(x + span * 0.45, by + lift * 0.5 - 0.4 * b.k, x, by + 1.5 * b.k);
      c.quadraticCurveTo(x - span * 0.45, by + lift * 0.5 - 0.4 * b.k, x - span, by + lift);
    }
    c?.fill();
  }

  // ───────────────────────── Petals and pollen ─────────────────────────

  /** `anywhere`: already on its way, for the first picture. */
  private newPetal(rnd: () => number = Math.random, anywhere = false): Petal {
    const from = this.groundY - this.h * 0.24 + rnd() * 50;
    const land = this.groundY + this.groundH * (0.06 + rnd() * 0.5);
    return {
      x: this.w * 0.76 + (rnd() - 0.5) * 120 - (anywhere ? rnd() * 90 : 0),
      y: anywhere ? lerp(from, land, rnd()) : from,
      fall: 13 + rnd() * 11,
      ph: rnd() * TAU,
      turn: 1.1 + rnd() * 1.3,
      s: 1.9 + rnd() * 1.3,
      color: BLOSSOM[Math.floor(rnd() * 4)],
      land,
      lain: anywhere ? 0 : -rnd() * 9,
    };
  }

  /** They turn over as they fall, drift with the wind, and lie in the grass a while. */
  private drawPetals(g: Pen, t: number, dt: number, light: SceneLight) {
    for (let i = 0; i < this.petals.length; i++) {
      const p = this.petals[i];
      if (p.lain < 0) {
        // Still on its branch.
        p.lain = Math.min(0, p.lain + dt);
        continue;
      }
      const down = p.y >= p.land;
      if (down) p.lain += dt;
      else {
        p.x += (-9 + this.meadow.wind(p.x, 0.3) * 30 + Math.sin(t * p.turn + p.ph) * 13) * dt;
        p.y += p.fall * (0.75 + 0.5 * Math.abs(Math.cos(t * p.turn + p.ph))) * dt;
        p.ph += dt * 0.6;
      }
      if (p.lain > 7 || p.x < -20 || p.x > this.w + 30) {
        this.petals[i] = this.newPetal();
        continue;
      }
      const spin = down ? 0.5 : t * p.turn + p.ph;
      g.save();
      g.globalAlpha = down ? smooth(7, 4.5, p.lain) : 1;
      g.translate(p.x, p.y);
      g.rotate(Math.sin(p.ph) * 0.8 + (down ? 0 : Math.sin(spin * 0.8) * 0.9));
      g.scale(1, down ? 0.4 : 0.22 + 0.78 * Math.abs(Math.cos(spin)));
      // Its paler side shows as it turns over.
      const c = Math.cos(spin) > 0 || down ? p.color : mixRgb(p.color, [255, 236, 224], 0.45);
      const lit: Rgb = [(c[0] * light.mult[0]) / 255, (c[1] * light.mult[1]) / 255, (c[2] * light.mult[2]) / 255];
      if (onChip(g)) g.tinted((this.petal ??= paintPetal()), lit, -p.s * PETAL_ROOM, -p.s * PETAL_ROOM, p.s * 2 * PETAL_ROOM, p.s * 2 * PETAL_ROOM);
      else petalShape(g as Ctx2D, p.s, css(lit));
      g.restore();
    }
    g.globalAlpha = 1;
  }

  /** Pollen and dust turning slowly in the sunlight. */
  private drawMotes(g: Pen, t: number) {
    const span = this.w + 20;
    for (const m of this.few ? this.motes.slice(0, 12) : this.motes) {
      const x = m.x + Math.sin(t * m.sp + m.ph) * 26 + t * 4 * m.sp;
      g.globalAlpha = 0.18 + 0.32 * Math.max(0, Math.sin(t * 0.9 + m.ph));
      dot(g, (((x % span) + span) % span) - 10, m.y + Math.cos(t * m.sp * 0.7 + m.ph) * 18, m.r, m.r, POLLEN);
    }
    g.globalAlpha = 1;
  }
}
