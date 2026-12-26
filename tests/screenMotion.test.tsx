// @vitest-environment jsdom
/**
 * How one screen gives way to the next: what is left is seen leaving, exactly as
 * it stood, and nothing of it is left over afterwards. (How it looks was judged
 * by eye, stopped at every moment, in a browser.)
 */
import * as React from "react";
import { act } from "react";
import { readdirSync, readFileSync } from "node:fs";
import { createRoot, type Root } from "react-dom/client";
import { Route, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { KeptScreens } from "@/components/KeptScreens";
import { ufuqTabFor } from "@/components/ufuq/ufuqNav";
import { appNavigator, openTab, pageBack, resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { goBack, previewBack, pushBack } from "@/lib/backStack";
import { FIXED } from "@/lib/screenMotion";
import type { Frame } from "@/lib/screens";

class Motion {
  static all: Motion[] = [];
  over: "" | "finished" | "cancelled" = "";
  currentTime = 0;
  rate = 1;
  pause() {}
  play() {}
  updatePlaybackRate(rate: number) {
    this.rate = rate;
  }
  finished: Promise<void>;
  private settle!: { done: () => void; stopped: (e: unknown) => void };
  constructor(readonly el: Element, readonly frames: Record<string, string[] | number[]>, readonly options: KeyframeAnimationOptions) {
    this.finished = new Promise<void>((done, stopped) => (this.settle = { done, stopped }));
    this.finished.catch(() => undefined);
    if (options.duration) Motion.all.push(this);
  }
  finish() {
    this.over ||= "finished";
    this.settle.done();
  }
  cancel() {
    this.over = "cancelled";
    this.settle.stopped(new DOMException("", "AbortError"));
  }
}
/** The motions that play now, in words: which page, and what it does. */
const playing = () =>
  Motion.all
    .filter((m) => !m.over && m.options.duration !== 1000)
    .map((m) => {
      const [first, last] = Object.values(m.frames)[0]!;
      const from = (x: unknown) => (typeof x === "number" ? x : Math.sign(Number(/translate3d\((-?[\d.]+)/.exec(String(x))?.[1] ?? 0)));
      return `${m.el.closest(".screen, .frame")!.getAttribute("data-leaving") === null ? "comes" : "goes"} ${"opacity" in m.frames ? "fade" : "slide"} ${from(first)} → ${from(last)}`;
    })
    .sort();
const finish = () => act(async () => Motion.all.forEach((m) => m.finish()));

function Page({ name }: { name: string }) {
  const { pathname } = useLocation();
  return <section aria-label={name}><input aria-label="words" /><output>{pathname}</output></section>;
}
const FRAMES: Frame[] = [
  {
    id: "reading",
    around: (screens) => <div className="reader">{screens}</div>,
    pages: (
      <>
        <Route path="quran/read/:n" element={<Page name="reader" />} />
        <Route path="quran/page/:n" element={<Page name="mushaf" />} />
        <Route path="quran/hifz/session" element={<Page name="session" />} />
      </>
    ),
  },
  {
    id: "app",
    around: (screens) => <main>{screens}</main>,
    pages: (
      <>
        <Route index element={<Page name="home" />} />
        <Route path="explore" element={<Page name="explore" />} />
        <Route path="quran" element={<Page name="quran" />} />
        <Route path="hadith/:n" element={<Page name="hadith" />} />
        <Route path="*" element={<Page name="other" />} />
      </>
    ),
  },
];

let root: Root | null = null;
const open = async (path = "/") => {
  resetAppHistoryForTests();
  window.history.replaceState(null, "", path);
  startAppHistory({ app: true });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<AppRouter><KeptScreens frames={FRAMES} /></AppRouter>));
};
const move = (how: () => void, path: string) =>
  act(async () => {
    how();
    await vi.waitFor(() => expect(window.location.pathname).toBe(path));
  });
const push = (path: string) => move(() => appNavigator.push(path), path);
const next = (path: string) => move(() => appNavigator.replace(path), path);
const back = (path: string) => move(() => void pageBack(), path);

/** Each screen in the document: hidden, seen, leaving or coming. */
const screens = () =>
  [...document.querySelectorAll<HTMLElement>(".screen")].map((s) => {
    const frame = s.closest<HTMLElement>(".frame")!;
    const hidden = [s, frame].some((box) => [...box.firstElementChild!.children].every((el) => (el as HTMLElement).style.display === "none"));
    const says = [s, frame].flatMap((box) => ["data-leaving", "data-coming"].filter((a) => box.hasAttribute(a)).map((a) => a.slice(5)));
    return `${s.querySelector("output")!.textContent} ${hidden ? "hidden" : `seen${says.length ? ` ${says.join()}` : ""}`}`;
  });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.dir = "rtl";
  Motion.all = [];
  Element.prototype.animate = function (frames: unknown, options: unknown) {
    return new Motion(this, frames as never, options as never) as unknown as Animation;
  } as typeof Element.prototype.animate;
  Element.prototype.getAnimations = () => [];
  vi.stubGlobal("CSSStyleSheet", class { replaceSync() {} });
  vi.stubGlobal("CSS", { escape: (s: string) => s });
  Object.defineProperty(document, "adoptedStyleSheets", { configurable: true, writable: true, value: [] });
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
  delete (Element.prototype as { animate?: unknown }).animate;
  delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetAppHistoryForTests();
});

describe("one screen gives way to the next", () => {
  it("further in, it comes from the left, and the one before is seen leaving to the right", async () => {
    await open();
    document.querySelector("input")!.focus();
    await push("/explore");
    expect(screens()).toEqual(["/ seen leaving", "/explore seen coming"]);
    expect(playing()).toEqual(["comes fade 0 → 1", "comes slide -1 → 0", "goes fade 1 → 0", "goes slide 0 → 1"]);
    // Nothing of it can be reached any more.
    expect(document.querySelector("[data-leaving]")!.getAttribute("aria-hidden")).toBe("true");
    expect(document.activeElement).toBe(document.body);
    await finish();
    expect(screens()).toEqual(["/ hidden", "/explore seen"]);
    expect(document.querySelector("[aria-hidden]")).toBeNull();
    expect(Motion.all.map((m) => m.over)).toEqual(["cancelled", "cancelled", "cancelled", "cancelled"]);
  });

  it("back, it is the other way round; and one that was left for good is taken away once it has gone", async () => {
    await open();
    await push("/explore");
    await finish();
    await back("/");
    expect(screens()).toEqual(["/ seen coming", "/explore seen leaving"]);
    expect(playing()).toEqual(["comes fade 0 → 1", "comes slide 1 → 0", "goes fade 1 → 0", "goes slide 0 → -1"]);
    await finish();
    expect(screens()).toEqual(["/ seen"]);
  });

  it("is seen until it has gone, though React hides it once more meanwhile", async () => {
    await open();
    await push("/explore");
    const page = document.querySelector<HTMLElement>("[data-leaving] .route-page-wrapper")!;
    // (React goes over what is hidden once more, when it has time.)
    page.style.setProperty("display", "none", "important");
    page.style.setProperty("color", "red");
    expect([page.style.display, page.style.color]).toEqual(["", "red"]);
    await finish();
    expect([page.style.display, Object.hasOwn(page.style, "setProperty")]).toEqual(["none", false]);
  });

  it("a whole frame fades where it stands, and is out of the finger's way as soon as it has", async () => {
    await open();
    await push("/quran/read/2");
    expect(screens()).toEqual(["/quran/read/2 seen coming", "/ seen leaving"]);
    expect(playing()).toEqual(["comes fade 0 → 1", "comes slide -1 → 0", "goes fade 1 → 0"]);
    await act(async () => Motion.all.find((m) => m.el.matches(".frame"))!.finish());
    expect(screens()).toEqual(["/quran/read/2 seen coming", "/ hidden"]);
    await finish();
    expect(screens()).toEqual(["/quran/read/2 seen", "/ hidden"]);
  });

  it("the next and the previous of a row come from their sides, and both are there until one has gone", async () => {
    await open("/hadith/7");
    await next("/hadith/8");
    expect(screens()).toEqual(["/hadith/7 seen leaving", "/hadith/8 seen coming"]);
    expect(playing()).toContain("comes slide -1 → 0");
    await finish();
    expect(screens()).toEqual(["/hadith/8 seen"]);
    await next("/hadith/7");
    expect(playing()).toContain("comes slide 1 → 0");
  });

  it("the reader goes on to the next surah in its place, and the printed page turns by itself", async () => {
    await open("/quran/read/2");
    await next("/quran/read/3");
    // Nothing is seen leaving: so it is there from the first frame.
    expect([screens(), playing()]).toEqual([["/quran/read/3 seen coming"], ["comes fade 0.4 → 1", "comes slide -1 → 0"]]);
    await finish();
    await push("/quran/page/50");
    await finish();
    await next("/quran/page/51");
    expect(playing()).toEqual([]);
  });

  it("the places of the bottom bar fade, and so does all of it where less motion is asked for", async () => {
    await open();
    await move(() => openTab("/quran", ufuqTabFor), "/quran");
    expect(screens()).toEqual(["/ seen leaving", "/quran seen coming"]);
    expect(playing()).toEqual(["comes fade 0 → 1", "goes fade 1 → 0"]);
    await finish();
    document.documentElement.classList.add("reduce-motion");
    await push("/explore");
    expect(screens()).toContain("/quran seen leaving");
    expect(playing()).toEqual(["comes fade 0 → 1", "goes fade 1 → 0"]);
    document.documentElement.classList.remove("reduce-motion");
  });

  it("a swipe has shown it already: nothing moves", async () => {
    vi.spyOn(navigator, "vendor", "get").mockReturnValue("Apple Computer, Inc.");
    await open();
    await push("/explore");
    await finish();
    await move(() => window.history.back(), "/");
    expect([screens(), playing()]).toEqual([["/ seen"], []]);
  });

  it("another move meanwhile ends this one at once", async () => {
    await open();
    await push("/explore");
    await push("/quran/read/2");
    expect(screens()).toEqual(["/quran/read/2 seen coming", "/ hidden", "/explore seen leaving"]);
    await back("/explore");
    await back("/");
    await finish();
    expect(screens()).toEqual(["/ seen"]);
    expect(document.querySelector("[data-leaving], [data-coming], [aria-hidden]")).toBeNull();
  });

  it("a session is seen leaving too, and is over", async () => {
    await open();
    await push("/quran/hifz/session");
    await finish();
    await back("/");
    expect(screens()).toContain("/quran/hifz/session seen leaving");
    await finish();
    expect(screens()).toEqual(["/ seen"]);
  });

  it("ends though no animation says so (the app was put away meanwhile)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await open();
      await act(async () => appNavigator.push("/explore"));
      expect(screens()).toEqual(["/ seen leaving", "/explore seen coming"]);
      await act(async () => vi.advanceTimersByTime(1000));
      expect(screens()).toEqual(["/ hidden", "/explore seen"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

const styles = [...readdirSync("src/styles").map((f) => `src/styles/${f}`), "src/quran2/quran2.css"].filter((f) => f.endsWith(".css")).map((f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, ""));

describe("under the finger (Android's back gesture)", () => {
  /** What the finger holds: how far each page is along its way. */
  const held = () => Motion.all.filter((m) => !m.over && m.options.duration === 1000).map((m) => `${m.el.closest(".screen")!.querySelector("output")!.textContent} ${m.currentTime}`);
  const beneath = () => document.querySelector<HTMLElement>("[data-beneath] .route-page-wrapper");

  it("the screen goes with it, and the one beneath is seen; called off, both return", async () => {
    await open();
    await push("/explore");
    await finish();
    previewBack(0.2);
    previewBack(0.6);
    expect(held()).toEqual(["/explore 600", "/ 600"]);
    expect(beneath()!.style.display).toBe("");
    // It moves where the finger moves: from the right edge to the left.
    expect(String((Motion.all.find((m) => m.options.duration === 1000)!.frames as unknown as Keyframe[]).at(-1)!.transform)).toContain("translate3d(-56px");
    previewBack(null);
    expect(Motion.all.filter((m) => m.options.duration === 1000).every((m) => m.rate < 0)).toBe(true);
    await finish();
    expect([screens(), beneath(), window.location.pathname]).toEqual([["/ hidden", "/explore seen"], null, "/explore"]);
    expect(Motion.all.every((m) => m.over === "cancelled")).toBe(true);
  });

  it("let go, back goes on from there: what was seen already is not faded in again", async () => {
    await open();
    await push("/explore");
    await finish();
    previewBack(0.9, "left");
    await move(() => void goBack(), "/");
    expect([screens(), beneath()]).toEqual([["/ seen coming", "/explore seen leaving"], null]);
    // From the left edge it leaves to the right, and the other comes from the left.
    expect(playing()).toEqual(["comes slide -1 → 0", "goes fade 1 → 0", "goes slide 0 → 1"]);
    await finish();
    expect(screens()).toEqual(["/ seen"]);
    expect(Motion.all.every((m) => m.over === "cancelled")).toBe(true);
  });

  it("the reader's page moves over its own ground, and the home does not move", async () => {
    await open();
    previewBack(0.5);
    expect(held()).toEqual([]);
    await push("/quran/read/2");
    await finish();
    previewBack(0.5);
    expect([held(), beneath()]).toEqual([["/quran/read/2 500"], null]);
    await move(() => void goBack(), "/");
    await finish();
    expect(screens()).toEqual(["/ seen"]);
  });

  it("with a sheet open it is the sheet that follows, and the page rests; nothing moves where less motion is asked for", async () => {
    await open();
    await push("/explore");
    await finish();
    const sheet = vi.fn();
    const close = pushBack(vi.fn(), sheet);
    previewBack(0.5);
    expect([sheet.mock.calls, held()]).toEqual([[[0.5]], []]);
    close();
    document.documentElement.classList.add("reduce-motion");
    previewBack(0.5);
    document.documentElement.classList.remove("reduce-motion");
    expect(held()).toEqual([]);
  });
});

describe("what covers the page", () => {
  it("says so itself (useOnBody): no rule looks for it through the whole page, which would be done again in every frame that moves", () => {
    for (const css of styles) expect(css).not.toMatch(/(?:^|[\s,}>])(?:html|body|:root|#root)(?:[.[:#][^\s,{]*)?:has\(/);
  });
});

describe("what is fixed to the glass within a page", () => {
  it("is known, for a page that moves would take it along", () => {
    /** Drawn outside the pages, or only while nothing opens or closes (a sheet, a cover, the first run). */
    const elsewhere = [
      ".q2::before, .q2::after", ".q2-backdrop", ".q2-afaq-sky", ".q2-sheet-back", ".q2-sheet", ".a2-voice", ".ds-curtain", "body::after", ".garden-ornaments", ".quran-focus-overlay",
      ".floating-nav-row", ".fab", ".ptr-indicator", ".onboarding-overlay", ".ijaz-shell .", ".side-panel", ".kept:is([data-leaving], [data-beneath])", "[data-on-its-way]", ".ls-mini", ".ls-full", ".premium-share-backdrop",
      ".press-menu", ".u-horizon", ".u-tabbar-wrap", ".u-garden",
    ];
    const unknown = styles.flatMap((css) =>
      [...css.matchAll(/([^{};]+)\{[^{}]*position:\s*fixed/g)]
        .map(([, who]) => who!.replace(/\s+/g, " ").trim())
        .filter((who) => !elsewhere.some((e) => who.includes(e)) && !FIXED.split(", ").some((known) => who.includes(known))),
    );
    expect(unknown).toEqual([]);
  });
});
