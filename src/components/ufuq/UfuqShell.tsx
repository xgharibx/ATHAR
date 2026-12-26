/**
 * The frame of «أفق»: a quiet top bar, the page, and one floating glass tab
 * bar. It replaces the classic header, sidebar, starry background, bottom bar
 * and floating buttons while the new design is on (see AppShell).
 */
import * as React from "react";
import { useHideOnScroll } from "@/hooks/useHideOnScroll";
import { useAlongScroll } from "@/hooks/useScrollRestoration";
import { prefetchWhenIdle } from "@/lib/prefetch";
import { NavLink, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Moon, Pause, Play, Radio, Search, Settings2, Sun, SunMoon, Sunset, Trophy, X } from "lucide-react";
import { DEFAULT_UFUQ_PALETTE, nextUfuqPalette, UFUQ_ROUND } from "@/lib/design";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { UpdatePill } from "@/components/layout/UpdatePill";
import { getRadioState, stopRadio, subscribeRadio, toggleRadio } from "@/lib/radioPlayer";
import { useNoorStore } from "@/store/noorStore";
import { useTodayKey } from "@/hooks/useTodayKey";
import { isKhatmaDateWithinPlan } from "@/lib/quranKhatma";
import { IconExplore, IconPrayer, IconQuran, IconTasbeeh, IconToday } from "@/components/ufuq/UfuqIcons";
import { ListenMiniPlayer } from "@/components/listen/MiniPlayer";
import { DesignSwitch } from "@/components/layout/DesignSwitch";
import { isUfuqTabRoot, ufuqTabFor, ufuqTitleFor, UFUQ_TABS, type UfuqTabId } from "@/components/ufuq/ufuqNav";

import { LiveGardenLazy } from "@/components/ufuq/ufuqLazy";
import { goBack } from "@/lib/backStack";
import { openTab } from "@/lib/appHistory";
import { plainClick, UpLink } from "@/components/UpLink";
import { useReread } from "@/hooks/useOnReturn";

const CommandPalette = React.lazy(() =>
  import("@/components/layout/CommandPalette").then((m) => ({ default: m.CommandPalette })),
);
const QuickTasbeehFab = React.lazy(() =>
  import("@/components/layout/QuickTasbeehFab").then((m) => ({ default: m.QuickTasbeehFab })),
);

/** Search opens instantly: its code is fetched while the app is idle. */
function usePrefetchSearch() {
  React.useEffect(() => prefetchWhenIdle(() => import("@/components/layout/CommandPalette")), []);
}

const TAB_ICONS: Record<UfuqTabId, (props: { active?: boolean; size?: number }) => React.ReactElement> = {
  today: IconToday,
  quran: IconQuran,
  prayer: IconPrayer,
  tasbeeh: IconTasbeeh,
  explore: IconExplore,
};

function useScrolled(threshold = 8) {
  const [scrolled, setScrolled] = React.useState(false);
  useAlongScroll(React.useCallback(() => setScrolled(window.scrollY > threshold), [threshold]));
  return scrolled;
}


/**
 * Athar's own mark — the fingerprint with «أثر» across it, taken from the
 * app icon — and its line, «همسة تطمئن قلبك، وتترك أثرًا».
 */
function UfuqBrand({ compact = false }: { compact?: boolean }) {
  const base = import.meta.env.BASE_URL ?? "/";
  return (
    <UpLink to="/" className={`u-brand${compact ? " is-compact" : ""}`} aria-label="أثر — همسة تطمئن قلبك، وتترك أثرًا">
      <span
        className="u-brand-mark"
        aria-hidden="true"
        style={{
          ["--u-brand-print" as string]: `url("${base}brand/athar-print.png")`,
          ["--u-brand-word" as string]: `url("${base}brand/athar-word.png")`,
        }}
      >
        <span className="u-brand-print" />
        <span className="u-brand-word" />
      </span>
      {compact ? null : (
        <span className="u-brand-slogan" aria-hidden="true">
          همسة تطمئن قلبك،
          <br />
          وتترك أثرًا
        </span>
      )}
    </UpLink>
  );
}

/** Each look of «أفق» in the top bar: its sign, and what it is called when it comes. */
const LOOKS: Record<(typeof UFUQ_ROUND)[number], { sign: typeof Sun; size: number; name: string }> = {
  day: { sign: Sun, size: 19, name: "نهار" },
  dusk: { sign: Sunset, size: 19, name: "غروب" },
  night: { sign: Moon, size: 18, name: "ليل" },
  time: { sign: SunMoon, size: 19, name: "حسب الوقت" },
};

/**
 * The hour of «أفق», from the top bar: day, dusk, night, and then by the hour itself (the prayer times). A touch
 * goes on to the next, and says its name: by the hour it may look as it did before.
 */
function HourButton() {
  const palette = useNoorStore((s) => s.prefs.ufuqPalette) ?? DEFAULT_UFUQ_PALETTE;
  const setPrefs = useNoorStore((s) => s.setPrefs);
  // «الهاتف», from the settings, turns by itself as well: it stands under the same sign.
  const now = palette === "auto" ? "time" : palette;
  const next = nextUfuqPalette(palette) as keyof typeof LOOKS;
  const name = palette === "auto" ? "حسب الهاتف" : LOOKS[now].name;
  // Its name shows as it is touched, and is gone in under a second. Not a toast: that would lie over the button, which is touched again.
  const [said, setSaid] = React.useState(0);
  React.useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(0), 900);
    return () => window.clearTimeout(timer);
  }, [said]);
  return (
    <button
      type="button"
      className="u-icon-btn u-daynight"
      data-now={now}
      aria-label={`المظهر: ${name}. التالي: ${LOOKS[next].name}`}
      title={`بدّل إلى: ${LOOKS[next].name}`}
      onClick={() => {
        setPrefs({ ufuqPalette: next });
        setSaid((n) => n + 1);
      }}
    >
      {UFUQ_ROUND.map((of) => {
        const { sign: Sign, size } = LOOKS[of];
        return <Sign key={of} size={size} aria-hidden="true" className={`u-hour-${of}`} />;
      })}
      {said ? <span key={said} className="u-hour-name" aria-hidden="true">{name}</span> : null}
    </button>
  );
}

function UfuqTopBar({ onSearch }: { onSearch: () => void }) {
  const location = useLocation();
  const scrolled = useScrolled();
  const root = isUfuqTabRoot(location.pathname);
  const title = ufuqTitleFor(location.pathname);

  return (
    <header data-app-topbar="" className={`u-topbar ${scrolled ? "is-scrolled" : ""} ${root ? "is-root" : ""}`}>
      <div className="u-topbar-row">
        <div className="u-topbar-start">
          {root ? (
            <UfuqBrand />
          ) : (
            <>
              <button
                type="button"
                className="u-icon-btn"
                aria-label="رجوع"
                onClick={goBack}
              >
                <ChevronRight size={22} aria-hidden="true" />
              </button>
              {/* Athar's mark on every page, not only the tabs' own. */}
              <UfuqBrand compact />
            </>
          )}
        </div>
        <div className="u-topbar-title">
          {root ? <DesignSwitch /> : title}
        </div>
        <div className="u-topbar-end">
          <UpdatePill />
          <HourButton />
          {/* «المتصدرون», quietly: a trophy on «اليوم», as games sit in a phone's own apps. */}
          {location.pathname === "/" ? (
            <NavLink to="/leaderboard" className="u-icon-btn u-hide-narrow" aria-label="المتصدرون">
              <Trophy size={19} aria-hidden="true" />
            </NavLink>
          ) : null}
          {/* A section's own tools come here (the Quran's), in place of the app's search. */}
          <span data-topbar-slot="tools" className="contents" />
          <button type="button" className="u-icon-btn" data-app-search="" aria-label="بحث" onClick={onSearch}>
            <Search size={19} aria-hidden="true" />
          </button>
          <UpLink to="/settings" className="u-icon-btn" aria-label="الإعدادات">
            <Settings2 size={19} aria-hidden="true" />
          </UpLink>
        </div>
      </div>
      <OfflineBanner />
    </header>
  );
}

function useRadio() {
  const [state, setState] = useReread(getRadioState);
  React.useEffect(() => subscribeRadio(() => setState(getRadioState())), []);
  return state;
}

/** While the Quran radio plays, a small strip rides above the tab bar. */
function NowPlaying() {
  const radio = useRadio();
  const active = radio.playing || radio.loading;
  const station = radio.stations[radio.stationIdx]?.label ?? "راديو القرآن";
  return (
    <AnimatePresence>
      {active ? (
        <motion.div
          key="now-playing"
          // Rises from behind the tab bar; never faded, because a fading
          // frosted surface is drawn black for a moment on the iPhone.
          initial={{ y: 64 }}
          animate={{ y: 0 }}
          exit={{ y: 64 }}
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="u-now-playing"
          role="region"
          aria-label="راديو القرآن"
        >
          <span className="u-now-playing-icon" aria-hidden="true"><Radio size={15} /></span>
          <span className="u-now-playing-text">
            <b>راديو القرآن</b>
            <span>{radio.loading ? "جارٍ الاتصال…" : station}</span>
          </span>
          <button type="button" className="u-icon-btn" aria-label={radio.playing ? "إيقاف مؤقت" : "تشغيل"} onClick={() => toggleRadio()}>
            {radio.playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
          </button>
          <button type="button" className="u-icon-btn" aria-label="إغلاق الراديو" onClick={() => stopRadio()}>
            <X size={17} aria-hidden="true" />
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function UfuqTabBar() {
  const location = useLocation();
  const hiddenByScroll = useHideOnScroll();
  const current = ufuqTabFor(location.pathname);
  const khatmaStartISO = useNoorStore((s) => s.khatmaStartISO);
  const khatmaDays = useNoorStore((s) => s.khatmaDays);
  const khatmaDone = useNoorStore((s) => s.khatmaDone);
  const today = useTodayKey();
  const quranDue = Boolean(
    khatmaStartISO && khatmaDays && isKhatmaDateWithinPlan(today, khatmaStartISO, khatmaDays) && !khatmaDone?.[today],
  );
  return (
    // (`layoutScroll`: the bar stays in its place while the page scrolls. The pill is measured without the page's scroll then; it flew across the page on the way back to one that had been scrolled.)
    <motion.div layoutScroll className={`u-tabbar-wrap ${hiddenByScroll ? "is-hidden" : ""}`}>
      <div className="u-tabbar-stack">
        <ListenMiniPlayer variant="ufuq" />
        <NowPlaying />
        <nav className="u-tabbar" aria-label="التنقل الرئيسي">
          {UFUQ_TABS.map((tab) => {
            const active = tab.id === current;
            const Icon = TAB_ICONS[tab.id];
            return (
              <NavLink
                key={tab.id}
                to={tab.path}
                end={tab.path === "/"}
                className="u-tab"
                onClick={(e) => {
                  if (!plainClick(e)) return;
                  e.preventDefault();
                  openTab(tab.path, ufuqTabFor);
                }}
                aria-current={active ? "page" : undefined}
                aria-label={tab.id === "quran" && quranDue ? `${tab.label} — ورد اليوم لم يكتمل` : tab.label}
                tabIndex={hiddenByScroll ? -1 : undefined}
              >
                {active ? (
                  <motion.span
                    layoutId="u-tab-pill"
                    className="u-tab-pill"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  />
                ) : null}
                <Icon active={active} size={23} />
                <span aria-hidden="true">{tab.label}</span>
                {tab.id === "quran" && quranDue && !active ? <span className="u-tab-dot" aria-hidden="true" /> : null}
              </NavLink>
            );
          })}
        </nav>
      </div>
    </motion.div>
  );
}

export function UfuqShell({ children }: { children: React.ReactNode }) {
  usePrefetchSearch();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const look = useNoorStore((s) => s.prefs.ufuqLook ?? "live");
  const garden = look !== "plain";

  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    globalThis.addEventListener("keydown", handler);
    return () => globalThis.removeEventListener("keydown", handler);
  }, []);

  React.useEffect(() => {
    const title = ufuqTitleFor(location.pathname);
    document.title = location.pathname === "/" ? "أثر" : `${title} — أثر`;
  }, [location.pathname]);

  return (
    <div className="u-frame">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:right-4 focus:z-(--z-page-top) focus:px-4 focus:py-2 focus:rounded-full focus:bg-(--accent) focus:text-(--on-accent) focus:text-sm focus:font-semibold"
      >
        انتقل إلى المحتوى الرئيسي
      </a>
      {garden ? (
        <React.Suspense fallback={null}>
          <LiveGardenLazy />
        </React.Suspense>
      ) : (
        <div className="u-horizon" aria-hidden="true" />
      )}
      {paletteOpen ? (
        <React.Suspense fallback={null}>
          <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} />
        </React.Suspense>
      ) : null}
      <UfuqTopBar onSearch={() => setPaletteOpen(true)} />
      <main id="main-content" tabIndex={-1} aria-label="المحتوى الرئيسي" className="u-main focus:outline-hidden">
        {children}
      </main>
      <React.Suspense fallback={null}>
        <QuickTasbeehFab variant="ufuq" />
      </React.Suspense>
      <UfuqTabBar />
    </div>
  );
}
