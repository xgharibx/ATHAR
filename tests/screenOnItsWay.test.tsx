// @vitest-environment jsdom
/**
 * No empty page: until the code of a screen is here, the one before stays, and
 * can be used; what was touched stays lit; and the last thing asked for is what
 * comes. What is opened most is fetched before anybody asks for it.
 */
import * as React from "react";
import { act } from "react";
import { readFileSync } from "node:fs";
import { Capacitor } from "@capacitor/core";
import { createRoot, type Root } from "react-dom/client";
import { Route, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { KeptScreens } from "@/components/KeptScreens";
import { appNavigator, pageBack, resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { lazyWithPreload } from "@/lib/lazyPreload";
import { screenOnGlass } from "@/lib/onGlass";
import { fetchAhead, fetchScreen, knowFrames, screenIsHere, type Frame } from "@/lib/screens";

function Page({ name }: { name: string }) {
  const { pathname } = useLocation();
  return <section><output>{pathname}</output><a href={`/${name}/next`}>a link</a><button type="button">{name}</button></section>;
}
/** A page in a file of its own, which comes when the test says so. */
function file(name: string) {
  let come!: () => void;
  let fail!: () => void;
  const load = vi.fn(() => new Promise<{ default: () => React.ReactNode }>((done, no) => {
    come = () => done({ default: () => <Page name={name} /> });
    fail = () => no(new Error("offline"));
  }));
  return { Page: lazyWithPreload(load), load, come: () => act(async () => come()), fail: () => act(async () => fail()) };
}
let hadith: ReturnType<typeof file>;
let duas: ReturnType<typeof file>;
let shell: ReturnType<typeof file>;
let root: Root | null = null;
const open = async (path = "/") => {
  [hadith, duas, shell] = [file("hadith"), file("duas"), file("shell")];
  const frames: Frame[] = [
    { id: "reading", code: [shell.Page], around: (screens) => <React.Suspense fallback={null}><shell.Page />{screens}</React.Suspense>, pages: <Route path="quran/read/:n" element={<Page name="reader" />} /> },
    {
      id: "app",
      around: (screens) => <main>{screens}</main>,
      pages: (
        <>
          <Route index element={<Page name="home" />} />
          <Route path="hadith/*" element={<React.Suspense fallback={<output>empty</output>}><hadith.Page /></React.Suspense>} />
          <Route path="duas" element={<React.Suspense fallback={<output>empty</output>}><duas.Page /></React.Suspense>} />
          <Route path="*" element={<Page name="other" />} />
        </>
      ),
    },
  ];
  knowFrames(frames);
  resetAppHistoryForTests();
  window.history.replaceState(null, "", path);
  startAppHistory({ app: true });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<AppRouter><KeptScreens frames={frames} /></AppRouter>));
};
const ask = (path: string) => act(async () => appNavigator.push(path));
const touch = (el: Element, x = 100, y = 100) => el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: x, clientY: y } as PointerEventInit));
const shown = () => screenOnGlass()!.querySelector("output")!.textContent;
const button = () => screenOnGlass()!.querySelector("button")!;
const lit = () => [...document.querySelectorAll("[data-lit]")].map((el) => el.textContent);

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  if (typeof PointerEvent === "undefined") vi.stubGlobal("PointerEvent", MouseEvent);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-on-its-way");
  knowFrames([]);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetAppHistoryForTests();
});

describe("a screen that is on its way", () => {
  it("leaves the one before in its place, with what was touched lit, until it can be drawn whole", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await open();
    touch(button());
    await ask("/hadith");
    expect([shown(), lit(), window.location.pathname]).toEqual(["/", ["home"], "/hadith"]);
    // A quiet line, only once it takes long.
    expect(document.documentElement.hasAttribute("data-on-its-way")).toBe(false);
    await act(async () => vi.advanceTimersByTime(450));
    expect(document.documentElement.hasAttribute("data-on-its-way")).toBe(true);
    await hadith.come();
    expect([shown(), document.documentElement.hasAttribute("data-on-its-way")]).toEqual(["/hadith", false]);
    // It is lit still on the page that waits beneath, and says on the way back where one came from.
    expect(lit()).toEqual(["home"]);
    await act(async () => { pageBack(); await vi.waitFor(() => expect(window.location.pathname).toBe("/")); });
    expect([shown(), lit()]).toEqual(["/", []]);
  });

  it("gives way to another one asked for meanwhile, and is never seen", async () => {
    await open();
    touch(button());
    await ask("/hadith");
    const other = screenOnGlass()!.querySelector("a")!;
    touch(other);
    await ask("/duas");
    expect([shown(), lit()]).toEqual(["/", ["a link"]]);
    await hadith.come();
    expect(shown()).toBe("/");
    await duas.come();
    expect(shown()).toBe("/duas");
    // And back leads to the page both were asked for on.
    await act(async () => { pageBack(); await vi.waitFor(() => expect(window.location.pathname).toBe("/")); });
    expect(shown()).toBe("/");
  });

  it("comes once, though it was asked for twice", async () => {
    await open();
    await ask("/hadith");
    await ask("/hadith");
    await hadith.come();
    expect([shown(), (window.history.state as { idx: number }).idx]).toEqual(["/hadith", 1]);
  });

  it("is called off by back", async () => {
    await open("/explore");
    touch(button());
    await ask("/hadith");
    await act(async () => { pageBack(); await vi.waitFor(() => expect(window.location.pathname).toBe("/explore")); });
    expect([shown(), lit()]).toEqual(["/explore", []]);
    await hadith.come();
    expect(shown()).toBe("/explore");
  });

  it("is not replaced by what is opened while back is on its way", async () => {
    await open("/duas");
    await duas.come();
    await ask("/explore");
    // Its code is dropped as if the app had been opened here: back has to wait for it.
    const again = file("duas");
    knowFrames([{ id: "app", around: (s) => s, pages: <Route path="duas" element={<again.Page />} /> }]);
    await act(async () => { pageBack(); await vi.waitFor(() => expect(window.location.pathname).toBe("/duas")); });
    expect(shown()).toBe("/explore");
    await ask("/settings");
    expect(shown()).toBe("/settings");
    await again.come();
    await act(async () => { pageBack(); await vi.waitFor(() => expect(window.location.pathname).toBe("/duas")); });
    expect(shown()).toBe("/duas");
  });

  it("comes though its code does not: the page says so itself", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await open();
    await ask("/hadith");
    await hadith.fail();
    expect(shown()).toBe("empty");
    expect(hadith.load).toHaveBeenCalledTimes(2);
  });

  it("waits for its frame too, and is fetched from the finger's first touch on a link", async () => {
    await open();
    expect([screenIsHere("/quran/read/2"), screenIsHere("/explore"), screenIsHere("/hadith/7")]).toEqual([false, true, false]);
    const link = screenOnGlass()!.querySelector("a")!;
    link.setAttribute("href", "/hadith/7?from=home");
    touch(link);
    expect(hadith.load).toHaveBeenCalledTimes(1);
    await ask("/quran/read/2");
    expect([shown(), shell.load.mock.calls.length]).toEqual(["/", 1]);
    await shell.come();
    expect(screenIsHere("/quran/read/2")).toBe(true);
    expect(document.querySelector(".frame[data-on] .screen[data-on] output")!.textContent).toBe("/quran/read/2");
  });

  it("the second half of a double tap does not press what stands there now", async () => {
    await open();
    const pressed = vi.fn();
    document.addEventListener("click", pressed);
    const click = (x: number) => button().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: 100 }));
    touch(button(), 200);
    click(200);
    await ask("/explore");
    touch(button(), 204);
    click(204);
    expect(pressed).toHaveBeenCalledTimes(1);
    // Elsewhere on the page, it is a tap.
    touch(button(), 300);
    click(300);
    expect(pressed).toHaveBeenCalledTimes(2);
    // And one made by code, or with the keyboard, has no place.
    button().click();
    expect(pressed).toHaveBeenCalledTimes(3);
    // A moment later the same spot is as good as any.
    await new Promise((r) => setTimeout(r, 380));
    touch(button(), 200);
    click(200);
    expect(pressed).toHaveBeenCalledTimes(4);
    document.removeEventListener("click", pressed);
  });
});

describe("fetched ahead", () => {
  const app = readFileSync("src/App.tsx", "utf8");

  it("every page of the app can be: none is React.lazy, which only starts to load once it is drawn", () => {
    expect(app).not.toContain("React.lazy(");
    expect(app.match(/lazyWithPreload\(/g)!.length).toBeGreaterThan(80);
    expect(app).toContain("knowFrames(FRAMES);");
    expect(app).toContain("fetchAhead(lyingBeneath())");
  });

  const run = async (connection?: object) => {
    const asked: string[] = [];
    const page = (path: string) => {
      let here = false;
      const Fetched = Object.assign(() => null, { loaded: () => here, preload: async () => { asked.push(path); here = true; } });
      return <Route key={path} path={path} element={<Fetched />} />;
    };
    knowFrames([{ id: "app", around: (s) => s, pages: ["/quran", "/prayer-times", "/sebha", "/explore", "/hadith", "/hadith/:book", "/angels", "/wudu"].map(page) }]);
    await fetchScreen("/sebha");
    asked.length = 0;
    vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f, 0));
    vi.stubGlobal("cancelIdleCallback", (id: number) => clearTimeout(id));
    if (connection) Object.defineProperty(navigator, "connection", { configurable: true, value: connection });
    const stop = fetchAhead(["/", "/angels", "/wudu?from=home"]);
    // (A timer is only so fine: on Windows it takes fifteen thousandths of a second.)
    await new Promise((r) => setTimeout(r, 250));
    stop();
    delete (navigator as { connection?: unknown }).connection;
    return asked;
  };

  it("what lies beneath first, the nearest before all, then what is opened most; and nothing twice", async () => {
    expect(await run()).toEqual(["/wudu", "/angels", "/quran", "/prayer-times", "/explore", "/hadith", "/hadith/:book"]);
  });

  it("only what lies beneath, for who pays for every byte; in the app it is all on the phone", async () => {
    expect(await run({ saveData: true })).toEqual(["/wudu", "/angels"]);
    expect(await run({ effectiveType: "2g" })).toEqual(["/wudu", "/angels"]);
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    expect(await run({ effectiveType: "2g" })).toHaveLength(7);
  });
});
