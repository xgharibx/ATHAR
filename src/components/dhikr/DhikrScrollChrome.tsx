import * as React from "react";
import { createPortal } from "react-dom";
import { ArrowUp } from "lucide-react";
import type { SkyWindow } from "@/components/icons/skyWindows";
import { SkyIcon } from "@/components/icons/SkyIcon";
import { Num } from "@/components/ui/Num";
import { ink } from "@/lib/ink";

/**
 * What changes while an adhkar list scrolls: the floating progress pill, the
 * back-to-top button and the body class that slides the app bar away.
 *
 * It keeps its own scroll state so a scroll never re-renders the list. When
 * that state lived in DhikrList, the start and the end of every fling re-drew
 * every card on the page; the phone was busy with that exactly when it had to
 * draw the next stretch of the list, and showed that stretch empty (black) for
 * a moment.
 */
export const DhikrScrollChrome = React.memo(function DhikrScrollChrome(props: {
  headerRef: React.RefObject<HTMLElement | null>;
  title: string;
  icon: string;
  /** The classic's own drawing. */
  art?: SkyWindow;
  accent: string;
  percent: number;
  onBackToTop: () => void;
}) {
  const { headerRef } = props;
  const [pastHeader, setPastHeader] = React.useState(false);
  const [scrolling, setScrolling] = React.useState(false);
  const [showBackToTop, setShowBackToTop] = React.useState(false);

  React.useEffect(() => {
    let idleTimer: number | null = null;
    const check = () => {
      const y = window.scrollY;
      const el = headerRef.current;
      if (el) {
        // Past the header once its lower edge is under the sticky top bar.
        const topbarH = parseFloat(document.documentElement.style.getPropertyValue("--topbar-h") || "80");
        setPastHeader(el.getBoundingClientRect().bottom <= topbarH);
      }
      setShowBackToTop(y > 400);
      // Scrolling until a short pause after the last scroll event; never at the very top.
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      if (y > 4) {
        setScrolling(true);
        idleTimer = window.setTimeout(() => setScrolling(false), 380);
      } else {
        idleTimer = null;
        setScrolling(false);
      }
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => {
      window.removeEventListener("scroll", check);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
    };
  }, [headerRef]);

  // Once the header card is under the top bar, the app's own bar steps aside.
  React.useEffect(() => {
    document.body.classList.toggle("dhikr-scrolled", pastHeader);
    return () => { document.body.classList.remove("dhikr-scrolled"); };
  }, [pastHeader]);

  // The pill comes in only when the list is still.
  const pillShown = pastHeader && !scrolling;

  return (
    <>
      {/* Portalled to body to escape framer-motion's containing block. */}
      {createPortal(
        <div
          className={[
            "fixed left-3 right-3 z-(--z-page-top) flex items-center gap-3",
            "rounded-2xl px-4 py-2.5",
            "dhikr-progress-pill",
            pillShown ? "is-shown" : "",
          ].join(" ")}
          style={{
            top: "calc(var(--sat, 0px) + 8px)",
            // @ts-expect-error custom property for accent-driven styling
            "--pill-accent": props.accent,
          }}
          aria-hidden={pillShown ? undefined : "true"}
          data-testid="dhikr-progress-pill"
        >
          <span className="text-lg leading-none shrink-0" aria-hidden="true"><SkyIcon art={props.art}>{props.icon}</SkyIcon></span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[13px] font-semibold truncate" style={{ color: ink(props.accent) }}>{props.title}</div>
              <div className="text-[12px] font-bold tabular-nums shrink-0" style={{ color: ink(props.accent) }}>
                <Num>{[props.percent, "%"]}</Num>
              </div>
            </div>
            <div className="mt-1.5 dhikr-progress-track">
              <div className="dhikr-progress-glow" style={{ width: `${props.percent}%` }}>
                <span className="dhikr-progress-shimmer" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {showBackToTop && (
        <button type="button"
          onClick={props.onBackToTop}
          aria-label="العودة إلى أعلى"
          style={{ bottom: "calc(var(--dhikr-fixed-bottom, 26px) + 48px + 8px)" }}
          className={[
            "fixed left-4 z-40",
            "w-11 h-11 rounded-2xl glass-strong border border-(--stroke) shadow-xl",
            "flex items-center justify-center transition-all duration-(--dur-quick)",
            "hover:scale-105 active:scale-95",
          ].join(" ")}
        >
          <ArrowUp size={18} aria-hidden="true" />
        </button>
      )}
    </>
  );
});
