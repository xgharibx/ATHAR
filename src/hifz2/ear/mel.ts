/**
 * What the model sees: 80 bands of loudness, 100 times a second, exactly as it was
 * trained (Whisper's features at 16 kHz: a 400-sample Hann window every 160 samples,
 * Slaney bands, log10). Each moment is computed once and kept (hearing.ts).
 */
export const BANDS = 80;
export const SIZE = 400;
export const HOP = 160;
export const HALF = SIZE / 2;
const BINS = HALF + 1;
const RADIX = [4, 2, 5, 5];

const WINDOW = new Float64Array(SIZE);
const COS = new Float64Array(SIZE);
const SIN = new Float64Array(SIZE);
for (let i = 0; i < SIZE; i++) {
  const a = (2 * Math.PI * i) / SIZE;
  WINDOW[i] = 0.5 - 0.5 * Math.cos(a);
  COS[i] = Math.cos(a);
  SIN[i] = -Math.sin(a);
}

const FROM = new Int32Array(BANDS);
const WEIGHT: Float32Array[] = [];
{
  const top = 45.245640471924965;
  const step = 200 / 3;
  const bend = 1000 / step;
  const log = Math.log(6.4) / 27;
  const f = Array.from({ length: BANDS + 2 }, (_, i) => {
    const m = (top * i) / (BANDS + 1);
    return m >= bend ? 1000 * Math.exp(log * (m - bend)) : step * m;
  });
  for (let b = 0; b < BANDS; b++) {
    const w = new Float32Array(BINS);
    let lo = BINS;
    let hi = -1;
    for (let k = 0; k < BINS; k++) {
      const hz = (k * 16000) / SIZE;
      const v = (Math.max(0, Math.min((hz - f[b]!) / (f[b + 1]! - f[b]!), (f[b + 2]! - hz) / (f[b + 2]! - f[b + 1]!))) * 2) / (f[b + 2]! - f[b]!);
      w[k] = v;
      if (v > 0) {
        lo = Math.min(lo, k);
        hi = k;
      }
    }
    FROM[b] = lo;
    WEIGHT.push(w.slice(lo, Math.max(lo, hi + 1)));
  }
}

export class Mel {
  private re = new Float64Array(HALF);
  private im = new Float64Array(HALF);
  private re2 = new Float64Array(HALF);
  private im2 = new Float64Array(HALF);
  private readonly power = new Float32Array(BINS);

  /** One moment: 400 samples to 80 numbers, written to `out[at…]`. */
  moment(x: Float32Array, out: Float32Array, at: number): void {
    for (let i = 0; i < HALF; i++) {
      this.re[i] = x[2 * i]! * WINDOW[2 * i]!;
      this.im[i] = x[2 * i + 1]! * WINDOW[2 * i + 1]!;
    }
    this.fft();
    const { re, im, power } = this;
    for (let k = 0; k <= HALF; k++) {
      const a = k % HALF;
      const b = (HALF - k) % HALF;
      const er = (re[a]! + re[b]!) / 2;
      const ei = (im[a]! - im[b]!) / 2;
      const or = (im[a]! + im[b]!) / 2;
      const oi = (re[b]! - re[a]!) / 2;
      const c = COS[k]!;
      const s = SIN[k]!;
      const r = er + or * c - oi * s;
      const i = ei + or * s + oi * c;
      power[k] = r * r + i * i;
    }
    for (let b = 0; b < BANDS; b++) {
      const w = WEIGHT[b]!;
      const f = FROM[b]!;
      let sum = 0;
      for (let k = 0; k < w.length; k++) sum += Math.fround(w[k]! * power[f + k]!);
      out[at + b] = Math.log10(Math.max(sum, 1e-10));
    }
  }

  /** 200 complex points, by fours, twos and fives (Stockham: no reordering at the end). */
  private fft(): void {
    let n = HALF;
    let s = 1;
    for (const r of RADIX) {
      const { re, im, re2, im2 } = this;
      const m = n / r;
      const turn = SIZE / r;
      const whole = SIZE / n;
      for (let p = 0; p < m; p++) {
        for (let j = 0; j < r; j++) {
          const tw = (p * j * whole) % SIZE;
          const tc = COS[tw]!;
          const ts = SIN[tw]!;
          for (let q = 0; q < s; q++) {
            let sr = 0;
            let si = 0;
            for (let k = 0; k < r; k++) {
              const a = (j * k * turn) % SIZE;
              const z = q + s * (p + k * m);
              const c = COS[a]!;
              const d = SIN[a]!;
              sr += re[z]! * c - im[z]! * d;
              si += re[z]! * d + im[z]! * c;
            }
            const z = q + s * (r * p + j);
            re2[z] = sr * tc - si * ts;
            im2[z] = sr * ts + si * tc;
          }
        }
      }
      this.re = re2;
      this.re2 = re;
      this.im = im2;
      this.im2 = im;
      n = m;
      s *= r;
    }
  }
}
