/**
 * The app's frames and the screens in them, as App.tsx lays them out: which
 * route an address is of, and the code its screen needs. That code is fetched
 * before the screen is shown (src/components/AppRouter.tsx), so the one on the
 * glass stays until the next can be drawn whole.
 */
import * as React from "react";
import { createRoutesFromElements, matchRoutes } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { prefetchWhenIdle } from "@/lib/prefetch";

/** Something that comes in a file of its own (lazyWithPreload). */
export type Fetched = { preload: () => Promise<unknown>; loaded: () => boolean };
/** One of the app's frames: what stays round its screens (the bars), the routes of the screens in it, and the frame's own code. */
export type Frame = { id: string; around: (screens: React.ReactNode) => React.ReactNode; pages: React.ReactNode; code?: readonly Fetched[] };
/** The frame a screen is drawn in, the route it is of, and what it has to be fetched with. */
export type ScreenKind = { frame: string; sort: string; code: readonly Fetched[] };

/** What the elements of a route are fetched with, however deep they lie in it. */
function fetchedIn(node: React.ReactNode): Fetched[] {
  if (Array.isArray(node)) return node.flatMap(fetchedIn);
  if (!React.isValidElement<{ children?: React.ReactNode }>(node)) return [];
  const { preload, loaded } = node.type as Partial<Fetched>;
  return [...(preload && loaded ? [{ preload, loaded }] : []), ...fetchedIn(node.props.children)];
}

export function screenFinder(frames: readonly Frame[]): (path: string) => ScreenKind {
  const tables = frames.map(({ id, pages, code = [] }) => ({ id, code, routes: createRoutesFromElements(pages) }));
  return (path) => {
    for (const { id, code, routes } of tables) {
      const found = matchRoutes(routes, path);
      if (!found) continue;
      return {
        frame: id,
        sort: `${id}:${found.map((m) => m.route.path ?? "").join("/")}`,
        code: [...code, ...found.flatMap((m) => fetchedIn(m.route.element))],
      };
    }
    return { frame: frames.at(-1)!.id, sort: path, code: [] };
  };
}

let find: ((path: string) => ScreenKind) | null = null;
/** App.tsx gives its frames, before anything is drawn. */
export function knowFrames(frames: readonly Frame[]): void {
  find = screenFinder(frames);
}

/** Whether the screen at `path` can be drawn at once. */
export const screenIsHere = (path: string): boolean => (find?.(path).code ?? []).every((c) => c.loaded());

/** Fetches what the screen at `path` needs. (What fails is asked for again by the screen itself, which says so.) */
export async function fetchScreen(path: string): Promise<void> {
  await Promise.allSettled((find?.(path).code ?? []).map((c) => c.preload()));
}

/**
 * What is opened most from anywhere: fetched while the phone has nothing else to
 * do, so that the first tap finds it here. Each is small, and starts in a few
 * milliseconds. («اسأل أثر» and «الإعجاز» are not: they come with the touch.)
 */
const SOON = [
  "/quran", "/prayer-times", "/sebha", "/explore", "/c/morning", "/quran/read/1", "/quran/index", "/settings", "/search",
  "/hadith", "/hadith/bukhari", "/library", "/listen", "/quran/search", "/quran/page/1", "/quran/tafsir", "/quran/hifz", "/duas", "/asma", "/reminders",
];

/** Fetches ahead, one after the other: what lies `beneath` the screen (back leads there), then what is opened most. Returns how to stop. */
export function fetchAhead(beneath: readonly string[]): () => void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
  // (In the phone apps it is all on the phone.)
  const sparing = !Capacitor.isNativePlatform() && (connection?.saveData === true || /2g|3g/.test(connection?.effectiveType ?? ""));
  const paths = [...[...beneath].reverse(), ...(sparing ? [] : SOON)].filter((path) => path.startsWith("/"));
  let stop = () => {};
  const next = () => {
    const path = paths.find((p) => !screenIsHere(p.split(/[?#]/, 1)[0]!));
    if (!path) return;
    paths.splice(0, paths.indexOf(path) + 1);
    stop = prefetchWhenIdle(() => fetchScreen(path.split(/[?#]/, 1)[0]!).then(next), 8000);
  };
  next();
  return () => {
    paths.length = 0;
    stop();
  };
}
