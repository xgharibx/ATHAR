// @vitest-environment jsdom
/** Where a page stands when it opens: at its top the first time, and where it was left on the way back. */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { DhikrScrollChrome } from "@/components/dhikr/DhikrScrollChrome";
import { FloatingNav } from "@/components/layout/FloatingNav";
import { useCompactTitle } from "@/components/layout/useCompactTitle";
import { useHideOnScroll } from "@/hooks/useHideOnScroll";
import { onPut, useAlongScroll, useScrollPlace, wasPut } from "@/hooks/useScrollRestoration";
import { resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { goBack } from "@/lib/backStack";

let host: HTMLDivElement;
let root: Root;
let scrollY = 0;
/** The page's height, on a screen 800 high. */
let height = 3000;
let navigate: ReturnType<typeof useNavigate>;
/** What the app draws around its pages. */
let around: React.ReactNode = null;

function Screen() {
  const { pathname } = useLocation();
  navigate = useNavigate();
  useScrollPlace();
  return <>{around}<main>{pathname}</main></>;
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
  around = null;
  scrollY = 0;
  height = 3000;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
  // As a browser does it: never past the end of the page.
  Object.defineProperty(window, "scrollTo", { configurable: true, value: ({ top }: { top: number }) => { scrollY = Math.min(top, Math.max(0, height - 800)); } });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
  host.remove();
  resetAppHistoryForTests();
  vi.unstubAllGlobals();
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

  it.each([["finds it however late the page comes", false], ["but not once a finger was there", true]])("%s", async (_, finger) => {
    const watching = new Set<() => void>();
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly tell: () => void) {}
      observe() { watching.add(this.tell); }
      disconnect() { watching.delete(this.tell); }
    });
    start("/");
    scrollY = 1200;
    await go("/asma");
    height = 800;
    vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
    const moves = vi.fn();
    const stop = onPut(moves);
    await back();
    vi.advanceTimersByTime(5000);
    // Nothing there yet; it is no longer looked for in every frame, and the bars were told once, not each time.
    expect([scrollY, vi.getTimerCount(), moves.mock.calls.length]).toEqual([0, 0, 1]);
    stop();
    if (finger) window.dispatchEvent(new Event("touchstart"));
    height = 3000;
    for (const tell of [...watching]) tell();
    expect(scrollY).toBe(finger ? 0 : 1200);
    vi.advanceTimersByTime(1000);
    expect(watching.size).toBe(0);
  });

  it("stands at its top too while the page above still glides, and a new page goes where it wants", async () => {
    start("/search");
    await go("/c/evening");
    vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
    await back();
    scrollY = 14;
    vi.advanceTimersByTime(50);
    expect(scrollY).toBe(0);
    vi.advanceTimersByTime(1000);
    await go("/settings");
    scrollY = 640;
    vi.advanceTimersByTime(1000);
    expect(scrollY).toBe(640);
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

// jsdom sends no scroll event by itself: what is right here is right before the page is drawn.
describe("the bars over a page that is put in its place", () => {
  const scroll = (y: number) => act(async () => {
    scrollY = y;
    window.dispatchEvent(new Event("scroll"));
    await new Promise((done) => setTimeout(done, 40));
  });

  it("are as they should be there at once, on the way on and on the way back", async () => {
    const drawn: string[] = [];
    function Bar() {
      const [past, setPast] = React.useState(false);
      const bar = React.useRef<HTMLElement>(null);
      useAlongScroll(React.useCallback(() => {
        setPast(window.scrollY > 8);
        drawn.push(`${window.scrollY}${bar.current!.hasAttribute("data-put") ? " at once" : ""}`);
      }, []));
      return <header ref={bar} data-app-topbar="" className={past ? "is-scrolled" : ""} />;
    }
    around = <Bar />;
    start("/");
    const bar = () => host.querySelector("[data-app-topbar]")!;
    await scroll(1200);
    expect(bar().className).toBe("is-scrolled");
    drawn.length = 0;
    await go("/hadith");
    expect(bar().className).toBe("");
    await back();
    expect(bar().className).toBe("is-scrolled");
    expect(drawn).toEqual(["0 at once", "1200 at once"]);
    // From then on they move with the person's scrolling, softly.
    await vi.waitFor(() => expect(bar().hasAttribute("data-put")).toBe(false));
  });

  it("do not take that for scrolling: the bar at the foot stays", async () => {
    Element.prototype.scrollIntoView ??= () => undefined;
    let away = false;
    function Foot() {
      away = useHideOnScroll();
      return <FloatingNav />;
    }
    around = <Foot />;
    start("/");
    const classic = () => host.querySelector(".floating-nav-row")!.getAttribute("aria-hidden");
    const atOnce: boolean[] = [];
    const stop = onPut(() => atOnce.push(host.querySelector(".floating-nav-row")!.hasAttribute("data-put")));
    await scroll(900);
    expect([away, classic()]).toEqual([true, "true"]);
    // There as the page is drawn, before any scroll event. It comes in softly over a page that is opened, and is simply there over one that is come back to.
    await go("/sources");
    expect([away, classic()]).toEqual([false, null]);
    await back();
    await scroll(900);
    expect([away, classic()]).toEqual([false, null]);
    expect(atOnce).toEqual([false, true]);
    stop();
    // A finger on the glass: now it is a person who scrolls.
    expect(wasPut(900)).toBe(true);
    window.dispatchEvent(new Event("touchstart"));
    expect(wasPut(900)).toBe(false);
    await scroll(1100);
    expect([away, classic()]).toEqual([true, "true"]);
  });

  it("have the page's title in the classic design", async () => {
    function Bar() {
      const { pathname } = useLocation();
      const { text, put } = useCompactTitle(pathname, React.useRef(null));
      return (
        <>
          <output>{`${text} ${put}`}</output>
          <div className="screen"><h1 ref={(h1) => { if (h1) h1.getBoundingClientRect = () => ({ bottom: 200 - scrollY, height: 40 }) as DOMRect; }}>{pathname === "/" ? "أثر" : `باب ${pathname}`}</h1></div>
        </>
      );
    }
    around = <Bar />;
    start("/hadith");
    const title = () => host.querySelector("output")!.textContent;
    scrollY = 640;
    await go("/hadith/bukhari");
    expect(title()).toBe("null true");
    await back();
    expect(title()).toBe("باب /hadith true");
    // The home keeps the design switch.
    scrollY = 640;
    await go("/");
    scrollY = 640;
    await go("/sources");
    await back();
    expect([scrollY, title()]).toEqual([640, "null true"]);
  });

  it("the adhkar's progress is there too, and the app's bar aside", async () => {
    const header = { current: Object.assign(document.createElement("div"), { getBoundingClientRect: () => ({ bottom: 300 - scrollY }) as DOMRect }) };
    function Adhkar() {
      const { pathname } = useLocation();
      return (
        <React.Activity mode={pathname === "/c/morning" ? "visible" : "hidden"}>
          <DhikrScrollChrome headerRef={header} title="أذكار الصباح" icon="☀" accent="#c8a24a" percent={40} onBackToTop={() => undefined} />
        </React.Activity>
      );
    }
    around = <Adhkar />;
    start("/c/morning");
    const seen = () => [document.querySelector('[data-testid="dhikr-progress-pill"]')!.classList.contains("is-shown"), document.body.classList.contains("dhikr-scrolled")];
    await scroll(900);
    // It moves: the pill waits until it is still.
    expect(seen()).toEqual([false, true]);
    await act(async () => { await new Promise((done) => setTimeout(done, 450)); });
    expect(seen()).toEqual([true, true]);
    await go("/sources");
    expect(document.body.classList.contains("dhikr-scrolled")).toBe(false);
    await back();
    expect(seen()).toEqual([true, true]);
    await scroll(900);
    expect(seen()).toEqual([true, true]);
  });
});
