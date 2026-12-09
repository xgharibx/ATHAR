/**
 * T8: IndexedDB cache for Quran dataset via Dexie.js
 *
 * Persists the parsed QuranDB so subsequent app loads skip the
 * large JSON network fetch + parse step entirely.
 */
import Dexie, { type Table } from "dexie";
import type { QuranDB, QuranPageMap } from "@/data/quranTypes";

interface QuranCache {
  key: string;  // primary key — always "quran"
  data: QuranDB;
  cachedAt: number; // unix ms
  pinnedAt?: number; // user-requested offline download; do not expire by TTL
}

interface PageMapCache {
  key: string; // primary key — always "page_map"
  data: QuranPageMap;
  cachedAt: number;
  pinnedAt?: number;
}

interface PageIndexCache {
  key: string; // primary key — always "page_index"
  // The page index is a Map<number, PageItem[]>, but Dexie/IDB can only
  // // round-trip plain JS values. We store entries as [page, items] pairs and
  // // let the caller reassemble. `schemaVersion` lets us invalidate older
  // // shapes if PageItem changes.
  entries: Array<[number, unknown[]]>;
  cachedAt: number;
  pinnedAt?: number;
  schemaVersion: number;
}

interface ExtrasCache {
  key: string;
  value: unknown;
  cachedAt: number;
}

export type QuranOfflineCacheMeta = {
  cachedAt: number;
  pinnedAt?: number;
  stale: boolean;
};

class NoorQuranDexie extends Dexie {
  quranCache!: Table<QuranCache, string>;
  pageMapCache!: Table<PageMapCache, string>;
  pageIndexCache!: Table<PageIndexCache, string>;
  extrasCache!: Table<ExtrasCache, string>;

  constructor() {
    super("noor-quran-cache-v1");
    this.version(1).stores({
      quranCache: "key",
    });
    this.version(2).stores({
      quranCache: "key",
      pageMapCache: "key",
    });
    this.version(3).stores({
      quranCache: "key",
      pageMapCache: "key",
      extrasCache: "key",
    });
    this.version(4).stores({
      quranCache: "key",
      pageMapCache: "key",
      pageIndexCache: "key",
      extrasCache: "key",
    });
  }
}

let _db: NoorQuranDexie | null = null;

function getDB(): NoorQuranDexie {
  if (!_db) _db = new NoorQuranDexie();
  return _db;
}

const CACHE_KEY = "quran";
// Refresh cached data after 30 days
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export async function idbGetQuran(): Promise<QuranDB | null> {
  try {
    const row = await getDB().quranCache.get(CACHE_KEY);
    if (!row) return null;
    if (!row.pinnedAt && Date.now() - row.cachedAt > MAX_AGE_MS) return null;
    return row.data;
  } catch {
    return null;
  }
}

export async function idbSetQuran(data: QuranDB, options?: { pinned?: boolean }): Promise<void> {
  try {
    const existing = await getDB().quranCache.get(CACHE_KEY).catch(() => undefined);
    const now = Date.now();
    await getDB().quranCache.put({
      key: CACHE_KEY,
      data,
      cachedAt: now,
      pinnedAt: options?.pinned ? now : existing?.pinnedAt,
    });
  } catch {
    // IDB write failure is non-fatal — app still works from memory
  }
}

export async function idbGetQuranMeta(): Promise<QuranOfflineCacheMeta | null> {
  try {
    const row = await getDB().quranCache.get(CACHE_KEY);
    if (!row) return null;
    return {
      cachedAt: row.cachedAt,
      pinnedAt: row.pinnedAt,
      stale: !row.pinnedAt && Date.now() - row.cachedAt > MAX_AGE_MS,
    };
  } catch {
    return null;
  }
}

export async function idbSetQuranPinned(pinned: boolean): Promise<void> {
  try {
    const row = await getDB().quranCache.get(CACHE_KEY);
    if (!row) return;
    await getDB().quranCache.put({ ...row, pinnedAt: pinned ? Date.now() : undefined });
  } catch {
    // ignore
  }
}

const PAGE_MAP_KEY = "page_map";

export async function idbGetPageMap(): Promise<QuranPageMap | null> {
  try {
    const row = await getDB().pageMapCache.get(PAGE_MAP_KEY);
    if (!row) return null;
    if (!row.pinnedAt && Date.now() - row.cachedAt > MAX_AGE_MS) return null;
    return row.data;
  } catch {
    return null;
  }
}

export async function idbSetPageMap(data: QuranPageMap, options?: { pinned?: boolean }): Promise<void> {
  try {
    const existing = await getDB().pageMapCache.get(PAGE_MAP_KEY).catch(() => undefined);
    const now = Date.now();
    await getDB().pageMapCache.put({
      key: PAGE_MAP_KEY,
      data,
      cachedAt: now,
      pinnedAt: options?.pinned ? now : existing?.pinnedAt,
    });
  } catch {
    // IDB write failure is non-fatal
  }
}

export async function idbGetPageMapMeta(): Promise<QuranOfflineCacheMeta | null> {
  try {
    const row = await getDB().pageMapCache.get(PAGE_MAP_KEY);
    if (!row) return null;
    return {
      cachedAt: row.cachedAt,
      pinnedAt: row.pinnedAt,
      stale: !row.pinnedAt && Date.now() - row.cachedAt > MAX_AGE_MS,
    };
  } catch {
    return null;
  }
}

export async function idbSetPageMapPinned(pinned: boolean): Promise<void> {
  try {
    const row = await getDB().pageMapCache.get(PAGE_MAP_KEY);
    if (!row) return;
    await getDB().pageMapCache.put({ ...row, pinnedAt: pinned ? Date.now() : undefined });
  } catch {
    // ignore
  }
}

/* ─── Page-index cache ──────────────────────────────────────────────────────
 * The page index (Map<page, PageItem[]>) is built by walking every ayah in
 * quranDB. For 6236 ayahs that's a big synchronous walk that blocks the main
 * thread on Mushaf's first mount. We persist the finished index in IDB and
 * rehydrate it on subsequent visits (30-day TTL, same as quran + page map).
 * Pinned entries never expire.
 *
 * The shape of `entries` is a [page, PageItem[]] tuple list (Maps don't
 * round-trip through IDB). `schemaVersion` is bumped if `PageItem` changes.
 */
const PAGE_INDEX_KEY = "page_index";
export const PAGE_INDEX_SCHEMA_VERSION = 1;

export async function idbGetPageIndex(): Promise<{ entries: Array<[number, unknown[]]> } | null> {
  try {
    const row = await getDB().pageIndexCache.get(PAGE_INDEX_KEY);
    if (!row) return null;
    if (row.schemaVersion !== PAGE_INDEX_SCHEMA_VERSION) return null;
    if (!row.pinnedAt && Date.now() - row.cachedAt > MAX_AGE_MS) return null;
    return { entries: row.entries };
  } catch {
    return null;
  }
}

export async function idbSetPageIndex(
  entries: Array<[number, unknown[]]>,
  options?: { pinned?: boolean },
): Promise<void> {
  try {
    const existing = await getDB().pageIndexCache.get(PAGE_INDEX_KEY).catch(() => undefined);
    const now = Date.now();
    await getDB().pageIndexCache.put({
      key: PAGE_INDEX_KEY,
      entries,
      cachedAt: now,
      pinnedAt: options?.pinned ? now : existing?.pinnedAt,
      schemaVersion: PAGE_INDEX_SCHEMA_VERSION,
    });
  } catch {
    /* best-effort */
  }
}

export async function idbGetPageIndexMeta(): Promise<QuranOfflineCacheMeta | null> {
  try {
    const row = await getDB().pageIndexCache.get(PAGE_INDEX_KEY);
    if (!row) return null;
    return {
      cachedAt: row.cachedAt,
      pinnedAt: row.pinnedAt,
      stale: !row.pinnedAt && Date.now() - row.cachedAt > MAX_AGE_MS,
    };
  } catch {
    return null;
  }
}

/* ─── Generic key/value cache for translation / tafsir bundles ─────── */

export const QURAN_TRANSLATION_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const QURAN_TRANSLATION_CACHE_EXPIRED_EVENT = "quran-translation-cache-expired";

const QURAN_TRANSLATION_CACHE_PREFIX = "noor_quran_translations_v2:";
const LEGACY_QURAN_TRANSLATION_CACHE_PREFIX = "noor_quran_translations_v1:";
let quranTranslationPruneTimer: ReturnType<typeof setTimeout> | null = null;
let quranTranslationPruneAt = Number.POSITIVE_INFINITY;

function scheduleQuranTranslationPrune(at: number): void {
  if (at >= quranTranslationPruneAt) return;
  if (quranTranslationPruneTimer) clearTimeout(quranTranslationPruneTimer);
  quranTranslationPruneAt = at;
  quranTranslationPruneTimer = setTimeout(() => {
    quranTranslationPruneTimer = null;
    quranTranslationPruneAt = Number.POSITIVE_INFINITY;
    void idbPruneQuranTranslationCache(Date.now(), true);
  }, Math.max(0, at - Date.now()));
}

export function scheduleQuranTranslationCacheExpiry(cachedAt: number): void {
  if (Number.isFinite(cachedAt)) {
    scheduleQuranTranslationPrune(cachedAt + QURAN_TRANSLATION_CACHE_TTL_MS);
  }
}

function announceExpiredQuranTranslation(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(QURAN_TRANSLATION_CACHE_EXPIRED_EVENT));
  }
}

export async function idbGetExtras<T>(key: string): Promise<T | null> {
  try {
    const row = await getDB().extrasCache.get(key);
    return (row?.value as T) ?? null;
  } catch {
    return null;
  }
}

export type QuranExtrasCacheRow = { key: string; value: unknown; cachedAt: number };

export async function idbGetExtrasByPrefix(prefix: string): Promise<QuranExtrasCacheRow[]> {
  try {
    return await getDB().extrasCache.where("key").startsWith(prefix).toArray();
  } catch {
    return [];
  }
}

export async function idbDeleteExtras(keys: string | ReadonlyArray<string>): Promise<void> {
  try {
    await getDB().extrasCache.bulkDelete(typeof keys === "string" ? [keys] : [...keys]);
  } catch {
    /* best-effort */
  }
}

/** Remove old provider text and schedule exact expiry for the remaining cache. */
export async function idbPruneQuranTranslationCache(now = Date.now(), notifyOnExpiry = false): Promise<number> {
  const rows = await idbGetExtrasByPrefix("noor_quran_translations_");
  const expiredKeys: string[] = [];
  let expiredCurrentTranslation = false;
  let nextExpiry = Number.POSITIVE_INFINITY;

  for (const row of rows) {
    if (row.key.startsWith(LEGACY_QURAN_TRANSLATION_CACHE_PREFIX)) {
      // The previous whole-book cache is not used by the chapter loader.
      expiredKeys.push(row.key);
      continue;
    }
    if (!row.key.startsWith(QURAN_TRANSLATION_CACHE_PREFIX)) continue;
    const age = now - row.cachedAt;
    if (!Number.isFinite(row.cachedAt) || age < 0 || age >= QURAN_TRANSLATION_CACHE_TTL_MS) {
      expiredKeys.push(row.key);
      expiredCurrentTranslation = true;
      continue;
    }
    nextExpiry = Math.min(nextExpiry, row.cachedAt + QURAN_TRANSLATION_CACHE_TTL_MS);
  }

  if (quranTranslationPruneTimer) clearTimeout(quranTranslationPruneTimer);
  quranTranslationPruneTimer = null;
  quranTranslationPruneAt = Number.POSITIVE_INFINITY;
  if (expiredKeys.length) await idbDeleteExtras(expiredKeys);
  if (Number.isFinite(nextExpiry)) scheduleQuranTranslationPrune(nextExpiry);
  if (expiredCurrentTranslation || notifyOnExpiry) announceExpiredQuranTranslation();
  return expiredKeys.length;
}

export async function idbSetExtras<T>(key: string, value: T, cachedAt = Date.now()): Promise<void> {
  try {
    await getDB().extrasCache.put({ key, value: value as unknown, cachedAt });
    const age = Date.now() - cachedAt;
    if (key.startsWith(QURAN_TRANSLATION_CACHE_PREFIX) && age >= 0 && age < QURAN_TRANSLATION_CACHE_TTL_MS) {
      scheduleQuranTranslationCacheExpiry(cachedAt);
    }
  } catch {
    /* best-effort */
  }
}

/**
 * The Quran text, page map and page index an earlier version kept here: the
 * app now reads the one Quran text it ships (Tanzil's), so they are dropped
 * to give the space back. Best-effort; runs once per launch at most.
 */
let legacyDropped = false;
export async function idbDropLegacyQuran(): Promise<void> {
  if (legacyDropped) return;
  legacyDropped = true;
  try {
    const db = getDB();
    await Promise.all([db.quranCache.clear(), db.pageMapCache.clear(), db.pageIndexCache.clear()]);
  } catch {
    /* best-effort */
  }
}
