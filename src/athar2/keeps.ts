/**
 * «راجعها لاحقًا»: the answers a person kept to be asked about again. They lie
 * on this device alone, each account's own, and each with the texts it stood
 * on: it can be read without internet, long after the talk it came from is
 * gone. This file only keeps them; when they come back is told in revise.ts.
 */
import Dexie, { type Table } from "dexie";
import { accountScopedDatabaseName, type AccountStorageOwner, getAccountStorageOwner } from "@/lib/accountStorageScope";
import type { CardState } from "@/quran2/hifz/fsrs";
import type { Shown, Turn } from "./talks";
import type { Item } from "./types";

/** `card`: how well it is remembered, once it was answered. `due`: the day it comes back, YYYY-MM-DD on this phone's calendar. */
export type Keep = { id: string; question: string; at: number; by: Turn["by"]; shown: Shown[]; items: Record<string, Item>; card: CardState | null; due: string };

class Keeps extends Dexie {
  keeps!: Table<Keep, string>;
  constructor(name: string) { super(name); this.version(1).stores({ keeps: "id, due" }); }
}
const open = new Map<string, Keeps>();
function db(owner: AccountStorageOwner = getAccountStorageOwner()): Keeps {
  const name = accountScopedDatabaseName("athar2-keeps-v1", owner);
  let d = open.get(name);
  if (!d) open.set(name, (d = new Keeps(name)));
  return d;
}
/** Told to whoever shows them: the list has changed. */
export const KEEPS_CHANGED = "athar2:keeps";
const changed = (): void => { if (typeof window !== "undefined") window.dispatchEvent(new Event(KEEPS_CHANGED)); };

export async function listKeeps(owner?: AccountStorageOwner): Promise<Keep[]> { try { return await db(owner).keeps.orderBy("due").toArray(); } catch { return []; } }
export async function getKeep(id: string): Promise<Keep | null> { try { return (await db().keeps.get(id)) ?? null; } catch { return null; } }
/** False when the phone had no room for it: the person must know that it was not kept. */
export async function putKeep(keep: Keep): Promise<boolean> { try { await db().keeps.put(keep); changed(); return true; } catch { return false; } }
/** Gives back what was taken away, so that it can be put back. */
export async function dropKeep(id: string): Promise<Keep | null> { const was = await getKeep(id); if (!was) return null; try { await db().keeps.delete(id); changed(); return was; } catch { return null; } }
/** A guest's, copied into their account when they choose it. Of two copies the one that was revised last wins. */
export async function copyKeepsBetweenOwners(from: AccountStorageOwner, to: AccountStorageOwner): Promise<void> {
  if (from === to) return;
  const [mine, theirs] = await Promise.all([db(from).keeps.toArray(), db(to).keeps.toArray()]), there = new Map(theirs.map((k) => [k.id, k.card?.last ?? 0]));
  await db(to).keeps.bulkPut(mine.filter((k) => (there.get(k.id) ?? -1) < (k.card?.last ?? 0)));
  changed();
}
