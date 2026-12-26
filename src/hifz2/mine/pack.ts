/**
 * Sound made small, to be kept: Opus, in packets of 20 ms, made and read by the browser's own coder (WebCodecs), 32
 * kilobits a second, twice what a voice message has. A page is about half a megabyte. Where there is no such coder (an
 * iPhone before iOS 26) it is kept in four bits a sample, twice as large, by a way simple enough to stand here.
 */

export type Packed = {
  coder: "opus" | "adpcm";
  /** Samples a second. */
  rate: number;
  bytes: Uint8Array;
  /** Where each packet ends among the bytes: a packet is one frame, 20 ms. */
  ends: Uint32Array;
};

const BITS = 32_000;
/** One packet (seconds). */
const FRAME_S = 0.02;

const opus = (rate: number) => ({ codec: "opus", sampleRate: rate, numberOfChannels: 1 });

let can: Promise<boolean> | null = null;
/** Is there an Opus coder here, both ways? Asked once. */
export function hasOpus(): Promise<boolean> {
  can ??= (async () => {
    if (typeof AudioEncoder === "undefined" || typeof AudioDecoder === "undefined") return false;
    const [made, read] = await Promise.all([AudioEncoder.isConfigSupported({ ...opus(16_000), bitrate: BITS }), AudioDecoder.isConfigSupported(opus(16_000))]);
    return made.supported === true && read.supported === true;
  })().catch(() => false);
  return can;
}

/** Sound between -1 and 1, made small. */
export async function pack(sound: Float32Array, rate: number): Promise<Packed> {
  if (await hasOpus()) {
    try {
      return await packOpus(sound, rate);
    } catch {
      // Its coder has a bad day: the simple way always works.
    }
  }
  return packAdpcm(sound, rate);
}

/** And back. The rate may be another than it was made with. */
export async function unpack(p: Packed, from = 0, to = p.ends.length): Promise<{ sound: Float32Array<ArrayBuffer>; rate: number }> {
  return p.coder === "opus" ? unpackOpus(p, from, to) : { sound: unpackAdpcm(p, from, to), rate: p.rate };
}

// ——— Opus ———

async function packOpus(sound: Float32Array, rate: number): Promise<Packed> {
  const frame = Math.round(rate * FRAME_S);
  const packets: Uint8Array[] = [];
  let failed: unknown = null;
  const coder = new AudioEncoder({
    output: (chunk) => {
      const b = new Uint8Array(chunk.byteLength);
      chunk.copyTo(b);
      packets.push(b);
    },
    error: (e) => (failed = e),
  });
  try {
    coder.configure({ ...opus(rate), bitrate: BITS, opus: { frameDuration: FRAME_S * 1e6, complexity: 9 } });
    const count = Math.ceil(sound.length / frame);
    // Half a second at a time, and never more than a few seconds waiting.
    const step = 25;
    for (let f = 0; f < count && !failed; f += step) {
      const data = new Float32Array(Math.min(step, count - f) * frame);
      data.set(sound.subarray(f * frame, Math.min(sound.length, f * frame + data.length)));
      const audio = new AudioData({ format: "f32", sampleRate: rate, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round(f * FRAME_S * 1e6), data });
      coder.encode(audio);
      audio.close();
      while (coder.encodeQueueSize > 8 && !failed) await new Promise((r) => setTimeout(r, 0));
    }
    await coder.flush();
    if (failed) throw failed;
    // A coder may hold back a packet, or give one more for what it still had.
    if (packets.length < count) throw new Error(`opus: ${packets.length} of ${count}`);
    packets.length = count;
  } finally {
    if (coder.state !== "closed") coder.close();
  }
  return { coder: "opus", rate, ...joined(packets) };
}

function joined(packets: Uint8Array[]): Pick<Packed, "bytes" | "ends"> {
  const ends = new Uint32Array(packets.length);
  const bytes = new Uint8Array(packets.reduce((n, b) => n + b.length, 0));
  let at = 0;
  packets.forEach((b, i) => {
    bytes.set(b, at);
    at += b.length;
    ends[i] = at;
  });
  return { bytes, ends };
}

/** One packet's bytes. */
export const packet = (p: Packed, i: number): Uint8Array => p.bytes.subarray(i ? p.ends[i - 1]! : 0, p.ends[i]!);

/** The coder needs a moment to find its way in: so many packets before the first one asked for. */
const WARM = 16;

async function unpackOpus(p: Packed, from: number, to: number): Promise<{ sound: Float32Array<ArrayBuffer>; rate: number }> {
  const first = Math.max(0, from - WARM);
  const parts: Float32Array[] = [];
  let rate = p.rate;
  let failed: unknown = null;
  const coder = new AudioDecoder({
    output: (audio) => {
      rate = audio.sampleRate;
      const x = new Float32Array(audio.numberOfFrames);
      audio.copyTo(x, { planeIndex: 0, format: "f32-planar" });
      parts.push(x);
      audio.close();
    },
    error: (e) => (failed = e),
  });
  try {
    coder.configure(opus(p.rate));
    for (let i = first; i < to && !failed; i++) {
      coder.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round((i - first) * FRAME_S * 1e6), duration: FRAME_S * 1e6, data: packet(p, i).slice() }));
      while (coder.decodeQueueSize > 400 && !failed) await new Promise((r) => setTimeout(r, 0));
    }
    await coder.flush();
    if (failed) throw failed;
  } finally {
    if (coder.state !== "closed") coder.close();
  }
  // The coder reads everything at 48 kHz. There is nothing above what went in, so of three samples one is enough.
  const each = rate > p.rate && rate % p.rate === 0 ? rate / p.rate : 1;
  const all = parts.reduce((n, x) => n + x.length, 0);
  const skip = Math.round((from - first) * FRAME_S * rate);
  const sound = new Float32Array(Math.max(0, Math.floor((all - skip) / each)));
  let at = 0;
  let k = 0;
  for (const x of parts) {
    for (let i = Math.max(0, skip + k * each - at); i < x.length && k < sound.length; i += each) sound[k++] = x[i]!;
    at += x.length;
  }
  return { sound, rate: rate / each };
}

// ——— Four bits a sample (IMA ADPCM) ———

const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const MOVES = [-1, -1, -1, -1, 2, 4, 6, 8];
const clip = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** What a code says after what was before it. */
function next(value: number, index: number, code: number): [value: number, index: number] {
  const step = STEPS[index]!;
  let d = step >> 3;
  if (code & 4) d += step;
  if (code & 2) d += step >> 1;
  if (code & 1) d += step >> 2;
  return [clip(value + (code & 8 ? -d : d), -32768, 32767), clip(index + MOVES[code & 7]!, 0, 88)];
}

/** Each packet begins with where it stands (three bytes), so that it can be read by itself. */
export function packAdpcm(sound: Float32Array, rate: number): Packed {
  const frame = Math.round(rate * FRAME_S);
  const count = Math.ceil(sound.length / frame);
  const size = 3 + Math.ceil(frame / 2);
  const bytes = new Uint8Array(count * size);
  const ends = Uint32Array.from({ length: count }, (_, i) => (i + 1) * size);
  let value = 0;
  let index = 0;
  for (let f = 0; f < count; f++) {
    const at = f * size;
    bytes[at] = value & 255;
    bytes[at + 1] = (value >> 8) & 255;
    bytes[at + 2] = index;
    for (let i = 0; i < frame; i++) {
      const v = clip(Math.round((sound[f * frame + i] ?? 0) * 32767), -32768, 32767);
      const step = STEPS[index]!;
      let d = v - value;
      let code = 0;
      if (d < 0) {
        code = 8;
        d = -d;
      }
      if (d >= step) {
        code |= 4;
        d -= step;
      }
      if (d >= step >> 1) {
        code |= 2;
        d -= step >> 1;
      }
      if (d >= step >> 2) code |= 1;
      [value, index] = next(value, index, code);
      bytes[at + 3 + (i >> 1)]! |= i & 1 ? code << 4 : code;
    }
  }
  return { coder: "adpcm", rate, bytes, ends };
}

function unpackAdpcm(p: Packed, from: number, to: number): Float32Array<ArrayBuffer> {
  const frame = Math.round(p.rate * FRAME_S);
  const out = new Float32Array(Math.max(0, to - from) * frame);
  let k = 0;
  for (let f = from; f < to; f++) {
    const b = packet(p, f);
    let value = ((b[0]! | (b[1]! << 8)) << 16) >> 16;
    let index = b[2]!;
    for (let i = 0; i < frame; i++) {
      [value, index] = next(value, index, (b[3 + (i >> 1)]! >> (i & 1 ? 4 : 0)) & 15);
      out[k++] = value / 32768;
    }
  }
  return out;
}
