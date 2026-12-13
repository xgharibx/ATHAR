import * as React from "react";
import { useLocation } from "react-router-dom";
import { useNoorStore } from "@/store/noorStore";
import { cn } from "@/lib/utils";
import { countHaptic } from "@/lib/haptics";
import { useCountHapticsReady } from "@/lib/useCountHaptics";
import { useHideOnScroll } from "@/hooks/useHideOnScroll";
import { IconTasbeeh } from "@/components/ufuq/UfuqIcons";
import { useBackClose } from "@/lib/backStack";

const TASBEEHAT = [
  { key: "subhanallah" as const, label: "سُبْحَانَ الله", short: "سبحان الله" },
  { key: "alhamdulillah" as const, label: "الحمد لله", short: "الحمد لله" },
  { key: "la_ilaha_illallah" as const, label: "لا إله إلا الله", short: "لا إله إلا الله" },
  { key: "allahu_akbar" as const, label: "الله أكبر", short: "الله أكبر" },
] as const;

type TasbeehKey = typeof TASBEEHAT[number]["key"];
const QUICK_TASBEEH_BOTTOM = "calc(var(--mobile-nav-height) + var(--sab) - 6px)";

export function QuickTasbeehFab({ drawerOpen, variant = "classic" }: { drawerOpen?: boolean; variant?: "classic" | "ufuq" }) {
  // All hooks must be declared before any early return
  const location = useLocation();
  const [open, setOpen] = React.useState(false);
  useBackClose(open, () => setOpen(false));
  const [selected, setSelected] = React.useState<TasbeehKey>("subhanallah");
  const storedTarget = useNoorStore((s) => s.sebhaTarget);
  const [target, setTarget] = React.useState<33 | 100 | 1000>(100);
  const quickTasbeeh = useNoorStore((s) => s.quickTasbeeh);
  const incQuickTasbeeh = useNoorStore((s) => s.incQuickTasbeeh);
  const prefs = useNoorStore((s) => s.prefs);
  const [pulse, setPulse] = React.useState(false);
  useCountHapticsReady(open);
  // Steps aside while a page is read downward, so it does not sit over the
  // text (more of it with a big font size); back on the way up.
  const away = useHideOnScroll(!open);

  // Ref for the FAB trigger button (for focus return on dialog close)
  const fabRef = React.useRef<HTMLButtonElement>(null);
  const previousPathname = React.useRef(location.pathname);
  const restoreFocusOnClose = React.useRef(false);

  // Focus trap: cycle Tab/Shift+Tab within the open dialog
  const panelRef = React.useRef<HTMLDivElement>(null);
  const trapFocus = React.useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const el = panelRef.current;
    if (!el) return;
    const focusable = Array.from(el.querySelectorAll<HTMLElement>(
      'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    ));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) { e.preventDefault(); last.focus(); }
    } else {
      if (document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }, []);
  // Return focus only after the user has actually opened the panel. The FAB is
  // lazy-loaded by AppShell, so focusing it on the initial closed render would
  // steal keyboard focus from the page as soon as its chunk arrives.
  React.useEffect(() => {
    if (open) {
      restoreFocusOnClose.current = true;
      return;
    }
    if (!restoreFocusOnClose.current) return;
    restoreFocusOnClose.current = false;
    if (!drawerOpen) fabRef.current?.focus();
  }, [open, drawerOpen]);
  // The FAB lives beside the routed page in AppShell, so close its panel when
  // navigation changes instead of leaving the old page's dialog over the new one.
  React.useEffect(() => {
    if (previousPathname.current === location.pathname) return;
    previousPathname.current = location.pathname;
    // Route changes hand focus to the destination page; do not treat this as
    // a user dismissal that should return focus to the old page's FAB.
    restoreFocusOnClose.current = false;
    setOpen(false);
  }, [location.pathname]);
  // Close expansion when the hamburger drawer opens
  React.useEffect(() => { if (drawerOpen) setOpen(false); }, [drawerOpen]);
  // Sync FAB target with Sebha stored target on open to prevent lock
  React.useEffect(() => {
    if (open && (storedTarget === 33 || storedTarget === 100 || storedTarget === 1000)) {
      setTarget(storedTarget as 33 | 100 | 1000);
    }
  }, [open, storedTarget]);

  // Hide when drawer is open — all hooks already called above
  if (drawerOpen) return null;
  // The Quran's pages have «السماع» in that corner's place; two buttons there covered the page.
  if (variant === "classic" && !open && (location.pathname.startsWith("/quran") || location.pathname.startsWith("/mushaf"))) return null;

  const bottom = variant === "ufuq"
    ? "calc(var(--u-tabbar-h) + var(--u-tabbar-gap) + var(--sab) + 12px)"
    : QUICK_TASBEEH_BOTTOM;

  const count = quickTasbeeh[selected] ?? 0;
  const pct = Math.min(count / target, 1);
  const current = TASBEEHAT.find((t) => t.key === selected)!;

  const onCount = () => {
    const before = Number(quickTasbeeh[selected] ?? 0);
    const next = incQuickTasbeeh(selected, target);
    // No-op if already at target; no vibration so users don't feel a buzz with no visible change
    if (next === before) return;
    countHaptic(prefs, next, before, target);
    setPulse(true);
    setTimeout(() => setPulse(false), 200);
  };

  if (!open) {
    return (
      <button type="button"
        ref={fabRef}
        className={cn("fab xl:hidden", away && "is-away")}
        style={{
          bottom,
          right: "calc(16px + var(--sar))",
        }}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="تسبيح سريع"
      >
        {/* A string of beads, as on «السبحة» (it used to be drawn as a clock). */}
        <IconTasbeeh size={26} active />
      </button>
    );
  }

  return (
    <div
      className="fixed z-9990 xl:hidden"
      style={{
        bottom,
        right: "calc(16px + var(--sar))",
      }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-black/40 backdrop-blur-xs z-[-1]"
        onClick={() => setOpen(false)}
      />

      {/* Panel */}
      <div
        className="w-[280px] glass-strong rounded-3xl p-4 border border-(--stroke) page-enter"
        style={{ boxShadow: "0 12px 48px rgba(0,0,0,0.5)" }}
        ref={panelRef}
        onKeyDown={trapFocus}
        role="dialog"
        aria-modal="true"
        data-state="open"
        aria-label="تسبيح سريع"
      >
        {/* Close */}
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-semibold">تسبيح سريع</div>
          <button type="button"
            autoFocus
            onClick={() => setOpen(false)}
            className="w-11 h-11 rounded-full bg-(--card) border border-(--stroke) grid place-items-center text-xs"
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>

        {/* Selector */}
        <div className="grid grid-cols-2 gap-1.5 mb-4">
          {TASBEEHAT.map((t) => (
            <button type="button"
              key={t.key}
              onClick={() => setSelected(t.key)}
              aria-pressed={selected === t.key}
              className={cn(
                "rounded-2xl px-2.5 py-3 text-sm border transition press-effect min-h-[44px]",
                selected === t.key
                  ? "bg-(--accent) text-(--on-accent) border-transparent font-semibold"
                  : "bg-(--card) border-(--stroke) hover:bg-(--card-2)"
              )}
            >
              {t.short}
            </button>
          ))}
        </div>

        <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-2xl border border-(--stroke) bg-(--card) p-1">
          {[33, 100, 1000].map((value) => (
            <button type="button"
              key={value}
              onClick={() => setTarget(value as 33 | 100 | 1000)}
              aria-pressed={target === value}
              className={cn(
                "rounded-xl px-3 py-2 text-xs font-semibold transition",
                target === value
                  ? "bg-(--accent) text-(--on-accent)"
                  : "text-(--muted) hover:bg-(--card-2)"
              )}
            >
              {value}
            </button>
          ))}
        </div>

        {/* Counter display */}
        <div className="text-center mb-3">
          <div className="text-sm opacity-70 mb-1">{current.label}</div>
          <div className={cn("text-4xl font-bold tabular-nums", pulse && "count-pulse")} aria-live="polite" aria-atomic="true">
            {count}
          </div>
          <div className="text-xs opacity-50 mt-1">
            {count} / {target}
            {(() => {
              const nextMilestone = count < 33 ? 33 : count < 100 ? 100 : count < 500 ? 500 : 1000;
              const left = Math.max(0, nextMilestone - count);
              if (left === 0) return null;
              return <span className="block mt-0.5">{left} متبقية لـ {nextMilestone}</span>;
            })()}
          </div>
        </div>

        {/* Progress bar */}
        <div
          className="h-2 rounded-full bg-(--card) overflow-hidden border border-(--stroke) mb-4"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={target}
          aria-valuenow={count}
          aria-label={`التقدم: ${count} من ${target}`}
        >
          <div
            className={cn("h-full transition-[width] duration-200", count >= target ? "progress-ok" : "progress-accent")}
            style={{ width: `${pct * 100}%` }}
          />
        </div>

        {/* Count button */}
        <button type="button"
          onClick={onCount}
          className={cn(
            "w-full rounded-2xl py-4 text-base font-semibold border transition btn-count press-effect",
            count >= target
              ? "bg-(--ok) text-(--on-ok) border-transparent"
              : "bg-(--accent) text-(--on-accent) border-transparent"
          )}
        >
          {count >= target ? `تم ${target} — ${current.short}` : "اضغط للعدّ"}
        </button>
      </div>
    </div>
  );
}
