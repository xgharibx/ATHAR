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
  const exit = React.useRef(0);
  React.useEffect(() => {
    exit.current += 1;
    if (!leaving) return;
    const mine = exit.current;
    // Not called off with the page (the one it leads to is opened meanwhile): coming back would show it closing once more.
    window.setTimeout(() => { if (exit.current === mine) setMounted(false); }, reducedMotion() ? 0 : exitMs);
  }, [leaving, exitMs]);
  return { mounted, leaving };
}
