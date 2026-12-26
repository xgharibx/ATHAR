/**
 * The iPhone's swipe from the edge to go back (BackSwipePlugin in the iOS
 * app), over the app's own history. This is the only place that turns it on or
 * off. On everywhere a sideways swipe means nothing else; off on the home,
 * on the Madina page and the reader (pages turn sideways) and on adhkar
 * (a swipe on a card completes it). A hadith keeps it: its next and previous
 * turn with a swipe on the text, not from the edge. The website and Android
 * keep their own back gestures.
 *
 * While a sheet, a cover or a menu is open the same swipe is for that, on every
 * page: it follows the finger and closes, and the page beneath does not move
 * (`follow`). So it is for a mode of the page (a quiz), where the page has the
 * swipe at all: counting in focus, a finger may touch the edge.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { listenToOpen } from "@/lib/backStack";

type Swipe = { enabled: boolean; follow: boolean };
type BackSwipePlugin = { setEnabled(options: Swipe): Promise<void> };

let plugin: BackSwipePlugin | null = null;
let current = "";

const NO_BACK_SWIPE = [/^\/$/, /^\/quran\/(page|read)(\/|$)/, /^\/c\//, /^\/adhkar\//, /^\/sebha(\/|$)/];

export function backSwipeAllowed(pathname: string): boolean {
  return !NO_BACK_SWIPE.some((re) => re.test(pathname));
}

/** What the swipe is for: the page, what is open over it, or nothing. */
export function backSwipeFor(pathname: string, { covers, modes }: { covers: number; modes: number }): Swipe {
  const page = backSwipeAllowed(pathname);
  const open = covers + modes > 0;
  return { enabled: page && !open, follow: covers > 0 || (page && open) };
}

/** Keeps the swipe right for the page at `pathname`, whatever opens over it. Returns how to stop. */
export function syncBackSwipe(pathname: string): () => void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") return () => undefined;
  return listenToOpen((open) => {
    const swipe = backSwipeFor(pathname, open);
    const said = JSON.stringify(swipe);
    if (current === said) return;
    current = said;
    plugin ??= registerPlugin<BackSwipePlugin>("BackSwipe");
    plugin.setEnabled(swipe).catch(() => {
      current = "";
    });
  });
}
