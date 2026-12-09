/**
 * Athar knowledge layer — retrieval + verification.
 *
 * Retrieval: a tiny in-memory inverted index over the bundled Islamic library
 * (the bundled hadith explanations, the hadith search text, and the Quran). Built lazily on
 * first access and kept in module memory (rebuilt on app start). The index is
 * plain JS — no embeddings, no network — so it's instant, private, and free.
 *
 * The bundle is ~27 MB so we cache the parsed index to IndexedDB after the
 * first build (mirrors mutashabihat.ts:55-68) — the next cold start skips the
 * network/parse entirely.
 *
 * Verification: scans an assistant answer for Quran refs (e.g. "سورة البقرة:٢٥٥")
 * and hadith attributions (e.g. "رواه البخاري") and checks whether the cited
 * source contains something compatible. Returns a VerificationReport the UI
 * can surface as a soft "تحقق من المصدر" chip — never blocks the reply.
 */

import { idbGetExtras, idbSetExtras } from "@/lib/quranIDB";
import { idbGetHadithPackEntry } from "@/lib/hadithIDB";
import { useNoorStore } from "@/store/noorStore";
import { SHARH_SHARDS, sharhShardPath } from "@/lib/sharhShards";

type Passage = { source: string; sourceLabel: string; text: string };

const INDEX_IDB_KEY = "noor_companion_knowledge_index_v1";
const INDEX_IDB_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const INDEX_BUILD_VERSION = 3;

let INDEX: Passage[] | null = null;
let INDEX_PROMISE: Promise<Passage[]> | null = null;
let QURAN_VERSES: Map<string, string> | null = null;

const ARABIC_DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
function normalize(s: string): string {
  return s.replace(ARABIC_DIACRITICS, "").replace(/\s+/g, " ").trim();
}

const STOPWORDS = new Set([
  "في", "من", "على", "إلى", "عن", "ما", "لا", "إن", "أن", "أو", "ثم", "لم", "قد", "إنما",
  "هذا", "هذه", "ذلك", "تلك", "التي", "الذي", "الذين", "اللتي", "كما", "كان", "كانت",
  "هو", "هي", "هم", "هن", "أنا", "نحن", "أنت", "أنتم", "به", "بها", "به", "لهم", "لها",
  "به", "بها", "بعد", "قبل", "حتى", "بين", "عند", "لدى", "حول", "أي", "كل", "بعض",
]);

function tokenize(s: string): string[] {
  return normalize(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

/** Exposed for tests only. */
export const __test__ = { tokenize, STOPWORDS, normalize };

async function fetchJSON<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`fetch ${path}: ${res.status}`);
  return (await res.json()) as T;
}

async function buildSharhIndex(): Promise<Passage[]> {
  type Bundled = Record<string, {
    id: string;
    title: string;
    hadeeth: string;
    attribution: string;
    grade?: string;
    explanation: string;
    hints?: string[];
  }>;
  const shards = await Promise.all(
    Array.from({ length: SHARH_SHARDS }, (_, n) => fetchJSON<Bundled>(`/${sharhShardPath(n)}`)),
  );
  const raw: Bundled = Object.assign({}, ...shards);
  const out: Passage[] = [];
  for (const id of Object.keys(raw)) {
    const h = raw[id];
    if (!h) continue;
    const text = [
      `الحديث: ${h.hadeeth ?? ""}`,
      `الشرح: ${h.explanation ?? ""}`,
      h.hints?.length ? `فوائد: ${h.hints.join("، ")}` : "",
    ].filter(Boolean).join("\n");
    out.push({
      source: `sharh:${h.id}`,
      sourceLabel: `${h.attribution ?? ""} — ${h.title ?? ""}`.trim(),
      text,
    });
  }
  if (out.length === 0) throw new Error("Hadith commentary source was empty.");
  return out;
}

async function buildSearchIndex(): Promise<Passage[]> {
  // The two Sahihs' whole texts (without harakat), the same files the hadith
  // search reads; each passage keeps a generous opening of its hadith.
  const out: Passage[] = [];
  for (const key of ["bukhari", "muslim"]) {
    const raw = await fetchJSON<{ key?: string; rows?: Array<[number, string, string, string?]> }>(
      `/data/hadith/text/${key}.json`,
    );
    for (const row of raw.rows ?? []) {
      if (out.length >= 8000) break;
      if (!row?.[1] || row[1].length <= 30) continue;
      out.push({
        source: `searchidx:${key}:${row[0]}:${out.length}`,
        sourceLabel: `${key} — حديث رقم ${row[0]}`,
        text: row[1].slice(0, 700),
      });
    }
  }
  if (out.length === 0) throw new Error("Hadith search text was empty.");
  return out;
}

async function buildTafsirIndex(): Promise<Passage[]> {
  // tafseer-muyassar.json stores each surah as a one-based array of ayah text.
  // Index 0 is intentionally empty, matching the Quran's 1-based verse numbers.
  const raw = await fetchJSON<Record<string, string[]>>(
    "/data/tafseer-muyassar.json",
  );
  const out: Passage[] = [];
  for (const [surahKey, verses] of Object.entries(raw)) {
    const surahId = Number(surahKey);
    if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114 || !Array.isArray(verses)) continue;
    const surahName = Object.keys(SURAH_NUM).find((name) => SURAH_NUM[name] === surahId) ?? surahKey;
    for (let ayah = 1; ayah < verses.length; ayah++) {
      const text = String(verses[ayah] ?? "").trim();
      if (text.length < 40) continue;
      out.push({
        source: `tafsir:${surahId}:${ayah}`,
        sourceLabel: `تفسير الميسر — سورة ${surahName} (${ayah})`,
        text,
      });
    }
  }
  if (out.length === 0) throw new Error("Tafsir source was empty.");
  return out;
}

async function buildProphetStoriesIndex(): Promise<Passage[]> {
  const mod = await import("@/data/prophetStories" as string);
  const stories: Array<{ id?: string; name?: string; title?: string; summary?: string; text?: string; lessons?: string[] }> =
    (mod as { PROPHET_STORIES?: unknown }).PROPHET_STORIES as Array<{ id?: string; name?: string; title?: string; summary?: string; text?: string; lessons?: string[] }> ??
    (mod as unknown as Array<{ id?: string; name?: string; title?: string; summary?: string; text?: string; lessons?: string[] }>);
  if (!Array.isArray(stories) || stories.length === 0) throw new Error("Prophet stories source was empty.");
  return stories.map((s, i) => ({
    source: `prophet:${s.id ?? i}`,
    sourceLabel: `قصة ${s.name ?? s.title ?? ""}`,
    text: [
      s.title ? `العنوان: ${s.title}` : "",
      s.summary ?? "",
      s.text ?? "",
      s.lessons?.length ? `الدروس: ${s.lessons.join("، ")}` : "",
    ].filter(Boolean).join("\n"),
  }));
}

async function buildQuranVerses(): Promise<Map<string, string> | null> {
  if (QURAN_VERSES) return QURAN_VERSES;
  try {
    // The one Quran text the app ships (the same the Quran section reads).
    const { loadQuranDB } = await import("@/data/quranLoad");
    const surahs = await loadQuranDB();
    const m = new Map<string, string>();
    for (const s of surahs) {
      for (let index = 0; index < s.ayahs.length; index++) {
        const text = s.ayahs[index];
        if (typeof text === "string" && text.trim()) m.set(`${s.id}:${index + 1}`, text);
      }
    }
    QURAN_VERSES = m;
    return m;
  } catch (err) {
    console.warn("[athar-knowledge] quran loading skipped:", err);
    return null;
  }
}

function scorePassage(queryTokens: string[], text: string): number {
  if (queryTokens.length === 0) return 0;
  const norm = normalize(text);
  let hits = 0;
  for (const tok of queryTokens) {
    if (norm.includes(tok)) hits++;
  }
  return hits / queryTokens.length;
}

async function getIndex(): Promise<Passage[]> {
  if (INDEX) return INDEX;
  if (!INDEX_PROMISE) {
    INDEX_PROMISE = (async () => {
      // 1) Try IDB cache first — saves the 27 MB parse on cold start.
      let stale: Passage[] | null = null;
      try {
        const cached = await idbGetExtras<{ cachedAt: number; data: Passage[]; buildVersion?: number }>(INDEX_IDB_KEY);
        if (
          cached && Number.isFinite(cached.cachedAt) && Array.isArray(cached.data) && cached.data.length > 0
        ) {
          stale = cached.data;
        }
        if (
          stale && cached?.buildVersion === INDEX_BUILD_VERSION &&
          Date.now() - cached.cachedAt < INDEX_IDB_TTL_MS
        ) {
          INDEX = cached.data;
          return INDEX;
        }
      } catch { /* IDB unavailable — fall through to network */ }

      if (stale && typeof navigator !== "undefined" && navigator.onLine === false) {
        INDEX = stale;
        return stale;
      }

      // 2) Build from network + persist.
      try {
        const [a, b, c, d] = await Promise.all([
          buildSharhIndex(),
          buildSearchIndex(),
          buildTafsirIndex(),
          buildProphetStoriesIndex(),
        ]);
        const all = [...a, ...b, ...c, ...d];
        INDEX = all;
        void idbSetExtras(INDEX_IDB_KEY, {
          cachedAt: Date.now(),
          buildVersion: INDEX_BUILD_VERSION,
          data: all,
        }).catch(() => {});
        return all;
      } catch (error) {
        if (stale) {
          INDEX = stale;
          return stale;
        }
        throw error;
      }
    })().catch((err) => {
      INDEX_PROMISE = null;
      console.warn("[athar-knowledge] index build failed:", err);
      return [];
    });
  }
  return INDEX_PROMISE;
}

export async function retrievePassagesAsync(query: string, k = 3): Promise<Passage[]> {
  const tokens = tokenize(query).slice(0, 12);
  if (tokens.length === 0) return [];
  const idx = await getIndex();
  if (idx.length === 0) return [];
  const scored: Array<{ p: Passage; s: number }> = [];
  for (const p of idx) {
    const s = scorePassage(tokens, p.text);
    if (s > 0) scored.push({ p, s });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, k).map((x) => x.p);
}

/* ─── User reminders surface ───────────────────────────────────────────── */
/** Require a clearly personal/list intent before sending private reminders to
 *  the provider; mentioning reminders generally or asking to create one is not
 *  enough. */
const REMINDERS_QUERY_RE =
  /(?:تذكيراتي|مواعيدي|جدولي|(?:التذكيرات|المواعيد).{0,24}(?:عندي|لدي|المحفوظة|التي\s+(?:حفظتها|سجلتها|ضبطتها|أنشأتها))|(?:اعرض|أرني|اذكر\s+لي)\s+(?:قائمة\s+)?(?:تذكيراتي|مواعيدي)|\bmy\s+(?:(?:daily|adhkar)\s+)?(?:reminders?|schedule)\b|\bwhat\s+reminders?\s+do\s+i\s+have\b|\b(?:show|list)\s+(?:me\s+)?my\s+(?:reminders?|schedule)\b)/i;

/** When the user asks about their own reminders ("show my daily adhkar schedule",
 *  "what reminders do I have", …), surface them from the store as ad-hoc
 *  passages so the assistant can answer with the real list. We deliberately
 *  reuse the same Passage shape so the existing context-builder picks them
 *  up without any extra wiring. */
export function retrieveUserRemindersAsPassages(query: string, k = 16): Passage[] {
  if (!REMINDERS_QUERY_RE.test(query)) return [];
  let reminders: ReturnType<typeof useNoorStore.getState>["customReminders"];
  try { reminders = useNoorStore.getState().customReminders ?? []; } catch { return []; }
  if (!Array.isArray(reminders) || reminders.length === 0) return [];
  const out: Passage[] = [];
  for (const r of reminders.slice(0, k)) {
    if (!r || typeof r !== "object" || typeof r.title !== "string") continue;
    const when = r.atTimeOfDay ? ` الساعة ${r.atTimeOfDay}` : "";
    const repeat = r.repeat === "daily" ? "يوميًا" : r.repeat === "weekly" ? "أسبوعيًا" : r.repeat === "monthly" ? "شهريًا" : "مرة واحدة";
    const category = r.category ? ` [${r.category}]` : "";
    out.push({
      source: `customReminder:${r.id}`,
      sourceLabel: `تذكير محفوظ${category}`,
      text: `${r.title}${when} — ${repeat}${r.description ? ` — ${r.description}` : ""}`,
    });
  }
  return out;
}

export function retrievePassages(query: string, k = 3): Passage[] {
  const tokens = tokenize(query).slice(0, 12);
  if (tokens.length === 0) return [];
  if (!INDEX) {
    // Best-effort: kick off the build and return whatever we have now (likely
    // nothing on first call, but cached on subsequent calls).
    void getIndex();
    return [];
  }
  const idx = INDEX;
  const scored: Array<{ p: Passage; s: number }> = [];
  for (const p of idx) {
    const s = scorePassage(tokens, p.text);
    if (s > 0) scored.push({ p, s });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, k).map((x) => x.p);
}

/* ─── Mood detection (cheap heuristic, no extra round-trip) ─────────── */

const MOOD_RULES: Array<{ mood: string; re: RegExp }> = [
  { mood: "حزين أو مهموم", re: /(حزين|مهموم|مكتئب|تعيس|يائس|وحيد|خايف|متوتر|قلقان|قلق|مضغوط|تعبان|همّ|هموم)/ },
  { mood: "فرحان ومتحمس", re: /(فرحان|مبسوط|سعيد|الحمد لله|ممتن|شاكر|متحمس)/ },
  { mood: "تائب وقريب من الله", re: /(تائب|توبة|استغفر|أخطأت|ذنوب|مقصّر)/ },
  { mood: "يشتكي أو غاضب", re: /(غاضب|زعلان|متضايق|محروق|ظلم|اتظلمت)/ },
  { mood: "منهك أو مُرهق", re: /(تعبان|مرهق|مش قادر|إرهاق|لا أنام|أرق)/ },
];

export function detectMood(text: string): string {
  const t = text.trim();
  for (const r of MOOD_RULES) if (r.re.test(t)) return r.mood;
  return "";
}

/* ─── Verification ─────────────────────────────────────────────────── */

const SURAH_RE = /(?:سورة|سورت)\s+([\u0621-\u064A]+(?:\s+[\u0621-\u064A]+)?)\s*[:\s]\s*([٠-٩0-9]+)(?:\s*[-–]\s*([٠-٩0-9]+))?/g;
const ARABIC_TO_NUM: Record<string, number> = { "٠":0,"١":1,"٢":2,"٣":3,"٤":4,"٥":5,"٦":6,"٧":7,"٨":8,"٩":9 };
function toNum(s: string): number {
  s = s.trim();
  if (/^[0-9]+$/.test(s)) return Number(s);
  let n = 0;
  for (const ch of s) n = n * 10 + (ARABIC_TO_NUM[ch] ?? 0);
  return n;
}

function normalizeQuranQuote(value: string): string {
  return value
    .normalize("NFKC")
    // Two spellings of the same words in the Uthmani texts: «ءَا» or «ـَٔا» (الآخرة),
    // and «صَىٰ» or «صَـٰ» (يا صاحبي); the server quotes one, the app reads the other.
    .replace(/\u0621(?=[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]*\u0627)/g, "")
    .replace(/\u0649(?=[\u064B-\u065F\u06D6-\u06ED\u0640]*\u0670)/g, "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

const HADITH_BLOCK_RE = /^[ \t]*:{3,}hadith[ \t]*\r?\n([\s\S]*?)^[ \t]*:{3,}[ \t]*$/gim;
const SERVER_VERIFIED_HADITH_RE = /المصدر:[^\n]*\|[ \t]*الدرجة:/;
function hasUnclosedHadithBlock(text: string): boolean {
  let insideHadith = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^[ \t]*:{3,}hadith[ \t]*$/i.test(line)) {
      if (insideHadith) return true;
      insideHadith = true;
    } else if (insideHadith && /^[ \t]*:{3,}[ \t]*$/.test(line)) {
      insideHadith = false;
    }
  }
  return insideHadith;
}
const HADITH_BOOK_REFERENCE_RE = /(?:(?:صحيح|سنن|جامع|موطأ)\s+)?(البخاري|مسلم|أبو\s+داود|أبي\s+داود|الترمذي|النسائي|ابن\s+ماجه|مالك)\s*(?:(?:حديث|رقم|ح)\s*)?([٠-٩0-9]+(?:[.٫][٠-٩0-9]+)?)/g;
const HADITH_SOURCE_NAME_RE = /(البخاري|مسلم|أبو\s+داود|أبي\s+داود|الترمذي|النسائي|ابن\s+ماجه|مالك|أحمد|الطبراني|الطيبراني|الدارمي|البيهقي|ابن\s+حبان|الحاكم|الطيالسي|ابن\s+أبي\s+شيبة|عبد\s+الرزاق|الدارقطني)/g;
const HADITH_BOOK_KEYS: Record<string, string> = {
  "البخاري": "bukhari",
  "مسلم": "muslim",
  "أبو داود": "abudawud",
  "أبي داود": "abudawud",
  "الترمذي": "tirmidhi",
  "النسائي": "nasai",
  "ابن ماجه": "ibnmajah",
  "مالك": "malik",
};
const ARABIC_HADITH_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

function normalizeHadithReference(value: string): string {
  return value.trim()
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[٫،]/g, ".");
}

function toArabicHadithNumber(value: string): string {
  return value.replace(/\d/g, (digit) => ARABIC_HADITH_DIGITS[Number(digit)] ?? digit).replace(/\./g, "٫");
}

function normalizeHadithTokens(value: string): string[] {
  return value
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200E\u200F]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function containsWholeHadithQuote(record: string, quote: string): boolean {
  const recordTokens = normalizeHadithTokens(record);
  const quoteTokens = normalizeHadithTokens(quote);
  const quoteLength = quoteTokens.join("").length;
  if (quoteTokens.length < 3 || quoteLength < 10 || quoteTokens.length > recordTokens.length) return false;

  for (let start = 0; start <= recordTokens.length - quoteTokens.length; start++) {
    if (quoteTokens.every((token, offset) => recordTokens[start + offset] === token)) return true;
  }
  return false;
}

function parseHadithBlock(body: string): {
  quote: string | null;
  citations: Array<{ bookKey: string; bookName: string; number: string }>;
  hasUnparsedSource: boolean;
} {
  const quoted = /[«“"]([^»”"]+)[»”"]/u.exec(body)?.[1]?.trim() ?? null;
  const citationText = body.replace(/[«“"]([^»”"]+)[»”"]/u, "");
  const citations: Array<{ bookKey: string; bookName: string; number: string }> = [];
  HADITH_BOOK_REFERENCE_RE.lastIndex = 0;
  for (const match of citationText.matchAll(HADITH_BOOK_REFERENCE_RE)) {
    const bookName = (match[1] ?? "").replace(/\s+/g, " ").trim();
    const number = normalizeHadithReference(match[2] ?? "");
    const bookKey = HADITH_BOOK_KEYS[bookName];
    if (bookKey && /^[0-9]+(?:\.[0-9]+)?$/.test(number) && Number(number) > 0) citations.push({ bookKey, bookName, number });
  }
  let hasUnparsedSource = false;
  HADITH_SOURCE_NAME_RE.lastIndex = 0;
  for (const match of citationText.matchAll(HADITH_SOURCE_NAME_RE)) {
    const bookName = (match[1] ?? "").replace(/\s+/g, " ").trim();
    const suffix = citationText.slice((match.index ?? 0) + match[0].length);
    const numberMatch = /^\s*(?:(?:حديث|رقم|ح)\s*)?([٠-٩0-9]+(?:[.٫][٠-٩0-9]+)?)/u.exec(suffix);
    const bookKey = HADITH_BOOK_KEYS[bookName];
    const number = numberMatch ? normalizeHadithReference(numberMatch[1] ?? "") : "";
    if (!bookKey || !number || !citations.some((citation) => citation.bookKey === bookKey && citation.number === number)) {
      hasUnparsedSource = true;
      break;
    }
  }
  // Structured hadith blocks contain citation text after the quote. After
  // removing every recognized book reference/name and standard attribution
  // wording, any remaining Arabic or numeric text is an unsupported or
  // malformed source. Fail closed so a new collector cannot be silently
  // ignored just because another cited collection matched locally.
  HADITH_BOOK_REFERENCE_RE.lastIndex = 0;
  HADITH_SOURCE_NAME_RE.lastIndex = 0;
  const residualCitation = citationText
    .replace(HADITH_BOOK_REFERENCE_RE, " ")
    .replace(HADITH_SOURCE_NAME_RE, " ")
    .replace(/(?<![\p{L}])(?:متفق\s+عليه|رواه|أخرجه|أخرّجه|خرجه|في|صحيح|سنن|جامع|موطأ|حديث|رقم|ح)(?![\p{L}])/gu, " ");
  if (/[\p{L}\p{N}]/u.test(residualCitation)) hasUnparsedSource = true;
  return { quote: quoted, citations, hasUnparsedSource };
}

async function verifyMarkedHadithBlocks(text: string): Promise<string[]> {
  const notes = new Set<string>();
  const packs = new Map<string, ReturnType<typeof readFreshHadithPack>>();
  if (hasUnclosedHadithBlock(text)) {
    notes.add("يتضمن الرد حديثًا موسومًا لكن الاقتباس أو المرجع غير مكتمل؛ لم أتمكن من التحقق منه.");
  }
  HADITH_BLOCK_RE.lastIndex = 0;
  const blocks = Array.from(text.matchAll(HADITH_BLOCK_RE));
  for (const block of blocks) {
    // A block carrying a source and grading line was inserted by the server
    // from the hadith encyclopedia after verification; its wording is not the
    // model's, so there is nothing to re-check against the local books.
    if (SERVER_VERIFIED_HADITH_RE.test(block[1] ?? "")) continue;
    const { quote, citations, hasUnparsedSource } = parseHadithBlock(block[1] ?? "");
    if (!quote || normalizeHadithTokens(quote).join("").length < 10 || citations.length === 0 || citations.length > 8 || hasUnparsedSource) {
      notes.add("يتضمن الرد حديثًا موسومًا لكن الاقتباس أو المرجع غير مكتمل؛ لم أتمكن من التحقق منه.");
      continue;
    }

    const results = await Promise.all(citations.map(async (citation) => {
      try {
        if (!packs.has(citation.bookKey)) packs.set(citation.bookKey, readFreshHadithPack(citation.bookKey));
        const pack = await packs.get(citation.bookKey)!;
        if (!pack) return { status: "unavailable" as const, citation };
        const matches = pack.hadiths.filter((item) => {
          const displayRaw = String(item.a ?? "").trim();
          const displayNumber = normalizeHadithReference(displayRaw);
          return displayNumber === citation.number || (
            !citation.number.includes(".") && displayNumber.startsWith(`${citation.number}.`)
          );
        });
        if (matches.length === 0) return { status: "missing" as const, citation };
        const textRows = matches.filter((item) => typeof item.t === "string" && item.t.length > 0);
        if (textRows.length === 0) return { status: "unavailable" as const, citation };
        return { status: textRows.some((item) => containsWholeHadithQuote(item.t, quote)) ? "match" as const : "mismatch" as const, citation };
      } catch {
        return { status: "unavailable" as const, citation };
      }
    }));

    for (const result of results) {
      const { bookName, number } = result.citation;
      if (result.status === "match") continue;
      if (result.status === "mismatch") {
        notes.add(`لفظ الحديث لا يطابق السجل المحلي لـ «${bookName}» (${toArabicHadithNumber(number)}) — تحقَّق من النص والمرجع.`);
      } else if (result.status === "missing") {
        notes.add(`لم أعثر على الحديث رقم ${toArabicHadithNumber(number)} في السجل المحلي لـ «${bookName}» — تحقَّق من المصدر.`);
      } else {
        notes.add(`لم أتمكن من مطابقة الحديث رقم ${toArabicHadithNumber(number)} من «${bookName}» مع سجل محلي محمّل — راجع المصدر الأصلي.`);
      }
    }
  }
  return Array.from(notes);
}

async function readFreshHadithPack(bookKey: string) {
  try {
    const cached = await idbGetHadithPackEntry(bookKey);
    const pack = cached?.isFresh ? cached.data : null;
    if (!pack || pack.key !== bookKey || !Array.isArray(pack.hadiths)) return null;
    return pack;
  } catch {
    return null;
  }
}

const SURAH_NUM: Record<string, number> = {
  "الفاتحة": 1, "البقرة": 2, "آل عمران": 3, "النساء": 4, "المائدة": 5, "الأنعام": 6, "الأعراف": 7,
  "الأنفال": 8, "التوبة": 9, "يونس": 10, "هود": 11, "يوسف": 12, "الرعد": 13, "إبراهيم": 14,
  "الحجر": 15, "النحل": 16, "الإسراء": 17, "الكهف": 18, "مريم": 19, "طه": 20, "الأنبياء": 21,
  "الحج": 22, "المؤمنون": 23, "النور": 24, "الفرقان": 25, "الشعراء": 26, "النمل": 27, "القصص": 28,
  "العنكبوت": 29, "الروم": 30, "لقمان": 31, "السجدة": 32, "الأحزاب": 33, "سبأ": 34, "فاطر": 35,
  "يس": 36, "الصافات": 37, "ص": 38, "الزمر": 39, "غافر": 40, "فصلت": 41, "الشورى": 42,
  "الزخرف": 43, "الدخان": 44, "الجاثية": 45, "الأحقاف": 46, "محمد": 47, "الفتح": 48,
  "الحجرات": 49, "ق": 50, "الذاريات": 51, "الطور": 52, "النجم": 53, "القمر": 54, "الرحمن": 55,
  "الواقعة": 56, "الحديد": 57, "المجادلة": 58, "الحشر": 59, "الممتحنة": 60, "الصف": 61,
  "الجمعة": 62, "المنافقون": 63, "التغابن": 64, "الطلاق": 65, "التحريم": 66, "الملك": 67,
  "القلم": 68, "الحاقة": 69, "المعارج": 70, "نوح": 71, "الجن": 72, "المزمل": 73, "المدثر": 74,
  "القيامة": 75, "الإنسان": 76, "المرسلات": 77, "النبأ": 78, "النازعات": 79, "عبس": 80,
  "التكوير": 81, "الانفطار": 82, "المطففين": 83, "الانشقاق": 84, "البروج": 85, "الطارق": 86,
  "الأعلى": 87, "الغاشية": 88, "الفجر": 89, "البلد": 90, "الشمس": 91, "الليل": 92, "الضحى": 93,
  "الشرح": 94, "التين": 95, "العلق": 96, "القدر": 97, "البينة": 98, "الزلزلة": 99, "العاديات": 100,
  "القارعة": 101, "التكاثر": 102, "العصر": 103, "الهمزة": 104, "الفيل": 105, "قريش": 106,
  "الماعون": 107, "الكوثر": 108, "الكافرون": 109, "النصر": 110, "المسد": 111, "الإخلاص": 112,
  "الفلق": 113, "الناس": 114,
};

/** Fire-and-forget warm-up for the Quran verse lookup map used by
 *  `verifyAnswer` (sync). `verifyAnswer` reads the module-level QURAN_VERSES
 *  cache directly rather than awaiting it — call this as early as possible
 *  in a reply cycle (well before the synchronous check runs at stream end)
 *  so the map is populated by the time it's needed. */
export function warmQuranVerses(): void {
  void buildQuranVerses();
}

export function verifyAnswer(text: string): VerificationReport {
  const map = QURAN_VERSES;
  const flags: string[] = [];
  const notes: string[] = [];

  // Only check citations if the verse map has actually loaded — otherwise
  // every citation would look "unfound" and get falsely flagged.
  if (map && map.size > 0) {
    let m: RegExpExecArray | null;
    SURAH_RE.lastIndex = 0;
    while ((m = SURAH_RE.exec(text))) {
      const surahName = (m[1] ?? "").trim();
      const ayah = toNum(m[2] ?? "0");
      const sid = SURAH_NUM[surahName];
      if (!sid) continue;
      const expected = map.get(`${sid}:${ayah}`);
      if (!expected) {
        flags.push(`referenced verse ${surahName}:${ayah}`);
        notes.push(`سورة ${surahName} ${ayah} — لم أعثر عليها في المصحف المحلي، تحقَّق من المصدر.`);
      }
    }
  }
  // Hadith attribution heuristic: look for "رواه X" / "أخرجه X" and flag if
  // X is a known collection but the cited text doesn't contain a recognisable
  // marker. This is best-effort — never blocks, just nudges verification.
  let hm: RegExpExecArray | null;
  HADITH_ATTR_RE.lastIndex = 0;
  while ((hm = HADITH_ATTR_RE.exec(text))) {
    const cited = (hm[1] ?? "").replace(/[،.].*$/, "").trim();
    const collection = HADITH_COLLECTIONS[cited];
    if (!collection) {
      const firstToken = cited.split(/\s+/)[0] ?? "";
      let cleanedCited = cited;
      cleanedCited = cleanedCited.replace(/\s*(?:في\s+(?:كتابه|صحيحه|مسنده|سننه|موطأه|صحيحها|الأم)|عن\s+\S.*)$/i, "").trim();
      const cleanedFirst = cleanedCited.split(/\s+/)[0] ?? firstToken;
      if (cleanedCited && HADITH_COLLECTIONS[cleanedCited]) continue;
      if (cleanedCited && cleanedCited === cleanedFirst && HADITH_COLLECTIONS[cleanedFirst]) continue;
      const binCount = (cleanedCited.match(/\s+بن\s+/g) ?? []).length;
      if (binCount >= 2) {
        notes.push(`نسبت حديثًا إلى سلسلة رواتٍ «${cleanedCited}» لم أتعرَّف عليها — تحقَّق من المصدر.`);
        continue;
      }
      const known = RECOGNISED_NARRATORS.has(cleanedCited) || RECOGNISED_FULL_FORMS.has(cleanedCited)
        || (RECOGNISED_NARRATORS.has(cleanedFirst) && RECOGNISED_FULL_FORMS.has(cleanedCited))
        || (cleanedCited === cleanedFirst && RECOGNISED_NARRATORS.has(cleanedFirst));
      if (cleanedCited.length > 0 && !known) {
        notes.push(`نسبت حديثًا إلى «${cleanedCited}» ولم أتعرَّف على هذا الراوي — تحقَّق من المصدر.`);
      }
      continue;
    }
    if (collection) continue;
  }
  // Extended: «ذكر البخاري في صحيحه» / «أخرجاه» — make sure a recognisable
  // narrator (companion or collector) is also in the surrounding text.
  if (/(ذكر\s+البخاري|أخرجاه)/.test(text)) {
    const hasRecognisedNarrator = Array.from(RECOGNISED_NARRATORS).some((n) => text.includes(n));
    if (!hasRecognisedNarrator) {
      notes.push("ذكرت اسم البخاري في صحيحه دون إيراد راوٍ معروف — تحقَّق من المصدر.");
    }
  }
  notes.push(...unverifiedHadithAttributionNotes(text));
  const hv = verifyHadith(text);
  for (const n of hv.notes) notes.push(n);
  // verifyHadith() re-scans the same HADITH_ATTR_RE matches as the loop
  // above, so an unrecognized narrator produces the identical note twice —
  // dedupe before returning.
  const uniqueNotes = Array.from(new Set(notes));
  return { flagged: flags.length > 0 || uniqueNotes.length > 0, notes: uniqueNotes };
}

export type VerificationReport = { flagged: boolean; notes: string[] };

const HADITH_COLLECTIONS: Record<string, "bukhari" | "muslim" | "other"> = {
  "البخاري": "bukhari",
  "مسلم": "muslim",
  "أبو داود": "other",
  "الترمذي": "other",
  "النسائي": "other",
  "ابن ماجه": "other",
  "مالك": "other",
  "أحمد": "other",
};

/** A recognized book name identifies a collection, but does not prove that
 * the quoted wording or its reference number appears in that collection. */
function unverifiedHadithAttributionNotes(text: string): string[] {
  const notes = new Set<string>();
  let match: RegExpExecArray | null;
  HADITH_ATTR_RE.lastIndex = 0;
  while ((match = HADITH_ATTR_RE.exec(text))) {
    const cited = (match[1] ?? "").trim();
    const collectionName = cited.replace(
      /\s*(?:في\s+(?:كتابه|صحيحه|مسنده|سننه|موطأه|صحيحها|الأم)|عن\s+\S.*|رقم\s*[٠-٩0-9]+|كتاب\s+\S+).*$/i,
      "",
    ).trim();
    if (!RECOGNISED_NARRATORS.has(collectionName) && !RECOGNISED_FULL_FORMS.has(collectionName)) continue;
    notes.add(`لم أتحقق من لفظ الحديث أو رقمه المنسوب إلى «${collectionName}» بمطابقته مع سجل موثوق داخل التطبيق — راجع المصدر الأصلي.`);
  }
  return Array.from(notes);
}

/** Recognised hadith narrators / books. Used to flag claims like
 *  «رواه أحمد بن محمد الفقيه» where the narrator is invented.
 *  Known canonical full-name forms so a lone «أحمد» matches Imam Ahmad but
 *  «أحمد بن محمد الفقيه» doesn't. */
const RECOGNISED_NARRATORS = new Set([
  "البخاري", "مسلم", "أبو داود", "الترمذي", "النسائي", "ابن ماجه", "مالك", "أحمد",
  "الطيالسي", "الدارمي", "البيهقي", "الطيبراني", "ابن حبان", "الحاكم",
  "ابن أبي شيبة", "عبد الرزاق", "ابن عدي", "العقيلي", "القطان",
]);

/** Full-name forms of canonical collectors (with their nasab). A claim like
 *  «أحمد بن محمد الفقيه» starts with a recognised first token but the rest
 *  doesn't match any of these. */
const RECOGNISED_FULL_FORMS = new Set([
  "أحمد بن حنبل",
  "أحمد بن شعيب النسائي",
  "أحمد بن يوسف",
  "أحمد بن محمد بن حنبل",
  "البخاري",
  "مسلم بن الحجاج",
  "أبو داود السجستاني",
  "الترمذي",
  "النسائي",
  "ابن ماجه",
  "مالك بن أنس",
]);

/** Match a hadith-attribution phrase like «رواه البخاري» or
 *  «رواه أحمد بن محمد الفقيه» or «ذكره الفقيه». We capture the full name
 *  chain up to a comma / dot / EOL so that fabricated nasabs
 *  (e.g. «أحمد بن محمد الفقيه») don't get truncated to a single recognised
 *  token like «أحمد». Then in the verifier we treat the FIRST whitespace-
 *  separated token as the canonical narrator name. */
// Negative lookbehind blocks a false match on "اذكر" (imperative "remember!")
// — without it, "ذكر" as a bare substring inside "اذكر" was misread as the
// hadith-citation verb "ذكر" (he mentioned), flagging ordinary sentences like
// "ثم اذكر الله معي بدعاء..." as a fabricated attribution to a fake narrator.
const HADITH_ATTR_RE = /(?<![ء-ي])(?:رواه|أخرجه|أخرّجه|روتنا|ذكره|ذكر)\s+([^،.\n]{1,120}?)(?=[،.\n]|$)/g;

/** Detect an unsupported surah:ayah citation in the surrounding text — if the
 *  assistant claims «رواه الفلاني» and embeds a fabricated Quran verse nearby,
 *  flag it. */
const FABRICATED_AYAH_RE = /(?:آية|قال\s+تعالى|قال\s+الله)\s*\(?\s*([٠-٩0-9]+)\s*[:：]\s*([٠-٩0-9]+)/g;

export type HadithVerifyResult = {
  plausible: boolean;
  flagged: boolean;
  notes: string[];
};

export function verifyHadith(text: string): HadithVerifyResult {
  const notes: string[] = [];
  let flagged = false;

  // 1) Detect fabricated Quran reference.
  let fm: RegExpExecArray | null;
  FABRICATED_AYAH_RE.lastIndex = 0;
  while ((fm = FABRICATED_AYAH_RE.exec(text))) {
    const surah = toNum(fm[1] ?? "0");
    const ayah = toNum(fm[2] ?? "0");
    const map = QURAN_VERSES;
    if (map && map.size > 0) {
      const expected = map.get(`${surah}:${ayah}`);
      if (!expected) {
        flagged = true;
        notes.push(`آية ${surah}:${ayah} — لم أعثر عليها في المصحف المحلي، تحقَّق من المصدر.`);
      }
    }
  }

  // 2) Look at every attribution phrase.
  let hm: RegExpExecArray | null;
  HADITH_ATTR_RE.lastIndex = 0;
  while ((hm = HADITH_ATTR_RE.exec(text))) {
    const cited = (hm[1] ?? "").trim();
    if (!cited) continue;
    const firstToken = cited.split(/\s+/)[0] ?? "";
    // Strip a leading trailing prepositional phrase ("في كتابه", "في صحيحه",
    // "عن فلان") so the cited name is purely a noun phrase.
    let cleanedCited = cited;
    cleanedCited = cleanedCited.replace(/\s*(?:في\s+(?:كتابه|صحيحه|مسنده|سننه|موطأه|صحيحها|الأم)|عن\s+\S.*)$/i, "").trim();
    const cleanedFirst = cleanedCited.split(/\s+/)[0] ?? firstToken;
    // Direct hit: cited IS exactly a known collection name (e.g. «البخاري»).
    if (cleanedCited && HADITH_COLLECTIONS[cleanedCited]) continue;
    if (cleanedCited && cleanedCited === cleanedFirst && HADITH_COLLECTIONS[cleanedFirst]) continue;
    // Multi-narrator chains ("محمد بن علي بن عبد الله") are almost always fabricated.
    const binCount = (cleanedCited.match(/\s+بن\s+/g) ?? []).length;
    if (binCount >= 2) {
      flagged = true;
      notes.push(`نسبت حديثًا إلى سلسلة رواتٍ «${cleanedCited}» لم أتعرَّف عليها — تحقَّق من المصدر.`);
      continue;
    }
    // Multi-word narrator with no canonical form: e.g. "أحمد بن محمد الفقيه"
    // first word matches RECOGNISED but the rest doesn't.
    if (RECOGNISED_NARRATORS.has(cleanedCited) || RECOGNISED_FULL_FORMS.has(cleanedCited)) continue;
    if (RECOGNISED_NARRATORS.has(cleanedFirst) && RECOGNISED_FULL_FORMS.has(cleanedCited)) continue;
    if (cleanedCited === cleanedFirst && RECOGNISED_NARRATORS.has(cleanedFirst)) continue;
    flagged = true;
    notes.push(`نسبت حديثًا إلى «${cleanedCited}» ولم أتعرَّف على هذا الراوي — تحقَّق من المصدر.`);
  }

  return { plausible: !flagged, flagged, notes };
}

export async function verifyAnswerAsync(text: string): Promise<VerificationReport> {
  const flags: string[] = [];
  const notes: string[] = [];
  const citedAyahs: Array<{ key: string; expected: string }> = [];

  let m: RegExpExecArray | null;
  SURAH_RE.lastIndex = 0;
  while ((m = SURAH_RE.exec(text))) {
    const surahName = (m[1] ?? "").trim();
    const ayah = toNum(m[2] ?? "0");
    // A passage of several verses ("البقرة: ١٨٣-١٨٥", as the server writes a
    // verified range) is compared with all of them together.
    const lastAyah = m[3] ? Math.max(ayah, Math.min(toNum(m[3]), ayah + 20)) : ayah;
    const sid = SURAH_NUM[surahName];
    if (!sid) continue;
    const map = await buildQuranVerses();
    if (!map) continue;
    const key = lastAyah > ayah ? `${sid}:${ayah}-${lastAyah}` : `${sid}:${ayah}`;
    const parts: string[] = [];
    for (let n = ayah; n <= lastAyah; n += 1) {
      const verse = map.get(`${sid}:${n}`);
      if (verse) parts.push(verse);
    }
    const expected = parts.length === lastAyah - ayah + 1 ? parts.join(" ") : undefined;
    if (expected) citedAyahs.push({ key, expected });
    if (!expected) {
      flags.push(`referenced verse سورة ${surahName}:${ayah} but no such ayah in local mushaf`);
      notes.push(`سورة ${surahName} ${ayah} — لم أعثر عليها في المصحف المحلي، تحقَّق من المصدر.`);
    }
  }
  // Verify only a single explicitly marked Quran quote paired with a single
  // recognized surah:ayah citation. When a marked quote cannot be paired or
  // is too short for a confident comparison, surface that uncertainty instead
  // of silently treating it as verified.
  const quoteMatches = Array.from(text.matchAll(/﴿([^﴿﴾]+)﴾/g));
  if (quoteMatches.length > 0) {
    if (citedAyahs.length === 1 && quoteMatches.length === 1) {
      const quote = normalizeQuranQuote(quoteMatches[0]?.[1] ?? "");
      const verse = normalizeQuranQuote(citedAyahs[0]!.expected);
      if (quote.length >= 10 && verse && !verse.includes(quote)) {
        flags.push(`quoted Quran text does not match ${citedAyahs[0]!.key}`);
        notes.push("الاقتباس القرآني لا يطابق نص الآية المحلية المشار إليها — تحقَّق من النص والمرجع.");
      } else if (quote.length < 10 || !verse) {
        notes.push("يتضمن الرد اقتباسًا قرآنيًا لم أتمكن من مطابقته بثقة مع آية واحدة — تحقَّق من النص والمرجع.");
      }
    } else {
      notes.push("يتضمن الرد اقتباسًا قرآنيًا لم أتمكن من مطابقته بثقة مع آية واحدة — تحقَّق من النص والمرجع.");
    }
  }
  // Combine with hadith attribution verification.
  const hv = verifyHadith(text);
  if (hv.flagged) {
    for (const n of hv.notes) notes.push(n);
  }
  notes.push(...await verifyMarkedHadithBlocks(text));
  HADITH_BLOCK_RE.lastIndex = 0;
  notes.push(...unverifiedHadithAttributionNotes(text.replace(HADITH_BLOCK_RE, "")));
  return { flagged: flags.length > 0 || notes.length > 0, notes };
}
