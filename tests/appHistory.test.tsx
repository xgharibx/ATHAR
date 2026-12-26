// @vitest-environment jsdom
/**
 * Back, wherever it is asked for: the phone's button, the arrow on a page, the
 * bars. Each case here was once a dead end, a loop or a pile of screens.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { UpLink } from "@/components/UpLink";
import {
  appNavigator, closeTo, endAt, leaveSection, openSibling, openTab, pageBack, placeShown, resetAppHistoryForTests, startAppHistory, upTo,
} from "@/lib/appHistory";
import { closeEverything, goBack, openCount, pushBack } from "@/lib/backStack";
import { screenAbove } from "@/lib/screenAbove";
import { ufuqTabFor } from "@/components/ufuq/ufuqNav";

const at = () => window.location.pathname + window.location.search;
const depth = () => (window.history.state as { idx: number }).idx;
const key = () => (window.history.state as { key: string }).key;
/** The page of this place is on screen, scrolled to `y` (the router's part, where there is none). */
const reads = (y: number) => {
  placeShown(key());
  scrollY = y;
};
/** Opens the app (or the website) on `path`, with nothing before it. */
function open(path: string, app = true) {
  resetAppHistoryForTests();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", path);
  startAppHistory({ app, onOpenedFromOutside: closeEverything });
}
const go = (path: string) => appNavigator.push(path);
const arrivesAt = (path: string) => vi.waitFor(() => expect(at()).toBe(path));
/** Presses the phone's back button until it leaves the app; the screens it went through. */
async function pressBackOut(limit = 12): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < limit; i++) {
    const before = window.history.state as unknown;
    if (goBack() === "root") return seen;
    await vi.waitFor(() => expect(window.history.state).not.toEqual(before));
    seen.push(at());
  }
  throw new Error(`still in the app after ${limit} presses: ${seen.join(" ")}`);
}

let scrollY = 0;
beforeEach(() => {
  scrollY = 0;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
  Object.defineProperty(window, "scrollTo", { configurable: true, value: ({ top }: { top: number }) => { scrollY = top; } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetAppHistoryForTests();
});

describe("back is never a dead end", () => {
  it("lays the screen above and the home beneath a screen that a widget opened first", async () => {
    open("/quran/hifz/recite");
    expect(await pressBackOut()).toEqual(["/quran/hifz", "/"]);
    open("/prayer-times");
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("goes on back after going in and coming back (the button used to die here)", async () => {
    open("/quran");
    go("/quran/search");
    expect(await pressBackOut()).toEqual(["/quran", "/"]);
  });

  it("lays nothing beneath a website visitor's page, and its arrow still leads up", async () => {
    open("/hadith/bukhari/7", false);
    expect(depth()).toBe(0);
    pageBack();
    expect(at()).toBe("/hadith/bukhari");
    pageBack();
    expect(at()).toBe("/hadith");
    pageBack();
    expect(at()).toBe("/");
    expect(pageBack()).toBe(false);
  });

  it("carries on where the browser has forgotten the way (it keeps 50 steps)", () => {
    open("/");
    go("/quran");
    go("/quran/roots");
    vi.useFakeTimers();
    vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    expect(goBack()).toBe("back");
    vi.runAllTimers();
    expect([at(), depth()]).toEqual(["/quran", 1]);
    goBack();
    vi.runAllTimers();
    expect([at(), depth()]).toEqual(["/", 0]);
    expect(goBack()).toBe("root");
  });

  it("keeps its place through a reload", async () => {
    open("/");
    go("/hadith");
    go("/hadith/bukhari");
    resetAppHistoryForTests();
    startAppHistory({ app: true });
    expect(await pressBackOut()).toEqual(["/hadith", "/"]);
  });

  it("takes two quick presses as two, and never as a way out of the app", async () => {
    open("/");
    go("/hadith");
    go("/hadith/bukhari");
    go("/hadith/bukhari/7");
    expect([goBack(), goBack()]).toEqual(["back", "back"]);
    await arrivesAt("/hadith");
    expect(depth()).toBe(1);
    expect([goBack(), goBack(), goBack()]).toEqual(["back", "back", "back"]);
    await arrivesAt("/");
    expect(goBack()).toBe("root");
  });

  it("never leaves for another site, whatever an address looks like", () => {
    open("/");
    for (const path of ["//example.com/quran", "\\\\example.com/quran"]) {
      expect(appNavigator.createURL!(path).host).toBe(window.location.host);
      go(path);
      expect(window.location.host).toBe("localhost:3000");
      expect(at()).toBe("//example.com/quran");
    }
    expect(appNavigator.encodeLocation!("/quran/roots/علم?q=ا#x")).toEqual({ pathname: "/quran/roots/%D8%B9%D9%84%D9%85", search: "?q=%D8%A7", hash: "#x" });
  });

  it("does not put the same screen on top of itself", async () => {
    open("/");
    go("/ask");
    go("/ask");
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("closes what is open before the screen goes back", async () => {
    open("/");
    go("/sebha");
    const closed = vi.fn();
    const off = pushBack(() => { closed(); off(); });
    expect(window.__atharBack?.()).toBe("closed");
    expect(at()).toBe("/sebha");
    expect(window.__atharBack?.()).toBe("back");
    await arrivesAt("/");
    expect(closed).toHaveBeenCalledTimes(1);
    expect(window.__atharBack?.()).toBe("root");
  });
});

describe("the places of the bottom bar", () => {
  const tab = (root: string) => openTab(root, ufuqTabFor);

  it("never pile up: one press from any of them is the home", async () => {
    open("/");
    for (const root of ["/quran", "/prayer-times", "/sebha", "/explore", "/quran", "/sebha"]) tab(root);
    expect(at()).toBe("/sebha");
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("take the place of all that was open in another one", async () => {
    open("/");
    tab("/explore");
    go("/hadith");
    go("/hadith/bukhari");
    tab("/quran");
    await arrivesAt("/quran");
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("open once, on the last of two quick taps", async () => {
    open("/");
    tab("/explore");
    go("/hadith");
    go("/hadith/bukhari");
    tab("/quran");
    tab("/sebha");
    await arrivesAt("/sebha");
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("go back to the home itself, not to one more home", async () => {
    open("/");
    tab("/explore");
    go("/asma");
    tab("/");
    await arrivesAt("/");
    expect(depth()).toBe(0);
    expect(goBack()).toBe("root");
  });

  it("tapped again, go to their first screen and then to the top", async () => {
    open("/");
    tab("/quran");
    go("/quran/index");
    go("/quran/roots");
    tab("/quran");
    await arrivesAt("/quran");
    expect(depth()).toBe(1);
    scrollY = 900;
    tab("/quran");
    expect(scrollY).toBe(0);
    expect(at()).toBe("/quran");
  });

  it("«اسأل أثر» tapped in a talk leads to its empty page, which lies beneath it", async () => {
    open("/");
    const bar = (path: string) => (path === "/ask" ? "/ask" : "");
    openTab("/ask", bar);
    go("/ask?talk=1");
    openTab("/ask", bar);
    await arrivesAt("/ask");
    expect(depth()).toBe(1);
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("open on what was open in them, where it was left", async () => {
    open("/");
    tab("/explore");
    reads(640);
    const explore = key();
    go("/asma");
    reads(90);
    const asma = key();
    tab("/quran");
    await arrivesAt("/quran");
    reads(0);
    tab("/explore");
    await arrivesAt("/asma");
    expect([key(), placeShown(key())?.y, depth()]).toEqual([asma, 90, 2]);
    // Touched once more: its first screen, at its own place.
    tab("/explore");
    await arrivesAt("/explore");
    expect([key(), placeShown(key())?.y, depth()]).toEqual([explore, 640, 1]);
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("are not opened at the scroll of a page that was still on screen", async () => {
    open("/");
    reads(1500);
    tab("/quran"); // Not drawn yet: the home is still what is seen.
    tab("/explore");
    reads(0);
    tab("/quran");
    expect(placeShown(key())).toBeUndefined();
  });
});

describe("sections, sessions and books", () => {
  it("a session that has ended is not found again", async () => {
    open("/");
    go("/quran");
    go("/quran/hifz");
    go("/quran/hifz/recite");
    endAt("/quran/hifz");
    await arrivesAt("/quran/hifz");
    expect(await pressBackOut()).toEqual(["/quran", "/"]);
    // Opened from elsewhere, its end takes its place.
    go("/quran/hifz/recite");
    endAt("/quran/hifz");
    expect(at()).toBe("/quran/hifz");
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("الإعجاز is left for the screen it was opened from, and its tabs stand side by side", async () => {
    open("/");
    go("/explore");
    go("/ijaz");
    for (const path of ["/ijaz/miracles", "/ijaz/timeline", "/ijaz/journey"]) openSibling(path, "/ijaz");
    expect(at()).toBe("/ijaz/journey");
    go("/ijaz/miracles/big-bang");
    openSibling("/ijaz/search", "/ijaz");
    await arrivesAt("/ijaz/search");
    go("/ijaz/miracles/big-bang");
    leaveSection("/ijaz");
    await arrivesAt("/explore");
    expect(await pressBackOut()).toEqual(["/"]);
  });

  it("a link up goes back to the screen beneath instead of opening it again", async () => {
    open("/");
    go("/video-library");
    go("/video-library/watch/1");
    upTo("/video-library");
    await arrivesAt("/video-library");
    expect(await pressBackOut()).toEqual(["/"]);
    // Not beneath: opened, and back returns.
    go("/hadith/bukhari/7");
    upTo("/hadith/bukhari");
    expect(await pressBackOut()).toEqual(["/hadith/bukhari/7", "/"]);
  });

  it("a sheet with an address of its own closes without leaving an empty step", async () => {
    open("/");
    go("/quran/hifz");
    go("/quran/hifz?juz=3");
    go("/quran/hifz?juz=3&page=50");
    closeTo("/quran/hifz?juz=3");
    await arrivesAt("/quran/hifz?juz=3");
    closeTo("/quran/hifz");
    await arrivesAt("/quran/hifz");
    expect(await pressBackOut()).toEqual(["/"]);
    // Opened straight from another page: the page stays in its place.
    go("/quran/read/2");
    go("/quran/hifz?page=50");
    closeTo("/quran/hifz");
    expect(at()).toBe("/quran/hifz");
    expect(await pressBackOut()).toEqual(["/quran/read/2", "/"]);
    // Closed late, over another screen: it is not touched.
    go("/qadaa");
    closeTo("/quran/hifz");
    expect(at()).toBe("/qadaa");
  });

  it("knows the screen above each screen", () => {
    const above: Record<string, string> = {
      "/c/morning": "/", "/prayer-times": "/", "/asma": "/", "/quran": "/",
      "/quran/page/5": "/quran", "/quran/read/2?a=5": "/quran", "/quran/tafsir/read/2": "/quran/tafsir", "/quran/roots/%D8%B9%D9%84%D9%85": "/quran/roots",
      "/hadith/bukhari/7": "/hadith/bukhari", "/hadith/bukhari": "/hadith", "/hadith/memo": "/hadith", "/hadith": "/",
      "/listen/reciter/5?m=1": "/listen/reciters", "/listen/qiyam/makkah-1440": "/listen/qiyam", "/listen/stats": "/listen",
      "/ijaz/miracles/big-bang": "/ijaz/miracles", "/ijaz/timeline": "/ijaz", "/settings/prayer/": "/settings", "/video-library/watch/1": "/video-library",
    };
    for (const [path, up] of Object.entries(above)) expect([path, screenAbove(path)]).toEqual([path, up]);
  });
});

describe("a widget or a notification, with the app open", () => {
  /** As AtharActivity and AppDelegate do it. */
  const fromOutside = (path: string) => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  it("opens its screen over the one being read, and closes the sheets that would hide it", async () => {
    open("/");
    go("/hadith/bukhari/7");
    const sheet = vi.fn();
    const welcome = vi.fn();
    const offs = [pushBack(sheet), pushBack(welcome, undefined, "asks")];
    fromOutside("/qadaa");
    expect(at()).toBe("/qadaa");
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(welcome, "a tap on a widget is no answer to the welcome").not.toHaveBeenCalled();
    offs.forEach((off) => off());
    expect(await pressBackOut()).toEqual(["/hadith/bukhari/7", "/"]);
  });

  it("over the home, lays the screen above in between, as when it opens the app", async () => {
    open("/");
    fromOutside("/quran/hifz/recite");
    expect(at()).toBe("/quran/hifz/recite");
    expect(await pressBackOut()).toEqual(["/quran/hifz", "/"]);
  });

  it("asks the page already open for something else in its place, not on top of itself", async () => {
    open("/");
    go("/ask");
    const sheet = vi.fn();
    const off = pushBack(sheet);
    fromOutside("/ask?review=1");
    await vi.waitFor(() => expect([at(), depth()]).toEqual(["/ask?review=1", 1]));
    expect(sheet, "the page stays, and so does what is open on it").not.toHaveBeenCalled();
    off();
    expect(await pressBackOut()).toEqual(["/"]);
    // Over a talk it is one more: back returns to the talk.
    go("/ask");
    go("/ask?talk=1");
    fromOutside("/ask?review=1");
    expect(at()).toBe("/ask?review=1");
    expect(await pressBackOut()).toEqual(["/ask?talk=1", "/ask", "/"]);
  });

  it("goes back to the home when it is the home that was asked for", async () => {
    open("/");
    go("/explore");
    go("/asma");
    fromOutside("/");
    await vi.waitFor(() => expect(depth()).toBe(0));
    expect(at()).toBe("/");
    expect(goBack()).toBe("root");
  });
});

describe("in the router", () => {
  let host: HTMLDivElement;
  let root: Root;
  let navigate: ReturnType<typeof useNavigate>;

  function Screen() {
    const { pathname } = useLocation();
    navigate = useNavigate();
    return <main data-path={pathname}><UpLink to="/">الرئيسية</UpLink></main>;
  }
  const shown = () => host.querySelector("main")?.dataset.path;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const start = (path: string) => {
    open(path);
    act(() => root.render(<AppRouter><Screen /></AppRouter>));
  };
  const back = async () => {
    const before = key();
    await act(async () => { goBack(); await vi.waitFor(() => expect(key()).not.toBe(before)); });
  };

  it("shows each screen it moves to, and the one before on the way back", async () => {
    start("/");
    await act(async () => { await navigate("/asma"); });
    expect(shown()).toBe("/asma");
    await back();
    await vi.waitFor(() => expect(shown()).toBe("/"));
  });

  it("a link to the home goes back to it; one with a modifier is the browser's", async () => {
    start("/");
    await act(async () => { await navigate("/asma"); });
    const link = () => host.querySelector("a")!;
    const held = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    link().addEventListener("click", (e) => e.preventDefault(), { once: true });
    act(() => { link().dispatchEvent(held); });
    expect(at()).toBe("/asma");
    await act(async () => { link().click(); await arrivesAt("/"); });
    expect(depth()).toBe(0);
  });
});

describe("one way back for the whole app", () => {
  const sources = (dir: string): string[] =>
    readdirSync(resolve(process.cwd(), dir), { withFileTypes: true }).flatMap((e) => {
      // (With Windows' own slashes the names below would match nothing.)
      const path = join(dir, e.name).replaceAll("\\", "/");
      return e.isDirectory() ? sources(path) : /\.tsx?$/.test(e.name) ? [path] : [];
    });
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

  it("no screen goes through the browser's history by itself", () => {
    const own = /navigate\(\s*-\d|\bhistory\.(back|go|forward)\(|\bhistory\.length|window\.history\.length/;
    // «اسأل أثر» goes back to the empty page it laid beneath the talk itself.
    const allowed = new Set(["src/lib/appHistory.ts", "src/athar2/AskPage.tsx"]);
    const code = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    const found = sources("src").filter((p) => !allowed.has(p) && own.test(code(p).replace(/\b(shorts|const|let)\b.*history\.length.*/g, "")));
    // (Lists called `history` are not the browser's.)
    expect(found.filter((p) => !["src/components/shorts/ShortsLibrary.tsx", "src/athar2/running.ts", "src/lib/leaderboard.ts"].includes(p))).toEqual([]);
  });

  it("no link or button opens one more home on top of the home", () => {
    const more = sources("src").filter((p) => /navigate\("\/"[,)]|<(NavLink|Link)\s+to="\/"/.test(read(p)));
    expect(more).toEqual([]);
  });

  it("leaves Safari and the iPhone the picture of the page beneath, which their swipe back shows", () => {
    const { vendor } = navigator;
    const told = (name: string) => {
      Object.defineProperty(navigator, "vendor", { configurable: true, value: name });
      window.history.scrollRestoration = "auto";
      open("/");
      return window.history.scrollRestoration;
    };
    expect(told("Apple Computer, Inc.")).toBe("auto");
    expect(told("Google Inc.")).toBe("manual");
    Object.defineProperty(navigator, "vendor", { configurable: true, value: vendor });
  });

  it("the iPhone's swipe has one switch", () => {
    expect(read("src/App.tsx")).toContain("syncBackSwipe(location.pathname)");
    for (const p of sources("src")) expect([p, /setBackSwipe/.test(read(p))]).toEqual([p, false]);
    expect(read("ios/App/App/NativeUIPlugin.swift")).not.toContain("allowsBackForwardNavigationGestures");
  });

  it("the modes inside a page answer to back, and cover nothing", () => {
    const modes: Record<string, string[]> = {
      "src/pages/Sebha.tsx": ["usePageMode(focusMode,"],
      "src/components/dhikr/DhikrList.tsx": ["usePageMode(focusMode,"],
      "src/pages/QuranVocab.tsx": ["usePageMode(reviewMode,", "usePageMode(browseMode,", "usePageMode(quizMode,"],
      "src/pages/Qadaa.tsx": ["usePageMode(editing,"],
      "src/pages/VideoLibrary.tsx": ["usePageMode(searchOpen,"],
      "src/pages/HadithSharh.tsx": ["usePageMode(up !== undefined,"],
    };
    for (const [path, calls] of Object.entries(modes)) for (const call of calls) expect(read(path)).toContain(call);
    // The living sky rests under a sheet (SkyEngine), not behind a page counting in focus.
    const left = vi.fn();
    const off = pushBack(left, undefined, "mode");
    expect(openCount()).toBe(0);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(left, "Escape is the page's own there").not.toHaveBeenCalled();
    expect(goBack()).toBe("closed");
    expect(left).toHaveBeenCalledTimes(1);
    off();
  });
});
