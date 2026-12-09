import * as React from "react";
import { createPortal } from "react-dom";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Headphones, Moon, Search, Sparkles, Sun } from "lucide-react";
import { useNoorStore } from "@/store/noorStore";
import { useThemeColorOverride } from "@/hooks/useApplyTheme";
import { openMediaPanel } from "@/lib/mediaPanel";
import "./quran2.css";
import { useQuranLook, type QuranLook } from "./look";
import { useQ2Store } from "./store";

const LiveGardenBackdrop = React.lazy(() =>
  import("@/components/ufuq/garden/LiveGardenBackdrop").then((m) => ({ default: m.LiveGardenBackdrop })),
);

const LOOK_NAMES: Record<QuranLook, string> = { paper: "السَّحَر", night: "الليل", afaq: "أفق" };

/** The phone's status bar takes the colour of the page. */
function useThemeColor(look: QuranLook) {
  useThemeColorOverride(look === "afaq" ? null : look === "night" ? "#070c0b" : "#f6f0e2", 1);
}

/**
 * The section's own sky behind the app's header and bars: the page colour,
 * the lamp's light at the top and the ornament around it. Drawn in <body>,
 * apart from the page (which moves as it enters), so it stays still.
 */
function Q2Backdrop({ look }: { look: Exclude<QuranLook, "afaq"> }) {
  return createPortal(<div className="q2-backdrop" data-palette={look} aria-hidden="true" />, document.body);
}

/** The pages that have no heading of their own are named here; the others name themselves. */
function titleFor(path: string): string | null {
  if (path === "/quran") return "القرآن الكريم";
  if (path.startsWith("/quran/downloads")) return "التنزيلات";
  if (path.startsWith("/quran/tafsir/read")) return "التفسير";
  return null;
}

const noSubscribe = () => () => {};

/**
 * A place the app's top bar keeps for a section's own buttons (null when it has
 * none). Read on each render: the bar is drawn before the section, and React
 * checks again after it mounts.
 */
function useTopbarSlot(name: "start" | "tools"): HTMLElement | null {
  return React.useSyncExternalStore(
    noSubscribe,
    () => document.querySelector<HTMLElement>(`[data-app-topbar] [data-topbar-slot="${name}"]`),
    () => null,
  );
}

/**
 * One bar only: the section's buttons go into the app's own top bar (its
 * search and theme give way to the Quran's search and page colour), with the
 * way back to the section's home in the classic design («أفق»'s bar has its
 * own). The page's name stays below it only on the pages that have no heading
 * of their own.
 */
function QuranHead() {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname.replace(/\/+$/, "") || "/quran";
  const home = path === "/quran";
  const ufuq = useNoorStore((s) => s.prefs.designMode === "ufuq");
  const { look, cycle, next } = useQuranLook();
  const title = titleFor(path);
  const toolsSlot = useTopbarSlot("tools");
  const startSlot = useTopbarSlot("start");
  // In the app's bar, the bar's own buttons; in the page, the section's.
  const btn = toolsSlot ? (ufuq ? "u-icon-btn" : "app-bar-btn") : "q2-icon-btn q2-press";
  const size = toolsSlot && !ufuq ? 18 : 19;
  const tools = (
    <div className={toolsSlot ? "q2-bar-tools" : "q2-head-tools"}>
      {/* «السماع» sits here on every page of the section, not floating over it:
          in the classic design on a phone it opens the panel (with the radio). */}
      <NavLink
        to="/listen"
        className={btn}
        aria-label="السماع"
        onClick={(e) => {
          if (!ufuq && openMediaPanel()) e.preventDefault();
        }}
      >
        <Headphones size={size} aria-hidden="true" />
      </NavLink>
      {path !== "/quran/search" ? (
        <NavLink to="/quran/search" className={btn} aria-label="البحث في القرآن">
          <Search size={size} aria-hidden="true" />
        </NavLink>
      ) : null}
      <button type="button" className={btn} onClick={cycle} aria-label={`لون ${LOOK_NAMES[next]}`} title={`اللون الآن: ${LOOK_NAMES[look]}`}>
        {next === "afaq" ? <Sparkles size={size} aria-hidden="true" /> : next === "night" ? <Moon size={size} aria-hidden="true" /> : <Sun size={size} aria-hidden="true" />}
      </button>
    </div>
  );
  const back =
    !home && !ufuq ? (
      <button type="button" className={startSlot ? "app-bar-btn q2-bar-back" : "q2-icon-btn q2-press"} onClick={() => navigate("/quran")} aria-label="إلى القرآن الكريم">
        <ArrowRight size={startSlot ? 18 : 20} aria-hidden="true" />
      </button>
    ) : null;
  const backInPage = back && !startSlot;
  return (
    <>
      {toolsSlot ? createPortal(tools, toolsSlot) : null}
      {back && startSlot ? createPortal(back, startSlot) : null}
      {title || backInPage || !toolsSlot ? (
        <header className={`q2-head-bar${title ? "" : " is-slim"}${home ? " is-home" : ""}`}>
          {backInPage ? back : null}
          {title ? <h1 className="q2-head-title">{title}</h1> : <span className="q2-head-title" aria-hidden="true" />}
          {toolsSlot ? null : tools}
        </header>
      ) : null}
    </>
  );
}

/**
 * «القرآن الكريم» inside the app's own frame (the classic header and bottom
 * bar, or «أفق»'s top bar and tab bar); its places are reached from its home.
 */
export function Quran2Shell() {
  const { look } = useQuranLook();
  const tone = useQ2Store((s) => s.prefs.nightTone ?? "green");
  useThemeColor(look);
  return (
    <div className="q2 is-shell" data-palette={look} data-tone={tone} dir="rtl" lang="ar">
      {look !== "afaq" ? <Q2Backdrop look={look} /> : null}
      <QuranHead />
      <Outlet />
    </div>
  );
}

/**
 * Reading, memorising and reciting take the whole screen: the surah, the
 * printed page, a memorisation session, a recitation. In «أفق» the garden is
 * behind it, as on every other page there.
 */
export function QuranReadingShell() {
  const { look } = useQuranLook();
  const tone = useQ2Store((s) => s.prefs.nightTone ?? "green");
  // The printed page covers the whole screen: no garden drawn behind it.
  const printed = /^\/quran\/page(\/|$)/.test(useLocation().pathname);
  useThemeColor(look);
  return (
    <div className="q2 is-reading" data-palette={look} data-tone={tone} dir="rtl" lang="ar">
      {look === "afaq" && !printed ? (
        <div className="q2-afaq-sky" aria-hidden="true">
          <React.Suspense fallback={null}>
            <LiveGardenBackdrop />
          </React.Suspense>
        </div>
      ) : null}
      <Outlet />
    </div>
  );
}
