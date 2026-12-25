/**
 * What was open when the app went out of sight. A phone that needs the memory
 * closes an app in the background without a word; opened again within half an
 * hour, Athar shows the same page at the same words, with what lay beneath it
 * and in the other places of the bottom bar. After that it is a new visit, and
 * starts at the home. (Whether it was the phone that closed it is for the phone
 * to say: AtharActivity, AppDelegate. Closed by the person, it starts anew.)
 */
import type { Layer, Left } from "@/lib/appHistory";
import { APP_VERSION } from "@/lib/appVersion";
import { ENDS_OUT_OF_SIGHT } from "@/lib/keptScreens";

const KEY = "athar_open_v1";
export const REOPEN_MS = 30 * 60 * 1000;

export type Open = { screens: Layer[]; tabs: Array<[string, Layer[]]>; left: Array<[string, Left]> };

/** (A session that ended with the app is not opened again: what lay beneath it is.) */
const lasting = (screens: Layer[]) => screens.filter((s) => !ENDS_OUT_OF_SIGHT.test(s.path));

export function rememberOpen({ screens, tabs, leftAt }: { screens: Layer[]; tabs: Array<[string, Layer[]]>; leftAt: (key: string) => Left | undefined }): void {
  const kept = lasting(screens);
  const others = tabs.map(([tab, list]): [string, Layer[]] => [tab, lasting(list)]).filter(([, list]) => list.length > 0);
  try {
    const left = [...kept, ...others.flatMap(([, list]) => list)].flatMap(({ key }): Array<[string, Left]> => {
      const at = leftAt(key);
      return at ? [[key, at]] : [];
    });
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), of: APP_VERSION, screens: kept, tabs: others, left }));
  } catch {
    // Storage unavailable: it opens at the home.
  }
}

const isLayer = (s: Partial<Layer> | null): s is Layer => typeof s?.path === "string" && s.path.startsWith("/") && typeof s.key === "string";

/** What was open, if that was a moment ago. Asked once: a page that brings the app down is not opened again by it. */
export function takeLastOpen(): Open | null {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === null) return null;
    localStorage.removeItem(KEY);
    const { at, of, screens, tabs, left } = JSON.parse(saved) as Partial<Open & { at: number; of: string }>;
    if (of !== APP_VERSION || typeof at !== "number" || Date.now() - at > REOPEN_MS || at > Date.now() + 60_000) return null;
    if (!Array.isArray(screens) || !screens.length || !screens.every(isLayer) || screens[0]!.path !== "/") return null;
    return {
      screens,
      tabs: Array.isArray(tabs) ? tabs.filter(([tab, list]) => typeof tab === "string" && Array.isArray(list) && list.length > 0 && list.every(isLayer)) : [],
      left: Array.isArray(left) ? left.filter(([key, l]) => typeof key === "string" && Number.isFinite(l?.y)) : [],
    };
  } catch {
    return null;
  }
}
