/** Down to the listener's 16 kHz as the sound comes, block by block, without a seam between two blocks. */
export class Resampler {
  private readonly ratio: number;
  private readonly width: number;
  /** The tail of the last block, still needed, and where the next sample falls in what follows it. */
  private kept = new Float32Array(0);
  private at = 0;

  constructor(rate: number) {
    this.ratio = rate / 16000;
    // A short moving average first, so nothing above 8 kHz folds back into the voice.
    this.width = Math.max(1, Math.round(this.ratio));
    this.at = this.width - 1;
  }

  push(block: Float32Array): Float32Array {
    if (this.ratio === 1) return block;
    const { ratio, width } = this;
    const all = new Float32Array(this.kept.length + block.length);
    all.set(this.kept);
    all.set(block, this.kept.length);
    /** The average of the `width` samples that end at i. */
    const smooth = (i: number) => {
      let s = 0;
      for (let k = 0; k < width; k++) s += all[i - k]!;
      return s / width;
    };
    const out: number[] = [];
    let x = this.at;
    while (Math.floor(x) + 1 < all.length) {
      const i = Math.floor(x);
      const f = x - i;
      out.push(smooth(i) * (1 - f) + (f > 0 ? smooth(i + 1) * f : 0));
      x += ratio;
    }
    const drop = Math.min(all.length, Math.max(0, Math.floor(x) - width + 1));
    this.kept = all.slice(drop);
    this.at = x - drop;
    return Float32Array.from(out);
  }
}
