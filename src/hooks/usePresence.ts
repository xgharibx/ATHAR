/**
 * Keeps a menu or overlay drawn for its exit after `open` turns false, so it
 * can play its way out (CSS on `[data-leaving]`) instead of vanishing. The
 * sheets and covers do the same with a slide (useSheetDrag, Cover).
 */
import * as React from "react";
import { DUR_CLOSE, reducedMotion } from "@/lib/motion";

export function usePresence(open: boolean, exitMs: number = DUR_CLOSE): { mounted: boolean; leaving: boolean } {
  const [mounted, setMounted] = React.useState(open);
  if (open && !mounted) setMounted(true);
  const leaving = mounted && !open;
  const began = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!leaving) {
      began.current = false;
      return;
    }
    // It was closing as its page was left (for the one it leads to): when that is come back to, it is gone.
    if (began.current) {
      setMounted(false);
      return;
    }
    began.current = true;
    const timer = window.setTimeout(() => setMounted(false), reducedMotion() ? 0 : exitMs);
    return () => window.clearTimeout(timer);
  }, [leaving, exitMs]);
  return { mounted, leaving };
}
