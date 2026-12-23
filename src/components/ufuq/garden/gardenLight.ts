/**
 * The light of the hour. Sky, clouds, hills, mosque, trees and meadow all take
 * their colours from here, so everything in the garden stands under one light:
 * the sun, tonight's Moon as bright as it really is, or the glow of Fajr and
 * Maghrib behind the mosque. gardenHours.ts says which light it is.
 */
import { clamp, css, hex, lerp, mixRgb, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { MEADOW_THEMES, type MeadowTheme } from "@/components/ufuq/garden/meadow";
import type { Grade } from "@/components/ufuq/garden/spriteGrade";
import type { Hour, HourBlend } from "@/components/ufuq/garden/gardenHours";
import type { SpriteMode } from "@/components/ufuq/garden/gardenSprites";
import type { ModelLight } from "@/components/ufuq/garden/gardenModels";

export type SceneLight = {
  mode: SpriteMode;
  /** From the top of the sky to the hills: always as many stops, so two skies can blend. */
  sky: Array<[number, string]>;
  /** Where the Moon or the sun stands: shares of the width and of the sky's height. */
  body: { x: number; y: number };
  /** The sky warmed or whitened around it. */
  glow: { color: Rgb; reach: number; a: number };
  /** The glow behind the mosque before sunrise and after sunset. */
  horizon: { color: Rgb; a: number };
  /** Sunbeams, 0 → 1 and over. */
  beam: number;
  /** Toward the light, for shading what is round: right, up, to the eye. */
  dir: [number, number, number];
  /** What the light multiplies daylight colours by, and the edge it draws. */
  mult: Rgb;
  rim: Rgb;
  rimA: number;
  /** Far, middle and near hills, and the air between them. */
  ridge: [Rgb, Rgb, Rgb];
  fog: Rgb;
  fogA: number;
  mosque: { base: Rgb; edge: Rgb };
  /** What falls on the models: the mosque, its bostan and the trees. */
  model: ModelLight;
  /** Lamps in the windows, 0 → 1. */
  lamp: number;
  cloud: { lit: Rgb; shade: Rgb };
  /** Stars, 0 → 1 and a little over on a moonless night. */
  stars: number;
  /** How much of the Moon is lit, 0 → 1 (0 by day). */
  moon: number;
  /** How dark it is: fireflies come out with it. 0 by day, 1 at night. */
  dark: number;
  /** How awake the flowers are that close at night, 0 → 1. */
  awake: number;
  /** Dew on open roses, from Fajr until the sun has risen. */
  dew: number;
  field: MeadowTheme;
  /** What this hour adds to a flower painted by plain day or night. */
  grade: Grade;
  /** The window on «السبحة», which looks closer: its sky, hills, air, mosque and grass. */
  bed: { sky: [Rgb, Rgb, Rgb]; ridge: [Rgb, Rgb]; fog: Rgb; mosque: Rgb; field: MeadowTheme };
};

const AS_PAINTED: Grade = { mul: [255, 255, 255], add: [0, 0, 0] };

const DAY: SceneLight = {
  mode: "day",
  sky: [[0, "#5e97dc"], [0.1, "#6ca3e1"], [0.34, "#8fbeec"], [0.68, "#c6e1f5"], [0.9, "#e6f1f1"], [1, "#f6f2de"]],
  body: { x: 0.2, y: 0.17 },
  glow: { color: hex("#ffefc6"), reach: 0.7, a: 0.55 },
  horizon: { color: hex("#fff0cf"), a: 0 },
  beam: 1,
  dir: [-0.55, 0.62, 0.56],
  mult: [255, 250, 238],
  rim: [255, 246, 200],
  rimA: 0.36,
  ridge: [hex("#a9c6dc"), hex("#8bb5ba"), hex("#74a583")],
  fog: [250, 248, 230],
  fogA: 0.32,
  mosque: { base: hex("#88a9cc"), edge: hex("#c3d5e6") },
  model: { high: [2.45, 2.3, 2], low: [0, 0, 0], sky: [0.62, 0.76, 0.96], lamp: [0, 0, 0], water: [0.42, 0.62, 0.86], air: [0.8, 0.9, 0.98], airA: 0.2 },
  lamp: 0,
  cloud: { lit: [255, 253, 246], shade: [152, 174, 208] },
  stars: 0,
  moon: 0,
  dark: 0,
  awake: 1,
  dew: 0,
  field: { ...MEADOW_THEMES.day, far: hex("#8fbb95") },
  grade: AS_PAINTED,
  bed: {
    sky: [hex("#8fc0ec"), hex("#c9e4f5"), hex("#f6f2dc")],
    ridge: [hex("#a9c6dc"), hex("#7fae96")],
    fog: [250, 248, 226],
    mosque: hex("#8fb0d2"),
    field: MEADOW_THEMES.day,
  },
};

/** The sun on the hills: just risen, or about to set. */
const SUNRISE: SceneLight = {
  ...DAY,
  sky: [[0, "#6d9fdb"], [0.1, "#83b0e2"], [0.34, "#b3d0ea"], [0.68, "#efdfcd"], [0.9, "#fcd9a2"], [1, "#ffe8b8"]],
  body: { x: 0.27, y: 0.885 },
  glow: { color: hex("#ffd58c"), reach: 0.95, a: 0.72 },
  horizon: { color: hex("#ffcf8a"), a: 0.4 },
  beam: 0.75,
  dir: [-0.8, 0.26, 0.54],
  mult: [255, 233, 208],
  rim: [255, 224, 164],
  rimA: 0.5,
  ridge: [hex("#cbc5d2"), hex("#a8b2ae"), hex("#87a37f")],
  fog: [255, 238, 210],
  fogA: 0.52,
  mosque: { base: hex("#8f93b6"), edge: hex("#c9b2bb") },
  model: { high: [0.2, 0.16, 0.12], low: [2.3, 1.62, 1.02], sky: [0.5, 0.54, 0.7], lamp: [0.1, 0.07, 0.03], water: [0.86, 0.68, 0.52], air: [0.98, 0.86, 0.74], airA: 0.3 },
  cloud: { lit: [255, 226, 194], shade: [172, 150, 186] },
  awake: 0.75,
  dew: 1,
  field: { root: hex("#1a3418"), mid: hex("#457f38"), tip: hex("#b4c85c"), sheen: hex("#fff0b4"), far: hex("#b7c09a"), tint: [1, 0.93, 0.82] },
  grade: { mul: [255, 239, 222], add: [14, 7, 0] },
  bed: {
    sky: [hex("#b9d3ea"), hex("#f3dfc6"), hex("#ffe4b0")],
    ridge: [hex("#cbc5d2"), hex("#9bae98")],
    fog: [255, 238, 210],
    mosque: hex("#a5a7c2"),
    field: { root: hex("#1a3418"), mid: hex("#457f38"), tip: hex("#b4c85c"), sheen: hex("#fff0b4"), far: hex("#b7c09a"), tint: [1, 0.93, 0.82] },
  },
};

/** العصر: long, low and golden, the sun behind the palm. */
const ASR_FIELD: MeadowTheme = { root: hex("#17341a"), mid: hex("#4c8434"), tip: hex("#bccb50"), sheen: hex("#fff3a6"), far: hex("#b0ba84"), tint: [1, 0.95, 0.8] };
const ASR: SceneLight = {
  ...DAY,
  sky: [[0, "#5a8fd2"], [0.1, "#6d9fdb"], [0.34, "#a6c4e6"], [0.68, "#f1d9c2"], [0.9, "#fad398"], [1, "#fde0a8"]],
  body: { x: 0.17, y: 0.46 },
  glow: { color: hex("#ffd59a"), reach: 0.95, a: 0.66 },
  horizon: { color: hex("#ffd690"), a: 0.2 },
  beam: 1.25,
  dir: [-0.74, 0.4, 0.54],
  mult: [255, 238, 202],
  rim: [255, 222, 140],
  rimA: 0.55,
  ridge: [hex("#bcc3cc"), hex("#a0b29c"), hex("#86a26a")],
  fog: [255, 236, 196],
  fogA: 0.34,
  mosque: { base: hex("#8c99b8"), edge: hex("#c4bab9") },
  model: { high: [0.5, 0.42, 0.28], low: [2.6, 1.98, 1.16], sky: [0.5, 0.58, 0.72], lamp: [0, 0, 0], water: [0.78, 0.68, 0.48], air: [0.98, 0.88, 0.7], airA: 0.2 },
  cloud: { lit: [255, 240, 204], shade: [158, 156, 188] },
  field: ASR_FIELD,
  grade: { mul: [255, 243, 216], add: [14, 9, 0] },
  bed: {
    sky: [hex("#aecbe6"), hex("#efe0c0"), hex("#fce4ac")],
    ridge: [hex("#bcc3cc"), hex("#93ab84")],
    fog: [255, 236, 196],
    mosque: hex("#a0abc6"),
    field: ASR_FIELD,
  },
};

/** The night under a Moon this bright: silver at the full, deep and starry without it. */
function night(lit: number): SceneLight {
  const m = clamp(lit);
  return {
    mode: "night",
    sky: [[0, "#010207"], [0.08, "#030613"], [0.34, "#070e26"], [0.64, "#0e1c42"], [0.87, "#1c305c"], [1, "#344a74"]],
    body: { x: 0.22, y: 0.2 },
    glow: { color: hex("#4d68a8"), reach: 0.62, a: 0.3 * m },
    horizon: { color: hex("#5a72a8"), a: 0 },
    beam: 0,
    dir: [-0.55, 0.62, 0.56],
    mult: mixRgb([46, 62, 98], [66, 86, 128], m),
    rim: [176, 204, 255],
    rimA: lerp(0.08, 0.5, m),
    ridge: [hex("#273d6b"), hex("#182a51"), hex("#0d1d39")],
    fog: [112, 138, 192],
    fogA: lerp(0.14, 0.26, m),
    mosque: { base: hex("#1a2b54"), edge: mixRgb(hex("#223663"), hex("#46608f"), m) },
    model: { high: [0.17 * m, 0.235 * m, 0.4 * m], low: [0, 0, 0], sky: [0.04, 0.06, 0.12], lamp: [1.6, 0.96, 0.42], water: [0.03, 0.055, 0.13], air: [0.045, 0.075, 0.17], airA: 0.2 },
    lamp: 1,
    cloud: { lit: mixRgb([110, 124, 164], [196, 210, 242], m), shade: [58, 76, 122] },
    stars: lerp(1.3, 1, m),
    moon: m,
    dark: 1,
    awake: 0,
    dew: 0,
    field: {
      ...MEADOW_THEMES.night,
      mid: hex("#08211f"),
      tip: mixRgb(hex("#1c3f3e"), hex("#2c5a57"), m),
      sheen: mixRgb(hex("#4c6e7a"), hex("#86abbd"), m),
      far: hex("#1c3150"),
    },
    grade: AS_PAINTED,
    bed: {
      sky: [hex("#0a1330"), hex("#1a2d5a"), hex("#3d5580")],
      ridge: [hex("#2b4272"), hex("#152648")],
      fog: [122, 150, 205],
      mosque: hex("#1c2f58"),
      field: MEADOW_THEMES.night,
    },
  };
}

/** Before the sun: indigo above, rose, then gold behind the mosque, the last stars, and thick mist. */
function fajr(lit: number): SceneLight {
  const n = night(lit);
  const field: MeadowTheme = { root: hex("#050c14"), mid: hex("#122c2e"), tip: hex("#486b6a"), sheen: hex("#cfc6d2"), far: hex("#575a86"), tint: [0.42, 0.46, 0.56] };
  return {
    ...n,
    sky: [[0, "#060a20"], [0.08, "#0a1030"], [0.34, "#1a2656"], [0.64, "#454578"], [0.87, "#b98590"], [1, "#f4cf9a"]],
    glow: { ...n.glow, a: 0.14 * n.moon },
    horizon: { color: hex("#ffd9a0"), a: 0.55 },
    dir: [-0.5, 0.42, 0.6],
    mult: [98, 100, 134],
    rim: [255, 212, 190],
    rimA: 0.34,
    ridge: [hex("#77749e"), hex("#454a76"), hex("#222c50")],
    fog: [214, 186, 206],
    fogA: 0.72,
    mosque: { base: hex("#272c56"), edge: hex("#7d728f") },
    model: { high: [0.03, 0.035, 0.06], low: [0.12, 0.085, 0.1], sky: [0.16, 0.16, 0.28], lamp: [1.4, 0.85, 0.37], water: [0.36, 0.26, 0.29], air: [0.36, 0.28, 0.44], airA: 0.3 },
    lamp: 0.9,
    cloud: { lit: [255, 194, 184], shade: [92, 90, 140] },
    stars: 0.42,
    moon: n.moon * 0.7,
    dark: 0.4,
    dew: 1,
    field,
    grade: { mul: [255, 238, 236], add: [18, 8, 8] },
    bed: {
      sky: [hex("#2a3266"), hex("#8f6c8a"), hex("#f0c598")],
      ridge: [hex("#6d6c98"), hex("#333c66")],
      fog: [214, 186, 206],
      mosque: hex("#2f3562"),
      field,
    },
  };
}

/** After the sun: amber behind the mosque, violet above it, and the lamps just lit. */
function maghrib(lit: number): SceneLight {
  const n = night(lit);
  const field: MeadowTheme = { root: hex("#080c12"), mid: hex("#1b2a28"), tip: hex("#5b5c46"), sheen: hex("#e2b48a"), far: hex("#573c5a"), tint: [0.56, 0.46, 0.48] };
  return {
    ...n,
    sky: [[0, "#070a20"], [0.08, "#0d1032"], [0.34, "#231d4e"], [0.64, "#4c2f62"], [0.87, "#ac5658"], [1, "#f2a45e"]],
    glow: { ...n.glow, a: 0.12 * n.moon },
    horizon: { color: hex("#ffa659"), a: 0.6 },
    dir: [-0.6, 0.3, 0.6],
    mult: [116, 92, 112],
    rim: [255, 172, 112],
    rimA: 0.42,
    ridge: [hex("#74466a"), hex("#3e2a50"), hex("#211d3a")],
    fog: [226, 142, 116],
    fogA: 0.34,
    mosque: { base: hex("#2b2042"), edge: hex("#84505c") },
    model: { high: [0.02, 0.02, 0.04], low: [0.44, 0.19, 0.12], sky: [0.2, 0.15, 0.25], lamp: [1.45, 0.88, 0.38], water: [0.55, 0.25, 0.18], air: [0.5, 0.23, 0.22], airA: 0.24 },
    lamp: 0.85,
    cloud: { lit: [255, 156, 108], shade: [96, 60, 102] },
    stars: 0.24,
    moon: n.moon * 0.65,
    dark: 0.55,
    awake: 0.5,
    field,
    grade: { mul: [255, 226, 214], add: [30, 12, 2] },
    bed: {
      sky: [hex("#3a2656"), hex("#8f4a5c"), hex("#f0a062")],
      ridge: [hex("#6d4366"), hex("#32254a")],
      fog: [226, 142, 116],
      mosque: hex("#33244a"),
      field,
    },
  };
}

const lightOf = (hour: Hour, lit: number): SceneLight => {
  switch (hour) {
    case "night": return night(lit);
    case "fajr": return fajr(lit);
    case "maghrib": return maghrib(lit);
    case "sunrise": return SUNRISE;
    case "asr": return ASR;
    default: return DAY;
  }
};

/** Everything between two lights of one side: numbers and colours, one by one. */
function blend<T>(a: T, b: T, t: number): T {
  if (typeof a === "number") return lerp(a, b as number, t) as T;
  if (typeof a === "string") return (a[0] === "#" ? css(mixRgb(hex(a), hex(b as string), t)) : a) as T;
  if (Array.isArray(a)) return a.map((v, i) => blend(v, (b as unknown[])[i], t)) as T;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(a as object)) out[key] = blend((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], t);
  return out as T;
}

/** `lit`: the share of the Moon's face that is lit tonight. */
export function sceneLight(hour: HourBlend, lit: number): SceneLight {
  const from = lightOf(hour.from, lit);
  return hour.t ? blend(from, lightOf(hour.to, lit), hour.t) : from;
}
