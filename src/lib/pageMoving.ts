/**
 * Whether the page is moving under a finger. The drawings behind it stand still for
 * that long: scrolling needs the graphics chip for itself, and nobody watches the
 * grass while the words go by. A page that scrolls by itself, such as an answer that
 * is being written, does not count.
 */

/** So long after its last step the page is at rest. Longer than the finger is away between two strokes. */
export const AT_REST_MS = 450;
/** A page let go still runs this long. */
const RUNS_ON_MS = 4000;

const TOUCHES = ["touchstart", "touchmove", "touchend", "wheel", "pointerdown", "keydown"] as const;

/** Calls `on(true)` as the page starts to move, and `on(false)` when it has come to rest. */
export function onPageMoving(on: (moving: boolean) => void): () => void {
  const quiet = { capture: true, passive: true } as const;
  let touched = -Infinity;
  let timer = 0;
  const touch = () => { touched = performance.now(); };
  const rest = () => {
    timer = 0;
    on(false);
  };
  const scroll = () => {
    if (!timer) {
      if (performance.now() - touched > RUNS_ON_MS) return;
      on(true);
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(rest, AT_REST_MS);
  };
  for (const name of TOUCHES) document.addEventListener(name, touch, quiet);
  // Captured, so a list inside the page counts as well.
  document.addEventListener("scroll", scroll, quiet);
  return () => {
    window.clearTimeout(timer);
    for (const name of TOUCHES) document.removeEventListener(name, touch, quiet);
    document.removeEventListener("scroll", scroll, quiet);
  };
}
