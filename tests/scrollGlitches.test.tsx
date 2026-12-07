// @vitest-environment jsdom
/**
 * The black flash while scrolling the adhkar list in «أفق», and what caused it:
 * the list re-rendering every card at the start and end of each fling, costly
 * star dust drawn over every card, frosted bars faded (which the iPhone draws
 * black for a moment), the swipe hint shown on every card at once, and a
 * near-black (iPhone) or green (Android) colour behind the page.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const plugin = { setCanvasColor: vi.fn(async () => undefined) };
let native = true;
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => native,
    isPluginAvailable: () => native,
    getPlatform: () => (native ? "ios" : "web"),
  },
  registerPlugin: () => plugin,
  SystemBars: { setStyle: async () => undefined },
  SystemBarsStyle: { Dark: "DARK", Light: "LIGHT" },
}));

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
/** The declarations of the first rule whose selector list is exactly `selector`. */
function rule(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  return css.slice(at, css.indexOf("}", at));
}

describe("the scroll state lives outside the list", () => {
  let host: HTMLDivElement;
  let root: Root;
  let headerBottom = 300;

  beforeEach(() => {
    vi.useFakeTimers();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    headerBottom = 300;
    Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: 0 });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  async function mount(onRender: () => void) {
    const { DhikrScrollChrome } = await import("@/components/dhikr/DhikrScrollChrome");
    function Harness() {
      const ref = React.useRef<HTMLDivElement>(null);
      onRender();
      React.useLayoutEffect(() => {
        if (ref.current) ref.current.getBoundingClientRect = () => ({ bottom: headerBottom } as DOMRect);
      });
      return (
        <>
          <div ref={ref} />
          <DhikrScrollChrome headerRef={ref} title="أذكار الصباح" icon="☀" accent="#c8a24a" percent={40} onBackToTop={() => undefined} />
        </>
      );
    }
    act(() => root.render(<Harness />));
  }

  const scrollTo = (y: number, bottom: number) => {
    act(() => {
      window.scrollY = y;
      headerBottom = bottom;
      window.dispatchEvent(new Event("scroll"));
    });
  };
  const pill = () => document.querySelector<HTMLElement>('[data-testid="dhikr-progress-pill"]')!;

  it("shows the pill only when the list is still, past the header, and never re-renders the parent", async () => {
    let parentRenders = 0;
    await mount(() => { parentRenders += 1; });
    const before = parentRenders;
    expect(pill().classList.contains("is-shown")).toBe(false);

    scrollTo(600, -40);
    expect(document.body.classList.contains("dhikr-scrolled")).toBe(true);
    // Moving: the pill stays up.
    expect(pill().classList.contains("is-shown")).toBe(false);
    expect(pill().getAttribute("aria-hidden")).toBe("true");
    scrollTo(900, -340);
    act(() => { vi.advanceTimersByTime(400); });
    // Still: it drops in.
    expect(pill().classList.contains("is-shown")).toBe(true);
    expect(pill().getAttribute("aria-hidden")).toBeNull();
    expect(document.querySelector('[aria-label="العودة إلى أعلى"]')).not.toBeNull();

    scrollTo(0, 300);
    expect(document.body.classList.contains("dhikr-scrolled")).toBe(false);
    expect(pill().classList.contains("is-shown")).toBe(false);
    expect(document.querySelector('[aria-label="العودة إلى أعلى"]')).toBeNull();

    expect(parentRenders).toBe(before);
  });

  it("the list keeps no scroll state of its own", () => {
    const list = read("src/components/dhikr/DhikrList.tsx");
    expect(list).not.toMatch(/addEventListener\("scroll"/);
    expect(list).not.toMatch(/setIsScrolling|setHeaderVisible|setShowBackToTop/);
    expect(list).toMatch(/<DhikrScrollChrome/);
  });
});

describe("frosted bars move, they never fade", () => {
  const ufuq = read("src/styles/ufuq.css");
  const globals = read("src/styles/globals.css");

  it("the tab bar slides away without fading its frosted bar", () => {
    const hidden = rule(ufuq, ".u-tabbar-wrap.is-hidden");
    expect(hidden).toMatch(/transform: translateY\(140%\)/);
    expect(hidden).not.toMatch(/opacity/);
    expect(rule(ufuq, ".u-tabbar-wrap")).not.toMatch(/opacity/);
  });

  it("the app bar slides up past the header without fading", () => {
    const hide = rule(globals, "body.dhikr-scrolled header");
    expect(hide).toMatch(/translateY\(-100%\)/);
    expect(hide).not.toMatch(/opacity/);
  });

  it("the progress pill drops in and out without fading or scaling", () => {
    const pillRule = rule(globals, ".dhikr-progress-pill");
    expect(pillRule).toMatch(/backdrop-filter/);
    expect(pillRule).toMatch(/transition:\s*transform [^;]*visibility/);
    expect(pillRule).not.toMatch(/opacity|scale/);
    const chrome = read("src/components/dhikr/DhikrScrollChrome.tsx");
    const pillMarkup = chrome.slice(chrome.indexOf("createPortal("), chrome.indexOf("document.body,"));
    expect(pillMarkup).toMatch(/dhikr-progress-pill/);
    expect(pillMarkup).not.toMatch(/opacity-|scale-|transition-all/);
  });

  it("«أفق» draws no star dust over the cards or down the list", () => {
    expect(ufuq).toMatch(/:root\[data-design="ufuq"\] :is\(\.dhikr-card-stars, \.dhikr-page-stars\) \{\s*display: none;/);
  });
});

describe("the swipe hint", () => {
  it("is claimed by one card, not shown on every card at once", () => {
    const card = read("src/components/dhikr/DhikrCard.tsx");
    expect(card).toMatch(/let swipeHintClaimed = false;/);
    expect(card).toMatch(/if \(done \|\| swipeHintClaimed\) return;/);
    // Solid, not frosted, so it can fade in safely.
    expect(card).not.toMatch(/backdrop-blur-xs rounded-2xl px-4 py-2 text-sm/);
  });
});

describe("the colour behind the page follows the theme", () => {
  beforeEach(() => {
    native = true;
    plugin.setCanvasColor.mockClear();
    vi.resetModules();
  });

  it("is sent to the app once per colour, and only real colours", async () => {
    const { setCanvasColor } = await import("@/lib/nativeUI");
    setCanvasColor("#5e97dc");
    setCanvasColor("#5e97dc");
    setCanvasColor("rgb(0, 0, 0)");
    setCanvasColor("#010207");
    expect(plugin.setCanvasColor.mock.calls).toEqual([[{ color: "#5e97dc" }], [{ color: "#010207" }]]);
  });

  it("does nothing in a browser", async () => {
    native = false;
    const { setCanvasColor } = await import("@/lib/nativeUI");
    setCanvasColor("#5e97dc");
    expect(plugin.setCanvasColor).not.toHaveBeenCalled();
  });

  it("is set whenever the theme colour is", async () => {
    const { applyThemeForTest } = await import("@/hooks/useApplyTheme");
    applyThemeForTest("bustan");
    expect(plugin.setCanvasColor).toHaveBeenLastCalledWith({ color: "#f3ede2" });
  });

  it("both apps implement it", () => {
    expect(read("ios/App/App/NativeUIPlugin.swift")).toMatch(/CAPPluginMethod\(name: "setCanvasColor"/);
    expect(read("ios/App/App/NativeUIPlugin.swift")).toMatch(/webView\.scrollView\.backgroundColor = color/);
    expect(read("android/app/src/main/java/com/athar/adhkar/NativeUIPlugin.java")).toMatch(/public void setCanvasColor\(PluginCall call\)/);
  });
});

describe("the Quran reader's place", () => {
  it("is saved when the ayah changes, not on every scroll frame", async () => {
    const { useQ2Store } = await import("@/quran2/store");
    useQ2Store.setState({ lastRead: null });
    let writes = 0;
    const unsub = useQ2Store.subscribe(() => { writes += 1; });
    const { setLastRead } = useQ2Store.getState();
    setLastRead(2, 255);
    setLastRead(2, 255);
    setLastRead(2, 255);
    expect(writes).toBe(1);
    setLastRead(2, 256);
    expect(writes).toBe(2);
    expect(useQ2Store.getState().lastRead).toMatchObject({ s: 2, a: 256 });
    unsub();
  });
});

describe("the Quran reader saves its place when the page is still", () => {
  it("reads the place each frame but writes it once scrolling stops, and on leaving", () => {
    const reader = read("src/quran2/pages/Reader.tsx");
    const effect = reader.slice(reader.indexOf("// Remember where you stopped"), reader.indexOf("}, [surah, s, setLastRead]);"));
    const record = effect.slice(effect.indexOf("const record = () =>"), effect.indexOf("const save = () =>"));
    expect(record).not.toMatch(/setLastRead/);
    expect(effect).toMatch(/timer = window\.setTimeout\(save, 400\)/);
    // The cleanup saves what was read last.
    expect(effect).toMatch(/window\.clearTimeout\(timer\);\s*save\(\);\s*\};/);
  });
});
