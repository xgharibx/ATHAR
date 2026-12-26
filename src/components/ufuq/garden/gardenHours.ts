/**
 * Which light the garden stands in at this minute. The person's choice of day
 * or night always wins: each has lights of its own, and the garden passes
 * through them as the real prayer times do.
 *
 * Night: from Maghrib amber and violet until the red leaves the sky at Isha,
 * then night, then the glow of Fajr behind the mosque until the sun rises.
 * Day: the sun on the hills, the day, the long low light of Asr, and the sun on
 * the hills again before Maghrib.
 */
import { smooth } from "@/components/ufuq/garden/gardenNoise";
import type { SpriteMode } from "@/components/ufuq/garden/gardenSprites";
import type { SkyTimes } from "@/lib/skyTimes";

export type Hour = "night" | "fajr" | "maghrib" | "day" | "sunrise" | "asr";
/** Between two lights: `t` of the way from one to the other. */
export type HourBlend = { from: Hour; to: Hour; t: number };

/** Minutes one light takes to become the next. */
export const TURN = 20;
/** Lights painted on the way: one about every two and a half minutes. */
const STEPS = 8;

export const plainHour = (mode: SpriteMode): HourBlend => ({ from: mode, to: mode, t: 0 });
/** The one of the two that is nearer: what the page's own colours follow. */
export const nearestHour = (h: HourBlend): Hour => (h.t > 0.5 ? h.to : h.from);
export const hourKey = (h: HourBlend) => (h.t ? `${h.from}>${h.to}:${h.t}` : h.from);

function keyframes(times: SkyTimes, side: SpriteMode, dusk: boolean): Array<[number, Hour]> {
  // One after the other from Fajr on, even where Isha falls after midnight.
  let last = times.fajr;
  const [sunrise, asr, maghrib, isha] = [times.sunrise, times.asr, times.maghrib, times.isha].map((at) => {
    while (at < last) at += 1440;
    last = at;
    return at;
  });
  if (side === "night") {
    const dawn = Math.min(TURN, (sunrise - times.fajr) / 2);
    const fading = Math.min(TURN, (isha - maghrib) / 2);
    return [
      [times.fajr, "night"], [times.fajr + dawn, "fajr"],
      [sunrise, "fajr"], [sunrise + TURN, "night"],
      ...(dusk ? [
        [maghrib - TURN, "night"], [maghrib, "maghrib"],
        [isha - fading, "maghrib"], [isha, "night"],
      ] satisfies Array<[number, Hour]> : []),
    ];
  }
  return [
    [sunrise - TURN, "day"], [sunrise, "sunrise"],
    [sunrise + 15, "sunrise"], [sunrise + 15 + TURN, "day"],
    [asr, "day"], [asr + TURN, "asr"],
    [maghrib - TURN - 5, "asr"], [maghrib - 5, "sunrise"],
    [maghrib, "sunrise"], [maghrib + TURN, "day"],
  ];
}

/**
 * The light at `minute` of the day, for a garden shown by day or by night.
 * `dusk: false`: a night chosen outright, beside a dusk that can be chosen too, is night at Maghrib as well.
 */
export function gardenHour(minute: number, times: SkyTimes, side: SpriteMode, dusk = true): HourBlend {
  const keys = keyframes(times, side, dusk);
  const start = keys[0][0];
  const now = start + ((((minute - start) % 1440) + 1440) % 1440);
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1][0] <= now) i += 1;
  const [at, from] = keys[i];
  const [until, to] = keys[i + 1] ?? [Infinity, from];
  if (from === to || until <= at) return { from, to: from, t: 0 };
  const t = Math.round(smooth(at, until, now) * STEPS) / STEPS;
  return t <= 0 ? { from, to: from, t: 0 } : t >= 1 ? { from: to, to, t: 0 } : { from, to, t };
}
