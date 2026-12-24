/**
 * «ما يعرفه أثر عنك»: the few things a person asked Athar to remember, and which
 * of their records it may read. It is a list they can read, change and delete.
 * It lives on this device, each account's own, and nothing is ever added to it
 * that the person did not ask for.
 */
import * as React from "react";
import type { RecordName } from "../../supabase/functions/athar2/phone";
import { fold } from "../../supabase/functions/athar2/words";
import { accountScopedLocalStorage } from "@/lib/accountStorageScope";
import { newId } from "./talks";

export type Leave = "ask" | "always" | "never";
export type Note = { id: string; text: string; at: number };
/** `school`: whose view the map of opinions shows first. It stays on the phone, and is never sent. */
export type About = { notes: Note[]; leave: Partial<Record<RecordName, Leave>>; school: string | null };
export const SCHOOLS = ["الحنفية", "المالكية", "الشافعية", "الحنابلة"];

const KEY = "athar2_about_v1", EVENT = "athar2:about";
/** The server reads no more than this. */
export const NOTES_MOST = 12;
export const NOTE_LONGEST = 160;
const NOTHING: About = { notes: [], leave: {}, school: null };
let raw: string | null = null, kept: About = NOTHING;

export function readAbout(): About {
  let now: string | null;
  try { now = accountScopedLocalStorage.getItem(KEY); } catch { return NOTHING; }
  if (now === raw) return kept;
  raw = now;
  try {
    const v = JSON.parse(now ?? "null") as Partial<About> | null;
    const notes = (Array.isArray(v?.notes) ? v.notes : []).filter((n): n is Note => typeof n?.id === "string" && typeof n.text === "string" && n.text.trim() !== "").slice(0, NOTES_MOST);
    kept = { notes, leave: Object.fromEntries(Object.entries(v?.leave ?? {}).filter(([, l]) => l === "always" || l === "never")), school: SCHOOLS.find((s) => s === v?.school) ?? null };
  } catch { kept = NOTHING; }
  return kept;
}
function write(next: About): void {
  try { if (next.notes.length || Object.keys(next.leave).length || next.school) accountScopedLocalStorage.setItem(KEY, JSON.stringify(next)); else accountScopedLocalStorage.removeItem(KEY); } catch { /* it stays as it was */ }
  window.dispatchEvent(new Event(EVENT));
}
const clean = (text: string): string => text.replace(/\s+/g, " ").trim().slice(0, NOTE_LONGEST);

/** Keeps one thing more. Null when it is there already, or the list is full. */
export function addNote(text: string): Note | null {
  const about = readAbout(), said = clean(text);
  if (!said || about.notes.length >= NOTES_MOST || about.notes.some((n) => fold(n.text) === fold(said))) return null;
  const note = { id: newId(), text: said, at: Date.now() };
  write({ ...about, notes: [...about.notes, note] });
  return note;
}
export function changeNote(id: string, text: string): void { const about = readAbout(), said = clean(text); write({ ...about, notes: said ? about.notes.map((n) => (n.id === id ? { ...n, text: said } : n)) : about.notes.filter((n) => n.id !== id) }); }
export function removeNote(id: string): void { const about = readAbout(); write({ ...about, notes: about.notes.filter((n) => n.id !== id) }); }
export function setLeave(record: RecordName, leave: Leave): void { const about = readAbout(), next = { ...about.leave }; if (leave === "ask") delete next[record]; else next[record] = leave; write({ ...about, leave: next }); }
export function setSchool(school: string | null): void { write({ ...readAbout(), school }); }
export const leaveOf = (record: RecordName): Leave => readAbout().leave[record] ?? "ask";
export function forgetAll(): void { write(NOTHING); }

export function useAbout(): About {
  return React.useSyncExternalStore((changed) => { window.addEventListener(EVENT, changed); window.addEventListener("storage", changed); return () => { window.removeEventListener(EVENT, changed); window.removeEventListener("storage", changed); }; }, readAbout, () => NOTHING);
}
