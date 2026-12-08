/**
 * Runs `start` once, when the top of `el` has come up to `at` of the screen's
 * height (0.85: 85% of the way down), or at once if it is already there or
 * above it. Returns a function that stops watching.
 */
export function onceInView(el: Element, at: number, start: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    start();
    return () => undefined;
  }
  const below = Math.round((1 - at) * 100);
  // The observed area runs from far above the screen down to the `at` line,
  // so a section that was scrolled past (or jumped over) counts as reached.
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      start();
    },
    { rootMargin: `1000% 0px -${below}% 0px` },
  );
  io.observe(el);
  return () => io.disconnect();
}
