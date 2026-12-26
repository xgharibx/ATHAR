/**
 * The day's wird as the rest of the app tells of it, without opening «الحفظ والتسميع» for it: from what
 * its last visit knew (ring.ts). On a later day only that it waits, and where it goes on from.
 */
import * as React from "react";
import { useReread } from "@/hooks/useOnReturn";
import { onNote, readNote, type Note } from "./ring";
import { minutes } from "./say";
import { getSettings, useSettings } from "./settings";

export type WirdToday = {
  /** Asked for today; done; nothing is asked for now (days of excuse, which are named nowhere else); or there is no plan yet. */
  state: "waits" | "done" | "away" | "open";
  /** «١٢ دقيقة»، «تمّ اليوم»: a few words. */
  short: string;
  /** Where it begins: «البقرة ١٤٢», or nothing that is known. */
  from: string;
  /** Printed pages held. */
  pages: number;
};

export function wirdToday(note: Note | null, plan: boolean, away: boolean, now: number): WirdToday | null {
  if (!note && !plan) return null;
  const known = note !== null && now < note.until;
  const state = !plan ? "open" : away ? "away" : known && note.done ? "done" : "waits";
  const short = { open: "اختر دقائقك", away: "لا شيء الآن", done: "تمّ اليوم", waits: known ? minutes(note.left) : "وردك ينتظرك" }[state];
  return { state, short, from: note?.from ?? "", pages: note?.pages ?? 0 };
}

/** One string: a snapshot that is the same as long as nothing has changed. */
const snapshot = (): string => JSON.stringify(readNote());

export function useWirdToday(): WirdToday | null {
  const note = React.useSyncExternalStore(onNote, snapshot, snapshot);
  const { plan, away } = useSettings();
  const [now] = useReread(() => Date.now());
  return React.useMemo(() => wirdToday(JSON.parse(note) as Note | null, plan !== null, away, now), [note, plan, away, now]);
}
/** The same, once, outside a page. */
export const readWirdToday = (now = Date.now()): WirdToday | null => wirdToday(readNote(), getSettings().plan !== null, getSettings().away, now);
