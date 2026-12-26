/**
 * «في جيبي» on Android goes on with the phone locked and the page asleep, so the sheikh is there a second time, in Java
 * (android/app/src/main/java/org/athark/ear/Pocket.java). Both play the same recitations, with their own listener, and
 * must do the same at the same moment (tests/fixtures/hifz2/pocket.txt; PocketTest.java is the other half).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Atlas } from "@/hifz2/ear/atlas";
import type { Ear, EarNews } from "@/hifz2/ear/ear";
import { Evidence } from "@/hifz2/ear/evidence";
import { Listener } from "@/hifz2/ear/listener";
import { ALONE, BASMALA, ENDING, GOING, ISTIADHA, QuranSounds, STARTING } from "@/hifz2/ear/quran";
import { CLASSES } from "@/hifz2/ear/sounds";
import type { Level, Moment, Pause, Sheikh } from "@/hifz2/sheikh";
import { Sitting } from "@/hifz2/sitting";

let q: QuranSounds;
let atlas: Atlas;
let table: Evidence;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  atlas = new Atlas(q);
  table = Evidence.read(readFileSync("public/data/hifz2/voices.txt", "utf8"), q);
});
beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"], now: 0 }));
afterEach(() => void vi.useRealTimers());

const FRAME = 20;
/** The listener waits for so much sound before it is sure of a moment, and settles so much at a time (frames). */
const AHEAD = 30;
const HOP = 20;
const BREATH = 15;
/** How long the reciter's voice takes for a word (ms); the odd ones keep two things from falling on one moment. */
const WORD = 400;
const ODD = 7;

type Doing = { do: "help" | "pause" | "call"; ms: number };
type Scene = { name: string; ranges: Array<[number, number]> | null; level: Level; voice: boolean; lead: boolean; stops: Set<number>; script: Array<number | Doing> };

const word = (key: string, end: boolean): number => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number | undefined];
  return w ? q.first(s, a) + w - 1 : end ? q.after(s, a) - 1 : q.first(s, a);
};
const range = (text: string): [number, number] => {
  const [a, b = a] = text.split("-") as [string, string?];
  return [word(a!, false), word(b!, true) + 1];
};

function scenes(): Scene[] {
  const out: Scene[] = [];
  let miss = new Set<number>();
  let as = new Map<number, number>();
  for (const l of readFileSync("tests/fixtures/hifz2/pocket.txt", "utf8").split(/\r?\n/)) {
    const [what, ...rest] = l.trim().split(" ") as [string, ...string[]];
    const scene = out[out.length - 1]!;
    const say = (words: Array<[word: number, form: number]>) => {
      for (const [w, v] of words) for (let i = 0; i < q.formLength[w * 4 + v]!; i++) scene.script.push(...Array<number>(4).fill(q.sounds[q.formAt[w * 4 + v]! + i]!), 0);
    };
    if (what === "scene") out.push({ name: rest.join(" "), ranges: null, level: "sheikh", voice: true, lead: false, stops: new Set(), script: [] });
    else if (what === "passage") scene.ranges = rest.map(range);
    else if (what === "level") scene.level = rest[0] as Level;
    else if (what === "voice") scene.voice = rest[0] === "on";
    else if (what === "lead") scene.lead = true;
    else if (what === "stops") rest.forEach((k) => scene.stops.add(word(k, false)));
    else if (what === "miss") miss = new Set(rest.map((k) => word(k, false)));
    else if (what === "as") as = new Map(rest.map((x) => x.split("=").map((k) => word(k, false)) as [number, number]));
    else if (what === "opening") say(Array.from({ length: ISTIADHA + BASMALA }, (_, i) => [q.words + i, i === 0 ? STARTING : i === ISTIADHA + BASMALA - 1 ? ENDING : GOING]));
    else if (what === "quiet") scene.script.push(...Array<number>(Number(rest[0]) / FRAME).fill(0));
    else if (what === "talk") for (let i = 0; i < Number(rest[0]) / FRAME / 7; i++) scene.script.push(...Array<number>(6).fill(1 + ((i * i * 31 + i * 17) % 37)), 0);
    else if (what === "help" || what === "pause" || what === "call" || what === "busy") scene.script.push({ do: what, ms: Number(rest[0] ?? 0) });
    else if (what === "say") {
      const [from, to] = range(rest[0]!);
      const words = Array.from({ length: to - from }, (_, i) => from + i).filter((w) => !miss.has(w));
      say(words.map((w, i) => [as.get(w) ?? w, words.length === 1 ? ALONE : i === 0 ? STARTING : i === words.length - 1 ? ENDING : GOING]));
      miss = new Set();
      as = new Map();
    }
  }
  return out;
}

const CAUSES = { silence: 0, slip: 1, elsewhere: 2 } as const;
const ENDINGS = { mended: 1, given: 2, passed: 3, moved: 4 } as const;
const moments = (what: string, list: Moment[]) =>
  list.map((m) => [what, m.id, CAUSES[m.cause], m.words.map((w) => q.key(w)).join(","), m.reason, m.sound, m.heard, m.there === undefined ? "-" : q.key(m.there), m.as?.join(".") ?? "-", m.at, m.rung, m.ending ? ENDINGS[m.ending] : 0].join(" "));

/** Everything that is done and when, and what is kept for the record. */
type Diary = { log: string[]; note: (x: string) => void };
const diary = (): Diary => {
  const log: string[] = [];
  const began = performance.now();
  return { log, note: (x) => void log.push(`${performance.now() - began} ${x}`) };
};
const speaker = (d: Diary, voice: (words: number[]) => boolean) => {
  let hushed: (() => void) | null = null;
  return {
    near: () => undefined,
    tap: (twice: boolean) => d.note(twice ? "tap tap" : "tap"),
    hush: () => hushed?.(),
    say: (words: number[]) => {
      d.note(`say ${words.map((w) => q.key(w)).join(" ")}`);
      if (!voice(words)) return Promise.resolve(false);
      return new Promise<boolean>((ok) => {
        const id = setTimeout(() => ok(true), words.length * WORD + ODD);
        hushed = () => {
          clearTimeout(id);
          ok(false);
        };
      });
    },
  };
};
const over = async (s: Sitting, d: Diary): Promise<void> => {
  const sheikh = (s as unknown as { sheikh: Sheikh }).sheikh;
  const e = await s.finish();
  d.log.push(`took ${e?.record.ms ?? 0}`, ...moments("moment", sheikh.over()), ...moments("quietly", sheikh.quietly), ...sheikh.pauses.map((p: Pause) => `pause ${q.key(p.word)} ${p.ms} ${p.at}`), `caught ${sheikh.caught.map((w) => q.key(w)).join(" ")}`);
};

async function play(c: Scene): Promise<string[]> {
  const d = diary();
  const heard: number[] = [];
  const lp = new Float32Array(20_000 * CLASSES).fill(-12);
  const hear = (sound: number) => {
    lp[heard.length * CLASSES + sound] = -0.001;
    heard.push(sound);
  };
  let settled = 0;
  /** So many frames the ear is late, on a busy phone. */
  let late = 0;
  let deaf = false;
  let away = false;
  let news!: EarNews;
  const l = new Listener(q, atlas, table);
  l.second = async (from, to) => lp.slice(from * CLASSES, to * CLASSES);
  const breathe = () => {
    for (let i = 0; i < BREATH; i++) hear(0);
  };
  const ear: Ear = {
    prepare: async () => undefined,
    open: async (what, n) => {
      news = n;
      if (what.ranges) l.listenTo(Int32Array.from(what.ranges.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i))));
      else l.listenAnywhere();
      return {
        deafen: (on) => {
          if (deaf && !on) breathe();
          deaf = on;
        },
        rest: async (on) => {
          if (away && !on) breathe();
          away = on;
          return true;
        },
        lookAgain: () => undefined,
        clip: async () => null,
        hurry: () => undefined,
        settle: async () => [],
        turn: async () => undefined,
        believe: () => undefined,
        close: async () => ({ recited: l.recited(), frames: settled }),
      };
    },
  };
  const s = new Sitting({ way: "pocket", ranges: c.ranges, level: c.level, voice: c.voice, lead: c.lead }, { q, ear, speaker: speaker(d, () => true), habits: null, forks: async () => null, mayStop: (w) => q.endsAyah(w) || c.stops.has(w) });
  await s.start();
  let at = 0;
  let last = -1;
  let phase = "listening";
  let resting = false;
  const look = () => {
    const x = s.shown;
    if (x.last !== last) d.note(`at ${x.last < 0 ? "-" : q.key(x.last)}${x.off ? " elsewhere" : ""}`);
    if (x.resting && !resting) d.note("rests");
    if (x.phase !== phase) d.note(x.phase);
    [last, resting, phase] = [x.last, x.resting, x.phase];
  };
  /** Until then nothing of the script goes on. */
  let until = -1;
  let wakes: (() => void) | null = null;
  for (let t = 0; t < 400_000 && s.shown.phase !== "done"; t += FRAME) {
    if (until >= 0 && t >= until) {
      until = -1;
      wakes!();
      await vi.advanceTimersByTimeAsync(0);
    }
    if (until < 0 && !deaf && !away) {
      const x = c.script[at++];
      if (x === undefined) break;
      if (typeof x !== "number" && x.do === "busy") late = x.ms / FRAME;
      else if (typeof x !== "number") {
        d.note(x.do);
        if (x.do === "help") s.help();
        else {
          if (x.do === "pause") s.pause();
          else news.onTrouble("call");
          until = t + x.ms;
          wakes = x.do === "pause" ? () => void s.resume() : () => (news.onTrouble("back"), breathe());
        }
        await vi.advanceTimersByTimeAsync(0);
      } else {
        hear(x);
        if (heard.length % 5 === 0) news.onLevel(heard.slice(-5).some((y) => y > 0) ? 0.5 : 0.02);
      }
    }
    while (heard.length - settled >= HOP + AHEAD + late) {
      await l.hear(lp, settled, HOP);
      settled += HOP;
      l.peek(lp, settled, heard.length - settled);
      news.onNews(l.drain(), l.view, (heard.length - settled) * FRAME);
      await vi.advanceTimersByTimeAsync(0);
    }
    look();
    await vi.advanceTimersByTimeAsync(FRAME);
    look();
  }
  d.note("over");
  await over(s, d);
  return d.log;
}

/** A recorded recitation, with only knocks: its frames go on whatever happens. */
async function playClip(name: string): Promise<string[]> {
  const b = gunzipSync(readFileSync("tests/fixtures/hifz2/ear.bin.gz"));
  let p = 0;
  const u32 = () => ((p += 4), b.readUInt32LE(p - 4));
  const sounds = (frames: number) => ((p += frames * CLASSES), Float32Array.from(b.subarray(p - frames * CLASSES, p), (v) => -v / 16));
  for (let clips = b[p++]!; clips > 0; clips--) {
    const n = b[p++]!;
    const its = b.subarray(p, (p += n)).toString();
    const [from, to, frames] = [u32(), u32(), u32()];
    const lp = sounds(frames);
    const loud = b.subarray(p, (p += frames));
    const again = new Map<string, Float32Array | null>();
    for (let k = u32(); k > 0; k--) {
      const [x, y] = [u32(), u32()];
      const [view, there] = [b[p++]!, b[p++]!];
      again.set(`${x}-${y}-${view}`, there ? sounds(y - x) : null);
    }
    if (its !== name) continue;
    const d = diary();
    let news!: EarNews;
    const l = new Listener(q, atlas, table);
    l.second = async (x, y, view) => again.get(`${x}-${y}-${view}`) ?? null;
    l.loud = (t) => -loud[t]! / 2;
    const ranges: Array<[number, number]> | null = to > from ? [[from, to]] : null;
    if (ranges) l.listenTo(Int32Array.from({ length: to - from }, (_, i) => from + i));
    else l.listenAnywhere();
    const ear: Ear = { prepare: async () => undefined, open: async (_, x) => ((news = x), { deafen: () => undefined, rest: async () => true, lookAgain: () => undefined, clip: async () => null, hurry: () => undefined, settle: async () => [], turn: async () => undefined, believe: () => undefined, close: async () => ({ recited: l.recited(), frames }) }) };
    const s = new Sitting({ way: "pocket", ranges, level: "contest", voice: false }, { q, ear, speaker: speaker(d, () => false), habits: null, forks: async () => null });
    await s.start();
    let last = -1;
    for (let t = 0; t < frames && s.shown.phase !== "done"; t += 5) {
      // Half a decibel a step: as loud as the meter would show it.
      news.onLevel(Math.min(1, 6 * 10 ** (-Math.min(...loud.subarray(t, Math.min(frames, t + 5))) / 40)));
      if (t % 20 === 0) {
        const n = Math.min(20, frames - t);
        await l.hear(lp, t, n);
        l.peek(lp, t + n, Math.min(15, frames - t - n));
        news.onNews(l.drain(), l.view, 300);
      }
      if (s.shown.last !== last) d.note(`at ${s.shown.last < 0 ? "-" : q.key(s.shown.last)}${s.shown.off ? " elsewhere" : ""}`);
      last = s.shown.last;
      await vi.advanceTimersByTimeAsync(100);
    }
    d.note("over");
    await over(s, d);
    return d.log;
  }
  throw new Error(`no clip ${name}`);
}

const FILE = "tests/fixtures/hifz2/pocket.expected.txt";
describe("the sheikh in one's pocket does what the one on the page does", () => {
  it("the same recitations have the same answers", async () => {
    const out: string[] = [];
    for (const c of scenes()) out.push(`# ${c.name}`, ...(await play(c)), "");
    for (const [, name] of readFileSync("tests/fixtures/hifz2/pocket.txt", "utf8").matchAll(/^clip (\S+)/gm)) out.push(`# ${name}`, ...(await playClip(name!)), "");
    if (process.env.RECORD_POCKET) writeFileSync(FILE, out.join("\n"));
    expect(out).toEqual(readFileSync(FILE, "utf8").split(/\r?\n/));
  }, 120_000);
});
