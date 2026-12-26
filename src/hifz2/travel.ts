/**
 * What the rest of Athar carries of «الحفظ والتسميع»: with the account from one device to another (lib/syncClient.ts), and
 * in the backup file. Both ask for it at once, and the section keeps its data where reading takes a moment: so a copy
 * of its lines (rows.ts) stands here, made when it is first asked for and again after every change.
 *
 * Light, for it is loaded with the app: what reads and writes is travelStore.ts.
 */
import { getAccountStorageOwner, onAccountStorageOwner } from "@/lib/accountStorageScope";
import { readTravel, type Travel } from "./rows";

export type { Travel } from "./rows";

let store: Promise<typeof import("./travelStore")> | null = null;
/** What reads and writes. A piece of the app that could not be fetched is asked for again the next time. */
const load = () =>
  (store ??= import("./travelStore").catch((e: unknown) => {
    store = null;
    throw e;
  }));

let copy: Travel | null = null;
/** Something has changed since the copy was made. */
let stale = true;
/** What came from elsewhere is being written: nothing is read before that. */
let writing: Promise<void> = Promise.resolve();
let reading: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const changes = new Set<() => void>();
const arrivals = new Set<() => void>();

const same = (a: Travel | null, b: Travel | null): boolean => {
  if (a === b) return true;
  if (!a || !b || a.born !== b.born) return false;
  const keys = Object.keys(a.rows);
  return keys.length === Object.keys(b.rows).length && keys.every((k) => a.rows[k] === b.rows[k]);
};

/** The person did something here: it is to go to their other devices. */
export function onTravel(f: () => void): () => void {
  changes.add(f);
  // What was changed before anyone asked.
  if (stale && copy) moved();
  return () => void changes.delete(f);
}
/** Something came from another device, or out of a backup: what is on the screen is read again. */
export function onArrival(f: () => void): () => void {
  arrivals.add(f);
  return () => void arrivals.delete(f);
}

/** Told by travelStore.ts, by the choices and by the day's word: something here is no longer as it was. */
export function moved(): void {
  stale = true;
  if (!changes.size) return;
  clearTimeout(timer);
  timer = setTimeout(() => void travelReady().catch(() => undefined), 600);
}

async function read(): Promise<void> {
  const owner = getAccountStorageOwner();
  const { readAll } = await load();
  for (;;) {
    await writing;
    stale = false;
    const now = await readAll(owner);
    // Another account has taken its place, or something came meanwhile.
    if (owner !== getAccountStorageOwner()) return;
    if (stale) continue;
    const was = copy;
    copy = now;
    if (was && !same(was, now)) changes.forEach((f) => f());
    return;
  }
}

/** The copy is as the section stands now. Asked for before `exportHifz2`; it fails when the device lets nothing be read. */
export function travelReady(): Promise<void> {
  if (copy && !stale) return Promise.resolve();
  return (reading ??= read()
    .catch((e: unknown) => {
      stale = true;
      throw e;
    })
    .finally(() => {
      reading = null;
    }));
}

/** Everything that goes along; nothing when there is nothing yet, or it could not be read. */
export const exportHifz2 = (): Travel | undefined => copy ?? undefined;

/** From another device of theirs, or from a backup: it is so from now on, and is written as soon as it can be. */
export async function adoptHifz2(raw: unknown): Promise<boolean> {
  const next = readTravel(raw);
  if (!next) return false;
  const was = copy;
  if (same(was, next)) return true;
  const owner = getAccountStorageOwner();
  copy = next;
  // Whoever is reading right now reads again, once this is written.
  stale = true;
  const before = writing;
  const done = (writing = (async () => {
    await before;
    const { readAll, writeAll } = await load();
    await writeAll(owner, was ?? (await readAll(owner)), next);
  })().catch((e: unknown) => {
    // It could not be kept: what is here stands, and is told as it is.
    console.warn("[hifz2] what came could not be written", e);
    if (owner === getAccountStorageOwner()) copy = null;
    stale = true;
  }));
  await done;
  if (owner === getAccountStorageOwner()) arrivals.forEach((f) => f());
  return true;
}

onAccountStorageOwner(() => {
  clearTimeout(timer);
  copy = null;
  stale = true;
  reading = null;
});
