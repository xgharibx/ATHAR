// @vitest-environment jsdom
/**
 * «المفترقات» on its pages: an empty map, a slip that becomes a thread on it, the two places as two roads, both ways to
 * recite until it is settled, one's own rule beside it, and what is alike in what one holds before it is mixed up.
 */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getForks, getNotes, hold, keepNote, lastSittings, removeSitting, saveSitting } from "@/hifz2/db";
import type { QuranSounds } from "@/hifz2/ear/quran";
import type { Mark, SittingRecord } from "@/hifz2/record";
import { DEFAULTS, setSettings } from "@/hifz2/settings";
import { readTwins } from "@/hifz2/fork/twins";
import { forkAddress, forkName, readFork } from "@/hifz2/fork/useForks";
import { loadSounds } from "@/hifz2/words";
import { useQ2Store } from "@/quran2/store";
import { clear, setUp, Stage } from "./hifz2Stage";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("@/hifz2/ear/ear", () => ({ theEar: async () => ({ prepare: async () => undefined }) }));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => true, earInstalled: async () => true, earMegabytes: () => 23, installEar: async () => undefined }));
vi.mock("@/hifz2/voice", () => ({ allowSound: () => undefined, knocking: () => 0, sounding: () => null, playBack: () => ({ done: Promise.resolve(), stop: () => undefined }), ReciterVoice: class { near() {} hush() {} tap() {} async say() { return true; } } }));
/** A reciter who waits at each word until the test lets him go on. */
const reciter = vi.hoisted(() => ({ asked: [] as Array<[number, number]>, at: null as null | ((w: number) => void), end: null as null | ((said: boolean) => void) }));
vi.mock("@/hifz2/lesson/teacher", () => ({
  TeacherVoice: class {
    play(from: number, to: number, onWord: (w: number) => void) {
      reciter.asked.push([from, to]);
      reciter.at = onWord;
      return new Promise<boolean>((done) => (reciter.end = done));
    }
    /** As the real one: what was stopped was not said to its end. */
    hush() {
      reciter.end?.(false);
      reciter.end = null;
    }
  },
}));
const told = vi.hoisted(() => ({ errors: [] as string[] }));
vi.mock("react-hot-toast", async (real) => ({ ...(await real<typeof import("react-hot-toast")>()), toast: { error: (x: string) => void told.errors.push(x), success: () => undefined } }));
vi.mock("@/lib/appDialogs", () => ({ askConfirm: async () => true }));

const DAY = 86_400_000;
let q: QuranSounds;
let stage: Stage;
const NOON = new Date(2026, 11, 26, 12).getTime();
const word = (key: string) => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number];
  return q.first(s, a) + w - 1;
};
const ayah = (w: number): [number, number] => [q.ayahAt[q.ayahOf(w)]!, q.ayahAt[q.ayahOf(w) + 1]!];
const slip = (at: string, there: string): Mark => ({ kind: "alert", words: [word(at)], reason: 3, sound: 0, heard: 0, there: word(there), fork: true, at: 0, ending: "mended" });
/** Recited on a day after the first, in the forenoon. */
const recited = (day: number, places: string[], marks: Mark[] = []): SittingRecord => ({ at: NOON + day * DAY - 3_600_000, ms: 60_000, way: "front", level: "sheikh", stretches: places.map((k) => ayah(word(k))), words: 40, marks, caught: [] });
const today = (day: number) => vi.setSystemTime(NOON + day * DAY);
const rows = () => stage.all(".hz-fork-row");
const lines = () => stage.all(".hz-fork-row > small");
/** What is asked to be recited, as ayahs. */
const asked = () => {
  const r = new URLSearchParams(stage.where.split("?")[1]).get("r") ?? "";
  return r.split(".").map((x) => q.ref(Number(x.split("-")[0])).slice(0, 2).join(":"));
};
const write = async (text: string) => {
  const box = document.querySelector<HTMLTextAreaElement>("#hz-note")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

beforeAll(async () => {
  setUp();
  q = await loadSounds();
}, 30_000);
beforeEach(async () => {
  // The days go by the clock of the test; what waits still waits as it does.
  vi.useFakeTimers({ toFake: ["Date"] });
  today(0);
  setSettings({ ...DEFAULTS, noticed: true });
  useQ2Store.setState({ hifz: {}, tasmeeLog: [] });
  Object.assign(reciter, { asked: [], at: null, end: null });
  told.errors = [];
  await clear(q);
  for (const key of (await getNotes()).keys()) await keepNote(key, "");
  stage = new Stage();
});
afterEach(async () => {
  await stage.close();
  vi.useRealTimers();
});

describe("a map drawn from one's own slips", () => {
  it("is empty at first, says what will draw it, and shows an example", async () => {
    await stage.open("/quran/hifz/forks");
    await stage.until(() => document.querySelector(".hz-map.is-empty"));
    expect(document.querySelector(".hz-ring")).toBeNull();
    expect(stage.button("اعبر")).toBeUndefined();
    expect(stage.text(".hz-twins")).toContain("قل لي ما تحفظه");
    await stage.press("انظر مثالًا");
    await stage.until(() => document.querySelector(".hz-road"));
    expect(stage.text(".hz-top h1")).toBe("البقرة ٥٨ والأعراف ١٦١");
    // It is no slip of theirs, and nothing says that it is.
    expect(document.querySelector(".hz-slipped, .hz-two-ways.is-here")).toBeNull();
    expect(stage.text("main")).not.toContain("اختلطا");
    expect(await getForks()).toEqual([]);
  });

  it("a slip draws a thread; both ways are recited the next day, and three days after; then it is settled", async () => {
    await saveSitting(q, recited(0, ["2:58:6"], [slip("2:58:6", "7:161:7")]));
    await stage.open("/quran/hifz/forks");
    await stage.until(() => rows().length);
    expect(rows()[0]).toMatch(/^البقرة ٥٨ والأعراف ١٦١/);
    expect(lines()).toEqual(["اختلطا عليك اليوم. يعود إليك غدًا."]);
    expect(document.querySelectorAll(".hz-thread.is-0.is-on")).toHaveLength(1);
    // Nothing waits today: it may be crossed before its time, and that is not pressed upon anyone.
    expect(stage.button("اعبرها قبل موعدها")!.className).toContain("is-quiet");

    today(1);
    await stage.reopen("/quran/hifz/forks");
    await stage.until(() => stage.button("اعبر مفترق اليوم"));
    expect(lines()).toEqual(["اختلطا عليك أمس. لم تعبره بعد."]);
    await stage.press("اعبر مفترق اليوم");
    // First the place that was slipped, then the one it was mixed up with.
    expect(stage.where).toMatch(/^\/quran\/hifz\/recite\?way=front&r=/);
    expect(asked()).toEqual(["2:58", "7:161"]);

    // One way alone is not a fork crossed.
    await saveSitting(q, recited(1, ["2:58:6"]));
    await stage.reopen("/quran/hifz/forks");
    await stage.until(() => rows().length);
    expect(lines()).toEqual(["اختلطا عليك أمس. لم تعبره بعد."]);
    await saveSitting(q, { ...recited(1, ["7:161:7"]), at: NOON + DAY - 1000 });
    await stage.reopen("/quran/hifz/forks");
    await stage.until(() => lines()[0]?.includes("عبرتَه"));
    expect(lines()).toEqual(["اختلطا عليك أمس. عبرتَه مرة، ويعود بعد ٣ أيام."]);
    expect(document.querySelectorAll(".hz-thread.is-1")).toHaveLength(1);

    today(4);
    await stage.reopen("/quran/hifz/forks");
    await stage.until(() => lines()[0]?.includes("ودوره اليوم"));
    await saveSitting(q, recited(4, ["2:58:6", "7:161:7"]));
    await stage.reopen("/quran/hifz/forks");
    await stage.until(() => lines()[0]?.includes("رسخ"));
    expect(lines()).toEqual(["اختلطا عليك قبل ٤ أيام. رسخ."]);
    expect(stage.all("h2")).toContain("رسخت");
    expect(document.querySelectorAll(".hz-thread.is-2")).toHaveLength(1);
    // Nothing more is asked of it.
    expect(stage.button("اعبر")).toBeUndefined();
  });

  it("slips again after it was settled, and is there again; without its record it was never there", async () => {
    await saveSitting(q, recited(-9, ["7:161:7"], [slip("7:161:7", "2:58:6")]));
    await saveSitting(q, recited(-8, ["2:58:6", "7:161:7"]));
    await saveSitting(q, recited(-5, ["2:58:6", "7:161:7"]));
    await saveSitting(q, recited(0, ["2:58:6"], [slip("2:58:6", "7:161:7")]));
    await stage.open("/quran/hifz/forks");
    await stage.until(() => rows().length);
    // The same two ayahs are one fork, whichever of them was slipped.
    expect(lines()).toEqual(["اختلطا عليك مرتين، آخرها اليوم. يعود إليك غدًا."]);
    for (const r of await lastSittings(9)) await removeSitting(q, r);
    await stage.reopen("/quran/hifz/forks");
    await stage.until(() => document.querySelector(".hz-map.is-empty"));
  });

  it("goes from one thread to the next, and a touch near a thread is meant for it", async () => {
    await saveSitting(q, recited(-3, ["2:58:6"], [slip("2:58:6", "7:161:7")]));
    await saveSitting(q, recited(-2, ["82:14:1"], [slip("82:14:1", "83:23:1")]));
    await stage.open("/quran/hifz/forks");
    await stage.until(() => rows().length === 2);
    const name = () => stage.text(".hz-map-name b");
    const first = name();
    await stage.press("المفترق التالي");
    expect(name()).not.toBe(first);
    await stage.press("المفترق التالي");
    expect(name()).toBe(first);
    const ring = document.querySelector<SVGSVGElement>(".hz-ring")!;
    expect(ring.getAttribute("aria-label")).toBe("خريطة مفترقاتك على المصحف: مفترقان");
    ring.getBoundingClientRect = () => ({ left: 0, top: 0, width: 320, height: 320 }) as DOMRect;
    const touch = async (x: number, y: number) => act(async () => void ring.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, clientX: x, clientY: y })));
    // The end of the mushaf is at the top, a little to the right; al-Baqarah a little to the left.
    await touch(168, 44);
    expect(name()).toBe("الانفطار ١٤ والمطففين ٢٣");
    await touch(290, 290);
    expect(name()).toBe("الانفطار ١٤ والمطففين ٢٣");
    const end = document.querySelectorAll(".hz-thread:not(.is-on) circle")[1]!;
    await touch(Number(end.getAttribute("cx")), Number(end.getAttribute("cy")));
    expect(name()).toBe("البقرة ٥٨ والأعراف ١٦١");
  });
});

describe("a map with many of them", () => {
  it("shows the first eight of a kind, and all of them when asked", async () => {
    const pairs = readTwins(readFileSync("public/data/hifz2/twins.txt", "utf8")).filter((_, i) => i % 290 === 3).slice(0, 13).map((p) => p.map((w) => q.key(w)) as [string, string]);
    for (const [i, [a, b]] of pairs.entries()) await saveSitting(q, recited(-2 - i, [a], [slip(a, b)]));
    await stage.open("/quran/hifz/forks");
    await stage.until(() => rows().length);
    expect(rows()).toHaveLength(8);
    expect(document.querySelectorAll(".hz-thread")).toHaveLength(13);
    // Six at most in one sitting.
    expect(stage.button("اعبر ٦ مفترقات")).toBeDefined();
    await stage.press("أظهر ٥ مفترقات أخرى");
    expect(rows()).toHaveLength(13);
    expect(document.querySelector(".hz-more")).toBeNull();
  });
});

describe("two places from near", () => {
  const open = async (x = "2.58.6-7.161.7") => {
    await stage.open(`/quran/hifz/fork?x=${x}`);
    await stage.until(() => document.querySelector(".hz-road") ?? document.querySelector(".hz-card.hz-line"));
  };

  it("one road where they say the same, two where they part, with what the text itself tells of them", async () => {
    await saveSitting(q, recited(0, ["2:58:6"], [slip("2:58:6", "7:161:7")]));
    await open();
    expect(stage.all(".hz-one")[1]).toBe("هَـٰذِهِ ٱلْقَرْيَةَ");
    expect(stage.all(".hz-two-ways.is-here .hz-q")).toEqual(["البقرة ٥٨: فَكُلُوا۟", "الأعراف ١٦١: وَكُلُوا۟"]);
    expect(stage.text(".hz-slipped")).toBe("هنا اختلطا");
    expect(stage.text(".hz-tells")).toContain("علاماتٍ للحفظ لا للمعنى");
    // What is alike around the two ayahs is there for whoever asks.
    const n = document.querySelectorAll(".hz-road .hz-q").length;
    await stage.press("وما حولهما متشابه، أظهره");
    expect(document.querySelectorAll(".hz-road .hz-q").length).toBeGreaterThan(n);
    await stage.press("الآيتان وحدهما");
    expect(document.querySelectorAll(".hz-road .hz-q")).toHaveLength(n);
    await stage.press("اتلُ الموضعين");
    expect(asked()).toEqual(["2:58", "7:161"]);
  });

  it("a word stands once in the mushaf and many times without its «و»: the rule names the one place", async () => {
    await open("4.13.16-9.89.9");
    const where = stage.all(".hz-where dd");
    expect(where.some((x) => x === "في النساء ١٣ وحدها")).toBe(true);
  });

  it("the reciter goes down one road, the word he says is lit on it, and a second touch stops him", async () => {
    await open();
    const b = [...document.querySelectorAll<HTMLButtonElement>(".hz-signpost")];
    const playing = (n: number) => stage.until(() => reciter.asked.length === n, `the reciter asked ${n} times`);
    expect(b.map((x) => x.getAttribute("aria-label"))).toEqual(["اسمع البقرة ٥٨", "اسمع الأعراف ١٦١"]);
    await stage.press("اسمع الأعراف ١٦١");
    await playing(1);
    expect(reciter.asked).toEqual([[word("7:161:1"), word("7:161:20") + 1]]);
    expect(b[1]!.getAttribute("aria-pressed")).toBe("true");
    await act(async () => reciter.at!(word("7:161:7")));
    expect(stage.all(".is-now")).toEqual(["وَكُلُوا۟"]);
    // A word that both share is lit where it is written once.
    await act(async () => reciter.at!(word("7:161:5")));
    expect(stage.all(".is-now")).toEqual(["هَـٰذِهِ"]);
    // The other road: he leaves this one.
    const old = reciter.at!;
    await stage.press("اسمع البقرة ٥٨");
    await playing(2);
    expect(reciter.asked[1]).toEqual([word("2:58:1"), word("2:58:20") + 1]);
    await act(async () => old(word("7:161:7")));
    expect(stage.all(".is-now")).toEqual([]);
    expect(b.map((x) => x.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    await stage.press("قف");
    expect(b.map((x) => x.getAttribute("aria-pressed"))).toEqual(["false", "false"]);
    expect(stage.all(".is-now")).toEqual([]);
    // Stopped by the person, or by leaving the page: nothing has gone wrong, and nothing says so.
    await stage.press("اسمع البقرة ٥٨");
    await playing(3);
    await stage.go("/quran/hifz/forks");
    expect(reciter.end).toBeNull();
    expect(told.errors).toEqual([]);
    // His recording cannot be had: that is said.
    await stage.go("/quran/hifz/fork?x=2.58.6-7.161.7");
    await stage.press("اسمع البقرة ٥٨");
    await playing(4);
    await act(async () => reciter.end!(false));
    expect(told.errors).toEqual(["لم يصل صوت القارئ. تأكد من الاتصال."]);
    expect(stage.button("قف")).toBeUndefined();
  });

  it("one's own rule is kept while it is written and when the page is left, and is there on the map and in the next record", async () => {
    await saveSitting(q, recited(0, ["2:58:6"], [slip("2:58:6", "7:161:7")]));
    await open();
    await write("الدخول يعقبه الأكل بالفاء");
    // Left before a moment has passed.
    await stage.go("/quran/hifz/forks");
    await stage.until(() => stage.text(".hz-rule"));
    expect([...(await getNotes())]).toEqual([["2:58|7:161", "الدخول يعقبه الأكل بالفاء"]]);
    expect(stage.text(".hz-rule")).toBe("ضابطك: الدخول يعقبه الأكل بالفاء");
    const r = recited(1, ["7:161:7"], [slip("7:161:7", "2:58:6")]);
    await saveSitting(q, r);
    today(1);
    await stage.go(`/quran/hifz/record/${r.at}`);
    await stage.until(() => stage.text(".hz-marks").includes("ضابطك هنا"));
    expect(stage.text(".hz-marks")).toContain("ضابطك هنا: الدخول يعقبه الأكل بالفاء");
    // Emptied, it is gone.
    await stage.go("/quran/hifz/fork?x=2.58.6-7.161.7");
    await stage.until(() => document.querySelector<HTMLTextAreaElement>("#hz-note")?.value);
    await write("  ");
    await stage.wait(800);
    expect([...(await getNotes())]).toEqual([]);
  });

  it("an address that names no fork says so, and a wrong one is no fork at all", async () => {
    await open("1.1.1-112.1.1");
    expect(stage.text(".hz-line")).toBe("لا أجد هنا موضعين متشابهين.");
    const read = (x: string) => readFork(q, new URLSearchParams({ x }));
    expect(read("2.58.6-7.161.7")).toEqual([word("2:58:6"), word("7:161:7")]);
    expect(["", "2.58.6", "7.161.7-2.58.6", "2.58.6-2.58.6", "2.287.1-7.1.1", "115.1.1-2.3.4", "2.58.99-7.161.7", "a.b.c-1.1.1", "2.58.0-7.161.7", "2.58.6-7.161.7-9.1.1"].map(read)).toEqual(Array(10).fill(null));
    // Either way round it is one address, and its name says the surah once when it is one surah.
    expect(forkAddress(q, word("7:161:7"), word("2:58:6"))).toBe("/quran/hifz/fork?x=2.58.6-7.161.7");
    expect(forkName(q, word("2:48:13"), word("2:123:13"))).toBe("البقرة ٤٨ و١٢٣");
  });

  it("a slip before the shared words: they are said after it on the map, and it is marked on the road", async () => {
    await saveSitting(q, recited(0, ["6:32:7"], [slip("6:32:7", "7:169:34")]));
    await stage.open("/quran/hifz/forks");
    await stage.until(() => rows().length);
    expect(stage.text(".hz-fork-row .hz-q").normalize()).toBe("وَلَلدَّارُ أو وَٱلدَّارُ ٱلْـَٔاخِرَةُ خَيْرٌ".normalize());
    await stage.press("الأنعام ٣٢ والأعراف ١٦٩");
    await stage.until(() => document.querySelector(".hz-road"));
    expect(stage.all(".hz-two-ways.is-here .hz-q").map((x) => x.normalize())).toEqual(["الأنعام ٣٢: وَلَلدَّارُ", "الأعراف ١٦٩: وَٱلدَّارُ"].map((x) => x.normalize()));
    // Each of the two wordings stands in its own place only: there is no rule in that, and none is told.
    expect(document.querySelector(".hz-where")).toBeNull();
  });

  it("two places of one ayah are told apart by their order", async () => {
    // «وعسى أن تكرهوا شيئًا وهو خير لكم»، «وعسى أن تحبوا شيئًا وهو شر لكم».
    await open("2.216.9-2.216.16");
    expect(stage.text(".hz-top h1")).toBe("موضعان في البقرة ٢١٦");
    expect(stage.all(".hz-signpost small")).toEqual(["الموضع الأول", "الموضع الثاني"]);
    expect([...document.querySelectorAll(".hz-signpost")].map((x) => x.getAttribute("aria-label"))).toEqual(["اسمع البقرة ٢١٦، الموضع الأول", "اسمع البقرة ٢١٦، الموضع الثاني"]);
  });
});

describe("before it is mixed up", () => {
  /** How many are left, as the page says it. */
  const left = () => Number((stage.text(".hz-twins .hz-head span").match(/[٠-٩]+/)?.[0] ?? "").replace(/./g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  it("five at a time of what is most alike in what one holds, and other five the next time", async () => {
    await hold(Array.from({ length: 6236 - q.surahAt[77]! }, (_, i) => q.surahAt[77]! + i), "told");
    await stage.open("/quran/hifz/forks");
    await stage.until(() => stage.button("جرّبها"));
    expect(stage.text(".hz-twins")).toContain("اتلُ منها خمسة على الوجهين");
    await stage.press("جرّبها");
    const first = asked();
    // Every one of them is held, and none is asked for twice.
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(new Set(first).size).toBe(first.length);
    expect(first.every((k) => Number(k.split(":")[0]) >= 78)).toBe(true);
    // Left without reciting them: they are still the next ones. Recited rightly: others come.
    const ranges = new URLSearchParams(stage.where.split("?")[1]).get("r")!.split(".").map((x) => x.split("-").map(Number) as [number, number]);
    await stage.go("/quran/hifz/forks");
    await stage.until(() => stage.button("جرّبها"));
    const many = left();
    await stage.press("جرّبها");
    expect(asked()).toEqual(first);
    await saveSitting(q, { ...recited(0, []), stretches: ranges });
    await stage.go("/quran/hifz/forks");
    await stage.until(() => left() > 0 && left() <= many - 5);
    await stage.press("جرّبها");
    expect(asked()).not.toEqual(first);
  });

  it("one that is mixed up leaves the list and joins the map", async () => {
    await hold(Array.from({ length: 6236 - q.surahAt[77]! }, (_, i) => q.surahAt[77]! + i), "told");
    await stage.open("/quran/hifz/forks");
    const many = () => stage.text(".hz-twins .hz-head span");
    await stage.until(() => many());
    const before = many();
    await saveSitting(q, recited(0, ["83:8:4"], [slip("83:8:4", "83:19:4")]));
    await stage.reopen("/quran/hifz/forks");
    await stage.until(() => many() && many() !== before);
    expect(rows()).toHaveLength(1);
  });
});

describe("the first page's line about it", () => {
  it("says what it is, then what waits, then what comes", async () => {
    await stage.open("/quran/hifz");
    const line = () => stage.all(".hz-row").find((x) => x.includes("مفترقاتك")) ?? "";
    await stage.until(() => line().includes("ما يختلط عليك من المتشابه، في خريطة"));
    await saveSitting(q, recited(-1, ["2:58:6"], [slip("2:58:6", "7:161:7")]));
    await stage.reopen("/quran/hifz");
    await stage.until(() => line().includes("مفترق واحد ينتظرك اليوم"));
    await saveSitting(q, recited(-2, ["82:14:1"], [slip("82:14:1", "83:23:1")]));
    await stage.reopen("/quran/hifz");
    await stage.until(() => line().includes("مفترقان ينتظرانك اليوم"));
    await stage.press("مفترقاتك");
    expect(stage.where).toBe("/quran/hifz/forks");
  });
});
