/**
 * Into a recitation from another page of the app: from an ayah that is being read, or from the Quran's home.
 * Straight to it; or by the first page of «الحفظ والتسميع», when something has to be read or brought first.
 */
import type { NavigateFunction } from "react-router-dom";
import { earInstalled } from "./ear/install";
import { getSettings, type Way } from "./settings";
import { allowSound } from "./voice";

const HOME = "/quran/hifz";
/** Its first page, on the way to this address. */
export const byHome = (address: string): string => `${HOME}?go=${encodeURIComponent(address)}`;
/** Where such a visit was going; null for anything that is not one of its own pages. */
export function readGo(search: string): string | null {
  const to = new URLSearchParams(search).get("go");
  return to && /^\/quran\/hifz\/(recite|pocket|lesson)([?/]|$)/.test(to) ? to : null;
}

/** How they recite when a page is before them anyway: aloud, or in their mind if that is their way. */
export const wayHere = (): Way => (getSettings().way === "silent" ? "silent" : "front");

/** From a touch, so that the page may make sound later. */
export function enter(navigate: NavigateFunction, address: string): void {
  allowSound();
  void earInstalled()
    .catch(() => true)
    .then((here) => navigate(getSettings().noticed && here ? address : byHome(address)));
}
