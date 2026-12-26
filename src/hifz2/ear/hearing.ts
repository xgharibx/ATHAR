/**
 * Sound in, the model's sounds out. Every step it listens to the last few seconds,
 * with a little of what follows, and settles only the new part. If the device is
 * slow the steps grow by themselves, so it never falls behind for long.
 */
import { CLASSES } from "./sounds";
import { BANDS, HALF, HOP, Mel, SIZE } from "./mel";
import type { Listener } from "./listener";

/** The model: 80 bands by an even number of moments in, half as many frames of 43 log-probabilities out. */
export type Model = (mel: Float32Array, moments: number) => Promise<Float32Array>;

/** Seconds, in frames of 20 ms. `behind` is less on a slow device. */
export const WINDOWS = { behind: 300, ahead: 30, hop: 20, most: 100, edge: 20 };
export type Windows = typeof WINDOWS;

/** One frame: 20 ms at 16 kHz. */
export const FRAME = 320;

/**
 * How far back to listen when the device cannot keep up: six seconds, then four, then
 * three. Each costs a little: of a thousand right words one or two more are doubted.
 */
const LESS: Record<number, number> = { 300: 200, 200: 150 };
/** So much of the time it has for a step may be spent on it, over this many steps. */
const BUSY = 0.75;
const OVER = 12;
/** The last minute of sound is kept, to hear a moment again. */
const KEEP = 60 * 50;
/** The longest stretch that is heard again. */
const MOST = 750;
/** When it is asked to hurry, all but the last tenth of a second is settled: in that much a voice may have begun again. */
const SOON = 5;

export class Hearing {
  private readonly model: Model;
  private readonly w: Windows;
  private readonly listener: Listener;
  private readonly mel = new Mel();
  private readonly sound = new Float32Array(KEEP * FRAME);
  private samples = 0;
  private readonly moments = new Float32Array(KEEP * 2 * BANDS);
  private made = 0;
  private readonly x = new Float32Array(SIZE);
  settled = 0;
  steps = 0;
  /** Asked to hurry: what was heard before this frame is settled without waiting for what follows. */
  private soon = 0;

  private readonly clock: () => number;
  /** Since the last look at the pace: steps, the time they took, and the sound they settled (ms). */
  private pace = { steps: 0, took: 0, had: 0 };

  constructor(model: Model, listener: Listener, windows: Partial<Windows> = {}, clock: () => number = () => performance.now()) {
    this.model = model;
    this.listener = listener;
    this.clock = clock;
    this.w = { ...WINDOWS, ...windows };
    listener.second = (from, to, view) => this.again(from, to, view);
    listener.loud = (frame) => this.loud(frame);
  }

  /** How loud a frame is, in decibels. */
  private loud(frame: number): number {
    const { sound } = this;
    let e = 0;
    for (let i = 0; i < FRAME; i++) {
      const v = sound[(frame * FRAME + i) % sound.length]!;
      e += Math.fround(v * v);
    }
    return Math.fround(10 * Math.log10(e / FRAME + 1e-10));
  }

  /** New sound, 16 kHz, between -1 and 1. */
  feed(pcm: Float32Array): void {
    const { sound } = this;
    for (let i = 0; i < pcm.length; i++) sound[(this.samples + i) % sound.length] = pcm[i]!;
    this.samples += pcm.length;
  }
  /** Frames heard so far. */
  get heard(): number {
    return Math.floor(this.samples / FRAME);
  }

  /** The voice has stopped: what was said is settled now. Nothing is added to the sound, so whoever goes on in that very moment is heard as they are. */
  hurry(): void {
    this.soon = this.heard - SOON;
  }

  /** One step, when there is enough new sound. False when it must wait. With `last`, what is left is settled without waiting for more. */
  async step(last: boolean): Promise<boolean> {
    const { w, listener } = this;
    const have = this.heard;
    const sure = have - (last ? 0 : w.ahead);
    let hop = Math.min(w.most, Math.max(sure, this.soon) - this.settled);
    if (hop < (last ? 1 : this.soon > sure ? 5 : w.hop)) return false;
    if (!last) hop -= hop % 5;
    const began = this.clock();
    const from = Math.max(0, this.settled - w.behind);
    const to = Math.min(have, this.settled + hop + w.ahead);
    const lp = await this.run(from, to, 0);
    const skip = w.edge + this.settled - from;
    await listener.hear(lp, skip, hop);
    this.settled += hop;
    listener.peek(lp, skip + hop, to - this.settled);
    this.steps++;
    this.keepUp(this.clock() - began, hop * 20);
    return true;
  }

  /** Too slow for this device? Then it listens less far back. */
  private keepUp(took: number, had: number): void {
    const { pace, w } = this;
    pace.steps++;
    pace.took += took;
    pace.had += had;
    if (pace.steps < OVER) return;
    if (pace.took > BUSY * pace.had) w.behind = LESS[w.behind] ?? w.behind;
    this.pace = { steps: 0, took: 0, had: 0 };
  }

  /** The sound of frames [from, to), as long as it is still kept: to let the reciter hear himself. */
  clip(from: number, to: number): Float32Array | null {
    const { sound } = this;
    const a = Math.max(0, from) * FRAME;
    const b = Math.min(to * FRAME, this.samples);
    if (b <= a || a < this.samples - sound.length) return null;
    const out = new Float32Array(b - a);
    for (let i = a; i < b; i++) out[i - a] = sound[i % sound.length]!;
    return out;
  }

  /**
   * The same moment heard again, with sound on both sides of it. The second time
   * (`view` 1) the model begins elsewhere, by half a frame as well: what it only
   * fancied it will not fancy again.
   */
  private async again(from: number, to: number, view: number): Promise<Float32Array | null> {
    const have = this.heard;
    const a = Math.max(0, from - (view === 0 ? 150 : 85));
    const b = Math.min(have, to + (view === 0 ? 75 : 50));
    if (to > have || a < have - KEEP + 100 || b - a > MOST) return null;
    const lp = await this.run(a, b, view);
    const at = (this.w.edge + from - a) * CLASSES;
    return lp.slice(at, at + (to - from) * CLASSES);
  }

  private async run(from: number, to: number, half: number): Promise<Float32Array> {
    const { w, x, moments, mel } = this;
    // Moments whose sound is all here are computed once and kept; the last two or three are made up with silence, for now.
    const have = this.samples;
    const whole = Math.trunc((have - HALF) / HOP);
    const slot = (m: number) => (m % (KEEP * 2)) * BANDS;
    for (; this.made <= whole; this.made++) {
      this.cut(this.made, have);
      mel.moment(x, moments, slot(this.made));
    }
    const n = (to - from) * 2;
    const edge = w.edge * 2;
    const T = n + 2 * edge;
    const input = new Float32Array(BANDS * T);
    const one = new Float32Array(BANDS);
    let max = -10;
    for (let i = 0; i < n; i++) {
      const m = from * 2 + half + i;
      let src = moments;
      let at = slot(m);
      if (m >= this.made) {
        this.cut(m, have);
        mel.moment(x, one, 0);
        src = one;
        at = 0;
      }
      for (let b = 0; b < BANDS; b++) {
        const v = src[at + b]!;
        input[b * T + edge + i] = v;
        if (v > max) max = v;
      }
    }
    const low = Math.fround(max - 8);
    for (let b = 0; b < BANDS; b++) {
      const row = b * T;
      for (let i = 0; i < T; i++) {
        const v = i < edge || i >= edge + n ? -10 : input[row + i]!;
        input[row + i] = Math.fround((v < low ? low : v) + 4) / 4;
      }
    }
    return this.model(input, T);
  }

  /** The 400 samples around a moment, with silence where there is no sound yet. */
  private cut(moment: number, have: number): void {
    const { x, sound } = this;
    const a = moment * HOP - HALF;
    for (let i = 0; i < SIZE; i++) {
      const s = a + i;
      x[i] = s < 0 || s >= have ? 0 : sound[s % sound.length]!;
    }
  }
}
