/**
 * What the open sky (HorizonGl.ts) needs to know of the light of the hour, as plain
 * numbers under the names its shaders use. Two lights then blend number by number, so
 * the sky passes from one to the next in step with the garden: the sun sinks, the Moon
 * comes, and every cloud changes colour where it is.
 */
import { clamp, hex, lerp, smooth, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";

export type SkyLook = Readonly<Record<string, readonly number[]>>;

/** A colour as the lights write it: "#rrggbb", or "rgba(…)" once two of them have blended. */
function rgbOf(color: string): Rgb {
  if (color[0] === "#") return hex(color);
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b];
}
const part = (c: Rgb) => c.map((v) => v / 255);

/** The Moon gives this colour to the clouds round it. */
const MOONLIGHT: Rgb = [214, 226, 255];
/** Above this share of the sky the Moon and the sun belong to the top of the page, and leave with it; below it they stand on the hills. */
const leaves = (y: number) => smooth(0.45, 0.25, y);

export function skyLook(light: SceneLight): SkyLook {
  const day = light.mode === "day" ? 1 : 0;
  const { body, glow, horizon, cloud } = light;
  const look: Record<string, readonly number[]> = {
    // Each stop of the sky, and how far down it is.
    down: light.sky.slice(1, 5).map(([at]) => at),
    glow: part(glow.color), glowA: [glow.a], reach: [glow.reach],
    low: part(horizon.color), lowA: [horizon.a], lowOn: [Math.min(1, horizon.a * 1.5)],
    sunAt: [body.x, body.y, leaves(body.y)], sun: [day],
    moonAt: [body.x, body.y, leaves(body.y)], moon: [day ? 0 : 1], moonlit: [day ? 0 : light.moon],
    // How low the sun stands: the lower, the warmer.
    warm: [smooth(0.25, 0.9, body.y) * day],
    stars: [light.stars], rays: [light.beam],
    lit: part(cloud.lit), shade: part(cloud.shade), fog: part(light.fog),
    gleam: part(day ? glow.color : MOONLIGHT),
    dark: [light.dark], cover: [-0.02 + 0.05 * horizon.a + 0.035 * day], ice: [lerp(1, 0.8, day)], edge: [lerp(0.2, 0.13, day)], body: [lerp(0.86, 0.96, day)],
  };
  light.sky.forEach(([, color], i) => { look[`c${i}`] = part(rgbOf(color)); });
  return look;
}

/** `t` of the way from one look to another. What is not in one of them (a sun, a Moon) does not travel: it only comes or goes. */
export function mixLook(a: SkyLook, b: SkyLook, t: number): SkyLook {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out: Record<string, readonly number[]> = {};
  for (const name of Object.keys(b)) out[name] = b[name]!.map((v, i) => lerp(a[name]![i]!, v, t));
  for (const [place, there] of [["sunAt", "sun"], ["moonAt", "moon"]] as const) {
    if (!a[there]![0]) out[place] = b[place]!;
    else if (!b[there]![0]) out[place] = a[place]!;
  }
  return out;
}

/** Whether nobody could tell the one from the other. */
export const sameLook = (a: SkyLook, b: SkyLook): boolean =>
  a === b || Object.keys(b).every((name) => b[name]!.every((v, i) => Math.abs(v - (a[name]?.[i] ?? NaN)) < 0.002));

/** The same sky in plain colours, for behind the moving one until it comes. */
export function plainSky(light: SceneLight, ground: number): string {
  return `linear-gradient(180deg, ${light.sky.map(([at, color]) => `${color} ${Math.round(at * ground)}px`).join(", ")})`;
}

/** How cloudy a day is, 0 to 1: each day its own, never empty and never shut. */
export function weatherOf(day: number): number {
  // The golden ratio spreads any row of days evenly.
  return lerp(0.42, 0.74, clamp((day * 0.6180339887) % 1));
}
