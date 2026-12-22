import * as React from "react";
import { useLocation } from "react-router-dom";
import { useNoorStore } from "@/store/noorStore";
import { cn } from "@/lib/utils";
import { countHaptic } from "@/lib/haptics";
import { useCountHapticsReady } from "@/lib/useCountHaptics";
import { useHideOnScroll } from "@/hooks/useHideOnScroll";
import { IconTasbeeh } from "@/components/ufuq/UfuqIcons";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { Num } from "@/components/ui/Num";

const TASBEEHAT = [
  { key: "subhanallah" as const, label: "سُبْحَانَ الله", short: "سبحان الله" },
  { key: "alhamdulillah" as const, label: "الحمد لله", short: "الحمد لله" },
  { key: "la_ilaha_illallah" as const, label: "لا إله إلا الله", short: "لا إله إلا الله" },
  { key: "allahu_akbar" as const, label: "الله أكبر", short: "الله أكبر" },
] as const;

type TasbeehKey = typeof TASBEEHAT[number]["key"];
const QUICK_TASBEEH_BOTTOM = "calc(var(--mobile-nav-height) + var(--sab) - 6px)";

/**
 * The floating counter: a button over the page that opens a quick tasbeeh in
 * the shared sheet (slides up, pulls down, back and Escape close it, and the
 * focus goes back to the button).
 */
export function QuickTasbeehFab({ variant = "classic" }: { variant?: "classic" | "ufuq" }) {
  const location = useLocation();
  const [open, setOpen] = React.useState(false);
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

  // It lives beside the routed page, so a new page closes it rather than
  // leaving the old page's counter over the new one.
  const previousPathname = React.useRef(location.pathname);
  // The count's short pulse: cancelled when the button goes away, so it never fires after.
  const pulseTimer = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(pulseTimer.current), []);
  React.useEffect(() => {
    if (previousPathname.current === location.pathname) return;
    previousPathname.current = location.pathname;
    setOpen(false);
  }, [location.pathname]);
  // Sync the target with the Sebha's stored one on open.
  React.useEffect(() => {
    if (open && (storedTarget === 33 || storedTarget === 100 || storedTarget === 1000)) {
      setTarget(storedTarget as 33 | 100 | 1000);
    }
  }, [open, storedTarget]);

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
    window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulse(false), 200);
  };

  return (
    <>
      <button type="button"
        className={cn("fab xl:hidden", away && "is-away")}
        style={{
          bottom,
          right: "calc(16px + var(--sar))",
        }}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="تسبيح سريع"
      >
        {/* A string of beads, as on «السبحة» (it used to be drawn as a clock). */}
        <IconTasbeeh size={26} active />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} ariaLabel="تسبيح سريع">
        <div className="px-4 pt-1 pb-4">
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-semibold">تسبيح سريع</div>
          <ModalCloseButton onClose={() => setOpen(false)} />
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
              <Num>{value}</Num>
            </button>
          ))}
        </div>

        {/* Counter display */}
        <div className="text-center mb-3">
          <div className="text-sm opacity-70 mb-1">{current.label}</div>
          <div className={cn("text-4xl font-bold tabular-nums", pulse && "count-pulse")} aria-live="polite" aria-atomic="true">
            <Num>{count}</Num>
          </div>
          <div className="text-xs opacity-50 mt-1">
            <Num>{[count, " / ", target]}</Num>
            {(() => {
              const nextMilestone = count < 33 ? 33 : count < 100 ? 100 : count < 500 ? 500 : 1000;
              const left = Math.max(0, nextMilestone - count);
              if (left === 0) return null;
              return <span className="block mt-0.5"><Num>{[left, " متبقية لـ ", nextMilestone]}</Num></span>;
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
            className={cn("h-full transition-[width] duration-(--dur-quick)", count >= target ? "progress-ok" : "progress-accent")}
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
      </Modal>
    </>
  );
}
