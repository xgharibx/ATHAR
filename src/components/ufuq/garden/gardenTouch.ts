/**
 * A finger or pointer passing over the garden. It only listens: scrolling and
 * taps on the page work exactly as they would without it.
 */
export function onGardenTouch(touch: (x: number, y: number, v: number) => void): () => void {
  let x = 0;
  let at = 0;
  const onDown = (e: PointerEvent) => {
    x = e.clientX;
    at = performance.now();
    touch(e.clientX, e.clientY, 0);
  };
  const onMove = (e: PointerEvent) => {
    const now = performance.now();
    const dt = Math.max(8, now - at);
    // After a pause this is a new movement, whose speed is not known yet.
    touch(e.clientX, e.clientY, dt < 120 ? (e.clientX - x) / dt : 0);
    x = e.clientX;
    at = now;
  };
  window.addEventListener("pointerdown", onDown, { passive: true });
  window.addEventListener("pointermove", onMove, { passive: true });
  return () => {
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
  };
}
