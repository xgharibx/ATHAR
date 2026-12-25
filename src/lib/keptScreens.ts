/**
 * The screens that stay alive. Going on from a screen does not throw it away:
 * it waits beneath, out of sight and at rest, and back finds it as it was left,
 * with what was typed, picked, opened and scrolled. So does what is open in a
 * place of the bottom bar while another one is looked at.
 *
 * Which screens are kept is decided here. src/lib/appHistory.ts knows which can
 * still be come back to, and src/components/KeptScreens.tsx draws them.
 */
import type { Location } from "react-router-dom";

export type KeptScreen = {
  id: number;
  /** The frame it is drawn in (App.tsx): the app's own, the whole screen to read in, or «الإعجاز العلمي». */
  frame: string;
  /** The sort of screen it is: its route. */
  sort: string;
  /** The places in the history it stands at, the one shown last at the end. */
  keys: string[];
  /** Where it was last. */
  location: Location;
  /** When it was last shown (a count, not a time). */
  turn: number;
  /** It has been come back to: it is simply there again, and makes no entrance. */
  back: boolean;
};

export type Kept = { screens: KeptScreen[]; on: number; turn: number };

export const NOTHING_KEPT: Kept = { screens: [], on: 0, turn: 0 };

/** Screens alive at most, with the one on screen: the one not seen for longest goes first. (Fewer on a phone with little memory, which would rather close the app.) */
export const KEEP = typeof navigator !== "undefined" && ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 2 ? 5 : 9;

/** A session, and a page that plays or measures as long as it is there, end when they are left: nothing of them goes on out of sight. */
export const ENDS_OUT_OF_SIGHT = /^\/(shorts|qibla)(\/|$)|^\/video-library\/watch\/|^\/quran\/(hifz|tasmee)\/session(\/|$)/;

/**
 * `location` is on screen now. `live` are the places that back or the bottom
 * bar can still lead to (all of them where it is not known).
 */
export function show(
  kept: Kept,
  location: Location,
  live: ReadonlySet<string> | null,
  sortOf: (path: string) => { frame: string; sort: string },
): Kept {
  const { key, pathname } = location;
  const before = kept.screens.find((s) => s.id === kept.on);
  const known = kept.screens.find((s) => s.keys.includes(key));
  // A sheet or a filter with an address of its own (`?juz=3`) is the same screen still.
  const same = known ?? (before?.location.pathname === pathname ? before : undefined);
  const turn = kept.turn + 1;
  const reached = (k: string) => live === null || live.has(k);
  const now: KeptScreen = same
    ? {
        ...same,
        keys: [...same.keys.filter((k) => k !== key && reached(k)), key],
        location,
        turn,
        back: same.back || same !== before,
      }
    : { id: turn, ...sortOf(pathname), keys: [key], location, turn, back: false };

  let screens = kept.screens.filter((s) => {
    if (s.id === now.id) return true;
    // Two of one sort are not kept together: their parts carry the same names.
    return s.sort !== now.sort && s.keys.some(reached) && !ENDS_OUT_OF_SIGHT.test(s.location.pathname);
  });
  screens = same ? screens.map((s) => (s.id === now.id ? now : s)) : [...screens, now];
  while (screens.length > KEEP) {
    const oldest = screens.reduce((a, b) => (b.turn < a.turn ? b : a));
    screens = screens.filter((s) => s !== oldest);
  }
  return { screens, on: now.id, turn };
}
