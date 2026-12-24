/**
 * «أذن أثر» on the server: the sound of one question, written down. It serves
 * phones that know no Egyptian (an iPhone), phones with no recogniser of their
 * own, and browsers without one. The sound is read once, by OpenAI, and kept
 * nowhere; its words go back to the person, who sees them before anything else.
 */
import { SURAHS } from "./texts.ts";

export type Sound = { type: string; data: Uint8Array };
/** `seconds`: how long it was, when the company says. */
export type Ears = (sound: Sound, signal?: AbortSignal) => Promise<{ text: string; seconds: number | null }>;

/** In letters of base 64: a question of two minutes as the app records it. */
export const SOUND_MOST = 1_200_000;
const ENDS: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav" };
const is = (d: Uint8Array, at: number, text: string): boolean => [...text].every((c, i) => d[at + i] === c.charCodeAt(0));
const BEGINS: Record<string, (d: Uint8Array) => boolean> = {
  "audio/webm": (d) => d[0] === 0x1a && d[1] === 0x45 && d[2] === 0xdf && d[3] === 0xa3, "audio/mp4": (d) => is(d, 4, "ftyp"), "audio/ogg": (d) => is(d, 0, "OggS"), "audio/wav": (d) => is(d, 0, "RIFF") && is(d, 8, "WAVE"),
};
/** The sound that came, when it is one. */
export function readSound(value: unknown): Sound | null {
  const { type, data } = (value ?? {}) as Record<string, unknown>;
  if (typeof type !== "string" || !Object.hasOwn(BEGINS, type) || typeof data !== "string" || data.length < 200 || data.length > SOUND_MOST || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)); } catch { return null; }
  return BEGINS[type]!(bytes) ? { type, data: bytes } : null;
}

/** Names that it would not guess by itself. */
export const NAMES: string[] = [...SURAHS.map((s) => `سورة ${s}`), "أثر", "آية الكرسي", "أذكار الصباح", "أذكار المساء", "الختمة", "الوتر", "الضحى", "سجود السهو", "المنشاوي", "الحصري", "عبد الباسط عبد الصمد", "مشاري العفاسي", "ياسر الدوسري", "ماهر المعيقلي", "صحيح البخاري", "صحيح مسلم", "سنن الترمذي", "دار الإفتاء", "الحنفية", "المالكية", "الشافعية", "الحنابلة"];
/** It writes what was said, in the person's own dialect. A saying that was said wrongly stays wrong: that may be what they ask about. */
export const HOW = "A short question or request, spoken to Athar, an Arabic app about Islam. The speaker most often uses the Egyptian dialect, sometimes another Arabic dialect, formal Arabic or English. Write the very words that were said, in the dialect they were said in, without vowel marks. Do not turn them into formal Arabic, translate, complete or correct them, and do not mend a verse or a saying that was said wrongly.";

/** Dollars for one minute, as OpenAI lists it. */
export const PRICE_A_MINUTE = 0.0045;
/** At the size the app records in, a second is about 3,000 bytes. */
export const secondsOf = (sound: Sound): number => (sound.type === "audio/wav" ? sound.data.length / 32_000 : sound.data.length / 3_000);
export const costOfHearing = (seconds: number): number => (Math.max(1, seconds) / 60) * PRICE_A_MINUTE;
/** What hearing one question may cost at most, in millionths of a dollar. */
export const likelyHearing = (sound: Sound): number => Math.ceil(costOfHearing(secondsOf(sound)) * 1e6);

/** OpenAI's gpt-transcribe. Its sound and its words are not asked to be kept. */
export function openaiEars(key: string, options: { base?: string; fetcher?: typeof fetch; model?: string } = {}): Ears {
  const { base = "https://api.openai.com", fetcher = fetch, model = "gpt-transcribe" } = options;
  return async (sound, signal) => {
    const form = new FormData();
    form.append("file", new Blob([sound.data as Uint8Array<ArrayBuffer>], { type: sound.type }), `question.${ENDS[sound.type]}`);
    form.append("model", model);
    form.append("prompt", HOW);
    for (const name of NAMES) form.append("keywords[]", name);
    const res = await fetcher(`${base}/v1/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25_000)]) : AbortSignal.timeout(25_000) });
    if (!res.ok) { await res.body?.cancel().catch(() => undefined); throw new Error(`the ear answered ${res.status}`); }
    const said = (await res.json()) as { text?: unknown; duration?: unknown; usage?: { seconds?: unknown } }, seconds = [said.usage?.seconds, said.duration].map(Number).find((n) => Number.isFinite(n) && n > 0) ?? null;
    return { text: tidy(typeof said.text === "string" ? said.text : ""), seconds };
  };
}
/** Plain words on one line, as long as one question may be. */
export const tidy = (text: string): string => text.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 1_500);
