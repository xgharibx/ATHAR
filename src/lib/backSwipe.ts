/**
 * The iPhone's swipe from the edge to go back (BackSwipePlugin in the iOS
 * app), over the app's own history. This is the only place that turns it on or
 * off. On everywhere a sideways swipe means nothing else; off on the home,
 * on the Madina page and the reader (pages turn sideways) and on adhkar
 * (a swipe on a card completes it). A hadith keeps it: its next and previous
 * turn with a swipe on the text, not from the edge. The website and Android
 * keep their own back gestures.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

type BackSwipePlugin = { setEnabled(options: { enabled: boolean }): Promise<void> };

let plugin: BackSwipePlugin | null = null;
let current: boolean | null = null;

const NO_BACK_SWIPE = [/^\/$/, /^\/quran\/(page|read)(\/|$)/, /^\/c\//, /^\/adhkar\//, /^\/sebha(\/|$)/];

export function backSwipeAllowed(pathname: string): boolean {
  return !NO_BACK_SWIPE.some((re) => re.test(pathname));
}

export function syncBackSwipe(pathname: string): void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") return;
  const enabled = backSwipeAllowed(pathname);
  if (current === enabled) return;
  current = enabled;
  plugin ??= registerPlugin<BackSwipePlugin>("BackSwipe");
  plugin.setEnabled({ enabled }).catch(() => {
    current = null;
  });
}

/**
 * Screens laid in the history without having been on the glass: an iPhone would
 * take the page that is there for their picture, and show it beneath the swipe
 * (AtharBridgeViewController, BackPictures). It is told in step with the
 * history itself, which a plugin's call would not be.
 */
export function withoutBackPictures(lay: () => void): void {
  const pictures = (window as { webkit?: { messageHandlers?: { backPictures?: { postMessage(on: boolean): void } } } }).webkit?.messageHandlers?.backPictures;
  pictures?.postMessage(false);
  lay();
  pictures?.postMessage(true);
}
