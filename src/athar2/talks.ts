/**
 * Past talks with Athar, kept on this device only, each account's own. The texts
 * an answer stood on are kept with it, so it can be read again without
 * internet, exactly as it was.
 */
import Dexie, { type Table } from "dexie";
import { accountScopedDatabaseName, type AccountStorageOwner, getAccountStorageOwner } from "@/lib/accountStorageScope";
import type { RecordName } from "../../supabase/functions/athar2/phone";
import type { AskTrouble, Said } from "./client";
import type { DayCard } from "./day";
import type { Deed } from "./hand";
import type { FoundTitle } from "./librarian";
import type { Item, Mark, Piece, Step } from "./types";
import type { Check } from "./judge";

/** `labels`: what is written on the choices of a question the phone itself asked. */
export type Shown = { n: number; piece: Piece; marks: Array<Mark & { row?: number }>; labels?: string[] };
/** What went out with a question beside its words: lines of the person's record, and what they asked to be remembered. */
export type Sent = { day: Array<{ record: RecordName; title: string; line: string }>; notes: string[] };
export type Turn = {
  id: string; question: string; at: number;
  /** It was spoken: what else the recogniser thought it may have been. */
  heard?: string[];
  /** Who answered: Athar, the librarian from the phone's own books, or the phone itself, which did what was asked. */
  by: "athar" | "librarian" | "phone";
  /** `leave`: waiting for the person to let a record go, or not. */
  state: "asking" | "done" | "stopped" | "failed" | "leave";
  shown: Shown[]; items: Record<string, Item>; steps: Step[]; titles?: FoundTitle[];
  weighed?: number; turnedBack?: number; care?: boolean;
  /** What they may ask next, or ask for. */
  next?: string[]; trouble?: AskTrouble;
  /** It asked for something to be done, and neither Athar nor the phone could take it. */
  request?: boolean;
  /** What was done in the app, each in its place among the pieces. */
  deeds?: Array<Deed & { n: number }>;
  /** The person's own day, read on the phone and sent nowhere. */
  cards?: DayCard[];
  /** The records Athar asked to see, as they would be sent. */
  needs?: DayCard[];
  /** Records they did not let it see for this question. */
  refused?: RecordName[];
  sent?: Sent;
  /** A message that came to the person, looked into on the phone: its words, and what came of it. */
  message?: string; check?: Check;
  /** A model read that message out of a picture: it may have written the right word of an ayah over a wrong one. */
  pictured?: boolean;
  /** It kept an answer of this talk to be asked about again: which one. */
  kept?: string;
};
/** `open`: the records the person let go for the length of this talk. */
export type Talk = { id: string; title: string; turns: Turn[]; createdAt: number; updatedAt: number; pinned?: boolean; open?: RecordName[] };

class Talks extends Dexie {
  talks!: Table<Talk, string>;
  constructor(name: string) { super(name); this.version(1).stores({ talks: "id, updatedAt" }); }
}
const open = new Map<string, Talks>();
function db(owner: AccountStorageOwner = getAccountStorageOwner()): Talks {
  const name = accountScopedDatabaseName("athar2-talks-v1", owner);
  let d = open.get(name);
  if (!d) open.set(name, (d = new Talks(name)));
  return d;
}
export const newId = (): string => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

/** The first question names the talk. */
export const titleOf = (question: string): string => { const t = question.replace(/\s+/g, " ").trim(); return t.length > 60 ? `${t.slice(0, 58).replace(/\s+\S*$/, "")}…` : t; };
export async function listTalks(owner?: AccountStorageOwner): Promise<Talk[]> {
  try { const all = await db(owner).talks.orderBy("updatedAt").reverse().toArray(); return [...all.filter((t) => t.pinned), ...all.filter((t) => !t.pinned)]; } catch { return []; }
}
/** An answer that was being written when the app closed did not end: it is shown as it stopped. A record that was waiting for leave is asked about anew. */
export const rested = (talk: Talk): Talk => ({ ...talk, turns: talk.turns.map((t) => (t.state === "asking" || t.state === "leave" ? { ...t, state: "stopped", needs: undefined, deeds: t.deeds?.filter((d) => d.state !== "doing") } : t)) });
export async function getTalk(id: string): Promise<Talk | null> { try { const t = await db().talks.get(id); return t ? rested(t) : null; } catch { return null; } }
export async function saveTalk(talk: Talk): Promise<void> { try { await db().talks.put(talk); } catch { /* a full or private storage: the talk goes on, unkept */ } }
export async function deleteTalk(id: string): Promise<void> { try { await db().talks.delete(id); } catch { /* it was not there */ } }
export async function clearTalks(): Promise<void> { try { await db().talks.clear(); } catch { /* nothing to clear */ } }
/** A guest's talks, copied into their account when they choose it. The guest's own copy stays, and the newer of two copies wins. */
export async function copyTalksBetweenOwners(from: AccountStorageOwner, to: AccountStorageOwner): Promise<void> {
  if (from === to) return;
  const [mine, theirs] = await Promise.all([db(from).talks.toArray(), db(to).talks.toArray()]), there = new Map(theirs.map((t) => [t.id, t.updatedAt]));
  await db(to).talks.bulkPut(mine.filter((t) => (there.get(t.id) ?? -1) < t.updatedAt));
}

/** The talk so far, as the server reads it: words and ids only. What the librarian brought is not an answer of Athar's. */
export function asSaid(turns: Turn[], question: string): Said[] {
  const said: Said[] = [];
  for (const t of turns) {
    // A card of the person's day is named, and what it says is not told: it was not sent.
    const did = [...(t.deeds ?? []).filter((d) => d.state === "done").map((d) => d.says), ...(t.cards ?? []).map((c) => `عُرض على الهاتف وحده: ${c.title}`), ...(t.check ? ["نظر الهاتف وحده في رسالة وصلت الشخص"] : [])], pieces = t.by === "athar" ? t.shown.map((s) => s.piece) : [];
    if (!pieces.length && !did.length) continue;
    said.push({ role: "user", text: t.question }, { role: "athar", pieces, ...(did.length ? { did } : {}) });
  }
  return [...said.slice(-14), { role: "user", text: question }];
}
