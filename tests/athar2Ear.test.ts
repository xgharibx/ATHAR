// @vitest-environment jsdom
/** The ear of Athar, on a phone and in a browser, and the reciter who is heard in its answers, with the devices played here. */
import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dialectHere, type EarKind, earsHere, HINTS, type Hearing, listen, Quiet, writtenBetter } from "@/athar2/ear";
import type { Ayah } from "@/athar2/types";

type Event = Record<string, unknown>;
const phone = vi.hoisted(() => ({ native: true, heard: new Map<string, Set<(e: Event) => void>>(), calls: [] as Array<[string, unknown]>, can: { hears: true, speaks: true } as Event, onListen: null as (() => void) | null, onSay: null as ((o: { id: string; text: string }) => void) | null }));
const tells = (event: string, e: Event) => { for (const h of [...(phone.heard.get(event) ?? [])]) h(e); };
vi.mock("@capacitor/core", async (original) => {
  const real = await original<typeof import("@capacitor/core")>(), call = (name: string, then?: (o: never) => void) => async (o?: unknown) => { phone.calls.push([name, o]); then?.(o as never); };
  const voice = { can: async () => phone.can, listen: call("listen", () => phone.onListen?.()), hush: call("hush"), drop: call("drop"), quiet: call("quiet"), voices: call("voices"), say: call("say", (o: { id: string; text: string }) => phone.onSay?.(o)),
    addListener: async (event: string, h: (e: Event) => void) => { const set = phone.heard.get(event) ?? new Set(); set.add(h); phone.heard.set(event, set); return { remove: async () => { set.delete(h); } }; } };
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => phone.native, getPlatform: () => (phone.native ? "android" : "web") }, registerPlugin: () => voice };
});
const timing = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/quran2/data/timings", async (original) => ({ ...(await original<typeof import("@/quran2/data/timings")>()), loadSurahTiming: timing.load }));

const words: string[] = [], levels: number[] = []; let readies = 0;
const how = (kind: EarKind): Hearing => ({ kind, locale: "ar-EG", onWords: (w) => words.push(w), onLevel: (n) => levels.push(n), onReady: () => { readies++; } });
const beat = (ms = 0) => vi.advanceTimersByTimeAsync(ms), called = (name: string) => phone.calls.filter(([n]) => n === name);
beforeEach(() => { vi.useFakeTimers(); Object.assign(phone, { native: true, calls: [], can: { hears: true, speaks: true }, onListen: null, onSay: null }); phone.heard.clear(); words.length = levels.length = 0; readies = 0; timing.load.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the phone's own ear", () => {
  it("gives the words as they come, and the last ones with its other guesses", async () => {
    const l = listen(how("phone")); await beat(); expect(called("listen")[0]![1]).toMatchObject({ locale: "ar-EG", hints: HINTS });
    tells("ear", { state: "listening" }); expect(readies).toBe(1); tells("level", { level: 0.7 }); expect(levels).toEqual([0.7]);
    tells("heard", { text: "شغل سورة", others: [], final: false }); tells("heard", { text: "شغل سورة الكهف", others: ["شغل سورة الكهف", "شغلي سورة الكهف"], final: true });
    expect(await l.over).toEqual({ text: "شغل سورة الكهف", others: ["شغلي سورة الكهف"] }); expect(words).toEqual(["شغل سورة"]);
    // Nothing of it stays: what comes after belongs to no one.
    expect([...phone.heard.values()].every((s) => s.size === 0)).toBe(true);
  });
  it("finishes by itself once they have stopped, and not while they go on, or while the room is loud", async () => {
    const l = listen(how("phone")); await beat(); tells("ear", { state: "listening" });
    await beat(4_000); expect(called("hush")).toHaveLength(0); // nobody has spoken yet: the phone itself decides how long to wait
    tells("heard", { text: "متى", final: false }); await beat(1_000); tells("heard", { text: "متى أذان", final: false }); await beat(1_000); expect(called("hush")).toHaveLength(0);
    for (let i = 0; i < 6; i++) { tells("level", { level: 0.8 }); await beat(200); } expect(called("hush")).toHaveLength(0); // still speaking, though no word has come of it
    await beat(700); expect(called("hush")).toHaveLength(1); await beat(3_000); expect(called("hush")).toHaveLength(1);
    tells("heard", { text: "متى أذان المغرب", final: true }); expect(await l.over).toMatchObject({ text: "متى أذان المغرب" });
  });
  it("begins again when the phone gives up the moment it begins, and not for ever", async () => {
    phone.onListen = () => setTimeout(() => tells("ear", { state: "silence" }), 60);
    const l = listen(how("phone")); await beat(2_000); expect(called("listen")).toHaveLength(3); expect(await l.over).toBe("silence");
    // A silence that lasted is a silence.
    phone.calls = []; phone.onListen = () => setTimeout(() => tells("ear", { state: "silence" }), 5_000); const slow = listen(how("phone")); await beat(6_000); expect(await slow.over).toBe("silence"); expect(called("listen")).toHaveLength(1);
  });
  it("says what stands in the way", async () => {
    for (const [state, why] of [["denied", "denied"], ["language", "language"], ["network", "network"]]) { const l = listen(how("phone")); await beat(); tells("ear", { state }); expect(await l.over).toBe(why); }
    const l = listen(how("phone")); await beat(); l.drop(); expect(await l.over).toBeNull(); expect(called("drop")).not.toHaveLength(0);
  });
  it("no sound leaves the device: the server's ear is shut, for it needs another model than Luna", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher); const kept = { text: "عايز اعرف", others: [], sound: { type: "audio/mp4", data: "AAAA" } }; expect(await writtenBetter(kept)).toBe(kept); expect(fetcher).not.toHaveBeenCalled();
    const l = listen(how("phone")); await beat(); expect(called("listen")[0]).not.toHaveProperty("keepSound"); l.drop(); await l.over;
    // The server too: nobody's voice is taken unless its own setting opens it.
    expect(fs.readFileSync("supabase/functions/athar2/index.ts", "utf8")).toContain('hear: openai && setting("ATHAR2_EAR") === "on" ? openaiEars(openai) : null');
    const told = fs.readFileSync("public/privacy.html", "utf8"); expect(told).toContain("ولا يصل صوتك إلى خادم أثر ولا إلى OpenAI"); expect(told).toContain("Your voice does not reach ATHAR’s server or OpenAI");
  });
  it("in a build that opens it, what an iPhone could not write is written by the server, and stays as it was when that fails", async () => {
    vi.stubEnv("VITE_ATHAR2_EAR", "on"); const sound = { type: "audio/mp4", data: "AAAA" }, better = { text: "عايز اعرف", others: ["اريد ان اعرف"], sound };
    const fetcher = vi.fn(async () => new Response(`${JSON.stringify({ type: "heard", text: "عايز أعرف حكم الوتر" })}\n${JSON.stringify({ type: "done" })}\n`)); vi.stubGlobal("fetch", fetcher); vi.useRealTimers();
    expect(await writtenBetter(better)).toEqual({ text: "عايز أعرف حكم الوتر", others: ["عايز اعرف", "اريد ان اعرف"] });
    const sent = fetcher.mock.calls as unknown as Array<[string, { body: string }]>; expect(JSON.parse(sent.at(-1)![1].body)).toEqual({ sound }); // the sound goes alone
    vi.stubGlobal("fetch", async () => { throw new TypeError("no way"); }); expect(await writtenBetter(better)).toBe(better); expect(await writtenBetter({ text: "أ", others: [] })).toEqual({ text: "أ", others: [] });
  });
});

describe("which ear, and which Arabic", () => {
  it("the phone's own, and in a browser its own; the server's only in a build that opens it", async () => {
    vi.stubGlobal("MediaRecorder", class {}); Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => undefined }, configurable: true }); expect(await earsHere()).toEqual(["phone"]); phone.can = { hears: false }; expect(await earsHere()).toEqual([]); phone.can = { hears: true };
    vi.stubEnv("VITE_ATHAR2_EAR", "on");
    expect(await earsHere()).toEqual(["phone", "server"]); phone.can = { hears: false }; expect(await earsHere()).toEqual(["server"]);
    phone.native = false; vi.stubGlobal("webkitSpeechRecognition", class {}); expect(await earsHere()).toEqual(["browser", "server"]);
  });
  it("the one the phone is set to, else the country's, else Egypt's", () => {
    expect(dialectHere(["ar-SA", "en-US"], "Africa/Cairo")).toBe("ar-SA"); expect(dialectHere(["en-GB"], "Asia/Kuwait")).toBe("ar-KW"); expect(dialectHere(["ar"], "Europe/Paris")).toBe("ar-EG"); expect(dialectHere(["ar-XB"], "Africa/Cairo")).toBe("ar-EG");
  });
  it("told from the loudness alone, a question ends with a silence, and a cough is no question", () => {
    const run = (parts: Array<[number, number]>) => { const q = new Quiet(); let t = 0; for (const [loud, ms] of parts) for (let i = 0; i < ms; i += 60) { t += 60; const over = q.take(loud, 60); if (over) return [over, t]; } return [null, t]; };
    expect(run([[0.004, 900], [0.12, 1_800], [0.004, 3_000]])).toEqual(["said", 900 + 1_800 + 1_440]); expect(run([[0.004, 8_000]])).toEqual(["silence", 7_020]);
    expect(run([[0.004, 600], [0.2, 120], [0.004, 9_000]])[0]).toBe("silence"); // a cough
    expect(run([[0.03, 2_400], [0.16, 1_500], [0.03, 3_000]])[0]).toBe("said"); // a noisy room, learnt before they spoke
    expect(run([[0.004, 300], [0.15, 60_000]])).toEqual(["said", 30_000]);
  });
});

describe("the browser's own ear", () => {
  class Ear { static last: Ear; onstart?: () => void; onend?: () => void; onresult?: (e: unknown) => void; onerror?: (e: { error: string }) => void; start() { Ear.last = this; } stop() {} abort() {} }
  const result = (list: string[], isFinal: boolean) => ({ results: [Object.assign(list.map((transcript) => ({ transcript })), { isFinal })] });
  it("hears, and what it can't is told", async () => {
    phone.native = false; vi.stubGlobal("webkitSpeechRecognition", Ear);
    const l = listen(how("browser")); Ear.last.onstart!(); Ear.last.onresult!(result(["كيف"], false)); Ear.last.onresult!(result(["كيف يومي", "كيفيومي"], true)); Ear.last.onend!(); expect(await l.over).toEqual({ text: "كيف يومي", others: ["كيفيومي"] }); expect(words).toEqual(["كيف", "كيف يومي"]);
    for (const [error, why] of [["no-speech", "silence"], ["not-allowed", "denied"], ["network", "network"], ["language-not-supported", "language"]]) { const x = listen(how("browser")); Ear.last.onerror!({ error: error! }); expect(await x.over).toBe(why); }
  });
});

describe("the reciter", () => {
  const verse = (id: string, surah: number, ayah: number, text = "آية"): Ayah => ({ kind: "verse", id, surah, ayah, name: "", text, tafsir: "" }) as Ayah, log: string[] = [];
  /** A recording of nine seconds: ayah n from n to n + 0.9. */
  class Player { src = ""; paused = true; preload = ""; currentTime = 0; readyState = 0; heard = new Map<string, Set<() => void>>(); tick?: ReturnType<typeof setInterval>;
    addEventListener(e: string, h: () => void, o?: { signal?: AbortSignal; once?: boolean }) { const set = this.heard.get(e) ?? new Set(), one = o?.once ? () => { set.delete(one); h(); } : h; set.add(one); this.heard.set(e, set); o?.signal?.addEventListener("abort", () => set.delete(one)); } fire(e: string) { for (const h of [...(this.heard.get(e) ?? [])]) h(); }
    load() { setTimeout(() => { this.readyState = 1; this.fire("loadedmetadata"); }, 5); } pause() { if (!this.paused) log.push(`silent at ${this.currentTime.toFixed(1)}`); this.paused = true; clearInterval(this.tick); }
    async play() { this.paused = false; log.push(`${this.src.replace(/^.*\//, "")} from ${this.currentTime.toFixed(1)}`); this.fire("playing"); this.tick = setInterval(() => { this.currentTime += 0.1; this.fire("timeupdate"); }, 100); } }
  beforeEach(async () => { vi.resetModules(); log.length = 0; phone.native = false; vi.stubGlobal("Audio", Player); vi.stubGlobal("requestAnimationFrame", () => 0); vi.stubGlobal("cancelAnimationFrame", () => undefined); timing.load.mockImplementation(async (_: number, surah: number) => ({ audioUrl: `https://x/${surah}.mp3`, durationMs: 9_000, verses: [1, 2, 3, 4, 5, 6].map((a) => ({ a, from: a * 1_000, to: a * 1_000 + 900, words: [] })) })); });
  const bring = () => import("@/athar2/recital");
  it("recites the ayahs of an answer, one going on into the next, and is silent after the last", async () => {
    const { recite } = await bring(), over = recite([verse("94:5-6", 94, 5, "آية ۝ آية"), verse("2:3", 2, 3)], 7); await beat(6_000); expect(await over).toBe("done"); expect(log).toEqual(["94.mp3 from 5.0", "silent at 7.1", "2.mp3 from 3.0", "silent at 4.1"]);
  });
  it("is silent at once when it is asked to be, and one recital takes the place of another", async () => {
    const { hushRecital, recite } = await bring(), first = recite([verse("a", 94, 5)], 7); await beat(300); const second = recite([verse("b", 2, 1)], 7); expect(await first).toBe("stopped"); await beat(300); hushRecital(); expect(await second).toBe("stopped"); await beat(3_000); expect(log.filter((l) => l.includes("from"))).toHaveLength(2); expect(log.at(-1)).toMatch(/^silent/);
  });
  it("says that it could not be heard, and no machine takes its place", async () => {
    const speak = vi.fn(); vi.stubGlobal("speechSynthesis", { speak, getVoices: () => [{ lang: "ar-EG", localService: true }], cancel: () => undefined }); timing.load.mockRejectedValue(new Error("no internet")); const { recite } = await bring(); expect(await recite([verse("a", 94, 5)], 7)).toBe("unheard"); expect(speak).not.toHaveBeenCalled(); expect(log).toEqual([]);
  });
  it("what was playing waits for it, and goes on after it", async () => {
    const held = await import("@/athar2/held"), radio = await import("@/lib/radioPlayer"), stop = vi.spyOn(radio, "stopRadio").mockImplementation(() => undefined), play = vi.spyOn(radio, "playRadio").mockImplementation(() => undefined); vi.spyOn(radio, "getRadioState").mockReturnValue({ ...radio.getRadioState(), playing: true, stationIdx: 1 });
    const { recite } = await bring(), over = recite([verse("a", 94, 5)], 7); expect(stop).toHaveBeenCalledTimes(1); expect(held.heldSound()).toEqual({ track: false, radio: 1 }); await beat(3_000); await over; expect(play).toHaveBeenCalledWith(1); expect(held.heldSound()).toBeNull(); vi.restoreAllMocks();
  });
});

describe("no machine reads aloud", () => {
  it("not on the page, not on Android, not on an iPhone: the owner's rule of 24 December 2026", () => {
    const all = (dir: string, of: RegExp): string[] => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => of.test(f) && !/public[\\/]/.test(f)).map((f) => `${dir}/${f}`);
    for (const f of [...all("src", /\.tsx?$/), ...all("android/app/src/main", /\.(?:java|xml)$/), ...all("ios/App", /\.swift$/), ...all("supabase/functions", /\.ts$/)]) expect(fs.readFileSync(f, "utf8"), f).not.toMatch(/speechSynthesis|SpeechSynthesisUtterance|TextToSpeech|TTS_SERVICE|AVSpeechSynthesi|\/v1\/audio\/speech/);
  });
});
