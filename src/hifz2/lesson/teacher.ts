/**
 * The teacher's voice in a lesson. A sitting needs a word of his now and then (voice.ts). A
 * lesson needs each of his phrases, begun and ended exactly, again and again, and must go on
 * when there is no connection. So the ayah's own part of his recording is fetched, about a
 * hundred kilobytes for a short one, kept on the device, and cut where he is silent.
 */
import { cacheGet, cachePut } from "@/quran2/data/cache";
import { loadSurahTiming, type Q2SurahTiming } from "@/quran2/data/timings";
import type { QuranSounds } from "../ear/quran";
import { ReciterVoice, sounding, type Speaker } from "../voice";
import { byPrint } from "../words";
import type { Breaths } from "./breaths";
import { cut, gainOf, hisSilence, loudOf, runOf, wholeWords, type Loud } from "./cut";
import { layoutOf, nextFrame, partsOf, tagBytes, type Layout } from "./mp3";

export interface Teacher extends Speaker {
  /** Have these ayahs at hand, [from, to): true once the first of them is. */
  prepare: (from: number, to: number) => Promise<boolean>;
  /** Words [from, to), phrase by phrase as he says them. `onWord`: the one he is saying. False when it was cut short, or cannot be had. */
  play: (from: number, to: number, onWord?: (word: number) => void) => Promise<boolean>;
}

/** An ayah's own part of the recording: where in it the sound begins (ms), and the words as he said them. */
type Ayah = { buffer: AudioBuffer; began: number; loud: Loud; words: Array<[number, number, number]>; gain: number };

/** Al-Husary's teaching recitation: the phrases are his. And his other one, for the few ayahs whose timing is broken there. */
const TEACHING = 12;
const MURATTAL = 6;
/** Enough for a voice, and half the memory of what the file has. */
const RATE = 24_000;
/** Sound fetched before and after an ayah (ms), and how much longer his voice may go on than the timing says. */
const AROUND = 350;
const LONGER = 1500;
/** Between one phrase and the next (seconds). */
const BETWEEN = 0.5;
/** The file's first bytes, enough to see how it is made. */
const HEAD = 16_384;

const range = async (url: string, from: number, to: number): Promise<Uint8Array> => {
  const res = await fetch(url, { headers: { Range: `bytes=${from}-${to}` } });
  // The whole file, when a part was asked for, would be hundreds of megabytes.
  if (res.status !== 206) {
    void res.body?.cancel();
    throw new Error(`sound: HTTP ${res.status}`);
  }
  return new Uint8Array(await res.arrayBuffer());
};

async function decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const one = (part: Uint8Array) => {
    const at = (rate: number) => new OfflineAudioContext(1, 1, rate).decodeAudioData(part.slice().buffer as ArrayBuffer);
    // Some browsers make no sound of fewer samples.
    return at(RATE).catch(() => at(44_100));
  };
  const parts = await Promise.all(partsOf(new Uint8Array(bytes)).map(one));
  if (parts.length < 2) return parts[0]!;
  const whole = new AudioBuffer({ length: parts.reduce((n, p) => n + p.length, 0), sampleRate: parts[0]!.sampleRate, numberOfChannels: 1 });
  let at = 0;
  for (const p of parts) {
    whole.copyToChannel(p.getChannelData(0), 0, at);
    at += p.length;
  }
  return whole;
}

export class TeacherVoice implements Teacher {
  private readonly q: QuranSounds;
  private readonly reciter: number;
  private readonly breaths: Breaths;
  /** For what cannot be fetched in parts: a sitting's way of saying words. */
  private readonly plain: ReciterVoice;
  private readonly ayahs = new Map<number, Promise<Ayah | null>>();
  private readonly layouts = new Map<string, Promise<Layout | null>>();
  private playing: { stop: () => void } | null = null;
  private turn = 0;

  constructor(q: QuranSounds, reciter: number, breaths: Breaths) {
    this.q = q;
    this.reciter = reciter;
    this.breaths = breaths;
    this.plain = new ReciterVoice(q, reciter);
  }

  // ——— Fetching ———

  private layout(url: string): Promise<Layout | null> {
    let l = this.layouts.get(url);
    if (!l) {
      l = (async () => {
        const kept = await cacheGet<Layout | "none">(`sound-layout:${url}`);
        if (kept) return kept === "none" ? null : kept;
        let head = await range(url, 0, HEAD - 1);
        const tag = tagBytes(head);
        if (tag > HEAD / 2) head = await range(url, tag, tag + HEAD - 1);
        else head = head.subarray(tag);
        const found = layoutOf(head, tag);
        await cachePut(`sound-layout:${url}`, found ?? "none");
        return found;
      })();
      l.catch(() => this.layouts.delete(url));
      this.layouts.set(url, l);
    }
    return l;
  }

  /** Whose recording of this ayah is played. */
  private whose(id: number): number {
    return this.reciter === TEACHING && this.breaths.lost(id) ? MURATTAL : this.reciter;
  }

  private async fetched(reciter: number, s: number, a: number, timing: Q2SurahTiming): Promise<{ bytes: ArrayBuffer; began: number } | null> {
    const key = `teacher:${reciter}:${s}:${a}`;
    const kept = await cacheGet<{ bytes: ArrayBuffer; began: number }>(key);
    if (kept) return kept;
    const verse = timing.verses.find((v) => v.a === a);
    const layout = verse && (await this.layout(timing.audioUrl));
    if (!layout || !verse.words.length) return null;
    const end = Math.max(...verse.words.map((w) => w[2]));
    const from = Math.floor(layout.start + Math.max(0, verse.from - AROUND) * layout.perMs);
    const all = await range(timing.audioUrl, from, Math.ceil(layout.start + (Math.min(Math.max(end, verse.to), end + LONGER) + AROUND) * layout.perMs));
    // From the first whole frame on: some browsers decode nothing else.
    const k = nextFrame(all, 0);
    if (k < 0) return null;
    const part = { bytes: all.slice(k).buffer as ArrayBuffer, began: (from + k - layout.start) / layout.perMs };
    await cachePut(key, part);
    return part;
  }

  private ayah(id: number): Promise<Ayah | null> {
    let x = this.ayahs.get(id);
    if (!x) {
      x = (async () => {
        const [s, a] = this.q.ref(this.q.ayahAt[id]!);
        const reciter = this.whose(id);
        const timing = await loadSurahTiming(reciter, s);
        const part = await this.fetched(reciter, s, a, timing);
        if (!part) return null;
        const buffer = await decode(part.bytes);
        const sound = buffer.getChannelData(0);
        const loud = loudOf(sound, buffer.sampleRate);
        const verse = timing.verses.find((v) => v.a === a)!;
        const words = wholeWords(byPrint(this.q, s, a, verse.words), loud, (ms) => (ms - part.began) / 1000, verse.from);
        return { buffer, began: part.began, loud, words, gain: gainOf(sound, loud) };
      })().catch(() => null);
      this.ayahs.set(id, x);
      // Not kept for good: it may come with the next try.
      void x.then((v) => v || this.ayahs.delete(id));
      // A few minutes of sound at most stay decoded.
      if (this.ayahs.size > 12) this.ayahs.delete(this.ayahs.keys().next().value!);
    }
    return x;
  }

  async prepare(from: number, to: number): Promise<boolean> {
    const first = await this.ayah(from);
    void (async () => {
      for (let id = from + 1; id < to; id++) {
        const [s, a] = this.q.ref(this.q.ayahAt[id]!);
        const reciter = this.whose(id);
        await loadSurahTiming(reciter, s).then((t) => this.fetched(reciter, s, a, t)).catch(() => null);
      }
    })();
    return first !== null;
  }

  near(word: number): void {
    if (word < 0 || word >= this.q.words) return;
    void this.ayah(this.q.ayahOf(word));
  }

  // ——— Saying ———

  /** The phrases that say words [from, to) of one ayah: his own, or the part of one. */
  private phrases(id: number, from: number, to: number): Array<[number, number]> {
    const all = this.breaths.of(this.q, id);
    const one = all.filter(([a, b]) => a <= from && b >= to).at(-1);
    if (one) return [[from, to]];
    return all.filter(([a, b]) => b > from && a < to).map(([a, b]): [number, number] => [Math.max(a, from), Math.min(b, to)]);
  }

  async play(from: number, to: number, onWord?: (word: number) => void): Promise<boolean> {
    this.hush();
    const turn = this.turn;
    const { q } = this;
    for (let id = q.ayahOf(from); id <= q.ayahOf(to - 1); id++) {
      const first = q.ayahAt[id]!;
      const list = this.phrases(id, Math.max(from, first), Math.min(to, q.ayahAt[id + 1]!));
      const sound = await this.ayah(id);
      if (turn !== this.turn) return false;
      if (!sound) {
        // Only his recording as a whole can be had: then in one go.
        const words = Array.from({ length: list.at(-1)![1] - list[0]![0] }, (_, i) => list[0]![0] + i);
        onWord?.(words[0]!);
        if (!(await this.plain.say(words)) || turn !== this.turn) return false;
        continue;
      }
      if (id < q.ayahOf(to - 1)) void this.ayah(id + 1);
      if (!(await this.voice(sound, first, list, onWord)) || turn !== this.turn) return false;
      if (id < q.ayahOf(to - 1)) await new Promise((r) => setTimeout(r, BETWEEN * 1000));
      if (turn !== this.turn) return false;
    }
    return true;
  }

  private voice(x: Ayah, first: number, list: Array<[number, number]>, onWord?: (word: number) => void): Promise<boolean> {
    const ends = new Set(this.breaths.of(this.q, this.q.ayahOf(first)).map(([, z]) => z));
    const ctx = sounding();
    if (!ctx) return Promise.resolve(false);
    const out = ctx.createGain();
    out.gain.value = x.gain;
    out.connect(ctx.destination);
    const sources: AudioBufferSourceNode[] = [];
    /** When each word begins, on the context's own clock. */
    const words: Array<[number, number]> = [];
    const start = ctx.currentTime;
    let at = start + 0.03;
    for (const [a, b] of list) {
      const run = runOf(x.words, a - first + 1, b - first);
      if (!run) continue;
      const s = (ms: number) => (ms - x.began) / 1000;
      const [head, tail] = [x.words[run[0]]!, x.words[run[1]]!];
      // His voice is followed up to the next word; where he stops himself, until he does: the timing may give the end of a word to the next one.
      const next = x.words[run[1] + 1];
      const silent = next && this.whose(this.q.ayahOf(first)) === TEACHING && ends.has(b) ? hisSilence(x.loud, s(next[1]), s(next[2])) : null;
      const parts = cut(x.loud, s(head[1]), s(tail[2]), s(head[2]), s(tail[1]), next ? (silent ?? s(next[1])) : x.buffer.duration);
      if (!parts) continue;
      const begins = new Map<number, number>();
      for (const [p, z] of parts) {
        const length = Math.max(0.02, z - p);
        const source = ctx.createBufferSource();
        const edge = ctx.createGain();
        source.buffer = x.buffer;
        // No click where it is cut.
        edge.gain.setValueAtTime(0, at);
        edge.gain.linearRampToValueAtTime(1, at + 0.012);
        edge.gain.setValueAtTime(1, at + length - 0.03);
        edge.gain.linearRampToValueAtTime(0, at + length);
        source.connect(edge).connect(out);
        source.start(at, p, length);
        sources.push(source);
        for (let i = run[0]; i <= run[1]; i++) {
          const w = s(x.words[i]![1]);
          if (w < z && !begins.has(i)) begins.set(i, at + Math.max(0, w - p));
        }
        at += length;
      }
      for (const [i, t] of begins) words.push([first + x.words[i]![0] - 1, t]);
      at += BETWEEN;
    }
    if (!sources.length) return Promise.resolve(false);
    const end = at - BETWEEN;
    return new Promise<boolean>((resolve) => {
      let next = 0;
      const over = (ok: boolean) => {
        clearInterval(look);
        this.playing = null;
        if (!ok) {
          for (const source of sources) {
            try {
              source.stop();
            } catch {
              // Not begun yet, or over.
            }
          }
        }
        resolve(ok);
      };
      const began = performance.now();
      const look = setInterval(() => {
        const now = ctx.currentTime;
        for (; next < words.length && words[next]![1] <= now; next++) onWord?.(words[next]![0]);
        if (now >= end) over(true);
        // A context that does not run (the phone allows no sound yet) would never end.
        else if (performance.now() - began > (end - start) * 1000 + 3000) over(false);
      }, 40);
      this.playing = { stop: () => over(false) };
    });
  }

  say(words: number[]): Promise<boolean> {
    return words.length ? this.play(words[0]!, words[words.length - 1]! + 1) : Promise.resolve(false);
  }
  tap(twice: boolean): void {
    this.plain.tap(twice);
  }
  hush(): void {
    this.turn++;
    this.playing?.stop();
    this.plain.hush();
  }
}
