/**
 * Just enough of how an MP3 file is made to take a few seconds out of the middle of it:
 * where its sound begins, how many bytes a moment takes, and where a frame starts.
 */

/** Kilobits a second, by the number in a frame's head: for the first kind of file, and for the second. */
const FIRST = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const SECOND = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

export type Frame = { kbps: number; rate: number; bytes: number };

/** The head of a frame at this byte, or null when none is there. */
export function frameAt(b: Uint8Array, i: number): Frame | null {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1]! & 0xe0) !== 0xe0) return null;
  const kind = (b[i + 1]! >> 3) & 3;
  const layer = (b[i + 1]! >> 1) & 3;
  const kbps = b[i + 2]! >> 4;
  const rate = (b[i + 2]! >> 2) & 3;
  if (kind === 1 || layer !== 1 || kbps === 0 || kbps === 15 || rate === 3) return null;
  const k = (kind === 3 ? FIRST : SECOND)[kbps]!;
  const r = RATES[kind]![rate]!;
  return { kbps: k, rate: r, bytes: Math.floor(((kind === 3 ? 144 : 72) * k * 1000) / r) + ((b[i + 2]! >> 1) & 1) };
}

/** The first byte from `from` on where a frame begins, and another right after it. */
export function nextFrame(b: Uint8Array, from: number): number {
  for (let i = from; i < b.length - 4; i++) {
    const f = frameAt(b, i);
    if (!f) continue;
    const g = frameAt(b, i + f.bytes);
    if (g && g.rate === f.rate) return i;
  }
  return -1;
}

/**
 * Only what is sound, frame after frame, in as many parts as it was joined from. Where two pieces of a recording
 * were joined there may be some stray bytes (before an-Nisa' 10, in al-Husary's teaching recitation), and the first
 * frame after them leans on one that is not there: a decoder gives nothing of what follows, unless it begins anew.
 */
export function partsOf(b: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let from = nextFrame(b, 0); from >= 0; ) {
    let to = from;
    for (let f = frameAt(b, to); f && to + f.bytes <= b.length; f = frameAt(b, to)) to += f.bytes;
    out.push(b.slice(from, to));
    from = to < b.length ? nextFrame(b, to + 1) : -1;
  }
  return out;
}

/** Bytes that a tag takes at the head of the file, its picture among them. */
export const tagBytes = (b: Uint8Array): number => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 ? 10 + (((b[6]! & 127) << 21) | ((b[7]! & 127) << 14) | ((b[8]! & 127) << 7) | (b[9]! & 127)) : 0);

/** Where the sound begins, and how many bytes a millisecond takes. */
export type Layout = { start: number; perMs: number };

/** From the first bytes of its sound (at `start` in the file): null when every moment does not take the same, for then nothing can be found by counting. */
export function layoutOf(b: Uint8Array, start: number): Layout | null {
  const first = nextFrame(b, 0);
  if (first < 0) return null;
  const f = frameAt(b, first)!;
  let head = "";
  for (let i = first; i < Math.min(b.length, first + f.bytes); i++) head += String.fromCharCode(b[i]!);
  if (/Xing|VBRI/.test(head)) return null;
  // The first frame may only describe the file; those after it carry the sound.
  for (let i = first + f.bytes; ; ) {
    const g = frameAt(b, i);
    if (!g) break;
    if (g.kbps !== f.kbps) return null;
    i += g.bytes;
  }
  return { start: start + first, perMs: f.kbps / 8 };
}
