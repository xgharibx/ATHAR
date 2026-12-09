/**
 * The «السماع» panel of the classic design (components/layout/FloatingMedia):
 * the recitation to resume, the four ways into the section and the live radio.
 * A button elsewhere (the Quran's top bar) asks for it with openMediaPanel();
 * where no panel answers («أفق», a wide screen) it returns false and the
 * button goes on to its own link.
 */
const OPEN_MEDIA_PANEL = "athar:open-media-panel";

/** Ask the panel to open. True when it did. */
export function openMediaPanel(): boolean {
  if (typeof window === "undefined") return false;
  const event = new Event(OPEN_MEDIA_PANEL, { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

/** For the panel: answer the asks (return true to take one). */
export function onOpenMediaPanel(take: () => boolean): () => void {
  const listener = (event: Event) => {
    if (take()) event.preventDefault();
  };
  window.addEventListener(OPEN_MEDIA_PANEL, listener);
  return () => window.removeEventListener(OPEN_MEDIA_PANEL, listener);
}
