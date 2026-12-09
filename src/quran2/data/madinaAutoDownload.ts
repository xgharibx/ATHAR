/**
 * The Madina mushaf's page fonts come after the app is installed, not inside
 * it, so the store download stays small (the 604 fonts are about 93 MB).
 *
 * In the phone apps, a few seconds after the app opens, the fonts are fetched
 * in the background and kept on the device, a few at a time:
 *   1. from the page you read last, on to the end of the mushaf;
 *   2. then from the first page up to it.
 * It stops while the app is in the background or offline and carries on from
 * where it stopped when the app is back, or the next time it opens. A page you
 * open before its turn is fetched at once, as always.
 *
 * Off in «التنزيلات» (autoMadinaFonts), and never on a phone that asks apps
 * to save data. The website fetches each page's font as it is read.
 */
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { madinaFontsSaved, saveMadinaFonts } from "./madina";
import { loadQuran2Meta, pageOf } from "./meta";
import { useQ2Store } from "../store";

export const MADINA_PAGES = 604;
/** Wait after the app opens, so its first screens come first. */
const START_AFTER_MS = 4000;
/** A run that could not finish (no connection): tried again this long after. */
const RETRY_AFTER_MS = 90_000;
const MAX_RETRIES = 3;

export type MadinaAutoState = {
  /** Pages whose font is on the device, or null before the first count. */
  saved: number | null;
  /** Fetching now. */
  running: boolean;
};

let state: MadinaAutoState = { saved: null, running: false };
const listeners = new Set<() => void>();
let started = false;
let controller: AbortController | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retries = 0;

function set(next: Partial<MadinaAutoState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

export function madinaAutoState(): MadinaAutoState {
  return state;
}

export function subscribeMadinaAuto(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The background download's progress, for «التنزيلات». */
export function useMadinaAutoDownload(): MadinaAutoState {
  return React.useSyncExternalStore(subscribeMadinaAuto, madinaAutoState, madinaAutoState);
}

/** Every page once: from `start` to the end, then from the first page up to it. */
export function madinaDownloadOrder(start: number): number[] {
  const first = Math.min(MADINA_PAGES, Math.max(1, Math.round(start) || 1));
  const order: number[] = [];
  for (let p = first; p <= MADINA_PAGES; p++) order.push(p);
  for (let p = 1; p < first; p++) order.push(p);
  return order;
}

/** The page you read last (the first page if none). */
async function startPage(): Promise<number> {
  const last = useQ2Store.getState().lastRead;
  if (!last) return 1;
  try {
    return pageOf(await loadQuran2Meta(), last.s, last.a);
  } catch {
    return 1;
  }
}

function allowed(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  if (useQ2Store.getState().prefs.autoMadinaFonts === false) return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !connection?.saveData;
}

async function run(): Promise<void> {
  if (controller || !allowed() || document.visibilityState !== "visible" || navigator.onLine === false) return;
  const saved = await madinaFontsSaved("plain");
  set({ saved });
  if (saved >= MADINA_PAGES) return;
  const ctrl = new AbortController();
  controller = ctrl;
  set({ running: true });
  try {
    const order = madinaDownloadOrder(await startPage());
    const result = await saveMadinaFonts("plain", (done) => set({ saved: done }), ctrl.signal, order);
    set({ saved: result.saved });
    if (!ctrl.signal.aborted && result.saved < MADINA_PAGES && retries < MAX_RETRIES) {
      retries++;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void run(), RETRY_AFTER_MS);
    }
  } finally {
    if (controller === ctrl) controller = null;
    set({ running: false });
  }
}

/** Stop fetching (the app went to the background or offline, or it was switched off). */
export function pauseMadinaAutoDownload(): void {
  controller?.abort();
  controller = null;
  clearTimeout(retryTimer);
}

/** Fetch what is missing now (when switched back on, or after a removal). */
export function resumeMadinaAutoDownload(): void {
  retries = 0;
  void run();
}

/** Once, at app start (main.tsx): wait a moment, then fetch what is missing. */
export function startMadinaAutoDownload(): void {
  if (started || !Capacitor.isNativePlatform()) return;
  started = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resumeMadinaAutoDownload();
    else pauseMadinaAutoDownload();
  });
  window.addEventListener("online", resumeMadinaAutoDownload);
  window.addEventListener("offline", pauseMadinaAutoDownload);
  // Keep what is saved even when the phone runs short of space (where the web view allows it).
  void navigator.storage?.persist?.().catch(() => false);
  setTimeout(() => void run(), START_AFTER_MS);
}
