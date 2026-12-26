/**
 * Athar cloud sync — pure merge logic.
 *
 * This file decides what happens when the same account has been used on two
 * devices. It is deliberately free of Supabase, React and I/O so the rules can
 * be tested exhaustively: a bug here silently destroys someone's years of
 * adhkar progress, which is the worst failure this app can have.
 *
 * ## The rule that matters most
 *
 * **Sync must never lose data the user can see.** A naive "last write wins"
 * would do exactly that: read 10 ayahs on the phone, open the tablet, and the
 * tablet's older snapshot overwrites the phone. So instead every field is
 * merged with a THREE-WAY merge against `base` — the snapshot this device last
 * successfully exchanged with the server.
 *
 *   local === remote            → agreed, nothing to decide
 *   base === local              → only the other device moved  → take remote
 *   base === remote             → only this device moved       → take local
 *   both moved (real conflict)  → resolve by type (max for counters, union for
 *                                 sets, newer-writer for plain settings)
 *
 * The base is what lets deletion work. Without it, "un-favourite on the phone"
 * looks identical to "the tablet hasn't heard about this favourite yet", and a
 * union-merge would resurrect the favourite forever. With it, a key that was in
 * base and is now gone on one side is a genuine delete and stays deleted.
 *
 * On a device with no base (first sign-in) the rules degrade to a pure union /
 * max, which is exactly the desired behaviour: an empty or partial cloud can
 * never wipe existing local data.
 */

import { createDhikrItemId } from "@/lib/dhikrItemIdentity";
import { pickRow, type Travel } from "@/hifz2/rows";

export const SYNC_KINDS = [
  "progress",
  "favorites",
  "bookmarks",
  "reminders",
  "quran",
  "settings",
] as const;

export type SyncKind = (typeof SYNC_KINDS)[number];

export type SyncBlob = Record<string, unknown>;
export type SyncBuckets = Record<SyncKind, SyncBlob>;

/**
 * Which document each exported field belongs to. Splitting the state means a
 * settings change doesn't have to rewrite the (much larger) progress blob, and
 * a conflict in one area can't disturb another.
 *
 * Anything NOT listed here falls into `settings`. That default is deliberate:
 * when someone later adds a field to `exportState()` and forgets this map, the
 * field still syncs (in the catch-all bucket) instead of silently never
 * syncing — a bug that would be invisible until a user lost data.
 */
const DEFAULT_KIND: SyncKind = "settings";

const FIELD_KIND: Record<string, SyncKind> = {
  // — progress —
  progress: "progress",
  migratedDhikrStateKeys: "progress",
  activity: "progress",
  quickTasbeeh: "progress",
  tasbeehLifetime: "progress",
  tasbeehDailyLog: "progress",
  tasbeehDayTotals: "progress",
  shortsSeen: "progress",
  shortsHiddenChannels: "progress",
  shortsChannelStats: "progress",
  shortsTopicAffinity: "progress",
  qadaaOwed: "progress",
  qadaaDone: "progress",
  qadaaDayTotals: "progress",
  qadaaDayKinds: "progress",
  qadaaSettings: "progress",
  muhasabaLog: "progress",
  muhasabaGender: "settings",
  muhasabaHidden: "settings",
  wirdItems: "progress",
  wirdLog: "progress",
  tasbeehStreak: "progress",
  tasbeehStreakBest: "progress",
  tasbeehLastActiveDate: "progress",
  tasbeehDailyGoal: "progress",
  tasbeehGoalCelebratedDate: "progress",
  asmaHusnaCounts: "progress",
  prayerLog: "progress",
  sectionCompletions: "progress",
  dailyChecklist: "progress",
  dailyBetterStepDone: "progress",
  dailyWirdDone: "progress",
  dailyWirdStartISO: "progress",
  khatmaStartISO: "progress",
  khatmaDays: "progress",
  khatmaScheduleVersion: "progress",
  khatmaDone: "progress",
  sebhaSessions: "progress",
  sebhaCustom: "progress",
  sebhaCustomList: "progress",
  videoLibraryProgress: "progress",
  videoLibraryLastVideoId: "progress",
  lastDailyResetISO: "progress",
  lastCivilResetISO: "progress",
  lastIbadahResetISO: "progress",
  lastKnownFajrTime: "progress",
  weeklyReportSentISO: "progress",

  // — favorites —
  favorites: "favorites",
  libraryFavorites: "favorites",
  videoLibraryBookmarks: "favorites",
  favoriteCities: "favorites",
  // «الحفظ والتسميع»: some thousand lines for whoever holds much of the Quran.
  // It lies with what changes least, not with the settings: that document is
  // sent anew at every page read.
  hifz2: "favorites",

  // — bookmarks (Quran + hadith reading position and annotations) —
  quranBookmarks: "bookmarks",
  hadithBookmarks: "bookmarks",
  hadithProgress: "bookmarks",
  hadithNotes: "bookmarks",
  hadithMemoCards: "bookmarks",

  // — reminders —
  reminders: "reminders",
  customReminders: "reminders",

  // — quran —
  quranLastRead: "quran",
  quranLastReadDate: "quran",
  quranNotes: "quran",
  quranHighlights: "quran",
  quranReadingHistory: "quran",
  quranStreak: "quran",
  quranDailyAyahs: "quran",
  reviewedPagesToday: "quran",

  // — settings — (plus every unlisted field, see DEFAULT_KIND)
  prefs: "settings",
  onboardingDone: "settings",
  sectionItemOrder: "settings",
  customPacks: "settings",
  leaderboardIdentity: "settings",
  dataPacks: "settings",
};

/**
 * How each field resolves a genuine two-sided conflict.
 *
 *  counter    Record<string, number>            — larger wins (monotonic)
 *  counter2   Record<string, Record<_, number>> — nested counter
 *  flags      Record<string, boolean>           — true wins
 *  flags2     Record<string, Record<_, boolean>>
 *  map        Record<string, anything>          — per key, newer writer wins
 *  strListMap Record<string, string[]>          — per key, union
 *  listById   object[] keyed by `id`            — union by identity
 *  strList    string[]                          — union
 *  maxNum     number                            — larger wins
 *  hifz       lines of «الحفظ والتسميع»          — per line, by what it says (hifz2/rows.ts)
 *  scalar     anything else                     — newer writer wins
 */
type Rule =
  | "counter"
  | "counter2"
  | "additiveCounter"
  | "additiveCounter2"
  | "flags"
  | "flags2"
  | "map"
  | "strListMap"
  | "listById"
  | "strList"
  | "maxNum"
  | "identity"
  | "packs"
  | "customPacks"
  | "hifz"
  | "scalar";

const FIELD_RULE: Record<string, Rule> = {
  // These values count independent user actions, so concurrent increases from
  // a shared base must add their deltas instead of silently keeping only max.
  progress: "additiveCounter",
  activity: "additiveCounter",
  quickTasbeeh: "additiveCounter",
  tasbeehLifetime: "additiveCounter",
  asmaHusnaCounts: "additiveCounter",
  quranDailyAyahs: "additiveCounter",
  tasbeehDailyLog: "additiveCounter2",
  tasbeehDayTotals: "additiveCounter",
  // Positions and timestamps are absolute values; the furthest/latest wins.
  quranReadingHistory: "counter",
  hadithProgress: "counter",
  // Watched-at timestamps: the later one wins, so history merges across devices.
  shortsSeen: "counter",
  // Hiding a channel is a deliberate act; unhiding it is too, so this needs the
  // three-way merge that can express a removal rather than a union that cannot.
  shortsHiddenChannels: "flags",
  // Per-channel play/finish/skip totals, nested one level deep. On a genuine
  // two-device conflict this keeps the larger of each total rather than summing
  // them, so counts can lag reality slightly — which is fine here and nowhere
  // else in this file: these numbers are only ever read as a ratio to nudge
  // ranking, never shown to anyone or scored against.
  shortsChannelStats: "counter2",
  // Topic weights are signed and clamped, and "later wins" is the honest rule:
  // summing them across devices would double-count the same taste.
  shortsTopicAffinity: "map",

  // Qadaa. `done` and the per-day tally count real acts of worship, so two
  // devices that each make up three prayers from the same starting point have
  // made up six - they add, exactly like the tasbeeh counters. `owed` is the
  // person's own statement of their debt and `settings` are choices; for those
  // the latest edit wins, per key.
  qadaaDone: "additiveCounter",
  qadaaDayTotals: "additiveCounter",
  qadaaDayKinds: "additiveCounter",
  qadaaOwed: "map",
  qadaaSettings: "map",

  // Muhasaba entries are a person's own statement for a day (latest edit wins per
  // entry); wird counts are acts that add across devices, like tasbeeh.
  muhasabaLog: "map",
  muhasabaHidden: "map",
  wirdItems: "map",
  wirdLog: "additiveCounter",

  favorites: "flags",
  migratedDhikrStateKeys: "flags",
  libraryFavorites: "flags",
  videoLibraryBookmarks: "flags",
  quranBookmarks: "flags",
  hadithBookmarks: "flags",
  dailyWirdDone: "flags",
  dailyBetterStepDone: "flags",
  khatmaDone: "flags",
  prayerLog: "flags2",
  dailyChecklist: "flags2",

  quranNotes: "map",
  quranHighlights: "map",
  hadithNotes: "map",
  hadithMemoCards: "map",
  videoLibraryProgress: "map",
  sectionItemOrder: "map",
  sectionCompletions: "strListMap",

  sebhaSessions: "listById",
  sebhaCustomList: "listById",
  customPacks: "customPacks",
  customReminders: "listById",
  favoriteCities: "listById",

  reviewedPagesToday: "strList",

  quranStreak: "maxNum",
  tasbeehStreak: "maxNum",
  tasbeehStreakBest: "maxNum",

  leaderboardIdentity: "identity",
  dataPacks: "packs",
  hifz2: "hifz",
};

/** Which bucket a field belongs to (exported for tests and diagnostics). */
export function kindForField(field: string): SyncKind {
  return FIELD_KIND[field] ?? DEFAULT_KIND;
}

/** Split a flat export blob into the six documents stored server-side. */
export function bucketize(blob: SyncBlob | null | undefined): SyncBuckets {
  const out = emptyBuckets();
  if (!blob) return out;
  for (const [field, value] of Object.entries(blob)) {
    if (value === undefined) continue;
    out[kindForField(field)][field] = value;
  }
  return out;
}

/** Recombine documents into a flat blob `importState()` can consume. */
export function debucketize(buckets: Partial<SyncBuckets> | null | undefined): SyncBlob {
  const out: SyncBlob = {};
  if (!buckets) return out;
  for (const kind of SYNC_KINDS) {
    const doc = buckets[kind];
    if (!doc) continue;
    for (const [field, value] of Object.entries(doc)) {
      if (value !== undefined) out[field] = value;
    }
  }
  return out;
}

export function emptyBuckets(): SyncBuckets {
  return {
    progress: {},
    favorites: {},
    bookmarks: {},
    reminders: {},
    quran: {},
    settings: {},
  };
}

// ————————————————————————————————————————————————————————————————
// merge primitives
// ————————————————————————————————————————————————————————————————

/** Order-insensitive structural equality, good enough for JSON state. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return false;
  if (typeof a !== "object" || typeof b !== "object") return false;
  return stable(a) === stable(b);
}

function stable(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  // Undefined object members do not survive the JSON round-trip to Supabase.
  const keys = Object.keys(v as object)
    .filter((key) => (v as Record<string, unknown>)[key] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stable((v as SyncBlob)[k])}`).join(",")}}`;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function rec(v: unknown): Record<string, unknown> {
  return isRecord(v) ? v : {};
}

/**
 * Walk the union of keys across the three sides, honouring deletions.
 *
 * Returns "drop" when a base key is absent on one side and the retained value
 * is unchanged from the base. If the retained value changed, that edit is
 * independent user data and survives the concurrent deletion.
 */
function keyDecision(
  key: string,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
  base: Record<string, unknown> | null,
): "drop" | "keep" {
  if (!base || !(key in base)) return "keep";
  const inL = key in local;
  const inR = key in remote;
  if (inL && inR) return "keep";
  if (!inL && !inR) return "drop";
  const retained = inL ? local[key] : remote[key];
  return sameJson(retained, base[key]) ? "drop" : "keep";
}

function unionKeys(...objs: Array<Record<string, unknown>>): string[] {
  const seen = new Set<string>();
  for (const o of objs) for (const k of Object.keys(o)) seen.add(k);
  return [...seen];
}

/** The three-way core, parameterised by how a real conflict resolves. */
function threeWay<T>(
  local: T,
  remote: T,
  base: T | undefined,
  hasBase: boolean,
  onConflict: (l: T, r: T) => T,
): T {
  if (sameJson(local, remote)) return local;
  if (hasBase && sameJson(base, local)) return remote; // only the other side moved
  if (hasBase && sameJson(base, remote)) return local; // only this side moved
  return onConflict(local, remote);
}

function toNum(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function mergeIndependentCounter(local: number, remote: number, base: number | undefined): number {
  if (base === undefined) return Math.max(local, remote);
  if (local === base) return remote;
  if (remote === base) return local;

  // Only sum monotonic increments. A reset or correction below the base uses
  // max-wins so a stale count cannot turn a reset into a negative delta.
  if (local >= base && remote >= base) {
    const merged = local + remote - base;
    if (Number.isFinite(merged)) return merged;
  }
  return Math.max(local, remote);
}

function mergeCounters(
  local: unknown,
  remote: unknown,
  base: unknown,
  hasBase: boolean,
  additive = false,
): Record<string, number> {
  const L = rec(local);
  const R = rec(remote);
  const B = hasBase ? rec(base) : null;
  const out: Record<string, number> = {};
  for (const k of unionKeys(L, R)) {
    if (keyDecision(k, L, R, B) === "drop") continue;
    const bv = B && k in B ? toNum(B[k]) : undefined;
    const localValue = toNum(L[k]);
    const remoteValue = toNum(R[k]);
    out[k] = additive
      ? mergeIndependentCounter(localValue, remoteValue, bv)
      : threeWay(localValue, remoteValue, bv, bv !== undefined, (a, b) => Math.max(a, b));
  }
  return out;
}

function mergeFlags(
  local: unknown,
  remote: unknown,
  base: unknown,
  hasBase: boolean,
): Record<string, boolean> {
  const L = rec(local);
  const R = rec(remote);
  const B = hasBase ? rec(base) : null;
  const out: Record<string, boolean> = {};
  for (const k of unionKeys(L, R)) {
    if (keyDecision(k, L, R, B) === "drop") continue;
    const bv = B && k in B ? Boolean(B[k]) : undefined;
    // Conflict = one side set it and the other cleared it with no shared base.
    // `true` wins, because losing a favourite is worse than an extra one the
    // user can remove again in one tap.
    out[k] = threeWay(Boolean(L[k]), Boolean(R[k]), bv, bv !== undefined, (a, b) => a || b);
  }
  return out;
}

function mergeNested(
  local: unknown,
  remote: unknown,
  base: unknown,
  hasBase: boolean,
  inner: (l: unknown, r: unknown, b: unknown, hb: boolean) => unknown,
): Record<string, unknown> {
  const L = rec(local);
  const R = rec(remote);
  const B = hasBase ? rec(base) : null;
  const out: Record<string, unknown> = {};
  for (const k of unionKeys(L, R)) {
    if (keyDecision(k, L, R, B) === "drop") continue;
    const hb = Boolean(B && k in B);
    out[k] = inner(L[k], R[k], B?.[k], hb);
  }
  return out;
}

/** Per-key last-writer-wins for maps of opaque values (notes, highlights…). */
function mergeMap(
  local: unknown,
  remote: unknown,
  base: unknown,
  hasBase: boolean,
  remoteNewer: boolean,
): Record<string, unknown> {
  const L = rec(local);
  const R = rec(remote);
  const B = hasBase ? rec(base) : null;
  const out: Record<string, unknown> = {};
  for (const k of unionKeys(L, R)) {
    if (keyDecision(k, L, R, B) === "drop") continue;
    if (!(k in L)) { out[k] = R[k]; continue; }
    if (!(k in R)) { out[k] = L[k]; continue; }
    const hb = Boolean(B && k in B);
    out[k] = threeWay(L[k], R[k], B?.[k], hb, (a, b) => (remoteNewer ? b : a));
  }
  return out;
}

function asStrings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function mergeStrList(local: unknown, remote: unknown, base: unknown, hasBase: boolean): string[] {
  const L = asStrings(local);
  const R = asStrings(remote);
  const B = hasBase ? new Set(asStrings(base)) : null;
  const ls = new Set(L);
  const rs = new Set(R);
  const out: string[] = [];
  for (const v of [...L, ...R]) {
    if (out.includes(v)) continue;
    if (B?.has(v) && !(ls.has(v) && rs.has(v))) continue; // deleted on one side
    out.push(v);
  }
  return out;
}

/** Identity for list items: an explicit `id`, else the item's own shape. */
function identityOf(item: unknown): string {
  if (isRecord(item) && typeof item.id === "string" && item.id) return item.id;
  return stable(item);
}

/** Newest timestamp we can find on a list item, for conflict resolution. */
function stampOf(item: unknown): number {
  if (!isRecord(item)) return 0;
  for (const field of ["updatedAt", "createdAt", "at", "date"]) {
    const v = item[field];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string") {
      const t = Date.parse(v);
      if (!Number.isNaN(t)) return t;
    }
  }
  return 0;
}

function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function mergePackAfterDeletion(
  retained: Record<string, unknown>,
  basePack: Record<string, unknown>,
  retainedIsLocal: boolean,
  remoteNewer: boolean,
): Record<string, unknown> {
  if (!("sections" in retained) && !("sections" in basePack)) return retained;
  const sections = asList(retained.sections);
  return {
    ...retained,
    sections: retainedIsLocal
      ? mergeSections(sections, [], basePack.sections, remoteNewer)
      : mergeSections([], sections, basePack.sections, remoteNewer),
  };
}

function mergeSectionAfterDeletion(
  retained: Record<string, unknown>,
  baseSection: Record<string, unknown>,
  retainedIsLocal: boolean,
  remoteNewer: boolean,
): Record<string, unknown> {
  if (!("content" in retained) && !("content" in baseSection)) return retained;
  const content = asList(retained.content);
  return {
    ...retained,
    content: retainedIsLocal
      ? mergeItems(content, [], baseSection.content, remoteNewer)
      : mergeItems([], content, baseSection.content, remoteNewer),
  };
}

/**
 * Merge the user's custom adhkar packs.
 *
 * A plain list-by-id merge is not enough here. Both phones almost always have a
 * pack with the SAME id — `my_adhkar_pack` — because that's where every dhikr
 * the user writes goes. Picking one side would silently delete whatever the
 * other phone's أذكاري contained, which is the worst outcome in this app.
 *
 * So packs merge by packId, sections merge by section id, and the adhkar inside
 * a section are UNIONED by their text. Adding a dhikr on either phone can then
 * only ever add.
 */
function mergePacks(local: unknown, remote: unknown, base: unknown, remoteNewer: boolean): unknown {
  const L = asList(local);
  const R = asList(remote);
  if (L.length === 0 && R.length === 0) return L;

  const packId = (p: unknown) => (isRecord(p) && typeof p.packId === "string" ? p.packId : stable(p));
  const index = (arr: unknown[]) => {
    const m = new Map<string, Record<string, unknown>>();
    for (const p of arr) if (isRecord(p)) m.set(packId(p), p);
    return m;
  };
  const lm = index(L);
  const rm = index(R);
  const bm = base === undefined || base === null ? null : index(asList(base));

  const out: unknown[] = [];
  for (const id of [...lm.keys(), ...rm.keys()]) {
    if (out.some((p) => packId(p) === id)) continue;
    const a = lm.get(id);
    const b = rm.get(id);
    if (!a) {
      if (!b) continue;
      const basePack = bm?.get(id);
      if (!basePack) { out.push(b); continue; }
      if (sameJson(b, basePack)) continue;
      out.push(mergePackAfterDeletion(b, basePack, false, remoteNewer));
      continue;
    }
    if (!b) {
      const basePack = bm?.get(id);
      if (!basePack) { out.push(a); continue; }
      if (sameJson(a, basePack)) continue;
      out.push(mergePackAfterDeletion(a, basePack, true, remoteNewer));
      continue;
    }
    out.push({
      ...b,
      ...a,
      sections: mergeSections(asList(a.sections), asList(b.sections), bm?.get(id)?.sections, remoteNewer),
    });
  }
  return out;
}

/** Merge store-backed custom adhkar by pack, then by each stable item ID. */
function mergeCustomPacks(local: unknown, remote: unknown, base: unknown, remoteNewer: boolean): unknown[] {
  const L = asList(local);
  const R = asList(remote);
  const B = asList(base);
  const idOf = (value: unknown) => isRecord(value) && typeof value.id === "string" ? value.id : stable(value);
  const index = (values: unknown[]) => new Map(values.filter(isRecord).map((value) => [idOf(value), value]));
  const lm = index(L);
  const rm = index(R);
  const bm = base === undefined || base === null ? null : index(B);
  const out: unknown[] = [];

  for (const id of [...lm.keys(), ...rm.keys()]) {
    if (out.some((pack) => idOf(pack) === id)) continue;
    const a = lm.get(id);
    const b = rm.get(id);
    const basePack = bm?.get(id);
    if (!a && b) {
      if (!basePack) { out.push(b); continue; }
      if (sameJson(b, basePack)) continue;
      out.push({
        ...b,
        items: mergeListById([], asList(b.items), basePack.items, true, remoteNewer),
      });
      continue;
    }
    if (a && !b) {
      if (!basePack) { out.push(a); continue; }
      if (sameJson(a, basePack)) continue;
      out.push({
        ...a,
        items: mergeListById(asList(a.items), [], basePack.items, true, remoteNewer),
      });
      continue;
    }
    if (!a || !b) continue;

    const hasBase = Boolean(basePack);
    out.push({
      ...b,
      ...a,
      title: threeWay(a.title, b.title, basePack?.title, hasBase, (x, y) => remoteNewer ? y : x),
      items: mergeListById(asList(a.items), asList(b.items), basePack?.items, hasBase, remoteNewer),
    });
  }
  return out;
}

function hasStableAdhkarItemIds(blob: SyncBlob | null | undefined): boolean {
  if (!blob) return false;
  const customPacks = asList(blob.customPacks);
  for (const pack of customPacks) {
    if (isRecord(pack) && asList(pack.items).some((item) => isRecord(item) && typeof item.id === "string")) return true;
  }
  const dataPacks = asList(blob.dataPacks);
  for (const pack of dataPacks) {
    if (!isRecord(pack)) continue;
    for (const section of asList(pack.sections)) {
      if (isRecord(section) && asList(section.content).some((item) => isRecord(item) && typeof item.id === "string")) return true;
    }
  }
  return false;
}

function normalizeLegacyAdhkarItemIds(blob: SyncBlob, references: SyncBlob[] = []): SyncBlob {
  const normalizeItems = (items: unknown[], scope: string, referenceItemGroups: unknown[][]) => {
    const usedIds = new Set<string>();
    const referenceItems = referenceItemGroups.flat();
    return items.map((rawItem, index) => {
      if (!isRecord(rawItem) || typeof rawItem.text !== "string") return rawItem;
      if (typeof rawItem.id === "string" && rawItem.id) {
        usedIds.add(rawItem.id);
        return rawItem;
      }
      const matchingId = referenceItems.find((candidate) =>
        isRecord(candidate) && candidate.text === rawItem.text &&
        typeof candidate.id === "string" && candidate.id && !usedIds.has(candidate.id),
      );
      const id = isRecord(matchingId) && typeof matchingId.id === "string"
        ? matchingId.id
        : createDhikrItemId(scope, index, rawItem.text);
      usedIds.add(id);
      return { ...rawItem, id };
    });
  };
  const normalized: SyncBlob = { ...blob };
  if ("customPacks" in blob) normalized.customPacks = asList(blob.customPacks).map((rawPack) => {
    if (!isRecord(rawPack) || typeof rawPack.id !== "string") return rawPack;
    const referenceItemGroups = references.flatMap((reference) => asList(reference.customPacks)
      .filter((candidate) => isRecord(candidate) && candidate.id === rawPack.id)
      .map((candidate) => isRecord(candidate) ? asList(candidate.items) : []));
    return {
      ...rawPack,
      items: normalizeItems(asList(rawPack.items), `${rawPack.id}/custom`, referenceItemGroups),
    };
  });
  if ("dataPacks" in blob) normalized.dataPacks = asList(blob.dataPacks).map((rawPack) => {
    if (!isRecord(rawPack) || typeof rawPack.packId !== "string") return rawPack;
    return {
      ...rawPack,
      sections: asList(rawPack.sections).map((rawSection) => {
        if (!isRecord(rawSection) || typeof rawSection.id !== "string") return rawSection;
        const referenceItemGroups = references.flatMap((reference) => asList(reference.dataPacks)
          .filter((candidate) => isRecord(candidate) && candidate.packId === rawPack.packId)
          .flatMap((candidate) => isRecord(candidate)
            ? asList(candidate.sections)
              .filter((section) => isRecord(section) && section.id === rawSection.id)
              .map((section) => isRecord(section) ? asList(section.content) : [])
            : []));
        return {
          ...rawSection,
          content: normalizeItems(asList(rawSection.content), `${rawPack.packId}/${rawSection.id}`, referenceItemGroups),
        };
      }),
    };
  });
  return normalized;
}

function mergeSections(local: unknown[], remote: unknown[], base: unknown, remoteNewer: boolean): unknown[] {
  const secId = (s: unknown) => (isRecord(s) && typeof s.id === "string" ? s.id : stable(s));
  const rm = new Map<string, Record<string, unknown>>();
  for (const s of remote) if (isRecord(s)) rm.set(secId(s), s);
  const bm = base === undefined || base === null ? null : new Map<string, Record<string, unknown>>(
    asList(base).filter(isRecord).map((s) => [secId(s), s] as [string, Record<string, unknown>]),
  );

  const out: unknown[] = [];
  const seen = new Set<string>();
  for (const s of local) {
    if (!isRecord(s)) continue;
    const id = secId(s);
    seen.add(id);
    const other = rm.get(id);
    if (!other) {
      const baseSection = bm?.get(id);
      if (!baseSection) { out.push(s); continue; }
      if (sameJson(s, baseSection)) continue; // unchanged copy; deleted on the other device
      out.push(mergeSectionAfterDeletion(s, baseSection, true, remoteNewer));
      continue;
    }
    out.push({
      ...other,
      ...s,
      content: mergeItems(asList(s.content), asList(other.content), bm?.get(id)?.content, remoteNewer),
    });
  }
  for (const s of remote) {
    if (!isRecord(s)) continue;
    const id = secId(s);
    if (seen.has(id)) continue;
    const baseSection = bm?.get(id);
    if (!baseSection) { out.push(s); continue; }
    if (sameJson(s, baseSection)) continue; // unchanged copy; deleted locally
    out.push(mergeSectionAfterDeletion(s, baseSection, false, remoteNewer));
  }
  return out;
}

/**
 * Merge the adhkar inside one section, keyed by text — the only stable identity
 * a hand-written dhikr has.
 *
 * Three-way, not a plain union. An earlier version unioned unconditionally on
 * the theory that a dhikr the user wrote must never be removed by a merge. That
 * was wrong in the one direction that matters: deleting a dhikr on one phone
 * left it present on the other, so every sync faithfully restored it and the
 * user could never get rid of it. `base` is what distinguishes "the other
 * device has not heard about this yet" from "the user deleted it".
 */
function mergeItems(
  local: unknown[],
  remote: unknown[],
  base: unknown,
  remoteNewer: boolean,
): unknown[] {
  const keyOf = (i: unknown) =>
    isRecord(i) && typeof i.id === "string" && i.id
      ? `id:${i.id}`
      : isRecord(i) && typeof i.text === "string" ? `text:${i.text.trim()}` : stable(i);
  const index = (arr: unknown[]) => {
    const m = new Map<string, unknown>();
    for (const i of arr) m.set(keyOf(i), i);
    return m;
  };
  const lm = index(local);
  const rm = index(remote);
  const bm = base === undefined || base === null ? null : index(asList(base));

  const out: unknown[] = [];
  const seen = new Set<string>();
  for (const item of [...local, ...remote]) {
    const k = keyOf(item);
    if (seen.has(k)) continue;
    seen.add(k);

    const inL = lm.has(k);
    const inR = rm.has(k);
    // A missing base item is deleted only if its retained copy is unchanged.
    if (bm?.has(k) && !(inL && inR)) {
      const retained = inL ? lm.get(k) : rm.get(k);
      if (sameJson(retained, bm.get(k))) continue;
      out.push(retained);
      continue;
    }
    if (!inL) { out.push(rm.get(k)); continue; }
    if (!inR) { out.push(lm.get(k)); continue; }

    // Same dhikr on both sides. The text matches by definition here, so any
    // difference is an edit to the count or the benefit — and those must
    // propagate too. Keeping the first occurrence (always local) silently
    // reverted the other device's edit.
    const a = lm.get(k);
    const c = rm.get(k);
    out.push(threeWay(a, c, bm?.get(k), Boolean(bm?.has(k)), (x, y) => (remoteNewer ? y : x)));
  }
  return out;
}

/**
 * Pick which leaderboard identity an account keeps when two devices each
 * brought their own.
 *
 * Whichever joined earlier wins. Cloud-always-wins would be simpler, but it
 * would hand the account to whichever device happened to sign in first and
 * throw away the longer-standing rank — the exact thing the user notices. The
 * oldest identity is the one most likely to carry real history, and picking by
 * `joinedAt` is symmetric, so both devices independently reach the same answer
 * and converge on the next sync instead of fighting.
 */
function mergeIdentity(local: unknown, remote: unknown): unknown {
  const usable = (v: unknown) =>
    isRecord(v) && typeof v.id === "string" && v.id && v.id !== "anon_fallback" &&
    typeof v.secret === "string" && v.secret && v.secret !== "fallback_secret";
  if (!usable(local)) return usable(remote) ? remote : null;
  if (!usable(remote)) return local;

  // Same ID with two secrets is a stale credential, not two leaderboard
  // identities. The account's synced copy is the common value all devices can
  // converge on; adopt it so the leaderboard client can repair its local key.
  if ((local as Record<string, unknown>).id === (remote as Record<string, unknown>).id &&
      (local as Record<string, unknown>).secret !== (remote as Record<string, unknown>).secret) {
    return remote;
  }

  const joined = (v: unknown) => {
    const raw = (v as Record<string, unknown>).joinedAt;
    const t = typeof raw === "string" ? Date.parse(raw) : NaN;
    return Number.isNaN(t) ? Infinity : t;
  };
  const lt = joined(local);
  const rt = joined(remote);
  if (lt !== rt) return lt < rt ? local : remote;
  // Same join date (or neither has one): break the tie on the id so both
  // devices agree rather than each keeping its own forever.
  const li = String((local as Record<string, unknown>).id);
  const ri = String((remote as Record<string, unknown>).id);
  return li <= ri ? local : remote;
}

/**
 * «الحفظ والتسميع», line by line. Where both devices changed the same line, the
 * line itself says which stands (what was recited last); for words and choices
 * of the person the newer writer does. A line that is missing was taken away
 * only if the three speak of the same beginning (`born`): a device that lost
 * its database starts anew, and that is no request to delete everything.
 */
function mergeHifz(local: unknown, remote: unknown, base: unknown, hasBase: boolean, remoteNewer: boolean): unknown {
  const usable = (v: unknown): v is Travel => isRecord(v) && typeof v.born === "number" && isRecord(v.rows);
  if (!usable(local)) return usable(remote) ? remote : local;
  if (!usable(remote)) return local;
  const B = hasBase && usable(base) && base.born === local.born && base.born === remote.born ? base.rows : null;
  const rows: Record<string, unknown> = {};
  for (const k of unionKeys(local.rows, remote.rows)) {
    if (keyDecision(k, local.rows, remote.rows, B) === "drop") continue;
    if (!(k in local.rows)) { rows[k] = remote.rows[k]; continue; }
    if (!(k in remote.rows)) { rows[k] = local.rows[k]; continue; }
    const hb = Boolean(B && k in B);
    rows[k] = threeWay<unknown>(local.rows[k], remote.rows[k], B?.[k], hb, (a, b) =>
      (typeof a === "string" && typeof b === "string" ? pickRow(k, a, b) : null) ?? (remoteNewer ? b : a));
  }
  return { born: Math.min(local.born, remote.born), rows };
}

function mergeListById(
  local: unknown,
  remote: unknown,
  base: unknown,
  hasBase: boolean,
  remoteNewer: boolean,
): unknown[] {
  const L = asList(local);
  const R = asList(remote);
  const index = (arr: unknown[]) => {
    const m = new Map<string, unknown>();
    for (const it of arr) m.set(identityOf(it), it);
    return m;
  };
  const lm = index(L);
  const rm = index(R);
  const bm = hasBase ? index(asList(base)) : null;

  const out: unknown[] = [];
  const emitted = new Set<string>();
  // Local order first so the user's own arrangement is preserved, then any
  // items only the other device knows about.
  for (const it of [...L, ...R]) {
    const id = identityOf(it);
    if (emitted.has(id)) continue;
    const inL = lm.has(id);
    const inR = rm.has(id);
    if (bm?.has(id) && !(inL && inR)) {
      const retained = inL ? lm.get(id) : rm.get(id);
      if (sameJson(retained, bm.get(id))) continue; // unchanged copy; deleted on one side
      emitted.add(id);
      out.push(retained);
      continue;
    }
    emitted.add(id);
    if (inL && inR) {
      const a = lm.get(id);
      const b = rm.get(id);
      if (sameJson(a, b)) { out.push(a); continue; }
      const bv = bm?.get(id);
      if (bm?.has(id) && sameJson(bv, a)) { out.push(b); continue; }
      if (bm?.has(id) && sameJson(bv, b)) { out.push(a); continue; }
      const sa = stampOf(a);
      const sb = stampOf(b);
      out.push(sa === sb ? (remoteNewer ? b : a) : sa > sb ? a : b);
    } else {
      out.push(inL ? lm.get(id) : rm.get(id));
    }
  }
  return out;
}

// ————————————————————————————————————————————————————————————————
// document merge
// ————————————————————————————————————————————————————————————————

export type MergeOptions = {
  /** Server row changed since this device's common base. Only consulted for
   *  genuine two-sided conflicts on plain settings-style values. */
  remoteNewer: boolean;
  /** The snapshot last exchanged with the server, or null on first sign-in.
   *  Without it the merge falls back to union/max and can never delete. */
  base: SyncBlob | null;
};

function mergeFieldValue(
  field: string,
  local: unknown,
  remote: unknown,
  base: unknown,
  hasBase: boolean,
  remoteNewer: boolean,
): unknown {
  const rule: Rule = FIELD_RULE[field] ?? "scalar";
  switch (rule) {
    case "counter": return mergeCounters(local, remote, base, hasBase);
    case "counter2": return mergeNested(local, remote, base, hasBase, (li, ri, bi, hb) =>
      mergeCounters(li, ri, bi, hb));
    case "additiveCounter": return mergeCounters(local, remote, base, hasBase, true);
    case "additiveCounter2": return mergeNested(local, remote, base, hasBase, (li, ri, bi, hb) =>
      mergeCounters(li, ri, bi, hb, true));
    case "flags": return mergeFlags(local, remote, base, hasBase);
    case "flags2": return mergeNested(local, remote, base, hasBase, (li, ri, bi, hb) =>
      mergeFlags(li, ri, bi, hb));
    case "map": return mergeMap(local, remote, base, hasBase, remoteNewer);
    case "strListMap": return mergeNested(local, remote, base, hasBase, (li, ri, bi, hb) =>
      mergeStrList(li, ri, bi, hb));
    case "listById": return mergeListById(local, remote, base, hasBase, remoteNewer);
    case "strList": return mergeStrList(local, remote, base, hasBase);
    case "maxNum": return threeWay(toNum(local), toNum(remote), toNum(base), hasBase,
      (a, c) => Math.max(a, c));
    case "packs":
      // With no base this degrades to a union, which is right for a first sign-in.
      return mergePacks(local, remote, hasBase ? base : null, remoteNewer);
    case "customPacks":
      return mergeCustomPacks(local, remote, hasBase ? base : null, remoteNewer);
    case "identity": return mergeIdentity(local, remote);
    case "hifz": return mergeHifz(local, remote, base, hasBase, remoteNewer);
    default: return threeWay(local, remote, base, hasBase,
      (a, c) => (remoteNewer ? c : a));
  }
}

function emptyForRule(rule: Rule): unknown {
  return rule === "listById" || rule === "strList" || rule === "packs" || rule === "customPacks" ? [] : {};
}

/**
 * Merge one document. `local` always wins ties, and any field the remote has
 * never heard of survives untouched — so signing in on a device that already
 * has years of data can only ever ADD to it.
 */
export function mergeDoc(local: SyncBlob, remote: SyncBlob, opts: MergeOptions): SyncBlob {
  const { remoteNewer, base } = opts;
  const canNormalizeLegacyIds = hasStableAdhkarItemIds(local) || hasStableAdhkarItemIds(remote) || hasStableAdhkarItemIds(base);
  const normalizedLocal = canNormalizeLegacyIds ? normalizeLegacyAdhkarItemIds(local, [remote, ...(base ? [base] : [])]) : local;
  const normalizedRemote = canNormalizeLegacyIds ? normalizeLegacyAdhkarItemIds(remote, [local, ...(base ? [base] : [])]) : remote;
  const normalizedBase = canNormalizeLegacyIds && base
    ? normalizeLegacyAdhkarItemIds(base, [local, remote])
    : base;
  const out: SyncBlob = {};

  for (const field of unionKeys(normalizedLocal, normalizedRemote)) {
    const l = normalizedLocal[field];
    const r = normalizedRemote[field];
    const hasBase = Boolean(normalizedBase && field in normalizedBase);
    const b = normalizedBase?.[field];
    const rule: Rule = FIELD_RULE[field] ?? "scalar";

    // A field only one side knows about needs no merge — but if base had it and
    // one side dropped it, a deletion wins only when the remaining copy is
    // unchanged. A changed surviving field is a concurrent edit.
    // Nobody takes the whole of their hifz away at once: a side without it is
    // a device that could not read it, or an older version of the app.
    if (rule === "hifz" && (l === undefined || r === undefined)) {
      out[field] = l === undefined ? r : l;
      continue;
    }

    if (!(field in normalizedLocal)) {
      // Leaderboard identity is an account credential, not a user-removable
      // preference. Missing local export means storage is unavailable, so it
      // must never be interpreted as a request to erase a valid cloud copy.
      if (rule === "identity") {
        if (field in remote) {
          const identity = mergeFieldValue(field, null, r, b, hasBase, remoteNewer);
          if (identity !== null && identity !== undefined) out[field] = identity;
        }
        continue;
      }
      if (hasBase && sameJson(r, b)) continue;
      // Reconcile structural descendants against the base instead of copying
      // unchanged children from the retained side back over the deletion.
      out[field] = hasBase && rule !== "scalar" && rule !== "maxNum"
        ? mergeFieldValue(field, emptyForRule(rule), r, b, true, remoteNewer)
        : r;
      continue;
    }
    if (!(field in normalizedRemote)) {
      if (rule === "identity") {
        const identity = mergeFieldValue(field, l, null, b, hasBase, remoteNewer);
        if (identity !== null && identity !== undefined) out[field] = identity;
        continue;
      }
      if (hasBase && sameJson(l, b)) continue;
      out[field] = hasBase && rule !== "scalar" && rule !== "maxNum"
        ? mergeFieldValue(field, l, emptyForRule(rule), b, true, remoteNewer)
        : l;
      continue;
    }

    out[field] = mergeFieldValue(field, l, r, b, hasBase, remoteNewer);
  }

  // Older app versions do not export this field. Keep the schedule version
  // attached to an unchanged plan so an older device cannot silently switch a
  // newer device's active plan back to the legacy ayah partition.
  const mergedStart = out.khatmaStartISO;
  const mergedDays = out.khatmaDays;
  if (mergedStart && mergedDays != null && out.khatmaScheduleVersion == null) {
    for (const source of [normalizedLocal, normalizedRemote]) {
      const samePlan = source.khatmaStartISO === mergedStart && source.khatmaDays === mergedDays;
      const version = source.khatmaScheduleVersion;
      if (samePlan && (version === 1 || version === 2)) {
        out.khatmaScheduleVersion = version;
        break;
      }
    }
  }

  return out;
}
