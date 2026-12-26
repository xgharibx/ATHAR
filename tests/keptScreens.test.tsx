// @vitest-environment jsdom
/**
 * Nothing is forgotten: the screen beneath stays alive, each place of the bottom
 * bar keeps what is open in it, and a phone that closed the app opens it where
 * it was. (Which places back leads to: tests/appHistory.test.tsx.)
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Route, useLocation, useParams, type Location } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import { KeptScreens, type Frame } from "@/components/KeptScreens";
import { ufuqTabFor } from "@/components/ufuq/ufuqNav";
import { useAsItOpens, useOnChange, useOnReturn, useReread } from "@/hooks/useOnReturn";
import { useLoadedFor } from "@/hooks/useLoadedFor";
import { usePresence } from "@/hooks/usePresence";
import { appNavigator, endAt, openTab, pageBack, resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { KEEP, NOTHING_KEPT, show, tidy, type Kept } from "@/lib/keptScreens";
import { REOPEN_MS } from "@/lib/lastOpen";
import { allOnGlass, findOnGlass, screenOnGlass } from "@/lib/onGlass";
import { Resting } from "@/lib/resting";
import { useNoorStore } from "@/store/noorStore";

const at = (pathname: string, key: string, search = ""): Location => ({ pathname, search, hash: "", state: null, key });
const sortOf = (path: string) => ({ frame: path.startsWith("/quran/read") ? "reading" : "app", sort: path.replace(/\d+/g, "*") });
const go = (kept: Kept, location: Location, live: string[] | null = null, inPlace = false) => show(kept, location, live && new Set([...live, location.key]), sortOf, { inPlace });
const paths = (kept: Kept) => kept.screens.map((s) => s.location.pathname);

describe("which screens stay alive", () => {
  it("those that back can still lead to", () => {
    let kept = go(NOTHING_KEPT, at("/", "a"));
    kept = go(kept, at("/hadith", "b"), ["a"]);
    kept = go(kept, at("/hadith/bukhari", "c"), ["a", "b"]);
    expect(paths(kept)).toEqual(["/", "/hadith", "/hadith/bukhari"]);
    const hadith = kept.screens[1]!.id;
    kept = go(kept, at("/hadith", "b"), ["a"]);
    expect([paths(kept), kept.on]).toEqual([["/", "/hadith"], hadith]);
    // It is simply there again; one that is opened makes its entrance.
    expect(kept.screens.map((s) => s.back)).toEqual([false, true]);
  });

  it("the one that is left too, whatever it is, for as long as it is seen leaving", () => {
    const seen = (kept: Kept, location: Location, live: string[]) => show(kept, location, new Set([...live, location.key]), sortOf, { seen: true });
    for (const path of ["/hadith/7", "/hadith/bukhari", "/quran/hifz/recite"]) {
      let kept = go(go(NOTHING_KEPT, at("/", "a")), at(path, "b"), ["a"]);
      kept = seen(kept, at("/hadith/8", "c"), ["a"]);
      expect(paths(kept)).toEqual(["/", path, "/hadith/8"]);
      // Another move meanwhile: it goes, and the one left now is seen.
      expect(paths(seen(kept, at("/", "a"), []))).toEqual(["/", "/hadith/8"]);
      kept = tidy(kept, new Set(["a", "c"]));
      expect(paths(kept)).toEqual(["/", "/hadith/8"]);
      expect(tidy(kept, new Set(["a", "c"]))).toBe(kept);
    }
  });

  it("the same screen for a sheet or a filter with an address of its own", () => {
    let kept = go(go(NOTHING_KEPT, at("/", "a")), at("/quran/hifz", "b"), ["a"]);
    const { on } = kept;
    kept = go(kept, at("/quran/hifz", "c", "?juz=3"), ["a", "b"]);
    expect([kept.on, paths(kept), kept.screens[1]!.location.search]).toEqual([on, ["/", "/quran/hifz"], "?juz=3"]);
    kept = go(kept, at("/sources", "d"), ["a", "b", "c"]);
    kept = go(kept, at("/quran/hifz", "c", "?juz=3"), ["a", "b"]);
    kept = go(kept, at("/quran/hifz", "b"), ["a"]);
    expect([kept.on, kept.screens.find((s) => s.id === on)!.keys]).toEqual([on, ["b"]]);
  });

  it("the same screen as the reader and the mushaf go on by themselves (tests/recitationGoesOn.test.tsx)", () => {
    for (const path of [["/quran/read/112", "/quran/read/113"], ["/quran/page/50", "/quran/page/51"], ["/quran/page", "/quran/page/51"]]) {
      const from = go(go(NOTHING_KEPT, at("/", "a")), at(path[0]!, "b"), ["a"]);
      const kept = go(from, at(path[1]!, "c"), ["a"], true);
      expect([kept.on, paths(kept)]).toEqual([from.on, ["/", path[1]]]);
      expect(kept.screens[1]).toMatchObject({ keys: ["c"], sort: sortOf(path[1]!).sort, back: false });
      // Opened on top of it, it is another one: back finds this one as it was left.
      expect(go(from, at(path[1]!, "c"), ["a", "b"]).on).not.toBe(from.on);
    }
    // From one to the other, and the next of any other sort, is a new screen.
    for (const path of [["/quran/read/2", "/quran/page/2"], ["/hadith/1", "/hadith/2"], ["/quran/reading/1", "/quran/reading/2"]]) {
      const from = go(NOTHING_KEPT, at(path[0]!, "b"));
      expect(go(from, at(path[1]!, "c"), [], true).on).not.toBe(from.on);
    }
  });

  it("one of each sort: two of one would carry the same names", () => {
    const kept = [at("/", "a"), at("/hadith/1", "b"), at("/hadith/2", "c")].reduce((k, l) => go(k, l), NOTHING_KEPT);
    expect(paths(kept)).toEqual(["/", "/hadith/2"]);
  });

  it("never a session, a video or the compass", () => {
    for (const path of ["/quran/hifz/recite", "/quran/hifz/pocket", "/quran/hifz/lesson", "/quran/tajweed/session", "/video-library/watch/12", "/shorts", "/qibla"]) {
      const kept = go(go(go(NOTHING_KEPT, at("/", "a")), at(path, "b")), at("/settings", "c"));
      expect(paths(kept)).toEqual(["/", "/settings"]);
    }
  });

  it(`${KEEP} at most, and the one not seen for longest goes first`, () => {
    let kept = NOTHING_KEPT;
    for (let i = 0; i < KEEP; i++) kept = go(kept, at(`/${"abcdefghijkl"[i]}`, `k${i}`));
    kept = go(kept, at("/a", "k0"));
    kept = go(kept, at("/new", "n"));
    expect(kept.screens).toHaveLength(KEEP);
    expect(paths(kept)).toContain("/a");
    expect(paths(kept)).not.toContain("/b");
  });
});

// ── In the app ───────────────────────────────────────────────────────────────

const seen: string[] = [];
function Page({ name, children }: { name: string; children?: React.ReactNode }) {
  const { n } = useParams();
  const { pathname } = useLocation();
  const [text, setText] = React.useState("");
  React.useEffect(() => {
    seen.push(`${name} runs`);
    return () => void seen.push(`${name} rests`);
  }, [name]);
  return (
    <section aria-label={name}>
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <output>{`${pathname} ${n ?? ""}`}</output>
      {children}
    </section>
  );
}
const FRAMES: Frame[] = [
  { id: "reading", around: (screens) => <div className="reader">{screens}</div>, pages: <Route path="quran/read/:n" element={<Page name="reader" />} /> },
  {
    id: "app",
    around: (screens) => <main>{screens}</main>,
    pages: (
      <>
        <Route index element={<Page name="home" />} />
        <Route path="quran" element={<Page name="quran" />} />
        <Route path="quran/search" element={<Page name="search" />} />
        <Route path="quran/hifz/recite" element={<Page name="session" />} />
        <Route path="explore" element={<Page name="explore" />} />
        <Route path="*" element={<Page name="other" />} />
      </>
    ),
  },
];

let host: HTMLElement;
let root: Root | null = null;
const open = async (path = "/", options: { reopened?: boolean } = {}) => {
  resetAppHistoryForTests();
  window.history.replaceState(null, "", path);
  startAppHistory({ app: true, ...options });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root!.render(<AppRouter><KeptScreens frames={FRAMES} /></AppRouter>));
};
const move = async (how: () => void, path: string) => {
  await act(async () => {
    how();
    await vi.waitFor(() => expect(window.location.pathname + window.location.search).toBe(path));
  });
};
const push = (path: string) => move(() => appNavigator.push(path), path);
const back = (path: string) => move(() => void pageBack(), path);
const tab = (path: string, lands = path) => move(() => openTab(path, ufuqTabFor), lands);
const field = () => screenOnGlass()!.querySelector("input")!;
const type = (words: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), words);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
const shown = () => screenOnGlass()!.querySelector("output")!.textContent!.trim();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  seen.length = 0;
  localStorage.removeItem("athar_open_v1");
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetAppHistoryForTests();
});

describe("going on and coming back", () => {
  it("finds what was typed, in another frame too", async () => {
    await open();
    await push("/quran/search");
    await type("صبر");
    await push("/quran/read/2");
    expect(shown()).toBe("/quran/read/2 2");
    await back("/quran/search");
    expect([shown(), field().value]).toEqual(["/quran/search", "صبر"]);
  });

  it("lets the page beneath rest meanwhile, and wakes it again", async () => {
    await open();
    await push("/explore");
    expect(seen).toEqual(["home runs", "home rests", "explore runs"]);
    await back("/");
    expect(seen.slice(3)).toEqual(["explore rests", "home runs"]);
  });

  it("each page goes on seeing its own address", async () => {
    await open();
    await push("/explore");
    await push("/quran");
    expect([...document.querySelectorAll("output")].map((o) => o.textContent!.trim())).toEqual(["/", "/explore", "/quran"]);
  });

  it("opens a page anew once it has been left for good", async () => {
    await open();
    await push("/explore");
    await type("دعاء");
    await back("/");
    await push("/explore");
    expect(field().value).toBe("");
  });

  it("does not keep a session", async () => {
    await open();
    await push("/quran/hifz/recite");
    await push("/quran");
    expect(document.querySelectorAll(".screen")).toHaveLength(2);
    await move(() => endAt("/"), "/");
  });

  it("draws the app anew in another design, and only the page on the glass", async () => {
    await open();
    await push("/explore");
    await type("دعاء");
    const { prefs, setPrefs } = useNoorStore.getState();
    await act(async () => setPrefs({ designMode: prefs.designMode === "ufuq" ? "classic" : "ufuq" }));
    expect([...document.querySelectorAll("output")].map((o) => o.textContent!.trim())).toEqual(["/explore"]);
    await act(async () => setPrefs({ designMode: prefs.designMode }));
  });
});

describe("the bottom bar", () => {
  it("keeps what is open in each place", async () => {
    await open();
    await tab("/quran");
    await push("/quran/search");
    await type("نور");
    await tab("/explore");
    await type("سفر");
    await tab("/quran", "/quran/search");
    expect(field().value).toBe("نور");
    await tab("/explore");
    expect(field().value).toBe("سفر");
    // Still beside one another: back from any of them is the home.
    await back("/");
  });

  it("goes to the first screen of the place that is open, as it was left", async () => {
    await open();
    await tab("/quran");
    await type("الكهف");
    await push("/quran/search");
    await tab("/quran");
    expect([shown(), field().value]).toEqual(["/quran", "الكهف"]);
  });

  it("finds a first screen again that back had left for the home", async () => {
    await open();
    await tab("/explore");
    await type("سفر");
    await back("/");
    await tab("/explore");
    expect(field().value).toBe("سفر");
  });

  it("finds the home in its place when that is what was seen there last", async () => {
    await open();
    await push("/c/morning");
    await tab("/quran");
    await back("/");
    await tab("/quran");
    await tab("/");
  });

  it("goes to the first screen that waits, from a page of the same place opened elsewhere", async () => {
    await open();
    await tab("/explore");
    await type("سفر");
    await back("/");
    await push("/asma");
    await tab("/explore");
    expect(field().value).toBe("سفر");
    await back("/");
  });

  it("knows a first screen by its new address as well", async () => {
    await open();
    await tab("/explore");
    await type("سفر");
    await move(() => appNavigator.replace("/explore?of=duas"), "/explore?of=duas");
    await back("/");
    await tab("/explore", "/explore?of=duas");
    expect(field().value).toBe("سفر");
  });

  it("the home's place too: a chapter of adhkar left open in it", async () => {
    await open();
    await push("/c/morning");
    await type("٣");
    await tab("/quran");
    await tab("/", "/c/morning");
    expect(field().value).toBe("٣");
    await back("/");
  });
});

describe("a phone that closed the app", () => {
  const close = async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    await act(async () => root!.unmount());
    root = null;
    host.remove();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    sessionStorage.clear();
  };
  const readAndClose = async () => {
    await open();
    await tab("/quran");
    await tab("/explore");
    await push("/hadith/bukhari/7");
    await close();
  };

  it("opens it where it was, with what lay beneath and in the other places", async () => {
    await readAndClose();
    await open("/", { reopened: true });
    expect(shown()).toBe("/hadith/bukhari/7");
    await tab("/quran");
    await tab("/explore", "/hadith/bukhari/7");
    await back("/explore");
    await back("/");
  });

  it("opens at the home when the person had closed it, or after half an hour", async () => {
    await readAndClose();
    await open("/");
    expect(shown()).toBe("/");
    await close();
    await readAndClose();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + REOPEN_MS + 1000);
    await open("/", { reopened: true });
    expect(shown()).toBe("/");
  });

  it("opens a widget's page when one was touched", async () => {
    await readAndClose();
    await open("/qadaa", { reopened: true });
    expect(shown()).toBe("/qadaa");
    await back("/");
  });

  it("does not open a session again, nor twice what brought it down", async () => {
    await open();
    await tab("/quran");
    await push("/quran/hifz/recite");
    await close();
    await open("/", { reopened: true });
    expect(shown()).toBe("/quran");
    // It went down before it was out of sight once more: from the home this time.
    await act(async () => root!.unmount());
    host.remove();
    await open("/", { reopened: true });
    expect(shown()).toBe("/");
  });
});

// ── What a page is given for it ──────────────────────────────────────────────

/** A page on the glass or out of sight, as KeptScreens does it. */
async function kept(page: React.ReactElement) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  const draw = (on: boolean) => act(async () => root!.render(<React.Activity mode={on ? "visible" : "hidden"}>{page}</React.Activity>));
  await draw(true);
  return { leave: () => draw(false), comeBack: () => draw(true) };
}

describe("what a page does as it is come back to", () => {
  it("reads again what another page may have changed", async () => {
    let saved = "one";
    const again = vi.fn();
    function Reads() {
      const [value] = useReread(() => saved);
      useOnReturn(again);
      return <p>{value}</p>;
    }
    const page = await kept(<Reads />);
    expect(again).not.toHaveBeenCalled();
    await page.leave();
    saved = "two";
    await page.comeBack();
    expect([host.textContent, again.mock.calls.length]).toEqual(["two", 1]);
  });

  it("goes to what its address names once, and again only for another", async () => {
    const goTo = vi.fn();
    const Goes = ({ to }: { to: string }) => {
      useAsItOpens(() => goTo(to), [to]);
      return null;
    };
    const page = await kept(<Goes to="a" />);
    await page.leave();
    await page.comeBack();
    expect(goTo.mock.calls).toEqual([["a"]]);
    await act(async () => root!.render(<React.Activity mode="visible"><Goes to="b" /></React.Activity>));
    expect(goTo.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("sets back for another hadith, and not for coming back", async () => {
    let note = "";
    const Note = ({ of }: { of: number }) => {
      const [draft, setDraft] = React.useState("");
      useOnChange(of, () => setDraft(""));
      note = draft;
      return <button onClick={() => setDraft("a thought")} />;
    };
    const page = await kept(<Note of={7} />);
    await act(async () => host.querySelector("button")!.click());
    await page.leave();
    await page.comeBack();
    expect(note).toBe("a thought");
    await act(async () => root!.render(<React.Activity mode="visible"><Note of={8} /></React.Activity>));
    expect(note).toBe("");
  });

  it("has what it loaded still, and asks again only for what failed", async () => {
    const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue("text");
    const drawn: string[] = [];
    function Loads() {
      const { value, loading, failed } = useLoadedFor("bukhari:7", load);
      drawn.push(value ?? (loading ? "loading" : failed ? "failed" : "nothing"));
      return null;
    }
    const page = await kept(<Loads />);
    expect(drawn.at(-1)).toBe("failed");
    await page.leave();
    await page.comeBack();
    expect(drawn.at(-1)).toBe("text");
    drawn.length = 0;
    await page.leave();
    await page.comeBack();
    expect([load.mock.calls.length, drawn.filter((d) => d !== "text")]).toEqual([2, []]);
  });

  it("looks for its parts on the page that is seen, not on those that wait", () => {
    document.body.innerHTML = `<div class="kept frame"><main id="a"><h1>waits</h1></main></div>
      <div class="kept frame" data-on><main id="b"><div class="kept screen"><h1>waits</h1></div><div class="kept screen" data-on><h1>seen</h1></div></main></div>
      <div style="display: none !important"><h1>a sheet of a page that waits</h1></div>`;
    expect(allOnGlass("h1").map((h) => h.textContent)).toEqual(["seen"]);
    expect([findOnGlass("main")!.id, screenOnGlass()!.textContent]).toEqual(["b", "seen"]);
    document.body.innerHTML = "";
  });

  it("finds a menu gone that was closing as its page was left, and nothing goes on without its page", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let drawn = "";
    function Menu({ open: shown }: { open: boolean }) {
      const { mounted, leaving } = usePresence(shown, 150);
      React.useLayoutEffect(() => { drawn = !mounted ? "gone" : leaving ? "closing" : "open"; });
      return null;
    }
    root = createRoot(document.createElement("div"));
    const draw = (shown: boolean, seen = true) => act(async () => root!.render(<React.Activity mode={seen ? "visible" : "hidden"}><Menu open={shown} /></React.Activity>));
    await draw(true);
    await draw(false);
    expect([drawn, vi.getTimerCount()]).toEqual(["closing", 1]);
    await draw(false, false);
    expect(vi.getTimerCount()).toBe(0);
    await draw(false);
    expect(drawn).toBe("gone");
    // By itself it takes its time, and it can be opened and closed again.
    await draw(true);
    await draw(false);
    expect(drawn).toBe("closing");
    await act(async () => vi.advanceTimersByTime(150));
    expect(drawn).toBe("gone");
    vi.useRealTimers();
  });

  it("lets a sky rest a while before it ends", () => {
    vi.useFakeTimers();
    const end = vi.fn();
    const resting = new Resting<string>(end);
    resting.put("sky");
    expect([resting.take(), resting.take()]).toEqual(["sky", null]);
    vi.advanceTimersByTime(600_000);
    expect(end).not.toHaveBeenCalled();
    resting.put("sky");
    vi.advanceTimersByTime(600_000);
    expect(end.mock.calls).toEqual([["sky"]]);
    resting.put("old");
    expect(resting.take((it) => it === "new")).toBeNull();
    expect(end).toHaveBeenLastCalledWith("old");
  });
});
