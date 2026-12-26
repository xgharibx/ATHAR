// @vitest-environment jsdom
/**
 * «خمسًا خمسًا» on its page: what is seen of a lesson at each moment, what its buttons do, what is
 * kept of it, and how it comes back later the same day. The lesson itself is played by hand here;
 * tests/hifz2Teaching.test.ts plays it with a learner.
 */
import "fake-indexeddb/auto";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getHeld, getProgress, keepProgress, lastSittings, saveSitting } from "@/hifz2/db";
import type { QuranSounds } from "@/hifz2/ear/quran";
import type { LessonEnd, LessonShown } from "@/hifz2/lesson/lesson";
import type { Path, Task } from "@/hifz2/lesson/path";
import { TEACHERS } from "@/hifz2/lesson/teachers";
import { DEFAULTS, getSettings, setSettings } from "@/hifz2/settings";
import { returnsOf } from "@/hifz2/tend/back";
import { timesOf } from "@/hifz2/pray/times";
import type { Wish } from "@/hifz2/tend/wird";
import { loadSounds } from "@/hifz2/words";
import { useNoorStore } from "@/store/noorStore";
import { clear, setUp, Stage } from "./hifz2Stage";

vi.setConfig({ testTimeout: 20_000 });
const ears = vi.hoisted(() => ({ lost: false }));
/** A winter day in Cairo, whatever the clock of the computer that runs this. */
vi.mock("@/hifz2/pray/times", async (original) => ({ ...(await original<object>()), timesOf: () => ({ Fajr: "05:16", Sunrise: "06:48", Dhuhr: "11:55", Asr: "14:43", Maghrib: "17:03", Isha: "18:25" }) }));
vi.mock("@/hifz2/ear/ear", () => ({
  theEar: async () => {
    if (ears.lost) throw new Error("its code did not arrive");
    return { prepare: async () => undefined };
  },
}));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => true, earInstalled: async () => true, earMegabytes: () => 23, installEar: async () => undefined }));
const heard = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock("@/hifz2/voice", () => ({ allowSound: () => undefined, knocking: () => heard.list.push("knock"), playBack: () => ({ done: Promise.resolve(), stop: () => undefined }), ReciterVoice: class { near() {} hush() {} tap() {} async say() { return true; } } }));
vi.mock("@/hifz2/lesson/tones", () => ({ tones: { yours: () => heard.list.push("yours"), right: () => heard.list.push("right"), taken: () => heard.list.push("taken") } }));
vi.mock("@/hifz2/lesson/teacher", () => ({ TeacherVoice: class { constructor(_: unknown, public reciter: number) {} } }));

/** The lesson, moved by the test. */
type Played = { path: Path; shown: LessonShown; tools: { keep: (n: number) => void; voice: { reciter: number } }; put: (x: Partial<LessonShown>) => Promise<void>; calls: string[]; end: Partial<LessonEnd> };
const all = vi.hoisted(() => ({ lessons: [] as unknown[] }));
vi.mock("@/hifz2/lesson/lesson", () => ({
  Lesson: class {
    shown: LessonShown = { phase: "opening", trouble: null, task: null, says: null, saying: -1, lead: null, sitting: null, version: 0, came: null, slips: [], open: false, taken: false, learned: 0, five: 0, mute: false };
    calls: string[] = [];
    end: Partial<LessonEnd> = {};
    private listeners = new Set<() => void>();
    constructor(public path: Path, _level: string, public tools: unknown) {
      this.shown = { ...this.shown, learned: path.learned, task: path.now };
      all.lessons.push(this);
    }
    subscribe = (f: () => void) => (this.listeners.add(f), () => void this.listeners.delete(f));
    get = () => this.shown;
    watchLevel = () => () => undefined;
    start = async () => void this.calls.push("start");
    pause = async () => void this.calls.push("pause");
    resume = async () => void this.calls.push("resume");
    hearAgain = async () => void this.calls.push("again");
    skip = async () => void this.calls.push("skip");
    forgive = async () => void this.calls.push("forgive");
    finish = async () => (this.calls.push("finish"), { record: null, whole: false, learned: this.shown.learned, again: new Map(), ms: 200_000, ...this.end });
    put = (x: Partial<LessonShown>) => act(async () => { this.shown = { ...this.shown, ...x }; this.listeners.forEach((f) => f()); });
  },
}));
const lesson = () => all.lessons[all.lessons.length - 1] as Played;

const WISH: Wish = { minutes: 25, cycle: null, fresh: "five", order: "back" };
let q: QuranSounds;
let stage: Stage;
const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
const at = (when: string) => new Date(when).getTime();
const task = (step: Task["step"], piece: number, more: Partial<Task> = {}): Task => {
  const p = lesson().path.pieces[piece]!;
  return { step, piece, since: piece, words: [p.from, p.to], left: 1, again: false, ...more };
};
const word = (w: number) => document.querySelector<HTMLElement>(`[data-w="${w}"]`)!;
const rows = () => stage.all(".hz-today .hz-row");

beforeAll(async () => {
  setUp();
  q = await loadSounds();
}, 30_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: at("2026-12-26T10:10:00") });
  useNoorStore.setState({ lastKnownFajrTime: "05:10" });
  setSettings({ ...DEFAULTS, noticed: true, taught: true, plan: WISH });
  await clear(q);
  all.lessons = [];
  heard.list = [];
  ears.lost = false;
  stage = new Stage();
});
afterEach(async () => {
  await stage.close();
  vi.useRealTimers();
});

describe("the lesson on its page", () => {
  it("the first time it says how it goes, and lets its four signs be heard; then it begins with a touch", async () => {
    setSettings({ taught: false });
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => document.querySelector(".hz-signs"));
    for (const x of ["دورك", "صحيحة", "صارت لك", "نعيدها معًا"]) await stage.press(x);
    expect(heard.list).toEqual(["yours", "right", "taken", "knock"]);
    expect(document.body.textContent).toContain("«أتيت عاصماً، فأخذت عنه القرآن خمساً خمساً»");
    expect(all.lessons).toHaveLength(0);
    // Al-Husary's teaching recitation is the first of the teachers; the others are those whose phrases were found whole.
    expect(TEACHERS.map((r) => r.id)).toEqual([12, 9, 6, 7, 3, 161]);
    expect(document.querySelector(".hz-teacher")!.textContent).toContain("محمود خليل الحصري، معلّم");
    await stage.press("ابدأ: النبأ");
    await stage.until(() => all.lessons.length === 1);
    expect(getSettings().taught).toBe(true);
    expect(lesson().calls).toEqual(["start"]);
    // al-Husary's teaching recitation, unless another was chosen.
    expect(lesson().tools.voice.reciter).toBe(12);
  });

  it("another teacher teaches when he was chosen", async () => {
    setSettings({ teacher: 9 });
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => all.lessons.length);
    expect(lesson().tools.voice.reciter).toBe(9);
  });

  it("when the listener's own code did not arrive it says so, and tries again with a touch", async () => {
    ears.lost = true;
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => document.querySelector("[role=alert]"));
    expect(stage.text("[role=alert]")).toContain("تعذّر فتح الدرس.");
    expect(all.lessons).toHaveLength(0);
    ears.lost = false;
    await stage.press("حاول مرة أخرى");
    await stage.until(() => all.lessons.length === 1);
    expect(lesson().calls).toEqual(["start"]);
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("the words are there while he speaks, then fewer, then none until each is said", async () => {
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => all.lessons.length);
    const l = lesson();
    const third = l.path.pieces[2]!;
    const list = () => [0, 1, 2, 3].map((i) => word(third.from + i).className.replace("hz-w", "").trim());
    await l.put({ phase: "teacher", task: task("hear", 2), says: [third.from, third.to], saying: third.from + 1 });
    expect(list()).toEqual(["", "is-now", "", ""]);
    expect(stage.text(".hz-live b")).toBe("اسمع");
    const looks = new Map<number, string>();
    const sitting = { look: (w: number) => looks.get(w), shown: { last: -1 } } as unknown as LessonShown["sitting"];
    await l.put({ phase: "yours", task: task("echo", 2), says: null, saying: -1, sitting });
    expect(list()).toEqual(["is-coming", "is-coming", "is-coming", "is-coming"]);
    expect(stage.text(".hz-live b")).toBe("دورك");
    // «النص يخفّ»: the beginning is there, and the rest are blanks that a screen reader does not read.
    await l.put({ task: task("fade", 2), lead: [third.from, third.from + 1] });
    expect(list()).toEqual(["is-coming", "is-blank", "is-blank", "is-blank"]);
    expect(word(third.from + 1).getAttribute("aria-hidden")).toBe("true");
    looks.set(third.from, "said").set(third.from + 1, "heard");
    await l.put({ task: task("heart", 2, { left: 2 }), lead: null, version: 1 });
    expect(list()).toEqual(["is-said", "is-blank is-heard", "is-blank", "is-blank"]);
    expect(stage.text(".hz-live small")).toBe("صحيحتان بلا عون، ثم ننتقل.");
    await l.put({ task: task("heart", 2, { left: 1 }) });
    expect(stage.text(".hz-live small")).toBe("صحيحتان بلا عون، ثم ننتقل. بقيت واحدة.");
    // What was not as it is, is shown with the words around it, and may be said to have been right.
    await l.put({ phase: "between", came: "again", slips: [third.from + 2], open: true });
    expect(list()).toEqual(["", "", "is-wrong", ""]);
    await stage.press("قلتُها صحيحة");
    await stage.press("أعدها عليّ");
    await stage.press("إيقاف مؤقت");
    expect(l.calls).toEqual(["start", "forgive", "again", "pause"]);
    await l.put({ phase: "paused", came: null, open: false });
    expect(stage.text(".hz-live b")).toBe("توقفنا هنا");
    await stage.press("أكمل");
    expect(l.calls.at(-1)).toBe("resume");
  });

  it("the five are counted as they are learned, with the words Ibn Masʿud used to say", async () => {
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => all.lessons.length);
    const l = lesson();
    const five = () => [...document.querySelectorAll(".hz-fives li")].map((x) => x.className);
    await l.put({ phase: "teacher", task: task("whole", 4, { since: 0 }) });
    expect(five()).toEqual(Array(5).fill(" is-with"));
    await l.put({ phase: "between", task: task("heart", 1), came: "right", taken: true, learned: 2 });
    expect(five()).toEqual(["is-ok", "is-ok", "", "", ""]);
    expect(stage.text(".hz-taken")).toContain("«خذها إليك، فهي خير مما طلعت عليه الشمس»");
    expect(stage.text(".hz-live b")).toBe("صارت لك");
    await l.put({ phase: "yours", task: task("join", 2, { since: 0 }), came: null, taken: false });
    expect(five()).toEqual(["is-ok is-with", "is-ok is-with", " is-with", "", ""]);
    // What is learned is kept as it goes, in case the lesson is cut off.
    await act(async () => l.tools.keep(2));
    await stage.wait(50);
    expect(await getProgress()).toMatchObject([{ span: [5672, 5677], done: 2, through: false }]);
  });

  it("the meaning stands over the ayah in two lines, and opens with a touch", async () => {
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => all.lessons.length);
    await lesson().put({ phase: "teacher", task: task("hear", 0) });
    await stage.until(() => document.querySelector(".hz-meaning"));
    expect(stage.text(".hz-meaning small")).toBe("التفسير الميسر");
    await act(async () => document.querySelector<HTMLElement>(".hz-meaning")!.click());
    expect(document.querySelector(".hz-meaning")!.getAttribute("aria-expanded")).toBe("true");
  });

  it("«أغمض عينيك»: a dark page that says only whose turn it is; back brings the page, and then leaves", async () => {
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => all.lessons.length);
    await lesson().put({ phase: "yours", task: task("heart", 0) });
    await stage.press("أغمض عينيك");
    expect(stage.text(".hz-dark b")).toBe("دورك");
    await stage.back();
    expect(document.querySelector(".hz-dark")).toBeNull();
    expect(stage.where).toContain("/lesson");
    await stage.back();
    await stage.until(() => stage.where === "/quran/hifz");
    expect(lesson().calls).toContain("finish");
  });
});

describe("the browser's own back button", () => {
  it("leaves a lesson by one step, as the phone's does; with the eyes closed it first brings the page", async () => {
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => all.lessons.length);
    await lesson().put({ phase: "yours", task: task("heart", 0) });
    await stage.press("أغمض عينيك");
    await stage.browserBack();
    expect(document.querySelector(".hz-dark")).toBeNull();
    expect(stage.where).toContain("/lesson");
    await stage.browserBack();
    expect(stage.where).toBe("/quran/hifz");
    expect(lesson().calls).toContain("finish");
  });
});

describe("what is kept of a lesson", () => {
  const record = (from: number, to: number, opened: number[] = []) => ({ at: Date.now(), ms: 30_000, way: "front" as const, level: "sheikh" as const, stretches: [[from, to] as [number, number]], words: to - from, marks: opened.map((w) => ({ kind: "opened" as const, words: [w], reason: 0, sound: 0, heard: 0, at: 1 })), caught: [] });

  it("said to the end from memory it is held, near from tomorrow, ticked on the first page, and says when it comes back", async () => {
    await stage.open("/quran/hifz");
    await stage.until(() => rows().length);
    expect(rows()[0]).toContain("الدرس: سورة الناس");
    await stage.press("الدرس: سورة الناس");
    await stage.until(() => all.lessons.length);
    expect(stage.where).toBe("/quran/hifz/lesson");
    const l = lesson();
    l.end = { record: record(q.first(114, 1), q.after(114, 6)), whole: true, again: new Map([[3, 3]]) };
    await l.put({ phase: "done", task: null, learned: 6 });
    await stage.until(() => document.querySelector(".hz-clean"));
    expect(stage.text(".hz-clean")).toBe("تمّ درسكسورة الناس من حفظك، في ٣ دقائق. تقبّل الله منك.");
    // What had to be said again is named, and nothing is said of forgetting.
    expect(stage.text(".hz-lesson")).toContain("﴿٤﴾");
    await stage.until(() => document.body.textContent!.includes("بعد الظهر، ثم قبل النوم، ثم صباح الغد"));
    const held = await getHeld();
    expect(held.map((h) => [h.id, h.from])).toEqual([1, 2, 3, 4, 5, 6].map((a) => [ayah(114, a), "lesson"]));
    expect((await lastSittings(1))[0]!.lesson).toEqual([ayah(114, 1), ayah(114, 6) + 1]);
    await stage.press("تمّ");
    await stage.until(() => stage.where === "/quran/hifz" && rows().length);
    expect(rows()[0]).toContain("تمّ. يعود بعد الظهر، ثم قبل النوم، ثم صباح الغد");
  });

  it("an ayah in which a word was given is not held yet: it is tomorrow's lesson", async () => {
    await stage.open("/quran/hifz/lesson");
    await stage.until(() => all.lessons.length);
    const l = lesson();
    l.end = { record: record(q.first(114, 1), q.after(114, 6), [q.first(114, 5) + 1]), whole: false };
    await l.put({ phase: "done", task: null, learned: 6 });
    await stage.until(() => document.querySelector(".hz-clean"));
    expect(stage.text(".hz-clean")).toContain("وما فُتح عليك فيه آخر الدرس يعود إليك غدًا درسًا.");
    expect((await getHeld()).map((h) => h.id)).toEqual([1, 2, 3, 4, 6].map((a) => ayah(114, a)));
  });

  it("a long ayah is learned in some days: today's part of it is done, and it goes on from there", async () => {
    // Everything after Ayat ad-Dayn's own place is held but that ayah.
    const debt = ayah(2, 282);
    await stage.open(`/quran/hifz/lesson?a=${debt}-${debt + 1}`);
    await stage.until(() => all.lessons.length);
    const l = lesson();
    expect(l.path.from).toBe(0);
    expect(l.path.pieces.length).toBeGreaterThan(l.path.to - 1);
    const to = l.path.to;
    l.end = { record: record(q.first(2, 282), l.path.pieces[to - 1]!.to), whole: true };
    await l.put({ phase: "done", task: null, learned: to });
    await stage.until(() => document.querySelector(".hz-clean"));
    if (to < l.path.pieces.length) {
      expect(stage.text(".hz-clean")).toContain("أتممت نصيب اليوم");
      expect(await getHeld()).toEqual([]);
      await stage.press("نكمل الآن");
      await stage.until(() => all.lessons.length === 2);
      expect(lesson().path.from).toBe(to);
    }
  });

  it("left in the middle, it begins the next time where it stopped", async () => {
    await keepProgress({ span: [5672, 5677], done: 3, day: 1, through: false });
    await stage.open("/quran/hifz/lesson?a=5672-5677");
    await stage.until(() => all.lessons.length);
    expect(lesson().path.from).toBe(3);
    expect(lesson().path.now).toMatchObject({ step: "join", piece: 2 });
  });
});

describe("the same day again", () => {
  it("after the next prayer and before sleep, not sooner than an hour, and never past the day", () => {
    const t = timesOf(new Date("2026-12-26T12:00:00"));
    const when = (x: string) => returnsOf(at(`2026-12-26T${x}`), t).map((r) => r.when);
    expect(when("07:00:00")).toEqual(["Dhuhr", "sleep"]);
    expect(when("11:40:00")).toEqual(["Asr", "sleep"]);
    expect(when("16:50:00")).toEqual(["Isha", "sleep"]);
    expect(when("20:30:00")).toEqual(["sleep"]);
    expect(when("23:30:00")).toEqual([]);
    // After midnight it is still the day before, and its evening has gone.
    expect(returnsOf(at("2026-12-27T01:00:00"), t)).toEqual([]);
  });

  it("its card is there when its time has come, and gone once it was recited", async () => {
    const say = (when: string, opened = false) => saveSitting(q, { at: at(when), ms: 20_000, way: "front", level: "sheikh", stretches: [[q.first(114, 1), q.after(114, 6)]], words: 20, marks: opened ? [] : [], caught: [], lesson: [ayah(114, 1), ayah(114, 6) + 1] });
    vi.setSystemTime(at("2026-12-26T09:00:00"));
    await say("2026-12-26T09:00:00");
    await stage.open("/quran/hifz");
    await stage.until(() => rows().length);
    expect(document.querySelector('[aria-label="عودة الدرس"]')).toBeNull();
    vi.setSystemTime(at("2026-12-26T13:30:00"));
    await stage.again("/quran/hifz");
    await stage.until(() => document.querySelector('[aria-label="عودة الدرس"]'));
    expect(stage.text('[aria-label="عودة الدرس"]')).toContain("سورة الناس من حفظك.");
    await say("2026-12-26T13:32:00");
    vi.setSystemTime(at("2026-12-26T13:34:00"));
    await stage.again("/quran/hifz");
    await stage.until(() => rows().length);
    await stage.wait(80);
    expect(document.querySelector('[aria-label="عودة الدرس"]')).toBeNull();
    // And once more before sleep.
    vi.setSystemTime(at("2026-12-26T22:20:00"));
    await stage.again("/quran/hifz");
    await stage.until(() => document.querySelector('[aria-label="عودة الدرس"]'));
    expect(stage.text('[aria-label="عودة الدرس"]')).toContain("ما تتلوه قبل نومك يثبت في ليلتك.");
  });
});

describe("whoever wants to learn something of their own", () => {
  it("«تلقٍّ» leads to today's lesson, and without one to a choice", async () => {
    setSettings({ plan: { ...WISH, fresh: "none" } });
    await stage.open("/quran/hifz");
    await stage.until(() => stage.button("تسمع وتردّد"));
    await stage.press("تسمع وتردّد");
    await stage.until(() => document.body.textContent!.includes("ما الذي تحفظه الآن؟"));
    await stage.press("ابدأ: سورة الملك");
    await stage.until(() => all.lessons.length);
    expect(stage.where).toBe(`/quran/hifz/lesson?a=${ayah(67, 1)}-${ayah(67, 30) + 1}`);
    // Not more than a page of it in one sitting.
    const { path } = lesson();
    expect(path.pieces.slice(0, path.to).reduce((n, p) => n + p.to - p.from, 0)).toBeLessThanOrEqual(130);
  });
});
