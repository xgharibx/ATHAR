import * as React from "react";
import { Route, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";

import { useApplyTheme } from "@/hooks/useApplyTheme";
import { AppShell } from "@/components/layout/AppShell";
import { KeptScreens } from "@/components/KeptScreens";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { LeaderboardSyncBridge } from "@/components/leaderboard/LeaderboardSyncBridge";
import { useNoorStore } from "@/store/noorStore";
import { UfuqHomeLazy } from "@/components/ufuq/ufuqLazy";
import { lazyWithPreload } from "@/lib/lazyPreload";
import { fetchAhead, knowFrames, type Frame } from "@/lib/screens";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { FirstRunPermissions } from "@/components/onboarding/FirstRunPermissions";
import { AnswerArrived } from "@/components/companion/AnswerArrived";
import { AppDialogHost } from "@/components/ui/AppDialogs";
import { AppLockGate } from "@/components/security/AppLockGate";
import { getLocalDateKey, getNextIbadahBoundary, getNextLocalMidnight, shiftDateKey } from "@/lib/dayBoundaries";
import { usePrayerTimes, writeCachedCoords } from "@/hooks/usePrayerTimes";
import toast from "react-hot-toast";
import { usePrayerLiveActivity } from "@/hooks/usePrayerLiveActivity";
import { syncReminders, registerNotificationDeepLinkListener, ensureDefaultNotificationChannels, type PrayerNotificationDay } from "@/lib/reminders";
import { syncCustomReminders } from "@/lib/reminderSync";
import { syncWakes } from "@/lib/wakeAlarm";
import { useKhatmaReminderSync } from "@/hooks/useKhatmaReminderSync";
import { CUSTOM_REMINDER_PERMISSION_CHANGE_EVENT } from "@/lib/customReminderNotifications";
import { listenForAppResume } from "@/lib/reminderAppResume";
import { syncAllWidgets } from "@/lib/widgetDataBridge";
import { PwaInstallBanner } from "@/components/brand/PwaInstallBanner";
import { GetTheAppPrompt } from "@/components/brand/GetTheAppPrompt";
import { useAppOfferShowing } from "@/lib/getTheApp";
import { useCloudSync } from "@/hooks/useCloudSync";
import { useQueryClient } from "@tanstack/react-query";
import { idbPruneQuranTranslationCache } from "@/lib/quranIDB";
import { StartupReady } from "@/components/StartupReady";
import { useStartupReady } from "@/hooks/useStartupReady";
import { warmBundledAdhkar } from "@/data/load";
import { afterStartupReady } from "@/lib/startup";
import { sectionStarted } from "@/lib/dhikrItemIdentity";
import { isRamadan } from "@/lib/ramadan";
import { indexAppForSpotlight } from "@/lib/spotlight";
import { followTravel } from "@/lib/travelLocation";
import { startContinueReadingShortcut } from "@/lib/continueReading";
import { useScrollPlace } from "@/hooks/useScrollRestoration";
import { lyingBeneath } from "@/lib/appHistory";
import { FeedbackPage } from "@/pages/Feedback";

/** Wraps a lazy route element with Suspense + per-route RouteErrorBoundary */
/** The first «أثر» lived at /companion: its links, and what they ask, lead to «اسأل أثر». */
function ToAsk() {
  return <Navigate to={{ pathname: "/ask", search: useLocation().search }} replace />;
}

function S({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return (
    <RouteErrorBoundary>
      <React.Suspense fallback={null}>
        {children}
        {/* Home waits for its bundled adhkar data; other routes can render controls immediately. */}
        <StartupReady ready={location.pathname !== "/"} />
      </React.Suspense>
    </RouteErrorBoundary>
  );
}

const loadHomeRoute = () => import("@/pages/Home").then((m) => ({ default: m.HomePage }));
const ClassicHomePage = lazyWithPreload(loadHomeRoute);
const ClassicNewHomePage = lazyWithPreload(() => import("@/pages/HomeNew").then((m) => ({ default: m.ClassicNewHomePage })));
const ExplorePage = lazyWithPreload(() => import("@/pages/Explore"));

/** «اليوم» in «أفق», the reorganised home in «الكلاسيكي الجديد», the classic home otherwise. */
const HOMES: { [design: string]: typeof ClassicHomePage } = { ufuq: UfuqHomeLazy, "classic-new": ClassicNewHomePage };
const homeOf = (design = "") => HOMES[design] ?? ClassicHomePage;
const homeNow = () => homeOf(useNoorStore.getState().prefs.designMode);
function HomePage() {
  const design = useNoorStore((s) => s.prefs.designMode);
  const Home = homeOf(design);
  return <Home />;
}
HomePage.preload = () => homeNow().preload();
HomePage.loaded = () => homeNow().loaded();
const CategoryPage = lazyWithPreload(() => import("@/pages/Category").then((m) => ({ default: m.CategoryPage })));
const SearchPage = lazyWithPreload(() => import("@/pages/Search").then((m) => ({ default: m.SearchPage })));
const FavoritesPage = lazyWithPreload(() => import("@/pages/Favorites").then((m) => ({ default: m.FavoritesPage })));
const SettingsPage = lazyWithPreload(() => import("@/pages/Settings").then((m) => ({ default: m.SettingsPage })));
const SourcesPage = lazyWithPreload(() => import("@/pages/Sources").then((m) => ({ default: m.SourcesPage })));
const InsightsPage = lazyWithPreload(() => import("@/pages/Insights").then((m) => ({ default: m.InsightsPage })));
const LeaderboardPage = lazyWithPreload(() => import("@/pages/Leaderboard").then((m) => ({ default: m.LeaderboardPage })));
const NotFoundPage = lazyWithPreload(() => import("@/pages/NotFound").then((m) => ({ default: m.NotFoundPage })));
const PrayerTimesPage = lazyWithPreload(() => import("@/pages/PrayerTimes").then((m) => ({ default: m.PrayerTimesPage })));
const SebhaPage = lazyWithPreload(() => import("@/pages/Sebha").then((m) => ({ default: m.SebhaPage })));
const AskPage = lazyWithPreload(() => import("@/athar2/AskPage"));
const RemindersPage = lazyWithPreload(() => import("@/pages/Reminders").then((m) => ({ default: m.RemindersPage })));
const HadithSharhPage = lazyWithPreload(() => import("@/pages/HadithSharh").then((m) => ({ default: m.HadithSharhPage })));
const QiblaPage = lazyWithPreload(() => import("@/pages/Qibla").then((m) => ({ default: m.QiblaPage })));

// C1-C7: New content pages
const AsmaAlHusnaPage = lazyWithPreload(() => import("@/pages/AsmaAlHusna").then((m) => ({ default: m.AsmaAlHusnaPage })));
const DuasPage = lazyWithPreload(() => import("@/pages/Duas").then((m) => ({ default: m.DuasPage })));
const QuranVocabPage = lazyWithPreload(() => import("@/pages/QuranVocab").then((m) => ({ default: m.QuranVocabPage })));
const ProphetStoriesPage = lazyWithPreload(() => import("@/pages/ProphetStories").then((m) => ({ default: m.ProphetStoriesPage })));
const KnowledgeSectionPage = lazyWithPreload(() => import("@/pages/KnowledgeSection").then((m) => ({ default: m.KnowledgeSectionPage })));
// Each knowledge section's text (~10–25 KB each, ~100 KB together) loads with its own
// page, not with the app: they used to sit in the bundle every launch has to read.
const knowledgeSection = (load: () => Promise<{ default: React.ComponentProps<typeof KnowledgeSectionPage>["config"] }>) =>
  lazyWithPreload(() => load().then((m) => ({ default: () => <KnowledgeSectionPage config={m.default} /> })));
const AngelsPage = knowledgeSection(() => import("@/data/angels").then((m) => ({ default: m.ANGELS_SECTION })));
const DivineBooksPage = knowledgeSection(() => import("@/data/divineBooks").then((m) => ({ default: m.DIVINE_BOOKS_SECTION })));
const IslamPillarsPage = knowledgeSection(() => import("@/data/islamPillars").then((m) => ({ default: m.ISLAM_PILLARS_SECTION })));
const FaithPillarsPage = knowledgeSection(() => import("@/data/faithPillars").then((m) => ({ default: m.FAITH_PILLARS_SECTION })));
const FaithBranchesPage = knowledgeSection(() => import("@/data/faithBranches").then((m) => ({ default: m.FAITH_BRANCHES_SECTION })));
const MajorSinsPage = knowledgeSection(() => import("@/data/majorSins").then((m) => ({ default: m.MAJOR_SINS_SECTION })));
const PrayerGuidePage = lazyWithPreload(() => import("@/pages/PrayerGuide").then((m) => ({ default: m.PrayerGuidePage })));
const WuduGuidePage = lazyWithPreload(() => import("@/pages/WuduGuide").then((m) => ({ default: m.WuduGuidePage })));
const RuqyahPage = lazyWithPreload(() => import("@/pages/Ruqyah").then((m) => ({ default: m.RuqyahPage })));
const LibraryPage = lazyWithPreload(() => import("@/pages/Library").then((m) => ({ default: m.LibraryPage })));
const LibraryItemPage = lazyWithPreload(() => import("@/pages/LibraryItem").then((m) => ({ default: m.LibraryItemPage })));
const VideoLibraryPage = lazyWithPreload(() => import("@/pages/VideoLibrary").then((m) => ({ default: m.VideoLibraryPage })));
const HadithBooksPage = lazyWithPreload(() => import("@/pages/HadithBooks").then((m) => ({ default: m.HadithBooksPage })));
const HadithBookViewPage = lazyWithPreload(() => import("@/pages/HadithBookView").then((m) => ({ default: m.HadithBookViewPage })));
const HadithReaderPage = lazyWithPreload(() => import("@/pages/HadithReader").then((m) => ({ default: m.HadithReaderPage })));
const HadithMemoPage = lazyWithPreload(() => import("@/pages/HadithMemo").then((m) => ({ default: m.HadithMemoPage })));
const HadithTodayPage = lazyWithPreload(() => import("@/pages/HadithToday").then((m) => ({ default: m.HadithTodayPage })));
const CompanionsPage = lazyWithPreload(() => import("@/pages/Companions"));
const SeerahPage = lazyWithPreload(() => import("@/pages/SeerahTimeline"));
const QadaaPage = lazyWithPreload(() => import("@/pages/Qadaa").then((m) => ({ default: m.QadaaPage })));
const WirdPage = lazyWithPreload(() => import("@/pages/Wird").then((m) => ({ default: m.WirdPage })));
const MuhasabaPage = lazyWithPreload(() => import("@/pages/Muhasaba").then((m) => ({ default: m.MuhasabaPage })));
const CustomAdhkarPage = lazyWithPreload(() => import("@/pages/CustomAdhkar").then((m) => ({ default: m.CustomAdhkarPage })));
const NearbyMosquesPage = lazyWithPreload(() => import("@/pages/NearbyMosques").then((m) => ({ default: m.NearbyMosquesPage })));
const ShortsPage = lazyWithPreload(() => import("@/pages/Shorts").then((m) => ({ default: m.ShortsPage })));

// ── الإعجاز العلمي (MIRC) section ──
import { IjazShell } from "@/components/layout/IjazShell";
import { syncBackSwipe } from "@/lib/backSwipe";
// «القرآن الكريم»: a second Quran section, built separately from the first (docs/QURAN_V2.md).
const Quran2Shell = lazyWithPreload(() => import("@/quran2/Quran2Shell").then((m) => ({ default: m.Quran2Shell })));
const QuranReadingShell = lazyWithPreload(() => import("@/quran2/Quran2Shell").then((m) => ({ default: m.QuranReadingShell })));
const QuranRedirect = lazyWithPreload(() => import("@/quran2/redirects").then((m) => ({ default: m.QuranRedirect })));
const HifzRedirect = lazyWithPreload(() => import("@/quran2/redirects").then((m) => ({ default: m.HifzRedirect })));
const Q2Hub = lazyWithPreload(() => import("@/quran2/pages/Hub"));
const Q2Downloads = lazyWithPreload(() => import("@/quran2/pages/Downloads"));
const Q2Index = lazyWithPreload(() => import("@/quran2/pages/IndexPage"));
const Q2Reader = lazyWithPreload(() => import("@/quran2/pages/Reader"));
const Q2Roots = lazyWithPreload(() => import("@/quran2/pages/Roots"));
const Q2RootPage = lazyWithPreload(() => import("@/quran2/pages/RootPage"));
const Q2Search = lazyWithPreload(() => import("@/quran2/pages/SearchPage"));
const Q2Numbers = lazyWithPreload(() => import("@/quran2/pages/Numbers"));
const Q2TafsirCompare = lazyWithPreload(() => import("@/quran2/pages/TafsirCompare"));
const Q2Marks = lazyWithPreload(() => import("@/quran2/pages/Marks"));
const Q2Khatma = lazyWithPreload(() => import("@/quran2/pages/Khatma"));
const Q2MushafPage = lazyWithPreload(() => import("@/quran2/pages/MushafPage"));
const Q2TafsirHome = lazyWithPreload(() => import("@/quran2/pages/TafsirHome"));
const Q2TafsirRead = lazyWithPreload(() => import("@/quran2/pages/TafsirRead"));
const Q2Tajweed = lazyWithPreload(() => import("@/quran2/pages/Tajweed"));
const Q2TajweedSession = lazyWithPreload(() => import("@/quran2/pages/TajweedSession"));
// «الحفظ والتسميع» (src/hifz2).
const Hifz2Home = lazyWithPreload(() => import("@/hifz2/pages/Home"));
const Hifz2Recite = lazyWithPreload(() => import("@/hifz2/pages/Recite"));
const Hifz2Pocket = lazyWithPreload(() => import("@/hifz2/pages/Pocket"));
const Hifz2Record = lazyWithPreload(() => import("@/hifz2/pages/Record"));
const Hifz2Lesson = lazyWithPreload(() => import("@/hifz2/pages/Lesson"));
const Hifz2Held = lazyWithPreload(() => import("@/hifz2/pages/Held"));
const Hifz2Plan = lazyWithPreload(() => import("@/hifz2/pages/Plan"));
const Hifz2Light = lazyWithPreload(() => import("@/hifz2/pages/Light"));
const Hifz2Pray = lazyWithPreload(() => import("@/hifz2/pages/Pray"));
const Hifz2Arda = lazyWithPreload(() => import("@/hifz2/pages/Arda"));
const Hifz2Forks = lazyWithPreload(() => import("@/hifz2/pages/Forks"));
const Hifz2Fork = lazyWithPreload(() => import("@/hifz2/pages/Fork"));
const Hifz2Mine = lazyWithPreload(() => import("@/hifz2/pages/Mine"));
const Hifz2OwnPage = lazyWithPreload(() => import("@/hifz2/pages/OwnPage"));
const Hifz2Radd = lazyWithPreload(() => import("@/hifz2/pages/Radd"));
const Hifz2Person = lazyWithPreload(() => import("@/hifz2/pages/Person"));
const IjazHome          = lazyWithPreload(() => import("@/ijaz/pages/IjazHome"));
const IjazMiracles      = lazyWithPreload(() => import("@/ijaz/pages/IjazMiracles"));
const IjazMiracleDetail = lazyWithPreload(() => import("@/ijaz/pages/IjazMiracleDetail"));
const IjazCategory      = lazyWithPreload(() => import("@/ijaz/pages/IjazCategory"));
const IjazJourney       = lazyWithPreload(() => import("@/ijaz/pages/IjazJourney"));
const IjazRefute        = lazyWithPreload(() => import("@/ijaz/pages/IjazRefute"));
const IjazTimeline      = lazyWithPreload(() => import("@/ijaz/pages/IjazTimeline"));
const IjazVerseExplorer = lazyWithPreload(() => import("@/ijaz/pages/IjazVerseExplorer"));
const IjazSearch        = lazyWithPreload(() => import("@/ijaz/pages/IjazSearch"));
const ListenHomePage = lazyWithPreload(() => import("@/pages/listen/ListenHome").then((m) => ({ default: m.ListenHomePage })));
const ListenReciterPage = lazyWithPreload(() => import("@/pages/listen/ListenReciter").then((m) => ({ default: m.ListenReciterPage })));
const ListenRecitersPage = lazyWithPreload(() => import("@/pages/listen/ListenReciter").then((m) => ({ default: m.ListenRecitersPage })));
const ListenStatsPage = lazyWithPreload(() => import("@/pages/listen/ListenStats").then((m) => ({ default: m.ListenStatsPage })));
const ListenSurahPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenSurahPage })));
const ListenGoldenPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenGoldenPage })));
const ListenQiyamIndexPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenQiyamIndexPage })));
const ListenQiyamPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenQiyamPage })));
const ListenTawasheehPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenTawasheehPage })));
const ListenAlbumPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenAlbumPage })));
const ListenFavoritesPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenFavoritesPage })));
const ListenDownloadsPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenDownloadsPage })));
const ListenPlaylistPage = lazyWithPreload(() => import("@/pages/listen/ListenCollections").then((m) => ({ default: m.ListenPlaylistPage })));

/**
 * The app's three frames, and the screens drawn in each. A screen stays alive
 * beneath the one opened over it, in its own frame or in another
 * (src/components/KeptScreens.tsx), so back finds it as it was left.
 */
const FRAMES: readonly Frame[] = [
  {
    // «القرآن الكريم»: reading, the printed page, memorising and reciting take the whole screen.
    id: "reading",
    code: [QuranReadingShell],
    around: (screens) => <S><QuranReadingShell>{screens}</QuranReadingShell></S>,
    pages: (
      <>
        <Route path="quran/read/:surah" element={<S><Q2Reader /></S>} />
        <Route path="quran/page" element={<S><Q2MushafPage /></S>} />
        <Route path="quran/page/:page" element={<S><Q2MushafPage /></S>} />
        <Route path="quran/tajweed/session" element={<S><Q2TajweedSession /></S>} />
        <Route path="quran/hifz/recite" element={<S><Hifz2Recite /></S>} />
        <Route path="quran/hifz/pocket" element={<S><Hifz2Pocket /></S>} />
        <Route path="quran/hifz/record/:at" element={<S><Hifz2Record /></S>} />
        <Route path="quran/hifz/lesson" element={<S><Hifz2Lesson /></S>} />
        <Route path="quran/hifz/held" element={<S><Hifz2Held /></S>} />
        <Route path="quran/hifz/plan" element={<S><Hifz2Plan /></S>} />
        <Route path="quran/hifz/light" element={<S><Hifz2Light /></S>} />
        <Route path="quran/hifz/pray" element={<S><Hifz2Pray /></S>} />
        <Route path="quran/hifz/arda" element={<S><Hifz2Arda /></S>} />
        <Route path="quran/hifz/forks" element={<S><Hifz2Forks /></S>} />
        <Route path="quran/hifz/fork" element={<S><Hifz2Fork /></S>} />
        <Route path="quran/hifz/mine" element={<S><Hifz2Mine /></S>} />
        <Route path="quran/hifz/mine/:page" element={<S><Hifz2OwnPage /></S>} />
        <Route path="quran/hifz/radd" element={<S><Hifz2Radd /></S>} />
        <Route path="quran/hifz/person" element={<S><Hifz2Person /></S>} />
        {/* The app's earlier Quran addresses (links, widgets, notifications, shortcuts) land in it. */}
        <Route path="mushaf/:page?" element={<S><QuranRedirect from="mushaf" /></S>} />
        <Route path="q2/*" element={<S><QuranRedirect from="q2" /></S>} />
        <Route path="quran/hifz/session" element={<S><HifzRedirect /></S>} />
        <Route path="quran/hifz/similar" element={<S><HifzRedirect /></S>} />
        <Route path="quran/hifz2/*" element={<S><HifzRedirect /></S>} />
        <Route path="quran/tasmee/*" element={<S><HifzRedirect /></S>} />
      </>
    ),
  },
  {
    // ── الإعجاز العلمي section (full-screen dark theme) ──
    id: "ijaz",
    around: (screens) => <IjazShell>{screens}</IjazShell>,
    pages: (
      <Route path="ijaz">
        <Route index element={<S><IjazHome /></S>} />
        <Route path="miracles" element={<S><IjazMiracles /></S>} />
        <Route path="miracles/:slug" element={<S><IjazMiracleDetail /></S>} />
        <Route path="categories/:category" element={<S><IjazCategory /></S>} />
        <Route path="journey" element={<S><IjazJourney /></S>} />
        <Route path="refute" element={<S><IjazRefute /></S>} />
        <Route path="timeline" element={<S><IjazTimeline /></S>} />
        <Route path="verse-explorer" element={<S><IjazVerseExplorer /></S>} />
        <Route path="search" element={<S><IjazSearch /></S>} />
      </Route>
    ),
  },
  {
    id: "app",
    around: (screens) => <AppShell>{screens}</AppShell>,
    pages: (
      <>
        <Route index element={<S><HomePage /></S>} />
        <Route path="c/:id" element={<S><CategoryPage /></S>} />
        <Route path="search" element={<S><SearchPage /></S>} />
        <Route path="explore" element={<S><ExplorePage /></S>} />
        <Route path="favorites" element={<S><FavoritesPage /></S>} />
        <Route path="shorts" element={<S><ShortsPage /></S>} />
        <Route path="quran" element={<S><Quran2Shell /></S>}>
          <Route index element={<S><Q2Hub /></S>} />
          <Route path="index" element={<S><Q2Index /></S>} />
          <Route path="about" element={<Navigate to="/quran" replace />} />
          <Route path="downloads" element={<S><Q2Downloads /></S>} />
          <Route path="hifz" element={<S><Hifz2Home /></S>} />
          <Route path="tajweed" element={<S><Q2Tajweed /></S>} />
          <Route path="roots" element={<S><Q2Roots /></S>} />
          <Route path="roots/:root" element={<S><Q2RootPage /></S>} />
          <Route path="search" element={<S><Q2Search /></S>} />
          <Route path="numbers" element={<S><Q2Numbers /></S>} />
          <Route path="tafsir" element={<S><Q2TafsirHome /></S>} />
          <Route path="tafsir/read/:surah" element={<S><Q2TafsirRead /></S>} />
          <Route path="tafsir/:surah/:ayah" element={<S><Q2TafsirCompare /></S>} />
          <Route path="marks" element={<S><Q2Marks /></S>} />
          <Route path="khatma" element={<S><Q2Khatma /></S>} />
          <Route path="plans" element={<Navigate to="/quran/khatma" replace />} />
        </Route>
        <Route path="listen" element={<S><ListenHomePage /></S>} />
        <Route path="listen/reciters" element={<S><ListenRecitersPage /></S>} />
        <Route path="listen/reciter/:id" element={<S><ListenReciterPage /></S>} />
        <Route path="listen/surah/:n" element={<S><ListenSurahPage /></S>} />
        <Route path="listen/golden" element={<S><ListenGoldenPage /></S>} />
        <Route path="listen/qiyam" element={<S><ListenQiyamIndexPage /></S>} />
        <Route path="listen/qiyam/:id" element={<S><ListenQiyamPage /></S>} />
        <Route path="listen/tawasheeh" element={<S><ListenTawasheehPage /></S>} />
        <Route path="listen/album/:id" element={<S><ListenAlbumPage /></S>} />
        <Route path="listen/favorites" element={<S><ListenFavoritesPage /></S>} />
        <Route path="listen/downloads" element={<S><ListenDownloadsPage /></S>} />
        <Route path="listen/playlist/:id" element={<S><ListenPlaylistPage /></S>} />
        <Route path="listen/stats" element={<S><ListenStatsPage /></S>} />
        <Route path="qadaa" element={<S><QadaaPage /></S>} />
        <Route path="wird" element={<S><WirdPage /></S>} />
        <Route path="muhasaba" element={<S><MuhasabaPage /></S>} />
        <Route path="adhkar/custom" element={<S><CustomAdhkarPage /></S>} />
        <Route path="sebha" element={<S><SebhaPage /></S>} />
        <Route path="tafsir" element={<S><QuranRedirect from="tafsir" /></S>} />
        <Route path="companion" element={<ToAsk />} />
        <Route path="ask" element={<S><AskPage /></S>} />
        <Route path="reminders" element={<S><RemindersPage /></S>} />
        <Route path="library/sharh" element={<S><HadithSharhPage /></S>} />
        <Route path="tasmee" element={<Navigate to="/quran/hifz" replace />} />
        <Route path="qibla" element={<S><QiblaPage /></S>} />
        <Route path="mosques" element={<S><NearbyMosquesPage /></S>} />
        <Route path="prayer-times" element={<S><PrayerTimesPage /></S>} />
        <Route path="insights" element={<S><InsightsPage /></S>} />
        <Route path="leaderboard" element={<S><LeaderboardPage /></S>} />
        <Route path="settings" element={<S><SettingsPage /></S>} />
        <Route path="settings/:group" element={<S><SettingsPage /></S>} />
        <Route path="sources" element={<S><SourcesPage /></S>} />
        {/* C1-C7: New content pages */}
        <Route path="asma" element={<S><AsmaAlHusnaPage /></S>} />
        <Route path="duas" element={<S><DuasPage /></S>} />
        <Route path="quran-vocab" element={<S><QuranVocabPage /></S>} />
        <Route path="stories" element={<S><ProphetStoriesPage /></S>} />
        <Route path="angels" element={<S><AngelsPage /></S>} />
        <Route path="divine-books" element={<S><DivineBooksPage /></S>} />
        <Route path="islam-pillars" element={<S><IslamPillarsPage /></S>} />
        <Route path="faith-pillars" element={<S><FaithPillarsPage /></S>} />
        <Route path="faith-branches" element={<S><FaithBranchesPage /></S>} />
        <Route path="major-sins" element={<S><MajorSinsPage /></S>} />
        <Route path="prayer-guide" element={<S><PrayerGuidePage /></S>} />
        <Route path="wudu" element={<S><WuduGuidePage /></S>} />
        <Route path="ruqyah" element={<S><RuqyahPage /></S>} />
        <Route path="library" element={<S><LibraryPage /></S>} />
        {/* Hadith used to have two separate pages here and at /hadith with
            different stats and different designs — merged into one at
            /hadith; this just keeps old links working. */}
        <Route path="library/hadith" element={<Navigate to="/hadith" replace />} />
        <Route path="library/:collectionId/:entryId" element={<S><LibraryItemPage /></S>} />
        <Route path="video-library" element={<S><VideoLibraryPage /></S>} />
        <Route path="video-library/course/:courseId" element={<S><VideoLibraryPage /></S>} />
        <Route path="video-library/watch/:videoId" element={<S><VideoLibraryPage /></S>} />
        <Route path="video-library/topic/:topicId" element={<S><VideoLibraryPage /></S>} />
        <Route path="video-library/:channelId" element={<S><VideoLibraryPage /></S>} />
        {/* Hadith pages */}
        <Route path="hadith" element={<Outlet />}>
          <Route index element={<S><HadithBooksPage /></S>} />
          <Route path="memo" element={<S><HadithMemoPage /></S>} />
          <Route path="today" element={<S><HadithTodayPage /></S>} />
          <Route path=":bookKey" element={<S><HadithBookViewPage /></S>} />
          <Route path=":bookKey/:hadithNumber" element={<S><HadithReaderPage /></S>} />
        </Route>
        <Route path="companions" element={<S><CompanionsPage /></S>} />
        <Route path="seerah" element={<S><SeerahPage /></S>} />
        <Route path="*" element={<S><NotFoundPage /></S>} />
      </>
    ),
  },
];

knowFrames(FRAMES);

export default function App() {
  const accountScope = useCloudSync();
  const location = useLocation();
  useStartupReady(accountScope.needsImportChoice || Boolean(accountScope.error));
  React.useEffect(() => {
    if (location.pathname !== "/") return;
    // Overlap public Home resources with session and account hydration without
    // reading custom packs until their storage owner has been established.
    void loadHomeRoute().catch(() => undefined);
    void warmBundledAdhkar().catch(() => undefined);
  }, [location.pathname]);

  // Feedback is public: do not block it on auth hydration or onboarding.
  if (/^\/feedback(?:\/|$)/.test(location.pathname)) {
    return <FeedbackPage />;
  }

  if (accountScope.needsImportChoice) {
    return (
      <main className="min-h-screen-safe flex items-center justify-center p-6" dir="rtl">
        <section className="w-full max-w-lg rounded-3xl border border-(--stroke) bg-(--card) p-6">
          <h1 className="text-xl font-bold">بيانات هذا الجهاز وحسابك</h1>
          <p className="mt-3 text-sm leading-7 text-(--muted)">
            وجدنا بيانات محفوظة على هذا الجهاز. اختر إن كنت تريد نسخها إلى حسابك أو إبقاءها على الجهاز فقط.
            ستبقى النسخة الأصلية محفوظة على هذا الجهاز في الحالتين.
          </p>
          <div className="mt-5 grid gap-3">
            <button
              type="button"
              disabled={accountScope.importing || accountScope.checkingImport}
              onClick={() => void accountScope.chooseImport("copy", accountScope.includeCompanionData)}
              className="min-h-[48px] rounded-2xl bg-(--accent) px-4 py-3 font-semibold text-(--on-accent) disabled:opacity-50"
            >
              {accountScope.checkingImport ? "جارٍ فحص البيانات المحلية…" : accountScope.importing ? "جارٍ نسخ البيانات بأمان…" : "نسخ بيانات هذا الجهاز إلى الحساب"}
            </button>
            {accountScope.hasLocalCompanionData && (
              <label className="flex items-start gap-3 rounded-2xl border border-(--stroke) bg-(--card-2) p-3 text-sm leading-6">
                <input
                  type="checkbox"
                  checked={accountScope.includeCompanionData}
                  disabled={accountScope.importing || accountScope.checkingImport}
                  onChange={(event) => accountScope.setIncludeCompanionData(event.currentTarget.checked)}
                  className="mt-1 h-4 w-4 shrink-0 accent-(--accent)"
                />
                <span>
                  <span className="block font-medium">أضم سجل الرفيق وملفه وذاكرته إلى هذا الحساب على هذا الجهاز</span>
                </span>
              </label>
            )}
            <button
              type="button"
              disabled={accountScope.importing || accountScope.checkingImport}
              onClick={() => void accountScope.chooseImport("keep")}
              className="min-h-[48px] rounded-2xl border border-(--stroke) bg-(--card-2) px-4 py-3 font-semibold disabled:opacity-50"
            >
              إبقاؤها على هذا الجهاز فقط
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (!accountScope.ready) {
    if (!accountScope.error) {
      // The pre-JavaScript branded launch surface stays visible until the
      // initial route is usable, including this account hydration period.
      return null;
    }

    return (
      <div className="min-h-screen-safe flex items-center justify-center p-6" dir="rtl">
        <div className="w-full max-w-sm rounded-3xl border border-(--stroke) bg-(--card) p-6 text-center">
          <p role="alert" className="text-sm leading-7">تعذّر تحميل بيانات الحساب بأمان.</p>
          <button type="button" className="mt-4 min-h-[44px] rounded-2xl px-5" onClick={accountScope.retry}>
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  return <AppContent />;
}

function AppContent() {
  useApplyTheme();
  React.useEffect(() => {
    let stop = () => {};
    const cancel = afterStartupReady(() => {
      stop = fetchAhead(lyingBeneath());
    });
    return () => {
      cancel();
      stop();
    };
  }, []);
  const navigate = useNavigate();
  const [reminderScheduleRevision, setReminderScheduleRevision] = React.useState(0);
  const ensureDailyResets = useNoorStore((s) => s.ensureDailyResets);
  const reminders = useNoorStore((s) => s.reminders);
  const customReminders = useNoorStore((s) => s.customReminders);
  const onboardingDone = useNoorStore((s) => s.onboardingDone);
  // On a phone's first visit the website offers the app first; the welcome screens follow.
  const appOfferShowing = useAppOfferShowing();
  const sectionCompletions = useNoorStore((s) => s.sectionCompletions);
  // Two yes/no answers, not the whole count map: every tap on a dhikr changes
  // that map, and watching it here redrew the whole app (and every card of a
  // long list) on each tap.
  const morningStarted = useNoorStore((s) => sectionStarted(s.progress, s.migratedDhikrStateKeys, "morning"));
  const eveningStarted = useNoorStore((s) => sectionStarted(s.progress, s.migratedDhikrStateKeys, "evening"));
  const location = useLocation();
  const prayerTimes = usePrayerTimes();

  React.useEffect(() => {
    const reconcile = () => setReminderScheduleRevision((revision) => revision + 1);
    window.addEventListener(CUSTOM_REMINDER_PERMISSION_CHANGE_EVENT, reconcile);
    const stopListeningForResume = listenForAppResume(reconcile);
    return () => {
      window.removeEventListener(CUSTOM_REMINDER_PERMISSION_CHANGE_EVENT, reconcile);
      stopListeningForResume();
    };
  }, []);
  const fajrTime = prayerTimes.data?.data?.timings?.Fajr ?? null;
  const notificationPrayerTimings = React.useMemo(() => {
    const timings = prayerTimes.data?.data?.timings;
    if (!timings) return null;

    return {
      Fajr: timings.Fajr,
      Sunrise: timings.Sunrise,
      Dhuhr: timings.Dhuhr,
      Asr: timings.Asr,
      Maghrib: timings.Maghrib,
      Isha: timings.Isha,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    prayerTimes.data?.data?.timings?.Asr,
    prayerTimes.data?.data?.timings?.Dhuhr,
    prayerTimes.data?.data?.timings?.Fajr,
    prayerTimes.data?.data?.timings?.Isha,
    prayerTimes.data?.data?.timings?.Maghrib,
    prayerTimes.data?.data?.timings?.Sunrise,
  ]);

  // The rest of the week, so native prayer alarms stay queued while the app
  // is closed. A stable key keeps the reminder sync from re-running on every
  // render of the same data.
  const upcomingPrayerDaysKey = JSON.stringify(prayerTimes.upcoming ?? null);
  const upcomingNotificationPrayerDays = React.useMemo(
    () => (JSON.parse(upcomingPrayerDaysKey) as PrayerNotificationDay[] | null),
    [upcomingPrayerDaysKey],
  );

  const tomorrowNotificationPrayerTimings = React.useMemo(() => {
    const timings = prayerTimes.tomorrow?.data?.timings;
    if (!timings) return null;

    return {
      Fajr: timings.Fajr,
      Sunrise: timings.Sunrise,
      Dhuhr: timings.Dhuhr,
      Asr: timings.Asr,
      Maghrib: timings.Maghrib,
      Isha: timings.Isha,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    prayerTimes.tomorrow?.data?.timings?.Asr,
    prayerTimes.tomorrow?.data?.timings?.Dhuhr,
    prayerTimes.tomorrow?.data?.timings?.Fajr,
    prayerTimes.tomorrow?.data?.timings?.Isha,
    prayerTimes.tomorrow?.data?.timings?.Maghrib,
    prayerTimes.tomorrow?.data?.timings?.Sunrise,
  ]);

  // iOS: the next prayer as a Lock Screen and Dynamic Island countdown.
  const liveActivityTodayKey = getLocalDateKey();
  const liveActivityDays = React.useMemo(() => [
    { dateISO: liveActivityTodayKey, timings: notificationPrayerTimings },
    { dateISO: shiftDateKey(liveActivityTodayKey, 1), timings: tomorrowNotificationPrayerTimings },
    ...(upcomingNotificationPrayerDays ?? []),
  ], [liveActivityTodayKey, notificationPrayerTimings, tomorrowNotificationPrayerTimings, upcomingNotificationPrayerDays]);
  usePrayerLiveActivity(
    reminders.prayerLiveActivity ?? false,
    liveActivityDays,
    reminders.ramadanCountdown === false ? undefined : isRamadan,
  );

  // N6: Smart-reminder completion snapshot — lets reminders skip already-done azkar
  // and switch to a "finish what you started" nudge when partially complete.
  const reminderCompletion = React.useMemo(() => {
    const now = new Date();
    const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const doneToday = (id: string) => (sectionCompletions[id] ?? []).includes(todayISO);
    return {
      morningDone: doneToday("morning"),
      morningStarted,
      eveningDone: doneToday("evening"),
      eveningStarted,
    };
  }, [sectionCompletions, morningStarted, eveningStarted]);

  // Going back finds each page where it was left; one opened anew starts at its top.
  useScrollPlace();

  // The iPhone's edge swipe back: on where a sideways swipe means nothing else.
  React.useEffect(() => syncBackSwipe(location.pathname), [location.pathname]);

  React.useEffect(() => {
    const w = globalThis as typeof globalThis & {
      requestIdleCallback?: (cb: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    // The pages people open first, so the first tap on a tab is as quick as the rest.
    // One page per idle moment: each import also runs that page's code, and all
    // seven at once made one long pause just as the home finished drawing.
    const pages: Array<() => Promise<unknown>> = [
      () => import("@/quran2/pages/Hub"),
      () => import("@/pages/PrayerTimes"),
      () => import("@/pages/Sebha"),
      () => import("@/quran2/pages/Reader"),
      () => import("@/pages/listen/ListenHome"),
      () => import("@/pages/Leaderboard"),
      () => import("@/pages/VideoLibrary"),
    ];

    let active = true;
    let cancelScheduled: (() => void) | undefined;
    const schedule = (run: () => void) => {
      if (typeof w.requestIdleCallback === "function") {
        const id = w.requestIdleCallback(run);
        cancelScheduled = () => w.cancelIdleCallback?.(id);
      } else {
        const id = setTimeout(run, 1200);
        cancelScheduled = () => clearTimeout(id);
      }
    };
    const next = (i: number) => {
      if (!active || i >= pages.length) return;
      // Whether it loads or not (offline), move on to the next page.
      void pages[i]!().catch(() => {}).finally(() => { if (active) schedule(() => next(i + 1)); });
    };
    const cancelWaiting = afterStartupReady(() => schedule(() => next(0)));
    return () => {
      active = false;
      cancelWaiting();
      cancelScheduled?.();
    };
  }, []);

  // Quran Foundation translation text may remain in local storage for at most
  // one week. Prune at startup and when the app returns from the background.
  React.useEffect(() => {
    const prune = () => { void idbPruneQuranTranslationCache(); };
    prune();
    document.addEventListener("visibilitychange", prune);
    return () => document.removeEventListener("visibilitychange", prune);
  }, []);

  // The Quran the rest of the app reads (search, the daily cards, the player's
  // verses) is bundled with the app and read on demand: nothing to copy at startup.

  // Prayer times follow the person when they travel (src/lib/travelLocation.ts).
  const followLocation = useNoorStore((s) => s.prefs.prayerLocationFollow !== false);
  React.useEffect(() => {
    const check = () => {
      void followTravel(writeCachedCoords, { enabled: followLocation }).then((result) => {
        if (result === "moved") toast.success("حدّثنا مواقيت الصلاة لموقعك الجديد");
      });
    };
    const cancelWaiting = afterStartupReady(check);
    const stopListening = listenForAppResume(check);
    return () => {
      cancelWaiting();
      stopListening();
    };
  }, [followLocation]);

  // The phone's own shortcuts into the app: iPhone search (Spotlight) and
  // Android's «تابع القراءة» long-press shortcut.
  React.useEffect(() => {
    const stopContinueReading = startContinueReadingShortcut();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancelWaiting = afterStartupReady(() => {
      timer = globalThis.setTimeout(() => { void indexAppForSpotlight(); }, 4000);
    });
    return () => {
      stopContinueReading();
      cancelWaiting();
      if (timer !== undefined) globalThis.clearTimeout(timer);
    };
  }, []);

  React.useEffect(() => {
    ensureDailyResets(fajrTime);
    let midnightTimeoutId: ReturnType<typeof setTimeout> | null = null;
    let ibadahTimeoutId: ReturnType<typeof setTimeout> | null = null;

    const scheduleMidnightReset = () => {
      const nextMidnight = getNextLocalMidnight(new Date());
      const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - Date.now());
      midnightTimeoutId = globalThis.setTimeout(() => {
        ensureDailyResets(fajrTime);
        scheduleMidnightReset();
      }, msUntilMidnight);
    };

    const scheduleIbadahReset = () => {
      const nextBoundary = getNextIbadahBoundary(new Date(), fajrTime);
      if (!nextBoundary) return;

      const msUntilBoundary = Math.max(1000, nextBoundary.getTime() - Date.now());
      ibadahTimeoutId = globalThis.setTimeout(() => {
        ensureDailyResets(fajrTime);
        scheduleIbadahReset();
      }, msUntilBoundary);
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") ensureDailyResets(fajrTime);
    };
    const onFocus = () => ensureDailyResets(fajrTime);

    document.addEventListener("visibilitychange", onVisible);
    globalThis.addEventListener("focus", onFocus);

    scheduleMidnightReset();
    scheduleIbadahReset();

    return () => {
      if (midnightTimeoutId !== null) {
        globalThis.clearTimeout(midnightTimeoutId);
      }
      if (ibadahTimeoutId !== null) {
        globalThis.clearTimeout(ibadahTimeoutId);
      }
      document.removeEventListener("visibilitychange", onVisible);
      globalThis.removeEventListener("focus", onFocus);
    };
  }, [ensureDailyResets, fajrTime]);

  React.useEffect(() => {
    void syncReminders(reminders, notificationPrayerTimings, reminderCompletion, tomorrowNotificationPrayerTimings, upcomingNotificationPrayerDays);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    notificationPrayerTimings,
    tomorrowNotificationPrayerTimings,
    upcomingNotificationPrayerDays,
    reminders,
    reminderCompletion.morningDone,
    reminderCompletion.morningStarted,
    reminderCompletion.eveningDone,
    reminderCompletion.eveningStarted,
    reminderScheduleRevision,
  ]);

  // Schedule the next-N firings of every user-defined reminder. Each
  // re-render of `customReminders` (add / edit / toggle / delete)
  // tears down the previous schedule and starts fresh. Prayer-time data is
  // threaded through so prayer_aligned/sunnah_aligned reminders resolve to
  // a real time instead of silently never firing (they'd otherwise fall
  // back to their usually-unset `atTimeOfDay`).
  // The Quran plan's daily reminder follows the plan (see khatmaReminder.ts).
  useKhatmaReminderSync();

  React.useEffect(() => {
    const cleanup = syncCustomReminders(customReminders, { prayerTimes: prayerTimes.getPrayerTimingsForDate });
    void syncWakes(customReminders, prayerTimes.getPrayerTimingsForDate);
    return cleanup;
  }, [customReminders, prayerTimes.getPrayerTimingsForDate, reminderScheduleRevision]);

  // 11C: Pre-create default notification channels on native platforms
  React.useEffect(() => {
    void ensureDefaultNotificationChannels();
  }, []);

  // Widget data bridge: sync adhkar + wird progress to native SharedPreferences
  // so Android home-screen widgets can display live data. Before pushing data
  // out, pull in tasbeeh taps made on the home-screen widget so they count
  // toward streaks and stats.
  React.useEffect(() => {
    const syncWidgets = async () => {
      const { mergeTasbeehFromWidget } = await import("@/lib/tasbeehWidgetSync");
      await mergeTasbeehFromWidget();
      const { mergeQadaaFromWidget } = await import("@/lib/qadaaWidgetSync");
      await mergeQadaaFromWidget();
      await syncAllWidgets();
    };
    void syncWidgets();
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncWidgets();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // On a phone «اسأل أثر» has doors outside the app too: they are made ready once it has opened.
  React.useEffect(() => { if (Capacitor.isNativePlatform()) void import("@/athar2/outside").then((m) => m.readyOutside(), () => undefined); }, []);

  // 3C: Register notification deep-link listener on native platforms
  React.useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    registerNotificationDeepLinkListener(navigate).then((fn) => {
      if (cancelled) fn();
      else cleanup = fn;
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [navigate]);

  // Custom adhkar arriving from another device change what the adhkar DB
  // should render, and that DB is a cached query — without invalidating it the
  // user's own adhkar would sit in localStorage unseen until a full reload.
  const queryClient = useQueryClient();
  React.useEffect(() => {
    const onPacks = () => { void queryClient.invalidateQueries({ queryKey: ["adhkar-db"] }); };
    window.addEventListener("athar-data-packs-changed", onPacks);
    return () => window.removeEventListener("athar-data-packs-changed", onPacks);
  }, [queryClient]);

  // «القرآن الكريم»: on phones, the widget «حفظك اليوم» and the daily word of
  // «الحفظ والتسميع», also on days it is not opened; everywhere, its bookmarks,
  // notes and reading kept in step with the rest of the app and the account.
  React.useEffect(() => {
    const stops: Array<() => void> = [];
    let cancelled = false;
    void import("@/hifz2/native").then((m) => {
      if (!cancelled) stops.push(m.startHifzNative());
    });
    void import("@/quran2/bridge").then((m) => {
      if (!cancelled) stops.push(m.startQuranBridge());
    });
    const stop = () => stops.forEach((fn) => fn());
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  // Deliberately NOT cleared on navigation. The confetti is a reward for
  // finishing a dhikr, and cutting it off the instant the screen changes is
  // exactly what made it vanish mid-air — finishing an item often navigates.
  // It is drawn on its own top-level canvas that belongs to no screen, so it
  // is free to finish falling wherever the user goes. Backgrounding the app
  // still clears it (see celebrate.ts): rAF freezes there, so a burst caught
  // mid-flight could never land on its own.

  return (
    <>
      {!onboardingDone && !appOfferShowing && <OnboardingFlow />}
      {/* Once on a new phone: the permissions still missing, also when onboarding was skipped or restored as done. */}
      {onboardingDone && <FirstRunPermissions />}
      <AppLockGate />
      <AnswerArrived />
      <AppDialogHost />
      <LeaderboardSyncBridge />
      <PwaInstallBanner />
      {/* On a phone, the website offers the app from that phone's store. */}
      <GetTheAppPrompt />
      <KeptScreens frames={FRAMES} />
    </>
  );
}
