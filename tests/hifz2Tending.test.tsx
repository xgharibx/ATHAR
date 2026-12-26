// @vitest-environment jsdom
/**
 * «التعاهُد» on its pages: what is held in a few taps, the minutes, the day that ticks itself,
 * the light, and a plan that changes. The ear is not here: what was recited is written down as its records are.
 */
import "fake-indexeddb/auto";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDay, getHeld, hold, lastSittings, removeSitting, saveSitting } from "@/hifz2/db";
import type { QuranSounds } from "@/hifz2/ear/quran";
import type { SittingRecord } from "@/hifz2/record";
import { DEFAULTS, getSettings, setSettings } from "@/hifz2/settings";
import { dayOf } from "@/hifz2/tend/day";
import type { Wish } from "@/hifz2/tend/wird";
import { loadSounds } from "@/hifz2/words";
import { loadQuran2Meta, type Q2Meta } from "@/quran2/data/meta";
import { useQ2Store } from "@/quran2/store";
import { clear, setUp, Stage } from "./hifz2Stage";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("@/hifz2/ear/ear", () => ({ theEar: async () => ({ prepare: async () => undefined }) }));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => true, earInstalled: async () => true, earMegabytes: () => 23, installEar: async () => undefined }));
const said = vi.hoisted(() => ({ words: [] as number[][] }));
vi.mock("@/hifz2/voice", () => ({ allowSound: () => undefined, knocking: () => 0, sounding: () => null, playBack: () => ({ done: Promise.resolve(), stop: () => undefined }), ReciterVoice: class { near() {} hush() {} tap() {} async say(words: number[]) { said.words.push(words); return true; } } }));
vi.mock("@/lib/appDialogs", () => ({ askConfirm: async () => true }));

const DAY = 86_400_000;
let q: QuranSounds;
let meta: Q2Meta;
let stage: Stage;
const { open, press, until, text, go, slide, wait, button } = {
  open: (at: string) => stage.open(at),
  press: (name: string) => stage.press(name),
  until: (is: () => unknown, what?: string) => stage.until(is, what ?? is.toString()),
  text: (sel: string) => stage.text(sel),
  go: (to: string) => stage.go(to),
  slide: (name: string, key: "Home" | "End") => stage.slide(name, key),
  wait: (ms?: number) => stage.wait(ms),
  button: (name: string) => stage.button(name),
};

const WISH: Wish = { minutes: 20, cycle: null, fresh: "none", order: "back" };
const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
const juz = (n: number) => {
  const at = (k: number) => (k > 30 ? 6236 : ayah(...meta.juz[k - 1]!));
  return Array.from({ length: at(n + 1) - at(n) }, (_, i) => at(n) + i);
};
/** Recited from memory just now: these stretches of ayahs, [from, to). */
const recited = (list: Array<[number, number]>, marks: SittingRecord["marks"] = [], at = Date.now()): SittingRecord => {
  const stretches = list.map(([a, b]): [number, number] => [q.ayahAt[a]!, q.ayahAt[b]!]);
  const words = stretches.reduce((n, [a, b]) => n + b - a, 0);
  return { at, ms: words * 900, way: "front", level: "sheikh", stretches, words, marks, caught: [] };
};
const rows = () => stage.all(".hz-today .hz-row");

beforeAll(async () => {
  setUp();
  q = await loadSounds();
  meta = await loadQuran2Meta();
}, 30_000);
beforeEach(async () => {
  setSettings({ ...DEFAULTS, noticed: true });
  useQ2Store.setState({ hifz: {}, tasmeeLog: [] });
  said.words = [];
  await clear(q);
  stage = new Stage();
});
afterEach(() => stage.close());

describe("whoever comes from the section before", () => {
  it("is never asked for what is known, from the page's first moment", async () => {
    const day = 5;
    useQ2Store.setState({ hifz: Object.fromEntries(Array.from({ length: 23 }, (_, i) => [604 - i, { s: 9, d: 5, last: Date.now() - DAY, due: Date.now(), reps: 3, lapses: 0, learnedAt: Date.now() - day * DAY }])) });
    const told = new Set<string>();
    const watch = new MutationObserver(() => told.add(text(".hz-today")));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await open("/quran/hifz");
    await until(() => text(".hz-today"));
    for (let i = 0; i < 300 && !(await getHeld()).length; i++) await wait(10);
    expect((await getHeld()).length).toBeGreaterThan(0);
    await wait(100);
    watch.disconnect();
    told.delete("");
    expect([...told]).toHaveLength(1);
    expect([...told][0]).toMatch(/^يومكعندي ما تحفظه: .+قل لي كم دقيقة في يومك/);
  });
});

describe("what you hold, in thirty taps", () => {
  it("a tap for a juz, its pages for a part of it, the minutes, and the day is there", async () => {
    await open("/quran/hifz");
    await press("ما الذي تحفظه؟");
    await until(() => document.querySelectorAll(".hz-juz button").length === 30);
    expect(text(".hz-much")).toBe("لا شيء بعد");
    await press("الجزء الثلاثون");
    await press("الجزء التاسع والعشرون");
    expect(text(".hz-much")).toBe("جزءان");
    // Touched again, a juz opens on its pages; one of them is left out.
    await press("الجزء التاسع والعشرون");
    await until(() => document.querySelectorAll(".hz-pages button").length === 20);
    await press("الصفحة ٥٦٢");
    await press("إغلاق");
    await until(() => button("الجزء التاسع والعشرون")!.getAttribute("aria-label")!.includes("تحفظ بعضه"));
    // By surahs: al-Kahf, from its beginning to the tenth ayah.
    await press("بالسور");
    await press("١٨. الكهف");
    await press("١٨. الكهف");
    const [, to] = [...document.querySelectorAll<HTMLInputElement>(".hz-two input")];
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(to, "10");
      to!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("أحفظ منها");
    await press("التالي: كم دقيقة في يومك؟");
    await until(() => stage.where === "/quran/hifz/plan" && document.querySelector(".hz-set"));
    expect(text(".hz-head b")).toBe("٢٠ دقيقة في اليوم");
    expect(getSettings().plan).toBeNull();
    await press("ابدأ:");
    await until(() => rows().length);
    expect(stage.where).toBe("/quran/hifz");
    expect(getSettings().plan).toEqual(WISH);
    expect(rows()[0]).toMatch(/^الدورة: .+يعود محفوظك كله كل ٧ أيام/);
    // The two pages that asked are over: the phone's back button leaves the section, and does not go through them again.
    await stage.back();
    expect(stage.where).toBe("/quran");

    const ids = new Set((await getHeld()).map((h) => h.id));
    expect(ids.has(ayah(78, 1))).toBe(true);
    expect(ids.has(ayah(67, 1))).toBe(false);
    expect(ids.has(ayah(67, 13))).toBe(true);
    expect([1, 10, 11].map((a) => ids.has(ayah(18, a)))).toEqual([true, true, false]);
  });

  it("nothing held yet is a beginning too: five ayahs, from the end of the mushaf", async () => {
    await open("/quran/hifz/held");
    await press("لا أحفظ شيئًا بعد، لنبدأ");
    await until(() => button("خمس آيات")?.getAttribute("aria-checked") === "true" || button("خمس آيات")?.className.includes("is-active"));
    await press("ابدأ:");
    await until(() => rows().length);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("الدرس: سورة الناس");
    // Where nothing may be said aloud the lesson is only read and heard; with a voice it is the teacher's (hifz2LessonPage.test.tsx).
    setSettings({ way: "silent" });
    await until(() => document.body.textContent!.includes("سمّع في سرّك"));
    await press("الدرس: سورة الناس");
    await until(() => document.querySelectorAll(".hz-lesson p").length === 6);
    await press("اسمعها");
    expect(said.words[0]).toHaveLength(q.after(114, 6) - q.first(114, 1));
    await press("اتلُها من حفظك");
    expect(stage.where).toBe(`/quran/hifz/recite?way=silent&r=${q.first(114, 1)}-${q.after(114, 6)}`);
  });

  it("what the old section knows is here already, and what is removed stays removed", async () => {
    const card = { s: 40, d: 5, last: Date.now() - 3 * DAY, due: 0, reps: 4, lapses: 0, learnedAt: Date.now() - 90 * DAY };
    useQ2Store.setState({ hifz: { 604: card, 603: card, 602: card } as never });
    await open("/quran/hifz/held");
    await until(() => text(".hz-much") === "٣ صفحات");
    expect(document.body.textContent).toContain("أحضرتُ ٣ صفحات من «الحفظ»، وما هناك باقٍ كما هو.");
    await press("الجزء الثلاثون");
    await press("الصفحة ٦٠٤");
    await until(() => text(".hz-much") === "صفحتان");
    await stage.reopen("/quran/hifz/held");
    await until(() => text(".hz-much") === "صفحتان");
    expect(document.body.textContent).not.toContain("أحضرتُ");
    expect(Object.keys(useQ2Store.getState().hifz)).toHaveLength(3);
  });
});

describe("the day", () => {
  it("ticks itself as it is recited, wherever that was from, and says when it is done", async () => {
    await hold([...juz(29), ...juz(30)], "told");
    setSettings({ plan: WISH });
    await open("/quran/hifz");
    await until(() => rows().length);
    const [[from, to]] = (await getDay())!.wird.cycle as [[number, number]];
    const half = Math.ceil((from + to) / 2);
    // Recited from the one button, with something else after it.
    await saveSitting(q, recited([[from, half], [ayah(12, 1), ayah(12, 20)]]));
    await go("/quran");
    await go("/quran/hifz");
    await until(() => rows()[0]?.includes("بقي هذا منه"));
    expect(text(".hz-today .hz-head span")).toMatch(/^بقي /);
    await press("الدورة:");
    expect(stage.where).toBe(`/quran/hifz/recite?way=front&r=${q.ayahAt[half]}-${q.ayahAt[to]}`);
    await saveSitting(q, recited([[half, to]], [], Date.now() + 1));
    await go("/quran/hifz");
    await until(() => text("#hz-today") === "تمّ وردك اليوم");
    expect(text(".hz-today .hz-head")).toContain("تقبّل الله منك");
    // A record that is deleted takes its tick with it.
    await removeSitting(q, (await lastSittings(1))[0]!);
    await go("/quran");
    await go("/quran/hifz");
    await until(() => rows()[0]?.includes("بقي هذا منه"));
  });

  it("«أيام العذر»: nothing is asked for, and then it goes on from where it stopped", async () => {
    await hold(juz(30), "told");
    setSettings({ plan: WISH });
    await open("/quran/hifz/plan");
    await until(() => document.querySelector('[role="switch"]'));
    await act(async () => document.querySelector<HTMLElement>('[role="switch"]')!.click());
    await press("رجوع");
    await until(() => text(".hz-today").startsWith("أيام العذر"));
    expect(rows()).toEqual([]);
    await press("عدتُ");
    await until(() => rows().length);
  });

  it("minutes that do not carry a month say so, and both ways out are one touch away", async () => {
    await hold(Array.from({ length: 6236 }, (_, i) => i), "told");
    setSettings({ plan: { ...WISH, minutes: 20 } });
    await open("/quran/hifz");
    await until(() => text(".hz-today").includes("وقتك لا يحمل محفوظك في شهر"));
    await go("/quran/hifz/plan");
    await until(() => document.querySelector(".hz-short"));
    expect(text(".hz-short")).toMatch(/^محفوظك يحتاج ٤[٠-٩] دقيقة ليعود كله في شهر\./);
    await press("اجعل وقتي");
    await until(() => !document.querySelector(".hz-short"));
    expect(getSettings().plan!.minutes).toBe(45);
    // A week, with that? It says what it needs, and offers a longer cycle.
    await slide("طول الدورة", "Home");
    await until(() => text(".hz-short").startsWith("دورة كل ٧ أيام تحتاج"));
    await press("أطِل الدورة");
    await until(() => !document.querySelector(".hz-short"));
    expect(getSettings().plan).toMatchObject({ minutes: 45, cycle: null });
  });
});

describe("a plan that changes", () => {
  it("before anything was recited it counts at once, with the cycle that the page promised", async () => {
    await hold([1, 2, 3, 4, 5, 26, 27, 28, 29, 30].flatMap(juz), "told");
    setSettings({ plan: { ...WISH, minutes: 15 } });
    await open("/quran/hifz");
    await until(() => rows().length);
    const before = (await getDay())!.wird.days;
    await go("/quran/hifz/plan");
    await until(() => document.querySelector(".hz-set"));
    await slide("دقائقك في اليوم", "End");
    await until(() => text('[aria-label="الدورة"] .hz-head b') === "الدورة: كل ٧ أيام");
    await press("رجوع");
    await until(() => rows()[0]?.includes("كل ٧ أيام"));
    expect(before).toBeGreaterThan(20);
    expect((await getDay())!.wird.days).toBe(7);
  });

  it("once the day has begun it is for tomorrow, and every page says so", async () => {
    await hold([28, 29, 30].flatMap(juz), "told");
    setSettings({ plan: WISH });
    await open("/quran/hifz");
    await until(() => rows().length);
    const { wird } = (await getDay())!;
    const [from] = wird.cycle[0]!;
    await saveSitting(q, recited([[from, from + 4]]));
    await go("/quran/hifz/light");
    await until(() => document.querySelector('[aria-label="الدورة"]'));
    await slide("طول الدورة", "End");
    await until(() => text('[aria-label="الدورة"]').includes("بدأتَ ورد اليوم، فخطتك الجديدة من الغد."));
    expect(getSettings().plan!.cycle).toBe(30);
    expect((await getDay())!.wird).toEqual(wird);
    await press("خطتك");
    await until(() => document.body.textContent!.includes("بدأتَ ورد اليوم، فهذا التغيير من الغد."));
    // Back to the page it was opened from, and from there to the first.
    await press("رجوع");
    await until(() => stage.where === "/quran/hifz/light");
    await press("رجوع");
    await until(() => text(".hz-today").includes("خطتك الجديدة من الغد، فقد بدأتَ ورد اليوم."));
  });
});

describe("the light", () => {
  it("thirty rows of the mushaf's pages: those that are held shine, and each opens and can be recited", async () => {
    await hold(juz(30), "told", Date.now() - 20 * DAY);
    await saveSitting(q, recited([[ayah(78, 1), ayah(79, 1)]], [{ kind: "opened", words: [q.first(78, 31)], reason: 0, sound: 0, heard: 0, at: 1 }], Date.now() - 3 * DAY));
    setSettings({ plan: WISH });
    await open("/quran/hifz/light");
    await until(() => document.querySelectorAll(".hz-light button").length === 30);
    expect(document.querySelectorAll(".hz-light i")).toHaveLength(604);
    expect(document.querySelectorAll(".hz-light i.is-held")).toHaveLength(23);
    expect(document.querySelectorAll(".hz-light i.is-today").length).toBeGreaterThan(0);
    expect(text('[aria-label="الدورة"]')).toContain("أبعد ما غاب عنك: النبأ ١، تلوتَه قبل ٣ أيام.");
    await press("الجزء الثلاثون، تحفظ منه ٢٣ صفحة");
    await until(() => document.querySelectorAll(".hz-pages.is-lit button").length === 23);
    expect(text(".hz-part")).toContain("النبأ ١–٣٠تلوتَها قبل ٣ أيام.");
    // Its first half is an-Naba's end; an-Naziat was not recited.
    await press("الصفحة ٥٨٣");
    expect(text(".hz-part")).toContain("سمعتُ بعضها قبل ٣ أيام، ولم أسمع الباقي بعد. تعثّرتَ فيها عند:");
    await press("اتلُ هذه الصفحة");
    expect(stage.where).toBe("/quran/hifz/recite?way=front&page=583");
  });
});

describe("the cycle under the finger, on the page of light", () => {
  it("shows what is true: a week that the minutes do not carry is said to be longer, and both ways out are there", async () => {
    await hold([1, 2, 26, 27, 28, 29, 30].flatMap(juz), "told");
    setSettings({ plan: WISH });
    await open("/quran/hifz/light");
    await until(() => document.querySelector('[aria-label="الدورة"] [role="slider"]'));
    await slide("طول الدورة", "Home");
    await until(() => text(".hz-short").startsWith("دورة كل ٧ أيام تحتاج"));
    const true_ = /تعود كل صفحة (كل .+?)\./.exec(text(".hz-short"))![1];
    expect(true_).not.toBe("كل ٧ أيام");
    expect(text('[aria-label="الدورة"] .hz-head b')).toBe(`الدورة: ${true_}`);
    // The finger's place stays where it was put.
    expect(document.querySelector('[aria-label="الدورة"] [role="slider"]')!.getAttribute("aria-valuenow")).toBe("7");
    await press("أطِل الدورة");
    await until(() => !document.querySelector(".hz-short"));
    expect(getSettings().plan!.cycle).toBeNull();
    expect(text('[aria-label="الدورة"] .hz-head b')).not.toBe("الدورة: كل ٧ أيام");
  });
});

describe("a record", () => {
  it("leads on to what is left of the day, and offers to hold what was recited from memory", async () => {
    await hold([...juz(29), ...juz(30)], "told");
    setSettings({ plan: WISH });
    await open("/quran/hifz");
    await until(() => rows().length);
    const [[from]] = (await getDay())!.wird.cycle as [[number, number]];
    const at = Date.now() + 5;
    await saveSitting(q, recited([[from, from + 6], [ayah(19, 1), ayah(19, 16)]], [], at));
    await go(`/quran/hifz/record/${at}`);
    await until(() => button("التالي في يومك: "));
    expect(document.body.textContent).toContain("تلوتَ مريم ١–١٥ من حفظك، وليست في محفوظك.");
    await press("أضِفها إلى محفوظي");
    await until(() => !button("أضِفها إلى محفوظي"));
    const mine = async (a: number) => (await getHeld()).find((h) => h.id === ayah(19, a));
    expect(await mine(15)).toMatchObject({ from: "recited", read: at, own: { grade: 4 } });
    await press("التالي في يومك: ");
    expect(stage.where).toMatch(/^\/quran\/hifz\/recite\?way=front&r=\d+-\d+/);
    // The record goes, and what was added stays held, but not as recited then.
    await removeSitting(q, (await lastSittings(1))[0]!);
    expect(await mine(15)).toEqual({ id: ayah(19, 15), since: at, from: "recited", read: 0 });
  });

  it("of another day offers nothing", async () => {
    await hold(juz(30), "told");
    setSettings({ plan: WISH });
    const at = Date.now() - 3 * DAY;
    await saveSitting(q, recited([[ayah(19, 1), ayah(19, 16)]], [], at));
    await open(`/quran/hifz/record/${at}`);
    await until(() => document.querySelector(".hz-nums"));
    await wait(100);
    expect(dayOf(at)).toBeLessThan(dayOf(Date.now()));
    expect(button("أضِفها")).toBeUndefined();
    expect(button("التالي في يومك")).toBeUndefined();
  });
});
