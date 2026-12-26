// @vitest-environment jsdom
/**
 * «في جيبي» and its page. On Android the sitting goes on in the phone itself (EarService), which is
 * played by hand here; on the website and the iPhone the page stays awake and black, with the page's
 * own sheikh.
 */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { lastSittings, saveSitting } from "@/hifz2/db";
import type { EarEvent, EarNews, View } from "@/hifz2/ear/ear";
import { COMING, PLACE, SAID } from "@/hifz2/ear/listener";
import type { QuranSounds } from "@/hifz2/ear/quran";
import { againAddress, readRanges } from "@/hifz2/plan";
import { bitsOf, dropWaiting, recordOf, takeRecords, type PocketState, type Told } from "@/hifz2/pocket";
import { numbersOf } from "@/hifz2/record";
import { DEFAULTS, getSettings, readSettings, setSettings } from "@/hifz2/settings";
import { gathering } from "@/hifz2/mine/gather";
import { deleteAll, getTakes } from "@/hifz2/mine/store";
import { allLeft } from "@/hifz2/tend/names";
import type { Row } from "@/hifz2/tend/useTend";
import { loadForks, loadSounds, type Quran } from "@/hifz2/words";
import { clear, setUp, Stage } from "./hifz2Stage";

vi.setConfig({ testTimeout: 20_000 });

/** The phone: what it was asked, what it answers, and its voice when something changed. */
const phone = vi.hoisted(() => ({
  native: true,
  tape: null as null | ((from: number, to: number) => string | undefined),
  calls: [] as unknown[],
  state: { there: false, phase: "over" } as unknown,
  records: [] as unknown[],
  refuses: "",
  clips: [] as number[],
  doors: { name: false, watch: false },
  tell: null as null | ((s: unknown) => void),
}));
vi.mock("@capacitor/core", async (real) => {
  const core = await real<typeof import("@capacitor/core")>();
  const plugin = {
    settle: async ({ wish }: { wish: unknown }) => void phone.calls.push(["settle", wish]),
    start: async ({ what }: { what: unknown }) => {
      phone.calls.push(["start", what]);
      if (phone.refuses) throw new Error(phone.refuses);
    },
    state: async () => phone.state,
    act: async ({ what }: { what: string }) => void phone.calls.push(["act", what]),
    records: async () => ({ records: phone.records }),
    taken: async ({ at }: { at: number }) => {
      phone.calls.push(["taken", at]);
      phone.records = (phone.records as Told[]).filter((r) => r.at !== at);
    },
    heard: async () => ({ words: phone.clips }),
    tape: async ({ at, from, to }: { at: number; from: number; to: number }) => (phone.calls.push(["tape", at]), { pcm: phone.tape?.(from, to) }),
    clip: async () => ({ pcm: btoa(String.fromCharCode(...new Uint8Array(3200))) }),
    doors: async (o: unknown) => (phone.calls.push(["doors", o]), phone.doors),
    name: async ({ on }: { on: boolean }) => void (phone.doors = { ...phone.doors, name: on }),
    addTile: async () => ({ result: "added" }),
    addListener: async (_: string, f: (s: unknown) => void) => ((phone.tell = f), { remove: async () => undefined }),
  };
  return {
    ...core,
    Capacitor: { ...core.Capacitor, getPlatform: () => (phone.native ? "android" : "web"), isPluginAvailable: (n: string) => phone.native && n === "AtharPocket", isNativePlatform: () => false },
    registerPlugin: (name: string, ...rest: []) => (name === "AtharPocket" ? plugin : core.registerPlugin(name, ...rest)),
  };
});

const ear = vi.hoisted(() => ({ news: null as unknown, opened: [] as unknown[], recited: [] as unknown[] }));
vi.mock("@/hifz2/ear/ear", () => ({
  theEar: async () => ({
    prepare: async () => undefined,
    open: async (what: unknown, news: unknown) => {
      ear.opened.push(what);
      ear.news = news;
      return { deafen: () => undefined, rest: async () => true, lookAgain: () => undefined, clip: async () => null, close: async () => ({ recited: ear.recited, frames: 0 }) };
    },
  }),
}));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => true, earInstalled: async () => true, earMegabytes: () => 23, installEar: async () => undefined }));
const heard = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock("@/hifz2/voice", () => ({ allowSound: () => undefined, knocking: () => heard.list.push("knock"), playBack: () => ({ done: Promise.resolve(), stop: () => undefined }), ReciterVoice: class { near() {} hush() {} tap() { heard.list.push("knock"); } async say() { return true; } } }));
vi.mock("@/hifz2/lesson/tones", () => ({ tones: { yours: () => heard.list.push("one"), right: () => heard.list.push("two"), taken: () => heard.list.push("three") } }));

let q: QuranSounds;
let stage: Stage;
const told = () => JSON.parse(readFileSync("tests/fixtures/hifz2/told.json", "utf8")) as Told;
/** What the phone was asked to do, by name. */
const asked = (name: string) => (phone.calls as Array<[string, unknown]>).filter(([n]) => n === name).map(([, x]) => x);
const now = (s: PocketState) => act(async () => { phone.state = s; phone.tell?.(s); });
const GOING: PocketState = { there: true, phase: "listening", title: "الرحمن ١–١٨", trouble: "", at: 1_766_700_000_000, placed: true, last: -1, taken: false, resting: false, away: false, alerts: 0, given: 0, seconds: 0, done: 0, all: 60 };
const lastRecord = async (t: Told) => recordOf(q, null, t);
const KNOWN = { ...DEFAULTS, noticed: true, way: "pocket" as const, pocket: { ...DEFAULTS.pocket, known: true } };

beforeAll(async () => {
  setUp();
  q = await loadSounds();
});
beforeEach(async () => {
  Object.assign(phone, { native: true, calls: [], state: { there: false, phase: "over" }, records: [], refuses: "", clips: [], doors: { name: false, watch: false } });
  Object.assign(ear, { news: null, opened: [], recited: [] });
  heard.list = [];
  setSettings({ ...DEFAULTS, noticed: true });
  await clear(q);
  stage = new Stage();
});
afterEach(async () => {
  await stage.close();
  // What the page last knew of the phone goes with the visit.
  await now({ there: false, phase: "over" });
});

describe("what the phone must know by itself", () => {
  it("is told when the section opens, and again only when something was changed", async () => {
    await stage.open("/quran/hifz");
    await stage.until(() => asked("settle").length > 0);
    const wish = asked("settle")[0] as { level: string; voice: boolean; knocks: boolean; names: string[]; stops: string };
    expect(wish).toMatchObject({ level: "sheikh", voice: true, reciter: 6, knocks: true, buzzes: false, wrist: false, habits: null });
    expect(wish.names).toHaveLength(114);
    // After «انفطرت», the end of the first ayah of al-Infitar, one may stop; after «إذا» one may not.
    const bits = Uint8Array.from(atob(wish.stops), (c) => c.charCodeAt(0));
    const may = (w: number) => (bits[w >> 3]! >> (w & 7)) & 1;
    expect([may(q.first(82, 1)), may(q.after(82, 1) - 1)]).toEqual([0, 1]);
    expect(asked("doors")).toEqual([{ open: true }]);
    await act(async () => setSettings({ level: "gentle" }));
    await stage.until(() => asked("settle").length === 2);
    expect(asked("settle")[1]).toMatchObject({ level: "gentle" });
  });
  it("the bits are the phone's own: the lowest first", () => {
    expect([...atob(bitsOf(18, (w) => w === 0 || w === 9 || w === 17))].map((c) => c.charCodeAt(0))).toEqual([1, 2, 2]);
  });
});

describe("begun, and put away", () => {
  it("the first time it is explained, with the sounds that will be heard; then it begins", async () => {
    await stage.open("/quran/hifz");
    await stage.press("في جيبي");
    expect(stage.text(".hz-hero h1")).toBe("سمّع وأنت تمشي");
    await stage.press("ابدأ التلاوة");
    await stage.until(() => document.querySelector(".hz-signs"));
    // Nothing listens yet, and the address will not begin it again.
    expect(asked("start")).toEqual([]);
    expect(stage.where).toBe("/quran/hifz/pocket");
    for (const x of ["أسمعك", "وجدتُك", "انتبه", "تمّ"]) await stage.press(x);
    expect(heard.list).toEqual(["one", "two", "knock", "three"]);
    await stage.press("ابدأ: من أي موضع");
    await stage.until(() => asked("start").length === 1);
    expect(asked("start")).toEqual([null]);
    expect(getSettings().pocket.known).toBe(true);
    await now({ ...GOING, title: "", placed: false, all: undefined, done: undefined });
    expect(stage.text(".hz-phone-card")).toContain("أثر يسمعك، ويبحث عن موضعك");
    expect(stage.text(".hz-phone-card b")).toBe("اتلُ من أي موضع");
  });

  it("a passage: what it is, where one is, and the three buttons", async () => {
    setSettings(KNOWN);
    await stage.open("/quran/hifz/pocket?go=1&s=55&from=1&to=18");
    await stage.until(() => asked("start").length === 1);
    expect(asked("start")[0]).toEqual({ ranges: [[q.first(55, 1), q.after(55, 18)]], title: "الرحمن ١–١٨", lead: false });
    expect(stage.where).toBe("/quran/hifz/pocket?s=55&from=1&to=18");
    await now({ ...GOING, last: q.after(55, 7) - 1, done: 20, alerts: 2, given: 1 });
    expect(stage.text(".hz-phone-card b")).toBe("الرحمن ٧");
    expect(stage.text(".hz-phone")).toContain("تنبيهان، وفُتح عليك مرة");
    await stage.press("ذكّرني");
    await stage.press("إيقاف مؤقت");
    expect(asked("act")).toEqual(["help", "toggle"]);
    await now({ ...GOING, phase: "paused", last: q.after(55, 7) - 1 });
    expect(stage.text(".hz-pocket-say")).toContain("توقفنا هنا");
    await stage.press("أكمل");
    await stage.press("انتهيت");
    expect(asked("act")).toEqual(["help", "toggle", "toggle", "finish"]);
    // With the phone's sound all the way down nobody would hear a knock.
    await now({ ...GOING, mute: true });
    expect(stage.text(".hz-pocket-say")).toContain("صوت هاتفك مكتوم");
    // During a call there is nothing to press but «انتهيت»: it goes on by itself.
    await now({ ...GOING, phase: "paused", taken: true });
    expect((stage.button("أكمل") as HTMLButtonElement).disabled).toBe(true);
  });

  it("the places of a record are recited again, and the reciter leads into the first", async () => {
    setSettings(KNOWN);
    await stage.open("/quran/hifz/pocket?go=1&r=100-116.400-409");
    await stage.until(() => asked("start").length === 1);
    expect(asked("start")[0]).toMatchObject({ ranges: [[100, 116], [400, 409]], lead: true });
  });

  it("one that is going on is shown, and not another begun", async () => {
    setSettings(KNOWN);
    phone.state = { ...GOING, last: q.first(55, 3) };
    await stage.open("/quran/hifz");
    await stage.until(() => document.querySelector(".hz-going"));
    expect(stage.text(".hz-going b")).toBe("أثر يسمعك: الرحمن ٣");
    await stage.press("ابدأ التلاوة");
    await stage.until(() => stage.text(".hz-phone-card b") === "الرحمن ٣");
    expect(asked("start")).toEqual([]);
    await stage.again("/quran/hifz/pocket?go=1&s=67");
    await stage.until(() => stage.text(".hz-phone-card b") === "الرحمن ٣");
    expect(asked("start")).toEqual([]);
  });

  it("without the microphone it says so, and can be tried again", async () => {
    setSettings(KNOWN);
    phone.refuses = "denied";
    await stage.open("/quran/hifz/pocket?go=1");
    await stage.until(() => document.querySelector("[role=alert]"));
    expect(stage.text("[role=alert]")).toContain("لم يُسمح لأثر بالميكروفون");
    phone.refuses = "";
    await stage.press("ابدأ: من أي موضع");
    await stage.until(() => asked("start").length === 2 && !document.querySelector("[role=alert]"));
    // The microphone is another app's: the phone tells, and is gone.
    await now({ there: false, phase: "over", trouble: "busy" });
    expect(stage.text("[role=alert]")).toContain("الميكروفون مشغول بتطبيق آخر");
  });
});

describe("what was recited with the phone locked", () => {
  it("becomes a record as the page's own would be, with its marks and the reciter's own sound", async () => {
    setSettings(KNOWN);
    const t = told();
    await stage.open("/quran/hifz/pocket?go=1&s=55&from=1&to=18");
    await stage.until(() => asked("start").length === 1);
    await now({ ...GOING, at: t.at });
    phone.records = [t];
    const r = recordOf(q, await loadForks(), t);
    phone.clips = r.marks.filter((m) => m.reason).flatMap((m) => m.words);
    await now({ there: false, phase: "over" });
    await stage.until(() => stage.where === `/quran/hifz/record/${t.at}` && document.querySelector(".hz-nums"));
    expect(asked("taken")).toEqual([t.at]);
    expect(stage.text(".hz-sub")).toContain("في جيبك");
    expect(stage.text(".hz-nums .is-no b")).toBe("٢");
    await stage.until(() => stage.button("اسمع نفسك"));
    const [kept] = await lastSittings(1);
    expect(kept).toMatchObject({ at: t.at, way: "pocket", level: "sheikh" });
    expect(kept!.stretches).toEqual([[q.first(55, 1), q.after(55, 18)]]);
    expect(numbersOf(kept!)).toMatchObject({ alerts: 2, opened: 0 });
  });

  it("«انتهيت» is answered at once, and its record opens though another page has taken it meanwhile", async () => {
    setSettings(KNOWN);
    const t = told();
    phone.state = { ...GOING, at: t.at };
    await stage.open("/quran/hifz/pocket");
    await stage.until(() => stage.button("انتهيت"));
    // The phone still understands what was said last.
    await now({ ...GOING, at: t.at, phase: "done" });
    expect(stage.text(".hz-phone-card small")).toBe("تمّ العرض");
    expect(stage.text(".hz-pocket-say")).toContain("يُفتح محضرك بعد لحظة");
    expect((stage.button("انتهيت") as HTMLButtonElement).disabled).toBe(true);
    phone.records = [t];
    await act(async () => void (await takeRecords()));
    expect(asked("taken")).toEqual([t.at]);
    await now({ there: false, phase: "over" });
    await stage.until(() => stage.where === `/quran/hifz/record/${t.at}`);
  });

  it("nothing was recited: there is no record, and one is back where one came from", async () => {
    setSettings(KNOWN);
    phone.state = GOING;
    await stage.open("/quran/hifz/pocket");
    await stage.until(() => stage.button("انتهيت"));
    await now({ there: false, phase: "over" });
    await stage.until(() => stage.where === "/quran/hifz");
  });

  it("is found when its notice is touched, whichever page opens first", async () => {
    const t = told();
    phone.records = [t];
    await stage.open(`/quran/hifz/record/${t.at}`);
    await stage.until(() => document.querySelector(".hz-nums"));
    expect(asked("taken")).toEqual([t.at]);
    // And once only: the first page does not take it again.
    await stage.go("/quran/hifz");
    await stage.until(() => document.querySelector(".hz-past"));
    expect(stage.all(".hz-past .hz-row")).toHaveLength(1);
  });

  it("joins the first page while it is open", async () => {
    phone.state = GOING;
    await stage.open("/quran/hifz");
    await stage.until(() => document.querySelector(".hz-going"));
    phone.records = [told()];
    await now({ there: false, phase: "over" });
    await stage.until(() => document.querySelector(".hz-past .hz-row"));
    expect(document.querySelector(".hz-going")).toBeNull();
  });
});

describe("whoever keeps their voice", () => {
  /** A recitation of a page with its sound: every word said once, half a second each. */
  const recited = async (at: number): Promise<Told> => {
    const words = Array.from({ length: q.after(114, 6) - q.first(112, 1) }, (_, i) => q.first(112, 1) + i);
    const levels = [...Array<number>(20).fill(80), ...words.flatMap(() => [...Array<number>(15).fill(160), ...Array<number>(10).fill(80)]), ...Array<number>(40).fill(80)];
    phone.tape = (from, to) => (to <= levels.length ? Buffer.from(new Int16Array((to - from) * 320).fill(900).buffer).toString("base64") : undefined);
    return { ...told(), at, moments: [], quietly: [], pauses: [], caught: [], recited: [{ words, at: words.map((_, i) => 20 + i * 25), state: "1".repeat(words.length), walk: { word: words, time: words.map((_, i) => 20 + i * 25), verdict: "1".repeat(words.length) } }], levels: Buffer.from(levels).toString("base64") };
  };

  it("has its pages from the pocket too: the phone keeps the sound until they are taken", async () => {
    setSettings({ ...KNOWN, mine: { ...DEFAULTS.mine, on: true } });
    const t = await recited(1_766_700_000_000);
    phone.records = [t];
    // The record is there at once; its pages follow.
    expect(await takeRecords()).toEqual([t.at]);
    // Nobody takes it a second time meanwhile.
    expect(await takeRecords()).toEqual([]);
    await vi.waitFor(() => expect(asked("taken")).toEqual([t.at]));
    expect((await getTakes()).map((x) => [x.page, x.at])).toEqual([[604, t.at]]);
    expect(gathering(t.at)).toMatchObject({ working: false, pages: [{ page: 604, how: "new", left: 0 }] });
    expect(asked("tape").length).toBeGreaterThan(0);
    // The app was closed before the phone was told: the record is as the person left it, and nothing is there twice.
    await clear(q);
    await saveSitting(q, { ...(await lastRecord(t)), marks: [] });
    phone.records = [t];
    phone.calls = [];
    await takeRecords();
    await vi.waitFor(() => expect(asked("taken")).toEqual([t.at]));
    expect(await getTakes()).toHaveLength(1);
    await deleteAll();
  });

  it("a phone without room keeps the sound until there is some, or until all of it is deleted", async () => {
    setSettings({ ...KNOWN, mine: { ...DEFAULTS.mine, on: true } });
    const t = await recited(1_766_700_050_000);
    const there = phone.tape;
    phone.tape = () => { throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); };
    phone.records = [t];
    expect(await takeRecords()).toEqual([t.at]);
    await vi.waitFor(() => expect(gathering(t.at)).toMatchObject({ working: false, full: true }));
    await stage.wait(20);
    // The record is there, the sound still with the phone; and it is not tried over and over.
    expect([asked("taken"), (await lastSittings(1))[0]!.at]).toEqual([[], t.at]);
    expect(await takeRecords()).toEqual([]);
    phone.tape = there;
    setSettings(KNOWN);
    await dropWaiting();
    expect([asked("taken"), await getTakes(), phone.records]).toEqual([[t.at], [], []]);
  });

  it("and whoever does not, nothing: the sound is not even asked for", async () => {
    setSettings(KNOWN);
    const t = await recited(1_766_700_100_000);
    phone.records = [t];
    await takeRecords();
    expect(asked("taken")).toEqual([t.at]);
    expect([asked("tape"), await getTakes()]).toEqual([[], []]);
    // The phone knows it beforehand: it holds no sound then.
    setSettings({ ...KNOWN, level: "contest" });
    await stage.open("/quran/hifz");
    await stage.until(() => asked("settle").length);
    expect(asked("settle").at(-1)).toMatchObject({ mine: false });
  });
});

describe("the whole of the day in one walk", () => {
  const row = (part: Row["part"], left: Array<[number, number]>, seconds = 300, done = 0): Row => ({ part, all: left, left, seconds, done });
  const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
  const words = (s: number, a: number, b: number): [number, number] => [q.first(s, a), q.after(s, b)];
  it("the near, the cycle and the weak, one after the other; a weak place that comes anyway is not asked for twice, and the lesson is not among them", () => {
    const rows = [
      row("fresh", [[ayah(78, 1), ayah(78, 6)]]),
      row("near", [[ayah(80, 1), ayah(80, 11)]], 120, 0.5),
      row("cycle", [[ayah(67, 1), ayah(68, 1)]]),
      row("weak", [words(67, 5, 6), words(2, 58, 58)], 40),
    ];
    const all = allLeft({ q } as Quran, rows)!;
    expect(all.spans).toEqual([words(80, 1, 10), words(67, 1, 30), words(2, 58, 58)]);
    expect(all.seconds).toBe(60 + 300 + 40);
    // The page of the pocket takes them as they are written in the address.
    const address = new URL(againAddress(all.spans, "pocket"), "https://x");
    expect(address.pathname + "?" + [...address.searchParams.keys()].join()).toBe("/quran/hifz/pocket?go,r");
    expect(readRanges(q, new Int32Array(605), address.searchParams)).toEqual(all.spans);
  });
  it("one row alone is touched as it is", () => {
    expect(allLeft({ q } as Quran, [row("fresh", [[0, 5]]), row("cycle", [[10, 20]]), row("near", [])])).toBeNull();
  });
});

describe("how it reaches one", () => {
  it("in the ear, on the leg, on the wrist; and one of the first two always stays", async () => {
    setSettings(KNOWN);
    phone.doors = { name: false, watch: true };
    await stage.open("/quran/hifz");
    await stage.press("كيف أصلك في جيبك؟");
    await stage.until(() => stage.text(".hz-reach").includes("ساعتك قريبة"));
    const turn = (name: string) => act(async () => document.querySelector<HTMLElement>(`.hz-reach [aria-label="${name}"]`)!.click());
    // Only counting vibrates in Athar, unless it is asked for here.
    expect(getSettings().pocket).toMatchObject({ knocks: true, buzzes: false });
    await turn("نقرة في أذنك");
    expect(getSettings().pocket).toMatchObject({ knocks: false, buzzes: true });
    await turn("اهتزاز الهاتف");
    expect(getSettings().pocket).toMatchObject({ knocks: true, buzzes: false });
    await turn("نقرة على معصمك");
    expect(getSettings().pocket.wrist).toBe(true);
    await turn("«سمّع لي» بين تطبيقات الهاتف");
    await stage.until(() => phone.doors.name);
  });
  it("only what is well formed is taken from what was saved", () => {
    expect(readSettings(JSON.stringify({ way: "pocket", pocket: { knocks: false, buzzes: false, wrist: "yes" } }))).toMatchObject({ way: "pocket", pocket: { knocks: true, buzzes: false, wrist: false, known: false } });
    expect(readSettings("{}").pocket).toEqual({ knocks: true, buzzes: false, wrist: false, known: false });
  });
});

describe("on the website and the iPhone", () => {
  const words = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  /** The ear tells: everything from `from` to `last` has been said. */
  const tell = (from: number, last: number, events: Partial<EarEvent>[] = []) => {
    const all = words(from, last + 3);
    const view: View = { words: Int32Array.from(all), state: Uint8Array.from(all, (w) => (w <= last ? SAID : COMING)), now: last - from + 1, last: last - from, from, placed: true, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 };
    return act(async () => (ear.news as EarNews).onNews(events.map((e) => ({ word: -1, reason: 0, at: 0, now: 0, sound: 0, heard: 0, ...e }) as EarEvent), view, 0));
  };

  it("a black page that opens only to a long press, and shows no word of the Quran", async () => {
    phone.native = false;
    setSettings(KNOWN);
    await stage.open("/quran/hifz/pocket?go=1");
    await stage.until(() => ear.news && document.querySelector(".hz-black"));
    expect(ear.opened[0]).toMatchObject({ ranges: null });
    const from = q.first(67, 1);
    await tell(from, from + 4, [{ kind: PLACE, word: from }]);
    await stage.until(() => stage.text(".hz-black b").startsWith("الملك"));
    // One drop: heard. Two: found.
    expect(heard.list).toEqual(["one", "two"]);
    expect(document.querySelector("[data-w]")).toBeNull();
    // A brush in the pocket opens nothing.
    const hold = document.querySelector<HTMLElement>(".hz-hold")!;
    await act(async () => void hold.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    await stage.wait(150);
    await act(async () => void hold.dispatchEvent(new MouseEvent("pointerup", { bubbles: true })));
    await stage.wait(700);
    expect(stage.button("انتهيت")).toBeUndefined();
    await act(async () => void hold.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    await stage.until(() => stage.button("انتهيت"));
    ear.recited = [{ words: Int32Array.from(words(from, from + 4)), at: new Int32Array(5), state: new Uint8Array(5).fill(SAID) }];
    await stage.press("انتهيت");
    await stage.until(() => stage.where.startsWith("/quran/hifz/record/"));
    expect(await lastSittings(1)).toMatchObject([{ way: "pocket" }]);
    // The phone was asked nothing.
    expect(phone.calls).toEqual([]);
  });
});
