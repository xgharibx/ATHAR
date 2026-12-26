// @vitest-environment jsdom
/**
 * The teacher's voice in a lesson (src/hifz2/lesson/teacher.ts): his recording is fetched in
 * parts and never whole, kept, and cut where he is silent. No sound is made here: what would
 * be played is written down.
 */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QuranSounds } from "@/hifz2/ear/quran";
import { Breaths } from "@/hifz2/lesson/breaths";
import { cut, gainOf, hisSilence, loudOf, runOf, wholeWords, type Loud } from "@/hifz2/lesson/cut";
import { frameAt, layoutOf, nextFrame, partsOf, tagBytes } from "@/hifz2/lesson/mp3";
import { TeacherVoice } from "@/hifz2/lesson/teacher";
import { cacheDelete, cachedKeys } from "@/quran2/data/cache";

let q: QuranSounds;
let breaths: Breaths;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  breaths = new Breaths(readFileSync("public/data/hifz2/breaths.txt", "utf8"));
});

/** An MP3 of so many seconds, 128 kilobits, 44.1 kHz: only its heads are real. */
function file(seconds: number, { tag = 0, kbps = 9, head = "Info" } = {}): Uint8Array {
  const frames = Math.ceil((seconds * 44100) / 1152);
  const bytes = 417;
  const b = new Uint8Array(tag + frames * bytes);
  if (tag) b.set([0x49, 0x44, 0x33, 3, 0, 0, ((tag - 10) >> 21) & 127, ((tag - 10) >> 14) & 127, ((tag - 10) >> 7) & 127, (tag - 10) & 127]);
  for (let i = 0; i < frames; i++) b.set([0xff, 0xfb, (i > 20 ? kbps : 9) << 4, 0], tag + i * bytes);
  b.set([...head].map((c) => c.charCodeAt(0)), tag + 36);
  return b;
}

describe("a file is read only as far as it must be", () => {
  it("where its sound begins, and how many bytes a moment takes", () => {
    const plain = file(10);
    expect(frameAt(plain, 0)).toEqual({ kbps: 128, rate: 44100, bytes: 417 });
    expect(frameAt(plain, 1)).toBeNull();
    expect(nextFrame(plain, 5)).toBe(417);
    expect(layoutOf(plain.subarray(0, 16384), 0)).toEqual({ start: 0, perMs: 16 });
    const tagged = file(10, { tag: 1000 });
    expect(tagBytes(tagged)).toBe(1000);
    expect(layoutOf(tagged.subarray(1000, 17384), 1000)).toEqual({ start: 1000, perMs: 16 });
  });

  it("where two pieces of it were joined with stray bytes between them, each is read by itself; and only whole frames", () => {
    const whole = file(2);
    const joined = new Uint8Array([...whole.subarray(100, 417 * 30), ...Array(22).fill(0xff), ...whole.subarray(417 * 30, 417 * 60 + 50)]);
    const parts = partsOf(joined);
    expect(parts.map((p) => p.length / 417)).toEqual([29, 30]);
    for (const p of parts) for (let i = 0; i < p.length; i += 417) expect(frameAt(p, i), `${i}`).not.toBeNull();
    expect(partsOf(whole)).toHaveLength(1);
    expect(partsOf(new Uint8Array(400))).toEqual([]);
  });

  it("nothing is counted out in a file whose moments differ in size", () => {
    expect(layoutOf(file(10, { head: "Xing" }).subarray(0, 16384), 0)).toBeNull();
    expect(layoutOf(file(10, { kbps: 5 }).subarray(0, 16384), 0)).toBeNull();
    expect(layoutOf(new Uint8Array(500), 0)).toBeNull();
  });
});

/** Loudness by hundredths of a second: «v» a voice, «.» a silence, a tenth of a second each. */
const loud = (s: string): Loud => ({ db: Float32Array.from([...s].flatMap((c) => new Array<number>(10).fill(c === "v" ? -20 : -66))), voice: -46 });
const round = (list: ReturnType<typeof cut>) => list?.map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100]);

describe("a phrase begins and ends with his voice", () => {
  it("the silence he leaves for the student is left out, and so is the end of the phrase before it", () => {
    // Half a second of the last phrase's end, two seconds of silence, two words, silence.
    const x = loud(`vvvvv${".".repeat(20)}${"v".repeat(15)}${".".repeat(20)}`);
    expect(round(cut(x, 0, 5.8, 3.2, 3.2))).toEqual([[2.45, 4.12]]);
  });
  it("a breath after the last word is not his voice", () => {
    const x = loud(`${"v".repeat(20)}${".".repeat(15)}vv${".".repeat(10)}`);
    expect(round(cut(x, 0, 4.7, 0.8, 1.2))).toEqual([[0, 2.12]]);
  });
  it("in the middle of his flow it begins at the word itself; and a long silence within becomes a breath", () => {
    const x = loud(`${"v".repeat(10)}${".".repeat(30)}${"v".repeat(10)}`);
    expect(round(cut(x, 0.5, 5, 0.9, 4.2))).toEqual([[0.5, 1.12], [3.67, 5]]);
  });
  it("a timing that ends before his voice does: it is followed to its end, and never into the next word", () => {
    // His last word goes on for half a second after the timing has ended it, with a letter that is hardly heard in the middle.
    const x = loud(`${"v".repeat(15)}${".".repeat(20)}`);
    x.db.fill(-66, 122, 128);
    expect(round(cut(x, 0, 1, 0.5, 0.6))).toEqual([[0, 1.12]]);
    expect(round(cut(x, 0, 1, 0.5, 0.6, 3.5))).toEqual([[0, 1.62]]);
    // Going on without a stop, the next word is where the timing says.
    expect(round(cut(loud("v".repeat(30)), 0, 1, 0.5, 0.6, 1.2))).toEqual([[0, 1.32]]);
  });
  it("where there is no voice there is nothing to play", () => {
    expect(cut(loud(".........."), 0, 1)).toBeNull();
    const flat = loudOf(new Float32Array(48_000), 24_000);
    expect(flat.db).toHaveLength(200);
  });
  it("the end of his word in the time of the next one: it is followed to his silence", () => {
    // al-ʿAnkabut 4: «يسبقونا» goes on for a second and a half in the time that is given to «ساء».
    const x = loud(`${"v".repeat(107)}${".".repeat(47)}${"v".repeat(10)}`);
    expect(hisSilence(x, 9.2, 16.4)).toBeCloseTo(10.7);
    expect(round(cut(x, 0, 9.2, 0.5, 7.4, hisSilence(x, 9.2, 16.4)!))).toEqual([[0, 10.82]]);
    expect(hisSilence(x, 0, 9.2)).toBeNull();
  });
  it("a long word that the timing gives as two is one, unless he has said it twice", () => {
    const words = (): Array<[number, number, number]> => [[1, 0, 1000], [2, 1000, 2000], [2, 2000, 4000]];
    const at = (ms: number) => ms / 1000;
    expect(wholeWords(words(), loud("v".repeat(40)), at)).toEqual([[1, 0, 1000], [2, 1000, 4000]]);
    expect(wholeWords(words(), loud(`${"v".repeat(19)}..${"v".repeat(19)}`), at)).toEqual(words());
    // One that ends before it begins, as the first word of Ibrahim 30 in al-Afasy's timing.
    expect(wholeWords([[1, 900, 700], [2, 700, 1500]], loud("v".repeat(20)), at, 300)).toEqual([[1, 300, 700], [2, 700, 1500]]);
  });
  it("a quiet recording is made louder, but never so loud that its loudest letter crackles", () => {
    const tone = (height: number, burst = height) => Float32Array.from({ length: 24_000 }, (_, i) => (i > 12_000 && i < 12_050 ? burst : height) * Math.sin(i * 0.3));
    const gain = (x: Float32Array) => gainOf(x, loudOf(x, 24_000));
    expect(gain(tone(0.1))).toBeCloseTo(2, 1);
    // One loud moment in a quiet voice.
    const x = tone(0.1, 0.8);
    expect(gain(x) * 0.8).toBeLessThanOrEqual(0.96);
    expect(gain(new Float32Array(24_000))).toBeLessThanOrEqual(2.5);
  });
  it("of what he said twice, the last time is taken", () => {
    // al-Baqarah 20: he stopped after «لهم», went back to «كلما», and went on.
    const said: Array<[number, number, number]> = [4, 5, 6, 7, 5, 6, 7, 8, 9].map((n, i) => [n, i * 1000, i * 1000 + 1000]);
    expect(runOf(said, 5, 9)).toEqual([4, 8]);
    expect(runOf(said, 4, 7)).toEqual([0, 3]);
    expect(runOf(said, 5, 7)).toEqual([4, 6]);
    expect(runOf(said, 10, 12)).toBeNull();
    // Within one phrase he went back, or the timing has no time for some words of it: from its beginning to its end.
    expect(runOf([13, 14, 15, 14, 15, 16].map((n, i): [number, number, number] => [n, i, i + 1]), 13, 16)).toEqual([0, 5]);
    expect(runOf([[3, 0, 1], [4, 1, 2], [9, 2, 8], [10, 8, 9]], 5, 10)).toEqual([2, 3]);
  });
});

describe("his voice in a lesson", () => {
  const RATE = 24_000;
  let asked: string[];
  let played: Array<{ at: number; from: number; long: number }>;
  let time = 0;
  let whole = false;
  const verses = JSON.parse(readFileSync("tests/fixtures/hifz2/teacher-112.json", "utf8")) as { audio_files: Array<{ duration: number; verse_timings: Array<{ segments: number[][] }> }> };

  beforeEach(async () => {
    asked = [];
    played = [];
    time = 0;
    whole = false;
    await cacheDelete(await cachedKeys(""));
    const sound = file(27, { tag: 45 });
    vi.stubGlobal("fetch", async (url: string, init?: { headers?: Record<string, string> }) => {
      if (url.includes("/audio_files")) return new Response(JSON.stringify(verses));
      const [, a, b] = /bytes=(\d+)-(\d+)/.exec(init?.headers?.Range ?? "") ?? [];
      asked.push(`${a}-${b}`);
      return whole ? new Response("all of it", { status: 200 }) : new Response(sound.slice(Number(a), Number(b) + 1), { status: 206 });
    });
    // What is decoded: a voice wherever a word is timed, and silence after the ayah.
    vi.stubGlobal("OfflineAudioContext", class {
      decodeAudioData = async (bytes: ArrayBuffer) => {
        const n = Math.round((bytes.byteLength / 16_000) * RATE);
        const data = Float32Array.from({ length: n }, (_, i) => (i > RATE * 0.2 && i < n - RATE * 0.4 ? 0.1 * Math.sin(i) : 0.0001));
        return { sampleRate: RATE, duration: n / RATE, getChannelData: () => data };
      };
    });
    const node = () => ({ gain: { value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: (x: unknown) => x });
    vi.stubGlobal("AudioContext", class {
      state = "running";
      destination = {};
      get currentTime() {
        return time;
      }
      createGain = node;
      createBufferSource = () => ({ buffer: null, connect: (x: unknown) => x, start: (at: number, from: number, long: number) => void played.push({ at, from, long }), stop: () => undefined });
    });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  });

  /** Lets it play to its end. */
  const listen = async (p: Promise<boolean>) => {
    let over: boolean | null = null;
    void p.then((x) => (over = x));
    for (let i = 0; i < 4000 && over === null; i++) {
      time += 0.04;
      await vi.advanceTimersByTimeAsync(40);
      if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    vi.useRealTimers();
    return over;
  };

  it("fetches the ayah's own part, plays it word by word, and does not fetch it again", async () => {
    const t = new TeacherVoice(q, 12, breaths);
    const said: number[] = [];
    expect(await listen(t.play(q.first(112, 1), q.after(112, 1), (w) => said.push(w)))).toBe(true);
    expect(said).toEqual([0, 1, 2, 3].map((i) => q.first(112, 1) + i));
    expect(asked[0]).toBe("0-16383");
    // The first ayah lasts 3.1 seconds: with a little around it, and what his voice may take longer, some 80 kilobytes of a file of 430.
    const [a, b] = asked[1]!.split("-").map(Number) as [number, number];
    expect(a).toBeLessThan(100);
    expect(b - a).toBeLessThan(82_000);
    expect(played).toHaveLength(1);
    const n = asked.length;
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    expect(await listen(new TeacherVoice(q, 12, breaths).play(q.first(112, 1), q.after(112, 1)))).toBe(true);
    expect(asked.length).toBe(n);
  });

  it("a server that would send all of it is refused: hundreds of megabytes are not fetched for a few seconds", async () => {
    whole = true;
    const t = new TeacherVoice(q, 12, breaths);
    expect(await t.prepare(6221, 6225)).toBe(false);
    vi.useRealTimers();
    expect(await cachedKeys("teacher:")).toEqual([]);
  });
});
