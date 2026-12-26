/** The person's own voice as one sound, and as a file to give away: a recitation for their sheikh, a page for their family. */
import type { QuranSounds } from "../ear/quran";
import { framesOf } from "./best";
import { toMp4, type Sample, type SoundTrack } from "./mp4";
import { toOgg } from "./ogg";
import { hasOpus, pack, unpack } from "./pack";
import { quietBefore, type Part } from "./player";
import { getSound } from "./store";

/** One sound, and its words: which, and when each begins (seconds). */
export type Speech = { sound: Float32Array<ArrayBuffer>; rate: number; words: Array<[word: number, at: number]> };

/** Between two pieces of different sittings (seconds). */
const BETWEEN = 0.35;

/** The person's own pieces one after the other. */
export async function speech(q: QuranSounds, parts: Part[]): Promise<Speech | null> {
  const out: Float32Array[] = [];
  const words: Array<[number, number]> = [];
  let rate = 16_000;
  let at = 0;
  let before: Part | null = null;
  for (const p of parts) {
    if (!p.take) continue;
    const kept = await getSound(p.take.id);
    if (!kept) return null;
    const x = await unpack(kept);
    if (out.length && x.rate !== rate) return null;
    rate = x.rate;
    const { take } = p;
    const [a, z] = framesOf(take, p.from, p.to, q.words).map((f) => (f > 0 && f < take.frames ? quietBefore(x.sound, rate, f) : f)) as [number, number];
    if (before && !(before.take!.at === take.at && before.to === p.from)) {
      const silence = new Float32Array(Math.round(BETWEEN * rate));
      out.push(silence);
      at += silence.length;
    }
    const n = rate / 50;
    const sound = x.sound.subarray(a * n, Math.min(x.sound.length, z * n));
    take.word.forEach((w, k) => {
      const f = take.start[k]!;
      if (f >= a && f < z && w < q.words) words.push([w, at / rate + (f - a) / 50]);
    });
    out.push(sound);
    at += sound.length;
    before = p;
  }
  if (!out.length) return null;
  const sound = new Float32Array(at);
  let k = 0;
  for (const x of out) {
    sound.set(x, k);
    k += x.length;
  }
  return { sound, rate, words };
}

const AAC = { codec: "mp4a.40.2", sampleRate: 48_000, numberOfChannels: 1, bitrate: 96_000 };

/** The kind of sound that every phone plays, made by the device's own coder; null where it has none. */
export async function aac(s: Pick<Speech, "sound" | "rate">): Promise<SoundTrack | null> {
  if (typeof AudioEncoder === "undefined" || typeof OfflineAudioContext === "undefined") return null;
  try {
    if (!(await AudioEncoder.isConfigSupported(AAC)).supported) return null;
    const ctx = new OfflineAudioContext(1, Math.max(1, Math.round((s.sound.length / s.rate) * AAC.sampleRate)), AAC.sampleRate);
    const buffer = ctx.createBuffer(1, s.sound.length, s.rate);
    buffer.copyToChannel(s.sound, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
    const pcm = (await ctx.startRendering()).getChannelData(0);
    const samples: Sample[] = [];
    let config: Uint8Array | null = null;
    let failed: unknown = null;
    const coder = new AudioEncoder({
      output: (chunk, meta) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        samples.push({ bytes, length: 1024 });
        const d = meta?.decoderConfig?.description;
        if (d) config = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice();
      },
      error: (e) => (failed = e),
    });
    try {
      coder.configure(AAC);
      const step = 48 * 1024;
      for (let i = 0; i < pcm.length && !failed; i += step) {
        const data = pcm.slice(i, i + step);
        const audio = new AudioData({ format: "f32", sampleRate: AAC.sampleRate, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round((i / AAC.sampleRate) * 1e6), data });
        coder.encode(audio);
        audio.close();
        while (coder.encodeQueueSize > 8 && !failed) await new Promise((r) => setTimeout(r, 0));
      }
      await coder.flush();
    } finally {
      if (coder.state !== "closed") coder.close();
    }
    if (failed || !samples.length) return null;
    // AAC-LC, 48 kHz, one channel: what its configuration says, for a coder that does not tell.
    return { rate: AAC.sampleRate, config: config ?? new Uint8Array([0x11, 0x88]), samples, bits: AAC.bitrate };
  } catch {
    return null;
  }
}

/** Plain sound, for where nothing smaller can be made. */
function wav(s: Pick<Speech, "sound" | "rate">): Blob {
  const head = new DataView(new ArrayBuffer(44));
  const text = (at: number, x: string) => Array.from(x).forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  head.setUint32(4, 36 + s.sound.length * 2, true);
  text(8, "WAVEfmt ");
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, s.rate, true);
  head.setUint32(28, s.rate * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  text(36, "data");
  head.setUint32(40, s.sound.length * 2, true);
  return new Blob([head, Int16Array.from(s.sound, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767))))], { type: "audio/wav" });
}

/** The sound as a file: what every phone plays if this one can make it; else what every messenger plays; else as it is. */
export async function soundFile(s: Speech, name: string): Promise<File> {
  const track = await aac(s);
  if (track) return new File(toMp4(track), `${name}.m4a`, { type: "audio/mp4" });
  if (await hasOpus()) return new File([toOgg(await pack(s.sound, s.rate), name)], `${name}.ogg`, { type: "audio/ogg" });
  return new File([wav(s)], `${name}.wav`, { type: "audio/wav" });
}
