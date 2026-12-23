// @vitest-environment jsdom
/**
 * The connection drops while the app is open, and then a printed page never
 * opened before is opened. Everything it needs is on the phone, so it opens.
 * Until 1.2.152 the whole Quran section waited for the internet here (the query
 * library holds new reads back while the phone is offline).
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Q2MushafPage from "@/quran2/pages/MushafPage";
import { parseTanzil } from "@/quran2/data/text";
import { useQ2Timing } from "@/quran2/hooks";

/** The files as the Android app has them (its build unpacks every .gz), and no connection for anything else. */
const inTheApp = async (url: string) => {
  if (!url.startsWith("/")) throw new TypeError("Failed to fetch");
  if (url.endsWith(".gz")) return new Response(null, { status: 404 });
  if (existsSync(`public${url}.gz`)) return new Response(new Uint8Array(gunzipSync(readFileSync(`public${url}.gz`))));
  return existsSync(`public${url}`) ? new Response(new Uint8Array(readFileSync(`public${url}`))) : new Response(null, { status: 404 });
};

/** A phone held upright, 390 by 780: the page measures itself before it draws. */
class Observer {
  observe() {}
  disconnect() {}
}
const width = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
const height = Object.getOwnPropertyDescriptor(Element.prototype, "clientHeight")!;

let root: Root;
let box: HTMLDivElement;
let client: QueryClient;
const show = (page: React.ReactNode) => act(async () => root.render(<QueryClientProvider client={client}>{page}</QueryClientProvider>));

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("fetch", vi.fn(inTheApp));
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => 390 });
  Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get: () => 780 });
  onlineManager.setOnline(false);
  client = new QueryClient();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  client.clear();
  box.remove();
  onlineManager.setOnline(true);
  Object.defineProperty(Element.prototype, "clientWidth", width);
  Object.defineProperty(Element.prototype, "clientHeight", height);
  vi.unstubAllGlobals();
});

describe("the Quran with no connection", () => {
  it("opens a printed page never opened before; without its font too, its words stand on their lines", async () => {
    await show(
      <MemoryRouter initialEntries={["/quran/page/300"]}>
        <Routes>
          <Route path="/quran/page/:page" element={<Q2MushafPage />} />
        </Routes>
      </MemoryRouter>,
    );
    // Its font is asked for twice before it is given up (a second apart).
    const page300 = () => box.querySelector('[aria-label="الصفحة 300 من مصحف المدينة"]');
    await vi.waitFor(() => act(async () => expect(page300()).not.toBeNull()), { timeout: 5000 });
    // Al-Kahf 54–61: every word of its first and last ayah is on it.
    const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
    for (const a of [54, 61]) for (const w of text.surahs[17]!.ayahs[a - 1]!.words) expect(page300()!.textContent).toContain(w.text);
    expect(box.textContent).not.toContain("تعذّر");
  }, 10_000);

  it("says when something is not on the phone, and reads it again when the connection is back", async () => {
    const seen: string[] = [];
    function Probe() {
      const q = useQ2Timing(7, 112);
      seen.push(q.isError ? "not here" : q.data ? `${q.data.verses.length} ayahs` : "reading");
      return null;
    }
    await show(<Probe />);
    await vi.waitFor(() => act(async () => expect(seen.at(-1)).toBe("not here")), { timeout: 4000 });

    const file = { audio_url: "https://example.test/112.mp3", duration: 1, verse_timings: [{ verse_key: "112:1", timestamp_from: 0, timestamp_to: 1, segments: [] }] };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ audio_files: [file] }))));
    await act(async () => onlineManager.setOnline(true));
    await vi.waitFor(() => act(async () => expect(seen.at(-1)).toBe("1 ayahs")), { timeout: 4000 });
  }, 10_000);
});
