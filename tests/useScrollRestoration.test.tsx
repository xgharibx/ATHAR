// @vitest-environment jsdom
/** Where a page stands when it opens: at its top the first time, and where it was left on the way back. */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { useScrollPlace } from "@/hooks/useScrollRestoration";
import { resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { goBack } from "@/lib/backStack";

let host: HTMLDivElement;
let root: Root;
let scrollY = 0;
/** The page's height, on a screen 800 high. */
let height = 3000;
let navigate: ReturnType<typeof useNavigate>;

function Screen() {
  const { pathname } = useLocation();
  navigate = useNavigate();
  useScrollPlace();
  return <main>{pathname}</main>;
}

const start = (path: string) => {
  resetAppHistoryForTests();
  window.history.replaceState(null, "", path);
  startAppHistory({ app: true });
  act(() => root.render(<AppRouter><Screen /></AppRouter>));
};
const go = (to: string, options?: { replace: boolean }) => act(async () => { await navigate(to, options); });
const back = () => act(async () => {
  const before = window.history.state as unknown;
  goBack();
  await vi.waitFor(() => expect(window.history.state).not.toEqual(before));
});

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.sessionStorage.clear();
  scrollY = 0;
  height = 3000;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
  // As a browser does it: never past the end of the page.
  Object.defineProperty(window, "scrollTo", { configurable: true, value: ({ top }: { top: number }) => { scrollY = Math.min(top, Math.max(0, height - 800)); } });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  resetAppHistoryForTests();
});

describe("where a page stands", () => {
  it("a page opened anew starts at its top, after a scrolled one too", async () => {
    start("/c/morning");
    scrollY = 720;
    await go("/c/evening");
    expect(host.textContent).toBe("/c/evening");
    expect(scrollY).toBe(0);
    // Its neighbour takes its place, and starts at its top as well.
    scrollY = 720;
    await go("/c/sleep", { replace: true });
    expect(scrollY).toBe(0);
  });

  it("going back finds each page where it was left", async () => {
    start("/");
    scrollY = 1200;
    await go("/hadith");
    scrollY = 700;
    await go("/hadith/bukhari");
    scrollY = 90;
    await back();
    expect([host.textContent, scrollY]).toEqual(["/hadith", 700]);
    await back();
    expect([host.textContent, scrollY]).toEqual(["/", 1200]);
    // Opened again, not gone back to: its top.
    await go("/hadith");
    expect(scrollY).toBe(0);
  });

  it("finds it after a reload as well", async () => {
    start("/");
    scrollY = 1200;
    await go("/hadith");
    scrollY = 640;
    window.dispatchEvent(new Event("pagehide"));
    // The page is loaded again: its memory is new, the browser's history is not.
    act(() => root.unmount());
    resetAppHistoryForTests();
    startAppHistory({ app: true });
    scrollY = 0;
    root = createRoot(host);
    act(() => root.render(<AppRouter><Screen /></AppRouter>));
    expect(scrollY).toBe(640);
    await back();
    expect(scrollY).toBe(1200);
  });

  it("remembers the page beneath however often the one above changes its own address", async () => {
    start("/");
    scrollY = 1200;
    await go("/quran/search");
    for (let i = 0; i < 80; i++) await go(`/quran/search?q=${i}`, { replace: true });
    await back();
    expect(scrollY).toBe(1200);
  });

  it("waits for a page that is still growing, and lets go at a touch", async () => {
    start("/");
    scrollY = 1200;
    await go("/asma");
    height = 900;
    await back();
    expect(scrollY).toBe(100);
    height = 3000;
    await act(async () => { await vi.waitFor(() => expect(scrollY).toBe(1200)); });
    scrollY = 0;
    window.dispatchEvent(new Event("touchstart"));
    await act(async () => { await new Promise((done) => setTimeout(done, 80)); });
    expect(scrollY).toBe(0);
  });

  it("leaves the first screen and a page that only changes its own address where they are", async () => {
    const spy = vi.fn();
    Object.defineProperty(window, "scrollTo", { configurable: true, value: spy });
    start("/hadith");
    await go("/hadith?tab=search", { replace: true });
    expect(spy).not.toHaveBeenCalled();
  });

  it("ignores a memory it cannot read", async () => {
    for (const broken of ["720junk", "{}", '[["default",{"y":"720"}],[3,{"y":4}],["default",null],null]']) {
      act(() => root.unmount());
      root = createRoot(host);
      window.sessionStorage.setItem("athar_left_v1", broken);
      start("/c/evening");
      expect(scrollY).toBe(0);
    }
  });
});
