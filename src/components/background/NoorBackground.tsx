import * as React from "react";
import { useNoorStore } from "@/store/noorStore";
import { afterStartupReady } from "@/lib/startup";
import { isDarkOutside } from "@/lib/skyTimes";
import { useTodayKey } from "@/hooks/useTodayKey";
import { useSkyPalette } from "./useSkyPalette";
import "@/styles/livingSky.css";
import { findOnGlass } from "@/lib/onGlass";
import { useAlongScroll } from "@/hooks/useScrollRestoration";

const LivingSky = React.lazy(() => import("@/components/background/LivingSky"));

function useIsMobile() {
  const [mobile, setMobile] = React.useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const handler = (e: MediaQueryListEvent) => setMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return mobile;
}

function useStillWanted(): boolean {
  const reduceMotion = useNoorStore((s) => s.prefs.reduceMotion);
  const enable3D = useNoorStore((s) => s.prefs.enable3D);
  const clearReading = useNoorStore((s) => s.prefs.clearReading);
  const [asked, setAsked] = React.useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true);
  React.useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const on = () => setAsked(mq.matches);
    mq?.addEventListener?.("change", on);
    return () => mq?.removeEventListener?.("change", on);
  }, []);
  return reduceMotion || clearReading || asked || !enable3D;
}

const inFront = () => [
  findOnGlass("[data-app-topbar]"),
  findOnGlass("main"),
  findOnGlass(".app-footer"),
  findOnGlass("aside"),
];

/** After Maghrib a light theme shows a pale Moon, not a sun. */
function useDarkOutside(needed: boolean): boolean {
  const [dark, setDark] = React.useState(() => isDarkOutside());
  React.useEffect(() => {
    if (!needed) return;
    const look = () => setDark(isDarkOutside());
    look();
    const timer = window.setInterval(look, 60_000);
    return () => window.clearInterval(timer);
  }, [needed]);
  return dark;
}

/** `home`: shooting stars pass only there, never over a page someone is reading. */
/** Over a page that is scrolled, the top bar takes the sky's own colour (livingSky.css). */
const markScrolled = () => void document.documentElement.toggleAttribute("data-sky-scrolled", window.scrollY > 12);

export function NoorBackground({ home = false }: { home?: boolean }) {
  const reduceMotion = useNoorStore((s) => s.prefs.reduceMotion);
  const theme = useNoorStore((s) => s.prefs.theme);
  const transparent = useNoorStore((s) => s.prefs.transparentMode);
  const bgVibrancyBoost = useNoorStore((s) => s.prefs.bgVibrancyBoost ?? true);
  const isMobile = useIsMobile();
  const palette = useSkyPalette();
  const still = useStillWanted();
  const dark = useDarkOutside(palette.kind === "day");
  // Today's tasbeeh, from the day's own log: these are the gold stars that stay (dayStars.ts).
  const today = useTodayKey();
  const dayTotal = useNoorStore((s) => Object.values(s.tasbeehDailyLog?.[today] ?? {}).reduce((sum, v) => sum + (Number(v) || 0), 0));
  // The stars wait for the page, and the moving sky for a quiet moment after it.
  const [ready, setReady] = React.useState(false);
  const [settled, setSettled] = React.useState(false);

  React.useEffect(() => afterStartupReady(() => setReady(true)), []);

  React.useEffect(() => {
    const w = globalThis as typeof globalThis & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let active = true;
    let cancelScheduled: (() => void) | undefined;
    const settle = () => {
      if (active) setSettled(true);
    };
    const cancelWaiting = afterStartupReady(() => {
      if (typeof w.requestIdleCallback === "function") {
        // The moving stars fade in over the still ones within a second and a half.
        const id = w.requestIdleCallback(settle, { timeout: 1500 });
        cancelScheduled = () => w.cancelIdleCallback?.(id);
      } else {
        const id = setTimeout(settle, 1500);
        cancelScheduled = () => clearTimeout(id);
      }
    });
    return () => {
      active = false;
      cancelWaiting();
      cancelScheduled?.();
    };
  }, []);

  // The page in front follows the sky: clear cards, no blurred glass, and a top
  // bar in the sky's own colour once the page scrolls under it (livingSky.css).
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.sky = palette.kind;
    root.style.setProperty("--sky-bar", palette.bar);
    root.style.setProperty("--sky-moon", palette.moon.map(Math.round).join(" "));
    return () => {
      delete root.dataset.sky;
      for (const name of ["--sky-bar", "--sky-moon"]) root.style.removeProperty(name);
    };
  }, [palette]);

  useAlongScroll(markScrolled);
  React.useLayoutEffect(() => () => document.documentElement.removeAttribute("data-sky-scrolled"), []);

  const petals = React.useMemo(() => {
    if (reduceMotion) return [];
    if (theme !== "roses") return [];
    const count = isMobile ? 8 : 14;
    return Array.from({ length: count }).map((_, i) => {
      const left = Math.random() * 100;
      const size = 8 + Math.random() * 14;
      const delay = Math.random() * 6;
      const duration = 8 + Math.random() * 6;
      return { i, left, size, delay, duration };
    });
  }, [reduceMotion, theme, isMobile]);

  return (
    <div className="athar-bg fixed inset-0 -z-10 pointer-events-none" aria-hidden="true">
      {palette.base ? (
        /* The owner's ramp, with the Moon now as its reason: the theme's colour
           at the top, very dark, then black at the foot of the screen. */
        <div className="sky-base absolute inset-0" style={{ background: palette.base }} />
      ) : (
        /* A theme with a page of its own (a rug, tiles, leather, paper) keeps
           it: only its glow, and the same ramp toward --bg-deep. */
        <div className="absolute inset-0">
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(900px 600px at 18% 10%, var(--bg-glow, var(--accent)), transparent 62%), radial-gradient(900px 650px at 82% 28%, var(--bg-glow-2, var(--accent-2)), transparent 60%), radial-gradient(900px 700px at 50% 120%, var(--bg-glow, var(--accent)), transparent 62%)",
              opacity: bgVibrancyBoost ? (transparent ? 0.35 : 0.22) : (transparent ? 0.22 : 0.14)
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, color-mix(in srgb, var(--bg-deep, var(--bg)) 0%, transparent) 0%, color-mix(in srgb, var(--bg-deep, var(--bg)) 22%, transparent) 24%, color-mix(in srgb, var(--bg-deep, var(--bg)) 62%, transparent) 52%, color-mix(in srgb, var(--bg-deep, var(--bg)) 90%, transparent) 78%, color-mix(in srgb, var(--bg-deep, var(--bg)) 100%, transparent) 100%)"
            }}
          />
        </div>
      )}

      {/* Roses petals overlay */}
      {petals.length ? (
        <div className="absolute inset-0 overflow-hidden">
          {petals.map((p) => (
            <div
              key={p.i}
              style={{
                position: "absolute",
                left: `${p.left}%`,
                top: -140,
                width: p.size,
                height: p.size * 1.4,
                borderRadius: "9999px",
                background: "var(--accent)",
                opacity: 0.35,
                filter: "blur(0.2px)",
                animation: `atharFall ${p.duration}s linear ${p.delay}s infinite`
              }}
            />
          ))}
        </div>
      ) : null}

      {ready && palette.kind !== "paper" ? (
        <React.Suspense fallback={null}>
          <LivingSky palette={palette} ready={settled} moving={!still} meteors={home} dark={palette.kind !== "day" || dark} dayTotal={dayTotal} roots={inFront} />
        </React.Suspense>
      ) : null}
    </div>
  );
}
