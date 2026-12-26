/** How this person wants to be heard: each account's own. What is a choice of theirs goes along with it (rows.ts). */
import * as React from "react";
import { accountScopedLocalStorage, accountScopedStorageKey, onAccountStorageOwner } from "@/lib/accountStorageScope";
import { FIRST_PRAYING, PRAYERS, type Length, type Praying } from "./pray/share";
import type { Level } from "./sheikh";
import { LEAST_CYCLE, MOST_CYCLE, type Wish } from "./tend/wird";

/** «أمامي»: aloud, the page before you. «في جيبي»: aloud, by ear only, the phone put away. «صامتًا»: in your mind, by tapping. */
export type Way = "front" | "pocket" | "silent";

export type Settings = {
  way: Way;
  level: Level;
  /** Alerts and help in the reciter's voice, or by taps and on the page only. */
  voice: boolean;
  /** Whose voice helps (data/timings.ts). */
  reciter: number;
  /** «أثر ليس شيخًا» was read. */
  noticed: boolean;
  /** The last passage chosen: surah, from ayah, to ayah. */
  passage: [number, number, number] | null;
  /** The day's wird: the minutes, the cycle, the new (tend/wird.ts). None until the person has set it up. */
  plan: Wish | null;
  /** «أيام العذر»: nothing is asked for until they come back. */
  away: boolean;
  /** «ما تصلي به»: the prayers in which they choose what to recite, and how long these are. */
  praying: Praying;
  /** «عَرْضة رمضان»: for which Hijri year they said yes, and whether once or twice. */
  arda: { year: number; times: 1 | 2 } | null;
  /** The daily word: after which prayer, or at which hour. */
  ring: Ring | null;
  /** Who teaches in the lesson (data/timings.ts): al-Husary's teaching recitation, unless another is chosen. */
  teacher: number;
  /** The lesson's signs, the drop and the knock, were heard once. */
  taught: boolean;
  /** «ذكّرني به»: a word when today's lesson comes back, later the same day. */
  back: boolean;
  /** «في جيبي»: an alert is a knock in the ear, and for whoever asks for it a tremor of the phone and a tap on the wrist; and it was explained once. */
  pocket: InPocket;
  /** «مصحفي بصوتي»: the best recitation of each page is kept, for whoever has begun one. */
  mine: Mine;
  /** As they sign what they send to their sheikh, and his name. */
  names: { me: string; sheikh: string };
};

/** `asked`: so often it was offered and put off, and when last (ms). `filled`: listening to it, the reciter says what is still missing. `at`: the page at which they last listened. */
export type Mine = { on: boolean; asked: number; last: number; filled: boolean; at: number };

export type InPocket = { knocks: boolean; buzzes: boolean; wrist: boolean; known: boolean };

/** After a prayer, whose time moves with the year, or at an hour of their own. */
export type Ring = { after: "Fajr" | "Asr" | "Maghrib" | "Isha" } | { at: string };

export const FIRST_PLAN: Wish = { minutes: 20, cycle: null, fresh: "none", order: "back" };

const KEY = "athar_hifz2_v1";
export const DEFAULTS: Settings = { way: "front", level: "sheikh", voice: true, reciter: 6, noticed: false, passage: null, plan: null, away: false, praying: FIRST_PRAYING, arda: null, ring: null, teacher: 12, taught: false, back: false, pocket: { knocks: true, buzzes: false, wrist: false, known: false }, mine: { on: false, asked: 0, last: 0, filled: true, at: 0 }, names: { me: "", sheikh: "" } };

const LEVELS: Level[] = ["gentle", "sheikh", "contest"];

function readPlan(raw: unknown): Wish | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<Record<keyof Wish, unknown>>;
  if (typeof p.minutes !== "number" || !Number.isFinite(p.minutes)) return null;
  const cycle = p.cycle;
  return {
    minutes: Math.min(MOST_MINUTES, Math.max(LEAST_MINUTES, Math.round(p.minutes))),
    cycle: typeof cycle === "number" && Number.isInteger(cycle) && cycle >= LEAST_CYCLE && cycle <= MOST_CYCLE ? cycle : null,
    fresh: (["five", "half", "page"] as const).find((x) => x === p.fresh) ?? "none",
    order: p.order === "front" ? "front" : "back",
  };
}

const LENGTHS: Length[] = ["light", "usual", "long"];
function readPraying(raw: unknown): Praying {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Praying, unknown>>;
  return {
    prayers: Array.isArray(p.prayers) ? PRAYERS.filter((x) => (p.prayers as unknown[]).includes(x)) : FIRST_PRAYING.prayers,
    length: LENGTHS.find((x) => x === p.length) ?? FIRST_PRAYING.length,
  };
}

function readArda(raw: unknown): Settings["arda"] {
  const a = (raw && typeof raw === "object" ? raw : {}) as { year?: unknown; times?: unknown };
  return Number.isInteger(a.year) ? { year: a.year as number, times: a.times === 2 ? 2 : 1 } : null;
}

function readPocket(raw: unknown): InPocket {
  const p = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof InPocket, unknown>>;
  const buzzes = p.buzzes === true;
  // An alert that is neither heard nor felt is none.
  return { knocks: p.knocks !== false || !buzzes, buzzes, wrist: p.wrist === true, known: p.known === true };
}

function readNames(raw: unknown): Settings["names"] {
  const n = (raw && typeof raw === "object" ? raw : {}) as { me?: unknown; sheikh?: unknown };
  const name = (x: unknown) => (typeof x === "string" ? x.slice(0, 24) : "");
  return { me: name(n.me), sheikh: name(n.sheikh) };
}

function readMine(raw: unknown): Mine {
  const m = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Mine, unknown>>;
  const number = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
  return { on: m.on === true, asked: number(m.asked), last: number(m.last), filled: m.filled !== false, at: number(m.at) };
}

export function readRing(raw: unknown): Ring | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as { after?: unknown; at?: unknown };
  const after = (["Fajr", "Asr", "Maghrib", "Isha"] as const).find((x) => x === r.after);
  return after ? { after } : typeof r.at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.at) ? { at: r.at } : null;
}

export const LEAST_MINUTES = 5;
export const MOST_MINUTES = 180;

/** Only well-formed values are taken from what was saved; the rest are as at first. */
export function readSettings(raw: string | null): Settings {
  try {
    const s = JSON.parse(raw ?? "{}") as Partial<Record<keyof Settings, unknown>>;
    const p = s.passage;
    return {
      way: s.way === "silent" || s.way === "pocket" ? s.way : "front",
      level: LEVELS.includes(s.level as Level) ? (s.level as Level) : DEFAULTS.level,
      voice: typeof s.voice === "boolean" ? s.voice : DEFAULTS.voice,
      reciter: Number.isInteger(s.reciter) ? (s.reciter as number) : DEFAULTS.reciter,
      noticed: s.noticed === true,
      passage: Array.isArray(p) && p.length === 3 && p.every((n) => Number.isInteger(n) && n > 0) && p[0] <= 114 && p[1] <= p[2] ? (p as [number, number, number]) : null,
      plan: readPlan(s.plan),
      away: s.away === true,
      praying: readPraying(s.praying),
      arda: readArda(s.arda),
      ring: readRing(s.ring),
      teacher: Number.isInteger(s.teacher) ? (s.teacher as number) : DEFAULTS.teacher,
      taught: s.taught === true,
      back: s.back === true,
      pocket: readPocket(s.pocket),
      mine: readMine(s.mine),
      names: readNames(s.names),
    };
  } catch {
    return DEFAULTS;
  }
}

let now: Settings | null = null;
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  if (!now) {
    let raw: string | null = null;
    try {
      raw = accountScopedLocalStorage.getItem(KEY);
    } catch {
      // Storage is closed: the defaults, for this visit.
    }
    now = readSettings(raw);
  }
  return now;
}

export function setSettings(patch: Partial<Settings>): void {
  now = { ...getSettings(), ...patch };
  try {
    accountScopedLocalStorage.setItem(KEY, JSON.stringify(now));
  } catch {
    // Full or closed: kept for this visit.
  }
  listeners.forEach((f) => f());
}

export const onSettings = (f: () => void): (() => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Another account's, or changed in another window of the site: read again. */
const anew = () => {
  now = null;
  listeners.forEach((f) => f());
};
onAccountStorageOwner(anew);
if (typeof window !== "undefined") window.addEventListener("storage", (e) => e.key === accountScopedStorageKey(KEY) && anew());

export function useSettings(): Settings {
  return React.useSyncExternalStore(onSettings, getSettings, getSettings);
}
