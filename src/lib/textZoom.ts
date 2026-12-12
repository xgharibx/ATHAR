/**
 * How much the phone enlarges the app's text: its font size setting.
 *
 * Android's web view multiplies every text by it, fixed-size text included.
 * The app caps it (AtharActivity: 130% at most) and says the zoom it set
 * (`window.AtharText`). A browser that scales text by itself (Chrome's text
 * scaling) says nothing, so there it is measured: text drawn on the page
 * against the same text drawn on a canvas, which no text zoom touches.
 *
 * On <html>:
 *   --text-zoom        the factor (1 = none). The few pieces that must keep
 *                      their size to fit a box divide by it (a Madina page's
 *                      lines, which already fit the page's width exactly).
 *   data-text-zoom     "large" from 115%: crowded rows give way (a slogan
 *                      hides, two columns become one).
 */
declare global {
  interface Window {
    AtharText?: { zoom(): number; system(): number };
  }
}

const PROBE = "MMMMMMMMMM";

/** Page text against canvas text, at the same size: their ratio is the text zoom. */
export function measureTextZoom(doc: Document = document): number {
  try {
    const probe = doc.createElement("span");
    probe.textContent = PROBE;
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText =
      "position:absolute;left:-10000px;top:0;visibility:hidden;white-space:nowrap;font:100px/1 monospace;letter-spacing:0;";
    (doc.body ?? doc.documentElement).appendChild(probe);
    const onPage = probe.getBoundingClientRect().width;
    probe.remove();
    const context = doc.createElement("canvas").getContext("2d");
    if (!context || !onPage) return 1;
    context.font = "100px monospace";
    const onCanvas = context.measureText(PROBE).width;
    if (!onCanvas) return 1;
    const ratio = onPage / onCanvas;
    // Noise from rounding is not a zoom.
    return Math.abs(ratio - 1) < 0.03 ? 1 : ratio;
  } catch {
    return 1;
  }
}

/** The text zoom in effect: the app's own word for it on Android, else measured. */
export function readTextZoom(): number {
  try {
    const percent = window.AtharText?.zoom();
    if (typeof percent === "number" && percent > 0) return percent / 100;
  } catch {
    /* an older app without it */
  }
  return measureTextZoom();
}

export const LARGE_TEXT_ZOOM = 1.15;

/** Put the zoom on <html> for the styles that need it; returns it. */
export function applyTextZoom(root: HTMLElement = document.documentElement): number {
  const zoom = Math.round(readTextZoom() * 100) / 100;
  root.style.setProperty("--text-zoom", String(zoom));
  root.dataset.textZoom = zoom >= LARGE_TEXT_ZOOM ? "large" : "normal";
  return zoom;
}

/** The zoom as last put on <html> (1 before it is known). */
export function currentTextZoom(root: HTMLElement = document.documentElement): number {
  const value = parseFloat(root.style.getPropertyValue("--text-zoom"));
  return value > 0 ? value : 1;
}
