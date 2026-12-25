import * as React from "react";
import { onPut } from "@/hooks/useScrollRestoration";
import { screenOnGlass } from "@/lib/onGlass";

/** The page's own heading and its words; none while the page's code is still arriving. */
function pageHeading(): { h1: HTMLElement; text: string } | null {
  const h1 = screenOnGlass()?.querySelector<HTMLElement>("h1:not(.sr-only)");
  if (!h1 || h1.getBoundingClientRect().height < 2) return null;
  return { h1, text: (h1.textContent ?? "").trim().replace(/\s+/g, " ") };
}
const lowerEdge = (bar: HTMLElement | null) => Math.round(bar?.getBoundingClientRect().bottom ?? 80);

/**
 * iOS's large title: on an inner page, once the page's own heading has
 * scrolled under the top bar, its title takes the middle of the bar (where
 * the design switch sits); scrolling back up brings the switch back. Not on
 * the home, which always keeps the switch. `put`: a page that is come back to
 * far down has it from its first frame, so it does not come in there.
 */
export function useCompactTitle(pathname: string, topBar: React.RefObject<HTMLElement | null>): { text: string | null; put: boolean } {
  // Kept with the page it belongs to, so a new page starts with none.
  const [shown, setShown] = React.useState<{ path: string; text: string | null; put: boolean }>({ path: "", text: null, put: false });
  const show = React.useCallback((path: string, text: string | null, put: boolean) => {
    setShown((was) => (was.path === path && was.text === text ? was : { path, text, put }));
  }, []);
  React.useLayoutEffect(() => onPut(() => {
    const found = pathname === "/" ? null : pageHeading();
    show(pathname, found && found.h1.getBoundingClientRect().bottom <= lowerEdge(topBar.current) ? found.text || null : null, true);
  }), [pathname, topBar, show]);
  React.useEffect(() => {
    if (pathname === "/") return;
    let io: IntersectionObserver | null = null;
    let timer = 0;
    let tries = 0;
    const attach = () => {
      const found = pageHeading();
      if (!found) {
        if (tries++ < 12) timer = window.setTimeout(attach, 250);
        return;
      }
      if (!found.text || typeof IntersectionObserver === "undefined") return;
      const top = lowerEdge(topBar.current);
      io = new IntersectionObserver(
        ([entry]) => show(pathname, entry && !entry.isIntersecting && entry.boundingClientRect.top < top ? found.text : null, false),
        { rootMargin: `-${top}px 0px 0px 0px` },
      );
      io.observe(found.h1);
    };
    attach();
    return () => {
      window.clearTimeout(timer);
      io?.disconnect();
    };
  }, [pathname, topBar, show]);
  return shown.path === pathname ? shown : { text: null, put: false };
}
