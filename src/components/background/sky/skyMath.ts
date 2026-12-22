/**
 * The arithmetic behind the classic design's sky: the colours it takes from the
 * theme, the map of its stars and how they move, and the quiet places where no
 * star may show. No drawing here, so all of it can be tested on its own.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { clamp, lerp, mixRgb, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";

/* ── Colour ───────────────────────────────────────────────────────── */

/**
 * night: the whole sky is ours. woven: the theme paints its own page (a rug, tiles,
 * leather, an aurora) and the stars stand over it. day: a sky in daylight.
 * paper: a page of paper or stone, where a star would look like dirt.
 */
export type SkyKind = "night" | "woven" | "day" | "paper";

export type SkyPalette = {
  kind: SkyKind;
  /** The painted sky, top to bottom; null where the theme's own page shows. */
  base: string | null;
  /** The top bar's own colour, once the page scrolls under it. */
  bar: string;
  moon: Rgb;
  haze: Rgb;
  /** The Milky Way: its star clouds, its thinner light, and the clouds where stars are born. */
  core: Rgb;
  arms: Rgb;
  nursery: Rgb;
  /** A cloud's shaded side and its lit side, and the mist low in the sky. */
  shade: Rgb;
  lining: Rgb;
  mist: Rgb;
  /** How strongly the Milky Way, the clouds with the mist, and the glow round the Moon show, 0 to 1. */
  milky: number;
  clouds: number;
  glow: number;
  /** The glass of the misbaha. */
  bead: Rgb;
  /** One neutral white for every star. */
  plain: boolean;
};

const WOVEN = new Set(["fanous", "sajjada", "mihrab", "shafaq", "mushaf", "sama"]);
const PAPER = new Set(["bustan", "waraq", "teen", "jura", "andalus", "sakina", "diwan"]);

export function skyKind(classes: Iterable<string>): SkyKind {
  const on = new Set(classes);
  for (const c of on) if (PAPER.has(c)) return "paper";
  for (const c of on) if (WOVEN.has(c)) return "woven";
  return on.has("light") ? "day" : "night";
}

export function toHsl([r, g, b]: Rgb): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function fromHsl(h: number, s: number, l: number): Rgb {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return [f(0), f(8), f(4)];
}

const rgb = (c: Rgb) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 255))).join(" ")})`;
const BLACK: Rgb = [0, 0, 0];

/** The owner's ramp: colour at the top, very dark, then black at the foot. */
export function nightAt(v: number, top: Rgb, mid: Rgb, low: Rgb): Rgb {
  const c = v < 0.4 ? mixRgb(top, mid, smooth(0, 0.4, v)) : mixRgb(mid, low, smooth(0.4, 0.86, v));
  return v > 0.8 ? mixRgb(c, BLACK, smooth(0.8, 1, v)) : c;
}

function gradient(at: (v: number) => Rgb, steps = 14): string {
  return `linear-gradient(180deg, ${Array.from({ length: steps + 1 }, (_, i) => `${rgb(at(i / steps))} ${((i / steps) * 100).toFixed(1)}%`).join(", ")})`;
}

/** Emerald in غابة, sapphire in ليلي. Gold themes get smoky topaz, so a counted bead still stands out in amber. */
function beadGlass(kind: SkyKind, body: [number, number, number], accent: [number, number, number]): Rgb {
  const [h, s] = kind === "day" || kind === "paper" ? accent : body;
  if (s < 0.16) return [84, 88, 96];
  const golden = h > 14 && h < 66;
  return golden ? fromHsl(h, clamp(s * 0.7, 0.2, 0.5), 0.2) : fromHsl(h, clamp(s * 1.05, 0.3, 0.8), kind === "day" || kind === "paper" ? 0.36 : 0.33);
}

const vivid = ([, s, l]: [number, number, number]) => s > 0.3 && l > 0.03 && l < 0.97;

/**
 * The sky's colours from the theme's own, by rule. The page gives the dark below;
 * the two accents give the light above, one on each side, as they always did in
 * the classic design: that is what tells one theme from another.
 */
export function skyPalette(classes: Iterable<string>, bg: Rgb, accent: Rgb, accent2: Rgb = accent): SkyPalette {
  const on = new Set(classes);
  const kind = skyKind(on);
  const page = toHsl(bg);
  const [first, second] = [toHsl(accent), toHsl(accent2)];
  const body = vivid(page) ? page : first;
  const crown = vivid(first) ? first : body;
  const side = vivid(second) ? second : crown;
  const [h, s] = [crown[0], clamp(crown[1], 0, 0.7)];
  const [bh, bs] = [body[0], clamp(body[1], 0, 0.72)];
  const moon = mixRgb([255, 246, 226], fromHsl(h, 0.5, 0.8), 0.14);
  const haze = fromHsl(h, s * 0.55, 0.46);
  const low = fromHsl(bh, bs * 0.7, 0.028);
  const golden = h > 26 && h < 66;
  const common: Omit<SkyPalette, "base" | "bar"> = {
    kind, moon, haze, bead: beadGlass(kind, body, first),
    core: mixRgb([255, 232, 198], fromHsl(h, 0.6, 0.74), 0.2),
    arms: mixRgb(fromHsl(h, clamp(s, 0.2, 0.7) * 0.7, 0.6), [150, 172, 236], 0.42),
    // Rose over green only turns grey: there they are amber.
    nursery: h > 90 && h < 190 ? [255, 176, 104] : mixRgb([255, 104, 150], fromHsl(h, 0.6, 0.6), 0.2),
    // Gold turns muddy in a mist: there it is amber.
    shade: fromHsl(golden ? h - 10 : h, s * (golden ? 0.5 : 0.42), 0.3), lining: mixRgb(moon, haze, 0.18),
    mist: golden ? fromHsl(h - 12, s * 0.62, 0.52) : mixRgb(fromHsl(h, s * 0.5, 0.52), [176, 190, 220], 0.3),
    milky: 1, clouds: 1, glow: 1, plain: false,
  };
  if (kind === "paper") return { ...common, base: null, bar: rgb(bg), milky: 0, clouds: 0, glow: 0 };
  if (kind === "woven") return { ...common, base: null, bar: rgb(mixRgb(bg, BLACK, 0.3)), milky: 0.85, clouds: 0.8, glow: 0.8 };
  if (kind === "day") {
    const top = fromHsl(211, 0.74, 0.85);
    return { ...common, base: gradient((v) => mixRgb(top, bg, smooth(0.12, 0.86, v))), bar: rgb(top), milky: 0, shade: [172, 190, 216], lining: [255, 255, 255], mist: [255, 255, 255] };
  }
  // «فحم» stays pure black: stars and the Moon, and nothing that would tint it.
  if (on.has("faham")) return { ...common, base: rgb(BLACK), bar: rgb([13, 13, 14]), milky: 0, clouds: 0, glow: 0, plain: true };
  const lit = (hue: [number, number, number], x: number, l: number, a: number) => {
    const c = fromHsl(hue[0], clamp(hue[1], 0, 0.7) * 0.74, l).map((v) => Math.round(v)).join(" ");
    return `radial-gradient(118% 46% at ${x}% 0%, rgb(${c} / ${a}), rgb(${c} / 0))`;
  };
  // «ليل» is black too, but for the last of the light high above.
  if (on.has("layl")) return { ...common, base: `${lit(crown, 14, 0.17, 0.9)}, ${lit(side, 100, 0.12, 0.7)}, ${rgb(BLACK)}`, bar: rgb([11, 13, 21]), milky: 0.95, clouds: 0.7, glow: 0.7 };
  const top = fromHsl(h, s * 0.74, 0.19);
  const mid = fromHsl(bh, bs * 0.82, 0.092);
  return {
    ...common,
    base: `${lit(side, 100, 0.21, 0.8)}, ${gradient((v) => nightAt(v, top, mid, low))}`,
    bar: rgb(fromHsl(bh, bs * 0.72, 0.085)),
  };
}

/** "#rgb", "#rrggbb" or "rgb(…)", as a theme writes them. */
export function parseColor(value: string): Rgb | null {
  const v = value.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(v);
  const long = /^#([0-9a-f]{6})/i.exec(v);
  const full = short ? short[1]!.replace(/./g, "$&$&") : long?.[1];
  if (full) return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
  const parts = /^rgba?\(([^)]+)\)/i.exec(v)?.[1]?.split(/[\s,/]+/).slice(0, 3).map(Number);
  return parts?.length === 3 && parts.every(Number.isFinite) ? (parts as Rgb) : null;
}

/* ── The stars ────────────────────────────────────────────────────── */

/** Degrees a second. The near stars go faster than the far ones: that is the depth. */
export const SPEEDS = [0.3, 0.52, 0.86] as const;
/** The gold dust, nearer than any star. */
export const DUST = 3;
/** A star of your own, and a light on its way to one. Both are given where they stand on the screen. */
export const MINE = 4;
export const FLYING = 5;
/**
 * Numbers kept for each star: distance from the pole, angle, size, depth, phase, twinkle (below zero: one that
 * slowly swells and fades), warmth (0 amber … 1 blue-white; GOLD and ROSE are for dust and for your own), light.
 */
export const STRIDE = 8;
export const GOLD = 2;
export const ROSE = 3;
const DEG = Math.PI / 180;
const MARGIN = 20;

export type SkyShape = {
  w: number;
  h: number;
  /** The sky wheels round this point, below the right corner: looking east, where the stars rise. */
  pole: [number, number];
  /** Stars rise into this slice past one edge and leave it past the other, both off the screen. Degrees. */
  from: number;
  span: number;
  /** The nearest and farthest the screen reaches from the pole. */
  near: number;
  far: number;
  /** The Milky Way: an arch round the pole, so the turning sky streams along it and it never leaves the screen. */
  arch: number;
  /** Half its width. */
  breadth: number;
};

/** The way from the pole, in degrees, from -360 to 0: nothing on the screen lies where that jumps. */
const wayOf = (dx: number, dy: number) => {
  const a = Math.atan2(dy, dx) / DEG;
  return a > 0 ? a - 360 : a;
};

export function skyShape(w: number, h: number): SkyShape {
  const long = Math.hypot(w, h) * 0.97;
  const pole: [number, number] = [w / 2 + long * 0.82, h / 2 + long * 0.57];
  // The page lifts the sky as it scrolls, so it goes on a little below the screen.
  const corners = [[-MARGIN, -MARGIN], [w + MARGIN, -MARGIN], [-MARGIN, h + 100], [w + MARGIN, h + 100]].map(([x, y]) => [x! - pole[0], y! - pole[1]] as const);
  const ways = corners.map(([x, y]) => wayOf(x, y));
  const from = Math.min(...ways) - 1;
  const reach = corners.map(([x, y]) => Math.hypot(x, y));
  return { w, h, pole, from, span: Math.max(...ways) + 1 - from, near: Math.min(...reach) - MARGIN, far: Math.max(...reach) + MARGIN, arch: long * 0.985, breadth: Math.min(150 + w * 0.05, 230) };
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** How far a page scrolled this far has lifted each depth: a little, and never more than the sky reaches. */
export const lift = (scroll: number, depth: number) => 60 * (1 - Math.exp(-Math.max(0, scroll) / 1200)) * (0.5 + 0.5 * depth);

/** Where a star stands `t` seconds in. The shader does the same sum. */
export function starAt(map: Float32Array, i: number, shape: SkyShape, t: number, scroll = 0): [number, number] {
  const o = i * STRIDE;
  const depth = map[o + 3]!;
  if (depth === DUST) {
    const v = map[o + 5]!;
    const ph = map[o + 4]!;
    return [
      mod(map[o]! - v * 0.72 * t + 9 * Math.sin(t * 0.31 + ph), shape.w + 40) - 20,
      mod(map[o + 1]! - v * t + 6 * Math.sin(t * 0.23 + ph * 2) - scroll * 0.3, shape.h + 40) - 20,
    ];
  }
  const a = (shape.from + mod(map[o + 1]! + SPEEDS[depth]! * t, shape.span)) * DEG;
  return [shape.pole[0] + map[o]! * Math.cos(a), shape.pole[1] + map[o]! * Math.sin(a) - lift(scroll, depth)];
}

/** الثريا, and الجبّار with its belt, sword, amber shoulder and blue foot. Each: across, down, size, warmth. */
const PLEIADES: Array<[number, number, number, number?]> = [[0, 0, 1.5], [-7, 3, 1.1], [-4, -6, 1.15], [5, -5, 1.1], [9, 1, 1.05], [-11, -3, 0.9], [2, 7, 0.7], [-1, -11, 0.6]];
const ORION: Array<[number, number, number, number?]> = [[-20, -34, 2.1, 0.08], [16, -30, 1.4, 0.9], [-6, 0, 1.3, 0.95], [0, -2, 1.35, 0.95], [6, -4, 1.3, 0.95], [-14, 32, 1.25, 0.9], [22, 28, 2.2, 1], [1, 8, 0.6, 0.6], [2, 13, 0.75, 0.6]];

export type StarMapOptions = { figures?: { pleiades: boolean; orion: boolean }; /** A thinner sky, for a phone that cannot keep up. */ thin?: boolean };

/** Motes of dust in the air, for a screen of this size. */
export const dustCount = (w: number, h: number) => Math.round(Math.min((w * h) / 2600, 360));

/**
 * The same stars on every phone of the same size, in the proportions of the real sky: for every star that catches
 * the eye there are a hundred that hardly show. Most stand along the Milky Way; the few bright ones, anywhere.
 */
export function starMap(shape: SkyShape, { figures = { pleiades: false, orion: false }, thin = false }: StarMapOptions = {}): Float32Array {
  const { w, h, pole, from, span, near, far, arch, breadth } = shape;
  const r = seededRandom(1448);
  const bell = () => r() + r() + r() - 1.5;
  const out: number[] = [];
  const count = Math.round(Math.min(((far * far - near * near) * span * DEG) / 2 / (thin ? 110 : 34), thin ? 9000 : 30_000));
  // Cool stars are common and dim, hot ones rare and bright: so the bright ones are mostly blue-white, with a few old amber giants.
  const warmth = (bright: boolean) => (bright ? (r() < 0.22 ? r() * 0.22 : 0.5 + 0.5 * r()) : 0.22 + 0.6 * (r() + r()) / 2);
  const put = (dist: number, way: number, flux: number) => {
    const bright = flux >= 1;
    const depth = flux > 2.6 ? 2 : flux > 0.55 && r() < 0.6 ? 1 : 0;
    const heat = warmth(bright);
    // Some of the old giants swell and fade, once in eight seconds or so.
    const beat = bright && heat < 0.16 ? -(0.6 + r() * 0.5) : 1.1 + r() * 2.8;
    out.push(dist, way, bright ? Math.min(1.02 + 0.46 * Math.log(flux), 2.6) : 0.48 + 0.44 * flux, depth, r() * TAU, beat, heat, Math.min(1, flux ** 0.72));
  };
  for (let i = 0; i < count; i++) {
    const along = r() < 0.5;
    const dist = along ? arch + bell() * breadth * 1.15 : Math.sqrt(near * near + r() * (far * far - near * near));
    // Ten times fainter, thirty times as many: how light spreads over the stars we see.
    const flux = 0.1 * (1 - r()) ** -0.6;
    put(dist, r() * span, along ? Math.min(flux, 1.6) : flux);
  }
  // Families of young stars, close together: two small ones in the Milky Way, and a tight one apart from it.
  for (const [dist, way, many, wide] of [[arch + breadth * 0.35, 0.3, 46, 34], [arch - breadth * 0.5, 0.72, 34, 24], [arch + breadth * 1.7, 0.5, 60, 13]] as const) {
    for (let i = 0; i < many; i++) put(dist + bell() * wide, span * way + (bell() * wide) / dist / DEG, 0.16 * (1 - r()) ** -0.5);
  }
  const figure = (cx: number, cy: number, z: number, stars: typeof PLEIADES) => {
    for (const [x, y, size, heat] of stars) {
      const dx = cx + x * z - pole[0];
      const dy = cy + y * z - pole[1];
      out.push(Math.hypot(dx, dy), mod(wayOf(dx, dy) - from, span), size, 1, r() * TAU, 1 + r() * 2, heat ?? 0.92, size < 1 ? 0.45 + size * 0.45 : 1);
    }
  };
  if (figures.pleiades) figure(w * 0.87, h * 0.106, 1, PLEIADES);
  if (figures.orion) figure(w * 0.7, h * 0.56, 1.5, ORION);
  // Motes: most as fine as a point, a few so near the eye that they are only a soft round light.
  for (let i = 0; i < dustCount(w, h); i++) {
    const close = r() < 0.06;
    const m = r() ** 2.2;
    out.push(r() * (w + 40), r() * (h + 40), close ? 30 + r() * 34 : 2.6 + m * 6, DUST, r() * TAU, close ? 20 + r() * 12 : 5 + m * 14, r() < 0.85 ? GOLD : ROSE, close ? 0.05 + r() * 0.05 : 0.35 + m * 0.5);
  }
  return new Float32Array(out);
}

/** Points of a picture of clouds that stand far above, or far below, all four round them. Clouds are smooth: these are wrong. */
export function loneTexels(px: Uint8Array, w: number, h: number): number {
  let lone = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      for (let c = 0; c < 4; c++) {
        const i = (y * w + x) * 4 + c;
        const v = px[i]!;
        const left = px[i - 4]!;
        if (Math.abs(v - left) <= 40) continue;
        const [right, down, up] = [px[i + 4]!, px[i - w * 4]!, px[i + w * 4]!];
        if (v > Math.max(left, right, down, up) + 40 || v < Math.min(left, right, down, up) - 40) {
          lone += 1;
          break;
        }
      }
    }
  }
  return lone;
}

/* ── The quiet places ─────────────────────────────────────────────── */

/** Middle, half its size, and how round its corners are. */
export type QuietBox = { x: number; y: number; hw: number; hh: number; round: number };
/** A place reaches this far past its words, and the stars come back over this many pixels more. */
export const QUIET_PAD = 5;
export const QUIET_EDGE = 11;
/** The most light a star keeps behind a word, 0 to 1. The dots of the letters are twenty times as bright, and more. */
export const FAINT = 0.03;

/** 0 behind a word, 1 clear of all of them. The painters do the same sum, in a picture of their own. */
export function openness(boxes: readonly QuietBox[], x: number, y: number): number {
  let open = 1;
  for (const b of boxes) {
    const qx = Math.abs(x - b.x) - b.hw - QUIET_PAD + b.round;
    const qy = Math.abs(y - b.y) - b.hh - QUIET_PAD + b.round;
    const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - b.round;
    open *= smooth(0, QUIET_EDGE, d);
    if (!open) return 0;
  }
  return open;
}

/** How much of the Moon may show: it fades before a word reaches it. */
export function moonRoom(boxes: readonly QuietBox[], x: number, y: number, r: number): number {
  let room = 1;
  for (const b of boxes) {
    const d = Math.hypot(Math.max(Math.abs(x - b.x) - b.hw, 0), Math.max(Math.abs(y - b.y) - b.hh, 0));
    room = Math.min(room, smooth(r * 0.82, r * 1.22, d));
  }
  return room;
}

const joined = (a: QuietBox, b: QuietBox): QuietBox => {
  const x0 = Math.min(a.x - a.hw, b.x - b.hw);
  const x1 = Math.max(a.x + a.hw, b.x + b.hw);
  const y0 = Math.min(a.y - a.hh, b.y - b.hh);
  const y1 = Math.max(a.y + a.hh, b.y + b.hh);
  return { ...a, x: (x0 + x1) / 2, hw: (x1 - x0) / 2, y: (y0 + y1) / 2, hh: (y1 - y0) / 2 };
};
const area = (b: QuietBox) => b.hw * b.hh;

/**
 * The words of one line, and the lines of one paragraph, become one box: wherever
 * the box round them is hardly more than the words themselves. It is measured
 * against the words, never against a box already joined, or one patch would grow
 * and grow until it covered the screen.
 */
export function gatherBoxes(raw: readonly QuietBox[]): QuietBox[] {
  const out: Array<{ box: QuietBox; ink: number }> = [];
  for (const next of raw) {
    let box = { ...next };
    let ink = area(next);
    for (let i = out.length - 1; i >= 0; i--) {
      const other = out[i]!;
      const both = joined(other.box, box);
      if (area(both) > (other.ink + ink) * MOST_AIR) continue;
      out.splice(i, 1);
      box = both;
      ink += other.ink;
      i = out.length;
    }
    out.push({ box, ink });
  }
  return out.map((o) => o.box);
}
/** A joined box may be this much larger than the words in it. */
export const MOST_AIR = 1.35;

/** Those nearest to the middle of the screen, when there are more than can be looked through. */
export function nearestBoxes(boxes: QuietBox[], h: number, max: number): QuietBox[] {
  if (boxes.length <= max) return boxes;
  const away = (b: QuietBox) => Math.max(0, Math.abs(b.y - h / 2) - b.hh);
  return boxes.map((b, i) => [away(b), i, b] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map((x) => x[2]);
}

export { clamp, lerp, smooth };
