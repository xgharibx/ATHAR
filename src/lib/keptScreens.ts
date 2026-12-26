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
export const ENDS_OUT_OF_SIGHT = /^\/(shorts|qibla)(\/|$)|^\/video-library\/watch\/|^\/quran\/tajweed\/session(\/|$)|^\/quran\/hifz\/(recite|pocket|lesson)(\/|$)/;

/**
 * The reader and the mushaf go on by themselves: under the finger, and with the
 * recitation, which carries on into the next surah and onto the next page. With
 * another number in its address it is the same screen still, and plays on.
 */
const GOES_ON = /^\/quran\/(read|page)(?=\/|$)/;
const goesOn = (from: string, to: string): boolean => {
  const what = GOES_ON.exec(from)?.[1];
  return what !== undefined && what === GOES_ON.exec(to)?.[1];
};

/** Which wait for the person: those that back or the bottom bar can still lead to. */
function waits(s: KeptScreen, now: KeptScreen, live: ReadonlySet<string> | null): boolean {
  // Two of one sort are not kept together: their parts carry the same names.
  return s.id !== now.id && s.sort !== now.sort && !ENDS_OUT_OF_SIGHT.test(s.location.pathname) && (live === null || s.keys.some((k) => live.has(k)));
}

/**
 * `location` is on screen now. `live` are the places that back or the bottom
 * bar can still lead to (all of them where it is not known).
 *
 * `inPlace`: it has taken the place of the one before it, and does not lie on
 * top. `seen`: the one that is left is seen leaving (screenMotion.ts). It may be
 * one that does not wait: `tidy` takes it away once it has left.
 */
export function show(
  kept: Kept,
  location: Location,
  live: ReadonlySet<string> | null,
  kindOf: (path: string) => { frame: string; sort: string },
  { inPlace = false, seen = false }: { inPlace?: boolean; seen?: boolean } = {},
): Kept {
  const { key, pathname } = location;
  const before = kept.screens.find((s) => s.id === kept.on);
  const known = kept.screens.find((s) => s.keys.includes(key));
  // A sheet or a filter with an address of its own (`?juz=3`) is the same screen still.
  const stays = before !== undefined && (before.location.pathname === pathname || (inPlace && goesOn(before.location.pathname, pathname)));
  const same = known ?? (stays ? before : undefined);
  const turn = kept.turn + 1;
  const { frame, sort } = kindOf(pathname);
  const now: KeptScreen = same
    ? {
        ...same,
        frame,
        sort,
        keys: [...same.keys.filter((k) => k !== key && (live === null || live.has(k))), key],
        location,
        turn,
        back: same.back || same !== before,
      }
    : { id: turn, frame, sort, keys: [key], location, turn, back: false };

  const waiting = kept.screens.filter((s) => waits(s, now, live)).sort((a, b) => b.turn - a.turn).slice(0, KEEP - 1);
  const stay = kept.screens.filter((s) => s.id === now.id || waiting.includes(s) || (seen && s === before));
  return { screens: same ? stay.map((s) => (s.id === now.id ? now : s)) : [...stay, now], on: now.id, turn };
}

/** The one that was left has gone: only those that wait remain beneath the one on screen. */
export function tidy(kept: Kept, live: ReadonlySet<string> | null): Kept {
  const now = kept.screens.find((s) => s.id === kept.on);
  if (!now) return kept;
  const screens = kept.screens.filter((s) => s === now || waits(s, now, live));
  return screens.length === kept.screens.length ? kept : { ...kept, screens };
}
