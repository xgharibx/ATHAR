/**
 * The sound of a sitting exactly as the ear took it in, so that a frame of the listener is a frame here: for «مصحفي
 * بصوتي», and gone when its record is closed. On Android the app holds it (Tape.java); here it is in memory.
 */

/** One frame: 20 ms at 16 kHz. */
export const FRAME = 320;
export const RATE = 16_000;

export type Tape = {
  /** How loud each frame was, from the first one on, in decibels. */
  levels: () => Promise<Float32Array>;
  /** Frames [from, to), 16 bits; null when they are not all there. */
  read: (from: number, to: number) => Promise<Int16Array | null>;
  drop: () => void;
};

/** Ten seconds in one piece. */
const PIECE = 500 * FRAME;

/** Levels are kept in halves of a decibel above -100, a byte for each frame. */
const byteOf = (energy: number): number => Math.max(0, Math.min(255, Math.round(2 * (100 + 10 * Math.log10(energy / FRAME + 1e-10)))));
const decibels = (bytes: Uint8Array): Float32Array => Float32Array.from(bytes, (b) => b / 2 - 100);

/** In memory: the last `minutes` of it. */
export class MemoryTape implements Tape {
  private pieces: Array<Int16Array | null> = [];
  private samples = 0;
  private readonly most: number;
  private loud = new Uint8Array(3000);
  private frames = 0;
  /** Of the frame that is not full yet. */
  private sum = 0;

  constructor(minutes: number) {
    this.most = Math.ceil((minutes * 60 * RATE) / PIECE);
  }

  add(pcm: Float32Array): void {
    const { pieces, most } = this;
    for (let i = 0; i < pcm.length; ) {
      const k = this.samples % PIECE;
      if (k === 0) {
        pieces.push(new Int16Array(PIECE));
        if (pieces.length > most) pieces[pieces.length - most - 1] = null;
      }
      const piece = pieces[pieces.length - 1]!;
      const n = Math.min(PIECE - k, pcm.length - i);
      for (let j = 0; j < n; j++) {
        const v = Math.max(-32768, Math.min(32767, Math.round(pcm[i + j]! * 32768)));
        piece[k + j] = v;
        this.sum += (v / 32768) ** 2;
        if ((this.samples + j + 1) % FRAME === 0) this.measured();
      }
      this.samples += n;
      i += n;
    }
  }
  private measured(): void {
    if (this.frames === this.loud.length) {
      const more = new Uint8Array(this.frames * 2);
      more.set(this.loud);
      this.loud = more;
    }
    this.loud[this.frames++] = byteOf(this.sum);
    this.sum = 0;
  }

  async levels(): Promise<Float32Array> {
    return decibels(this.loud.subarray(0, this.frames));
  }

  async read(from: number, to: number): Promise<Int16Array | null> {
    const [a, z] = [from * FRAME, to * FRAME];
    if (from < 0 || to <= from || z > this.samples) return null;
    const out = new Int16Array(z - a);
    for (let i = a; i < z; ) {
      const piece = this.pieces[Math.floor(i / PIECE)];
      if (!piece) return null;
      const k = i % PIECE;
      const n = Math.min(PIECE - k, z - i);
      out.set(piece.subarray(k, k + n), i - a);
      i += n;
    }
    return out;
  }

  drop(): void {
    this.pieces = [];
    this.samples = this.frames = this.sum = 0;
  }
}

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
/** 16-bit sound as the app hands it over. */
export const soundOf = (base64: string): Int16Array => new Int16Array(bytesOf(base64).buffer);
/** And how loud its frames were. */
export const levelsOf = (base64: string): Float32Array => decibels(bytesOf(base64));

/** So many frames come over at once from the app: eight seconds. In larger pieces the page stands still while it takes them. */
const PART = 400;

/** One that the app holds, read in parts. */
export function appTape(part: (from: number, to: number) => Promise<{ pcm?: string }>, levels: () => Promise<Float32Array>, drop: () => void): Tape {
  return {
    levels,
    read: async (from, to) => {
      const out = new Int16Array(Math.max(0, to - from) * FRAME);
      for (let a = from; a < to; a += PART) {
        const { pcm } = await part(a, Math.min(to, a + PART));
        if (!pcm) return null;
        out.set(soundOf(pcm), (a - from) * FRAME);
      }
      return out.length ? out : null;
    },
    drop,
  };
}
