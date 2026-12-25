/**
 * The field: every flower of the day after the first fifty (gardenPlan.ts), out
 * to the hills. Small and dense far away, larger near the eye, in sweeps of
 * colour that change every day.
 *
 * Like the first fifty, each flower follows from the day and its number alone:
 * nothing is saved, and it stands in the same place after a reload.
 *
 * Cost: flowers that have opened are laid, a little a frame, into one strip for
 * each row of the meadow, and a strip is drawn as a few pieces that sway each on
 * its own. So a thousand cost about as much as a hundred. A strip is small, and
 * a new flower changes only its own: on Android a changed image is sent to the
 * graphics chip again, whole.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { clamp, css, lerp, mixRgb, noise2, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { MODEL_STAGES, modelFlowerHead } from "@/components/ufuq/garden/flowerModel";
import { HEROES, hashText } from "@/components/ufuq/garden/gardenPlan";
import { gradeSprite } from "@/components/ufuq/garden/spriteGrade";
import type { FlowerKind, Sprite } from "@/components/ufuq/garden/gardenSprites";
import type { MeadowLayout, MeadowLook } from "@/components/ufuq/garden/meadow";
import type { AirRow } from "@/components/ufuq/garden/chip/air";
import type { Bloom, Blooms, FlowerBed } from "@/components/ufuq/garden/chip/Blooms";
import type { PaintShop } from "@/components/ufuq/garden/paintShop";
import { onChip, type Pen } from "@/components/ufuq/garden/pen";

/** Flowers of the field drawn on a phone. With more, no eye could tell; the number goes on. */
export const FIELD_MOST = 2400;
/** Seconds a flower takes to open once its light has landed. */
export const FIELD_OPEN = 0.9;
/** When many come at once (another phone's counts), only the last of them are seen to open. */
const IN_SIGHT = 24;
/** A piece of a strip, and how far its flowers may reach out of it. */
const PIECE = 46;
const REACH = 30;
/** Heads are painted at this size and drawn smaller. */
const HEAD = 24;

/** Stem length and head size, at the eye. */
const SIZE: Record<FlowerKind, { stem: number; size: number }> = {
  rose: { stem: 40, size: 23 },
  tulip: { stem: 40, size: 18 },
  poppy: { stem: 40, size: 22 },
  daisy: { stem: 32, size: 17 },
  lavender: { stem: 38, size: 18 },
  jasmine: { stem: 32, size: 17 },
};
/** The sweeps, side by side: a kind and its colour. */
const SWEEPS: Array<[FlowerKind, number]> = [
  ["tulip", 1], ["lavender", 0], ["poppy", 0], ["rose", 1], ["daisy", 0], ["lavender", 0], ["tulip", 2],
  ["poppy", 0], ["daisy", 0], ["rose", 0], ["lavender", 0], ["tulip", 3], ["jasmine", 0],
];
/** What a flower looks like from far away. */
const COLOUR: Record<FlowerKind, Rgb[]> = {
  poppy: [[236, 86, 40]],
  daisy: [[252, 248, 236]],
  lavender: [[150, 112, 208]],
  jasmine: [[250, 250, 244]],
  tulip: [[226, 58, 66], [246, 196, 70], [236, 122, 160], [170, 90, 190]],
  rose: [[214, 36, 58], [240, 142, 170], [250, 232, 214], [248, 200, 92]],
};
const FAR = 0.235;

/** Where a flower of the field stands, and which it is: the same on every screen. */
export type FieldPlan = {
  /** Across, 0 → 1. */
  slot: number;
  /** Its scale: 0.235 by the hills, 1 near the eye. The ground runs away from us, so this says where it is rooted too. */
  s: number;
  kind: FlowerKind;
  variant: number;
  view: 0 | 1;
  stem: number;
  size: number;
  lean: number;
  /** Its two leaves, each of its own length; 0 where there is none. */
  leaves: [number, number];
};

const fraction = (v: number) => v - Math.floor(v);

/** What grows here today: broad sweeps of one colour, narrower with distance, and a few strays among them. */
function sweepAt(day: number, slot: number, s: number, stray: number): [FlowerKind, number] {
  const x = (slot - 0.42) / s;
  const z = 1 / s;
  const n = noise2(x * 1.05 + (day % 97), z * 0.95 + (day % 31)) * 0.72 + noise2(x * 2.6 + 9, z * 2.1 + (day % 53)) * 0.28;
  const at = clamp((n - 0.17) / 0.66) * 0.999 + (stray < 0.2 ? stray * 4.6 : 0);
  return SWEEPS[(Math.floor(at * SWEEPS.length) + (day % SWEEPS.length)) % SWEEPS.length];
}

/** The 66th count of the day gives a rose, and every hundredth. */
const givesRose = (count: number) => count === 66 || count % 100 === 0;

/** The flower planted by the count `HEROES + i + 1` of this day. */
export function fieldPlan(day: string, i: number): FieldPlan {
  const seed = hashText(day);
  const rnd = seededRandom(hashText(`${day}/field/${i}`));
  // Steps that never bunch up or line up, however many there are.
  const slot = clamp(fraction(0.31 + i * 0.7548776662) + (rnd() - 0.5) * 0.04);
  // As many flowers to a step of ground far off as near by.
  const s = 1 / (1 / FAR - fraction(0.5 + i * 0.569840291) * (1 / FAR - 1));
  const [swept, tone] = sweepAt(seed, slot, s, rnd());
  const kind = givesRose(HEROES + i + 1) ? "rose" : swept;
  const many = COLOUR[kind].length;
  return {
    slot,
    s,
    kind,
    variant: rnd() < 0.8 ? tone % many : Math.floor(rnd() * many),
    view: rnd() < 0.5 ? 0 : 1,
    stem: SIZE[kind].stem * (0.72 + rnd() * 0.5),
    size: SIZE[kind].size * (0.86 + rnd() * 0.3),
    lean: (rnd() - 0.5) * 0.5,
    leaves: [rnd() < 0.4 ? 0 : 0.6 + rnd() * 0.8, rnd() < 0.4 ? 0 : 0.6 + rnd() * 0.8],
  };
}

/** A flower of the field in its place on this screen. */
export type FieldFlower = {
  plan: FieldPlan;
  /** Its number in the field, from 0. */
  n: number;
  x: number;
  y: number;
  k: number;
  band: number;
  piece: number;
  /** Seconds since it began to open. Below 0 its light is still on the way. */
  age: number;
  /** The head, when open. */
  tx: number;
  ty: number;
};
type Piece = { x: number; s: number; v: number };
type Band = { z: number; foot: number; h: number; pieces: Piece[] };
/** The field as painted under one light. */
type Coat = {
  /** The flowers on the graphics chip, where it draws them: then there are no strips. */
  bed: FlowerBed | null;
  look: MeadowLook;
  heads: Map<string, Sprite | null>;
  strips: Array<{ canvas: AnyCanvas; g: Ctx2D; used: boolean[] } | null>;
  /** How many of today's flowers lie in the strips already. */
  laid: number;
};
type Row = { z: number; y: number };
/** What the field has where the graphics chip draws it: beds of its own, and a shop that paints the heads. */
export type FieldChip = { blooms: Blooms; shop: PaintShop };

export class FlowerField {
  private layout: MeadowLayout | null = null;
  private dpr = 1;
  private bands: Band[] = [];
  private piece = PIECE;
  private day = "";
  private flowers: FieldFlower[] = [];
  /** Those that open in sight, until they lie in a strip. */
  private fresh: FieldFlower[] = [];
  private coat: Coat | null = null;
  private next: Coat | null = null;
  /** Heads as painted by plain day or night; an hour only tints them. */
  private models = new Map<string, Sprite | null>();
  /** Seconds the field has seen: on the chip a flower is told when it opens. */
  private time = 0;

  constructor(private readonly chip: FieldChip | null = null) {}

  get count(): number {
    return this.flowers.length;
  }

  /** A flower that stands, by any number: the same number gives the same one. */
  pick(n: number): FieldFlower | null {
    return this.flowers.length ? this.flowers[(n * 131) % this.flowers.length] : null;
  }

  arrange(layout: MeadowLayout, rows: Row[], dpr: number) {
    if (dpr !== this.dpr) this.models.clear();
    this.layout = layout;
    this.dpr = dpr;
    // A wide screen has wider pieces, not more of them.
    this.piece = Math.max(PIECE, layout.w / 12);
    const across = Math.ceil(layout.w / this.piece);
    this.bands = rows.map(({ z, y }, r) => ({
      z,
      foot: y,
      h: Math.ceil(this.scaleAt(y) * 80 + (r ? y - rows[r - 1].y : 0) + 14),
      pieces: Array.from({ length: across }, (_, i) => ({ x: i * this.piece, s: 0, v: 0 })),
    }));
    const n = this.flowers.length;
    this.flowers = [];
    this.fresh = [];
    if (this.coat) this.light(this.coat.look);
    this.set(n, this.day, false);
  }

  private scaleAt(y: number): number {
    const L = this.layout!;
    return (lerp(0.2, 1.16, clamp((y - L.horizon) / (L.bottom - L.horizon))) * L.plantScale[1]) / 1.16;
  }

  // ───────────────────────── Today's flowers ─────────────────────────

  /** `n` flowers of this day. The new ones that will be seen to open, if `grow`. */
  set(n: number, day: string, grow: boolean): FieldFlower[] {
    const L = this.layout;
    if (day !== this.day) this.clear();
    this.day = day;
    if (!L) return [];
    const most = Math.round(FIELD_MOST * clamp(L.w / 390, 1, 2.5));
    n = clamp(Math.floor(n) || 0, 0, most);
    if (n < this.flowers.length) this.clear();
    const from = this.flowers.length;
    for (let i = from; i < n; i++) this.flowers.push(this.place(i, grow && n - i <= IN_SIGHT));
    const sown = grow ? this.flowers.slice(Math.max(from, n - IN_SIGHT)) : [];
    this.fresh.push(...sown);
    return sown;
  }

  clear() {
    this.flowers = [];
    this.fresh = [];
    if (this.coat) this.coat = this.coatOf(this.coat.look, this.coat);
    if (this.next) this.next = this.coatOf(this.next.look, this.next);
  }

  /** The field under this light, with nothing in it yet; what was there `before` is let go. */
  private coatOf(look: MeadowLook, before: Coat | null = null): Coat {
    this.letGo(before);
    return { look, heads: new Map(), strips: [], laid: 0, bed: this.chip?.blooms.bed() ?? null };
  }

  private letGo(coat: Coat | null) {
    if (!coat) return;
    coat.bed?.destroy();
    this.chip?.shop.forget(coat);
  }

  private place(n: number, opens: boolean): FieldFlower {
    const L = this.layout!;
    const plan = fieldPlan(this.day, n);
    const y = L.horizon + 2 + ((plan.s - 0.2) / 0.96) * (L.bottom - L.horizon) * 0.93;
    const x = plan.slot * (L.w + 16) - 8;
    const k = (plan.s * L.plantScale[1]) / 1.16;
    const band = this.bands.findIndex((b) => b.foot >= y);
    return {
      plan, n, x, y, k,
      band: band < 0 ? this.bands.length - 1 : band,
      piece: clamp(Math.floor(x / this.piece), 0, this.bands[0].pieces.length - 1),
      age: opens ? 0 : FIELD_OPEN,
      tx: x + plan.lean * plan.stem * k * 0.5,
      ty: y - plan.stem * k,
    };
  }

  // ───────────────────────── Light and paint ─────────────────────────

  /** Stand under this light; the strips are laid as they come to be needed. */
  light(look: MeadowLook) {
    this.letGo(this.next);
    this.next = null;
    this.coat = this.coatOf(look, this.coat);
  }

  /** Begin the field under another light, while this one shows. */
  prepare(look: MeadowLook) {
    this.next = this.coatOf(look, this.next);
  }

  /** Lay the coming light for `ms` milliseconds. True when it is whole. */
  paintNext(ms: number): boolean {
    return !this.next || this.lay(this.next, performance.now() + ms);
  }

  wearNext() {
    if (!this.next) return;
    this.letGo(this.coat);
    this.coat = this.next;
    this.next = null;
  }

  /** Lay flowers that have opened, for `ms` milliseconds. True when nothing is left. */
  paintAhead(ms: number): boolean {
    const { coat } = this;
    if (!coat) return true;
    const whole = this.lay(coat, performance.now() + ms);
    if (this.fresh.length) this.fresh = this.fresh.filter((f) => f.n >= coat.laid);
    return whole;
  }

  /** Everything open and painted, for a still picture. */
  finish() {
    this.settle();
    this.paintAhead(Infinity);
  }

  /** Everything opening is open. */
  settle() {
    for (const f of this.fresh) f.age = FIELD_OPEN;
  }

  forgetPaint() {
    this.models.clear();
    if (this.coat) this.light(this.coat.look);
  }

  private lay(coat: Coat, until: number): boolean {
    if (coat.bed) return this.plant(coat, coat.bed, until);
    for (let i = coat.laid; i < this.flowers.length; i++) {
      const f = this.flowers[i];
      if (!coat.heads.has(headKey(f.plan))) {
        this.paintHead(coat, f.plan);
        if (performance.now() >= until) return false;
      }
      // They are laid in order: one still opening holds back only those after it.
      if (i !== coat.laid || f.age < FIELD_OPEN) continue;
      const g = this.strip(coat, f);
      if (g) this.paint(g, coat, f, 1);
      coat.laid += 1;
      if (performance.now() >= until) return coat.laid === this.flowers.length;
    }
    return true;
  }

  /** On the chip every flower is planted once, whether it is open or only on its way, and opens by itself. */
  private plant(coat: Coat, bed: FlowerBed, until: number): boolean {
    let whole = true;
    for (let i = coat.laid; i < this.flowers.length; i++) {
      const f = this.flowers[i];
      const head = this.orderHead(coat, f.plan);
      if (head === undefined) {
        whole = false;
        continue;
      }
      // In their own order: one whose image is still on its way holds back those after it.
      if (!whole) continue;
      if (head) bed.plant(f.band, this.bloomOf(coat, f, head));
      coat.laid += 1;
      if (performance.now() >= until) return coat.laid === this.flowers.length;
    }
    return whole;
  }

  private orderHead(coat: Coat, plan: FieldPlan): Sprite | null | undefined {
    const key = headKey(plan);
    let head = coat.heads.get(key);
    if (head !== undefined) return head;
    const { kind, variant, view } = plan;
    const { mode, grade } = coat.look;
    const stage = stageOf(plan, coat.look);
    head = this.chip!.shop.get(`field:${mode}:${key}:${stage}@${this.dpr}:${grade.mul}:${grade.add}`, coat, () => ({ what: "head", kind, variant, stage, size: HEAD, mode, dpr: this.dpr, view, grade }));
    if (head !== undefined) coat.heads.set(key, head);
    return head;
  }

  /** The same flower that `paint` draws, as pieces for the chip. */
  private bloomOf(coat: Coat, f: FieldFlower, head: Sprite): Bloom {
    const { plan, k, x, y } = f;
    const { stem, away, dab } = coloursOf(plan, k, coat.look);
    const up = plan.stem * k;
    const tx = plan.lean * up * 0.5;
    const size = plan.size * k + 0.8;
    const lines: Bloom["lines"] = [];
    if (k > 0.3) lines.push([0, 2, plan.lean * up * 0.1, -up * 0.6, tx, -up]);
    if (k > 0.45) plan.leaves.forEach((long, i) => {
      const reach = (i ? 1 : -1) * up * 0.2 * long;
      if (long) lines.push([0, 0, reach * 0.4, -up * 0.3 * long, reach, -up * 0.42 * long]);
    });
    return {
      x, y, lines, stem,
      born: f.age >= FIELD_OPEN ? -1e4 : this.time - f.age,
      width: Math.max(0.5, 1.3 * k),
      head: { image: head.canvas, ax: head.ax, ay: head.ay, w: head.w, h: head.h, x: tx, y: -up, turn: plan.lean * 0.5, scale: size / HEAD },
      dab: away > 0.45 ? { rx: Math.max(0.9, size * 0.32), ry: Math.max(0.7, size * 0.22), colour: dab, a: Math.min(1, (away - 0.45) * 1.25) } : null,
    };
  }

  /** The strip of this flower's row, moved so that the flower falls on its piece. */
  private strip(coat: Coat, f: FieldFlower): Ctx2D | null {
    const { dpr } = this;
    const band = this.bands[f.band];
    const wide = this.piece + REACH * 2;
    let strip = coat.strips[f.band];
    if (!strip) {
      const canvas = newCanvas(band.pieces.length * wide * dpr, band.h * dpr);
      const g = context2d(canvas);
      if (!g) return null;
      g.imageSmoothingQuality = "high";
      strip = coat.strips[f.band] = { canvas, g, used: [] };
    }
    strip.used[f.piece] = true;
    strip.g.setTransform(dpr, 0, 0, dpr, (f.piece * wide + REACH - band.pieces[f.piece].x) * dpr, (band.h - 5 - band.foot) * dpr);
    return strip.g;
  }

  private paintHead(coat: Coat, plan: FieldPlan) {
    const { look } = coat;
    const { kind, variant, view } = plan;
    const stage = stageOf(plan, look) / (MODEL_STAGES - 1);
    const key = headKey(plan);
    const model = `${look.mode}:${key}:${stage}`;
    if (!this.models.has(model)) this.models.set(model, modelFlowerHead(kind, variant, stage, HEAD, look.mode, this.dpr, view));
    coat.heads.set(key, gradeSprite(this.models.get(model) ?? null, look.grade));
  }

  /** One flower in its place, `open` of the way. */
  private paint(g: Ctx2D, coat: Coat, f: FieldFlower, open: number) {
    const { plan, k, x, y } = f;
    const head = coat.heads.get(headKey(plan));
    if (!head) return;
    const { stem, away, dab } = coloursOf(plan, k, coat.look);
    const up = plan.stem * k * lerp(0.4, 1, open);
    const tx = x + plan.lean * up * 0.5;
    const ty = y - up;
    if (k > 0.3) {
      g.strokeStyle = css(stem);
      g.lineWidth = Math.max(0.5, 1.3 * k);
      g.beginPath();
      g.moveTo(x, y + 2);
      g.quadraticCurveTo(x + plan.lean * up * 0.1, y - up * 0.6, tx, ty);
      if (k > 0.45) plan.leaves.forEach((long, i) => {
        if (!long) return;
        const reach = (i ? 1 : -1) * up * 0.2 * long;
        g.moveTo(x, y);
        g.quadraticCurveTo(x + reach * 0.4, y - up * 0.3 * long, x + reach, y - up * 0.42 * long);
      });
      g.stroke();
    }
    const size = plan.size * k + 0.8;
    const q = (size / HEAD) * open;
    g.save();
    g.translate(tx, ty);
    g.rotate(plan.lean * 0.5);
    g.scale(q, q);
    g.drawImage(head.canvas, -head.ax, -head.ay, head.w, head.h);
    g.restore();
    if (away <= 0.45) return;
    g.fillStyle = css(dab, (away - 0.45) * 1.25 * open);
    g.beginPath();
    g.ellipse(tx, ty - 0.3, Math.max(0.9, size * 0.32), Math.max(0.7, size * 0.22), 0, 0, TAU);
    g.fill();
  }

  // ───────────────────────── One frame ─────────────────────────

  /** `dt` seconds go by. `push`: what moves the air at a place, at this distance (z, 0 → 1). */
  step(dt: number, push: (x: number, y: number, z: number) => number) {
    this.time += dt;
    for (const f of this.fresh) f.age += dt;
    // On the chip a whole row sways as its grass does.
    if (this.chip) return;
    const strips = this.coat?.strips;
    if (!strips) return;
    const n = Math.max(1, Math.ceil(dt / 0.034));
    const d = dt / n;
    this.bands.forEach((band, r) => {
      const used = strips[r]?.used;
      if (!used) return;
      band.pieces.forEach((p, i) => {
        if (!used[i]) return;
        const force = push(p.x + this.piece / 2, band.foot - band.h * 0.4, band.z);
        for (let j = 0; j < n; j++) {
          p.v += ((force - p.s) * 30 - p.v * 3.4) * d;
          p.s += p.v * d;
        }
      });
    });
  }

  /** The flowers rooted just behind row `r` of the grass, `row`. */
  drawRow(pen: Pen, r: number, row: AirRow) {
    const { coat, dpr, time } = this;
    const band = this.bands[r];
    if (!coat || !band) return;
    if (onChip(pen)) {
      const { bed } = coat;
      if (bed?.has(r)) pen.then(() => bed.draw(r, row, pen, time, FIELD_OPEN));
      return;
    }
    const g = pen as Ctx2D;
    const strip = coat.strips[r];
    if (strip) {
      const wide = this.piece + REACH * 2;
      band.pieces.forEach((p, i) => {
        if (!strip.used[i]) return;
        const lean = clamp(p.s, -1.5, 1.5) * 0.2;
        g.save();
        g.transform(1, 0, -lean, 1, lean * band.foot, 0);
        g.drawImage(strip.canvas, i * wide * dpr, 0, wide * dpr, band.h * dpr, p.x - REACH, band.foot - band.h + 5, wide, band.h);
        g.restore();
      });
    }
    for (const f of this.fresh) {
      if (f.band !== r || f.age <= 0 || f.n < coat.laid) continue;
      const u = clamp(f.age / FIELD_OPEN);
      // It swells a little past its size, and settles.
      this.paint(g, coat, f, u < 1 ? 1 - (1 - u) ** 3 * (1 - u * 0.2) + 0.12 * Math.sin(u * Math.PI) : 1);
    }
  }
}

const headKey = (p: FieldPlan) => `${p.kind}:${p.variant}:${p.view}`;

/** How far open a head is painted: daisies, tulips and poppies close at night. */
function stageOf({ kind }: FieldPlan, look: MeadowLook): number {
  const open = kind === "rose" || kind === "lavender" || kind === "jasmine" ? 0.94 : lerp(0.5, 0.94, look.awake);
  return Math.round(open * (MODEL_STAGES - 1));
}

/** The colour of its stem, how far away it is, and the dab that stands for it where its petals are too small to see. */
function coloursOf(plan: FieldPlan, k: number, { theme, grade, mode }: MeadowLook): { stem: Rgb; away: number; dab: Rgb } {
  const away = clamp(1 - k / 0.75);
  const c = COLOUR[plan.kind][plan.variant];
  const dim = mode === "night" ? 0.42 : 0.96;
  const lit = [0, 1, 2].map((i) => c[i] * (dim + (i === 2 && mode === "night" ? 0.12 : 0)) * (grade.mul[i] / 255) + grade.add[i] * 0.5) as Rgb;
  return {
    away,
    stem: mixRgb(mixRgb([70 * theme.tint[0], 118 * theme.tint[1], 52 * theme.tint[2]], theme.mid, 0.4), theme.far, away * 0.45),
    dab: mixRgb(lit, theme.far, Math.max(0, away - 0.45) * 0.34),
  };
}

/** Dabs of colour on the hills for this many planted flowers. The hills bloom last, some counts at a time. */
export function hillBlooms(planted: number): number {
  return Math.min(2200, 26 * Math.floor(Math.max(0, planted - HEROES - 100) / 20));
}

/**
 * The hills take the colours up: dabs of light on the still land, `from` to `to` of today's.
 * `grows`: where flowers may stand, with the bostan there; its lawns reach farther up the screen than the bare hill.
 */
/** The rise reaches this far over the feet of the hills on the largest screen. */
export const RISE = 190;

export function paintHillBlooms(g: Ctx2D, day: string, from: number, to: number, w: number, groundY: number, mult: Rgb, fog: Rgb, grows?: (x: number, y: number) => boolean) {
  const seed = hashText(day);
  for (let i = from; i < to; i++) {
    const rnd = seededRandom(hashText(`${day}/hill/${i}`));
    const x = rnd() * w;
    const u = rnd();
    const y = grows ? groundY - 60 + u * 68 : groundY - 24 + u * 38 + 5 * Math.sin(x * 0.02);
    if (grows && !grows(x, y)) continue;
    const [kind, tone] = sweepAt(seed, x / w, lerp(0.12, 0.2, u), rnd());
    const c = COLOUR[kind][tone % COLOUR[kind].length];
    const lit = [0, 1, 2].map((j) => c[j] * (mult[j] / 255)) as Rgb;
    g.fillStyle = css(mixRgb(lit, fog, lerp(0.34, 0.12, u)), 0.9 * smooth(0, 0.22, u));
    g.beginPath();
    g.ellipse(x, y, lerp(grows ? 0.7 : 1, grows ? 1.9 : 2.3, u), lerp(grows ? 0.5 : 0.55, 1.15, u), 0, 0, TAU);
    g.fill();
  }
  if (!grows) return;
  // As many again up the rise, smaller the farther they are.
  for (let i = from; i < to; i++) {
    const rnd = seededRandom(hashText(`${day}/rise/${i}`));
    const x = rnd() * w;
    const u = rnd();
    const y = groundY - RISE + u * (RISE - 60);
    if (!grows(x, y)) continue;
    const [kind, tone] = sweepAt(seed + 5, x / w, lerp(0, 0.16, u), rnd());
    const c = COLOUR[kind][tone % COLOUR[kind].length];
    g.fillStyle = css(mixRgb([0, 1, 2].map((j) => c[j] * (mult[j] / 255)) as Rgb, fog, lerp(0.24, 0.14, u)), 0.92);
    g.beginPath();
    g.ellipse(x, y, lerp(0.42, 0.95, u), lerp(0.34, 0.68, u), 0, 0, TAU);
    g.fill();
  }
}
