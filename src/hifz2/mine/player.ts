/**
 * The mushaf in one's own voice, heard: its pieces one after the other, each word told as it is said. What nobody has
 * said yet on a page the reciter says, if he is asked to; a longer gap is passed over.
 */
import type { QuranSounds } from "../ear/quran";
import { sameSurah } from "../words";
import { sounding, type ReciterVoice } from "../voice";
import { framesOf, type Placed, type Take } from "./best";
import { unpack, type Packed } from "./pack";
import { getSound } from "./store";

/** Words [from, to): said by the person themself, or, without a take, by the reciter. */
export type Part = { take: Take | null; from: number; to: number };

/** A gap no longer than this is filled: a page. */
const PAGE = 220;

/** What is heard from a word on: everything that is there, in the order of the mushaf; `by`: how each page is made up. */
export function programme(q: QuranSounds, by: Map<number, Placed[]>, word: number, filled: boolean): Part[] {
  const all = [...by].sort((a, b) => a[0] - b[0]).flatMap(([, placed]) => placed);
  const out: Part[] = [];
  for (const p of all) {
    if (p.to <= word) continue;
    const from = Math.max(p.from, word);
    const last = out[out.length - 1];
    const gap = last ? last.to : word;
    if (filled && gap < from && from - gap <= PAGE) {
      // The reciter reads one surah at a time.
      for (let a = gap; a < from; ) {
        let z = a + 1;
        while (z < from && sameSurah(q, a, z)) z++;
        out.push({ take: null, from: a, to: z });
        a = z;
      }
    }
    out.push({ take: p.take, from, to: p.to });
  }
  return out;
}

/** Between two pieces of different sittings (seconds), and the edge where a piece is begun in the middle. */
const BETWEEN = 0.3;
const EDGE = 0.012;
/** The next piece is made ready so long before this one is over. */
const AHEAD = 0.5;
/** So much is unpacked at once (frames): little at first, so that the voice comes at once; and so much sound lies ready while it plays (seconds). */
const FIRST = 200;
const NEXT = 750;
const READY = 12;
/** So many pieces stay at hand, packed: half a megabyte each. */
const KEPT = 6;

/** The quietest frame shortly before this one: a word is known a little after it begins. */
export function quietBefore(sound: Float32Array, rate: number, frame: number): number {
  const n = Math.round(rate / 50);
  let best = frame;
  let least = Infinity;
  for (let f = Math.max(0, frame - 14); f <= frame; f++) {
    let e = 0;
    for (let i = f * n; i < Math.min(sound.length, (f + 1) * n); i++) e += sound[i]! ** 2;
    if (e < least) {
      least = e;
      best = f;
    }
  }
  return best;
}

export class OwnVoice {
  private readonly q: QuranSounds;
  private readonly reciter: ReciterVoice;
  private readonly kept = new Map<number, Promise<Packed | null>>();
  private turn = 0;
  private stops: Array<() => void> = [];

  constructor(q: QuranSounds, reciter: ReciterVoice) {
    this.q = q;
    this.reciter = reciter;
  }

  private sound(id: number): Promise<Packed | null> {
    let x = this.kept.get(id);
    if (!x) {
      x = getSound(id).catch(() => null);
      this.kept.set(id, x);
      void x.then((p) => p || this.kept.delete(id));
      if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!);
    }
    return x;
  }
  /** Where a part of a take begins and ends exactly (frames): at the quietest moment before its first word. */
  private async ends(p: Packed, part: { take: Take; from: number; to: number }): Promise<[number, number]> {
    const { take } = part;
    const exact = async (f: number) => {
      if (f <= 0 || f >= take.frames) return f;
      const from = Math.max(0, f - 15);
      const { sound, rate } = await unpack(p, from, Math.min(take.frames, f + 1));
      return from + quietBefore(sound, rate, f - from);
    };
    const [a, z] = framesOf(take, part.from, part.to, this.q.words);
    return [await exact(a), await exact(z)];
  }

  /** Says these parts. `onWord`: the one that is said now. False when it was cut short, or could not be had. */
  async play(parts: Part[], onWord: (word: number) => void): Promise<boolean> {
    this.hush();
    const { turn } = this;
    const ctx = sounding();
    if (!ctx) return false;
    /** When each word begins, on the sound's own clock. */
    const words: Array<[time: number, word: number]> = [];
    let next = 0;
    const look = setInterval(() => {
      for (; next < words.length && words[next]![0] <= ctx.currentTime; next++) onWord(words[next]![1]);
    }, 40);
    this.stops.push(() => clearInterval(look));
    let at = 0;
    const until = async (time: number) => {
      while (turn === this.turn && ctx.currentTime < time) await new Promise((r) => setTimeout(r, Math.min(200, Math.max(10, (time - ctx.currentTime) * 1000))));
      return turn === this.turn;
    };
    let said = false;
    for (const [i, p] of parts.entries()) {
      const after = parts[i + 1];
      if (after?.take) void this.sound(after.take.id);
      if (!p.take) {
        if (!(await until(at))) return false;
        const ok = await this.reciter.say(Array.from({ length: p.to - p.from }, (_, k) => p.from + k), onWord);
        if (turn !== this.turn) return false;
        said ||= ok;
        at = ctx.currentTime;
        continue;
      }
      const packed = await this.sound(p.take.id);
      if (turn !== this.turn) return false;
      if (!packed) continue;
      const { take } = p;
      const before = parts[i - 1];
      const joined = before?.take && before.take.at === take.at && before.to === p.from;
      let start = 0;
      try {
        const [a, z] = await this.ends(packed, { take, from: p.from, to: p.to });
        for (let f = a; f < z; ) {
          const e = Math.min(z, f + (f === a ? FIRST : NEXT));
          const { sound, rate } = await unpack(packed, f, e);
          if (turn !== this.turn) return false;
          if (f === a) {
            start = Math.max(at + (at && !joined ? BETWEEN : 0), ctx.currentTime + 0.04);
            take.word.forEach((w, k) => {
              const s = take.start[k]!;
              if (s >= a && s < z && w < this.q.words) words.push([start + (s - a) * 0.02, w]);
            });
            said = true;
          }
          this.schedule(ctx, sound, rate, start + (f - a) * 0.02, f === a && a > 0, e === z && z < take.frames);
          at = start + (e - a) * 0.02;
          f = e;
          if (f < z && !(await until(at - READY))) return false;
        }
      } catch {
        // This piece cannot be read (any more): on to the next.
        if (turn !== this.turn) return false;
        continue;
      }
      if (!(await until(at - AHEAD))) return false;
    }
    if (!(await until(at))) return false;
    this.hush();
    return said;
  }

  /** One step of a piece, at its moment; it rises from nothing, or falls to it, where the piece is cut. */
  private schedule(ctx: AudioContext, sound: Float32Array<ArrayBuffer>, rate: number, start: number, rises: boolean, falls: boolean): void {
    const buffer = new AudioBuffer({ length: Math.max(1, sound.length), sampleRate: rate, numberOfChannels: 1 });
    buffer.copyToChannel(sound, 0);
    const source = ctx.createBufferSource();
    const edge = ctx.createGain();
    source.buffer = buffer;
    const end = start + buffer.duration;
    edge.gain.setValueAtTime(rises ? 0 : 1, start);
    if (rises) edge.gain.linearRampToValueAtTime(1, start + EDGE);
    if (falls) {
      edge.gain.setValueAtTime(1, Math.max(start + EDGE, end - EDGE));
      edge.gain.linearRampToValueAtTime(0, end);
    }
    source.connect(edge).connect(ctx.destination);
    source.start(start);
    this.stops.push(() => {
      try {
        source.stop();
      } catch {
        // Over already.
      }
    });
  }

  hush(): void {
    this.turn++;
    this.stops.splice(0).forEach((f) => f());
    this.reciter.hush();
  }
}
