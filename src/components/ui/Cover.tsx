/**
 * A full-screen cover (the player, a viewer): slides up from the bottom when
 * it opens and back down when it closes, follows the finger when pulled down
 * by its top bar (`handle`) or by its content from the top, and closes with
 * the back button. Moves with the app's one curve (src/lib/motion.ts).
 *
 * The caller lays the cover out; this only moves it:
 *   <Cover open={…} onClose={…} label="…" className="…" handleRef={topBarRef}>…</Cover>
 */
import * as React from "react";
import { createPortal } from "react-dom";
import { useSheetDrag } from "@/hooks/useSheetDrag";
import { useBackClose } from "@/lib/backStack";
import { useScrollLock } from "@/lib/scrollLock";
import { trapTab } from "@/lib/focusTrap";
import { DUR_CLOSE, DUR_OPEN, SPRING, reducedMotion } from "@/lib/motion";

/**
 * On the iPhone a full-screen cover pushes the page back into a card behind
 * it, as iOS does for its own (styles: html[data-cover-stack]); one count for
 * all covers. Elsewhere it does nothing.
 */
let stacked = 0;
function useCardStack(open: boolean): void {
  React.useEffect(() => {
    if (!open || document.documentElement.dataset.platform !== "ios") return;
    const html = document.documentElement;
    // The card shrinks toward the top of what is on screen, wherever the page is scrolled.
    html.style.setProperty("--stack-origin-y", `${window.scrollY}px`);
    if (stacked++ === 0) html.dataset.coverStack = "";
    return () => {
      if (--stacked === 0) delete html.dataset.coverStack;
    };
  }, [open]);
}

export function Cover(props: {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  style?: React.CSSProperties;
  /** The part that always drags (the top bar). The content drags from its top too. */
  handleRef?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const noHandle = React.useRef<HTMLElement | null>(null);
  // Still drawn while it slides away.
  const [mounted, setMounted] = React.useState(props.open);
  if (props.open && !mounted) setMounted(true);
  const leaving = mounted && !props.open;

  const onCloseRef = React.useRef(props.onClose);
  React.useLayoutEffect(() => {
    onCloseRef.current = props.onClose;
  });
  const close = React.useCallback(() => onCloseRef.current(), []);

  useBackClose(props.open, close, { ref });
  useCardStack(props.open);
  useSheetDrag({ sheet: ref, handle: props.handleRef ?? noHandle, enabled: props.open && mounted, onClose: close });

  // In: from below the screen to its place. (Once: a page that is come back to finds its cover in place.)
  const arrived = React.useRef(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!props.open || !el) {
      arrived.current = false;
      return;
    }
    if (arrived.current) return;
    arrived.current = true;
    if (reducedMotion()) {
      el.style.transition = "";
      el.style.transform = "";
      return;
    }
    el.style.transition = "none";
    el.style.transform = "translate3d(0, 100%, 0)";
    void el.offsetHeight;
    el.style.transition = `transform ${DUR_OPEN}ms ${SPRING}`;
    el.style.transform = "translate3d(0, 0, 0)";
  }, [props.open, mounted]);

  // Out: down below the screen, then gone (a drag may have slid it already).
  React.useEffect(() => {
    if (!leaving) return;
    const el = ref.current;
    // A pull already slid it away (useSheetDrag): nothing left to wait for.
    if (!el || reducedMotion() || el.style.transform.includes("100%")) {
      setMounted(false);
      return;
    }
    el.style.transition = `transform ${DUR_CLOSE}ms ${SPRING}`;
    el.style.transform = "translate3d(0, 100%, 0)";
    const timer = window.setTimeout(() => setMounted(false), DUR_CLOSE);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  // The page behind does not scroll while the cover is up.
  useScrollLock(props.open);

  // Focus moves into the cover, and back where it was when it closes.
  React.useEffect(() => {
    if (!props.open) return;
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, [props.open]);

  if (!mounted) return null;
  return createPortal(
    <div
      ref={ref}
      className={[props.className ?? "", "cover-card"].join(" ")}
      style={{ ...props.style, outline: "none", willChange: "transform", pointerEvents: leaving ? "none" : undefined }}
      role="dialog"
      aria-modal="true"
      aria-label={props.label}
      tabIndex={-1}
      onKeyDown={(e) => trapTab(e, ref.current)}
      data-no-swipe
    >
      {props.children}
    </div>,
    document.body,
  );
}
