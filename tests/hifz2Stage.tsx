/** A stage for the pages of «الحفظ والتسميع» in jsdom: the app's own data from the disk, the pages under a router, and hands to press with. The ear and the voice are mocked by the tests themselves. */
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { getHeld, getProgress, keepBrought, keepDay, keepProgress, release, removeSitting, sittingsBetween } from "@/hifz2/db";
import type { QuranSounds } from "@/hifz2/ear/quran";
import ArdaPage from "@/hifz2/pages/Arda";
import ForkPage from "@/hifz2/pages/Fork";
import ForksPage from "@/hifz2/pages/Forks";
import HeldPage from "@/hifz2/pages/Held";
import Home from "@/hifz2/pages/Home";
import LessonPage from "@/hifz2/pages/Lesson";
import LightPage from "@/hifz2/pages/Light";
import MinePage from "@/hifz2/pages/Mine";
import OwnPage from "@/hifz2/pages/OwnPage";
import PersonPage from "@/hifz2/pages/Person";
import PlanPage from "@/hifz2/pages/Plan";
import PocketPage from "@/hifz2/pages/Pocket";
import PrayPage from "@/hifz2/pages/Pray";
import RaddPage from "@/hifz2/pages/Radd";
import RecordPage from "@/hifz2/pages/Record";
import { resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { goBack } from "@/lib/backStack";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** What jsdom has not: files from the disk for the app's addresses, and no connection for the rest. */
export function setUp(): void {
  globalThis.Blob = NodeBlob as unknown as typeof Blob;
  globalThis.File = NodeFile as unknown as typeof File;
  vi.stubGlobal("fetch", async (url: string) => {
    if (/^https?:/.test(url)) throw new Error("no connection");
    return new Response(new Uint8Array(readFileSync(`public${url}`)));
  });
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
}

/** The app opened on this address: the screen above it and the home lie beneath, as on a phone. */
export function openedAt(at: string): void {
  resetAppHistoryForTests();
  window.history.replaceState(null, "", at);
  startAppHistory({ app: true });
}

/** Nothing held, nothing recited, no day made. */
export async function clear(q: QuranSounds): Promise<void> {
  for (const p of await getProgress()) await keepProgress({ ...p, done: 0, day: -9, through: false });
  for (const r of await sittingsBetween(0, Infinity)) await removeSitting(q, r);
  await release((await getHeld()).map((h) => h.id));
  await keepBrought([], [], { pages: {}, at: 0 });
  await keepDay({ day: -9, wird: { near: [], cycle: [], weak: [], fresh: null, time: { near: 0, cycle: 0, weak: 0, fresh: 0 }, days: 7, since: -9, round: 7, lightened: false, over: null }, wish: "", held: 0 });
}

export class Stage {
  where = "";
  /** Another page over this one, as the app lays it (src/components/KeptScreens.tsx): it waits unseen, and what it runs is stopped. */
  cover: (on: boolean) => Promise<void> = async () => undefined;
  go: (to: string) => Promise<void> = async () => undefined;
  private box = document.createElement("div");
  private root: Root;
  constructor() {
    document.body.append(this.box);
    this.root = createRoot(this.box);
  }
  open = async (at: string): Promise<void> => {
    const stage = this;
    function Where() {
      const l = useLocation();
      const n = useNavigate();
      React.useEffect(() => {
        stage.go = (to) => act(async () => void n(to));
        stage.where = l.pathname + l.search;
      });
      return null;
    }
    function Beneath({ children }: { children: React.ReactNode }) {
      const [covered, setCovered] = React.useState(false);
      stage.cover = async (on) => {
        await act(async () => setCovered(on));
        await stage.wait(40);
      };
      return <React.Activity mode={covered ? "hidden" : "visible"}>{children}</React.Activity>;
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    openedAt(at);
    await act(async () =>
      this.root.render(
        <QueryClientProvider client={client}>
          <AppRouter>
            <div className="q2">
              <Beneath><Routes>
                <Route path="quran/hifz" element={<Home />} />
                <Route path="quran/hifz/lesson" element={<LessonPage />} />
                <Route path="quran/hifz/pocket" element={<PocketPage />} />
                <Route path="quran/hifz/held" element={<HeldPage />} />
                <Route path="quran/hifz/plan" element={<PlanPage />} />
                <Route path="quran/hifz/light" element={<LightPage />} />
                <Route path="quran/hifz/pray" element={<PrayPage />} />
                <Route path="quran/hifz/arda" element={<ArdaPage />} />
                <Route path="quran/hifz/forks" element={<ForksPage />} />
                <Route path="quran/hifz/fork" element={<ForkPage />} />
                <Route path="quran/hifz/record/:at" element={<RecordPage />} />
                <Route path="quran/hifz/mine" element={<MinePage />} />
                <Route path="quran/hifz/mine/:page" element={<OwnPage />} />
                <Route path="quran/hifz/radd" element={<RaddPage />} />
                <Route path="quran/hifz/person" element={<PersonPage />} />
                <Route path="*" element={<p>elsewhere</p>} />
              </Routes></Beneath>
            </div>
            <Where />
          </AppRouter>
        </QueryClientProvider>,
      ),
    );
  };
  /** The phone's own back button. */
  back = async (): Promise<void> => {
    await act(async () => void goBack());
    await this.wait();
  };
  /** The browser's own: it has gone a step before the app is asked. */
  browserBack = async (): Promise<void> => {
    await act(async () => window.history.back());
    await this.wait(80);
  };
  /** Away and back: the page is made anew. */
  again = async (to: string): Promise<void> => {
    await this.go("/quran");
    await this.go(to);
  };
  close = async (): Promise<void> => {
    await act(async () => this.root.unmount());
    this.box.remove();
    await this.wait(20);
  };
  /** The visit ends, and another begins. */
  reopen = async (at: string): Promise<void> => {
    await act(async () => this.root.unmount());
    this.root = createRoot(this.box);
    await this.open(at);
  };
  wait = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  until = async (is: () => unknown, what = is.toString()): Promise<void> => {
    for (let i = 0; i < 300 && !is(); i++) await this.wait(10);
    if (!is()) throw new Error(`it never came: ${what} | ${this.where} | ${document.body.textContent?.slice(0, 900)}`);
  };
  button = (name: string) => [...document.querySelectorAll("button")].find((b) => `${b.getAttribute("aria-label") ?? ""} ${b.textContent}`.replace(/\u00a0/g, " ").includes(name));
  press = async (name: string): Promise<void> => {
    await this.until(() => this.button(name), `the button «${name}»`);
    await act(async () => this.button(name)!.click());
    await this.wait();
  };
  text = (sel: string) => document.querySelector(sel)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  all = (sel: string) => [...document.querySelectorAll(sel)].map((r) => r.textContent!.replace(/\s+/g, " ").trim());
  /** The slider with this name, moved by the keyboard as a screen reader's user does. */
  slide = async (name: string, key: "Home" | "End"): Promise<void> => {
    const thumb = [...document.querySelectorAll<HTMLElement>('[role="slider"]')].find((x) => x.getAttribute("aria-label")?.startsWith(name))!;
    await act(async () => void thumb.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
    await this.wait();
  };
}
