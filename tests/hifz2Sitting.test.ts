/**
 * «الحفظ والتسميع»: a whole sitting without a microphone (src/hifz2/sitting.ts). The ear
 * is played by hand: it tells what it would tell, second by second, and the page, the
 * help and the record must follow. Also «صامتًا» (silent.ts).
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ear, EarEvent, EarNews, Recited, View } from "@/hifz2/ear/ear";
import { LETTER_CHANGED, SKIPPED } from "@/hifz2/ear/evidence";
import { COMING, DONE, ELSEWHERE, MENDED, MISSED, PLACE, SAID, SAID_JUST_NOW, SLIP, UNCLEAR, VAGUE, WAS_MENDED, WRONG } from "@/hifz2/ear/listener";
import { ANOTHER } from "@/hifz2/ear/evidence";
import { GOING, QuranSounds } from "@/hifz2/ear/quran";
import { soundOf } from "@/hifz2/ear/sounds";
import { Forks } from "@/hifz2/forks";
import { learned, numbersOf, placesAgain, SELF } from "@/hifz2/record";
import { Silent } from "@/hifz2/silent";
import { Sitting, type Plan } from "@/hifz2/sitting";
import type { Speaker } from "@/hifz2/voice";
import { rangeName } from "@/hifz2/words";
import type { Q2Meta } from "@/quran2/data/meta";

let q: QuranSounds;
let forks: Forks;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  forks = new Forks(q);
});
beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] }));
afterEach(() => void vi.useRealTimers());

const word = (key: string) => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number];
  return q.first(s, a) + w - 1;
};

const pair = (k: string) => k.split(":").map(Number) as [number, number];

/** A reciter and an ear in one: says words, stops, slips; the listener's part is written by the test. */
async function sitting(plan: Partial<Plan>, begins: number, { inCall = false } = {}) {
  let from = begins;
  let news!: EarNews;
  let hushed: (() => void) | null = null;
  const states = new Map<number, number>();
  const said: string[] = [];
  const heard: string[] = [];
  let recited: Recited[] = [];
  const ear: Ear = {
    prepare: async () => undefined,
    open: async (_, n) => {
      news = n;
      if (inCall) n.onTrouble("call");
      return {
        deafen: (on) => void heard.push(on ? "deaf" : "hears"),
        rest: async (on) => (heard.push(on ? "rests" : "back"), true),
        lookAgain: () => void heard.push("look again"),
        clip: async (a, b) => new Float32Array((b - a) * 320),
        hurry: () => void heard.push("hurry"),
        settle: async () => recited,
        turn: async () => undefined,
        believe: () => undefined,
        close: async () => ({ recited, frames: 100 }),
      };
    },
  };
  const speaker: Speaker = {
    near: () => undefined,
    say: async (words) => {
      said.push(words.map((w) => q.key(w)).join(" "));
      return new Promise<boolean>((r) => {
        hushed = () => r(false);
        setTimeout(() => r(true), 1500);
      });
    },
    tap: (twice) => void said.push(twice ? "tap tap" : "tap"),
    hush: () => hushed?.(),
  };
  const s = new Sitting({ way: "front", ranges: null, level: "sheikh", voice: true, ...plan }, { q, ear, speaker, habits: null, forks: async () => forks });
  await s.start();
  let last = -1;
  let now = 0;
  let quiet = 0;
  /** So much sound waits to be understood (ms); a late ear is still in the middle of a word. */
  let behind = 0;
  const tell = (events: EarEvent[] = []) => {
    const words = Int32Array.from({ length: Math.max(1, last - from + 1) + 20 }, (_, i) => from + i);
    const view: View = { words, state: Uint8Array.from(words, (w) => states.get(w) ?? COMING), now, last: last < 0 ? -1 : last - from, from: last < 0 ? -1 : from, placed: last >= 0, maybe: [], off: false, noisy: false, quiet };
    news.onNews(events, behind ? { ...view, quiet: 0 } : view, behind);
  };
  const event = (kind: number, w: number, more: Partial<EarEvent> = {}): EarEvent => ({ kind, word: w, reason: 0, at: now, now, sound: 0, heard: 0, ...more });
  const pass = async (ms: number, voice: boolean) => {
    for (let t = 0; t < ms; t += 100) {
      news.onLevel(voice ? 0.5 : 0.01);
      await vi.advanceTimersByTimeAsync(100);
      now += 5;
      quiet = voice ? 0 : quiet + 5;
      if (t % 400 === 300) tell();
    }
  };
  return {
    s,
    said,
    heard,
    states,
    tell,
    raw: (view: View, events: EarEvent[] = []) => news.onNews(events, view, 0),
    trouble: (what: Parameters<EarNews["onTrouble"]>[0]) => news.onTrouble(what),
    event,
    say: async (a: number, b: number) => {
      for (let w = a; w <= b; w++) {
        last = w;
        states.set(w, SAID);
        await pass(400, true);
      }
    },
    silence: (ms: number) => pass(ms, false),
    late: (ms: number) => void (behind = ms),
    /** The next place lies elsewhere. */
    turnTo: (w: number) => void (from = w),
    /** Something that is not in the passage. */
    keepTalking: (ms: number) => pass(ms, true),
    end: async () => {
      const all = [...states.keys()].sort((x, y) => x - y);
      recited = [{ words: Int32Array.from(all), at: Int32Array.from(all, (_, i) => i * 20), state: Uint8Array.from(all, (w) => states.get(w)!) }];
      return s.finish();
    },
  };
}

describe("the page", () => {
  it("is blank at first, and the words come back as they are said", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 2)]] }, from);
    expect(r.s.get()).toMatchObject({ phase: "listening", placed: true, last: -1, next: from });
    expect(r.s.look(from)).toBeUndefined();
    await r.say(from, from + 5);
    expect(r.s.look(from + 5)).toBe("said");
    expect(r.s.look(from + 6)).toBeUndefined();
    expect(r.s.get()).toMatchObject({ last: from + 5, next: from + 6 });
  });

  it("does not give a word away before it is known to be right, and hides no word it has shown", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 2)]] }, from);
    await r.say(from, from + 5);
    r.states.set(from + 5, SAID_JUST_NOW);
    r.states.set(from + 6, SAID_JUST_NOW);
    r.tell();
    expect(r.s.look(from + 5)).toBe("said");
    expect(r.s.look(from + 6)).toBe("heard");
    r.states.set(from + 6, SAID);
    r.tell();
    expect(r.s.look(from + 6)).toBe("said");
    // One that turns out otherwise is asked for, and was never there to be read.
    r.states.set(from + 7, SAID_JUST_NOW);
    r.tell();
    r.states.set(from + 7, WRONG);
    r.tell([r.event(SLIP, from + 7, { reason: LETTER_CHANGED })]);
    expect(r.s.look(from + 7)).toBe("asked");
  });

  it("does not know the place at first when no passage was given", async () => {
    const from = word("67:1:1");
    const r = await sitting({}, from);
    expect(r.s.get().placed).toBe(false);
    r.tell([]);
    await r.say(from, from + 5);
    expect(r.s.get()).toMatchObject({ placed: true, first: from });
    r.s.lookAgain();
    expect(r.s.get()).toMatchObject({ placed: false, last: -1 });
    expect(r.heard).toContain("look again");
  });

  it("ends by itself when the passage is done", async () => {
    const from = word("112:1:1");
    const to = q.after(112, 4);
    const r = await sitting({ ranges: [[from, to]] }, from);
    await r.say(from, to - 1);
    r.tell([r.event(DONE, to - 1)]);
    expect(r.s.get().phase).toBe("done");
    const e = await r.end();
    expect(e!.record).toMatchObject({ stretches: [[from, to]], words: to - from, marks: [], way: "front", level: "sheikh" });
  });
});

describe("the page stands still while the listener makes up its mind", () => {
  it("a word heard elsewhere for a moment moves nothing, and shows nothing ahead of its time", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 30)]] }, from);
    await r.say(from, from + 5);
    const view = (last: number, said: number[]): View => {
      const words = Int32Array.from({ length: 120 }, (_, i) => from + i);
      return { words, state: Uint8Array.from(words, (w) => (said.includes(w) ? SAID : COMING)), now: 0, last: last - from, from, placed: true, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 };
    };
    const here = Array.from({ length: 6 }, (_, i) => from + i);
    r.raw(view(from + 60, [...here, from + 59, from + 60]));
    expect(r.s.get()).toMatchObject({ last: from + 5, next: from + 6 });
    expect(r.s.look(from + 60)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(400);
    // It was nothing: the reciter goes on where he was.
    r.raw(view(from + 6, [...here, from + 6]));
    expect(r.s.get()).toMatchObject({ last: from + 6 });
    // This time it holds: a second later the page goes there.
    for (let i = 0; i < 4; i++) {
      r.raw(view(from + 60 + i, [...here, from + 59, from + 60, from + 61, from + 62, from + 63].filter((w) => w <= from + 60 + i)));
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(r.s.get()).toMatchObject({ last: from + 63 });
    expect(r.s.look(from + 60)).toBe("said");
  });
});

describe("help", () => {
  it("knocks, then the reciter repeats, then gives the word, and is deaf while he speaks", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]] }, from);
    const last = word("67:3:4");
    await r.say(from, last);
    await r.silence(16_000);
    expect(r.said.slice(0, 3)).toEqual(["tap", "67:3:2 67:3:3 67:3:4", "67:3:5"]);
    expect(r.heard.slice(0, 4)).toEqual(["deaf", "hears", "deaf", "hears"]);
    expect(r.s.look(last + 1)).toBe("given");
  });

  it("waits for a late ear: until it has understood what was said, the silence after it is nobody's stop", async () => {
    // The computer is busy. The reciter says five words and two more, and breathes; the ear knows of the five.
    const from = word("67:3:1");
    const r = await sitting({ ranges: [[from, q.after(67, 4)]] }, from);
    await r.silence(500);
    await r.say(from, from + 4);
    r.late(5000);
    await r.keepTalking(1200);
    await r.silence(4500);
    expect(r.said).toEqual([]);
    // It has caught up: they were said, and the breath after them was one. Only now is he waited for.
    r.late(0);
    await r.say(from + 5, from + 6);
    await r.silence(1500);
    expect(r.said).toEqual([]);
    await r.silence(5000);
    expect(r.said[0]).toBe("tap");
  });

  it("only knocks and shows when the voice is turned off", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]], voice: false }, from);
    await r.say(from, word("67:3:4"));
    await r.silence(10_000);
    expect(r.said.slice(0, 3)).toEqual(["tap", "tap tap", "tap"]);
    expect(r.s.look(word("67:3:5"))).toBe("given");
    expect(r.heard).toEqual([]);
  });

  it("comes at once when it is asked for, and by touching the page without a voice", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]] }, from);
    await r.say(from, word("67:3:4"));
    r.s.reveal();
    expect(r.s.look(word("67:3:5"))).toBe("given");
    expect(r.s.get().moment).toMatchObject({ rung: 3, words: [word("67:3:5")] });
    expect(r.said).toEqual([]);
    const e = await r.end();
    expect(numbersOf(e!.record)).toEqual({ alerts: 0, opened: 1, pauses: 0, vague: 0 });
  });

  it("helps someone who cannot begin the passage", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]] }, from);
    r.s.reveal();
    expect(r.s.look(from)).toBe("given");
  });
});

describe("several places, one after the other", () => {
  const places = (): Array<[number, number]> => [[word("67:3:1"), word("67:3:8")], [word("67:8:1"), word("67:8:6")]];

  it("the reciter leads into the next one, and it is no alert", async () => {
    const [one, two] = places() as [[number, number], [number, number]];
    const r = await sitting({ ranges: [one, two] }, one[0]);
    await r.say(one[0], one[1] - 1);
    expect(r.s.get()).toMatchObject({ turning: two[0], next: two[0] });
    await r.silence(1200);
    expect(r.said).toEqual(["67:7:6 67:7:7 67:7:8"]);
    // Only from the end of that voice on is he waited for, as anywhere; the silence before it was not his.
    await r.silence(3300);
    expect(r.said).toHaveLength(1);
    await r.silence(1300);
    expect(r.said.slice(1)).toEqual(["tap"]);
    expect(r.s.get().moment).toMatchObject({ words: [two[0]] });
  });

  it("and into the first one, when they are places to recite again", async () => {
    const [one] = places() as [[number, number]];
    const r = await sitting({ ranges: [one], lead: true }, one[0]);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.s.get().phase).toBe("speaking");
    expect(r.said).toEqual(["67:2:9 67:2:10 67:2:11"]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(r.s.get().phase).toBe("listening");
    expect(r.heard).toEqual(["deaf", "hears"]);
    expect((await r.end())).toBeNull();
  });

  it("a day's wird may go on from the end of the mushaf to its beginning", async () => {
    const [one, two]: Array<[number, number]> = [[word("114:5:1"), q.after(114, 6)], [word("1:1:1"), q.after(1, 2)]];
    const r = await sitting({ ranges: [one!, two!], lead: true }, one![0]);
    await vi.advanceTimersByTimeAsync(2000);
    await r.say(one![0], one![1] - 1);
    expect(r.s.get()).toMatchObject({ turning: two![0], next: two![0] });
    // Nothing comes before al-Fatiha: its name is on the page, and nobody is alerted.
    await r.silence(1500);
    expect(r.said).toEqual(["114:4:2 114:4:3 114:4:4"]);
    r.turnTo(two![0]);
    await r.say(two![0], two![1] - 1);
    r.tell([r.event(DONE, two![1] - 1)]);
    expect(r.s.get()).toMatchObject({ phase: "done", next: -1 });
    const silent = new Silent(q, [one!, two!], (w) => q.endsAyah(w), () => 0);
    for (let i = 0; i < 4; i++) silent.show();
    expect(silent.get()).toMatchObject({ done: true, last: two![1] - 1 });
    expect(silent.finish("sheikh")!.stretches).toEqual([one, two]);
  });

  it("whoever goes on past the end has not strayed, and it ends all the same", async () => {
    const [one] = places() as [[number, number]];
    const r = await sitting({ ranges: [one], voice: false }, one[0]);
    await r.say(one[0], one[1] - 1);
    r.tell([r.event(ELSEWHERE, one[1] + 2)]);
    expect(r.said).toEqual([]);
    expect(r.s.get().moment).toBeNull();
    await r.keepTalking(4000);
    expect(r.s.get().phase).toBe("done");
    expect((await r.end())!.record.marks).toEqual([]);
  });
});

describe("a slip", () => {
  it("is asked for without showing the word, and shown once it is passed over; the record names the place it came from", async () => {
    const from = word("2:58:1");
    const r = await sitting({ ranges: [[from, q.after(2, 60)]] }, from);
    const slip = word("2:58:6");
    await r.say(from, slip + 2);
    r.states.set(slip, WRONG);
    const at = q.formAt[slip * 4 + GOING]!;
    const as = [...q.sounds.subarray(at, at + q.formLength[slip * 4 + GOING]!)];
    as[as.indexOf(soundOf("ف"))] = soundOf("و");
    r.tell([r.event(SLIP, slip, { reason: LETTER_CHANGED, sound: soundOf("ف"), heard: soundOf("و"), as })]);
    expect(r.said).toEqual(["tap"]);
    expect(r.s.look(slip)).toBe("asked");
    expect(r.s.get().moment).toMatchObject({ cause: "slip", rung: 1, words: [slip] });
    await r.say(slip + 3, slip + 17);
    r.states.set(slip, WRONG);
    expect(r.s.look(slip)).toBe("wrong");
    expect(r.s.get().moment).toMatchObject({ ending: "passed" });
    await vi.advanceTimersByTimeAsync(12_000);
    const e = await r.end();
    const mark = e!.record.marks[0]!;
    expect(mark).toMatchObject({ kind: "alert", words: [slip], reason: LETTER_CHANGED });
    expect(q.key(mark.there!)).toBe("7:161:7");
    expect(e!.clips.get(slip)!.length).toBeGreaterThan(16000);
  });

  it("put right after the knock is shown as put right", async () => {
    const from = word("2:58:1");
    const r = await sitting({ ranges: [[from, q.after(2, 60)]] }, from);
    const slip = word("2:58:6");
    await r.say(from, slip + 2);
    r.states.set(slip, MISSED);
    r.tell([r.event(SLIP, slip, { reason: SKIPPED })]);
    r.states.set(slip, WAS_MENDED);
    r.tell([r.event(MENDED, slip)]);
    expect(r.s.look(slip)).toBe("mended");
    expect(r.s.get().moment).toMatchObject({ ending: "mended" });
    await r.say(slip + 3, slip + 10);
    expect(r.s.get().moment).toBeNull();
    const e = await r.end();
    expect(e!.record.marks).toMatchObject([{ kind: "alert", ending: "mended" }]);
  });

  it("in a word that was given is nobody's slip", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]] }, from);
    await r.say(from, word("67:3:4"));
    r.s.reveal();
    const next = word("67:3:5");
    await r.say(next + 1, next + 3);
    r.states.set(next, MISSED);
    r.tell([r.event(SLIP, next, { reason: SKIPPED })]);
    expect(r.s.look(next)).toBe("given");
    const e = await r.end();
    expect(numbersOf(e!.record)).toEqual({ alerts: 0, opened: 1, pauses: 0, vague: 0 });
  });

  it("said rightly after all: the mark goes, and the word is shown as said", async () => {
    const from = word("2:58:1");
    const r = await sitting({ ranges: [[from, q.after(2, 60)]] }, from);
    const slip = word("2:58:6");
    await r.say(from, slip + 2);
    r.states.set(slip, WRONG);
    r.tell([r.event(SLIP, slip, { reason: LETTER_CHANGED, sound: 20, heard: 27 })]);
    r.s.forgive([slip]);
    expect(r.s.look(slip)).toBe("said");
    // A whole leap is taken back at once.
    for (const w of [slip + 1, slip + 2]) r.states.set(w, MISSED);
    r.tell([r.event(SLIP, slip + 1, { reason: SKIPPED }), r.event(SLIP, slip + 2, { reason: SKIPPED })]);
    expect(r.s.get().moment!.words).toEqual([slip + 1, slip + 2]);
    r.s.forgive(r.s.get().moment!.words);
    expect(r.s.get().moment).toBeNull();
    expect((await r.end())!.record.marks).toEqual([]);
  });

  it("of a kind the gentle level leaves alone is not shown, and waits in the record", async () => {
    const from = word("2:58:1");
    const r = await sitting({ ranges: [[from, q.after(2, 60)]], level: "gentle" }, from);
    const slip = word("2:58:6");
    await r.say(from, slip + 2);
    r.states.set(slip, WRONG);
    r.tell([r.event(SLIP, slip, { reason: LETTER_CHANGED, sound: 20, heard: 27 })]);
    expect(r.said).toEqual([]);
    expect(r.s.look(slip)).toBe("said");
    expect((await r.end())!.record.marks).toMatchObject([{ kind: "aside", words: [slip] }]);
  });
});

describe("the record", () => {
  it("keeps what was not heard well apart from mistakes", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]] }, from);
    await r.say(from, from + 9);
    r.states.set(from + 4, VAGUE);
    r.states.set(from + 5, VAGUE);
    r.tell([r.event(UNCLEAR, from + 4), r.event(UNCLEAR, from + 5)]);
    expect(r.s.look(from + 4)).toBe("vague");
    const e = await r.end();
    // Two words lost close together: the reciter is told while it still helps.
    expect(r.s.get().faint).toBe(true);
    expect(numbersOf(e!.record)).toEqual({ alerts: 0, opened: 0, pauses: 0, vague: 1 });
    expect(e!.record.marks[0]!.words).toEqual([from + 4, from + 5]);
    expect(placesAgain(q, e!.record.marks, () => false)).toEqual([]);
  });

  it("notes a pause longer than the reciter's own, that they came out of alone", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 9)]], level: "gentle" }, from);
    for (let k = 0; k < 5; k++) {
      const a = word(`67:${k + 3}:1`);
      await r.say(k ? word(`67:${k + 2}:4`) : from, a + 2);
      await r.silence(k < 4 ? 600 : 2100);
    }
    const last = word("67:7:3");
    await r.say(last + 1, last + 3);
    const e = await r.end();
    expect(e!.record.marks).toMatchObject([{ kind: "pause", words: [last + 1] }]);
  });

  it("gives the places again: the ayah when it is short, what is around the word when it is long, and the step into an ayah", () => {
    const mark = (key: string, n = 1) => ({ kind: "alert" as const, words: Array.from({ length: n }, (_, i) => word(key) + i), reason: 1, sound: 0, heard: 0, at: 0 });
    const never = () => false;
    expect(placesAgain(q, [mark("112:2:2")], never)).toEqual([[q.first(112, 2), q.after(112, 2)]]);
    // A long ayah: from the stop before to the stop after; if there is none near, about fifteen words each way.
    const at = [word("2:282:30"), word("2:282:33"), word("2:282:42"), word("2:282:48")];
    expect(placesAgain(q, [mark("2:282:40", 2)], (w) => at.includes(w))).toEqual([[word("2:282:34"), word("2:282:49")]]);
    expect(placesAgain(q, [mark("2:282:40", 2)], never)).toEqual([[word("2:282:26"), word("2:282:56")]]);
    expect(placesAgain(q, [mark("67:3:1")], never)[0]![0]).toBe(word("67:2:8"));
    // Two marks in one ayah are one place, and a surah's first word has no step into it.
    expect(placesAgain(q, [mark("112:2:1"), mark("112:2:2")], never)).toHaveLength(1);
    expect(placesAgain(q, [mark("112:1:1")], never)[0]![0]).toBe(word("112:1:1"));
  });

  it("learns this person's way of saying a sound", () => {
    const h = learned(null, 18, 1);
    expect(h).toEqual({ said: [[18, 30]], took: [[18, 1, 25]] });
    expect(learned(h, 18, 1)).toEqual({ said: [[18, 60]], took: [[18, 1, 50]] });
    expect(learned(h, 0, 0)).toEqual(h);
  });
});

describe("the draft", () => {
  it("is what the record will be, as far as the page knows it, and none before the first word or after the end", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]] }, from);
    expect(r.s.draft()).toBeNull();
    await r.say(from, from + 9);
    const slip = from + 10;
    r.states.set(slip, MISSED);
    r.tell([r.event(SLIP, slip, { reason: SKIPPED })]);
    await r.say(from + 11, from + 20);
    const draft = r.s.draft()!;
    const { record } = (await r.end())!;
    expect(draft).toEqual({ ...record, ms: draft.ms, marks: record.marks.map((m) => ({ ...m, ending: m.ending ?? expect.anything() })) });
    expect(draft).toMatchObject({ words: 20, stretches: [[from, from + 21]] });
    expect(draft.marks[0]).toMatchObject({ kind: "alert", words: [slip], reason: SKIPPED });
    expect(r.s.draft()).toBeNull();
  });
});

describe("a stretch by its name", () => {
  const meta = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta;
  it.each([
    [pair("67:1"), pair("67:14"), "الملك ١–١٤"],
    [pair("112:1"), pair("112:4"), "سورة الإخلاص"],
    [pair("67:30"), pair("68:3"), "الملك ٣٠ إلى القلم ٣"],
    [pair("2:255"), pair("2:255"), "البقرة ٢٥٥"],
    [pair("78:1"), pair("114:6"), "الجزء الثلاثون"],
  ])("%o to %o is %s", (from, to, name) => {
    expect(rangeName(q, meta, q.first(...from), q.after(...to))).toBe(name);
  });
});

describe("a phone call, and leaving", () => {
  it("waits through a call and goes on", async () => {
    const from = word("67:1:1");
    let news!: EarNews;
    const ear: Ear = {
      prepare: async () => undefined,
      open: async (_, n) => {
        news = n;
        return { deafen: () => undefined, rest: async () => true, lookAgain: () => undefined, clip: async () => null, close: async () => ({ recited: [], frames: 0 }) };
      },
    };
    const speaker: Speaker = { near: () => undefined, say: async () => true, tap: () => undefined, hush: () => undefined };
    const s = new Sitting({ way: "front", ranges: [[from, from + 10]], level: "sheikh", voice: true }, { q, ear, speaker, habits: null, forks: async () => null });
    await s.start();
    news.onTrouble("call");
    expect(s.get()).toMatchObject({ phase: "paused", trouble: "call" });
    news.onTrouble("back");
    await vi.advanceTimersByTimeAsync(0);
    expect(s.get()).toMatchObject({ phase: "listening", trouble: null });
    // Taken, and then the page was left too: it waits for the reciter, not for the microphone.
    news.onTrouble("call");
    s.pause();
    expect(s.get()).toMatchObject({ phase: "paused", trouble: null });
    news.onTrouble("back");
    await vi.advanceTimersByTimeAsync(0);
    expect(s.get().phase).toBe("paused");
    expect(await s.finish()).toBeNull();
  });

  it("waits from the start when a call is going on already", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, from + 40]] }, from, { inCall: true });
    expect(r.s.get()).toMatchObject({ phase: "paused", trouble: "call" });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(r.said).toEqual([]);
    r.trouble("back");
    await vi.advanceTimersByTimeAsync(10);
    expect(r.s.get()).toMatchObject({ phase: "listening", trouble: null });
  });

  it("paused while the reciter is speaking, it makes no more sound", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, from + 40]] }, from);
    await r.say(from, from + 6);
    await r.silence(3200);
    r.s.help();
    await vi.advanceTimersByTimeAsync(300);
    expect(r.s.get().phase).toBe("speaking");
    const before = r.said.length;
    r.s.pause();
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.said.length).toBe(before);
    expect(r.s.get().phase).toBe("paused");
    await r.s.resume();
    expect(r.s.get().phase).toBe("listening");
    expect(r.heard.at(-1)).toBe("hears");
  });

  it("lets go of the microphone while paused, and takes it back", async () => {
    const from = word("67:1:1");
    const r = await sitting({ ranges: [[from, q.after(67, 5)]] }, from);
    await r.say(from, from + 5);
    r.s.pause();
    expect(r.s.get().phase).toBe("paused");
    // Nobody is helped while nobody is heard.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(r.said).toEqual([]);
    await r.s.resume();
    expect(r.s.get().phase).toBe("listening");
    expect(r.heard).toEqual(["rests", "back", "hears"]);
  });

  it("says so when the microphone is refused", async () => {
    const ear: Ear = {
      prepare: async () => undefined,
      open: async (_, n) => {
        n.onTrouble("denied");
        throw new Error("denied");
      },
    };
    const speaker: Speaker = { near: () => undefined, say: async () => true, tap: () => undefined, hush: () => undefined };
    const s = new Sitting({ way: "front", ranges: null, level: "sheikh", voice: true }, { q, ear, speaker, habits: null, forks: async () => null });
    await s.start();
    expect(s.get()).toMatchObject({ phase: "broken", trouble: "denied" });
  });
});

describe("a lesson's turn", () => {
  const turn = { first: 9000, calm: 1.5, most: 1 as const, said: [] };
  const seven = () => [word("1:7:1"), word("1:7:9") + 1] as [number, number];

  it("when the voice stops near its end, the listener is asked to hurry, and once more when the last word was not told then", async () => {
    const [from, to] = seven();
    const t = await sitting({ ranges: [[from, to]], voice: false, turn }, from);
    const hurries = () => t.heard.filter((x) => x === "hurry").length;
    // A breath in the middle of it is a breath.
    await t.say(from, from + 3);
    await t.silence(500);
    expect(hurries()).toBe(0);
    // Two words before the end: they were said, most likely, and are not told of yet.
    await t.say(from + 4, to - 3);
    await t.silence(200);
    expect(hurries()).toBe(0);
    await t.silence(300);
    expect(hurries()).toBe(1);
    await t.silence(900);
    expect(hurries()).toBe(2);
    expect(t.s.shown.phase).toBe("listening");
    // The last word is told, and the voice has stopped: the turn is over within a second.
    await t.say(to - 2, to - 1);
    await t.silence(900);
    expect(t.s.shown.phase).toBe("done");
    expect(hurries()).toBe(2);
  });

  it("a word like the last one is not the end: when the word before it was not said, it waits for more than a breath", async () => {
    const [from, to] = seven();
    const t = await sitting({ ranges: [[from, to]], voice: false, turn }, from);
    await t.silence(200);
    await t.say(from, to - 4);
    // The listener takes what it has heard for the passage's last word, for a moment.
    await t.say(to - 1, to - 1);
    await t.silence(1500);
    expect(t.s.shown.phase).toBe("listening");
    await t.silence(500);
    expect(t.s.shown.phase).toBe("done");
  });

  it("whoever seems to be elsewhere for a moment is not told so: only when it holds", async () => {
    const [from, to] = seven();
    const t = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    const away = () => t.event(ELSEWHERE, word("2:7:1"));
    await t.say(from, from + 1);
    t.tell([away()]);
    await t.keepTalking(1200);
    await t.say(from + 2, from + 3);
    expect(t.said).toEqual([]);
    // Now it goes on, and nothing of the passage comes.
    t.tell([away()]);
    await t.keepTalking(1600);
    expect(t.said).toEqual([]);
    await t.keepTalking(900);
    expect(t.said).toEqual(["tap"]);
  });

  it("whoever says another ayah in its place, and stops there, has gone elsewhere all the same", async () => {
    const [from, to] = seven();
    const t = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    t.tell([t.event(ELSEWHERE, word("2:7:1"))]);
    await t.keepTalking(1000);
    const { record, missing } = (await t.end())!;
    expect(record.marks).toMatchObject([{ kind: "alert", there: word("2:7:1") }]);
    expect(missing).toHaveLength(to - from);
  });

  it("the next ayah in place of this one is another place, also when the listener takes some of it for the isti'adha", async () => {
    const [from, to] = [word("79:11:1"), word("79:11:4") + 1];
    const t = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    const words = Int32Array.from([...Array.from({ length: 9 }, (_, i) => q.words + i), ...Array.from({ length: to - from }, (_, i) => from + i)]);
    const opening = (last: number, events: EarEvent[] = []) => t.raw({ words, state: Uint8Array.from(words, (_, i) => (i <= last ? SAID : COMING)), now: last * 25, last, from: -1, placed: true, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 }, events);
    t.tell([t.event(ELSEWHERE, word("79:12:1"))]);
    for (let i = 2; i < 8; i++) {
      opening(i, i === 4 ? [t.event(ELSEWHERE, word("79:12:3"))] : []);
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(t.said).toEqual(["tap"]);
    // In a lesson about that very place, the isti'adha is still the isti'adha.
    const nahl = await sitting({ ranges: [[word("16:97:1"), word("16:97:4")]], voice: true, turn }, word("16:97:1"));
    for (let i = 2; i < 8; i++) {
      nahl.raw({ words, state: Uint8Array.from(words, (_, k) => (k <= i ? SAID : COMING)), now: i * 25, last: i, from: -1, placed: true, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 }, [nahl.event(ELSEWHERE, word("16:98:3"))]);
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(nahl.said).toEqual([]);
  });

  it("the isti'adha and the basmala before it are no other place, however slowly they are said", async () => {
    const [from, to] = seven();
    for (const plan of [{ turn }, {}]) {
      const t = await sitting({ ranges: [[from, to]], voice: true, ...plan }, from);
      const words = Int32Array.from([...Array.from({ length: 9 }, (_, i) => q.words + i), ...Array.from({ length: to - from }, (_, i) => from + i)]);
      const opening = (last: number, events: EarEvent[] = []) => t.raw({ words, state: Uint8Array.from(words, (_, i) => (i <= last ? SAID : COMING)), now: last * 25, last, from: -1, placed: true, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 }, events);
      for (let i = 0; i < 9; i++) {
        // «فاستعذ بالله من الشيطان الرجيم»: the listener takes it for an-Nahl 98.
        opening(i, i === 4 ? [t.event(ELSEWHERE, word("16:98:3"))] : []);
        await vi.advanceTimersByTimeAsync(700);
      }
      expect(t.said).toEqual([]);
    }
  });

  it("a word that was heard and in the end was not is told apart from one that was never said", async () => {
    const [from, to] = seven();
    const t = await sitting({ ranges: [[from, to]], voice: false, turn }, from);
    await t.say(from, to - 2);
    t.states.set(to - 1, SAID_JUST_NOW);
    await t.keepTalking(400);
    t.states.set(to - 1, COMING);
    t.states.set(to - 3, COMING);
    t.tell();
    const { missing, unsure } = (await t.end())!;
    expect(missing).toEqual([]);
    expect(unsure).toEqual([to - 3, to - 1]);
    const other = await sitting({ ranges: [[from, to]], voice: false, turn }, from);
    await other.say(from, to - 2);
    expect((await other.end())!).toMatchObject({ missing: [to - 1], unsure: [] });
  });

  it("whoever goes on to the next ayah, or says it once more, has said it right all the same", async () => {
    const [from, to] = seven();
    // «فادخلي في عبادي» and then «وادخلي جنتي»: the listener takes it for this ayah again, and otherwise than it is.
    const more = (t: Awaited<ReturnType<typeof sitting>>) => {
      t.states.set(from, WRONG);
      t.states.set(from + 2, VAGUE);
      t.tell([t.event(SLIP, from, { reason: ANOTHER })]);
    };
    const t = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    await t.silence(200);
    await t.say(from, to - 1);
    more(t);
    await t.keepTalking(1000);
    expect(t.s.shown.phase).toBe("listening");
    await t.silence(900);
    expect(t.s.shown.phase).toBe("done");
    expect(t.said).toEqual([]);
    expect(t.s.look(from)).toBe("said");
    const { record, missing, unsure } = (await t.end())!;
    expect([record.marks, missing, unsure]).toEqual([[], [], []]);
    // And whoever does not stop is told so after some seconds.
    const other = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    await other.silence(200);
    await other.say(from, to - 1);
    more(other);
    await other.keepTalking(3000);
    expect(other.s.shown.phase).toBe("listening");
    await other.keepTalking(900);
    expect(other.s.shown.phase).toBe("done");
    // What was otherwise the first time is not forgotten by that.
    const slipped = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    await slipped.say(from, from + 3);
    slipped.states.set(from + 2, WRONG);
    slipped.tell([slipped.event(SLIP, from + 2, { reason: ANOTHER })]);
    await slipped.silence(300);
    slipped.states.set(from + 2, WAS_MENDED);
    await slipped.say(from + 4, to - 1);
    expect((await slipped.end())!.record.marks).toMatchObject([{ kind: "alert", words: [from + 2] }]);
  });

  it("a last word that was heard for a moment and then no more was said, most likely: the turn is over, and nobody is helped", async () => {
    const [from, to] = seven();
    const t = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    await t.silence(200);
    await t.say(from, to - 2);
    t.states.set(to - 1, SAID_JUST_NOW);
    await t.keepTalking(400);
    t.states.set(to - 1, COMING);
    await t.silence(1500);
    expect(t.s.shown.phase).toBe("listening");
    await t.silence(500);
    expect(t.s.shown.phase).toBe("done");
    expect(t.said).toEqual([]);
    const { record, missing, unsure } = (await t.end())!;
    expect([record.marks, missing, unsure]).toEqual([[], [], [to - 1]]);
    // Whoever stops before it, and has not said it, is waited for and helped.
    const other = await sitting({ ranges: [[from, to]], voice: true, turn }, from);
    await other.silence(200);
    await other.say(from, to - 2);
    await other.silence(12_000);
    expect(other.said[0]).toBe("tap");
  });

  it("a sitting is not hurried: whoever stops in it may be thinking", async () => {
    const [from, to] = seven();
    const t = await sitting({ ranges: [[from, to]], voice: false }, from);
    await t.say(from, to - 2);
    await t.silence(2000);
    expect(t.heard).not.toContain("hurry");
  });
});

describe("«صامتًا»", () => {
  const steps = () => {
    const from = q.first(67, 1);
    let clock = 0;
    const s = new Silent(q, [[from, q.after(67, 4)]], (w) => q.endsAyah(w), () => clock);
    return { from, s, wait: (ms: number) => void (clock += ms) };
  };

  it("brings back a stretch at each touch, and one word when the thread is lost", () => {
    const { from, s } = steps();
    s.show();
    expect(s.get()).toMatchObject({ last: q.after(67, 1) - 1, next: q.first(67, 2) });
    expect(s.look(from)).toBe("said");
    s.hint();
    expect(s.look(q.first(67, 2))).toBe("given");
    expect(s.get().next).toBe(q.first(67, 2) + 1);
    s.back();
    expect(s.look(q.first(67, 2))).toBeUndefined();
    expect(s.get().next).toBe(q.first(67, 2));
  });

  it("keeps the words touched as not what was said, the hints and the long pauses", () => {
    const { from, s, wait } = steps();
    wait(5000);
    s.show();
    s.touch(from + 2);
    s.touch(from + 3);
    s.touch(from + 3);
    wait(20_000);
    s.show();
    wait(1000);
    s.hint();
    wait(9000);
    s.show();
    wait(6000);
    s.show();
    expect(s.get()).toMatchObject({ done: true, next: -1, doubts: 1 });
    const r = s.finish("sheikh")!;
    expect(r).toMatchObject({ way: "silent", stretches: [[from, q.after(67, 4)]], words: q.after(67, 4) - from });
    expect(r.marks.filter((m) => m.kind !== "pause")).toMatchObject([{ kind: "alert", words: [from + 2], reason: SELF }, { kind: "opened", words: [q.first(67, 3)] }]);
    expect(r.marks.filter((m) => m.kind === "pause")).toMatchObject([{ words: [q.first(67, 2)] }]);
  });

  it("is no record when nothing was recited", () => {
    expect(steps().s.finish("sheikh")).toBeNull();
  });
});

describe("a place told again", () => {
  it("a new place ends what was being helped with", async () => {
    const from = word("67:1:1");
    const r = await sitting({}, from);
    await r.say(from, from + 5);
    await r.silence(3600);
    expect(r.s.get().moment).toMatchObject({ cause: "silence" });
    r.tell([r.event(PLACE, word("78:1:1"))]);
    expect(r.s.get().moment).toBeNull();
  });
});
