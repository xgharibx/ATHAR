import * as React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { House, BookOpenText, Sparkles, BookMarked, Atom, Trophy, MoreVertical, Clapperboard, BarChart3, Heart, Zap, TimerReset } from "lucide-react";
import { useNoorStore } from "@/store/noorStore";
import { warmYouTubeApi } from "@/lib/youtubePlayer";
import { useQadaa } from "@/hooks/useQadaa";
import { useTodayKey } from "@/hooks/useTodayKey";
import { isKhatmaDateWithinPlan } from "@/lib/quranKhatma";
import { useBackClose } from "@/lib/backStack";
import { findOnGlass } from "@/lib/onGlass";
import { openTab } from "@/lib/appHistory";
import { plainClick } from "@/components/UpLink";
import { usePresence } from "@/hooks/usePresence";
import { DUR_QUICK } from "@/lib/motion";
import { Num } from "@/components/ui/Num";

const NAV_ITEMS = [
  { path: "/", label: "الرئيسية", icon: House },
  { path: "/quran", label: "القرآن", icon: BookOpenText },
  { path: "/ask", label: "أثر", icon: Sparkles },
  { path: "/ijaz", label: "الإعجاز", icon: Atom },
  { path: "/library", label: "المكتبة", icon: BookMarked },
  { path: "/leaderboard", label: "الترتيب", icon: Trophy },
] as const;

/**
 * Destinations that live behind the overflow button rather than in the bar.
 *
 * Six tabs is already the practical ceiling for a bottom bar at Arabic label
 * widths; a seventh, eighth and ninth would either shrink every tap target or
 * push the row into horizontal scrolling, where tabs hide off-screen and stop
 * looking tappable at all. These three are real destinations but not
 * every-session ones, so they belong one tap deeper.
 */
const MORE_ITEMS = [
  { path: "/shorts", label: "مقاطع قصيرة", icon: Zap },
  { path: "/video-library", label: "الدورات", icon: Clapperboard },
  { path: "/insights", label: "الإحصائيات", icon: BarChart3 },
  { path: "/favorites", label: "المفضلة", icon: Heart },
] as const;

const QADAA_PATH = "/qadaa";
/** Every place the bar opens: they stand side by side under back (appHistory.ts). */
const BAR_PLACES: readonly string[] = [...NAV_ITEMS, ...MORE_ITEMS].map((item) => item.path as string).concat(QADAA_PATH);

/** Which of them a page belongs to; "" for a page reached through another. */
function barPlaceOf(path: string): string {
  if (path === "/" || path.startsWith("/c/")) return "/";
  return BAR_PLACES.find((place) => place !== "/" && (path === place || path.startsWith(`${place}/`))) ?? "";
}

const CSS_HIDDEN_NAV_MODES = [
  "quran-focus-mode",
  "focus-mode",
  "companion-focus",
  "shorts-open",
] as const;

function hasCssHiddenNavSurface(): boolean {
  return CSS_HIDDEN_NAV_MODES.some((mode) => document.body.classList.contains(mode))
    || findOnGlass('[role="dialog"][data-state="open"], .sebha-focus') !== null;
}

export function FloatingNav() {
  const location = useLocation();
  const [hidden, setHidden] = React.useState(false);
  const [surfaceHidden, setSurfaceHidden] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  // Back and Escape close the menu (and the focus goes back to its button).
  useBackClose(moreOpen, () => {
    setMoreOpen(false);
    moreBtnRef.current?.focus();
  });
  // Still drawn while it folds away.
  const moreMenu = usePresence(moreOpen, DUR_QUICK);
  const navRowRef = React.useRef<HTMLDivElement | null>(null);
  const moreRef = React.useRef<HTMLDivElement | null>(null);
  const moreBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const lastScrollY = React.useRef(0);
  const ticking = React.useRef(false);
  const navUnavailable = hidden || surfaceHidden;

  const activity = useNoorStore((s) => s.activity);
  const khatmaDone = useNoorStore((s) => s.khatmaDone);
  const khatmaStartISO = useNoorStore((s) => s.khatmaStartISO);
  const khatmaDays = useNoorStore((s) => s.khatmaDays);
  const today = useTodayKey();
  const todayCount = activity[today] ?? 0;

  const khatmaDueToday = React.useMemo(() => {
    if (!khatmaStartISO || !khatmaDays) return false;
    return isKhatmaDateWithinPlan(today, khatmaStartISO, khatmaDays) && !(khatmaDone?.[today] ?? false);
  }, [khatmaStartISO, khatmaDays, khatmaDone, today]);

  React.useEffect(() => {
    let mounted = true;
    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      requestAnimationFrame(() => {
        if (!mounted) return;
        const y = window.scrollY;
        const delta = y - lastScrollY.current;
        if (delta > 60 && y > 120) {
          setHidden(true);
        } else if (delta < -30 || y < 60) {
          setHidden(false);
        }
        lastScrollY.current = y;
        ticking.current = false;
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      mounted = false;
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Several full-screen and focus surfaces hide this row through CSS. Mirror
  // those existing CSS conditions into the accessibility tree so their hidden
  // controls cannot still receive keyboard focus.
  React.useEffect(() => {
    const updateSurfaceVisibility = () => setSurfaceHidden(hasCssHiddenNavSurface());
    updateSurfaceVisibility();
    const observer = new MutationObserver(updateSurfaceVisibility);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class", "data-state"],
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, []);

  // Dismiss the overflow menu the way a native one behaves: tap anywhere
  // else, or navigate (back and Escape: above).
  React.useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (moreRef.current?.contains(t) || moreBtnRef.current?.contains(t)) return;
      setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [moreOpen]);

  // A hidden nav must not leave an orphaned popover floating on screen.
  React.useEffect(() => {
    if (hidden || surfaceHidden) setMoreOpen(false);
  }, [hidden, surfaceHidden]);

  // `opacity` and `pointer-events` only hide the row visually. Keep it out of
  // keyboard navigation too; the explicit tabIndex fallback also covers older
  // WebViews that do not implement the native inert attribute.
  React.useEffect(() => {
    const row = navRowRef.current;
    if (!row) return;
    row.toggleAttribute("inert", navUnavailable);
    if (navUnavailable && document.activeElement instanceof HTMLElement && row.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }, [navUnavailable]);

  React.useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  // Changing tab does not vibrate: only counting a dhikr or a tasbeeh does.
  // Scroll the active tab into view when nav is in compact/scrollable mode.
  // On the first screen this waits for a quiet moment: asking where the tab
  // is makes the browser lay out the whole page while it is still being built.
  const navScrolledOnce = React.useRef(false);
  React.useEffect(() => {
    const reveal = (behavior: ScrollBehavior) => {
      const activeEl = document.querySelector('.floating-nav-item.active') as HTMLElement | null;
      activeEl?.scrollIntoView({ behavior, block: 'nearest', inline: 'center' });
    };
    if (navScrolledOnce.current) {
      reveal('smooth');
      return;
    }
    navScrolledOnce.current = true;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => reveal('auto'), { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => reveal('auto'), 600);
    return () => window.clearTimeout(id);
  }, [location.pathname]);

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    return location.pathname.startsWith(path);
  };

  const isAdhkarPage = location.pathname.startsWith("/c/");
  // The bar must still show WHERE you are even when the destination lives
  // behind the overflow, otherwise those three pages look like nowhere.
  const moreActive = MORE_ITEMS.some((m) => location.pathname.startsWith(m.path));

  // The Qadaa button takes the place of the old invisible twin, so the bar stays
  // centred exactly as before. A dot shows only when there is a plan and today's
  // share of it is still undone, and never on the page itself.
  const qadaa = useQadaa();
  const qadaaActive = location.pathname.startsWith("/qadaa");
  const qadaaPending = qadaa.configured && qadaa.quotaLeftTotal > 0 && !qadaaActive;

  const bar = (
    <nav className="floating-nav" aria-label="التنقل الرئيسي">
      <div className="flex items-center gap-0.5">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.path) || (item.path === "/" && isAdhkarPage);
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={`floating-nav-item ${active ? "active" : ""}`}
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                openTab(item.path, barPlaceOf);
              }}
              tabIndex={navUnavailable ? -1 : undefined}
              aria-label={
                item.path === "/quran" && khatmaDueToday
                  ? `${item.label} — ورد القرآن مطلوب`
                  : item.path === "/" && todayCount > 0
                  ? `${item.label} — ${todayCount} تسبيح`
                  : item.label
              }
              aria-current={active ? "page" : undefined}
            >
              <div className="relative" aria-hidden="true">
                <item.icon size={18} strokeWidth={active ? 2.2 : 1.8} />
                {item.path === "/quran" && khatmaDueToday && (
                  <span
                    className="absolute -top-2 -right-2 w-[8px] h-[8px] rounded-full ring-2 ring-(--bg)"
                    style={{ background: "var(--accent)" }}
                  />
                )}
                {item.path === "/" && todayCount > 0 && (
                  <span
                    className="absolute -top-2 -right-3 min-w-[16px] h-[16px] rounded-full text-[9px] font-bold flex items-center justify-center px-1 leading-none text-(--on-accent) tabular-nums ring-2 ring-(--bg)"
                    style={{ background: "var(--accent)" }}
                  >
                    <Num>{todayCount > 99 ? "99+" : todayCount}</Num>
                  </span>
                )}
              </div>
              <span aria-hidden="true">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );

  // The overflow lives OUTSIDE the bar: its own floating dot-button, with no
  // label under it. It cannot sit horizontally beside the bar — six tabs come
  // to ~318px inside a 359px cap on a 375px screen, leaving no room for a
  // 44px button — so it floats just above the bar's leading edge, where the
  // thumb already is after tapping الترتيب.
  const overflow = (
    <div className="floating-nav-dock">
      {moreMenu.mounted && (
        <div
          id="floating-nav-more-menu"
          ref={moreRef}
          role="menu"
          aria-label="المزيد"
          className="floating-nav-more-menu"
          data-leaving={moreMenu.leaving || undefined}
        >
          {MORE_ITEMS.map((item, i) => {
            const active = location.pathname.startsWith(item.path);
            return (
              <button
                type="button"
                key={item.path}
                role="menuitem"
                autoFocus={i === 0}
                onClick={() => {
                  setMoreOpen(false);
                  openTab(item.path, barPlaceOf);
                }}
                className={`floating-nav-more-item ${active ? "active" : ""}`}
                tabIndex={navUnavailable ? -1 : undefined}
                aria-label={item.label}
                title={item.label}
              >
                <item.icon size={20} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        ref={moreBtnRef}
        onClick={() => {
          const opening = !moreOpen;
          setMoreOpen((v) => !v);
          // Shorts lives in this menu, and its slowest step is fetching
          // YouTube's IFrame API — measured at ~900ms, and it only started once
          // the feed was already open. Opening this menu is the earliest honest
          // signal that someone might go there, so the fetch starts now and is
          // usually finished before the tap. Failure is ignored: this is a
          // head start, not a dependency.
          if (opening) void warmYouTubeApi();
        }}
        className={`floating-nav-dots ${moreActive || moreOpen ? "active" : ""}`}
        tabIndex={navUnavailable ? -1 : undefined}
        aria-label="المزيد"
        aria-haspopup="menu"
        aria-expanded={moreOpen}
        aria-controls="floating-nav-more-menu"
      >
        <MoreVertical size={20} strokeWidth={moreActive || moreOpen ? 2.4 : 2} aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div
      ref={navRowRef}
      className={`floating-nav-row xl:hidden ${hidden ? "nav-hidden" : ""}`}
      aria-hidden={navUnavailable ? "true" : undefined}
    >
      {/* Invisible twin of the dots on the opposite side. It is what keeps the
          bar dead centre while the dots sit beside it: laying them out as a row
          without it pushed the bar 27px off-centre, and pinning the dots to the
          screen edge instead made the gap grow with the screen — 10px on a
          small phone, nearly 40px on a large one. */}
      <button
        type="button"
        onClick={() => {
          openTab(QADAA_PATH, barPlaceOf);
        }}
        className={`floating-nav-dots floating-nav-qadaa ${qadaaActive ? "active" : ""}`}
        tabIndex={navUnavailable ? -1 : undefined}
        aria-label={qadaaPending ? `قضاء الفوائت، متبقٍ اليوم ${qadaa.quotaLeftTotal}` : "قضاء الفوائت"}
        aria-current={qadaaActive ? "page" : undefined}
      >
        <TimerReset size={20} strokeWidth={qadaaActive ? 2.4 : 2} aria-hidden="true" />
        {qadaaPending && <span className="floating-nav-qadaa-dot" aria-hidden="true" />}
      </button>
      {bar}
      {overflow}
    </div>
  );
}
