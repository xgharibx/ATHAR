/**
 * «أذن أثر»: hears one question. A phone hears with its own recogniser and a
 * browser with its own. Nothing is heard before the person presses, and no
 * sound is kept.
 *
 * A third ear is built and shut: the sound of a question goes to Athar's
 * server and only its words come back, for a device that has no recogniser or
 * none that knows Arabic. It is written down by another model than GPT-6 Luna,
 * and the owner wants Luna alone (24 December 2026). A build opens it with
 * VITE_ATHAR2_EAR=on, and the server with ATHAR2_EAR=on; public/privacy.html
 * and tools/scripts/ios-athar2.mjs must then say so again.
 */
import type { PluginListenerHandle } from "@capacitor/core";
import { SURAHS } from "../../supabase/functions/athar2/texts";
import { askVoice, type Sound } from "./askVoice";
import { AskError, askToHear } from "./client";
import type { Heard } from "./mishear";

export type EarKind = "phone" | "browser" | "server";
/** Why nothing was heard. */
export type Unheard = "denied" | "silence" | "language" | "network" | "none" | "broken";
export type HeardSound = Heard & { sound?: Sound };
/** `finish`: they are done speaking. `drop`: it is forgotten, and `over` gives null. */
export type Listening = { over: Promise<HeardSound | Unheard | null>; finish(): void; drop(): void };
export type Hearing = {
  kind: EarKind; locale: string;
  /** The words so far. */
  onWords: (text: string) => void;
  /** How loud they are now, 0–1. */
  onLevel: (level: number) => void;
  /** From now on it hears. */
  onReady: () => void;
  /** They have spoken, and it is being written down. */
  onWriting?: () => void;
};

// ---- which ear, and which Arabic

type Alternative = { transcript: string };
type BrowserEar = {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  onstart: (() => void) | null; onend: (() => void) | null; onspeechend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  onresult: ((e: { results: ArrayLike<ArrayLike<Alternative> & { isFinal: boolean }> }) => void) | null;
  start(): void; stop(): void; abort(): void;
};
const browserEar = (): (new () => BrowserEar) | null => { const w = globalThis as { SpeechRecognition?: new () => BrowserEar; webkitSpeechRecognition?: new () => BrowserEar }; return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null; };
const records = (): boolean => typeof MediaRecorder !== "undefined" && Boolean(globalThis.navigator?.mediaDevices?.getUserMedia);

/** Whether the server's ear is open in this build. */
export const serverHears = (): boolean => import.meta.env.VITE_ATHAR2_EAR === "on";
/** The ears this device has, the best first. */
export async function earsHere(): Promise<EarKind[]> {
  const ears: EarKind[] = [], phone = askVoice();
  if (phone) { try { if ((await phone.can()).hears) ears.push("phone"); } catch { /* an older app has none */ } }
  else if (browserEar()) ears.push("browser");
  if (serverHears() && records()) ears.push("server");
  return ears;
}

const COUNTRY_OF: Record<string, string> = {
  "Africa/Cairo": "EG", "Asia/Riyadh": "SA", "Asia/Dubai": "AE", "Asia/Kuwait": "KW", "Asia/Qatar": "QA", "Asia/Bahrain": "BH", "Asia/Muscat": "OM", "Asia/Amman": "JO", "Asia/Beirut": "LB",
  "Asia/Baghdad": "IQ", "Asia/Gaza": "PS", "Asia/Hebron": "PS", "Africa/Tunis": "TN", "Africa/Algiers": "DZ", "Africa/Casablanca": "MA", "Asia/Aden": "YE",
};
/** The Arabic they most likely speak: the one their phone is set to, else their country's, else Egypt's. */
export function dialectHere(languages: readonly string[] = globalThis.navigator?.languages ?? [], zone: string = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const set = languages.map((l) => /^ar-([A-Z]{2})$/i.exec(l)?.[1]?.toUpperCase()).find((c) => c && Object.values(COUNTRY_OF).includes(c));
  return `ar-${set ?? COUNTRY_OF[zone] ?? "EG"}`;
}
/** The names a question here is likely to have in it: the recogniser leans to them. */
export const HINTS: string[] = [...SURAHS.map((s) => `سورة ${s}`), "آية الكرسي", "المنشاوي", "الحصري", "عبد الباسط", "مشاري العفاسي", "ياسر الدوسري", "ماهر المعيقلي", "السديس", "الشريم", "الفجر", "الظهر", "العصر", "المغرب", "العشاء", "الضحى", "الوتر", "السحور", "أذكار الصباح", "أذكار المساء", "الختمة", "القبلة", "صليت العصر", "كيف يومي"];

export function listen(how: Hearing): Listening { return how.kind === "phone" ? byPhone(how) : how.kind === "browser" ? byBrowser(how) : byServer(how); }

/** One ending, whichever comes first. */
function ending<T>(tidy: () => void): { over: Promise<T>; end: (value: T) => void; ended: () => boolean } {
  let done = false, give: (value: T) => void = () => undefined;
  const over = new Promise<T>((r) => { give = r; });
  return { over, ended: () => done, end: (value) => { if (done) return; done = true; tidy(); give(value); } };
}

// ---- the phone's own

/** The phone's recogniser may wait seconds for more. When the words have stood still and the room is quiet again, they are done; and when it never is quiet, after a longer while. */
const STILL = 1_300, DEAF = 3_000, LOUD = 0.5, HUSH = 450;
/** Some phones say «nothing was heard» at the very moment they begin. Nobody has been silent by then: it begins again. */
const AT_ONCE = 900, TRIES = 3;
const WHY: Record<string, Unheard> = { silence: "silence", denied: "denied", language: "language", network: "network", interrupted: "silence" };
function byPhone({ locale, onWords, onLevel, onReady }: Hearing): Listening {
  const phone = askVoice()!, handles: PluginListenerHandle[] = [];
  let words = "", saidAt = 0, loudAt = 0, done = false, beganAt = 0, tries = 0;
  const begin = () => { tries++; beganAt = performance.now(); return phone.listen({ locale, hints: HINTS, ...(serverHears() ? { keepSound: true } : {}) }); };
  const clock = setInterval(() => { const now = performance.now(); if (done || !words || now - saidAt < STILL || (now - loudAt < HUSH && now - saidAt < DEAF)) return; done = true; void phone.hush().catch(() => undefined); }, 120);
  const e = ending<HeardSound | Unheard | null>(() => { clearInterval(clock); for (const h of handles) void h.remove(); });
  void (async () => {
    const add = async (one: Promise<PluginListenerHandle>) => { const h = await one; if (e.ended()) void h.remove(); else handles.push(h); };
    try {
      await add(phone.addListener("heard", ({ text, others, final, sound }) => {
        const said = (text ?? "").trim();
        if (!final) { if (said && said !== words) { words = said; saidAt = performance.now(); onWords(said); } return; }
        e.end(said || sound ? { text: said, others: (others ?? []).filter((o) => o.trim() && o !== text), ...(sound ? { sound } : {}) } : "silence");
      }));
      await add(phone.addListener("level", ({ level = 0 }) => { if (level > LOUD) loudAt = performance.now(); onLevel(level); }));
      await add(phone.addListener("ear", ({ state }) => { if (state === "listening") onReady(); else if (state === "ended") setTimeout(() => e.end("silence"), 250);
        else if ((state === "silence" || state === "error") && !words && performance.now() - beganAt < AT_ONCE && tries < TRIES) setTimeout(() => { if (!e.ended()) void begin().catch(() => e.end("broken")); }, 200);
        else e.end(WHY[state ?? ""] ?? "broken"); }));
      if (e.ended()) return;
      await begin();
      // Dropped while the phone was still asking for leave.
      if (e.ended()) void phone.drop().catch(() => undefined);
    } catch (x) { e.end(/denied/.test(String((x as Error)?.message)) ? "denied" : "none"); }
  })();
  return { over: e.over, finish: () => void phone.hush().catch(() => undefined), drop: () => { e.end(null); void phone.drop().catch(() => undefined); } };
}

// ---- the browser's own

const BROWSER_WHY: Record<string, Unheard> = { "no-speech": "silence", "not-allowed": "denied", "service-not-allowed": "denied", network: "network", "language-not-supported": "language", "audio-capture": "none" };
function byBrowser({ locale, onWords, onReady }: Hearing): Listening {
  const ear = new (browserEar()!)(); let heard: Heard | null = null;
  const e = ending<HeardSound | Unheard | null>(() => { ear.onresult = ear.onend = ear.onerror = ear.onstart = null; });
  ear.lang = locale; ear.interimResults = true; ear.maxAlternatives = 5; ear.continuous = false;
  ear.onstart = onReady;
  ear.onresult = ({ results }) => {
    const all = Array.from(results), text = all.map((r) => r[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
    if (!text) return;
    heard = { text, others: all.length === 1 ? Array.from(all[0]!).slice(1).map((a) => a.transcript.trim()).filter((o) => o && o !== text) : [] };
    onWords(text);
  };
  ear.onerror = ({ error }) => e.end(heard ?? BROWSER_WHY[error] ?? "broken");
  ear.onend = () => e.end(heard ?? "silence");
  try { ear.start(); } catch { e.end("broken"); }
  return { over: e.over, finish: () => { try { ear.stop(); } catch { /* it had ended */ } }, drop: () => { e.end(null); try { ear.abort(); } catch { /* it had ended */ } } };
}

// ---- the server's

/** When they have stopped speaking: told from the loudness alone, against the room's own noise. */
export class Quiet {
  private floor = 0.02; private spoke = 0; private still = 0; private waited = 0;
  readonly after: number; readonly patience: number; readonly most: number;
  /** `after`: how long a silence ends it. `patience`: how long it waits for the first word. `most`: the longest question. In milliseconds. */
  constructor(after = 1_400, patience = 7_000, most = 30_000) { this.after = after; this.patience = patience; this.most = most; }
  /** Takes how loud the last `ms` were. True or false: whether it is over, and null while it goes on. */
  take(loud: number, ms: number): "said" | "silence" | null {
    this.waited += ms;
    const voice = loud > Math.max(0.012, this.floor * 2.4);
    // The room is learnt only from what is not a voice.
    if (!voice) this.floor += (loud - this.floor) * Math.min(1, ms / 500);
    if (voice) { this.spoke += ms; this.still = 0; } else this.still += ms;
    const said = this.spoke >= 180;
    if (said && (this.still >= this.after || this.waited >= this.most)) return "said";
    return !said && this.waited >= this.patience ? "silence" : null;
  }
}
const KINDS = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
const base64 = (blob: Blob): Promise<string> => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^[^,]*,/, "")); r.onerror = no; r.readAsDataURL(blob); });
function byServer({ onLevel, onReady, onWriting }: Hearing): Listening {
  let stream: MediaStream | null = null, tape: MediaRecorder | null = null, room: AudioContext | null = null, clock: ReturnType<typeof setInterval> | undefined, silent = false;
  const line = new AbortController();
  const letGo = () => { clearInterval(clock); stream?.getTracks().forEach((t) => t.stop()); void room?.close().catch(() => undefined); room = null; };
  const e = ending<HeardSound | Unheard | null>(letGo), finish = () => { if (tape?.state === "recording") tape.stop(); };
  void (async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (x) { return e.end((x as Error)?.name === "NotAllowedError" ? "denied" : "none"); }
    if (e.ended()) return letGo();
    const parts: Blob[] = [], type = KINDS.find((k) => MediaRecorder.isTypeSupported(k));
    try {
      tape = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24_000 });
      room = new AudioContext(); if (room.state === "suspended") void room.resume();
      const meter = room.createAnalyser(), wave = new Float32Array(1024), quiet = new Quiet(); meter.fftSize = 1024; room.createMediaStreamSource(stream).connect(meter);
      let at = performance.now();
      clock = setInterval(() => {
        meter.getFloatTimeDomainData(wave); let sum = 0; for (const x of wave) sum += x * x;
        const loud = Math.sqrt(sum / wave.length), now = performance.now(), over = quiet.take(loud, now - at); at = now;
        onLevel(Math.min(1, loud * 7));
        if (over) { silent = over === "silence"; finish(); }
      }, 60);
    } catch { return e.end("none"); }
    tape.ondataavailable = (x) => { if (x.data.size) parts.push(x.data); };
    tape.onstop = () => {
      letGo();
      if (e.ended()) return;
      if (silent) return e.end("silence");
      onWriting?.();
      const kind = (tape!.mimeType || type || "audio/webm").replace(/;.*$/, "");
      void base64(new Blob(parts, { type: kind })).then((data) => askToHear({ type: kind, data }, { signal: line.signal })).then((text) => e.end(text ? { text, others: [] } : "silence"), (x) => e.end(x instanceof AskError && (x.code === "offline" || x.code === "unreached") ? "network" : "broken"));
    };
    tape.start(); onReady();
  })();
  return { over: e.over, finish, drop: () => { e.end(null); line.abort(); finish(); } };
}

/** What an iPhone heard, written down again by the server, which knows the dialects better. As it was when that can't be done. */
export async function writtenBetter(heard: HeardSound, signal?: AbortSignal): Promise<Heard> {
  if (!heard.sound || !serverHears()) return heard;
  try { const text = await askToHear(heard.sound, { signal }); return text ? { text, others: [...new Set([heard.text, ...heard.others])].filter((o) => o && o !== text) } : heard; } catch { return heard; }
}
