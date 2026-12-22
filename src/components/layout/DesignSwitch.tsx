/**
 * One tap between the two designs, from the top of every main page.
 *
 * The pill names where it takes you («أفق» from the classic design,
 * «كلاسيكي» from «أفق»), and in the classic design its handle carries a
 * small flower that grows, opens and rests, again and again (in both designs).
 * A ring around it marks it as new until the switch has been used once.
 *
 * Tapping it, a curtain in the new design's colour grows from the switch at
 * once, moved by transform only so it stays smooth while the new design is
 * built underneath; then the curtain fades and the new design is there. (The
 * browser's View Transitions froze the old screen while the new one was
 * built, about a second on a slower phone.)
 */
import * as React from "react";
import "@/styles/designSwitch.css";
import { useNoorStore } from "@/store/noorStore";
import { DEFAULT_DESIGN_MODE, type DesignMode } from "@/lib/design";
import { cn } from "@/lib/utils";
import { prefetchWhenIdle } from "@/lib/prefetch";
import { markUfuqArrival, preloadUfuq, preloadUfuqCode } from "@/components/ufuq/ufuqLazy";
import { designCurtainColor } from "@/hooks/useApplyTheme";

const SEEN_KEY = "athar_design_switch_seen";

function hasSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

function prefersReducedMotion(): boolean {
  return Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

/** How long the curtain takes to cover the screen, and to fade from it. */
const CURTAIN_GROW_MS = 420;
const CURTAIN_FADE_MS = 300;

/**
 * The flower on the handle: a stem rises, two leaves open, then the petals.
 * Each is a drawing of its own, one over the other. A part inside a drawing
 * cannot be moved by the compositor: as one drawing, this small flower made
 * the browser lay out and repaint every page of the app on every frame.
 */
function Flower({ growing }: { growing: boolean }) {
  return (
    <span className={cn("ds-flower", growing && "is-growing")} aria-hidden="true">
      <svg className="ds-stem" viewBox="0 0 24 24">
        <path d="M12 21 C12 17 11.4 14.5 12 11.5" />
      </svg>
      <svg className="ds-leaf ds-leaf-a" viewBox="0 0 24 24">
        <path d="M12 17.2 C9.6 16.9 8.4 15.4 8.2 13.9 C10 14 11.4 15.1 12 17.2Z" />
      </svg>
      <svg className="ds-leaf ds-leaf-b" viewBox="0 0 24 24">
        <path d="M12 15.4 C14.3 15.1 15.5 13.7 15.8 12.3 C14 12.3 12.6 13.4 12 15.4Z" />
      </svg>
      <svg className="ds-bloom" viewBox="0 0 24 24">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} className="ds-petal" cx="12" cy="7.4" rx="1.9" ry="2.9" transform={`rotate(${a} 12 9.6)`} />
        ))}
        <circle className="ds-heart" cx="12" cy="9.6" r="1.6" />
      </svg>
    </span>
  );
}

export function DesignSwitch({ className }: { className?: string }) {
  const design: DesignMode = useNoorStore((s) => s.prefs.designMode) ?? DEFAULT_DESIGN_MODE;
  const setPrefs = useNoorStore((s) => s.setPrefs);
  const [seen, setSeen] = React.useState(hasSeen);
  const ref = React.useRef<HTMLButtonElement>(null);
  const lastClassic = useNoorStore((s) => s.prefs.lastClassicDesign) ?? "classic";
  const ufuq = design === "ufuq";
  // Back from «أفق» to whichever classic design was in use.
  const target: DesignMode = ufuq ? lastClassic : "ufuq";
  const busy = React.useRef(false);

  // Being in «أفق» counts as having found the switch, whether it was used or
  // the design was chosen in Settings or at first launch.
  const hint = !seen && !ufuq;
  React.useEffect(() => {
    if (!ufuq || seen) return;
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Not remembered; harmless.
    }
  }, [ufuq, seen]);

  // «أفق»'s code and type come while the classic design is idle, so the switch has nothing to wait for.
  React.useEffect(() => (ufuq ? undefined : prefetchWhenIdle(preloadUfuqCode, 6000)), [ufuq]);

  const change = async () => {
    if (busy.current) return;
    if (!seen) {
      setSeen(true);
      try {
        localStorage.setItem(SEEN_KEY, "1");
      } catch {
        // Not remembered; the hint shows again next time, which is harmless.
      }
    }
    const apply = () => {
      if (!ufuq) markUfuqArrival();
      setPrefs(ufuq ? { designMode: target } : { designMode: target, lastClassicDesign: design === "classic-new" ? "classic-new" : "classic" });
    };
    if (prefersReducedMotion()) {
      if (!ufuq) {
        busy.current = true;
        await Promise.race([preloadUfuq(), new Promise((r) => setTimeout(r, 900))]);
        busy.current = false;
      }
      apply();
      return;
    }
    busy.current = true;
    // A curtain in the new design's colour grows from the switch at once. It
    // moves by transform only, so the phone's compositor keeps it smooth even
    // while the new design is being built underneath, which on a slower phone
    // takes a moment; when both are done, the curtain fades and shows it.
    const rect = ref.current?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : 40;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 8;
    const curtain = document.createElement("div");
    curtain.className = "ds-curtain";
    curtain.setAttribute("aria-hidden", "true");
    const prefs = useNoorStore.getState().prefs;
    curtain.style.cssText = `left:${x - radius}px;top:${y - radius}px;width:${radius * 2}px;height:${radius * 2}px;background:${designCurtainColor(target, prefs)}`;
    document.body.appendChild(curtain);
    const covered = new Promise((r) => window.setTimeout(r, CURTAIN_GROW_MS));
    // By a little over half its time the curtain covers all but the corners:
    // building the new design starts there, while the curtain finishes.
    const mostlyCovered = new Promise((r) => window.setTimeout(r, CURTAIN_GROW_MS * 0.55));
    // Two frames: the growth is handed to the compositor before any heavy work.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (!ufuq) await Promise.race([preloadUfuq(), new Promise((r) => setTimeout(r, 900))]);
    await mostlyCovered;
    apply();
    await covered;
    // The new design has painted once it has rendered and two frames have passed.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    curtain.classList.add("is-out");
    window.setTimeout(() => curtain.remove(), CURTAIN_FADE_MS + 60);
    busy.current = false;
  };

  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={ufuq}
      aria-label={ufuq ? "التصميم الآن «أفق». اضغط للعودة إلى التصميم الكلاسيكي" : "التصميم الآن الكلاسيكي. اضغط لتجربة تصميم «أفق»"}
      title={ufuq ? "العودة إلى التصميم الكلاسيكي" : "جرّب تصميم «أفق»"}
      className={cn("ds-switch", ufuq && "is-ufuq", hint && "is-new", className)}
      onPointerDown={() => {
        if (!ufuq) void preloadUfuq();
      }}
      onClick={() => void change()}
    >
      <span className="ds-label" aria-hidden="true">
        {ufuq ? "كلاسيكي" : "أفق"}
      </span>
      <span className="ds-knob" aria-hidden="true">
        <Flower growing />
      </span>
    </button>
  );
}
