/**
 * Where «مصحفي بصوتي» is kept: on this device, in a database of its own for each account, so that nothing of it goes
 * anywhere with the rest, and one touch deletes it all. The sound lies apart from what is known of it: the 604 pages are
 * drawn without it.
 */
import Dexie, { type Table } from "dexie";
import { accountScopedDatabaseName, getAccountStorageOwner, onAccountStorageOwner, type AccountStorageOwner } from "@/lib/accountStorageScope";
import type { Packed } from "./pack";
import type { Take } from "./best";

class VoiceDB extends Dexie {
  takes!: Table<Take, number>;
  sounds!: Table<Packed & { id: number }, number>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ takes: "++id, page, at", sounds: "id" });
  }
}

const all = new Map<string, VoiceDB>();
function open(owner: AccountStorageOwner = getAccountStorageOwner()): VoiceDB | null {
  if (typeof indexedDB === "undefined") return null;
  const name = accountScopedDatabaseName("athar-hifz2-voice-v1", owner);
  let d = all.get(name);
  if (!d) all.set(name, (d = new VoiceDB(name)));
  return d;
}

const listeners = new Set<() => void>();
/** Something of it has changed, here or in another page of the app. */
export function onVoice(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}
const changed = () => listeners.forEach((f) => f());
onAccountStorageOwner(changed);

export const getTakes = async (): Promise<Take[]> => (await open()?.takes.toArray()) ?? [];
export const getTakesOf = async (page: number): Promise<Take[]> => (await open()?.takes.where("page").equals(page).toArray()) ?? [];
export const getSound = async (id: number): Promise<Packed | null> => (await open()?.sounds.get(id)) ?? null;

/** These come, and those go, as one: nothing is lost if it cannot be kept (the phone is full). Gives back the numbers of what came. */
export async function change(come: Array<{ take: Omit<Take, "id">; sound: Packed }>, go: number[]): Promise<number[]> {
  const d = open();
  if (!d) throw new Error("no storage here");
  const ids = await d.transaction("rw", d.takes, d.sounds, async () => {
    const out: number[] = [];
    for (const { take, sound } of come) {
      const id = (await d.takes.add(take as Take)) as number;
      await d.sounds.put({ ...sound, id });
      out.push(id);
    }
    await d.takes.bulkDelete(go);
    await d.sounds.bulkDelete(go);
    return out;
  });
  changed();
  return ids;
}

/** The person chose it, or takes the choice back; or their sheikh accepted it, or (null) thought better of it. */
export async function mark(id: number, what: { chosen?: boolean; sheikh?: Take["sheikh"] | null }): Promise<void> {
  const d = open();
  await d?.transaction("rw", d.takes, async () => {
    const t = await d.takes.get(id);
    if (!t) return;
    if (what.chosen !== undefined) {
      if (what.chosen) t.chosen = true;
      else delete t.chosen;
    }
    if (what.sheikh) t.sheikh = what.sheikh;
    if (what.sheikh === null) delete t.sheikh;
    await d.takes.put(t);
  });
  changed();
}

/** All of it. */
export async function deleteAll(): Promise<void> {
  const d = open();
  if (!d) return;
  await d.delete();
  all.delete(d.name);
  changed();
}

/**
 * A guest's recordings, brought into their account when they choose so, one by one: what the phone has room for. The guest's
 * own stay. Those that are there already, from the same sitting and the same words, are not brought twice.
 */
export async function copyVoiceBetweenOwners(from: AccountStorageOwner, to: AccountStorageOwner): Promise<void> {
  if (from === to) return;
  const [mine, theirs] = [open(from), open(to)];
  if (!mine || !theirs) return;
  const sign = (t: Take) => `${t.page}:${t.at}:${t.from}:${t.to}`;
  const there = new Set((await theirs.takes.toArray()).map(sign));
  for (const take of await mine.takes.toArray()) {
    if (there.has(sign(take))) continue;
    const sound = await mine.sounds.get(take.id);
    if (!sound) continue;
    try {
      await theirs.transaction("rw", theirs.takes, theirs.sounds, async () => {
        const { id: _, ...rest } = take;
        const id = (await theirs.takes.add(rest as Take)) as number;
        await theirs.sounds.put({ ...sound, id });
      });
    } catch (e) {
      if ((e as Error)?.name === "QuotaExceededError" || (e as { inner?: Error })?.inner?.name === "QuotaExceededError") return;
      throw e;
    }
  }
}

/** The browser may clear what it keeps when the device is short of room, and Safari what was not opened for a week: it is asked not to. */
export async function askToStay(): Promise<boolean> {
  try {
    return (await globalThis.navigator?.storage?.persist?.()) === true;
  } catch {
    return false;
  }
}
