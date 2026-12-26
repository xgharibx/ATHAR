/**
 * «في جيبي» on Android: the whole sitting goes on without the page, with the phone locked
 * (EarService.java). The page says how this person wants to be helped, begins it, shows how
 * it stands, and makes a record of what was recited when it is awake again.
 *
 * On the website and the iPhone nothing goes on without the page: there it stays awake, and
 * black (pages/Pocket.tsx).
 */
import * as React from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { SURAH_NAMES } from "@/lib/surahNames";
import { getHabits, getSitting, saveSitting } from "./db";
import type { Habits } from "./ear/evidence";
import type { QuranSounds } from "./ear/quran";
import { recitedOf, type NativeRecited } from "./ear/told";
import type { Forks } from "./forks";
import { clipsOf, keepClips } from "./memory";
import { gather } from "./mine/gather";
import { appTape, levelsOf, soundOf } from "./mine/tape";
import { buildRecord, type SittingRecord } from "./record";
import { getSettings } from "./settings";
import type { Level, Moment, Pause } from "./sheikh";
import { stops } from "./silent";
import { loadForks, loadPages, loadSounds, rangeName, type Quran } from "./words";

export type PocketTrouble = "denied" | "busy" | "stopped" | "model";

/** How it stands, as the phone tells it (PocketStore.state). Until it listens only the first three are known. */
export type PocketState = {
  /** It is going on. */
  there: boolean;
  phase: "opening" | "listening" | "speaking" | "paused" | "done" | "over";
  title?: string;
  trouble?: "" | PocketTrouble;
  /** When it began: its record's number. */
  at?: number;
  placed?: boolean;
  /** The last word said (-1: none yet). */
  last?: number;
  /** A call, or another app, has the microphone. */
  taken?: boolean;
  /** The phone's sound is turned all the way down, and nothing else was asked for: an alert would reach nobody. */
  mute?: boolean;
  /** Several words were given, and nobody goes on: he waits. */
  resting?: boolean;
  /** Something is recited that does not belong here. */
  away?: boolean;
  alerts?: number;
  given?: number;
  seconds?: number;
  /** So many words of the passage, and so many it has; not told when it has no end that is known. */
  done?: number;
  all?: number;
};

/** A recitation as the phone kept it (PocketStore.record). */
export type Told = {
  at: number;
  ms: number;
  level: Level;
  moments: Moment[];
  quietly: Moment[];
  pauses: Pause[];
  caught: number[];
  recited: NativeRecited[];
  /** Its sound is there too, for whoever keeps their voice: how loud each of its frames was. */
  levels?: string;
};

type Wish = {
  level: Level;
  voice: boolean;
  reciter: number;
  knocks: boolean;
  buzzes: boolean;
  wrist: boolean;
  /** «مصحفي بصوتي»: hold the sound until the page has taken its part. */
  mine: boolean;
  habits: Habits | null;
  /** A bit for each word of the Quran after which one may stop, and what the surahs are called. */
  stops: string;
  names: string[];
};

type PocketPlugin = {
  settle(o: { wish: Wish }): Promise<void>;
  start(o: { what: { ranges: Array<[number, number]>; title: string; lead: boolean } | null }): Promise<void>;
  state(): Promise<PocketState>;
  act(o: { what: "toggle" | "help" | "finish" | "hold" }): Promise<void>;
  records(): Promise<{ records: Told[] }>;
  taken(o: { at: number }): Promise<void>;
  /** The words whose sound is in the phone's memory, and one of them. */
  heard(o: { at: number }): Promise<{ words: number[] }>;
  clip(o: { at: number; word: number }): Promise<{ pcm?: string }>;
  /** Of a recitation that is not taken yet: frames [from, to) of its sound. */
  tape(o: { at: number; from: number; to: number }): Promise<{ pcm?: string }>;
  /** The tile and the long press of the app's icon. Is «سمّع لي» among the phone's apps, and is there a watch with Athar? */
  doors(o: { open: boolean }): Promise<{ name: boolean; watch: boolean }>;
  name(o: { on: boolean }): Promise<void>;
  addTile(): Promise<{ result: "added" | "already" | "no" | "unavailable" }>;
  addListener(name: "changed", f: (s: PocketState) => void): Promise<PluginListenerHandle>;
};

const plugin = registerPlugin<PocketPlugin>("AtharPocket");

/** Does it go on with the phone locked here? */
export const hasPocket = (): boolean => Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("AtharPocket");

// ── How to be helped ──

/** The words after which one may stop, a bit for each, the lowest first. */
export function bitsOf(words: number, is: (word: number) => boolean): string {
  const bytes = new Uint8Array(Math.ceil(words / 8));
  for (let w = 0; w < words; w++) if (is(w)) bytes[w >> 3]! |= 1 << (w & 7);
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
let allStops: string | null = null;
let settled = "";

/** The phone must know it by itself: «سمّع لي» may be said when no page is awake. Told again only when something changed. */
export async function settlePocket(quran: Pick<Quran, "q" | "text">): Promise<void> {
  if (!hasPocket()) return;
  const { level, voice, reciter, pocket, mine } = getSettings();
  allStops ??= bitsOf(quran.q.words, stops(quran.q, quran.text));
  const { knocks, buzzes, wrist } = pocket;
  const wish: Wish = { level, voice, reciter, knocks, buzzes, wrist, mine: mine.on, habits: await getHabits().catch(() => null), stops: allStops, names: SURAH_NAMES };
  const text = JSON.stringify(wish);
  if (text === settled) return;
  await plugin.settle({ wish });
  settled = text;
}

// ── Its life ──

/** Begins, from the person's touch. What stood in the way, or null. */
export async function startPocket(quran: Quran, ranges: Array<[number, number]> | null, lead: boolean): Promise<PocketTrouble | null> {
  try {
    await settlePocket(quran);
    const title = ranges ? rangeName(quran.q, quran.meta, ranges[0]![0], ranges[0]![1]) : "";
    await plugin.start({ what: ranges && { ranges, title, lead } });
    return null;
  } catch (error) {
    const why = String(error);
    // It is going on already: that is what was wanted.
    if (why.includes("running")) return null;
    return why.includes("denied") ? "denied" : why.includes("model") ? "model" : "stopped";
  }
}
export const askPocket = (what: "toggle" | "help" | "finish" | "hold"): void => void plugin.act({ what }).catch(() => undefined);

let state: PocketState | null = null;
let watched = false;
const watchers = new Set<() => void>();
function put(s: PocketState): void {
  state = s;
  watchers.forEach((f) => f());
}
/** Asked again whenever the page is come back to: while it slept it was told nothing. */
function ask(): void {
  if (document.visibilityState === "visible") void plugin.state().then(put, () => undefined);
}
function watch(f: () => void): () => void {
  if (!hasPocket()) return () => undefined;
  watchers.add(f);
  if (!watched) {
    watched = true;
    void plugin.addListener("changed", put);
    document.addEventListener("visibilitychange", ask);
  }
  ask();
  return () => void watchers.delete(f);
}
/** How «في جيبي» stands; null where it is not known (yet), and on the website. */
export const usePocket = (): PocketState | null => React.useSyncExternalStore(watch, () => state, () => null);

// ── What was recited ──

export function recordOf(q: QuranSounds, forks: Forks | null, t: Told): SittingRecord {
  return buildRecord({
    q,
    forks,
    at: t.at,
    ms: t.ms,
    way: "pocket",
    level: t.level,
    moments: t.moments,
    quietly: t.quietly,
    pauses: t.pauses,
    caught: [...new Set(t.caught)],
    recited: recitedOf(t.recited),
  });
}

let taking: Promise<number[]> | null = null;
/** Their pages are being kept, or wait for the phone to have room: it still has them, and nobody takes them twice. */
const underway = new Set<number>();
/** What was recited while the page slept becomes records like the others. Gives back their numbers. */
export function takeRecords(): Promise<number[]> {
  if (!hasPocket()) return Promise.resolve([]);
  taking ??= (async () => {
    const records = (await plugin.records()).records.filter((t) => !underway.has(t.at));
    if (!records.length) return [];
    const [q, forks] = [await loadSounds(), await loadForks().catch(() => null)];
    const came: number[] = [];
    const sounds: Array<() => Promise<unknown>> = [];
    for (const t of records) {
      const r = recordOf(q, forks, t);
      const taken = () => plugin.taken({ at: t.at });
      if (r.words > 0 || r.marks.length) {
        // Taken once already, and the app was closed before its pages were kept: the record is as the person left it.
        const had = t.levels ? await getSitting(r.at) : undefined;
        if (!had) await saveSitting(q, r);
        came.push(r.at);
        if (t.levels && getSettings().mine.on) {
          const tape = appTape((from, to) => plugin.tape({ at: t.at, from, to }), () => Promise.resolve(levelsOf(t.levels!)), () => undefined);
          underway.add(t.at);
          sounds.push(async () => {
            const g = await gather({ q, pages: await loadPages() }, had ?? r, { at: r.at, recited: recitedOf(t.recited), tape, marks: r.marks }).catch(() => null);
            // No room for its pages: the phone keeps its sound, and they are tried again when the app is opened next.
            if (!g?.full) await taken().finally(() => underway.delete(t.at));
          });
          continue;
        }
      }
      // Only now: what could not be kept here stays with the phone.
      await taken();
    }
    // The records are there at once; their pages follow, one after the other.
    if (sounds.length) void sounds.reduce((before, next) => before.then(next), Promise.resolve() as Promise<unknown>).catch(() => undefined);
    return came;
  })().finally(() => (taking = null));
  return taking;
}

/** Their voice was deleted, and is not kept any more: what still waits with the phone goes too. */
export async function dropWaiting(): Promise<void> {
  underway.clear();
  await takeRecords();
}

/** The reciter's own sound around the marks, for «اسمع نفسك»: from the phone's memory into the page's. */
export async function bringClips(at: number): Promise<Map<number, Float32Array> | null> {
  const had = clipsOf(at);
  if (had || !hasPocket()) return had;
  const { words } = await plugin.heard({ at });
  if (!words.length) return null;
  const clips = new Map<number, Float32Array>();
  for (const word of words) {
    const { pcm } = await plugin.clip({ at, word });
    if (pcm) clips.set(word, Float32Array.from(soundOf(pcm), (v) => v / 32768));
  }
  keepClips(at, clips);
  return clips;
}

// ── Its doors ──

export type Doors = { name: boolean; watch: boolean };
export const openDoors = (): Promise<Doors> => (hasPocket() ? plugin.doors({ open: true }) : Promise.resolve({ name: false, watch: false }));
export const closeDoors = (): void => void (hasPocket() && plugin.doors({ open: false }).catch(() => undefined));
/** «سمّع لي» among the phone's apps, where an assistant finds it by its name. */
export const nameIt = (on: boolean): Promise<void> => plugin.name({ on });
export const addTile = async (): Promise<"added" | "already" | "no" | "unavailable"> => (await plugin.addTile().catch(() => ({ result: "unavailable" as const }))).result;
