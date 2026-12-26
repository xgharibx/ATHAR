// @vitest-environment jsdom
/**
 * The recitation carries on by itself, into the next surah in the reader and
 * onto the next page in the mushaf, and the address with it. The real pages, in
 * the app's own keeping of its screens: 1.2.162 took each new address for a new
 * screen, and the recitation fell silent at the end of every surah and page.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { KeptScreens, type Frame } from "@/components/KeptScreens";
import { resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { parseTanzil } from "@/quran2/data/text";
import Q2MushafPage from "@/quran2/pages/MushafPage";
import Q2Reader from "@/quran2/pages/Reader";

const AYAH_MS = 1000;
const lengths = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8")).surahs.map((surah) => surah.ayahs.length);
const file = (s: number) => `https://audio.test/${s}.mp3`;
/** Recitations in which every ayah lasts a second. */
const timing = (s: number) => ({
  chapter_id: s,
  audio_url: file(s),
  duration: lengths[s - 1]! * AYAH_MS,
  verse_timings: Array.from({ length: lengths[s - 1]! }, (_, i) => ({ verse_key: `${s}:${i + 1}`, timestamp_from: i * AYAH_MS, timestamp_to: (i + 1) * AYAH_MS, segments: [[1, i * AYAH_MS, (i + 1) * AYAH_MS]] })),
});
const answer = async (url: string) => {
  if (url.startsWith("https://api.qurancdn.com/")) {
    const chapter = Number(new URL(url).searchParams.get("chapter"));
    return Response.json({ audio_files: chapter ? [timing(chapter)] : lengths.map((_, i) => ({ chapter_id: i + 1, audio_url: file(i + 1) })) });
  }
  if (!url.startsWith("/")) throw new TypeError("Failed to fetch");
  if (url.endsWith(".gz")) return new Response(null, { status: 404 });
  if (existsSync(`public${url}.gz`)) return new Response(new Uint8Array(gunzipSync(readFileSync(`public${url}.gz`))));
  return existsSync(`public${url}`) ? new Response(new Uint8Array(readFileSync(`public${url}`))) : new Response(null, { status: 404 });
};

const players: Player[] = [];
class Player extends EventTarget {
  preload = "";
  currentTime = 0;
  playbackRate = 1;
  volume = 1;
  paused = true;
  private file: string | null = null;
  constructor() {
    super();
    players.push(this);
  }
  get src() { return this.file ?? ""; }
  set src(url: string) { this.file = url; this.currentTime = 0; }
  getAttribute() { return this.file; }
  removeAttribute() { this.file = null; }
  load() {}
  async play() { this.paused = false; this.dispatchEvent(new Event("play")); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event("pause")); } }
}

const FRAMES: Frame[] = [
  {
    id: "reading",
    around: (screens) => screens,
    pages: (
      <>
        <Route path="quran/read/:surah" element={<Q2Reader />} />
        <Route path="quran/page/:page" element={<Q2MushafPage />} />
      </>
    ),
  },
];
const width = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
const height = Object.getOwnPropertyDescriptor(Element.prototype, "clientHeight")!;
let root: Root;
let client: QueryClient;

const open = async (path: string) => {
  window.history.replaceState(null, "", path);
  startAppHistory({ app: true });
  await act(async () => root.render(<QueryClientProvider client={client}><AppRouter><KeptScreens frames={FRAMES} /></AppRouter></QueryClientProvider>));
};
const soon = (what: () => void) => act(async () => void (await vi.waitFor(what, { timeout: 8000, interval: 20 })));
const playing = () => players.filter((p) => !p.paused).map((p) => p.src);
const press = async (label: RegExp) => {
  const button = () => [...document.querySelectorAll("button")].find((b) => label.test(b.getAttribute("aria-label") ?? "") && !b.disabled);
  await soon(() => expect(button()).toBeTruthy());
  await act(async () => button()!.click());
};

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("fetch", vi.fn(answer));
  vi.stubGlobal("Audio", Player);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = () => undefined;
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => 390 });
  Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get: () => 780 });
  players.length = 0;
  resetAppHistoryForTests();
  client = new QueryClient();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  document.body.replaceChildren();
  Object.defineProperty(Element.prototype, "clientWidth", width);
  Object.defineProperty(Element.prototype, "clientHeight", height);
  vi.unstubAllGlobals();
  resetAppHistoryForTests();
});

it("into the next surah, in the reader", async () => {
  await open("/quran/read/112");
  await press(/^(استمع|شغّل|تشغيل)/);
  await soon(() => expect(playing()).toEqual([file(112)]));
  const [player] = players;
  await act(async () => void player!.dispatchEvent(new Event("ended")));
  await soon(() => expect(window.location.pathname).toBe("/quran/read/113"));
  await soon(() => expect(document.body.textContent).toContain("ٱلْفَلَقِ"));
  // The same player, and it has not stopped.
  expect([players.length, playing()]).toEqual([1, [file(113)]]);
}, 20_000);

it("onto the next page, in the mushaf", async () => {
  await open("/quran/page/50");
  await press(/^(استمع|شغّل|تشغيل)/);
  await soon(() => expect(playing()).toEqual([file(3)]));
  const [player] = players;
  // Page 51 begins with 3:10.
  await act(async () => {
    for (const ms of [8.5, 9.5]) {
      player!.currentTime = ms;
      player!.dispatchEvent(new Event("timeupdate"));
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await soon(() => expect(window.location.pathname).toBe("/quran/page/51"));
  await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
  expect([players.length, playing(), player!.currentTime]).toEqual([1, [file(3)], 9.5]);
}, 20_000);
