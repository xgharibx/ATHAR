/**
 * Saved data that can't be read never stops the app.
 *
 * Every store the app saves (zustand `persist`) reads through here:
 * - A save that is not a readable snapshot (cut off when the phone lost power,
 *   garbage, empty) is set aside under `<name>__damaged` and replaced by the
 *   last good copy, or by a fresh start when there is none.
 * - A field whose type no longer matches (a list where a map belongs, a null
 *   where a number belongs) takes its default instead of crashing a screen.
 * - Once per launch, after the app has run a while without a crash, the save
 *   it started from is kept as `<name>__lastgood` (`keepGoodCopies`).
 *
 * Nothing is deleted for good: a damaged save stays under `__damaged` until the
 * next damage replaces it. `takeRecoveryNotes()` says what was repaired so the
 * app can tell the person once.
 */
import { createJSONStorage, type StateStorage } from "zustand/middleware";

type SyncStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const BACKUP_SUFFIX = "__lastgood";
export const DAMAGED_SUFFIX = "__damaged";
/** The saves the app keeps (zustand `persist` names). */
export const STORE_NAMES = ["noor_store_v1", "athar_quran2_v1", "athar_listen_v1", "athar-hadith-prefs", "athar-ijaz-prefs"] as const;

/** Saves larger than this are not copied (characters). */
const MAX_COPY = 1_500_000;

export type RecoveryNote = { store: string; how: "backup" | "fresh" | "fields"; fields?: string[] };

let notes: RecoveryNote[] = [];
/** Saves read at start-up, kept as good copies once the app has run fine. */
const started = new Map<string, { storage: SyncStorage; raw: string }>();

function note(n: RecoveryNote): void {
  notes.push(n);
}

/** What was repaired since the last call (each repair is reported once). */
export function takeRecoveryNotes(): RecoveryNote[] {
  const out = notes;
  notes = [];
  return out;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

/** A snapshot `persist` can load: `{ state: { … }, version? }`. */
export function isReadableSnapshot(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPlainObject(parsed) && isPlainObject(parsed.state);
  } catch {
    return false;
  }
}

function tryGet(storage: SyncStorage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function trySet(storage: SyncStorage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    /* full or unavailable: the repair still goes on without this copy */
  }
}

function tryRemove(storage: SyncStorage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    /* unavailable */
  }
}

/**
 * Reads a store's save. A readable one is returned as it is; a damaged one is
 * set aside and the last good copy, or nothing (a fresh start), is returned in
 * its place.
 */
export function readSaved(storage: SyncStorage, name: string): string | null {
  const raw = tryGet(storage, name);
  if (raw === null) return null;
  if (isReadableSnapshot(raw)) {
    started.set(name, { storage, raw });
    return raw;
  }
  trySet(storage, name + DAMAGED_SUFFIX, raw);
  const backup = tryGet(storage, name + BACKUP_SUFFIX);
  if (backup !== null && isReadableSnapshot(backup)) {
    trySet(storage, name, backup);
    note({ store: name, how: "backup" });
    return backup;
  }
  tryRemove(storage, name);
  note({ store: name, how: "fresh" });
  return null;
}

/**
 * Called once the app has run a while without a crash: the saves it started
 * from become the last good copies.
 */
export function keepGoodCopies(): void {
  for (const [name, { storage, raw }] of started) {
    // Web storage holds about 5 MB: a very large save is not doubled, so the copy never crowds out the save itself.
    if (raw.length > MAX_COPY) continue;
    if (tryGet(storage, name + BACKUP_SUFFIX) !== raw) trySet(storage, name + BACKUP_SUFFIX, raw);
  }
  started.clear();
}

/** For a load that failed anyway: set the save aside and go back to the last good copy, or start fresh. */
export function setAsideSave(storage: SyncStorage, name: string): void {
  const raw = tryGet(storage, name);
  if (raw !== null) trySet(storage, name + DAMAGED_SUFFIX, raw);
  const backup = tryGet(storage, name + BACKUP_SUFFIX);
  if (backup !== null && backup !== raw && isReadableSnapshot(backup)) {
    trySet(storage, name, backup);
    note({ store: name, how: "backup" });
  } else {
    tryRemove(storage, name);
    note({ store: name, how: "fresh" });
  }
}

const sameShape = (fallback: unknown, value: unknown): boolean =>
  Array.isArray(fallback) ? Array.isArray(value) : isPlainObject(fallback) ? isPlainObject(value) : typeof fallback === typeof value;

/**
 * The saved fields whose type matches the store's own default; the rest are
 * left out, so they take their default. Actions are never overwritten, and a
 * field whose default is null (or that the store doesn't know) is kept as saved.
 */
export function keepMatchingTypes<T extends object>(saved: unknown, defaults: T, store?: string): Partial<T> {
  if (!isPlainObject(saved)) return {};
  const out: Record<string, unknown> = {};
  const dropped: string[] = [];
  const known = defaults as Record<string, unknown>;
  for (const [key, value] of Object.entries(saved)) {
    const fallback = known[key];
    if (typeof fallback === "function") continue;
    if (fallback === null || fallback === undefined || sameShape(fallback, value)) out[key] = value;
    else dropped.push(key);
  }
  if (store && dropped.length) note({ store, how: "fields", fields: dropped });
  return out as Partial<T>;
}

/** zustand's default shallow merge, with fields of the wrong type left out. */
export function safeMerge(store: string) {
  return <S extends object>(persisted: unknown, current: S): S => ({ ...current, ...keepMatchingTypes(persisted, current, store) });
}

/** `createJSONStorage` over localStorage, reading through `readSaved`. */
export function safeJSONStorage() {
  return createJSONStorage(() => {
    // Without web storage (a server render, some tests) nothing is saved, as before.
    if (typeof globalThis.localStorage === "undefined") throw new Error("no localStorage");
    const storage: StateStorage = {
      getItem: (name) => readSaved(globalThis.localStorage, name),
      setItem: (name, value) => globalThis.localStorage.setItem(name, value),
      removeItem: (name) => globalThis.localStorage.removeItem(name),
    };
    return storage;
  });
}

/**
 * The crash screen's repair: every save (each account's too) is set aside and
 * its last good copy put back; one without a copy starts fresh. Returns how
 * many saves were touched.
 */
export function repairAllSaves(storage: Storage = globalThis.localStorage): number {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || key.includes(BACKUP_SUFFIX) || key.includes(DAMAGED_SUFFIX)) continue;
    const base = key.split("::")[0];
    if ((STORE_NAMES as readonly string[]).includes(base!)) keys.push(key);
  }
  for (const key of keys) {
    const [base, scope] = key.split("::");
    const backupKey = scope === undefined ? base + BACKUP_SUFFIX : `${base}${BACKUP_SUFFIX}::${scope}`;
    const damagedKey = scope === undefined ? base + DAMAGED_SUFFIX : `${base}${DAMAGED_SUFFIX}::${scope}`;
    const raw = tryGet(storage, key);
    if (raw !== null) trySet(storage, damagedKey, raw);
    const backup = tryGet(storage, backupKey);
    if (backup !== null && backup !== raw && isReadableSnapshot(backup)) trySet(storage, key, backup);
    else tryRemove(storage, key);
  }
  return keys.length;
}
