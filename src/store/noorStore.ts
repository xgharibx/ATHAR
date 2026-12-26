import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { isDailySection } from "@/lib/dailySections";
import { keepMatchingTypes, readSaved, setAsideSave } from "@/lib/safePersist";
import type { CustomAdhkarPack } from "@/data/types";
import { createDhikrItemId, dhikrStateKey, newDhikrItemId } from "@/lib/dhikrItemIdentity";
import type { CustomReminder } from "@/data/reminderTypes";
import { getIbadahDateKey, getLocalDateKey } from "@/lib/dayBoundaries";
import { customCounterKey, isQuickSebhaPhrase } from "@/lib/sebhaCustom";
import {
  idbSetHadithBookmark,
  idbSetHadithProgress,
  idbSetHadithNote,
  idbDeleteHadithNote,
  idbSetHadithMemoCard,
  idbGetAllHadithBookmarks,
  idbGetAllHadithProgress,
  idbGetAllHadithNotes,
  idbGetAllHadithMemoCards,
  migrateHadithStateToIDB,
  idbReplaceHadithState,
} from "@/lib/hadithIDB";
import { adoptDataPacks, exportDataPacks, type NoorPack } from "@/data/packs";
import { adoptQuran2, exportQuran2 } from "@/quran2/store";
import { adoptHifz2, exportHifz2 } from "@/hifz2/travel";
import { adoptHadithPrefs, exportHadithPrefs } from "@/lib/hadithPrefs";
import { saveCustomReminders } from "@/lib/reminderStorage";
import { rememberThemeForFirstPaint } from "@/lib/themeBootstrap";
import { nextMemoCard, type HadithMemoCard } from "@/data/hadithTypes";
import type { VideoLibraryProgress } from "@/data/videoLibraryTypes";
import { foldTopics, channelNameStopwords } from "@/lib/shortsTopics";
import { parsePrayerKey, parseFastKey, type Madhhab, type PlanMode } from "@/lib/qadaa";
import { sanitizeItem as sanitizeWirdItem, sanitizeLog as sanitizeWirdLog, pruneWirdLog, type WirdItem } from "@/lib/wird";
import { pruneLog as pruneMuhasabaLog } from "@/lib/muhasaba";
import { isKhatmaDateWithinPlan } from "@/lib/quranKhatma";
import { DEFAULT_DESIGN_MODE, normalizeDesignMode, normalizeUfuqLook, normalizeUfuqPalette, type DesignMode, type UfuqLook, type UfuqPalette } from "@/lib/design";
import {
  accountScopedLocalStorage,
  getAccountStorageOwner,
  isAccountStorageOwnerTransitionInProgress,
  setAccountStorageOwner,
  withAccountStorageWritesPaused,
  type AccountStorageOwner,
} from "@/lib/accountStorageScope";

/**
 * How many watched shorts to remember.
 *
 * This must exceed the size of the library, or a committed viewer starts
 * seeing repeats while thousands of clips are still unwatched: pruning drops
 * the oldest ids, and a dropped id silently reads as "never seen" again. The
 * library is ~7,551 clips, so this leaves real headroom for it to grow.
 */
const SHORTS_HISTORY_MAX = 20_000;

/**
 * v33: custom adhkar used to share one counter.
 *
 * Every custom dhikr and every quick phrase counted into the single key
 * "custom", so they all showed and moved the same number. They now key off the
 * phrase — but that would make an existing user's count look like it had been
 * wiped, because their total is sitting under the old shared key.
 *
 * So the old bucket is handed to the phrase that was selected when they left,
 * which is the one the number actually belonged to. If nothing was selected
 * there is no phrase to credit, and the value is left where it is rather than
 * guessed at.
 */
function migrateSharedCustomTasbeehCounter(state: Partial<NoorState>): Partial<NoorState> {
  const phrase = state.sebhaCustom?.phrase?.replace(/\s+/g, " ").trim();
  if (!phrase) return {};

  const key = customCounterKey(phrase);
  const out: Partial<NoorState> = {};

  const move = <T extends Record<string, number>>(map: T | undefined): T | undefined => {
    if (!map || typeof map !== "object") return undefined;
    const legacy = Number(map.custom ?? 0);
    if (!legacy || map[key] !== undefined) return undefined; // nothing to move, or already moved
    const next = { ...map, [key]: legacy } as T;
    delete (next as Record<string, number>).custom;
    return next;
  };

  const quick = move(state.quickTasbeeh);
  if (quick) out.quickTasbeeh = quick;
  const lifetime = move(state.tasbeehLifetime);
  if (lifetime) out.tasbeehLifetime = lifetime;

  // The per-day log is one level deeper: dateKey -> key -> count.
  const log = state.tasbeehDailyLog;
  if (log && typeof log === "object") {
    let touched = false;
    const nextLog: Record<string, Record<string, number>> = {};
    for (const [day, counts] of Object.entries(log)) {
      const moved = move(counts as Record<string, number>);
      nextLog[day] = moved ?? (counts as Record<string, number>);
      if (moved) touched = true;
    }
    if (touched) out.tasbeehDailyLog = nextLog;
  }

  return out;
}

/** Watched this far through counts as finished; bailed before this, as a skip. */
const FINISH_FRACTION = 0.8;
const SKIP_FRACTION = 0.15;

export type ShortsChannelStat = { plays: number; finishes: number; skips: number };

export type NoorTheme =
  | "system"
  | "dark"
  | "light"
  | "noor"
  | "midnight"
  | "forest"
  | "bees"
  | "roses"
  | "sapphire"
  | "violet"
  | "sunset"
  | "mist"
  | "bustan"
  | "waraq"
  | "fanous"
  | "sajjada"
  | "mihrab"
  | "midad"
  | "layl"
  | "teen"
  | "jura"
  | "andalus"
  | "sakina"
  | "shafaq"
  | "mushaf"
  | "sama"
  | "diwan"
  | "faham"
  /** حديقة الليل — the living night garden behind the classic design. */
  | "hadiqa";

export type ReminderSoundProfile = "birds";
export type PrayerSoundProfile = "adhan_ahmad_al_nafees";
export type PrayerAlertPrayer = "Fajr" | "Dhuhr" | "Asr" | "Maghrib" | "Isha";
export type PrayerAlertPreferences = Record<PrayerAlertPrayer, boolean>;
export type HomeWidgetKey = "prayer" | "hadith" | "wisdom" | "smart" | "checklist" | "dailyStep" | "tasbeeh" | "dailyWird" | "dailyVerse" | "quests";

export type { HadithMemoCard } from "@/data/hadithTypes";

export type Preferences = {
  theme: NoorTheme;
  /** «الكلاسيكي» or the new «أفق» design (src/lib/design.ts). Absent means classic. */
  designMode?: DesignMode;
  /** The classic design last used, for the quick switch back from «أفق». */
  lastClassicDesign?: "classic" | "classic-new";
  /** «أفق» palette: follow the phone or the prayer times, or always day / night. */
  ufuqPalette?: UfuqPalette;
  /** The look inside «أفق»: the living garden (default) or plain paper. */
  ufuqLook?: UfuqLook;
  /** The garden moves (wind, fireflies…); off draws it still. */
  gardenLive?: boolean;
  fontScale: number; // 0.9 - 1.6
  lineHeight: number; // 1.6 - 2.4
  quranFontScale: number; // 0.9 - 1.6
  quranLineHeight: number; // 1.8 - 3.0
  quranPageSize: number; // ayahs per page
  quranHideMarkers: boolean;
  quranTheme: "default" | "sepia" | "midnight" | "parchment" | "forest" | "rose" | "ocean" | "desert" | "dawn";
  quranLetterSpacing: number; // em, 0 - 0.12
  quranWordSpacing: number;   // em, 0 - 0.25
  quranScrollMode: "page" | "scroll";
  quranDailyGoal: number; // ayahs per day goal
  quranReciter: string;   // everyayah.com folder name, e.g. "Alafasy_128kbps"
  quranMushafPage?: number; // last-read mushaf page (1-604)
  mushafFontScale?: number; // mushaf reader font scale 0.7–1.6
  mushafInlineTafseer?: boolean; // persist inline tafseer toggle
  mushafWbwMode?: boolean; // persist word-by-word translation toggle
  mushafTajweedMode?: boolean; // persist tajweed color coding toggle
  mushafCleanMode?: boolean; // premium minimal borderless reading layout (default on)
  mushafShowTranslation?: boolean; // master toggle for translation overlay in Mushaf
  quranTranslationId?: "saheeh" | "yusuf_ali" | "jalandhry";
  quranSortMode?: "mushaf" | "progress" | "recent" | "unread" | "nearly";
  quranFilterJuz?: number | null;
  quranFilterRevelation?: "all" | "meccan" | "medinan" | null;
  showBenefits: boolean;
  stripDiacritics: boolean;
  enable3D: boolean;
  enableHaptics: boolean;
  hapticStrength?: "off" | "light" | "medium" | "strong";
  tasbeehSoundEnabled: boolean;
  reduceMotion: boolean;
  transparentMode: boolean;
  clearReading: boolean;
  /** Keep the screen on while reading the Mushaf, counting tasbeeh or reciting. */
  keepScreenAwake: boolean;
  customAccent?: string; // override --accent, e.g. "#ff5555"
  arabicFont?: "noto_naskh" | "amiri" | "hafs"; // Se1
  uiLanguage?: "ar" | "en"; // Se3
  textDir?: "auto" | "rtl" | "ltr"; // Se4
  homeWidgetsOrder?: HomeWidgetKey[]; // Se5
  biometricLock?: boolean; // Se8
  autoAdvanceDhikr: boolean; // scroll to next card on item completion
  homeWidgets: Record<HomeWidgetKey, boolean>;
  prayerCalcMethod: number; // 1-23 AlAdhan method, default 5 (Egyptian)
  asrMadhab: 0 | 1; // 0=Shafi'i, 1=Hanafi
  /** Minutes added to (or taken from) each prayer's calculated time, −30…30. */
  prayerTimeAdjust?: Partial<Record<PrayerAlertPrayer, number>>;
  /** Days added to the calculated Hijri date (−2…2), to match the local moon sighting. */
  hijriOffsetDays?: number;
  prayerLocationFollow?: boolean; // update the saved location when the person has travelled (src/lib/travelLocation.ts); on unless turned off
  homeStripOrder?: string[]; // ordered IDs of azkar strip cards
  mushafTextColor?: string; // custom Mushaf text colour hex
  bgVibrancyBoost?: boolean; // boost background vibrancy
  tasbeehStreakEnabled?: boolean; // track daily tasbih streak
  tasbeehDailyGoal?: number; // target per day (0 = off)
  tasbeehVolumeKeysEnabled?: boolean; // volume up/down counts (Android)
  tasbeehSoundProfile?: "chime_bell" | "soft_ping" | "rising_3" | "single_tap";
  tasbeehMascotEnabled?: boolean; // show decorative per-dhikr icon
};

export type CustomDhikr = {
  id: string;
  phrase: string;
  transliteration?: string;
  target: number;
  color: string; // accent hex
  createdAt: string;
};

export type SoundProfile = "chime_bell" | "soft_ping" | "rising_3" | "single_tap";

export type SebhaSession = {
  dhikrKey: string;
  dhikrLabel: string;
  count: number;
  target: number | null; // null = tally mode
  timestamp: string; // ISO
};

export type Reminders = {
  enabled: boolean;
  soundProfile: ReminderSoundProfile;
  prayerSoundProfile: PrayerSoundProfile;
  prayerAlertsEnabled: boolean;
  prayerAlerts: PrayerAlertPreferences;
  morningEnabled: boolean;
  morningTime: string; // HH:MM
  eveningEnabled: boolean;
  eveningTime: string; // HH:MM
  dailyWirdEnabled: boolean;
  dailyWirdTime: string; // HH:MM
  khatmaEnabled: boolean;
  khatmaTime: string; // HH:MM
  tasbeehEnabled: boolean; // N6 — tasbeeh & istighfar nudge
  tasbeehTime: string; // HH:MM
  dailyHadithNotif: boolean; // Phase 10 — daily hadith at Fajr
  iqamaOffsets: Record<PrayerAlertPrayer, number>; // minutes after adhan per prayer
  prayerLiveActivity: boolean; // next-prayer countdown outside the app: iOS Live Activity, Android ongoing notification
  ramadanCountdown?: boolean; // in Ramadan the countdown is to iftar and the end of suhoor; on unless turned off
  /** The Adhan as a real alarm that rings on silent (src/lib/adhanAlarm.ts). Off unless chosen. */
  adhanAlarm?: AdhanAlarmPreferences;
  /** Android: Do Not Disturb for a few minutes from each Adhan (src/lib/prayerSilence.ts). */
  prayerSilence?: PrayerSilencePreferences;
};

export type PrayerSilencePreferences = { enabled: boolean; minutes: number };

export type AdhanAlarmPreferences = { enabled: boolean; prayers: PrayerAlertPreferences };

// L1: Friends leaderboard
export type LocalFriend = {
  id: string;
  alias: string;
  score: number;
  dhikr: number;
  quran: number;
  prayers: number;
  addedAt: string;
};

// L2: Group khatma
export type GroupKhatmaMember = {
  memberId: string;
  name: string;
  assignedJuz: number[];
  completedJuz: number[];
};

export type SharedKhatmaKeys = { code: string; memberToken: string | null; ownerToken: string | null; name?: string };

export type GroupKhatmaState = {
  groupId: string;
  groupName: string;
  members: GroupKhatmaMember[];
  createdAt: string;
};

// L3: Weekly challenge
export type WeeklyChallengeType = "al_kahf" | "morning_adhkar_5days" | "evening_adhkar_5days" | "wird_5days";

export type WeeklyChallengeState = {
  type: WeeklyChallengeType;
  weekISO: string; // date of the week's Saturday (src/lib/weeklyChallenge.ts)
  progress: Record<string, boolean>; // dateISO -> done
  completed: boolean;
};

export type ExportBlobV1 = {
  version: 1;
  exportedAt: string;
  prefs: Preferences;
  reminders?: Reminders;
  progress: Record<string, number>;
  favorites: Record<string, boolean>;
  migratedDhikrStateKeys?: Record<string, boolean>;
  libraryFavorites?: Record<string, boolean>;
  activity: Record<string, number>;
  quickTasbeeh?: Record<string, number>;
  sebhaSessions?: SebhaSession[];
  sebhaCustom?: { phrase: string; target: number } | null;
  tasbeehLifetime?: Record<string, number>;
  tasbeehDailyLog?: Record<string, Record<string, number>>;
  tasbeehDayTotals?: Record<string, number>;
  shortsSeen?: Record<string, number>;
  shortsHiddenChannels?: Record<string, boolean>;
  shortsChannelStats?: Record<string, ShortsChannelStat>;
  shortsTopicAffinity?: Record<string, number>;
  qadaaOwed?: Record<string, number>;
  qadaaDone?: Record<string, number>;
  qadaaDayTotals?: Record<string, number>;
  qadaaDayKinds?: Record<string, number>;
  qadaaSettings?: QadaaSettings;
  muhasabaLog?: Record<string, number>;
  muhasabaGender?: "male" | "female" | null;
  muhasabaHidden?: Record<string, boolean>;
  wirdItems?: Record<string, WirdItem>;
  wirdLog?: Record<string, number>;
  sebhaCustomList?: Array<{ id: string; phrase: string; transliteration?: string; target: number; color: string; createdAt: string }>;
  tasbeehStreak?: number;
  tasbeehStreakBest?: number;
  tasbeehLastActiveDate?: string | null;
  tasbeehDailyGoal?: number;
  tasbeehGoalCelebratedDate?: string | null;
  asmaHusnaCounts?: Record<number, number>;
  prayerLog?: Record<string, Record<string, boolean>>;
  favoriteCities?: Array<{ id: string; city: string; country: string; label: string }>;
  quranBookmarks?: Record<string, boolean>;
  quranLastRead?: { surahId: number; ayahIndex: number } | null;
  quranNotes?: Record<string, string>;
  quranHighlights?: Record<string, string>; // key: `${surahId}:${ayahIndex}` → "gold"|"green"|"blue"|"red"
  quranReadingHistory?: Record<string, number>;
  quranStreak?: number;
  quranLastReadDate?: string | null;
  quranDailyAyahs?: Record<string, number>;
  quranReviewedPages?: Record<string, string[]>; // dateISO -> mushaf page numbers reviewed
  reviewedPagesToday?: string[];
  sectionItemOrder?: Record<string, number[]>;
  dailyWirdDone?: Record<string, boolean>;
  dailyWirdStartISO?: string | null;
  khatmaStartISO?: string | null;
  khatmaDays?: number | null;
  khatmaScheduleVersion?: 1 | 2 | null;
  khatmaDone?: Record<string, boolean>;
  lastDailyResetISO?: string | null;
  lastCivilResetISO?: string | null;
  lastIbadahResetISO?: string | null;
  lastKnownFajrTime?: string | null;
  dailyChecklist?: Record<string, Record<string, boolean>>;
  dailyBetterStepDone?: Record<string, boolean>;
  hadithBookmarks?: Record<string, boolean>;
  hadithProgress?: Record<string, number>;
  hadithNotes?: Record<string, string>; // key: `${bookKey}:${n}`
  hadithMemoCards?: Record<string, HadithMemoCard>; // key: `${bookKey}:${n}`
  videoLibraryProgress?: Record<string, VideoLibraryProgress>;
  videoLibraryBookmarks?: Record<string, boolean>;
  videoLibraryLastVideoId?: string | null;
  sectionCompletions?: Record<string, string[]>;
  customPacks?: CustomAdhkarPack[];
  dataPacks?: NoorPack[];
  /** «القرآن الكريم»: memorisation, where you stopped and the section's settings. */
  quran2?: unknown;
  /** «الحفظ والتسميع», line by line (hifz2/rows.ts). There once `travelReady` has been waited for. */
  hifz2?: unknown;
  /** Hadith folders, reading plan and saved rows' text (lib/hadithPrefs.ts). */
  hadithPrefs?: unknown;
  customReminders?: CustomReminder[];
  customReminderTemplatesSeen?: Record<string, boolean>;
  onboardingDone?: boolean;
  weeklyReportSentISO?: string | null;
};

type NoorState = {
  prefs: Preferences;
  reminders: Reminders;
  progress: Record<string, number>; // catalog key: `${sectionId}:${index}`; custom key: `${sectionId}:item:${itemId}`
  favorites: Record<string, boolean>;
  migratedDhikrStateKeys: Record<string, boolean>;
  libraryFavorites: Record<string, boolean>; // key: `${collectionId}:${entryId}`
  videoLibraryProgress: Record<string, VideoLibraryProgress>; // key: videoId
  videoLibraryBookmarks: Record<string, boolean>; // key: videoId
  videoLibraryLastVideoId: string | null;
  activity: Record<string, number>; // dateISO -> actions count
  sectionItemOrder: Record<string, number[]>; // sectionId -> ordered original indexes
  lastCivilResetISO: string | null;
  lastIbadahResetISO: string | null;
  // Last Fajr clock ("HH:mm") seen by ensureDailyResets — lets store actions
  // (e.g. recordQuranRead) attribute activity to the same ibaadah-day boundary
  // the rest of the app uses, without threading prayer times through them.
  lastKnownFajrTime: string | null;

  // Home quick tasbeeh
  quickTasbeeh: Record<string, number>; // key: string -> count
  incQuickTasbeeh: (key: string, target?: number) => number;
  resetQuickTasbeeh: (key: string) => void;
  resetAllQuickTasbeeh: () => void;

  // C8: Lifetime tasbeeh tracker
  tasbeehLifetime: Record<string, number>;
  incTasbeehLifetime: (key: string) => void;

  // 6C: Daily tasbeeh log for weekly stats
  tasbeehDailyLog: Record<string, Record<string, number>>; // dateKey → {phraseKey → count}
  /**
   * Total tasbeeh taps per IBAADAH day (Fajr boundary), uncapped.
   *
   * The leaderboard needs a source that is both uncapped and aligned to the
   * same day boundary it scores. `quickTasbeeh` is Fajr-aligned but stops at
   * the user's sebha target, and `tasbeehDailyLog` is uncapped but keyed by the
   * civil day. Neither could answer "how much tasbeeh today" correctly, which
   * is why only the first 33 ever reached the board.
   */
  tasbeehDayTotals: Record<string, number>;
  /**
   * Shorts already watched: videoId → epoch ms.
   *
   * The feed refuses to replay anything in here while unwatched clips remain,
   * so reopening never lands on the same video. Pruned to the most recent
   * 4,000 so it cannot grow without bound.
   */
  shortsSeen: Record<string, number>;
  markShortSeen: (videoId: string) => void;
  /** Channels the viewer asked not to see in the shorts feed. */
  shortsHiddenChannels: Record<string, boolean>;
  toggleShortsChannelHidden: (channelId: string) => void;
  /** channelId → "plays|finishes|skips", the engagement the ranker learns from. */
  shortsChannelStats: Record<string, ShortsChannelStat>;
  /** Normalised title word → how much this viewer engages with it. */
  shortsTopicAffinity: Record<string, number>;
  recordShortWatch: (w: {
    channelId: string;
    title: string;
    fraction: number;
    channelNames?: readonly string[];
  }) => void;
  /**
   * Qadaa of missed prayers and fasts. `owed` is what the person says they owe,
   * `done` is what they have made up. They are separate on purpose: `done` only
   * ever counts real acts, so it merges across devices by adding, while `owed` is
   * a statement the person can correct, so the latest one wins. Remaining is
   * owed - done. Keys are `p:<prayer>` and `f:<hijri year of the Ramadan>`.
   */
  qadaaOwed: Record<string, number>;
  qadaaDone: Record<string, number>;
  /** Made up per ibadah day, for the pace, the streak and the chart. */
  qadaaDayTotals: Record<string, number>;
  /**
   * Made up per ibadah day AND per prayer ("2026-10-17|p:fajr" -> 1), which is
   * what lets the page show "Fajr 0/1, Dhuhr 1/1" against today's quota. Only
   * the last few weeks are kept; the long history is qadaaDayTotals.
   */
  qadaaDayKinds: Record<string, number>;
  qadaaSettings: QadaaSettings;
  setQadaaOwed: (patch: Record<string, number>) => void;
  logQadaa: (key: string, n?: number) => void;
  /** One of each key, atomically - "a full day of qadaa". */
  logQadaaBatch: (keys: string[]) => void;
  undoQadaa: (key: string) => void;
  setQadaaSettings: (patch: Partial<QadaaSettings>) => void;
  resetQadaa: () => void;
  /** Self-accounting table: "<day>|<deed>" -> rung reached (0 = missed); absent = not recorded. */
  muhasabaLog: Record<string, number>;
  muhasabaGender: "male" | "female" | null;
  muhasabaHidden: Record<string, boolean>;
  setMuhasaba: (day: string, deedId: string, level: number | null) => void;
  setMuhasabaGender: (g: "male" | "female" | null) => void;
  toggleMuhasabaHidden: (deedId: string) => void;
  /** The person's own awrad and what was done on each day (counts add across devices). */
  wirdItems: Record<string, WirdItem>;
  wirdLog: Record<string, number>;
  upsertWirdItem: (item: WirdItem) => void;
  removeWirdItem: (id: string) => void;
  adjustWird: (id: string, delta: number, day?: string) => void;
  incTasbeehDailyLog: (dateKey: string, key: string) => void;
  // Widget bridge: bulk-merge home-screen widget tasbeeh counts into stats
  mergeWidgetTasbeeh: (dateKey: string, counts: Record<string, number>) => void;

  // Sebha sessions history
  sebhaSessions: SebhaSession[];
  addSebhaSession: (s: SebhaSession) => void;
  clearSebhaSessions: () => void;

  // Sebha goal target
  sebhaTarget: number;
  setSebhaTarget: (t: number) => void;

  // Sebha selected dhikr (persisted across sessions)
  sebhaSelected: string;
  setSebhaSelected: (v: string) => void;

  // Sebha custom dhikr
  sebhaCustom: { phrase: string; target: number } | null;
  setSebhaCustom: (v: { phrase: string; target: number } | null) => void;

  // Sebha multi-custom-dhikr list (CRUD + reorder)
  sebhaCustomList: CustomDhikr[];
  addSebhaCustomItem: (item: Omit<CustomDhikr, "id" | "createdAt">) => string;
  updateSebhaCustomItem: (id: string, patch: Partial<Omit<CustomDhikr, "id" | "createdAt">>) => void;
  deleteSebhaCustomItem: (id: string) => void;
  reorderSebhaCustomList: (id: string, direction: "up" | "down") => void;

  // Streak tracking
  tasbeehStreak: number;
  tasbeehStreakBest: number;
  tasbeehLastActiveDate: string | null;
  recordTasbeehActivity: (dateKey: string) => void;

  // Daily goal
  tasbeehDailyGoal: number; // 0 = off
  setTasbeehDailyGoal: (n: number) => void;
  tasbeehGoalCelebratedDate: string | null;
  markTasbeehGoalCelebrated: (dateKey: string) => void;

  // Per-name Asma Husna counts (1..99)
  asmaHusnaCounts: Record<number, number>;
  incAsmaHusnaCount: (id: number, target?: number) => number;

  // Prayer log (P9)
  prayerLog: Record<string, Record<string, boolean>>; // dateISO -> prayerName -> prayed
  setPrayerLogged: (dateISO: string, prayer: string, done: boolean) => void;
  clearPrayerLog: () => void;

  // Favorite cities (P2)
  favoriteCities: Array<{ id: string; city: string; country: string; label: string }>;
  addFavoriteCity: (c: { id: string; city: string; country: string; label: string }) => void;
  removeFavoriteCity: (id: string) => void;

  // Custom adhan ringtone base64 (P4)
  customAdhanBase64: string | null;
  setCustomAdhanBase64: (v: string | null) => void;

  // Quran
  quranBookmarks: Record<string, boolean>; // key: `${surahId}:${ayahIndex}`
  toggleQuranBookmark: (surahId: number, ayahIndex: number) => void;
  quranLastRead: { surahId: number; ayahIndex: number } | null;
  setQuranLastRead: (surahId: number, ayahIndex: number) => void;

  quranNotes: Record<string, string>; // key: `${surahId}:${ayahIndex}`
  setQuranNote: (surahId: number, ayahIndex: number, note: string) => void;
  clearQuranNote: (surahId: number, ayahIndex: number) => void;

  quranHighlights: Record<string, string>; // key: `${surahId}:${ayahIndex}` → "gold"|"green"|"blue"|"red"
  setQuranHighlight: (surahId: number, ayahIndex: number, color: string | null) => void;

  // Tracks furthest ayah reached per surah (surahId string -> max ayahIndex)
  quranReadingHistory: Record<string, number>;
  /** Days al-Kahf was read to its last verse (for the weekly challenge); the latest few. */
  kahfReadOn: string[];

  // Quran reading streak
  quranStreak: number;
  quranLastReadDate: string | null; // ISO date
  quranDailyAyahs: Record<string, number>; // dateISO -> ayahs read that day
  reviewedPagesToday: string[]; // mushaf page numbers already reviewed today
  markQuranPageReviewed: (page: number) => void;
  recordQuranRead: (count?: number) => void;

  // Daily Wird
  dailyWirdDone: Record<string, boolean>; // dateISO -> done
  setDailyWirdDone: (dateISO: string, done: boolean) => void;
  dailyWirdStartISO: string | null;
  setDailyWirdStartISO: (dateISO: string) => void;

  // Daily Muslim checklist and growth step
  dailyChecklist: Record<string, Record<string, boolean>>; // dateISO -> itemId -> done
  toggleDailyChecklist: (dateISO: string, itemId: string, done?: boolean) => void;
  resetDailyChecklist: (dateISO: string) => void;
  dailyBetterStepDone: Record<string, boolean>; // dateISO -> done
  setDailyBetterStepDone: (dateISO: string, done: boolean) => void;

  // Khatma plan
  khatmaStartISO: string | null;
  khatmaDays: number | null;
  /** Missing/null means a plan created before balanced schedules (legacy v1). */
  khatmaScheduleVersion: 1 | 2 | null;
  khatmaDone: Record<string, boolean>; // dateISO -> done
  setKhatmaPlan: (opts: { startISO: string; days: number }) => void;
  setKhatmaDone: (dateISO: string, done: boolean) => void;
  resetKhatma: () => void;

  setPrefs: (partial: Partial<Preferences>) => void;
  setReminders: (partial: Partial<Reminders>) => void;

  increment: (opts: { sectionId: string; index: number; target: number; itemId?: string }) => number;
  decrement: (opts: { sectionId: string; index: number; target?: number; itemId?: string }) => number;
  setItemCount: (opts: { sectionId: string; index: number; count: number; itemId?: string }) => void;
  resetItem: (sectionId: string, index: number, target?: number, itemId?: string) => void;
  resetSection: (sectionId: string) => void;

  toggleFavorite: (sectionId: string, index: number, itemId?: string) => void;
  migrateDhikrItemState: (sectionId: string, items: Array<{ index: number; itemId: string }>) => void;
  toggleLibraryFavorite: (collectionId: string, entryId: string) => void;
  setVideoProgress: (videoId: string, opts: { seconds: number; duration: number; completed?: boolean }) => void;
  markVideoComplete: (videoId: string, duration?: number) => void;
  toggleVideoBookmark: (videoId: string) => void;
  resetVideoProgress: (videoId?: string) => void;
  setVideoLastVideo: (videoId: string | null) => void;
  moveSectionItem: (sectionId: string, fromDisplayIndex: number, toDisplayIndex: number, itemCount: number) => void;
  resetSectionItemOrder: (sectionId: string) => void;

  bumpActivityToday: () => void;
  ensureDailyResets: (fajrTime?: string | null) => void;

  exportState: () => ExportBlobV1;
  importState: (blob: ExportBlobV1) => Promise<void>;

  // Targeted resets (Phase 37)
  resetAdhkarProgress: () => void;
  resetQuranData: () => void;
  resetPrefs: () => void; // Se6

  // L1: Local friends leaderboard
  localFriends: LocalFriend[];
  addLocalFriend: (f: LocalFriend) => void;
  removeLocalFriend: (id: string) => void;

  // L2: Group khatma
  groupKhatma: GroupKhatmaState | null;
  /** Shared group khatmas this phone belongs to: their codes and its keys (server: functions/khatma). */
  sharedKhatmas: SharedKhatmaKeys[];
  saveSharedKhatma: (keys: SharedKhatmaKeys) => void;
  forgetSharedKhatma: (code: string) => void;
  setGroupKhatma: (g: GroupKhatmaState | null) => void;
  toggleGroupKhatmaJuz: (memberId: string, juzNum: number) => void;

  // L3: Weekly challenge
  weeklyChallenge: WeeklyChallengeState | null;
  setWeeklyChallenge: (c: WeeklyChallengeState | null) => void;
  toggleWeeklyChallengeDay: (dateISO: string) => void;

  // I7: Weekly report notification
  weeklyReportSentISO: string | null;
  setWeeklyReportSentISO: (iso: string) => void;

  // De4: Onboarding
  onboardingDone: boolean;
  setOnboardingDone: (done: boolean) => void;

  // UX-only
  lastCelebrationAt: number;
  setLastCelebrationAt: (ts: number) => void;

  lastVisitedSectionId: string | null;
  /**
   * Where the reader had got to in each section, so re-opening resumes rather
   * than restarting. Stamped with the ibaadah day it belongs to: once the day
   * turns over the counters are cleared, and resuming into the middle of a
   * section that now reads zero would be worse than starting at the top.
   */
  sectionResume: Record<string, { index: number; dayKey: string }>;
  setSectionResume: (sectionId: string, index: number, dayKey: string) => void;
  setLastVisitedSectionId: (sectionId: string | null) => void;

  // Hadith bookmarks + reading progress + notes
  hadithBookmarks: Record<string, boolean>; // key: `${bookKey}:${n}`
  toggleHadithBookmark: (bookKey: string, n: number) => void;
  hadithProgress: Record<string, number>; // key: bookKey → last hadith n viewed
  setHadithProgress: (bookKey: string, n: number) => void;
  hadithNotes: Record<string, string>; // key: `${bookKey}:${n}`
  setHadithNote: (bookKey: string, n: number, note: string) => void;

  // 7D: Hadith memorization SRS
  hadithMemoCards: Record<string, HadithMemoCard>; // key: `${bookKey}:${n}`
  addHadithMemoCard: (cardKey: string) => void;
  reviewHadithMemo: (cardKey: string, rating: 0 | 1 | 2 | 3) => void;

  // 3D: Custom Adhkar Packs
  customPacks: CustomAdhkarPack[];
  addCustomPack: (pack: Omit<CustomAdhkarPack, "id" | "createdAt">) => string;
  updateCustomPack: (id: string, patch: Partial<Pick<CustomAdhkarPack, "title" | "items">>) => void;
  deleteCustomPack: (id: string) => void;
  removeCustomPackItem: (packId: string, itemIndex: number) => boolean;
  removeSectionItemState: (sectionId: string, itemIndex: number, itemCountBeforeDeletion: number, itemId?: string) => void;
  updateCustomPackItem: (packId: string, itemIndex: number, patch: { text: string; count: number }, itemId?: string) => void;

  // O-3: Custom reminders created by the AI companion (`create_reminder` tool).
  // Persisted via Zustand's `persist` middleware (small, personal, must be
  // available synchronously to the AI companion's retrieval layer).
  customReminders: CustomReminder[];
  // Dismissed-template flags for custom-reminder suggestion chips (IDB-backed
  // via reminderStorage, excluded from the localStorage partialize below).
  seenTemplateIds?: Record<string, boolean>;
  addCustomReminder: (r: {
    category: CustomReminder["category"];
    title: string;
    description?: string;
    body?: string;
    icon?: string;
    repeat: CustomReminder["repeat"];
    atTimeOfDay?: string;
    dayOfWeek?: number;
    dayOfMonth?: number;
    fastingPattern?: CustomReminder["fastingPattern"];
    anchorKey?: CustomReminder["anchorKey"];
    anchorOffsetMinutes?: number;
    startDate?: string;
    endDate?: string;
    deeplink?: CustomReminder["deeplink"];
    suggestion?: string;
    enabled?: boolean;
  }) => string;
  toggleCustomReminder: (id: string, enabled: boolean) => void;
  deleteCustomReminder: (id: string) => void;

  // 3E: Section completion history (for weekly stats)
  sectionCompletions: Record<string, string[]>; // sectionId → ISO date array
  recordSectionCompletion: (sectionId: string) => void;

  // Asma Al-Husna personal tracking
  asmaHusnaMemorized: number[]; // IDs of memorized names
  toggleAsmaMemorized: (id: number) => void;
  asmaHusnaFavorites: number[]; // IDs of favorited names
  toggleAsmaFavorite: (id: number) => void;

  // Duas favorites
  duaFavorites: string[]; // IDs of favorited duas
  toggleDuaFavorite: (id: string) => void;

  // Recently visited surahs (most recent first, max 10)
  recentSurahs: number[];
  recordRecentSurah: (surahId: number) => void;
  removeRecentSurah: (surahId: number) => void;
};

export const DEFAULT_HOME_WIDGETS_ORDER: HomeWidgetKey[] = ["prayer", "hadith", "wisdom", "smart", "checklist", "dailyVerse", "dailyStep", "tasbeeh", "dailyWird", "quests"];

const DEFAULT_PREFS: Preferences = {
  theme: "forest",
  designMode: DEFAULT_DESIGN_MODE,
  fontScale: 1.05,
  lineHeight: 1.95,
  quranFontScale: 1.1,
  quranLineHeight: 2.55,
  quranPageSize: 12,
  quranHideMarkers: false,
  quranTheme: "default" as const,
  quranSortMode: "mushaf" as const,
  quranFilterJuz: null,
  quranFilterRevelation: "all" as const,
  mushafShowTranslation: false,
  quranTranslationId: "saheeh" as const,
  quranLetterSpacing: 0,
  quranWordSpacing: 0,
  quranScrollMode: "page" as const,
  quranDailyGoal: 10,
  quranReciter: "Alafasy_128kbps",
  mushafTajweedMode: true,
  showBenefits: true,
  stripDiacritics: false,
  enable3D: true,
  enableHaptics: true,
  // The count's vibration is soft unless the user picks stronger (Settings › التسبيح).
  hapticStrength: "light",
  tasbeehSoundEnabled: true,
  reduceMotion: false,
  transparentMode: true,
  clearReading: false,
  keepScreenAwake: true,
  customAccent: undefined,
  arabicFont: "noto_naskh",
  uiLanguage: "ar",
  textDir: "auto",
  homeWidgetsOrder: [...DEFAULT_HOME_WIDGETS_ORDER],
  biometricLock: false,
  autoAdvanceDhikr: true,
  prayerCalcMethod: 5,
  asrMadhab: 0,
  tasbeehStreakEnabled: true,
  tasbeehDailyGoal: 0,
  tasbeehVolumeKeysEnabled: false,
  tasbeehSoundProfile: "rising_3",
  tasbeehMascotEnabled: true,
  homeWidgets: {
    prayer: true,
    hadith: true,
    wisdom: true,
    smart: false,
    checklist: false,
    dailyStep: true,
    tasbeeh: false,
    dailyWird: false,
    dailyVerse: false,
    quests: false,
  },
};

function normalizeHomeWidgetsOrder(value: unknown): HomeWidgetKey[] {
  const VALID_KEYS: HomeWidgetKey[] = [...DEFAULT_HOME_WIDGETS_ORDER];
  if (!Array.isArray(value)) return [...VALID_KEYS];
  const seen = new Set<HomeWidgetKey>();
  const result: HomeWidgetKey[] = [];
  for (const v of value) {
    if (VALID_KEYS.includes(v as HomeWidgetKey) && !seen.has(v as HomeWidgetKey)) {
      seen.add(v as HomeWidgetKey);
      result.push(v as HomeWidgetKey);
    }
  }
  for (const k of VALID_KEYS) {
    if (!seen.has(k)) result.push(k);
  }
  return result;
}

function normalizeHomeWidgets(value: unknown): Record<HomeWidgetKey, boolean> {
  const source = value && typeof value === "object" ? value as Partial<Record<HomeWidgetKey, unknown>> : {};
  return {
    prayer: typeof source.prayer === "boolean" ? source.prayer : DEFAULT_PREFS.homeWidgets.prayer,
    hadith: typeof source.hadith === "boolean" ? source.hadith : DEFAULT_PREFS.homeWidgets.hadith,
    wisdom: typeof source.wisdom === "boolean" ? source.wisdom : DEFAULT_PREFS.homeWidgets.wisdom,
    smart: typeof source.smart === "boolean" ? source.smart : DEFAULT_PREFS.homeWidgets.smart,
    checklist: typeof source.checklist === "boolean" ? source.checklist : DEFAULT_PREFS.homeWidgets.checklist,
    dailyStep: typeof source.dailyStep === "boolean" ? source.dailyStep : DEFAULT_PREFS.homeWidgets.dailyStep,
    tasbeeh: typeof source.tasbeeh === "boolean" ? source.tasbeeh : DEFAULT_PREFS.homeWidgets.tasbeeh,
    dailyWird: typeof source.dailyWird === "boolean" ? source.dailyWird : DEFAULT_PREFS.homeWidgets.dailyWird,
    dailyVerse: typeof source.dailyVerse === "boolean" ? source.dailyVerse : true,
    quests: typeof source.quests === "boolean" ? source.quests : true,
  };
}

function normalizePrefs(value: unknown): Preferences {
  const source = value && typeof value === "object" ? value as Partial<Preferences> : {};
  const hs = source.hapticStrength;
  const validStrength: Preferences["hapticStrength"] =
    hs === "off" || hs === "light" || hs === "medium" || hs === "strong" ? hs : "light";
  return {
    ...DEFAULT_PREFS,
    ...source,
    clearReading: typeof source.clearReading === "boolean" ? source.clearReading : DEFAULT_PREFS.clearReading,
    keepScreenAwake: typeof source.keepScreenAwake === "boolean" ? source.keepScreenAwake : DEFAULT_PREFS.keepScreenAwake,
    designMode: normalizeDesignMode(source.designMode),
    lastClassicDesign: source.lastClassicDesign === "classic-new" ? "classic-new" : "classic",
    ufuqPalette: normalizeUfuqPalette(source.ufuqPalette),
    ufuqLook: normalizeUfuqLook(source.ufuqLook),
    gardenLive: typeof source.gardenLive === "boolean" ? source.gardenLive : true,
    hapticStrength: validStrength,
    homeWidgets: normalizeHomeWidgets(source.homeWidgets),
    homeWidgetsOrder: normalizeHomeWidgetsOrder(source.homeWidgetsOrder),
  };
}

const DEFAULT_REMINDERS: Reminders = {
  enabled: false,
  soundProfile: "birds",
  prayerSoundProfile: "adhan_ahmad_al_nafees",
  prayerAlertsEnabled: true,
  prayerAlerts: {
    Fajr: true,
    Dhuhr: true,
    Asr: true,
    Maghrib: true,
    Isha: true,
  },
  morningEnabled: true,
  morningTime: "07:00",
  eveningEnabled: true,
  eveningTime: "18:00",
  dailyWirdEnabled: true,
  dailyWirdTime: "21:00",
  khatmaEnabled: false,
  khatmaTime: "21:15",
  tasbeehEnabled: false,
  tasbeehTime: "13:00",
  dailyHadithNotif: false,
  iqamaOffsets: { Fajr: 20, Dhuhr: 15, Asr: 15, Maghrib: 10, Isha: 15 },
  prayerLiveActivity: false,
};

function normalizeReminderSoundProfile(value: unknown): ReminderSoundProfile {
  if (typeof value !== "string") {
    return DEFAULT_REMINDERS.soundProfile;
  }

  switch (value.trim()) {
    case "rain_calm":
    case "birds":
      return "birds";
    default:
      return DEFAULT_REMINDERS.soundProfile;
  }
}

function sanitizeOrderMap(input: unknown) {
  const src = (input ?? {}) as Record<string, unknown>;
  const out: Record<string, number[]> = {};
  for (const [sectionId, rawOrder] of Object.entries(src)) {
    if (!sectionId || !Array.isArray(rawOrder)) continue;
    const seen = new Set<number>();
    const order: number[] = [];
    for (const value of rawOrder) {
      const index = Number(value);
      if (!Number.isInteger(index) || index < 0 || seen.has(index)) continue;
      seen.add(index);
      order.push(index);
    }
    if (order.length > 0) out[sectionId] = order;
  }
  return out;
}

function normalizeSectionOrder(savedOrder: number[] | undefined, itemCount: number) {
  const seen = new Set<number>();
  const order: number[] = [];
  for (const value of savedOrder ?? []) {
    const index = Number(value);
    if (!Number.isInteger(index) || index < 0 || index >= itemCount || seen.has(index)) continue;
    seen.add(index);
    order.push(index);
  }
  for (let index = 0; index < itemCount; index += 1) {
    if (!seen.has(index)) order.push(index);
  }
  return order;
}

function sectionLayoutAfterDeletion(
  state: Pick<NoorState, "sectionItemOrder" | "sectionResume">,
  sectionId: string,
  itemIndex: number,
  itemCountBeforeDeletion: number,
): Pick<NoorState, "sectionItemOrder" | "sectionResume"> {
  if (!Number.isInteger(itemIndex) || itemIndex < 0 || !Number.isInteger(itemCountBeforeDeletion) || itemIndex >= itemCountBeforeDeletion) {
    return { sectionItemOrder: state.sectionItemOrder, sectionResume: state.sectionResume };
  }
  const oldOrder = normalizeSectionOrder(state.sectionItemOrder[sectionId], itemCountBeforeDeletion);
  const removedDisplayIndex = oldOrder.indexOf(itemIndex);
  const nextOrder = oldOrder
    .filter((index) => index !== itemIndex)
    .map((index) => index > itemIndex ? index - 1 : index);

  const sectionItemOrder = { ...state.sectionItemOrder };
  if (state.sectionItemOrder[sectionId]) {
    if (nextOrder.length > 0) sectionItemOrder[sectionId] = nextOrder;
    else delete sectionItemOrder[sectionId];
  }

  const sectionResume = { ...state.sectionResume };
  const resume = sectionResume[sectionId];
  if (resume) {
    if (nextOrder.length === 0) {
      delete sectionResume[sectionId];
    } else {
      const shift = removedDisplayIndex >= 0 && removedDisplayIndex < resume.index ? 1 : 0;
      sectionResume[sectionId] = {
        ...resume,
        index: Math.max(0, Math.min(nextOrder.length - 1, resume.index - shift)),
      };
    }
  }

  return {
    sectionItemOrder,
    sectionResume,
  };
}

function removeDhikrItemState(
  state: Pick<NoorState, "progress" | "favorites" | "migratedDhikrStateKeys" | "sectionItemOrder" | "sectionResume">,
  sectionId: string,
  itemIndex: number,
  itemCountBeforeDeletion: number,
  itemId?: string,
): Pick<NoorState, "progress" | "favorites" | "migratedDhikrStateKeys" | "sectionItemOrder" | "sectionResume"> {
  const progress = { ...state.progress };
  const favorites = { ...state.favorites };
  const migratedDhikrStateKeys = { ...state.migratedDhikrStateKeys };
  const legacyKey = `${sectionId}:${itemIndex}`;
  delete progress[legacyKey];
  delete favorites[legacyKey];
  migratedDhikrStateKeys[legacyKey] = true;
  const prefix = `${sectionId}:`;
  for (const map of [progress, favorites] as Array<Record<string, unknown>>) {
    for (const key of Object.keys(map)) {
      if (!key.startsWith(prefix)) continue;
      const rawIndex = key.slice(prefix.length);
      if (!/^(0|[1-9]\d*)$/.test(rawIndex) || Number(rawIndex) < itemCountBeforeDeletion) continue;
      delete map[key];
      migratedDhikrStateKeys[key] = true;
    }
  }
  if (itemId) {
    const stableKey = dhikrStateKey(sectionId, itemIndex, itemId);
    delete progress[stableKey];
    delete favorites[stableKey];
  }
  return {
    progress,
    favorites,
    migratedDhikrStateKeys,
    ...sectionLayoutAfterDeletion(state, sectionId, itemIndex, itemCountBeforeDeletion),
  };
}

function clearSectionItemState(
  state: Pick<NoorState, "progress" | "favorites" | "sectionItemOrder" | "sectionResume" | "sectionCompletions">,
  sectionId: string,
): Pick<NoorState, "progress" | "favorites" | "sectionItemOrder" | "sectionResume" | "sectionCompletions"> {
  const prefix = `${sectionId}:`;
  const withoutSectionKeys = <T,>(map: Record<string, T>) => Object.fromEntries(
    Object.entries(map).filter(([key]) => !key.startsWith(prefix)),
  ) as Record<string, T>;
  const sectionItemOrder = { ...state.sectionItemOrder };
  const sectionResume = { ...state.sectionResume };
  const sectionCompletions = { ...state.sectionCompletions };
  delete sectionItemOrder[sectionId];
  delete sectionResume[sectionId];
  delete sectionCompletions[sectionId];
  return {
    progress: withoutSectionKeys(state.progress),
    favorites: withoutSectionKeys(state.favorites),
    sectionItemOrder,
    sectionResume,
    sectionCompletions,
  };
}

function normalizeCustomPackItemIds(packs: CustomAdhkarPack[] | undefined): CustomAdhkarPack[] {
  if (!Array.isArray(packs)) return [];
  return packs.filter((pack) => pack && typeof pack.id === "string" && Array.isArray(pack.items))
    .map((pack) => ({
      ...pack,
      items: pack.items.map((item, index) => ({
        ...item,
        id: item.id || createDhikrItemId(`${pack.id}/custom`, index, item.text),
      })),
    }));
}

function normalizeNewCustomPackItems(items: CustomAdhkarPack["items"]): CustomAdhkarPack["items"] {
  return items.map((item) => ({
    ...item,
    id: item.id || newDhikrItemId(),
  }));
}

function migrateCustomPackIndexState(
  state: Pick<NoorState, "customPacks" | "progress" | "favorites"> & { migratedDhikrStateKeys?: Record<string, boolean> },
): Pick<NoorState, "customPacks" | "progress" | "favorites" | "migratedDhikrStateKeys"> {
  const customPacks = normalizeCustomPackItemIds(state.customPacks);
  const progress = { ...state.progress };
  const favorites = { ...state.favorites };
  const migratedDhikrStateKeys = { ...(state.migratedDhikrStateKeys ?? {}) };

  for (const pack of customPacks) {
    pack.items.forEach((item, index) => {
      const legacyKey = `${pack.id}:${index}`;
      const stableKey = dhikrStateKey(pack.id, index, item.id);
      if (!migratedDhikrStateKeys[legacyKey]) {
        if (legacyKey in progress) {
          progress[stableKey] = Math.max(toSafeInt(progress[stableKey]), toSafeInt(progress[legacyKey]));
          delete progress[legacyKey];
        }
        if (legacyKey in favorites) {
          favorites[stableKey] = Boolean(favorites[stableKey]) || Boolean(favorites[legacyKey]);
          delete favorites[legacyKey];
        }
        migratedDhikrStateKeys[legacyKey] = true;
      }
    });
  }

  return { customPacks, progress, favorites, migratedDhikrStateKeys };
}

function normalizePrayerSoundProfile(value: unknown): PrayerSoundProfile {
  if (typeof value !== "string") {
    return DEFAULT_REMINDERS.prayerSoundProfile;
  }

  switch (value.trim()) {
    case "adhan_haram":
    case "adhan_ahmad_al_nafees":
      return "adhan_ahmad_al_nafees";
    default:
      return DEFAULT_REMINDERS.prayerSoundProfile;
  }
}

function normalizePrayerAlerts(value: unknown): PrayerAlertPreferences {
  const source = value && typeof value === "object" ? value as Partial<Record<PrayerAlertPrayer, unknown>> : {};
  return {
    Fajr: typeof source.Fajr === "boolean" ? source.Fajr : DEFAULT_REMINDERS.prayerAlerts.Fajr,
    Dhuhr: typeof source.Dhuhr === "boolean" ? source.Dhuhr : DEFAULT_REMINDERS.prayerAlerts.Dhuhr,
    Asr: typeof source.Asr === "boolean" ? source.Asr : DEFAULT_REMINDERS.prayerAlerts.Asr,
    Maghrib: typeof source.Maghrib === "boolean" ? source.Maghrib : DEFAULT_REMINDERS.prayerAlerts.Maghrib,
    Isha: typeof source.Isha === "boolean" ? source.Isha : DEFAULT_REMINDERS.prayerAlerts.Isha,
  };
}

function todayISO() {
  return getLocalDateKey();
}

function toSafeInt(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.floor(n));
}

/** What the person has told Athar about their qadaa. All optional; all scalars so each merges on its own. */
export type QadaaSettings = {
  madhhab?: Madhhab | null;
  /** Witr is owed by the Hanafis; others may opt in. */
  includeWitr?: boolean;
  planMode?: PlanMode;
  /** `daily` plan: full days of qadaa per day. */
  planPerDay?: number;
  /** `byDate` plan: the date to finish by. */
  planFinishBy?: string | null;
  /** Cost of feeding one poor person one meal, for the fidya total. */
  mealCost?: number;
  /** The date qadaa was set up, so the plan does not read as "behind" before it began. */
  startedISO?: string | null;
};

const MADHHABS: readonly string[] = ["hanafi", "maliki", "shafii", "hanbali"];
const PLAN_MODES: readonly string[] = ["perFard", "daily", "byDate"];
const QADAA_MAX = 1_000_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `p:<prayer>` or `f:<hijri year>` - anything else is not ours to store. */
function isQadaaKey(key: unknown): key is string {
  return typeof key === "string" && (parsePrayerKey(key) !== null || parseFastKey(key) !== null);
}

/** A whole, non-negative count, bounded so a bad import cannot store nonsense. */
function clampQadaaCount(raw: unknown, max = QADAA_MAX): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
}

/** Counts keyed by prayer or Ramadan; drops unknown keys and non-positive values. */
function sanitizeQadaaMap(input: unknown): Record<string, number> {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(src)) {
    if (!isQadaaKey(key)) continue;
    const v = clampQadaaCount(value);
    if (v > 0) out[key] = v;
  }
  return out;
}

function sanitizeQadaaSettings(input: unknown): QadaaSettings {
  const s = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: QadaaSettings = {};
  if (s.madhhab === null || (typeof s.madhhab === "string" && MADHHABS.includes(s.madhhab))) {
    out.madhhab = s.madhhab as Madhhab | null;
  }
  if (typeof s.includeWitr === "boolean") out.includeWitr = s.includeWitr;
  if (typeof s.planMode === "string" && PLAN_MODES.includes(s.planMode)) out.planMode = s.planMode as PlanMode;
  if (typeof s.planPerDay === "number" && Number.isFinite(s.planPerDay)) {
    out.planPerDay = Math.min(100, Math.max(1, Math.floor(s.planPerDay)));
  }
  if (s.planFinishBy === null || (typeof s.planFinishBy === "string" && ISO_DATE.test(s.planFinishBy))) {
    out.planFinishBy = s.planFinishBy as string | null;
  }
  if (typeof s.mealCost === "number" && Number.isFinite(s.mealCost)) {
    out.mealCost = Math.min(100_000, Math.max(0, s.mealCost));
  }
  if (s.startedISO === null || (typeof s.startedISO === "string" && ISO_DATE.test(s.startedISO))) {
    out.startedISO = s.startedISO as string | null;
  }
  return out;
}

/** Days of per-prayer history kept; the one-number-a-day tally keeps the long view. */
const QADAA_DAYKIND_KEEP_DAYS = 21;

function dayKindKey(day: string, key: string): string {
  return `${day}|${key}`;
}

/** Drop per-prayer entries older than the window. Dates compare as strings (ISO sorts). */
function pruneDayKinds(map: Record<string, number>, today: string): Record<string, number> {
  const t = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(t)) return map;
  const cutoff = new Date(t - QADAA_DAYKIND_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(map)) {
    const day = k.split("|")[0] ?? "";
    if (day >= cutoff) out[k] = v;
  }
  return out;
}

function sanitizeQadaaDayKinds(input: unknown): Record<string, number> {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [k, value] of Object.entries(src)) {
    const [day, key] = k.split("|");
    if (!day || !key || !ISO_DATE.test(day) || !isQadaaKey(key)) continue;
    const v = clampQadaaCount(value);
    if (v > 0) out[k] = v;
  }
  return out;
}

/** The muhasaba log: "<day>|<deed>" -> rung reached (0 = recorded as missed). */
function sanitizeMuhasabaLog(input: unknown): Record<string, number> {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(src)) {
    const [day, id] = k.split("|");
    if (!day || !id || !ISO_DATE.test(day) || !/^[\w-]{1,40}$/.test(id)) continue;
    const n = Math.floor(Number(v));
    if (Number.isFinite(n) && n >= 0 && n <= 20) out[k] = n;
  }
  return out;
}

function sanitizeBoolMap(input: unknown): Record<string, boolean> {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(src)) if (/^[\w-]{1,40}$/.test(k) && v === true) out[k] = true;
  return out;
}

function sanitizeWirdItems(input: unknown): Record<string, WirdItem> {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, WirdItem> = {};
  for (const v of Object.values(src)) {
    const item = sanitizeWirdItem(v);
    if (item) out[item.id] = item;
  }
  return out;
}

function sanitizeNumberMap(input: unknown) {
  const src = (input ?? {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const key of Object.keys(src)) {
    // Guard against JS coercing object keys like NaN, undefined, null into strings
    if (key === "NaN" || key === "undefined" || key === "null" || key === "Infinity" || key === "-Infinity") continue;
    const value = toSafeInt(src[key]);
    if (value > 0) out[key] = value;
  }
  return out;
}

/**
 * T9: Normalize Quran bookmark keys to canonical `"surahId:ayahIndex"` form.
 * Strips leading zeros and ensures both parts are valid positive integers.
 */
function normalizeQuranBookmarks(input: unknown): Record<string, boolean> {
  if (!input || typeof input !== "object") return {};
  const src = input as Record<string, unknown>;
  const out: Record<string, boolean> = {};
  for (const rawKey of Object.keys(src)) {
    const [rawSurah, rawAyah] = rawKey.split(":");
    const surahId = parseInt(rawSurah ?? "", 10);
    const ayahIndex = parseInt(rawAyah ?? "", 10);
    if (!Number.isFinite(surahId) || !Number.isFinite(ayahIndex)) continue;
    if (surahId <= 0 || ayahIndex <= 0) continue;
    const canonicalKey = `${surahId}:${ayahIndex}`;
    out[canonicalKey] = Boolean(src[rawKey]);
  }
  return out;
}

/**
 * THE ibaadah day key — one source of truth.
 *
 * `ensureDailyResets` decides when a new ibaadah day has started and records it
 * in `lastIbadahResetISO`. Anything that buckets a counter by day must use that
 * same marker, or the writer and the reader can disagree.
 *
 * They did. The store bucketed by `getIbadahDateKey(now, lastKnownFajrTime)`
 * while the leaderboard bridge read by `getIbadahDateKey(now, livePrayerTimes)`.
 * Between midnight and Fajr on a device whose cached Fajr was missing or stale
 * those are DIFFERENT days, so every tasbeeh tap and every ayah read in that
 * window was written under one key and looked up under another — and scored as
 * zero. The fallback only applies before the first reset has ever run.
 */
export function ibadahDayKeyOf(state: { lastIbadahResetISO: string | null; lastKnownFajrTime: string | null }) {
  return state.lastIbadahResetISO ?? getIbadahDateKey(new Date(), state.lastKnownFajrTime);
}

export const useNoorStore = create<NoorState>()(
  persist(
    (set, get) => ({
      prefs: DEFAULT_PREFS,
      reminders: DEFAULT_REMINDERS,
      progress: {},
      favorites: {},
      migratedDhikrStateKeys: {},
      libraryFavorites: {},
      videoLibraryProgress: {},
      videoLibraryBookmarks: {},
      videoLibraryLastVideoId: null,
      activity: {},
      sectionItemOrder: {},
      lastCivilResetISO: null,
      lastIbadahResetISO: null,
      lastKnownFajrTime: null,

      quickTasbeeh: {},
      incQuickTasbeeh: (key, target = 100) => {
        get().ensureDailyResets();
        const current = toSafeInt(get().quickTasbeeh[key]);
        // Past the target the *visible* counter deliberately stops — the sebha
        // freezes once you reach your goal, and callers detect that by getting
        // back the same number they had (they use it to suppress the haptic,
        // see QuickTasbeehFab / Sebha).
        //
        // What must NOT stop is the record of the dhikr itself. This early
        // return used to sit above everything, so the lifetime total, the daily
        // log and the activity feed that drives streaks and Insights all
        // stopped with it: set a target of 33, tap 300 times, and 267 taps were
        // recorded nowhere at all. Only the goal is capped now; every tap is
        // still counted.
        const atTarget = current >= target;
        const next = atTarget ? current : current + 1;
        const dateKey = todayISO();
        // Single set() call: update quickTasbeeh + lifetime + daily log + activity
        // all at once to avoid 4 separate re-renders per tap.
        set((s) => {
          const quickTasbeeh = atTarget ? s.quickTasbeeh : { ...s.quickTasbeeh, [key]: next };
          const tasbeehLifetime = {
            ...s.tasbeehLifetime,
            [key]: (s.tasbeehLifetime[key] ?? 0) + 1,
          };
          // Prune daily log to last 21 days (local timezone, consistent with todayISO)
          const cutoffDate = new Date();
          cutoffDate.setDate(cutoffDate.getDate() - 21);
          const cutoffStr = getLocalDateKey(cutoffDate);
          const pruned: Record<string, Record<string, number>> = {};
          for (const [dk, val] of Object.entries(s.tasbeehDailyLog)) {
            if (dk >= cutoffStr) pruned[dk] = val;
          }
          const day = pruned[dateKey] ?? {};
          pruned[dateKey] = { ...day, [key]: (day[key] ?? 0) + 1 };
          const activity = {
            ...s.activity,
            [dateKey]: (s.activity[dateKey] ?? 0) + 1,
          };
          // Uncapped, Fajr-aligned running total — the leaderboard's source.
          // Bucketed by THE ibaadah day marker (see ibadahDayKeyOf) so the
          // bridge reads back exactly what was written here.
          const ibadahKey = ibadahDayKeyOf(s);
          const dayTotals: Record<string, number> = {};
          for (const [dk, v] of Object.entries(s.tasbeehDayTotals ?? {})) {
            if (dk >= cutoffStr) dayTotals[dk] = v;
          }
          dayTotals[ibadahKey] = (dayTotals[ibadahKey] ?? 0) + 1;

          return { quickTasbeeh, tasbeehLifetime, tasbeehDailyLog: pruned, activity, tasbeehDayTotals: dayTotals };
        });
        return next;
      },

      tasbeehLifetime: {},
      incTasbeehLifetime: (key) => {
        set((s) => ({ tasbeehLifetime: { ...s.tasbeehLifetime, [key]: (s.tasbeehLifetime[key] ?? 0) + 1 } }));
      },

      tasbeehDayTotals: {},
      qadaaOwed: {},
      qadaaDone: {},
      qadaaDayTotals: {},
      qadaaDayKinds: {},
      qadaaSettings: {},
      muhasabaLog: {},
      muhasabaGender: null,
      muhasabaHidden: {},
      wirdItems: {},
      wirdLog: {},
      setMuhasaba: (day, deedId, level) => {
        if (!ISO_DATE.test(day) || !/^[\w-]{1,40}$/.test(deedId)) return;
        set((st) => {
          const key = `${day}|${deedId}`;
          const next = { ...st.muhasabaLog };
          if (level === null) delete next[key];
          else next[key] = Math.min(20, Math.max(0, Math.floor(level)));
          return { muhasabaLog: pruneMuhasabaLog(next, ibadahDayKeyOf(st)) };
        });
      },
      setMuhasabaGender: (g) => set({ muhasabaGender: g === "male" || g === "female" ? g : null }),
      toggleMuhasabaHidden: (deedId) => {
        if (!/^[\w-]{1,40}$/.test(deedId)) return;
        set((st) => {
          const next = { ...st.muhasabaHidden };
          if (next[deedId]) delete next[deedId];
          else next[deedId] = true;
          return { muhasabaHidden: next };
        });
      },
      upsertWirdItem: (item) => {
        const clean = sanitizeWirdItem(item);
        if (clean) set((st) => ({ wirdItems: { ...st.wirdItems, [clean.id]: clean } }));
      },
      removeWirdItem: (id) =>
        set((st) => {
          if (!(id in st.wirdItems)) return {};
          const items = { ...st.wirdItems };
          delete items[id];
          const log = Object.fromEntries(Object.entries(st.wirdLog).filter(([k]) => k.split("|")[1] !== id));
          return { wirdItems: items, wirdLog: log };
        }),
      adjustWird: (id, delta, day) =>
        set((st) => {
          const d = Math.trunc(Number(delta));
          if (!d || !(id in st.wirdItems)) return {};
          const today = day && ISO_DATE.test(day) ? day : ibadahDayKeyOf(st);
          const key = `${today}|${id}`;
          const next = Math.min(100_000, Math.max(0, (st.wirdLog[key] ?? 0) + d));
          const log = { ...st.wirdLog };
          if (next > 0) log[key] = next;
          else delete log[key];
          return { wirdLog: pruneWirdLog(log, ibadahDayKeyOf(st)) };
        }),
      setQadaaOwed: (patch) =>
        set((st) => {
          const next = { ...st.qadaaOwed };
          for (const [key, raw] of Object.entries(patch ?? {})) {
            if (!isQadaaKey(key)) continue;
            const v = clampQadaaCount(raw);
            if (v > 0) next[key] = v;
            else delete next[key];
          }
          return { qadaaOwed: next };
        }),
      logQadaa: (key, n = 1) => {
        if (!isQadaaKey(key)) return;
        const by = clampQadaaCount(n, 1000);
        if (by <= 0) return;
        set((st) => {
          const day = ibadahDayKeyOf(st);
          const dk = dayKindKey(day, key);
          return {
            qadaaDone: { ...st.qadaaDone, [key]: (st.qadaaDone[key] ?? 0) + by },
            qadaaDayTotals: { ...st.qadaaDayTotals, [day]: (st.qadaaDayTotals[day] ?? 0) + by },
            qadaaDayKinds: pruneDayKinds({ ...st.qadaaDayKinds, [dk]: (st.qadaaDayKinds[dk] ?? 0) + by }, day),
          };
        });
      },
      logQadaaBatch: (keys) => {
        const valid = (keys ?? []).filter(isQadaaKey);
        if (!valid.length) return;
        set((st) => {
          const day = ibadahDayKeyOf(st);
          const done = { ...st.qadaaDone };
          const kinds = { ...st.qadaaDayKinds };
          for (const k of valid) {
            done[k] = (done[k] ?? 0) + 1;
            const dk = dayKindKey(day, k);
            kinds[dk] = (kinds[dk] ?? 0) + 1;
          }
          return {
            qadaaDone: done,
            qadaaDayTotals: { ...st.qadaaDayTotals, [day]: (st.qadaaDayTotals[day] ?? 0) + valid.length },
            qadaaDayKinds: pruneDayKinds(kinds, day),
          };
        });
      },
      undoQadaa: (key) => {
        if (!isQadaaKey(key)) return;
        set((st) => {
          const had = st.qadaaDone[key] ?? 0;
          if (had <= 0) return {};
          const done = { ...st.qadaaDone };
          if (had - 1 > 0) done[key] = had - 1;
          else delete done[key];
          // Daily history is per key. Only reduce today's total when this
          // exact prayer/fast was logged today; an unrelated same-day entry
          // must survive undoing an older completion.
          const day = ibadahDayKeyOf(st);
          const totals = { ...st.qadaaDayTotals };
          const kinds = { ...st.qadaaDayKinds };
          const dk = dayKindKey(day, key);
          const todayKindCount = kinds[dk] ?? 0;
          if (todayKindCount > 0) {
            const todayTotal = totals[day] ?? 0;
            if (todayTotal > 1) totals[day] = todayTotal - 1;
            else delete totals[day];

            if (todayKindCount > 1) kinds[dk] = todayKindCount - 1;
            else delete kinds[dk];
          }
          return { qadaaDone: done, qadaaDayTotals: totals, qadaaDayKinds: kinds };
        });
      },
      setQadaaSettings: (patch) =>
        set((st) => ({ qadaaSettings: sanitizeQadaaSettings({ ...st.qadaaSettings, ...(patch ?? {}) }) })),
      resetQadaa: () =>
        set({ qadaaOwed: {}, qadaaDone: {}, qadaaDayTotals: {}, qadaaDayKinds: {}, qadaaSettings: {} }),
      shortsChannelStats: {},
      shortsTopicAffinity: {},
      /**
       * What actually happened on a clip, folded into the two things the
       * ranker can learn from: whether this channel holds attention, and which
       * subjects do.
       *
       * Stored as per-channel totals and per-word weights rather than a row
       * per video — six channels and a few hundred words, instead of a history
       * that grows without bound and has to sync.
       */
      recordShortWatch: ({ channelId, title, fraction, channelNames }) =>
        set((st) => {
          const prev = st.shortsChannelStats[channelId] ?? { plays: 0, finishes: 0, skips: 0 };
          const finished = fraction >= FINISH_FRACTION;
          const skipped = fraction < SKIP_FRACTION;
          const stat: ShortsChannelStat = {
            plays: prev.plays + 1,
            finishes: prev.finishes + (finished ? 1 : 0),
            skips: prev.skips + (skipped ? 1 : 0),
          };
          // Watching to the end is the strongest implicit signal short-form
          // video has; bailing in the first couple of seconds is the clearest
          // negative one. Everything between them says very little, so it
          // moves nothing rather than adding noise.
          const delta = finished ? 1 : skipped ? -1 : 0;
          const stop = channelNames ? channelNameStopwords(channelNames) : undefined;
          return {
            shortsChannelStats: { ...st.shortsChannelStats, [channelId]: stat },
            shortsTopicAffinity: delta
              ? foldTopics(st.shortsTopicAffinity, title, delta, stop)
              : st.shortsTopicAffinity,
          };
        }),

      shortsHiddenChannels: {},
      toggleShortsChannelHidden: (channelId) =>
        set((s) => ({
          shortsHiddenChannels: {
            ...s.shortsHiddenChannels,
            [channelId]: !s.shortsHiddenChannels[channelId],
          },
        })),

      shortsSeen: {},
      markShortSeen: (videoId) =>
        set((st) => {
          if (st.shortsSeen[videoId]) return {};
          const next = { ...st.shortsSeen, [videoId]: Date.now() };
          const keys = Object.keys(next);
          if (keys.length > SHORTS_HISTORY_MAX) {
            // Drop the oldest so a heavy viewer's history stays bounded.
            keys.sort((a, b) => (next[a] ?? 0) - (next[b] ?? 0));
            for (const k of keys.slice(0, keys.length - SHORTS_HISTORY_MAX)) delete next[k];
          }
          return { shortsSeen: next };
        }),
      tasbeehDailyLog: {},
      incTasbeehDailyLog: (dateKey, key) => {
        set((s) => {
          const day = s.tasbeehDailyLog[dateKey] ?? {};
          // prune to last 21 days (local timezone)
          const cutoffDate = new Date();
          cutoffDate.setDate(cutoffDate.getDate() - 21);
          const cutoffStr = getLocalDateKey(cutoffDate);
          const pruned: Record<string, Record<string, number>> = {};
          for (const [dk, val] of Object.entries(s.tasbeehDailyLog)) {
            if (dk >= cutoffStr) pruned[dk] = val;
          }
          pruned[dateKey] = { ...day, [key]: (day[key] ?? 0) + 1 };
          return { tasbeehDailyLog: pruned };
        });
      },

      // Bulk-merge tasbeeh taps made on the Android home-screen widget into
      // the same stats the in-app Sebha feeds (daily log, lifetime, activity).
      mergeWidgetTasbeeh: (dateKey, counts) => {
        set((s) => {
          const day = { ...(s.tasbeehDailyLog[dateKey] ?? {}) };
          const lifetime = { ...s.tasbeehLifetime };
          let added = 0;
          for (const [key, n] of Object.entries(counts)) {
            if (typeof n !== "number" || n <= 0) continue;
            day[key] = (day[key] ?? 0) + n;
            lifetime[key] = (lifetime[key] ?? 0) + n;
            added += n;
          }
          if (!added) return {};
          return {
            tasbeehDailyLog: { ...s.tasbeehDailyLog, [dateKey]: day },
            tasbeehLifetime: lifetime,
            activity: { ...s.activity, [dateKey]: (s.activity[dateKey] ?? 0) + added },
          };
        });
      },
      resetQuickTasbeeh: (key) =>
        set((s) => {
          const next = { ...s.quickTasbeeh };
          delete next[key];
          return { quickTasbeeh: next };
        }),
      resetAllQuickTasbeeh: () => set({ quickTasbeeh: {} }),

      sebhaSessions: [],
      addSebhaSession: (s) => set((st) => ({ sebhaSessions: [s, ...st.sebhaSessions].slice(0, 100) })),
      clearSebhaSessions: () => set({ sebhaSessions: [] }),

      sebhaTarget: 100,
      setSebhaTarget: (t) => set({ sebhaTarget: t }),

      sebhaCustom: null,
      setSebhaCustom: (v) => set({ sebhaCustom: v }),

      sebhaCustomList: [],
      addSebhaCustomItem: (item) => {
        const id = `dc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const full: CustomDhikr = { ...item, id, createdAt: new Date().toISOString() };
        set((s) => ({ sebhaCustomList: [...s.sebhaCustomList, full] }));
        return id;
      },
      updateSebhaCustomItem: (id, patch) =>
        set((s) => ({
          sebhaCustomList: s.sebhaCustomList.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        })),
      deleteSebhaCustomItem: (id) =>
        set((s) => {
          const deleted = s.sebhaCustomList.find((item) => item.id === id);
          if (!deleted) return {};

          const sebhaCustomList = s.sebhaCustomList.filter((item) => item.id !== id);
          const counterKey = customCounterKey(deleted.phrase);
          // Phrase counters can be shared by duplicate custom entries; only
          // discard the count when no saved entry still uses that phrase.
          const samePhraseRemains = counterKey === "custom"
            || isQuickSebhaPhrase(deleted.phrase)
            || sebhaCustomList.some((item) => customCounterKey(item.phrase) === counterKey);
          const clearsActiveCustom = !samePhraseRemains
            && s.sebhaCustom !== null
            && customCounterKey(s.sebhaCustom.phrase) === counterKey;

          return {
            sebhaCustomList,
            ...(!samePhraseRemains && counterKey !== "custom"
              ? {
                  quickTasbeeh: Object.fromEntries(
                    Object.entries(s.quickTasbeeh).filter(([key]) => key !== counterKey),
                  ),
                }
              : {}),
            ...(clearsActiveCustom
              ? {
                  sebhaCustom: null,
                  ...(s.sebhaSelected === "custom" ? { sebhaSelected: "subhanallah" } : {}),
                }
              : {}),
          };
        }),
      reorderSebhaCustomList: (id, direction) =>
        set((s) => {
          const idx = s.sebhaCustomList.findIndex((c) => c.id === id);
          if (idx < 0) return {};
          const swap = direction === "up" ? idx - 1 : idx + 1;
          if (swap < 0 || swap >= s.sebhaCustomList.length) return {};
          const next = s.sebhaCustomList.slice();
          [next[idx], next[swap]] = [next[swap], next[idx]];
          return { sebhaCustomList: next };
        }),

      tasbeehStreak: 0,
      tasbeehStreakBest: 0,
      tasbeehLastActiveDate: null,
      recordTasbeehActivity: (dateKey) => {
        // Runs on every tasbeeh tap; only the day's first tap changes anything,
        // and even an update that changes nothing saves the whole store.
        if (get().tasbeehLastActiveDate === dateKey) return;
        set((s) => {
          if (s.tasbeehLastActiveDate === dateKey) return {};
          const prev = s.tasbeehLastActiveDate;
          const yesterday = (() => {
            const d = new Date(dateKey + "T00:00:00");
            d.setDate(d.getDate() - 1);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          })();
          let next = 1;
          if (prev === yesterday) next = s.tasbeehStreak + 1;
          else if (prev === dateKey) next = s.tasbeehStreak;
          return {
            tasbeehStreak: next,
            tasbeehStreakBest: Math.max(s.tasbeehStreakBest, next),
            tasbeehLastActiveDate: dateKey,
          };
        });
      },

      tasbeehDailyGoal: 0,
      setTasbeehDailyGoal: (n) => set({ tasbeehDailyGoal: Math.max(0, Math.min(10000, n)) }),
      tasbeehGoalCelebratedDate: null,
      markTasbeehGoalCelebrated: (dateKey) => set({ tasbeehGoalCelebratedDate: dateKey }),

      asmaHusnaCounts: {},
      incAsmaHusnaCount: (id, target = 100) => {
        get().ensureDailyResets();
        const before = Number(get().asmaHusnaCounts[id] ?? 0);
        // Same rule as incQuickTasbeeh: the visible per-name counter stops at
        // the target (callers read the unchanged return value to suppress the
        // haptic), but the dhikr itself is always recorded.
        //
        // This mattered even more here than for the sebha, because
        // asmaHusnaCounts is never cleared by the daily reset. Once a name
        // reached 100 it was maxed *permanently*, and with the lifetime and
        // daily-log writes sitting below the early return, every later tap on
        // that name disappeared completely — no lifetime, no log, no activity.
        const atTarget = before >= target;
        const next = atTarget ? before : before + 1;
        const dateKey = todayISO();
        set((s) => {
          const lifetime = { ...s.tasbeehLifetime, [`asma:${id}`]: (s.tasbeehLifetime[`asma:${id}`] ?? 0) + 1 };
          const day = { ...(s.tasbeehDailyLog[dateKey] ?? {}) };
          day[`asma:${id}`] = (day[`asma:${id}`] ?? 0) + 1;
          return {
            asmaHusnaCounts: atTarget ? s.asmaHusnaCounts : { ...s.asmaHusnaCounts, [id]: next },
            tasbeehLifetime: lifetime,
            tasbeehDailyLog: { ...s.tasbeehDailyLog, [dateKey]: day },
            // Was missing entirely, unlike incQuickTasbeeh — so counting the
            // names of Allah contributed nothing to streaks or Insights.
            activity: { ...s.activity, [dateKey]: (s.activity[dateKey] ?? 0) + 1 },
          };
        });
        return next;
      },

      sebhaSelected: "subhanallah",
      setSebhaSelected: (v) => set({ sebhaSelected: v }),

      prayerLog: {},
      setPrayerLogged: (dateISO, prayer, done) => {
        set((s) => ({
          prayerLog: {
            ...s.prayerLog,
            [dateISO]: { ...(s.prayerLog[dateISO] ?? {}), [prayer]: done },
          },
        }));
        // N2: Cancel the gentle follow-up when user marks the prayer as done
        if (done) {
          import("@/lib/reminders").then(({ cancelPrayerFollowUp }) => {
            cancelPrayerFollowUp(prayer, dateISO).catch(() => {});
          });
        }
      },
      clearPrayerLog: () => set({ prayerLog: {} }),

      favoriteCities: [],
      addFavoriteCity: (c) =>
        set((s) => ({ favoriteCities: [...s.favoriteCities.filter((x) => x.id !== c.id), c] })),
      removeFavoriteCity: (id) =>
        set((s) => ({ favoriteCities: s.favoriteCities.filter((x) => x.id !== id) })),

      customAdhanBase64: null,
      setCustomAdhanBase64: (v) => set({ customAdhanBase64: v }),

      quranBookmarks: {},
      toggleQuranBookmark: (surahId, ayahIndex) => {
        const key = `${surahId}:${ayahIndex}`;
        set((s) => ({ quranBookmarks: { ...s.quranBookmarks, [key]: !s.quranBookmarks[key] } }));
      },
      quranLastRead: null,
      setQuranLastRead: (surahId, ayahIndex) => set((s) => {
        const histKey = String(surahId);
        const prevMax = s.quranReadingHistory[histKey] ?? 0;
        const newHistory = ayahIndex > prevMax
          ? { ...s.quranReadingHistory, [histKey]: ayahIndex }
          : s.quranReadingHistory;
        // Reaching al-Kahf's last verse (110) counts as reading it that day.
        const today = todayISO();
        const kahfReadOn = surahId === 18 && ayahIndex >= 110 && !s.kahfReadOn.includes(today)
          ? [...s.kahfReadOn, today].slice(-12)
          : s.kahfReadOn;
        return { quranLastRead: { surahId, ayahIndex }, quranReadingHistory: newHistory, kahfReadOn };
      }),

      quranNotes: {},
      quranHighlights: {},

      quranReadingHistory: {},
      kahfReadOn: [],
      reviewedPagesToday: [] as string[],
      mushafShowTranslation: false,
      quranTranslationId: "saheeh" as const,

      quranStreak: 0,
      quranLastReadDate: null,
      quranDailyAyahs: {},
      recordQuranRead: (count = 1) => {
        // Same as every other counter action: refresh the day marker first, so
        // the bucket below is written under the current ibaadah day.
        get().ensureDailyResets();
        const today = todayISO();
        set((s) => {
          const prevDate = s.quranLastReadDate;
          const dayBefore = (() => {
            const d = new Date();
            d.setDate(d.getDate() - 1);
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, "0");
            const dd = String(d.getDate()).padStart(2, "0");
            return `${yyyy}-${mm}-${dd}`;
          })();
          const newStreak =
            prevDate === today ? s.quranStreak
            : prevDate === dayBefore ? s.quranStreak + 1
            : 1;
          // Daily-ayah tally is bucketed by the ibaadah day (Fajr boundary) so
          // it lines up with the leaderboard, checklist, and adhkar resets —
          // pre-Fajr reading counts toward the day that is ending, not the next
          // one. Streak keeps the simpler civil-day semantics it always used.
          const ibadahKey = ibadahDayKeyOf(s);
          const todayCount = (s.quranDailyAyahs[ibadahKey] ?? 0) + count;
          return {
            quranLastReadDate: today,
            quranStreak: newStreak,
            quranDailyAyahs: { ...s.quranDailyAyahs, [ibadahKey]: todayCount },
          };
        });
      },

      setQuranNote: (surahId, ayahIndex, note) => {
        const key = `${surahId}:${ayahIndex}`;
        const clean = (note ?? "").trim();
        set((s) => ({ quranNotes: { ...s.quranNotes, [key]: clean } }));
      },

      markQuranPageReviewed: (page) => {
        const key = String(page);
        set((s) => {
          if (s.reviewedPagesToday.includes(key)) return {};
          return { reviewedPagesToday: [...s.reviewedPagesToday, key] };
        });
      },
      clearQuranNote: (surahId, ayahIndex) => {
        const key = `${surahId}:${ayahIndex}`;
        set((s) => {
          const next = { ...s.quranNotes };
          delete next[key];
          return { quranNotes: next };
        });
      },

      setQuranHighlight: (surahId, ayahIndex, color) => {
        const key = `${surahId}:${ayahIndex}`;
        set((s) => {
          if (!color) {
            const next = { ...s.quranHighlights };
            delete next[key];
            return { quranHighlights: next };
          }
          return { quranHighlights: { ...s.quranHighlights, [key]: color } };
        });
      },

      dailyWirdDone: {},
      setDailyWirdDone: (dateISO, done) =>
        set((s) => ({ dailyWirdDone: { ...s.dailyWirdDone, [dateISO]: !!done } })),

      dailyWirdStartISO: null,
      setDailyWirdStartISO: (dateISO) => set({ dailyWirdStartISO: dateISO }),

      dailyChecklist: {},
      toggleDailyChecklist: (dateISO, itemId, done) =>
        set((s) => {
          const day = { ...(s.dailyChecklist[dateISO] ?? {}) };
          const next = done ?? !day[itemId];
          day[itemId] = !!next;
          return { dailyChecklist: { ...s.dailyChecklist, [dateISO]: day } };
        }),
      resetDailyChecklist: (dateISO) =>
        set((s) => {
          const next = { ...s.dailyChecklist };
          delete next[dateISO];
          return { dailyChecklist: next };
        }),

      dailyBetterStepDone: {},
      setDailyBetterStepDone: (dateISO, done) =>
        set((s) => ({ dailyBetterStepDone: { ...s.dailyBetterStepDone, [dateISO]: !!done } })),

      khatmaStartISO: null,
      khatmaDays: null,
      khatmaScheduleVersion: null,
      khatmaDone: {},
      setKhatmaPlan: ({ startISO, days }) =>
        set({ khatmaStartISO: startISO, khatmaDays: days, khatmaScheduleVersion: 2, khatmaDone: {} }),
      setKhatmaDone: (dateISO, done) => {
        if (done) {
          const { khatmaStartISO, khatmaDays } = get();
          if (!khatmaStartISO || !khatmaDays || !isKhatmaDateWithinPlan(dateISO, khatmaStartISO, khatmaDays)) return;
        }
        set((s) => ({ khatmaDone: { ...s.khatmaDone, [dateISO]: !!done } }));
      },
      resetKhatma: () => set({ khatmaStartISO: null, khatmaDays: null, khatmaScheduleVersion: null, khatmaDone: {} }),

      setPrefs: (partial) =>
        set((s) => ({
          prefs: {
            ...s.prefs,
            ...partial,
          }
        })),

      setReminders: (partial) =>
        set((s) => ({
          reminders: {
            ...s.reminders,
            ...partial
          }
        })),

      increment: ({ sectionId, index, target, itemId }) => {
        get().ensureDailyResets();
        const key = dhikrStateKey(sectionId, index, itemId);
        const current = toSafeInt(get().progress[key]);
        if (current >= target) return current;
        const next = current + 1;

        // The count and today's activity (for streaks and insights) in one
        // update: every update saves the whole store, and a tap needs one.
        const day = todayISO();
        set((s) => ({
          progress: { ...s.progress, [key]: next },
          activity: { ...s.activity, [day]: (s.activity[day] ?? 0) + 1 },
        }));

        return next;
      },

      decrement: ({ sectionId, index, target, itemId }) => {
        get().ensureDailyResets();
        const key = dhikrStateKey(sectionId, index, itemId);
        const current = toSafeInt(get().progress[key]);

        if (isDailySection(sectionId) && target && current >= target) {
          return current;
        }

        const next = Math.max(0, current - 1);
        set((s) => ({ progress: { ...s.progress, [key]: next } }));
        return next;
      },

      setItemCount: ({ sectionId, index, count, itemId }) => {
        get().ensureDailyResets();
        const key = dhikrStateKey(sectionId, index, itemId);
        set((s) => ({ progress: { ...s.progress, [key]: Math.max(0, count) } }));
      },

      resetItem: (sectionId, index, _target, itemId) => {
        get().ensureDailyResets();
        const key = dhikrStateKey(sectionId, index, itemId);

        set((s) => {
          const next = { ...s.progress };
          delete next[key];
          return { progress: next };
        });
      },

      resetSection: (sectionId) => {
        get().ensureDailyResets();

        set((s) => {
          const next = { ...s.progress };
          for (const k of Object.keys(next)) {
            if (k.startsWith(sectionId + ":")) delete next[k];
          }
          // Starting the section over means starting it at the top; the saved
          // reading position no longer refers to anything.
          const resume = { ...s.sectionResume };
          delete resume[sectionId];
          return { progress: next, sectionResume: resume };
        });
      },

      toggleFavorite: (sectionId, index, itemId) => {
        const key = dhikrStateKey(sectionId, index, itemId);
        set((s) => ({ favorites: { ...s.favorites, [key]: !s.favorites[key] } }));
      },

      migrateDhikrItemState: (sectionId, items) => {
        if (!items.length) return;
        set((s) => {
          const progress = { ...s.progress };
          const favorites = { ...s.favorites };
          const migratedDhikrStateKeys = { ...s.migratedDhikrStateKeys };
          let changed = false;

          for (const item of items) {
            if (!item.itemId || !Number.isInteger(item.index) || item.index < 0) continue;
            const legacyKey = `${sectionId}:${item.index}`;
            const stableKey = dhikrStateKey(sectionId, item.index, item.itemId);
            if (migratedDhikrStateKeys[legacyKey]) continue;

            if (legacyKey in progress) {
              progress[stableKey] = Math.max(toSafeInt(progress[stableKey]), toSafeInt(progress[legacyKey]));
              delete progress[legacyKey];
            }
            if (legacyKey in favorites) {
              favorites[stableKey] = Boolean(favorites[stableKey]) || Boolean(favorites[legacyKey]);
              delete favorites[legacyKey];
            }
            migratedDhikrStateKeys[legacyKey] = true;
            changed = true;
          }

          return changed ? { progress, favorites, migratedDhikrStateKeys } : {};
        });
      },

      toggleLibraryFavorite: (collectionId, entryId) => {
        const key = `${collectionId}:${entryId}`;
        set((s) => ({ libraryFavorites: { ...s.libraryFavorites, [key]: !s.libraryFavorites[key] } }));
      },

      setVideoProgress: (videoId, opts) => {
        const duration = Math.max(0, Math.floor(Number(opts.duration) || 0));
        const seconds = Math.max(0, Math.floor(Number(opts.seconds) || 0));
        const percent = duration > 0 ? Math.min(100, Math.round((seconds / duration) * 100)) : 0;
        const completed = !!opts.completed || percent >= 92;
        set((s) => ({
          videoLibraryLastVideoId: videoId,
          videoLibraryProgress: {
            ...s.videoLibraryProgress,
            [videoId]: { seconds, duration, percent: completed ? 100 : percent, completed, updatedAt: new Date().toISOString() },
          },
        }));
      },

      markVideoComplete: (videoId, duration = 0) => {
        const safeDuration = Math.max(0, Math.floor(Number(duration) || 0));
        set((s) => ({
          videoLibraryLastVideoId: videoId,
          videoLibraryProgress: {
            ...s.videoLibraryProgress,
            [videoId]: { seconds: safeDuration, duration: safeDuration, percent: 100, completed: true, updatedAt: new Date().toISOString() },
          },
        }));
        get().bumpActivityToday();
      },

      toggleVideoBookmark: (videoId) => {
        set((s) => ({ videoLibraryBookmarks: { ...s.videoLibraryBookmarks, [videoId]: !s.videoLibraryBookmarks[videoId] } }));
      },

      resetVideoProgress: (videoId) => {
        if (!videoId) { set({ videoLibraryProgress: {}, videoLibraryLastVideoId: null }); return; }
        set((s) => {
          const next = { ...s.videoLibraryProgress };
          delete next[videoId];
          return { videoLibraryProgress: next, videoLibraryLastVideoId: s.videoLibraryLastVideoId === videoId ? null : s.videoLibraryLastVideoId };
        });
      },

      setVideoLastVideo: (videoId) => set({ videoLibraryLastVideoId: videoId }),

      moveSectionItem: (sectionId, fromDisplayIndex, toDisplayIndex, itemCount) => {
        set((s) => {
          const order = normalizeSectionOrder(s.sectionItemOrder[sectionId], itemCount);
          if (fromDisplayIndex < 0 || fromDisplayIndex >= order.length) return {};
          const targetIndex = Math.max(0, Math.min(order.length - 1, toDisplayIndex));
          if (targetIndex === fromDisplayIndex) return {};
          // Build a new array to avoid mutating the original
          const newOrder = [...order];
          const [moved] = newOrder.splice(fromDisplayIndex, 1);
          if (moved == null) return {};
          newOrder.splice(targetIndex, 0, moved);
          return { sectionItemOrder: { ...s.sectionItemOrder, [sectionId]: newOrder } };
        });
      },

      resetSectionItemOrder: (sectionId) =>
        set((s) => {
          const next = { ...s.sectionItemOrder };
          delete next[sectionId];
          return { sectionItemOrder: next };
        }),

      bumpActivityToday: () => {
        const key = todayISO();
        set((s) => ({ activity: { ...s.activity, [key]: (s.activity[key] ?? 0) + 1 } }));
      },

      ensureDailyResets: (fajrTime) => {
        const civilToday = todayISO();
        const lastCivilResetISO = get().lastCivilResetISO;
        const lastIbadahResetISO = get().lastIbadahResetISO;

        // Fall back to the last Fajr clock this device saw, then to the civil
        // day. Most callers invoke this with no argument (see the get()
        // .ensureDailyResets() calls above), and a device that is offline or
        // has no location permission never gets a live one — so gating the
        // reset on a live Fajr time meant the reset simply never ran for those
        // users. Every counter then accumulated forever: adhkar progress, the
        // quick tasbeeh, and with them the daily leaderboard score, which is
        // supposed to start from zero each day.
        //
        // A boundary that is a few hours off is vastly better than one that
        // never arrives, so the civil day is the last resort rather than
        // skipping the reset entirely.
        const effectiveFajr = fajrTime ?? get().lastKnownFajrTime ?? null;
        const ibadahToday = effectiveFajr
          ? getIbadahDateKey(new Date(), effectiveFajr)
          : civilToday;

        const nextState: Partial<NoorState> = {};

        // Cache the latest Fajr clock so store actions with no prayer-times
        // context (e.g. recordQuranRead) can bucket by the ibaadah day too.
        if (fajrTime && get().lastKnownFajrTime !== fajrTime) {
          nextState.lastKnownFajrTime = fajrTime;
        }

        if (lastCivilResetISO !== civilToday) {
          nextState.lastCivilResetISO = civilToday;
        }

        // Moving BACKWARDS is not a new day — it is the same day being
        // relabelled. That happens when counters were bucketed before the Fajr
        // time was known: with no cached Fajr the key falls back to the civil
        // day, and once prayer times arrive the true ibaadah day turns out to
        // be the previous one. Resetting there would delete work the user just
        // did, and leaving the buckets behind would strand it under a key
        // nothing reads. So relabel and keep going.
        if (lastIbadahResetISO && ibadahToday < lastIbadahResetISO) {
          const moveKey = <T,>(map: Record<string, T>, from: string, to: string) => {
            if (!(from in map)) return map;
            const next = { ...map };
            const carried = next[from]!;
            delete next[from];
            const existing = next[to];
            next[to] = typeof carried === "number" && typeof existing === "number"
              ? ((existing + carried) as unknown as T)
              : (existing ?? carried);
            return next;
          };
          const st = get();
          nextState.tasbeehDayTotals = moveKey(st.tasbeehDayTotals ?? {}, lastIbadahResetISO, ibadahToday);
          nextState.quranDailyAyahs = moveKey(st.quranDailyAyahs ?? {}, lastIbadahResetISO, ibadahToday);
          nextState.lastIbadahResetISO = ibadahToday;
          set(nextState);
          return;
        }

        if (lastIbadahResetISO !== ibadahToday) {
          const currentProgress = get().progress;
          const nextProgress = { ...currentProgress };

          for (const key of Object.keys(nextProgress)) {
            const sectionId = key.split(":")[0] ?? "";
            if (isDailySection(sectionId)) {
              delete nextProgress[key];
            }
          }

          nextState.progress = nextProgress;
          nextState.quickTasbeeh = {};
          // Asma al-Husna was the one counter with no reset at all. Each name
          // caps at its target, so once you had counted a name to 100 it was
          // finished permanently and could never be counted again — the whole
          // feature quietly died for anyone who completed it. Every other
          // counter here starts fresh each Fajr; this one now does too.
          // (The lifetime totals in tasbeehLifetime are untouched, so nothing
          // the user has earned is lost.)
          nextState.asmaHusnaCounts = {};
          nextState.lastIbadahResetISO = ibadahToday;
        }

        if (Object.keys(nextState).length > 0) {
          set(nextState);
        }
      },

      exportState: () => {
        const s = get();
        return {
          version: 1,
          exportedAt: new Date().toISOString(),
          prefs: s.prefs,
          reminders: s.reminders,
          progress: s.progress,
          favorites: s.favorites,
          migratedDhikrStateKeys: s.migratedDhikrStateKeys,
          libraryFavorites: s.libraryFavorites,
          videoLibraryProgress: s.videoLibraryProgress,
          videoLibraryBookmarks: s.videoLibraryBookmarks,
          shortsHiddenChannels: s.shortsHiddenChannels,
          shortsChannelStats: s.shortsChannelStats,
          shortsTopicAffinity: s.shortsTopicAffinity,
          qadaaOwed: s.qadaaOwed,
          qadaaDone: s.qadaaDone,
          qadaaDayTotals: s.qadaaDayTotals,
          qadaaDayKinds: s.qadaaDayKinds,
          qadaaSettings: s.qadaaSettings,
          muhasabaLog: s.muhasabaLog,
          muhasabaGender: s.muhasabaGender,
          muhasabaHidden: s.muhasabaHidden,
          wirdItems: s.wirdItems,
          wirdLog: s.wirdLog,
          videoLibraryLastVideoId: s.videoLibraryLastVideoId,
          activity: s.activity,
          sectionItemOrder: s.sectionItemOrder,
          quickTasbeeh: s.quickTasbeeh,
          quranBookmarks: s.quranBookmarks,
          quranLastRead: s.quranLastRead,
          quranNotes: s.quranNotes,
          quranHighlights: s.quranHighlights,
          quranReadingHistory: s.quranReadingHistory,
          quranStreak: s.quranStreak,
          quranLastReadDate: s.quranLastReadDate,
          quranDailyAyahs: s.quranDailyAyahs,
          reviewedPagesToday: s.reviewedPagesToday,
          dailyWirdDone: s.dailyWirdDone,
          dailyWirdStartISO: s.dailyWirdStartISO,
          khatmaStartISO: s.khatmaStartISO,
          khatmaDays: s.khatmaDays,
          khatmaScheduleVersion: s.khatmaScheduleVersion,
          khatmaDone: s.khatmaDone,
          lastDailyResetISO: s.lastCivilResetISO,
          lastCivilResetISO: s.lastCivilResetISO,
          lastIbadahResetISO: s.lastIbadahResetISO,
          lastKnownFajrTime: s.lastKnownFajrTime,
          dailyChecklist: s.dailyChecklist,
          dailyBetterStepDone: s.dailyBetterStepDone,
          sebhaSessions: s.sebhaSessions,
          sebhaCustom: s.sebhaCustom,
          tasbeehLifetime: s.tasbeehLifetime,
          tasbeehDailyLog: s.tasbeehDailyLog,
          tasbeehDayTotals: s.tasbeehDayTotals,
          shortsSeen: s.shortsSeen,
          sebhaCustomList: s.sebhaCustomList,
          tasbeehStreak: s.tasbeehStreak,
          tasbeehStreakBest: s.tasbeehStreakBest,
          tasbeehLastActiveDate: s.tasbeehLastActiveDate,
          tasbeehDailyGoal: s.tasbeehDailyGoal,
          tasbeehGoalCelebratedDate: s.tasbeehGoalCelebratedDate,
          asmaHusnaCounts: s.asmaHusnaCounts,
          prayerLog: s.prayerLog,
          favoriteCities: s.favoriteCities,
          sectionCompletions: s.sectionCompletions,
          customPacks: s.customPacks,
          dataPacks: exportDataPacks(),
          quran2: exportQuran2(),
          hifz2: exportHifz2(),
          hadithPrefs: exportHadithPrefs(),
          customReminders: s.customReminders,
          hadithBookmarks: s.hadithBookmarks,
          hadithProgress: s.hadithProgress,
          hadithNotes: s.hadithNotes,
          hadithMemoCards: s.hadithMemoCards,
          onboardingDone: s.onboardingDone,
          weeklyReportSentISO: s.weeklyReportSentISO,
        };
      },

      importState: async (blob) => {
        if (blob?.version !== 1) return;
        const importedReminders = blob.reminders
          ? { ...DEFAULT_REMINDERS, ...blob.reminders }
          : DEFAULT_REMINDERS;
        set({
          prefs: normalizePrefs(blob.prefs),
          reminders: {
            ...importedReminders,
            soundProfile: normalizeReminderSoundProfile(importedReminders.soundProfile),
            prayerSoundProfile: normalizePrayerSoundProfile(importedReminders.prayerSoundProfile),
            prayerAlerts: normalizePrayerAlerts(importedReminders.prayerAlerts),
          },
          progress: sanitizeNumberMap(blob.progress),
          favorites: blob.favorites ?? {},
          migratedDhikrStateKeys: blob.migratedDhikrStateKeys ?? get().migratedDhikrStateKeys ?? {},
          libraryFavorites: blob.libraryFavorites ?? {},
          videoLibraryProgress: blob.videoLibraryProgress ?? {},
          videoLibraryBookmarks: blob.videoLibraryBookmarks ?? {},
          videoLibraryLastVideoId: blob.videoLibraryLastVideoId ?? null,
          activity: blob.activity ?? {},
          sectionItemOrder: sanitizeOrderMap(blob.sectionItemOrder),
          quickTasbeeh: sanitizeNumberMap(blob.quickTasbeeh),
          quranBookmarks: blob.quranBookmarks ?? {},
          quranLastRead: blob.quranLastRead ?? null,
          quranNotes: blob.quranNotes ?? {},
          quranHighlights: blob.quranHighlights ?? {},
          quranReadingHistory: sanitizeNumberMap(blob.quranReadingHistory),
          quranStreak: blob.quranStreak ?? 0,
          quranLastReadDate: blob.quranLastReadDate ?? null,
          quranDailyAyahs: sanitizeNumberMap(blob.quranDailyAyahs),
          reviewedPagesToday: Array.isArray(blob.reviewedPagesToday) ? blob.reviewedPagesToday : [],
          dailyWirdDone: blob.dailyWirdDone ?? {},
          dailyWirdStartISO: blob.dailyWirdStartISO ?? null,
          khatmaStartISO: blob.khatmaStartISO ?? null,
          khatmaDays: blob.khatmaDays ?? null,
          khatmaScheduleVersion: blob.khatmaScheduleVersion === 2 ? 2 : blob.khatmaScheduleVersion === 1 ? 1 : null,
          khatmaDone: blob.khatmaDone ?? {},
          lastCivilResetISO: blob.lastCivilResetISO ?? blob.lastDailyResetISO ?? null,
          lastIbadahResetISO: blob.lastIbadahResetISO ?? blob.lastDailyResetISO ?? null,
          lastKnownFajrTime: blob.lastKnownFajrTime ?? null,
          dailyChecklist: blob.dailyChecklist ?? {},
          dailyBetterStepDone: blob.dailyBetterStepDone ?? {},
          sebhaSessions: Array.isArray(blob.sebhaSessions) ? blob.sebhaSessions : [],
          sebhaCustom: blob.sebhaCustom ?? null,
          tasbeehLifetime: sanitizeNumberMap(blob.tasbeehLifetime),
          tasbeehDailyLog: (blob.tasbeehDailyLog && typeof blob.tasbeehDailyLog === 'object'
            ? blob.tasbeehDailyLog
            : {}) as Record<string, Record<string, number>>,
          tasbeehDayTotals: sanitizeNumberMap(blob.tasbeehDayTotals as Record<string, number> | undefined),
          shortsSeen: sanitizeNumberMap(blob.shortsSeen as Record<string, number> | undefined),
          shortsHiddenChannels:
            blob.shortsHiddenChannels && typeof blob.shortsHiddenChannels === "object"
              ? (blob.shortsHiddenChannels as Record<string, boolean>)
              : {},
          shortsChannelStats:
            blob.shortsChannelStats && typeof blob.shortsChannelStats === "object"
              ? (blob.shortsChannelStats as Record<string, ShortsChannelStat>)
              : {},
          shortsTopicAffinity: sanitizeNumberMap(
            blob.shortsTopicAffinity as Record<string, number> | undefined,
          ),
          qadaaOwed: sanitizeQadaaMap(blob.qadaaOwed),
          qadaaDone: sanitizeQadaaMap(blob.qadaaDone),
          qadaaDayTotals: sanitizeNumberMap(blob.qadaaDayTotals),
          qadaaDayKinds: sanitizeQadaaDayKinds(blob.qadaaDayKinds),
          qadaaSettings: sanitizeQadaaSettings(blob.qadaaSettings),
          muhasabaLog: sanitizeMuhasabaLog(blob.muhasabaLog),
          muhasabaGender: blob.muhasabaGender === "male" || blob.muhasabaGender === "female" ? blob.muhasabaGender : null,
          muhasabaHidden: sanitizeBoolMap(blob.muhasabaHidden),
          wirdItems: sanitizeWirdItems(blob.wirdItems),
          wirdLog: sanitizeWirdLog(blob.wirdLog),
          sebhaCustomList: Array.isArray(blob.sebhaCustomList) ? blob.sebhaCustomList : [],
          tasbeehStreak: blob.tasbeehStreak ?? 0,
          tasbeehStreakBest: blob.tasbeehStreakBest ?? 0,
          tasbeehLastActiveDate: blob.tasbeehLastActiveDate ?? null,
          tasbeehDailyGoal: blob.tasbeehDailyGoal ?? 0,
          tasbeehGoalCelebratedDate: blob.tasbeehGoalCelebratedDate ?? null,
          asmaHusnaCounts: blob.asmaHusnaCounts ? sanitizeNumberMap(blob.asmaHusnaCounts as Record<string, number>) : {},
          prayerLog: blob.prayerLog ?? {},
          favoriteCities: Array.isArray(blob.favoriteCities) ? blob.favoriteCities : [],
          sectionCompletions: (blob.sectionCompletions && typeof blob.sectionCompletions === 'object'
            ? blob.sectionCompletions
            : {}) as Record<string, string[]>,
          customPacks: normalizeCustomPackItemIds(Array.isArray(blob.customPacks) ? blob.customPacks : []),
          customReminders: Array.isArray(blob.customReminders) ? blob.customReminders : [],
          hadithBookmarks: blob.hadithBookmarks ?? {},
          hadithProgress: blob.hadithProgress ?? {},
          hadithNotes: blob.hadithNotes ?? {},
          hadithMemoCards: blob.hadithMemoCards ?? {},
          onboardingDone: blob.onboardingDone ?? false,
          weeklyReportSentISO: blob.weeklyReportSentISO ?? null,
        });
        if (blob.quran2) adoptQuran2(blob.quran2);
        const arriving = blob.hifz2 ? adoptHifz2(blob.hifz2) : undefined;
        if (blob.hadithPrefs) adoptHadithPrefs(blob.hadithPrefs);
        if (blob.dataPacks && adoptDataPacks(blob.dataPacks)) {
          window.dispatchEvent(new CustomEvent("athar-data-packs-changed"));
        }
        const restored = get();
        await Promise.all([
          saveCustomReminders(restored.customReminders),
          idbReplaceHadithState({ bookmarks: restored.hadithBookmarks, progress: restored.hadithProgress, notes: restored.hadithNotes, memoCards: restored.hadithMemoCards }),
          arriving,
        ]);
      },

      // Se6: Restore only the truly resettable subset of preferences.
      // We deliberately preserve widget order, home widget visibility,
      // on-device schedules, prayer settings, theme accent, custom accent,
      // Quran translation id, etc. so a "reset" doesn't trash the user's
      // personalised setup. Progress / favorites / Quran data are also kept
      // (those live on the store root, not inside `prefs`).
      resetPrefs: () => set((s) => ({
        prefs: {
          ...s.prefs,
          theme: DEFAULT_PREFS.theme,
          fontScale: DEFAULT_PREFS.fontScale,
          lineHeight: DEFAULT_PREFS.lineHeight,
          quranFontScale: DEFAULT_PREFS.quranFontScale,
          quranLineHeight: DEFAULT_PREFS.quranLineHeight,
          quranPageSize: DEFAULT_PREFS.quranPageSize,
          quranHideMarkers: DEFAULT_PREFS.quranHideMarkers,
          quranTheme: DEFAULT_PREFS.quranTheme,
          quranLetterSpacing: DEFAULT_PREFS.quranLetterSpacing,
          quranWordSpacing: DEFAULT_PREFS.quranWordSpacing,
          quranScrollMode: DEFAULT_PREFS.quranScrollMode,
          quranDailyGoal: DEFAULT_PREFS.quranDailyGoal,
          quranReciter: DEFAULT_PREFS.quranReciter,
          mushafFontScale: DEFAULT_PREFS.mushafFontScale,
          mushafTajweedMode: DEFAULT_PREFS.mushafTajweedMode,
          mushafShowTranslation: DEFAULT_PREFS.mushafShowTranslation,
          quranTranslationId: DEFAULT_PREFS.quranTranslationId,
          quranSortMode: DEFAULT_PREFS.quranSortMode,
          quranFilterJuz: DEFAULT_PREFS.quranFilterJuz,
          quranFilterRevelation: DEFAULT_PREFS.quranFilterRevelation,
          showBenefits: DEFAULT_PREFS.showBenefits,
          stripDiacritics: DEFAULT_PREFS.stripDiacritics,
          tasbeehSoundEnabled: DEFAULT_PREFS.tasbeehSoundEnabled,
          reduceMotion: DEFAULT_PREFS.reduceMotion,
          transparentMode: DEFAULT_PREFS.transparentMode,
          clearReading: DEFAULT_PREFS.clearReading,
          keepScreenAwake: DEFAULT_PREFS.keepScreenAwake,
          bgVibrancyBoost: DEFAULT_PREFS.bgVibrancyBoost,
        },
      })),

      // Targeted resets (Phase 37)
      resetAdhkarProgress: () => set({
        sectionResume: {},
        progress: {},
        favorites: {},
        activity: {},
        quickTasbeeh: {},
        sectionItemOrder: {},
        sectionCompletions: {},
        dailyChecklist: {},
        dailyBetterStepDone: {},
        tasbeehLifetime: {},
        tasbeehDailyLog: {},
        tasbeehDayTotals: {},
        shortsSeen: {},
        sebhaSessions: [],
        sebhaCustom: null,
        sebhaCustomList: [],
        tasbeehStreak: 0,
        tasbeehStreakBest: 0,
        tasbeehLastActiveDate: null,
        tasbeehDailyGoal: 0,
        tasbeehGoalCelebratedDate: null,
        asmaHusnaCounts: {},
        lastCivilResetISO: null,
        lastIbadahResetISO: null,
        lastKnownFajrTime: null,
      }),
      resetQuranData: () => set({
        quranBookmarks: {},
        quranNotes: {},
        quranHighlights: {},
        quranReadingHistory: {},
        kahfReadOn: [],
        reviewedPagesToday: [] as string[],
        quranLastRead: null,
        quranDailyAyahs: {},
        quranStreak: 0,
        quranLastReadDate: null,
        dailyWirdDone: {},
        dailyWirdStartISO: null,
        khatmaStartISO: null,
        khatmaDays: null,
        khatmaScheduleVersion: null,
        khatmaDone: {},
      }),

      lastCelebrationAt: 0,
      setLastCelebrationAt: (ts) => set({ lastCelebrationAt: ts }),

      lastVisitedSectionId: null,
      setLastVisitedSectionId: (sectionId) => set({ lastVisitedSectionId: sectionId }),

      sectionResume: {},
      setSectionResume: (sectionId, index, dayKey) => {
        // Checked before updating: even an update that changes nothing saves
        // the whole store, and this runs on every tap.
        const prev = get().sectionResume[sectionId];
        if (prev && prev.index === index && prev.dayKey === dayKey) return;
        set((s) => ({ sectionResume: { ...s.sectionResume, [sectionId]: { index, dayKey } } }));
      },

      hadithBookmarks: {},
      toggleHadithBookmark: (bookKey, n) => {
        const key = `${bookKey}:${n}`;
        const next = !get().hadithBookmarks[key];
        set((s) => ({ hadithBookmarks: { ...s.hadithBookmarks, [key]: next } }));
        void idbSetHadithBookmark(key, next);
      },
      hadithProgress: {},
      setHadithProgress: (bookKey, n) => {
        set((s) => ({ hadithProgress: { ...s.hadithProgress, [bookKey]: n } }));
        void idbSetHadithProgress(bookKey, n);
      },
      hadithNotes: {},
      setHadithNote: (bookKey, n, note) => {
        const key = `${bookKey}:${n}`;
        const clean = note.trim();
        set((s) => ({
          hadithNotes: clean
            ? { ...s.hadithNotes, [key]: clean }
            : Object.fromEntries(Object.entries(s.hadithNotes).filter(([k]) => k !== key)),
        }));
        void (clean ? idbSetHadithNote(key, clean) : idbDeleteHadithNote(key));
      },

      // 7D: Hadith memorization SRS
      hadithMemoCards: {},
      addHadithMemoCard: (cardKey) => {
        set((s) => {
          if (s.hadithMemoCards[cardKey]) return {};
          const today = getLocalDateKey();
          const card: HadithMemoCard = { interval: 1, ease: 2.5, due: today, reviews: 0 };
          void idbSetHadithMemoCard(cardKey, card);
          return { hadithMemoCards: { ...s.hadithMemoCards, [cardKey]: card } };
        });
      },
      reviewHadithMemo: (cardKey, rating) => {
        set((s) => {
          const card = s.hadithMemoCards[cardKey];
          if (!card) return {};
          const { interval, ease } = nextMemoCard(card, rating);
          const due = new Date(); due.setDate(due.getDate() + interval);
          const yyyy = due.getFullYear(), mm = String(due.getMonth() + 1).padStart(2, "0"), dd = String(due.getDate()).padStart(2, "0");
          const updated: HadithMemoCard = { interval, ease, due: `${yyyy}-${mm}-${dd}`, reviews: card.reviews + 1 };
          void idbSetHadithMemoCard(cardKey, updated);
          return { hadithMemoCards: { ...s.hadithMemoCards, [cardKey]: updated } };
        });
      },

      // 3D: Custom Adhkar Packs
      customPacks: [],

      // O-3: Custom reminders created by the AI companion (`create_reminder`
      // tool). Written through to IndexedDB so they survive startup hydration.
      customReminders: [],
      seenTemplateIds: {},
      addCustomReminder: (r) => {
        const id = `cr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const now = new Date().toISOString();
        const full: CustomReminder = {
          ...r,
          id,
          createdAt: now,
          updatedAt: now,
          enabled: r.enabled ?? true,
        };
        set((s) => {
          const next = [full, ...s.customReminders];
          void saveCustomReminders(next);
          return { customReminders: next };
        });
        return id;
      },
      toggleCustomReminder: (id, enabled) =>
        set((s) => {
          const next = s.customReminders.map((r) =>
            r.id === id ? { ...r, enabled: !!enabled, updatedAt: new Date().toISOString() } : r,
          );
          void saveCustomReminders(next);
          return { customReminders: next };
        }),
      deleteCustomReminder: (id) =>
        set((s) => {
          const next = s.customReminders.filter((r) => r.id !== id);
          void saveCustomReminders(next);
          return { customReminders: next };
        }),

      addCustomPack: (pack) => {
        const randomId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const id = `custom_${randomId.replace(/-/g, "")}`;
        const full: CustomAdhkarPack = {
          ...pack,
          id,
          items: normalizeNewCustomPackItems(pack.items),
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ customPacks: [...s.customPacks, full] }));
        return id;
      },
      updateCustomPack: (id, patch) =>
        set((s) => ({ customPacks: s.customPacks.map((p) => {
          if (p.id !== id) return p;
          if (!patch.items) return { ...p, ...patch };
          const existingIds = new Set(p.items.map((item) => item.id).filter((value): value is string => !!value));
          return {
            ...p,
            ...patch,
            items: patch.items.map((item) => ({
              ...item,
              id: item.id && existingIds.has(item.id)
                ? item.id
                : item.id || newDhikrItemId(),
            })),
          };
        }) })),
      deleteCustomPack: (id) =>
        set((s) => {
          if (!s.customPacks.some((pack) => pack.id === id)) return {};
          return {
            customPacks: s.customPacks.filter((pack) => pack.id !== id),
            ...clearSectionItemState(s, id),
          };
        }),
      removeCustomPackItem: (packId, itemIndex) => {
        const pack = get().customPacks.find((candidate) => candidate.id === packId);
        if (!pack || !Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= pack.items.length) return false;
        const item = pack.items[itemIndex];
        if (!item) return false;
        set((s) => {
          const currentPack = s.customPacks.find((candidate) => candidate.id === packId);
          if (!currentPack?.items.some((candidate) => candidate.id === item.id)) return {};
          return {
            customPacks: s.customPacks.map((candidate) => candidate.id !== packId
              ? candidate
              : { ...candidate, items: candidate.items.filter((entry) => entry.id !== item.id) }),
            ...removeDhikrItemState(s, packId, itemIndex, currentPack.items.length, item.id),
          };
        });
        return true;
      },
      removeSectionItemState: (sectionId, itemIndex, itemCountBeforeDeletion, itemId) =>
        set((s) => removeDhikrItemState(s, sectionId, itemIndex, itemCountBeforeDeletion, itemId)),
      updateCustomPackItem: (packId, itemIndex, patch, itemId) =>
        set((s) => ({ customPacks: s.customPacks.map((p) => p.id !== packId ? p : {
          ...p,
          items: p.items.map((it, i) => {
            const selected = itemId ? it.id === itemId : i === itemIndex;
            return selected ? { ...it, ...patch, id: it.id ?? newDhikrItemId() } : it;
          }),
        }) })),

      // 3E: Section completion history
      sectionCompletions: {},
      recordSectionCompletion: (sectionId) => {
        const today = todayISO();
        set((s) => {
          const prev = s.sectionCompletions[sectionId] ?? [];
          if (prev[prev.length - 1] === today) return {};
          return { sectionCompletions: { ...s.sectionCompletions, [sectionId]: [...prev, today].slice(-365) } };
        });
      },

      // Asma Al-Husna personal tracking
      asmaHusnaMemorized: [],
      toggleAsmaMemorized: (id) =>
        set((s) => ({
          asmaHusnaMemorized: s.asmaHusnaMemorized.includes(id)
            ? s.asmaHusnaMemorized.filter((x) => x !== id)
            : [...s.asmaHusnaMemorized, id],
        })),
      asmaHusnaFavorites: [],
      toggleAsmaFavorite: (id) =>
        set((s) => ({
          asmaHusnaFavorites: s.asmaHusnaFavorites.includes(id)
            ? s.asmaHusnaFavorites.filter((x) => x !== id)
            : [...s.asmaHusnaFavorites, id],
        })),

      // Duas favorites
      duaFavorites: [],
      toggleDuaFavorite: (id) =>
        set((s) => ({
          duaFavorites: s.duaFavorites.includes(id)
            ? s.duaFavorites.filter((x) => x !== id)
            : [...s.duaFavorites, id],
        })),

      // Recently visited surahs
      recentSurahs: [],
      recordRecentSurah: (surahId) =>
        set((s) => ({
          recentSurahs: [surahId, ...s.recentSurahs.filter((x) => x !== surahId)].slice(0, 10),
        })),
      removeRecentSurah: (surahId) =>
        set((s) => ({ recentSurahs: s.recentSurahs.filter((x) => x !== surahId) })),

      localFriends: [],
      addLocalFriend: (f) =>
        set((s) => ({ localFriends: [...s.localFriends.filter((x) => x.id !== f.id), f] })),
      removeLocalFriend: (id) =>
        set((s) => ({ localFriends: s.localFriends.filter((x) => x.id !== id) })),

      groupKhatma: null,
      setGroupKhatma: (g) => set({ groupKhatma: g }),
      sharedKhatmas: [],
      saveSharedKhatma: (keys) =>
        set((s) => {
          const prev = s.sharedKhatmas.find((k) => k.code === keys.code);
          const merged: SharedKhatmaKeys = {
            code: keys.code,
            memberToken: keys.memberToken ?? prev?.memberToken ?? null,
            ownerToken: keys.ownerToken ?? prev?.ownerToken ?? null,
            name: keys.name ?? prev?.name,
          };
          return { sharedKhatmas: [merged, ...s.sharedKhatmas.filter((k) => k.code !== keys.code)].slice(0, 10) };
        }),
      forgetSharedKhatma: (code) => set((s) => ({ sharedKhatmas: s.sharedKhatmas.filter((k) => k.code !== code) })),
      toggleGroupKhatmaJuz: (memberId, juzNum) =>
        set((s) => {
          if (!s.groupKhatma) return {};
          return {
            groupKhatma: {
              ...s.groupKhatma,
              members: s.groupKhatma.members.map((m) => {
                if (m.memberId !== memberId) return m;
                const has = m.completedJuz.includes(juzNum);
                return {
                  ...m,
                  completedJuz: has
                    ? m.completedJuz.filter((j) => j !== juzNum)
                    : [...m.completedJuz, juzNum],
                };
              }),
            },
          };
        }),

      weeklyChallenge: null,
      setWeeklyChallenge: (c) => set({ weeklyChallenge: c }),
      toggleWeeklyChallengeDay: (dateISO) =>
        set((s) => {
          if (!s.weeklyChallenge) return {};
          const done = !s.weeklyChallenge.progress[dateISO];
          const nextProgress = { ...s.weeklyChallenge.progress, [dateISO]: done };
          const completedCount = Object.values(nextProgress).filter(Boolean).length;
          return {
            weeklyChallenge: {
              ...s.weeklyChallenge,
              progress: nextProgress,
              completed: completedCount >= (s.weeklyChallenge.type === "al_kahf" ? 1 : 5),
            },
          };
        }),

      weeklyReportSentISO: null,
      setWeeklyReportSentISO: (iso) => set({ weeklyReportSentISO: iso }),

      onboardingDone: false,
      setOnboardingDone: (done) => set({ onboardingDone: done }),
    }),
    {
      name: "noor_store_v1",
      storage: createJSONStorage(() => ({
        ...accountScopedLocalStorage,
        // Zustand's persist migration result is merged before an async migration
        // promise is awaited in the installed version. Import legacy Hadith data
        // while reading the snapshot so it cannot be stripped before IDB commits.
        getItem: async (name) => {
          // A damaged save is set aside here and the last good copy read instead.
          const serialized = readSaved(accountScopedLocalStorage, name);
          if (serialized === null) return null;

          let envelope: { state?: unknown; version?: unknown };
          try {
            envelope = JSON.parse(serialized) as { state?: unknown; version?: unknown };
          } catch {
            return serialized;
          }

          const state = envelope.state;
          if (
            typeof envelope.version === "number" &&
            envelope.version !== 35 &&
            state !== null &&
            typeof state === "object"
          ) {
            const legacy = state as Record<string, unknown>;
            const oldBM = legacy.hadithBookmarks;
            const oldPR = legacy.hadithProgress;
            const oldNT = legacy.hadithNotes;
            const oldMC = legacy.hadithMemoCards;
            if (oldBM || oldPR || oldNT || oldMC) {
              try {
                await migrateHadithStateToIDB({
                  bookmarks: (oldBM as Record<string, boolean>) ?? {},
                  progress: (oldPR as Record<string, number>) ?? {},
                  notes: (oldNT as Record<string, string>) ?? {},
                  memoCards: (oldMC as Record<string, HadithMemoCard>) ?? {},
                });
              } catch (cause) {
                // The save is fine; the copy is tried again at the next launch.
                throw new TransientLoadError(cause instanceof Error ? cause.message : String(cause), { cause });
              }
            }
          }

          return serialized;
        },
      })),
      skipHydration: true,
      onRehydrateStorage: () => (_state, error) => {
        persistHydrationError = error ?? null;
      },
      // 11A: Exclude hadith user-state fields from localStorage — they live in IDB now.
      //      This prevents 5 MB quota overflow with 36k hadiths worth of notes/cards.
      //      Also exclude customReminders (IDB-backed — see reminderStorage).
      partialize: (state) => {
        const {
          hadithBookmarks: _hadithBookmarks,
          hadithProgress: _hadithProgress,
          hadithNotes: _hadithNotes,
          hadithMemoCards: _hadithMemoCards,
          customReminders: _customReminders,
          seenTemplateIds: _seenTemplateIds,
          ...rest
        } = state as Record<string, unknown>;
        return rest as Partial<NoorState>;
      },
      // T10: MIGRATION GUARD — whenever new persisted state keys are added:
      //  1. Bump this version number
      //  2. Add a fallback default for the new key in the `migrate` function below
      //  Failure to do so will silently drop data for users upgrading from older versions.
      version: 40,
      // Every load, not only on a version bump: the default merge replaces
      // `prefs` and `reminders` with the saved objects as they are, so a
      // setting added since the last save read `undefined` and its screen
      // crashed (Settings → Appearance, the «أفق» home). Saved values win;
      // anything missing takes its default.
      merge: (persisted, current) => {
        // A field of the wrong type takes its default instead of crashing a screen.
        const saved = keepMatchingTypes(persisted, current, "noor_store_v1");
        return {
          ...current,
          ...saved,
          prefs: normalizePrefs(keepMatchingTypes(saved.prefs, DEFAULT_PREFS, "noor_store_v1.prefs")),
          reminders: { ...current.reminders, ...(saved.reminders && typeof saved.reminders === "object" ? saved.reminders : {}) },
        };
      },
      migrate:(persisted: unknown, previousVersion: number) => {
        const state = (persisted ?? {}) as Partial<NoorState> & { lastDailyResetISO?: string | null };
        const persistedPrefs = state.prefs && typeof state.prefs === "object" ? state.prefs : undefined;
        const persistedReminders =
          state.reminders && typeof state.reminders === "object" ? state.reminders : undefined;
        const mergedReminders = { ...DEFAULT_REMINDERS, ...persistedReminders };
        const normalizedPrefs = normalizePrefs(persistedPrefs);
        const persistedCustomPacks = Array.isArray(state.customPacks) ? state.customPacks : [];
        const baseDhikrMigration = {
          customPacks: persistedCustomPacks,
          progress: sanitizeNumberMap(state.progress),
          favorites: state.favorites ?? {},
          migratedDhikrStateKeys: (state as Partial<NoorState>).migratedDhikrStateKeys ?? {},
        };
        const customDhikrMigration = previousVersion < 38
          ? migrateCustomPackIndexState(baseDhikrMigration)
          : {
              ...baseDhikrMigration,
              customPacks: normalizeCustomPackItemIds(persistedCustomPacks),
            };
        // Apply the historic v27 default only once; preserve later user choices.
        if (previousVersion < 27) normalizedPrefs.mushafTajweedMode = true;
        // A calmer classic home (v39): these cards start hidden once; each can be shown again in Settings → Home.
        if (previousVersion < 39) {
          normalizedPrefs.homeWidgets = { ...normalizedPrefs.homeWidgets, smart: false, checklist: false, tasbeeh: false, dailyWird: false, dailyVerse: false, quests: false };
        }
        // 40: the count's vibration is soft by default. «medium» was the old default
        // (saved for everyone), so it becomes «light»; «strong» and «off» are kept.
        if (previousVersion < 40 && normalizedPrefs.hapticStrength === "medium") {
          normalizedPrefs.hapticStrength = "light";
        }

        return {
          ...state,
          prefs: normalizedPrefs,
          reminders: {
            ...mergedReminders,
            soundProfile: normalizeReminderSoundProfile(mergedReminders.soundProfile),
            prayerSoundProfile: normalizePrayerSoundProfile(mergedReminders.prayerSoundProfile),
            prayerAlerts: normalizePrayerAlerts(mergedReminders.prayerAlerts),
          },
          progress: customDhikrMigration.progress,
          favorites: customDhikrMigration.favorites,
          migratedDhikrStateKeys: customDhikrMigration.migratedDhikrStateKeys,
          videoLibraryProgress: ((state as Partial<NoorState>).videoLibraryProgress && typeof (state as Partial<NoorState>).videoLibraryProgress === "object" ? (state as Partial<NoorState>).videoLibraryProgress : {}) as Record<string, VideoLibraryProgress>,
          videoLibraryBookmarks: ((state as Partial<NoorState>).videoLibraryBookmarks && typeof (state as Partial<NoorState>).videoLibraryBookmarks === "object" ? (state as Partial<NoorState>).videoLibraryBookmarks : {}) as Record<string, boolean>,
          videoLibraryLastVideoId: (state as Partial<NoorState>).videoLibraryLastVideoId ?? null,
          quickTasbeeh: sanitizeNumberMap(state.quickTasbeeh),
          sectionItemOrder: sanitizeOrderMap(state.sectionItemOrder),
          lastCivilResetISO: state.lastCivilResetISO ?? state.lastDailyResetISO ?? null,
          lastIbadahResetISO: state.lastIbadahResetISO ?? state.lastDailyResetISO ?? null,
          lastKnownFajrTime: (state as Partial<NoorState>).lastKnownFajrTime ?? null,
          dailyChecklist: state.dailyChecklist ?? {},
          dailyBetterStepDone: state.dailyBetterStepDone ?? {},
          prayerLog: (state as Partial<NoorState>).prayerLog ?? {},
          favoriteCities: Array.isArray((state as Partial<NoorState>).favoriteCities) ? (state as Partial<NoorState>).favoriteCities! : [],
          customAdhanBase64: (state as Partial<NoorState>).customAdhanBase64 ?? null,
          localFriends: Array.isArray((state as Partial<NoorState>).localFriends) ? (state as Partial<NoorState>).localFriends! : [],
          groupKhatma: (state as Partial<NoorState>).groupKhatma ?? null,
          sharedKhatmas: Array.isArray((state as Partial<NoorState>).sharedKhatmas)
            ? ((state as Partial<NoorState>).sharedKhatmas as unknown[]).filter(
                (k): k is SharedKhatmaKeys => !!k && typeof (k as SharedKhatmaKeys).code === "string" && /^[A-HJ-NP-Z2-9]{8}$/.test((k as SharedKhatmaKeys).code),
              ).slice(0, 10)
            : [],
          weeklyChallenge: (state as Partial<NoorState>).weeklyChallenge ?? null,
          kahfReadOn: Array.isArray((state as Partial<NoorState>).kahfReadOn)
            ? ((state as Partial<NoorState>).kahfReadOn as unknown[]).filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-12)
            : [],
          weeklyReportSentISO: (state as Partial<NoorState>).weeklyReportSentISO ?? null,
          onboardingDone: (state as Partial<NoorState>).onboardingDone ?? false,
          tasbeehLifetime: sanitizeNumberMap((state as Partial<NoorState>).tasbeehLifetime),
          tasbeehDailyLog: ((state as Partial<NoorState>).tasbeehDailyLog && typeof (state as Partial<NoorState>).tasbeehDailyLog === 'object' ? (state as Partial<NoorState>).tasbeehDailyLog : {}) as Record<string, Record<string, number>>,
          tasbeehDayTotals: sanitizeNumberMap((state as Partial<NoorState>).tasbeehDayTotals),
          shortsSeen: sanitizeNumberMap((state as Partial<NoorState>).shortsSeen),
          // New in v31. Without this default an upgrading user hydrates with
          // `undefined` here, and the feed reads it on every card.
          shortsHiddenChannels: (state as Partial<NoorState>).shortsHiddenChannels ?? {},
          ...migrateSharedCustomTasbeehCounter(state as Partial<NoorState>),
          shortsChannelStats: (state as Partial<NoorState>).shortsChannelStats ?? {},
          shortsTopicAffinity: sanitizeNumberMap((state as Partial<NoorState>).shortsTopicAffinity),
          // New in v36. Defaults so an upgrading user hydrates with empty maps
          // rather than `undefined`, which the Qadaa page reads on every render.
          qadaaOwed: sanitizeQadaaMap((state as Partial<NoorState>).qadaaOwed),
          qadaaDone: sanitizeQadaaMap((state as Partial<NoorState>).qadaaDone),
          qadaaDayTotals: sanitizeNumberMap((state as Partial<NoorState>).qadaaDayTotals),
          qadaaDayKinds: sanitizeQadaaDayKinds((state as Partial<NoorState>).qadaaDayKinds),
          qadaaSettings: sanitizeQadaaSettings((state as Partial<NoorState>).qadaaSettings),
          // New in v37: the muhasaba table and the wird table.
          muhasabaLog: sanitizeMuhasabaLog((state as Partial<NoorState>).muhasabaLog),
          muhasabaGender:
            (state as Partial<NoorState>).muhasabaGender === "male" || (state as Partial<NoorState>).muhasabaGender === "female"
              ? ((state as Partial<NoorState>).muhasabaGender as "male" | "female")
              : null,
          muhasabaHidden: sanitizeBoolMap((state as Partial<NoorState>).muhasabaHidden),
          wirdItems: sanitizeWirdItems((state as Partial<NoorState>).wirdItems),
          wirdLog: sanitizeWirdLog((state as Partial<NoorState>).wirdLog),
          // T9: Normalize Quran bookmark keys to canonical "surahId:ayahIndex" form
          quranBookmarks: normalizeQuranBookmarks((state as Partial<NoorState>).quranBookmarks),
          customPacks: customDhikrMigration.customPacks,
          customReminders: Array.isArray((state as Partial<NoorState>).customReminders) ? (state as Partial<NoorState>).customReminders! : [],
          sectionCompletions: (state as Partial<NoorState>).sectionCompletions ?? {},
          sebhaSessions: Array.isArray((state as Partial<NoorState>).sebhaSessions) ? (state as Partial<NoorState>).sebhaSessions! : [],
          sebhaCustom: (state as Partial<NoorState>).sebhaCustom ?? null,
          sebhaTarget: (state as Partial<NoorState>).sebhaTarget ?? 100,
          sebhaCustomList: Array.isArray((state as Partial<NoorState>).sebhaCustomList) ? (state as Partial<NoorState>).sebhaCustomList! : [],
          tasbeehStreak: (state as Partial<NoorState>).tasbeehStreak ?? 0,
          tasbeehStreakBest: (state as Partial<NoorState>).tasbeehStreakBest ?? 0,
          tasbeehLastActiveDate: (state as Partial<NoorState>).tasbeehLastActiveDate ?? null,
          tasbeehDailyGoal: (state as Partial<NoorState>).tasbeehDailyGoal ?? 0,
          tasbeehGoalCelebratedDate: (state as Partial<NoorState>).tasbeehGoalCelebratedDate ?? null,
          asmaHusnaCounts: (state as Partial<NoorState>).asmaHusnaCounts
            ? sanitizeNumberMap((state as Partial<NoorState>).asmaHusnaCounts as Record<string, number>)
            : {},
          // hadith user-state fields are NOT in persist (see partialize above);
          // they'll be loaded from IDB by hydrateHadithState() in main.tsx
          hadithBookmarks: {},
          hadithProgress: {},
          hadithNotes: {},
          hadithMemoCards: {},
          // UX fields — default if not present in older persisted versions
          lastCelebrationAt: (state as Partial<NoorState>).lastCelebrationAt ?? 0,
          lastVisitedSectionId: (state as Partial<NoorState>).lastVisitedSectionId ?? null,
          sectionResume: (state as Partial<NoorState>).sectionResume ?? {},
        } as NoorState;
      }
    }
  )
);

let scopeTransitionQueue: Promise<void> = Promise.resolve();
let latestScopeRequest = 0;
let persistHydrationError: unknown = null;

/** A load that failed for a reason other than the save itself: tried again next launch, never set aside. */
class TransientLoadError extends Error {}

/**
 * Switches the persisted app snapshot only after the target owner is known.
 * Writes are paused while old in-memory state is replaced so none of it can
 * be saved into the destination account's partition.
 */
export function hydrateAccountStorageOwner(owner: AccountStorageOwner): Promise<void> {
  const request = ++latestScopeRequest;
  const transition = scopeTransitionQueue.then(async () => {
    if (request !== latestScopeRequest) return;

    const previousOwner = getAccountStorageOwner();
    const previousState = useNoorStore.getState();
    await withAccountStorageWritesPaused(() => {
      setAccountStorageOwner(owner);
      useNoorStore.setState(useNoorStore.getInitialState(), true);
    });

    try {
      persistHydrationError = null;
      await useNoorStore.persist.rehydrate();
      if (persistHydrationError && !(persistHydrationError instanceof TransientLoadError)) {
        // A save that still fails to load is set aside for the last good copy (or a fresh start).
        setAsideSave(accountScopedLocalStorage, "noor_store_v1");
        persistHydrationError = null;
        await useNoorStore.persist.rehydrate();
      }
      if (persistHydrationError) throw persistHydrationError;
      if (request !== latestScopeRequest) return;
      await Promise.all([hydrateHadithState(), hydrateCustomReminders()]);
      if (request !== latestScopeRequest) return;
      if (!isAccountStorageOwnerTransitionInProgress()) {
        rememberThemeForFirstPaint(useNoorStore.getState().prefs.theme);
      }
    } catch (error) {
      await withAccountStorageWritesPaused(() => {
        setAccountStorageOwner(previousOwner);
        useNoorStore.setState(previousState, true);
      });
      throw error;
    }
  });

  scopeTransitionQueue = transition.catch(() => undefined);
  return transition;
}

/**
 * 11A: Hydrate hadith user-state from IDB into the store.
 * Call this once at app startup (main.tsx) after React has rendered.
 * Safe to call multiple times — just overwrites with the same data.
 */
export async function hydrateHadithState(): Promise<void> {
  const [hadithBookmarks, hadithProgress, hadithNotes, hadithMemoCards] = await Promise.all([
    idbGetAllHadithBookmarks(),
    idbGetAllHadithProgress(),
    idbGetAllHadithNotes(),
    idbGetAllHadithMemoCards(),
  ]);
  useNoorStore.setState({ hadithBookmarks, hadithProgress, hadithNotes, hadithMemoCards });
}

/**
 * Hydrate user-defined custom reminders.
 *
 * `customReminders` lives in localStorage via Zustand's `persist` middleware
 * and is therefore already populated by the time React renders. This function
 * exists primarily so the startup sequence (`main.tsx`) has a stable import
 * surface. It still hot-loads from `reminderStorage.ts` as a last-resort when
 * the persisted snapshot is empty (fresh install, cleared storage).
 */
export async function hydrateCustomReminders(): Promise<void> {
  try {
    const { customReminders } = useNoorStore.getState();
    if (Array.isArray(customReminders) && customReminders.length > 0) return;
    const { loadCustomReminders } = await import("@/lib/reminderStorage");
    const loaded = await loadCustomReminders();
    if (Array.isArray(loaded) && loaded.length > 0) {
      useNoorStore.setState({ customReminders: loaded });
    }
  } catch {
    /* non-fatal — store continues with its persisted snapshot */
  }
}
