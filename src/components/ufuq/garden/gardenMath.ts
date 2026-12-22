/**
 * The arithmetic behind «الحديقة»: a seeded random source so every phone
 * gets the same garden for its size, the real phase of tonight's moon,
 * and how many flowers today's dhikr has planted.
 *
 * Kept free of the DOM so it can be tested on its own.
 */

/** Small, fast, seeded PRNG (mulberry32). Same seed, same garden. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mean synodic month, new moon to new moon, in days. */
export const SYNODIC_MONTH = 29.530588853;
/** A known new moon: 2000-01-06 18:14 UTC. */
const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14);

/**
 * Where the moon is in its month, 0 → 1: 0 new, 0.25 first quarter, 0.5 full,
 * 0.75 last quarter. The mean model is within about a day, which is what the
 * eye can tell.
 */
export function moonPhase(date: Date): number {
  const days = (date.getTime() - NEW_MOON_EPOCH_MS) / 86_400_000;
  const phase = (days / SYNODIC_MONTH) % 1;
  return phase < 0 ? phase + 1 : phase;
}

/** Share of the disc that is lit, 0 → 1. */
export function moonIllumination(phase: number): number {
  return (1 - Math.cos(2 * Math.PI * phase)) / 2;
}

/** Whether الثريا and الجبّار are up in the evening, by month (0 = January). */
export function eveningFigures(month: number): { pleiades: boolean; orion: boolean } {
  return { pleiades: month >= 9 || month <= 3, orion: month === 11 || month <= 3 };
}

/**
 * Flowers in today's garden. A garden always blooms (the base), and every
 * remembrance plants more: «غِراسها سبحان الله…». It grows quickly at first
 * and gently after, up to what fits on a phone.
 */
export function bloomTarget(tasbeehToday: number, dhikrToday: number): number {
  const deeds = Math.max(0, tasbeehToday) + Math.max(0, dhikrToday) * 3;
  return Math.min(64, 14 + Math.floor(Math.sqrt(deeds) * 2.2));
}

/** Night in the garden: after Maghrib (or Isha) until Fajr. */
export function isNightByNextPrayer(nextPrayerAr: string | null | undefined, hour: number): boolean {
  const name = nextPrayerAr ?? "";
  if (name.includes("الفجر") || name.includes("العشاء")) return true;
  if (name.includes("الظهر") || name.includes("العصر") || name.includes("المغرب")) return false;
  return hour >= 18 || hour < 5;
}
