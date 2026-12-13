import * as React from "react";
import { prefetchWhenIdle } from "@/lib/prefetch";
import * as Dialog from "@radix-ui/react-dialog";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu, Search, Settings2, House, BookOpenText, Heart, LineChart, X, ChevronLeft, CircleDot, Sun, Moon, Clock, BookMarked, Clapperboard, Trophy, Sparkles, Atom } from "lucide-react";
import { toast } from "react-hot-toast";
import { motion } from "framer-motion";

import { NoorBackground } from "@/components/background/NoorBackground";
import { FloatingNav } from "@/components/layout/FloatingNav";
import { useAdhkarDB } from "@/data/useAdhkarDB";
import { coerceCount } from "@/data/types";
import { useNoorStore } from "@/store/noorStore";
import { cn, pct } from "@/lib/utils";
import { IconButton } from "@/components/ui/IconButton";
import { AtharLogo, AtharSlogan } from "@/components/brand/AtharLogo";
import { DesignSwitch } from "@/components/layout/DesignSwitch";
import { GardenOrnaments } from "@/components/brand/GardenOrnaments";
import { getSectionIdentity } from "@/lib/sectionIdentity";
import { ListenMiniPlayer } from "@/components/listen/MiniPlayer";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { UpdatePill } from "@/components/layout/UpdatePill";
import { dhikrStateKey } from "@/lib/dhikrItemIdentity";
import { UfuqShell } from "@/components/ufuq/UfuqShell";
import { useBackClose } from "@/lib/backStack";

/** «حديقة الليل»: the living night garden, loaded only when that theme is on. */
const LiveGardenBackdrop = React.lazy(() =>
  import("@/components/ufuq/garden/LiveGardenBackdrop").then((m) => ({ default: m.LiveGardenBackdrop })),
);

/**
 * The header's hamburger drawer, hidden at the owner's request.
 *
 * Everything it opened is still reachable — the bottom bar, the dots menu, the
 * home screen's section grid, and search — so the space is better spent on
 * something that only appears when it has something to say. The drawer itself
 * is untouched below; flip this to bring the button back.
 */
const SHOW_HEADER_MENU = false;

const CommandPalette = React.lazy(() =>
  import("@/components/layout/CommandPalette").then((m) => ({ default: m.CommandPalette }))
);

/** Search opens instantly: its code is fetched while the app is idle. */
function usePrefetchSearch() {
  React.useEffect(() => prefetchWhenIdle(() => import("@/components/layout/CommandPalette")), []);
}

const QuickTasbeehFab = React.lazy(() =>
  import("@/components/layout/QuickTasbeehFab").then((m) => ({ default: m.QuickTasbeehFab }))
);

const FloatingMedia = React.lazy(() =>
  import("@/components/layout/FloatingMedia").then((m) => ({ default: m.FloatingMedia }))
);

/* -------------------------------------------------- */
/*  Swipe-to-dismiss bottom sheet wrapper              */
/* -------------------------------------------------- */
const BottomSheetContent = React.forwardRef<HTMLDivElement, {
  children: React.ReactNode;
  onClose: () => void;
}>(function BottomSheetContent({ children, onClose }, forwardedRef) {
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const dragRef = React.useRef({ startY: 0, currentY: 0, active: false });

  const onTouchStart = React.useCallback((e: React.TouchEvent) => {
    const touchY = e.touches[0].clientY;
    dragRef.current = { startY: touchY, currentY: touchY, active: true };
  }, []);

  const onTouchMove = React.useCallback((e: React.TouchEvent) => {
    if (!dragRef.current.active || !sheetRef.current) return;
    const dy = e.touches[0].clientY - dragRef.current.startY;
    if (dy < 0) return; // don't drag up
    dragRef.current.currentY = e.touches[0].clientY;
    sheetRef.current.style.transform = `translateY(${dy}px)`;
    sheetRef.current.style.transition = "none";
  }, []);

  const onTouchEnd = React.useCallback(() => {
    if (!dragRef.current.active || !sheetRef.current) return;
    dragRef.current.active = false;
    const dy = dragRef.current.currentY - dragRef.current.startY;

    if (dy > 120) {
      // Dismiss: animate out then close
      sheetRef.current.style.transition = "transform 280ms cubic-bezier(.4,0,1,1)";
      sheetRef.current.style.transform = "translateY(100%)";
      setTimeout(onClose, 260);
    } else {
      // Spring back
      sheetRef.current.style.transition = "transform 300ms cubic-bezier(.16,1,.3,1)";
      sheetRef.current.style.transform = "translateY(0)";
    }
  }, [onClose]);

  return (
    <Dialog.Content
      ref={forwardedRef}
      className="fixed z-50 inset-x-0 bottom-0 outline-hidden drawer-content-enter"
      style={{ maxHeight: "92dvh", paddingBottom: "var(--sab)" }}
    >
      <Dialog.Title className="sr-only">القائمة الرئيسية</Dialog.Title>
      <Dialog.Description className="sr-only">روابط سريعة وأقسام الأذكار في تطبيق أثر</Dialog.Description>
      <div
        ref={sheetRef}
        className="glass-strong rounded-t-[28px] h-full overflow-auto overscroll-contain border-t border-(--stroke) shadow-2xl"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </Dialog.Content>
  );
});

const APP_FOOTER_TEXT = `هذا البرنامج صدقة جارية عني، وعن والديّ وجدتي وإخوتي وأهلي، وعن كل من أحببته في الله وأحبني فيه، وعن من كرهني لسبب أو بدون، وعن من آذاني أو آذيته.

وصدقةٌ عن كل من رأته عيني وإن كنت لا أعرفه، وعن كل عاصٍ لعل الله يهديه، وعن كل صالحٍ حتى يلقى الله، وعن كل ميتٍ نُسي تحت التراب، وعن كل حيٍ نسي أنه سيصير إلى التراب.

وصدقةٌ عن كل من شارك في هذا العمل بأي طريقة، وعن كل من اقتبستُ منه فكرةً أو محتوى، وللمسلمين والمسلمات والمؤمنين والمؤمنات الأحياء منهم والأموات.

وأُشهد الله أني قد عفوت وسامحت عن ما مضى وما هو آت، طمعاً في أن يعفو الله عني.`;

let appShellMountedCount = 0;
// Reset counter on HMR hot-reload to prevent false "duplicate" warnings
if (import.meta.hot) {
  import.meta.hot.dispose(() => { appShellMountedCount = 0; });
}
let appShellStrictSweepScheduled = false;
// B9: React StrictMode runs effects twice in dev to surface impurity. The
//     original "duplicate mount" detection reacted to that intentional
//     double-invoke by setting isPrimaryShell=false, which made the entire
//     shell briefly disappear on every fresh load (and surfaced the
//     "stale createRoot" warning by re-rendering the layout before any
//     pointer events had stabilised). We now treat the first two mount
//     passes within a single tick as part of StrictMode's effect probe and
//     only the THIRD (or later) counts as a true duplicate.
function isDuplicateShellPass(): boolean {
  appShellMountedCount += 1;
  if (typeof queueMicrotask === "function" && !appShellStrictSweepScheduled) {
    appShellStrictSweepScheduled = true;
    queueMicrotask(() => {
      appShellStrictSweepScheduled = false;
      // StrictMode's second pass + cleanup means by the next microtask the
      // ref count has dropped back to 1 — anything above that is a real
      // second mount we should still flag.
    });
  }
  return appShellMountedCount > 2;
}
const DUP_SHELL_LOG_KEY = "noor_diag_dup_shell_events";
const DUP_SHELL_LAST_KEY = "noor_diag_dup_shell_last";

function recordDuplicateShellEvent(pathname: string, count: number) {
  try {
    const event = {
      at: new Date().toISOString(),
      path: pathname,
      count,
      ua: navigator.userAgent
    };

    localStorage.setItem(DUP_SHELL_LAST_KEY, JSON.stringify(event));

    const raw = localStorage.getItem(DUP_SHELL_LOG_KEY);
    const prev = raw ? JSON.parse(raw) : [];
    const next = Array.isArray(prev) ? [...prev, event].slice(-20) : [event];
    localStorage.setItem(DUP_SHELL_LOG_KEY, JSON.stringify(next));

    sessionStorage.setItem("noor_dup_shell_seen", "1");
  } catch {
    // ignore diagnostics failures
  }
}

function themeLabel(theme: string) {
  const map: Record<string, string> = {
    system: "تلقائي",
    dark: "داكن",
    light: "فاتح",
    noor: "نور",
    midnight: "ليلي",
    forest: "غابة",
    bees: "نحل",
    roses: "زهور",
    sapphire: "ياقوت",
    violet: "بنفسجي",
    sunset: "غروب",
    mist: "ضباب",
    bustan: "بستان",
    waraq: "ورق",
    fanous: "فانوس",
    sajjada: "سجادة",
    mihrab: "محراب",
    sama: "سماء",
    layl: "ليل",
    teen: "طين",
    jura: "جرأة",
    andalus: "أندلس",
    sakina: "سكينة",
    shafaq: "شفق",
    mushaf: "مصحف",
    hadiqa: "حديقة الليل"
  };
  return map[theme] ?? "تلقائي";
}

const ALL_THEMES_CYCLE: import("@/store/noorStore").NoorTheme[] = [
  "system", "dark", "light", "noor", "midnight", "forest", "bees", "roses", "sapphire", "violet", "sunset", "mist",
  "bustan", "waraq", "fanous", "sajjada", "mihrab", "sama", "layl", "teen", "jura", "andalus", "sakina", "shafaq", "mushaf", "hadiqa",
];

const MAIN_NAV_LINKS = [
  { path: "/", icon: House, label: "الرئيسية", color: "#ffd780" },
  { path: "/companion", icon: Sparkles, label: "أثر", color: "#6ee7b7" },
  { path: "/quran", icon: BookOpenText, label: "القرآن", color: "#9ae6ff" },
  { path: "/sebha", icon: CircleDot, label: "السبحة", color: "#facc15" },
  { path: "/prayer-times", icon: Clock, label: "الصلاة", color: "#60a5fa" },
  { path: "/search", icon: Search, label: "البحث", color: "#e879f9" },
  { path: "/favorites", icon: Heart, label: "المفضلة", color: "#fb7185" },
  { path: "/ijaz", icon: Atom, label: "الإعجاز", color: "#c4b5fd" },
  { path: "/video-library", icon: Clapperboard, label: "الدورات", color: "#f472b6" },
  { path: "/library", icon: BookMarked, label: "المكتبة", color: "#34d399" },
  { path: "/leaderboard", icon: Trophy, label: "الترتيب", color: "#fbbf24" },
  { path: "/insights", icon: LineChart, label: "إحصاء", color: "#3ddc97" },
  { path: "/settings", icon: Settings2, label: "إعدادات", color: "#a78bfa" },
] as const;

function todayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** The section's percent, as a number, so a row redraws only when it changes. */
function useSectionProgress(section: import("@/data/types").Section) {
  const percent = useNoorStore((s) => {
    let done = 0;
    let total = 0;
    section.content.forEach((item, i) => {
      const key = dhikrStateKey(section.id, i, item.id);
      const target = coerceCount(item.count);
      const c = Math.max(0, Number(s.progress[key]) || 0);
      total += target;
      done += Math.min(c, target);
    });
    return pct(done, total);
  });
  return { percent };
}

const WIDE_QUERY = "(min-width: 80rem)";
function subscribeWide(onChange: () => void) {
  if (typeof matchMedia === "undefined") return () => undefined;
  const mq = matchMedia(WIDE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
/**
 * Whether the side menu is on screen (wide screens). On a phone it is hidden,
 * and keeping it mounted anyway added up every count of every section on
 * each tap of a dhikr.
 */
function useWideScreen(): boolean {
  return React.useSyncExternalStore(
    subscribeWide,
    () => typeof matchMedia !== "undefined" && matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}

function SidebarItem({ s, onNavigate }: { s: import("@/data/types").Section; onNavigate?: () => void }) {
  const location = useLocation();
  const { percent } = useSectionProgress(s);
  const isActive = location.pathname === `/c/${s.id}`;
  const identity = React.useMemo(() => getSectionIdentity(s.id), [s.id]);

  return (
    <NavLink
      to={`/c/${s.id}`}
      onClick={onNavigate}
      className={cn(
        "group flex items-center gap-3 w-full rounded-2xl px-3.5 py-3 transition-all active:scale-[.97]",
        isActive
          ? "bg-accent-10 border border-accent-25"
          : "hover:bg-(--card) border border-transparent"
      )}
    >
      {/* Icon badge */}
      <div
        aria-hidden="true"
        className="w-10 h-10 rounded-xl grid place-items-center shrink-0 text-lg"
        style={{ background: `${identity.accent}18` }}
      >
        {identity.icon}
      </div>

      {/* Title + progress */}
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-medium truncate">{s.title}</div>
        <div className="mt-1 flex items-center gap-2">
          <div aria-hidden="true" className="flex-1 h-1 rounded-full bg-(--card-2) overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${percent}%`, background: identity.accent }}
            />
          </div>
          <span className="text-[11px] opacity-55 tabular-nums shrink-0">{percent}%</span>
        </div>
      </div>

      {/* Chevron */}
      <ChevronLeft size={14} aria-hidden="true" className="opacity-30 shrink-0" />
    </NavLink>
  );
}

function SidebarContent(props: { onNavigate?: () => void; mobile?: boolean }) {
  const { data } = useAdhkarDB();
  const activityToday = useNoorStore((s) => s.activity[todayISO()] ?? 0);
  const prefs = useNoorStore((s) => s.prefs);
  const setPrefs = useNoorStore((s) => s.setPrefs);

  // A single number, so the menu redraws only when the overall percent moves.
  const smartPercent = useNoorStore((st) => {
    if (!data) return 0;
    let done = 0;
    let total = 0;
    for (const s of data.db.sections) {
      for (let i = 0; i < s.content.length; i++) {
        const target = coerceCount(s.content[i]?.count);
        const key = dhikrStateKey(s.id, i, s.content[i]?.id);
        const current = Math.min(Math.max(0, Number(st.progress[key]) || 0), target);
        total += target;
        done += current;
      }
    }
    return pct(done, total);
  });
  const smartSummary = { percent: smartPercent };

  if (!data) return null;
  const { db } = data;

  const cycleTheme = () => {
    const idx = ALL_THEMES_CYCLE.indexOf(prefs.theme as import("@/store/noorStore").NoorTheme);
    const next = ALL_THEMES_CYCLE[(idx + 1) % ALL_THEMES_CYCLE.length];
    setPrefs({ theme: next });
    toast(`🎨 ${themeLabel(next)}`, { duration: 1500 });
  };

  return (
    <div className="h-full flex flex-col" dir="rtl">
      {/* Pill handle */}
      <div className={`flex justify-center pt-3 pb-1 ${props.mobile ? "" : "xl:hidden"}`}>
        <div className="w-10 h-1 rounded-full bg-(--stroke)" />
      </div>

      {/* Profile-like header */}
      <div className="px-5 pt-3 pb-4">
        <div className="flex items-center gap-3">
          <AtharLogo className="w-14 h-14" />
          <div className="flex-1 min-w-0">
            <AtharSlogan />
          </div>
          <button type="button"
            onClick={cycleTheme}
            className="w-11 h-11 rounded-xl bg-(--card) grid place-items-center transition hover:bg-(--card-2) active:scale-90"
            aria-label={`تبديل المظهر (الحالي: ${themeLabel(prefs.theme)})`}
          >
            {prefs.theme === 'light' ? <Moon size={16} aria-hidden="true" className="opacity-60" /> : <Sun size={16} aria-hidden="true" className="opacity-60" />}
          </button>
          {props.onNavigate && (
            <button type="button"
              onClick={props.onNavigate}
              className={`w-11 h-11 rounded-xl bg-(--card) grid place-items-center transition hover:bg-(--card-2) active:scale-90 ${props.mobile ? "" : "xl:hidden"}`}
              aria-label="إغلاق"
            >
              <X size={16} aria-hidden="true" className="opacity-60" />
            </button>
          )}
        </div>

        {/* Today's stats strip */}
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 rounded-xl bg-(--card) px-3 py-2 border border-(--stroke)">
            <div className="text-[11px] opacity-55 uppercase tracking-wider">نشاط اليوم</div>
            <div className="text-sm font-bold tabular-nums mt-0.5" style={{ color: "var(--accent)" }}>
              {activityToday}
              <span className="text-[10px] font-normal opacity-60 mr-1">ذكر</span>
            </div>
          </div>
          <div className="flex-1 rounded-xl bg-(--card) px-3 py-2 border border-(--stroke)">
            <div className="text-[11px] opacity-55 uppercase tracking-wider">الإنجاز</div>
            <div className="text-sm font-bold tabular-nums mt-0.5" style={{ color: smartSummary.percent >= 100 ? "var(--ok)" : "var(--accent)" }}>{smartSummary.percent}%</div>
          </div>
        </div>
        <div className="mt-2 h-1 rounded-full bg-(--card-2) overflow-hidden">
          <div className="h-full progress-accent" style={{ width: `${smartSummary.percent}%` }} />
        </div>
      </div>

      <div className="h-px mx-5 bg-(--stroke)" />

      {/* Main navigation links */}
      <nav aria-label="القائمة الرئيسية">
      <div className="px-4 py-3">
        <div className="grid grid-cols-4 gap-2">
          {MAIN_NAV_LINKS.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.path === "/"}
              onClick={props.onNavigate}
              aria-label={link.label}
              className={({ isActive }) => cn(
                "flex flex-col items-center gap-1.5 rounded-2xl py-3 px-1 border transition active:scale-[.94]",
                isActive
                  ? "bg-accent-12 border-accent-30"
                  : "bg-(--card) border-(--stroke) hover:bg-(--card-2)"
              )}
            >
              {({ isActive }) => (
                <>
                  <div className="w-8 h-8 rounded-xl grid place-items-center" style={{ background: `${link.color}18` }}>
                    <link.icon size={15} style={{ color: link.color }} aria-hidden="true" />
                  </div>
                  <span className="text-[10px] font-medium opacity-70 text-center leading-tight" aria-hidden="true">{link.label}</span>
                  {isActive && <span className="sr-only">(الصفحة الحالية)</span>}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </div>
      </nav>

      <div className="h-px mx-5 bg-(--stroke)" />

      {/* Sections list */}
      <nav aria-label="أقسام الأذكار">
      <div className="px-3 pt-3 pb-2">
        <div className="px-2 mb-2 text-[11px] font-semibold opacity-45 uppercase tracking-wider">الأقسام</div>
      </div>
      <div
        className="flex-1 overflow-auto overscroll-contain px-3 pb-6 stack-y-1 drawer-stagger"
        style={props.mobile ? undefined : { maxHeight: "calc(100dvh - 400px)" }}
      >
        {db.sections.map((s) => (
          <SidebarItem key={s.id} s={s} onNavigate={props.onNavigate} />
        ))}
      </div>
      </nav>
    </div>
  );
}

/** Alias kept for the mobile hamburger drawer — renders SidebarContent in mobile mode */
function MobileSidebarContent(props: { onNavigate?: () => void }) {
  return <SidebarContent mobile onNavigate={props.onNavigate} />;
}

/**
 * Two frames for the same pages: the classic one below, or «أفق» (the new
 * design, src/components/ufuq/UfuqShell.tsx) when the person has chosen it in
 * Settings. The classic frame is unchanged.
 */
/**
 * iOS's large title: on an inner page, once the page's own heading has
 * scrolled under the top bar, its title takes the middle of the bar (where
 * the design switch sits); scrolling back up brings the switch back. Not on
 * the home, which always keeps the switch.
 */
function useCompactTitle(pathname: string, topBar: React.RefObject<HTMLElement | null>): string | null {
  // Kept with the page it belongs to, so a new page starts with none.
  const [shown, setShown] = React.useState<{ path: string; text: string | null }>({ path: "", text: null });
  React.useEffect(() => {
    if (pathname === "/") return;
    let io: IntersectionObserver | null = null;
    let timer = 0;
    let tries = 0;
    const attach = () => {
      const h1 = document.querySelector<HTMLElement>("#main-content h1:not(.sr-only)");
      if (!h1 || h1.getBoundingClientRect().height < 2) {
        // A page's code may still be arriving.
        if (tries++ < 12) timer = window.setTimeout(attach, 250);
        return;
      }
      const text = (h1.textContent ?? "").trim().replace(/\s+/g, " ");
      if (!text || typeof IntersectionObserver === "undefined") return;
      const top = Math.round(topBar.current?.getBoundingClientRect().bottom ?? 80);
      io = new IntersectionObserver(
        ([entry]) => setShown({ path: pathname, text: entry && !entry.isIntersecting && entry.boundingClientRect.top < top ? text : null }),
        { rootMargin: `-${top}px 0px 0px 0px` },
      );
      io.observe(h1);
    };
    attach();
    return () => {
      window.clearTimeout(timer);
      io?.disconnect();
    };
  }, [pathname, topBar]);
  return shown.path === pathname ? shown.text : null;
}

export function AppShell() {
  // The floating buttons step aside while the page scrolls, so they never sit
  // over what is being read; they come back as soon as it stops.
  React.useEffect(() => {
    let timer = 0;
    const onScroll = () => {
      // Only when it changes: re-adding a class that is already there still
      // rewrites the attribute, once per scroll event for the whole fling.
      if (!document.body.classList.contains("is-scrolling")) document.body.classList.add("is-scrolling");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => document.body.classList.remove("is-scrolling"), 450);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.clearTimeout(timer);
      document.body.classList.remove("is-scrolling");
    };
  }, []);
  usePrefetchSearch();
  const ufuq = useNoorStore((s) => s.prefs.designMode === "ufuq");
  return ufuq ? <UfuqShell /> : <ClassicAppShell />;
}

function ClassicAppShell() {
  const location = useLocation();
  const wide = useWideScreen();
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  useBackClose(drawerOpen, () => setDrawerOpen(false));
  const [isPrimaryShell, setIsPrimaryShell] = React.useState(true);
  const [footerExpanded, setFooterExpanded] = React.useState(false);
  const topBarRef = React.useRef<HTMLElement>(null);
  const compactTitle = useCompactTitle(location.pathname, topBarRef);

  // Measure top bar height and expose it as --topbar-h so children can position below it
  React.useEffect(() => {
    const el = topBarRef.current;
    if (!el) return;
    const update = () => {
      document.documentElement.style.setProperty("--topbar-h", `${el.getBoundingClientRect().height}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const prefs = useNoorStore((s) => s.prefs);
  const setPrefs = useNoorStore((s) => s.setPrefs);

  // De11: Alt+T keyboard shortcut to cycle all themes; Ctrl+K to open command palette
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 't') {
        const idx = ALL_THEMES_CYCLE.indexOf(prefs.theme as import("@/store/noorStore").NoorTheme);
        const next = ALL_THEMES_CYCLE[(idx + 1) % ALL_THEMES_CYCLE.length];
        setPrefs({ theme: next });
        toast(`🎨 ${themeLabel(next)}`, { duration: 1500 });
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    globalThis.addEventListener('keydown', handler);
    return () => globalThis.removeEventListener('keydown', handler);
  }, [prefs.theme, setPrefs, setPaletteOpen]);

  React.useEffect(() => {
    const isDuplicate = isDuplicateShellPass();
    if (isDuplicate) {
      if (import.meta.env.PROD) {
        console.warn("Detected duplicate AppShell mount; hiding extra instance");
        recordDuplicateShellEvent(location.pathname, appShellMountedCount);
      }
      setIsPrimaryShell(false);
    }

    return () => {
      appShellMountedCount = Math.max(0, appShellMountedCount - 1);
      setIsPrimaryShell((prev) => (prev ? prev : true));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A11y: update document title + move focus to main on route change (WCAG 2.4.2)
  React.useEffect(() => {
    const PAGE_TITLES: Record<string, string> = {
      "/": "الرئيسية",
      "/quran": "القرآن الكريم",
      "/quran/khatma": "الختمة",
      "/quran/tasmee": "التسميع",
      "/quran/hifz": "الحفظ",
      "/quran/tafsir": "التفسير",
      "/listen": "السماع",
      "/listen/stats": "أثر سماعك",
      "/sebha": "السبحة الرقمية",
      "/companion": "أثر — رفيقك الذكي",
      "/library/sharh": "شروح الأحاديث",
      "/tasmee": "التسميع",
      "/prayer-times": "مواقيت الصلاة",
      "/search": "البحث",
      "/favorites": "المفضلة",
      "/insights": "الإحصاءات",
      "/settings": "الإعدادات",
      "/leaderboard": "المتصدرون",
      "/sources": "المصادر",
      "/asma": "أسماء الله الحسنى",
      "/duas": "الأدعية المأثورة",
      "/quran-vocab": "مفردات القرآن",
      "/stories": "قصص الأنبياء",
      "/prayer-guide": "كيفية الصلاة",
      "/wudu": "كيفية الوضوء",
      "/mosques": "المساجد القريبة",
      "/qibla": "اتجاه القبلة",
      "/video-library": "مكتبة الفيديو",
      "/library": "المكتبة الإسلامية",
      "/hadith": "الأحاديث",
      "/hadith/memo": "حفظ الحديث",
      "/companions": "الصحابة الكرام",
      "/seerah": "السيرة النبوية",
      "/adhkar/custom": "أذكاري الخاصة",
      "/ruqyah": "الرقية الشرعية",
    };
    const p = location.pathname;
    const exact = PAGE_TITLES[p];
    let label = exact;
    if (!label) {
      if (p.startsWith("/mushaf") || p.startsWith("/quran")) label = "القرآن الكريم";
      else if (p.startsWith("/settings/")) label = "الإعدادات";
      else if (p.startsWith("/hadith/")) label = "قارئ الحديث";
      else if (p.startsWith("/library/")) label = "المكتبة الإسلامية";
      else if (p.startsWith("/video-library/")) label = "مكتبة الفيديو";
    }
    document.title = label ? `${label} — أثر` : "أثر";
    const main = document.getElementById('main-content');
    if (main) main.focus({ preventScroll: false });
  }, [location.pathname]);

  if (!isPrimaryShell) return null;

  return (
    <div className="min-h-screen-safe">
      {/* Skip to main content — keyboard/screen reader a11y */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:right-4 focus:z-100 focus:px-4 focus:py-2 focus:rounded-xl focus:glass-strong focus:border focus:border-(--stroke) focus:text-sm focus:font-semibold"
        tabIndex={0}
      >
        انتقل إلى المحتوى الرئيسي
      </a>

      {prefs.theme === "hadiqa" ? (
        <div className="fixed inset-0 -z-10 pointer-events-none" aria-hidden="true">
          <React.Suspense fallback={null}>
            <LiveGardenBackdrop forcedMode="night" />
          </React.Suspense>
        </div>
      ) : (
        <NoorBackground />
      )}
      <GardenOrnaments />
      <OfflineBanner />

      {paletteOpen ? (
        <React.Suspense fallback={null}>
          <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} />
        </React.Suspense>
      ) : null}

      {/* Floating bottom navigation for mobile */}
      <FloatingNav drawerOpen={drawerOpen} />

      {/* Floating quick tasbeeh FAB */}
      <React.Suspense fallback={null}>
        <QuickTasbeehFab drawerOpen={drawerOpen} />
      </React.Suspense>

      {/* «السماع»: the floating media button (the radio is one of its ways) */}
      <React.Suspense fallback={null}>
        <FloatingMedia drawerOpen={drawerOpen} />
      </React.Suspense>

      {/* «السماع»: what is playing, above the bottom bar */}
      <ListenMiniPlayer />

      {/* Top Bar */}
      <header ref={topBarRef} data-app-topbar="" className="sticky top-0 z-30" style={{ paddingTop: "var(--sat)" }}>
        <div className="mx-auto max-w-[1400px] px-4 pt-3">
          <div className="glass rounded-3xl px-3 py-3 flex items-center justify-between gap-2 overflow-hidden">
            {/* Logo + mobile menu — allowed to shrink at high zoom */}
            <div className="flex items-center gap-2 min-w-0 shrink">
              {/* Mobile menu */}
              <div className="xl:hidden shrink-0" hidden={!SHOW_HEADER_MENU}>
                <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
                  <Dialog.Trigger asChild>
                    <IconButton aria-label="القائمة">
                      <Menu size={18} aria-hidden="true" />
                    </IconButton>
                  </Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Overlay className="fixed inset-0 bg-black/40 z-40 drawer-overlay-enter" />
                    <BottomSheetContent onClose={() => setDrawerOpen(false)}>
                      <MobileSidebarContent onNavigate={() => setDrawerOpen(false)} />
                    </BottomSheetContent>
                  </Dialog.Portal>
                </Dialog.Root>
              </div>

              <UpdatePill />

              {/* A section's own way back (the Quran's) comes here. */}
              <div data-topbar-slot="start" className="contents" />

              <NavLink to="/" className="flex items-center gap-2 min-w-0" aria-label="أثر — همسة تطمئن قلبك، وتترك أثرًا">
                <AtharLogo className="w-12 h-12" />
                {/* The line beside the mark gives way to the design switch on narrow phones. */}
                <AtharSlogan className="max-[459px]:hidden" />
              </NavLink>
            </div>

            {/* One tap to «أفق», in the middle of the bar; on an inner page
                scrolled past its heading, the page's title takes its place. */}
            <div className="flex-1 flex justify-center min-w-0 relative">
              <div className={cn("transition-[opacity,transform] duration-300 ease-(--spring)", compactTitle ? "opacity-0 scale-95 pointer-events-none" : "opacity-100")} aria-hidden={compactTitle ? true : undefined}>
                <DesignSwitch />
              </div>
              {compactTitle ? (
                <div className="absolute inset-0 grid place-items-center px-1 text-[15px] font-semibold truncate compact-title-in" aria-hidden="true">
                  <span className="truncate max-w-full">{compactTitle}</span>
                </div>
              ) : null}
            </div>

            {/* Action buttons — shrink-0 so they stay visible, hide non-essential ones at high zoom */}
            <div data-app-tools="" className="flex items-center gap-2 shrink-0">
              {/* A section's own tools come here (the Quran's search, «السماع», page colour),
                  in place of the app's search and theme while it is shown. */}
              <div data-topbar-slot="tools" className="contents" />

              <IconButton data-app-search="" aria-label="بحث (Ctrl+K)" aria-keyshortcuts="Control+k" onClick={() => setPaletteOpen(true)}>
                <Search size={18} aria-hidden="true" />
              </IconButton>

              {/* Settings: hide at very narrow viewport (accessible via hamburger menu) */}
              <NavLink
                to="/settings"
                aria-label="الإعدادات"

                className="max-[340px]:hidden inline-flex items-center justify-center rounded-2xl p-2.5 bg-(--card) hover:bg-(--card-2) border border-(--stroke) transition active:scale-[.99] min-h-[44px] min-w-[44px]"
              >
                <Settings2 size={18} />
              </NavLink>

              {/* Theme toggle: hide at very narrow viewport */}
              <IconButton
                data-app-theme=""
                aria-label={`تبديل المظهر (${themeLabel(prefs.theme)})`}
                className="max-[340px]:hidden"
                onClick={() => {
                  const idx = ALL_THEMES_CYCLE.indexOf(prefs.theme as import("@/store/noorStore").NoorTheme);
                  const next = ALL_THEMES_CYCLE[(idx + 1) % ALL_THEMES_CYCLE.length];
                  setPrefs({ theme: next });
                  toast(`🎨 ${themeLabel(next)}`, { duration: 1500 });
                }}
              >
                {prefs.theme === 'light' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
              </IconButton>

              <div className="hidden md:flex items-center gap-2 text-xs opacity-70">
                <span className="px-3 py-2 rounded-2xl bg-(--card) border border-(--stroke)">
                  {`المظهر: ${themeLabel(prefs.theme)}`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Layout */}
      <div className="mx-auto max-w-[1400px] px-4 pb-floating-nav">
        <div className="mt-4 grid grid-cols-12 gap-4 app-layout-grid">
          {/* Desktop Sidebar */}
          <aside className="hidden xl:block col-span-3 2xl:col-span-2">
            <div className="glass-strong rounded-3xl sticky top-[96px] overflow-hidden" style={{ height: "calc(100dvh - 120px)" }}>
              {wide && <SidebarContent />}
            </div>
          </aside>

          {/* Main */}
          <main id="main-content" tabIndex={-1} aria-label="المحتوى الرئيسي" className="col-span-12 xl:col-span-9 2xl:col-span-10 focus:outline-hidden">
            {/* The new page appears at once and fades in; it never waits for the old one to fade out. */}
              <motion.div
                key={location.pathname}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className="route-page-wrapper"
              >
                <Outlet />
              </motion.div>
          </main>
        </div>

        <footer className="mt-6 app-footer" dir="rtl">
          <div className="glass rounded-3xl border border-(--stroke)">
            <button type="button"
              onClick={() => setFooterExpanded((v) => !v)}
              aria-expanded={footerExpanded}
              aria-controls="footer-content"
              className="w-full flex items-center justify-between gap-3 px-5 pt-5 pb-4"
            >
              <div className="arabic-text text-[15px] md:text-base font-semibold text-(--accent)">
                صدقة جارية
              </div>
              <ChevronLeft
                size={16}
                aria-hidden="true"
                className={cn("opacity-50 transition-transform duration-200", footerExpanded ? "-rotate-90" : "rotate-90")}
              />
            </button>
            {footerExpanded && (
              <div id="footer-content">
                <div className="mx-5 h-px bg-(--card)" />
                <div className="px-5 pb-5 pt-3 arabic-text text-center text-[13px] md:text-sm leading-7 md:leading-8 tracking-tight opacity-85 whitespace-pre-line">
                  {APP_FOOTER_TEXT}
                </div>
              </div>
            )}
          </div>
        </footer>

      </div>
    </div>
  );
}
