/**
 * The small lives of the garden: fireflies that flash and fade as each likes,
 * butterflies that go from flower to flower and rest with slow wings, a loose
 * flock that flaps and glides, blossom petals that turn in the air and settle
 * in the grass, and pollen in the sunlight. Quiet, and few.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { clamp, css, lerp, mixRgb, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import type { Meadow, Plant } from "@/components/ufuq/garden/meadow";

type Firefly = { x: number; y: number; ph: number; sp: number; rx: number; ry: number; every: number; at: number; size: number };
type Butterfly = { kind: number; x: number; y: number; from: { x: number; y: number }; to: Plant | null; u: number; long: number; rest: number; ph: number; dir: 1 | -1; k: number };
type Petal = { x: number; y: number; fall: number; ph: number; turn: number; s: number; color: Rgb; land: number; lain: number };
type Mote = { x: number; y: number; ph: number; sp: number; r: number };
type Flock = { at: number; y: number; dir: 1 | -1; birds: Array<{ x: number; y: number; ph: number; k: number }> };

const BLOSSOM: Rgb[] = [[232, 69, 42], [255, 122, 80], [240, 90, 58], [255, 160, 122]];
/** Wing, its darker edge, and its spots. */
const WINGS: Array<[Rgb, Rgb, Rgb]> = [
  [[242, 160, 58], [66, 34, 20], [255, 240, 208]],
  [[126, 170, 238], [34, 44, 88], [236, 244, 255]],
  [[248, 222, 120], [112, 84, 36], [214, 118, 48]],
];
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

export class GardenLives {
  private w = 0;
  private h = 0;
  private groundY = 0;
  private groundH = 0;
  private fireflies: Firefly[] = [];
  private butterflies: Butterfly[] = [];
  private petals: Petal[] = [];
  private motes: Mote[] = [];
  private flock: Flock | null = null;
  private nextFlock = 4;
  private glow: AnyCanvas | null = null;
  private wings: Array<AnyCanvas | null> = [];
  /** A slow phone keeps fewer of them. */
  few = false;

  constructor(private readonly meadow: Meadow) {}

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
    this.butterflies = WINGS.map((_, kind) => ({
      kind, x: rnd() * w, y: groundY - 60 - rnd() * 80, from: { x: 0, y: 0 }, to: null, u: 1, long: 1, rest: rnd() * 2, ph: rnd() * 10, dir: 1, k: 1,
    }));
    this.petals = Array.from({ length: 7 }, () => this.newPetal(rnd, true));
    this.motes = Array.from({ length: 26 }, () => ({ x: rnd() * w, y: groundY * 0.25 + rnd() * h * 0.55, ph: rnd() * 100, sp: 0.2 + rnd() * 0.4, r: 0.6 + rnd() * 1.1 }));
    this.flock = null;
  }

  /** Behind the trees. */
  drawBehind(g: Ctx2D, t: number, light: SceneLight, live: boolean) {
    if (live && light.dark < 0.7) this.drawFlock(g, t, light);
  }

  /** In front of the meadow. */
  draw(g: Ctx2D, t: number, dt: number, light: SceneLight, blooms: number, live: boolean) {
    if (light.dark) this.drawFireflies(g, t, light, blooms);
    if (light.mode === "day") {
      this.drawPetals(g, t, dt, light);
      this.drawButterflies(g, t, dt, live);
      this.drawMotes(g, t);
    }
  }

  // ───────────────────────── Fireflies ─────────────────────────

  /** Each has its own rhythm. It rises a little as it shines, and lights the grass beneath it. */
  private drawFireflies(g: Ctx2D, t: number, light: SceneLight, blooms: number) {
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

  // ───────────────────────── Butterflies ─────────────────────────

  /** A flower open enough to land on, that no other butterfly has chosen. */
  private flowerFor(b: Butterfly): Plant | null {
    const free = this.meadow.plants.filter((p) => p.age === null && p.fade > 0.9 && p.plan.kind !== "jasmine" && !this.butterflies.some((o) => o.to === p));
    if (!free.length) return null;
    // The next one is near, more often than not.
    const near = free.sort((p, q) => Math.abs(p.tx - b.x) - Math.abs(q.tx - b.x)).slice(0, 9);
    return near[Math.floor(Math.random() * near.length)];
  }

  private drawButterflies(g: Ctx2D, t: number, dt: number, live: boolean) {
    for (const b of this.few ? this.butterflies.slice(0, 1) : this.butterflies) {
      const at = () => ({ x: b.to!.tx, y: b.to!.ty - b.to!.size * 0.22 });
      if (b.to && !this.meadow.plants.includes(b.to)) {
        b.from = { x: b.x, y: b.y };
        b.to = null;
      }
      if (!b.to || (b.u >= 1 && (b.rest -= dt) <= 0)) {
        const next = this.flowerFor(b);
        if (!next) continue;
        b.from = { x: b.x, y: b.y };
        b.to = next;
        b.long = clamp(Math.hypot(next.tx - b.x, next.ty - b.y) / 46, 1.6, 7);
        b.u = live ? 0 : 1;
        b.rest = 3.5 + Math.random() * 5;
        b.dir = next.tx >= b.x ? 1 : -1;
      }
      const flying = b.u < 1;
      let fold: number;
      let turn: number;
      const end = at();
      if (flying) {
        b.u = Math.min(1, b.u + dt / b.long);
        // Up and over, fluttering, then slowly down onto the flower.
        const e = smooth(0, 1, b.u);
        const air = Math.sin(Math.PI * b.u);
        b.x = lerp(b.from.x, end.x, e) + Math.sin(t * 2.3 + b.ph) * 9 * air;
        b.y = lerp(b.from.y, end.y, e) - air * (22 + 9 * b.long) + (Math.sin(t * 3.7 + b.ph) * 5 + Math.sin(t * 9 + b.ph) * 1.6) * air;
        fold = 0.34 + 0.66 * Math.abs(Math.sin(t * 13 + b.ph));
        turn = 0.35 * b.dir * air;
      } else {
        b.x = end.x;
        b.y = end.y;
        fold = 0.42 + 0.52 * smooth(0, 1, 0.5 + 0.5 * Math.sin(t * 1.25 + b.ph));
        turn = b.to!.s * 0.2;
      }
      const depth = clamp((b.to!.y - this.groundY) / this.groundH);
      b.k = lerp(b.k, 0.62 + 0.5 * depth, live ? Math.min(1, dt * 1.5) : 1);
      this.drawButterfly(g, b, fold, turn);
    }
  }

  private drawButterfly(g: Ctx2D, b: Butterfly, fold: number, turn: number) {
    let wing = this.wings[b.kind];
    if (wing === undefined) wing = this.wings[b.kind] = this.paintWing(b.kind);
    if (!wing) return;
    const size = 10 * b.k;
    g.save();
    g.translate(b.x, b.y);
    g.rotate(turn);
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side * fold, 1);
      g.drawImage(wing, 0, -size * 0.62, size, size * 1.2);
      g.restore();
    }
    g.fillStyle = "#2b2118";
    g.beginPath();
    g.ellipse(0, 0, 0.75 * b.k, 3.6 * b.k, 0, 0, TAU);
    g.fill();
    g.restore();
  }

  /** The right pair of wings: a broad one above, a round one below, dark at the edge and spotted. */
  private paintWing(kind: number): AnyCanvas | null {
    const s = 40;
    const canvas = newCanvas(s, s * 1.2);
    const g = context2d(canvas);
    if (!g) return null;
    const [wing, edge, spot] = WINGS[kind];
    const shape = (k: number, lower: boolean) => {
      const c = lower ? [0, 0.62, 0.34, 0.56, 0.74, 0.72, 0.6, 1.02, 0.3, 1.16, 0.08, 0.9] : [0, 0.56, 0.18, 0.1, 0.84, -0.06, 0.97, 0.18, 1.0, 0.5, 0.36, 0.66];
      const at = (i: number) => [c[i] * s * k + (1 - k) * s * 0.12, (c[i + 1] - 0.58) * s * k + 0.58 * s] as const;
      g.beginPath();
      g.moveTo(...at(0));
      g.bezierCurveTo(...at(2), ...at(4), ...at(6));
      g.bezierCurveTo(...at(8), ...at(10), ...at(0));
      g.fill();
    };
    for (const lower of [true, false]) {
      g.fillStyle = css(edge);
      shape(1, lower);
      const fill = g.createRadialGradient(0, s * 0.58, 1, 0, s * 0.58, s);
      fill.addColorStop(0, css(mixRgb(wing, edge, 0.35)));
      fill.addColorStop(0.3, css(wing));
      fill.addColorStop(1, css(mixRgb(wing, [255, 255, 255], 0.18)));
      g.fillStyle = fill;
      shape(0.8, lower);
    }
    g.fillStyle = css(spot, 0.95);
    for (const [x, y, r] of [[0.84, 0.2, 0.05], [0.88, 0.34, 0.04], [0.5, 0.92, 0.055], [0.34, 1, 0.04]]) {
      g.beginPath();
      g.arc(x * s, y * s, r * s, 0, TAU);
      g.fill();
    }
    g.strokeStyle = css(edge, 0.55);
    g.lineWidth = 0.9;
    for (const [x, y] of [[0.72, 0.16], [0.8, 0.36], [0.5, 0.82]]) {
      g.beginPath();
      g.moveTo(0, s * 0.58);
      g.quadraticCurveTo(x * s * 0.5, y * s * 0.6 + s * 0.2, x * s, y * s);
      g.stroke();
    }
    return canvas;
  }

  // ───────────────────────── Birds ─────────────────────────

  private drawFlock(g: Ctx2D, t: number, light: SceneLight) {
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
    g.fillStyle = css(mixRgb(light.ridge[1], [24, 34, 62], 0.62), 0.66);
    g.beginPath();
    for (const b of birds) {
      const along = age * 30 + b.x + Math.sin(age * 0.5 + b.ph) * 7;
      const x = dir > 0 ? along - 20 : this.w + 20 - along;
      const beat = wingBeat(age, b.ph);
      const by = y + b.y - age * 1.6 + Math.sin(age * 0.8 + b.ph) * 5;
      const span = 5.4 * b.k;
      const lift = -beat * 3.1 * b.k;
      // Two wings as one thin shape, bent at the shoulder.
      g.moveTo(x - span, by + lift);
      g.quadraticCurveTo(x - span * 0.45, by + lift * 0.5 - 1.7 * b.k, x, by);
      g.quadraticCurveTo(x + span * 0.45, by + lift * 0.5 - 1.7 * b.k, x + span, by + lift);
      g.quadraticCurveTo(x + span * 0.45, by + lift * 0.5 - 0.4 * b.k, x, by + 1.5 * b.k);
      g.quadraticCurveTo(x - span * 0.45, by + lift * 0.5 - 0.4 * b.k, x - span, by + lift);
    }
    g.fill();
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
      s: 2.6 + rnd() * 1.6,
      color: BLOSSOM[Math.floor(rnd() * 4)],
      land,
      lain: anywhere ? 0 : -rnd() * 9,
    };
  }

  /** They turn over as they fall, drift with the wind, and lie in the grass a while. */
  private drawPetals(g: Ctx2D, t: number, dt: number, light: SceneLight) {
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
      g.fillStyle = css([(c[0] * light.mult[0]) / 255, (c[1] * light.mult[1]) / 255, (c[2] * light.mult[2]) / 255]);
      g.beginPath();
      g.moveTo(-p.s, 0);
      g.bezierCurveTo(-p.s * 0.5, -p.s, p.s * 0.9, -p.s * 0.95, p.s, -p.s * 0.12);
      g.quadraticCurveTo(p.s * 0.72, 0, p.s, p.s * 0.16);
      g.bezierCurveTo(p.s * 0.9, p.s * 0.95, -p.s * 0.5, p.s, -p.s, 0);
      g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
  }

  /** Pollen and dust turning slowly in the sunlight. */
  private drawMotes(g: Ctx2D, t: number) {
    g.fillStyle = "#fff6d8";
    const span = this.w + 20;
    for (const m of this.few ? this.motes.slice(0, 12) : this.motes) {
      const x = m.x + Math.sin(t * m.sp + m.ph) * 26 + t * 4 * m.sp;
      g.globalAlpha = 0.18 + 0.32 * Math.max(0, Math.sin(t * 0.9 + m.ph));
      g.beginPath();
      g.arc((((x % span) + span) % span) - 10, m.y + Math.cos(t * m.sp * 0.7 + m.ph) * 18, m.r, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}
