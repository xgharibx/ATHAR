// @vitest-environment jsdom
/** Asking by voice, on Athar's own page: what it hears, what it does with it, and that the answer is written, with no more to be heard of it than its ayahs. The ear and the player are a browser's, played here. */
import "fake-indexeddb/auto";
import { Blob as NodeBlob } from "node:buffer";
import fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AskPage } from "@/athar2/AskPage";
import { allowAsking, allowHearing, mayAsk, mayHear, withdrawAsking } from "@/athar2/consent";
import { dropKeep, putKeep } from "@/athar2/keeps";
import type { Item, Line } from "@/athar2/types";
import { leaveLately } from "@/athar2/useTalk";
import { openCount } from "@/lib/backStack";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { Library } from "../supabase/functions/athar2/library";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const server = vi.hoisted(() => ({ ask: vi.fn(), library: null as unknown, recited: [] as string[], timing: vi.fn() }));
vi.mock("@/athar2/client", async (original) => ({ ...(await original<typeof import("@/athar2/client")>()), askAthar: server.ask }));
vi.mock("@/athar2/librarian", async (original) => ({ ...(await original<typeof import("@/athar2/librarian")>()), openLibrary: async () => server.library }));
vi.mock("@/hooks/usePrayerTimes", () => ({ usePrayerTimes: () => ({ data: { data: { timings: { Fajr: "05:15", Sunrise: "06:46", Dhuhr: "11:54", Asr: "14:42", Maghrib: "17:00", Isha: "18:24" } } } }) }));
vi.mock("@/lib/reminders", () => ({ cancelPrayerFollowUp: async () => undefined }));
vi.mock("@/data/useAdhkarDB", () => ({ useAdhkarDB: () => ({ data: undefined }) }));
vi.mock("@/quran2/data/timings", async (original) => ({ ...(await original<typeof import("@/quran2/data/timings")>()), loadSurahTiming: async (_: number, surah: number) => ({ audioUrl: `https://x/${surah}.mp3`, durationMs: 9_000, verses: [5, 6, 28, 78].map((a) => ({ a, from: a * 1_000, to: a * 1_000 + 900, words: [[1, 0, 1]] })) }) }));

/** What will be heard next. `machine`: a voice of the device's own, which must never be asked for anything. */
const next: Array<string | { text: string; others?: string[] } | { error: string }> = [], machine = vi.fn(); let listening = 0;
class Ear {
  onstart?: () => void; onend?: () => void; onresult?: (e: unknown) => void; onerror?: (e: { error: string }) => void; live = false;
  start() { this.live = true; listening++; setTimeout(() => { if (!this.live) return; this.onstart?.(); const u = next.shift(); if (u === undefined) return; if (typeof u === "object" && "error" in u) return this.onerror?.(u); const { text, others = [] } = typeof u === "string" ? { text: u } : u as { text: string; others?: string[] }; this.onresult?.({ results: [Object.assign([text, ...others].map((transcript) => ({ transcript })), { isFinal: true })] }); this.onend?.(); }, 1); }
  stop() {} abort() { this.live = false; }
}
/** `still`: it sounds, and does not come to its end. */
class Player { static still = false; removeAttribute() { this.src = ""; } removeEventListener(e: string, h: () => void) { this.heard.get(e)?.delete(h); } src = ""; paused = true; preload = ""; currentTime = 0; readyState = 0; heard = new Map<string, Set<() => void>>();
  addEventListener(e: string, h: () => void, o?: { signal?: AbortSignal; once?: boolean }) { const set = this.heard.get(e) ?? new Set<() => void>(), one = o?.once ? () => { set.delete(one); h(); } : h; set.add(one); this.heard.set(e, set); o?.signal?.addEventListener("abort", () => set.delete(one)); } fire(e: string) { for (const h of [...(this.heard.get(e) ?? [])]) h(); }
  load() { this.paused = true; this.currentTime = 0; setTimeout(() => { this.readyState = 1; this.fire("loadedmetadata"); }, 1); } pause() { this.paused = true; }
  async play() { this.paused = false; if (this.src.startsWith("https")) server.recited.push(`${this.src} at ${this.currentTime}`); this.fire("playing"); if (Player.still) return; const tick = setInterval(() => { if (this.paused) return clearInterval(tick); this.currentTime += 0.3; this.fire("timeupdate"); }, 2); } }

let box: HTMLElement, root: Root;
const wait = (ms = 25) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const until = async (is: () => unknown, ms = 1_500) => { for (let i = 0; i < ms / 10 && !is(); i++) await wait(10); if (!is()) throw new Error(`it never came: ${is.toString()} | ${stage()} | ${document.querySelector(".a2-voice")?.textContent}`); };
const stage = () => document.querySelector(".a2-orb")?.className.match(/is-(\w+)/)?.[1] ?? "closed", text = () => document.querySelector(".a2-voice")?.textContent ?? "";
/** While the voice is open the page behind it is out of sight, and so are its buttons. */
const button = (name: string) => [...(document.querySelector(".a2-voice, [data-sheet-handle]")?.closest("[role=dialog]") ?? document).querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() === name);
const press = async (name: string) => { const b = button(name); if (!b) throw new Error(`no button «${name}»`); await act(async () => { b.click(); }); await wait(5); };
const show = async () => { await act(async () => { root.render(<MemoryRouter initialEntries={["/ask"]}><AskPage /></MemoryRouter>); }); await wait(); };
const page = () => document.querySelector(".a2-turn:last-child")?.textContent ?? "", RECITED = ["https://x/94.mp3 at 4.97"];
const speak = async (...said: typeof next) => { next.push(...said); await press("تكلّم مع أثر"); };
const ANSWER: Line[] = [
  { type: "piece", n: 1, piece: { type: "claim", text: "يخبر الله أن مع الضيق فرجًا، كما في قوله: «فإن مع العسر يسرا إن مع العسر يسرا».", from: ["94:5"] }, marks: [], items: [{ kind: "verse", id: "94:5", surah: 94, ayah: 5, name: "سورة الشرح، الآية ٥", text: "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا", tafsir: "" } as unknown as Item] } as Line,
  { type: "piece", n: 2, piece: { type: "claim", text: "وهو قول العلماء.", from: ["dar:1"] }, marks: [], items: [{ kind: "fatwa", id: "dar:1", name: "دار الإفتاء المصرية، فتوى رقم ١", text: "", url: "" } as unknown as Item] } as Line,
  { type: "piece", n: 3, piece: { type: "verse", id: "94:5-6" }, marks: [], items: [{ kind: "verse", id: "94:5-6", surah: 94, ayah: 5, name: "سورة الشرح، الآيات ٥-٦", text: "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا", tafsir: "" } as unknown as Item] } as Line,
  { type: "done", first: 1, ms: 2, weighed: 2, turnedBack: 0, care: false } as Line,
];
const answers = (lines: Line[]) => async (_: unknown, { on }: { on: (l: Line) => void }) => { for (const l of lines) on(l); };

beforeAll(async () => { globalThis.Blob = NodeBlob as unknown as typeof Blob; /* jsdom's cannot be streamed, and the books are unpacked from a stream */ server.library = await Library.open(async (name) => new Uint8Array(await fs.promises.readFile(`public/data/${name}`))); }, 30_000);
beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {}; (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof matchMedia;
  vi.useFakeTimers({ now: new Date("2026-12-23T15:15:00"), toFake: ["Date"] }); localStorage.clear(); leaveLately(); useNoorStore.setState({ prayerLog: {}, lastIbadahResetISO: "2026-12-23" });
  next.length = server.recited.length = 0; listening = 0; machine.mockReset(); Player.still = false; server.ask.mockReset().mockImplementation(answers(ANSWER));
  vi.stubGlobal("webkitSpeechRecognition", Ear); vi.stubGlobal("Audio", Player);
  vi.stubGlobal("SpeechSynthesisUtterance", class {}); vi.stubGlobal("speechSynthesis", { getVoices: () => [{ lang: "ar-EG", localService: true, name: "Hoda" }], cancel: () => undefined, speak: machine });
  box = document.createElement("div"); document.body.append(box); root = createRoot(box);
});
afterEach(async () => { await act(async () => root.unmount()); (await import("@/athar2/recital")).hushRecital(); document.body.replaceChildren(); document.body.className = ""; vi.useRealTimers(); vi.unstubAllGlobals(); expect(machine, "the device's own voice").not.toHaveBeenCalled(); });
const granted = () => { allowAsking(); allowHearing(); };

describe("before the first word", () => {
  it("there is a microphone where nothing is written, and only where something can hear", async () => {
    await show(); expect(button("تكلّم مع أثر")).toBeDefined(); expect(button("اسأل")).toBeUndefined();
    await act(async () => { const t = document.querySelector("textarea")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, "سؤال"); t.dispatchEvent(new Event("input", { bubbles: true })); }); expect(button("اسأل")).toBeDefined(); expect(button("تكلّم مع أثر")).toBeUndefined();
    await act(async () => root.unmount()); vi.stubGlobal("webkitSpeechRecognition", undefined); root = createRoot(box); await show(); expect(button("تكلّم مع أثر")).toBeUndefined();
  });
  it("it says who will write down what is said, and hears nothing until it may", async () => {
    await show(); await press("تكلّم مع أثر"); const sheet = document.querySelector("[role=dialog]")!.textContent!;
    expect(sheet).toContain("متصفّحك"); expect(sheet).toContain("لا يسمع أثر شيئًا قبل أن تضغط"); expect(sheet).toContain("OpenAI"); expect(sheet).toContain("ويجيبك أثر كتابةً"); expect(sheet).not.toContain("بصوت جهازك"); expect(listening).toBe(0);
    await press("ليس الآن"); expect(listening).toBe(0); expect(mayHear()).toBe(false);
    await press("تكلّم مع أثر"); await press("موافق، تكلّم"); expect(listening).toBe(1); expect(mayHear() && mayAsk()).toBe(true);
    // Settings takes both back at once.
    withdrawAsking(); expect(mayHear() || mayAsk()).toBe(false);
  });
});

const WEEK = Object.fromEntries([17, 18, 19, 20, 21, 22, 23].map((d) => [`2026-12-${d}`, { Fajr: d > 21, Dhuhr: true, Asr: d < 23, Maghrib: d < 23, Isha: d < 23 }])) as never;

describe("a request", () => {
  it("is done on the phone, and written on the page; the voice closes, and nothing is sent", async () => {
    granted(); await show(); await speak("سجل إني صليت الظهر"); await until(() => stage() === "closed"); await until(() => /سُجّلت صلاة الظهر اليوم/.test(page()));
    expect(useNoorStore.getState().prayerLog["2026-12-23"]?.Dhuhr).toBe(true); expect(listening).toBe(1); expect(server.ask).not.toHaveBeenCalled(); expect(document.body.classList.contains("a2-voice-on")).toBe(false);
  });
  it("heard crookedly, is asked about first, on the screen: «نعم» does it, «لا» does not", async () => {
    granted(); await show(); await speak("سجل اني سليت الظهر"); await until(() => listening === 2); expect(text()).toContain("هل هذا ما قلته؟"); expect(text()).toContain("«سجل اني صليت الظهر»"); expect(useNoorStore.getState().prayerLog["2026-12-23"]?.Dhuhr).toBeUndefined();
    await press("لا"); await until(() => listening === 3); expect(text()).not.toContain("هل هذا ما قلته؟"); await press("إنهاء");
    // By voice, and by a touch.
    await speak("سجل اني سليت الظهر", "ايوه"); await until(() => useNoorStore.getState().prayerLog["2026-12-23"]?.Dhuhr === true); expect(stage()).toBe("closed"); await speak("سجل اني سليت العصر"); await until(() => /«سجل اني صليت العصر»/.test(text())); await press("نعم"); await until(() => useNoorStore.getState().prayerLog["2026-12-23"]?.Asr === true); expect(stage()).toBe("closed");
  });
  it("that needs a word more, asks for it on the screen, and takes the answer from the voice", async () => {
    useNoorStore.setState({ customReminders: [] }); granted(); await show(); await speak("ذكرني اتصل بامي بكره"); await until(() => listening === 2 && document.querySelectorAll(".a2-voice-card .a2-chip").length > 1); expect(text()).toContain("أذكّرك"); await press("إنهاء");
    // Not one of the choices that were offered: a time of their own.
    await speak("الساعه 10 صباحا"); await until(() => useNoorStore.getState().customReminders.length === 1); expect(useNoorStore.getState().customReminders.map((r) => [r.title, r.atTimeOfDay, r.startDate])).toEqual([["اتصل بامي", "10:00", "2026-12-24"]]); expect(stage()).toBe("closed"); expect(server.ask).not.toHaveBeenCalled();
  });
  it("«نعم» to several choices is asked which, «لا» leaves them, and a touch takes one; none of it is a question for Athar", async () => {
    useNoorStore.setState({ customReminders: [] }); granted(); await show(); await speak("ذكرني اتصل بامي بكره", "نعم"); await until(() => text().includes("أيّها؟")); const chips = [...document.querySelectorAll<HTMLButtonElement>(".a2-voice-card .a2-chip")]; expect(chips.length).toBeGreaterThan(1); expect(useNoorStore.getState().customReminders).toHaveLength(0);
    await act(async () => { chips[0]!.click(); }); await until(() => useNoorStore.getState().customReminders.length === 1); expect(stage()).toBe("closed"); useNoorStore.setState({ customReminders: [] });
    await speak("ذكرني اتصل بامي بكره", "لا شكرا"); await until(() => stage() === "closed"); expect(useNoorStore.getState().customReminders).toHaveLength(0); expect(server.ask).not.toHaveBeenCalled();
  });
});

describe("the week and the revision", () => {
  it("«راجع معي» opens what is due", async () => {
    await putKeep({ id: "k1", question: "ما حكم الوتر؟", at: Date.now(), by: "athar", card: null, due: "2026-12-23", items: {}, shown: [{ n: 1, marks: [], piece: { type: "say", text: "جوابه." } }] }); granted(); await show(); await speak("راجع معي"); await until(() => document.querySelector(".a2-review"));
    expect(stage()).toBe("closed"); expect(document.querySelector(".a2-review")!.textContent).toContain("ما حكم الوتر؟"); await press("أرني الجواب"); expect(document.querySelector(".a2-review")!.textContent).toContain("جوابه."); expect(button("استمع")).toBeUndefined(); await dropKeep("k1");
  });
  it("«كيف كان أسبوعي؟» is written, and an ayah in it is recited", async () => {
    useNoorStore.setState({ customReminders: [], prayerLog: WEEK }); granted(); await show(); await speak("كيف كان أسبوعي"); await until(() => document.querySelector(".a2-turn .a2-week")); expect(stage()).toBe("closed"); expect(page()).toContain("سجّلت هذا الأسبوع ٢٧ صلاة من ٣٣."); expect(page()).toContain("خطوة صغيرة للأسبوع القادم؟"); expect(server.ask).not.toHaveBeenCalled();
    if (document.querySelector(".a2-turn .a2-verse")) await until(() => server.recited.length > 0);
  });
});

describe("a question", () => {
  it("goes to Athar with what else it may have been; the answer is written, and only its ayahs are heard, once it is whole", async () => {
    granted(); await show(); await speak({ text: "أنا متضايق ومش عارف أعمل إيه", others: ["أنا متضايقة ومش عارفة أعمل إيه"] }); await until(() => server.recited.length); expect(stage()).toBe("closed"); expect(listening).toBe(1);
    expect(server.ask.mock.calls[0]![1].beside.heard).toEqual(["أنا متضايقة ومش عارفة أعمل إيه"]); expect(page()).toContain("يخبر الله أن مع الضيق فرجًا"); expect(document.querySelectorAll(".a2-turn .a2-mark").length).toBeGreaterThan(0);
    // One ayah goes on into the next: the recording is begun once. The words of the Quran inside a sentence are read there.
    expect(page()).toContain("يتلو:"); expect(document.querySelector(".a2-box.is-heard")).not.toBeNull(); await until(() => !document.querySelector(".is-heard")); expect(server.recited).toEqual(RECITED);
  });
  it("a typed one is not recited by itself: a touch on the ayah does it, and another silences it", async () => {
    granted(); await show(); await act(async () => { const t = document.querySelector("textarea")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, "أنا متضايق"); t.dispatchEvent(new Event("input", { bubbles: true })); }); await press("اسأل"); await until(() => document.querySelector(".a2-turn .a2-verse")); await wait(60); expect(server.recited).toEqual([]); expect(button("صحّح ما سمعته")).toBeUndefined();
    await press("استمع"); await until(() => server.recited.length === 1); await press("أوقف"); expect(document.querySelector(".is-heard")).toBeNull(); expect([...document.querySelectorAll(".a2-turn button")].filter((b) => b.textContent!.trim() === "استمع")).toHaveLength(1);
  });
  it("the reciter can be changed where he is heard, and it is the mushaf's own", async () => {
    Player.still = true; useQ2Store.getState().setPrefs({ reciter: 7 }); granted(); await show(); await speak("أنا متضايق"); await until(() => page().includes("يتلو: مشاري راشد العفاسي"));
    await press("غيّر القارئ"); await wait(); expect(document.querySelector(".is-heard")).toBeNull(); const him = [...document.querySelectorAll<HTMLButtonElement>("[role=radio]")]; expect(him).toHaveLength(12); expect(him.filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.textContent)).toEqual([expect.stringContaining("العفاسي")]);
    await act(async () => { him.find((b) => /الحصري.*مرتّل/.test(b.textContent!))!.click(); }); expect(useQ2Store.getState().prefs.reciter).toBe(6); await until(() => page().includes("يتلو: محمود خليل الحصري"));
  });
  it("what was heard stands on the page, to be put right by hand", async () => {
    let end: () => void = () => undefined; server.ask.mockImplementation(() => new Promise<void>((r) => { end = r; })); granted(); await show(); await speak("ما حكم صلاة الوتر"); await until(() => server.ask.mock.calls.length); expect(stage()).toBe("closed");
    expect(page()).toContain("ما حكم صلاة الوتر"); await press("صحّح ما سمعته"); await wait(40); expect(document.querySelector("textarea")!.value).toBe("ما حكم صلاة الوتر"); end();
  });
  it("a new question may come while the last one is still being answered: that one stops, and what came of it stays", async () => {
    server.ask.mockImplementationOnce((_: unknown, { on, signal }: { on: (l: Line) => void; signal: AbortSignal }) => new Promise<void>((_ok, no) => { on(ANSWER[1]!); signal.addEventListener("abort", () => no(new DOMException("stopped", "AbortError"))); }));
    granted(); await show(); await speak("ما حكم الوتر"); await until(() => /وهو قول العلماء/.test(page())); await act(async () => { const t = document.querySelector("textarea")!; t.blur(); }); expect(button("أوقف الجواب")).toBeDefined(); await press("أوقف الجواب"); await until(() => button("تكلّم مع أثر")); await speak("وما وقته؟"); await until(() => server.ask.mock.calls.length === 2);
    const all = server.ask.mock.calls[1]![0] as Array<{ role: string; text?: string }>; expect(all.at(-1)!.text).toBe("وما وقته؟"); await until(() => document.querySelectorAll(".a2-turn").length === 2); expect(document.querySelector(".a2-turn")!.textContent).toContain("أوقفت الجواب قبل أن يكتمل");
  });
  it("the reciter is silent as soon as they speak again", async () => {
    Player.still = true; granted(); await show(); await speak("أنا متضايق"); await until(() => document.querySelector(".is-heard")); await speak(); expect(document.querySelector(".is-heard")).toBeNull(); expect(stage()).toBe("hearing");
  });
  it("«خلاص» ends it, and so do the back button and leaving the page", async () => {
    granted(); await show(); await speak("خلاص"); await until(() => stage() === "closed"); expect(server.ask).not.toHaveBeenCalled(); expect(document.body.classList.contains("a2-voice-on")).toBe(false);
    await speak(); expect(stage()).toBe("hearing"); expect(document.body.classList.contains("a2-voice-on")).toBe(true); const open = openCount(); expect(open).toBeGreaterThan(0);
    await act(async () => { (await import("@/lib/backStack")).handleBack(); }); expect(stage()).toBe("closed"); expect(openCount()).toBe(open - 1);
  });
  it("asks for a record on the page, never by voice, and recites once it was let go and answered", async () => {
    let round = 0; server.ask.mockImplementation(async (_: unknown, { on }: { on: (l: Line) => void }) => { if (!round++) on({ type: "need", records: ["prayers"] } as Line); else for (const l of ANSWER.slice(1)) on(l); });
    granted(); await show(); await speak("انصحني في الصلاة"); await until(() => /هذا نصّ ما سيُرسل/.test(page())); expect(stage()).toBe("closed"); expect(server.recited).toEqual([]);
    await press("أرسلها وأجبني"); await until(() => /وهو قول العلماء/.test(page())); expect(server.ask.mock.calls[1]![1].beside.day.prayers).toBeTruthy(); await until(() => server.recited.length === 1);
  });
  it("of someone who may be in danger is answered at once, with help within a touch, and nothing is guessed", async () => {
    server.ask.mockImplementation(answers([{ type: "piece", n: 1, piece: { type: "say", text: "أنا معك. هل أنت بأمان الآن؟" }, marks: [], items: [] } as Line, { type: "done", first: 1, ms: 1, weighed: 0, turnedBack: 0, care: true } as Line]));
    granted(); await show(); await speak("أفكر في إنهاء حياتي هذه الليلة"); await until(() => /هل أنت بأمان الآن/.test(page())); expect(server.ask).toHaveBeenCalledTimes(1); expect(button("اتصل بشخص تثق به")).toBeDefined(); expect(server.recited).toEqual([]);
  });
});

describe("when something is missing", () => {
  it("says why it heard nothing, and tries the next ear when the first knows no Arabic", async () => {
    granted(); await show(); await speak({ error: "no-speech" }); await until(() => stage() === "rest"); expect(text()).toContain("لم أسمع شيئًا"); next.push({ error: "not-allowed" }); await press("تكلّم"); await until(() => text().includes("الميكروفون مغلق عن أثر"));
  });
  it("what was playing is hushed for it, and goes on after it", async () => {
    const radio = await import("@/lib/radioPlayer"), held = await import("@/athar2/held");
    const now = vi.spyOn(radio, "getRadioState").mockReturnValue({ ...radio.getRadioState(), playing: true, stationIdx: 1 }), stop = vi.spyOn(radio, "stopRadio").mockImplementation(() => undefined), play = vi.spyOn(radio, "playRadio").mockImplementation(() => undefined);
    held.holdSound(); expect(stop).toHaveBeenCalledTimes(1); expect(held.heldSound()).toEqual({ track: false, radio: 1 }); held.letSound(); expect(play).toHaveBeenCalledWith(1); expect(held.heldSound()).toBeNull(); held.letSound(); expect(play).toHaveBeenCalledTimes(1);
    held.holdSound(); held.forgetHeld(); held.letSound(); expect(play).toHaveBeenCalledTimes(1); now.mockRestore(); stop.mockRestore(); play.mockRestore();
  });
});
