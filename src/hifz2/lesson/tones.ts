/**
 * The lesson's own signs, for whoever has closed their eyes. Drops of water and no melody:
 * one is «دورك», two are «صحيحة», three say that an ayah is yours. The knock on wood
 * (voice.ts) is still the alert.
 */
import { sounding } from "../voice";

export type Tones = {
  /** Each gives back how long it lasts (ms). */
  yours: () => number;
  right: () => number;
  taken: () => number;
};

/** One drop: a tone that slips upwards as it goes, over within a tenth of a second. */
function drop(ctx: AudioContext, at: number, hz: number, height: number): void {
  const tone = ctx.createOscillator();
  const gain = ctx.createGain();
  tone.frequency.setValueAtTime(hz, at);
  tone.frequency.exponentialRampToValueAtTime(hz * 1.9, at + 0.055);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(height, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
  tone.connect(gain).connect(ctx.destination);
  tone.start(at);
  tone.stop(at + 0.14);
}

/** Drops one after the other, [when (s), how high (Hz), how loud]. */
function drops(list: Array<[number, number, number]>): number {
  const ctx = sounding();
  if (!ctx) return 0;
  const now = ctx.currentTime + 0.01;
  for (const [at, hz, height] of list) drop(ctx, now + at, hz, height);
  return Math.max(...list.map(([at]) => at)) * 1000 + 140;
}

export const tones: Tones = {
  yours: () => drops([[0, 620, 0.2]]),
  right: () => drops([[0, 560, 0.13], [0.11, 760, 0.15]]),
  taken: () => drops([[0, 480, 0.14], [0.14, 640, 0.15], [0.28, 860, 0.17]]),
};
