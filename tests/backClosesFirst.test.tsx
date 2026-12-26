// @vitest-environment jsdom
/**
 * Back closes what is open first, whoever asks: the browser's own button too,
 * which has gone by then and is sent back, and the iPhone's swipe, which is the
 * app's own while something is open.
 */
import { Capacitor } from "@capacitor/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appNavigator, listenToMoves, resetAppHistoryForTests, startAppHistory } from "@/lib/appHistory";
import { pushBack } from "@/lib/backStack";
import { backSwipeFor } from "@/lib/backSwipe";

const place = () => `${window.location.pathname} ${(window.history.state as { idx: number }).idx}`;
const settled = () => new Promise((r) => setTimeout(r, 60));
/** Something open, which closes when it is asked to. */
function sheet(kind?: "mode") {
  const closed = vi.fn();
  const off = pushBack(() => { closed(); off(); }, undefined, kind);
  return closed;
}

beforeEach(() => {
  resetAppHistoryForTests();
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  window.history.replaceState(null, "", "/");
  startAppHistory({ app: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetAppHistoryForTests();
});

describe("the browser's back", () => {
  it("closes the sheet and stays; the next one goes back", async () => {
    const moves: string[] = [];
    listenToMoves((m) => moves.push(m.location.pathname));
    appNavigator.push("/hadith");
    for (const kind of [undefined, "mode"] as const) {
      const closed = sheet(kind);
      window.history.back();
      await settled();
      expect([closed.mock.calls.length, place()]).toEqual([1, "/hadith 1"]);
    }
    // The page beneath was never shown.
    expect(new Set(moves)).toEqual(new Set(["/hadith"]));
    window.history.back();
    await settled();
    expect([place(), moves.at(-1)]).toEqual(["/ 0", "/"]);
  });

  it("goes forward as it is asked to, whatever is open", async () => {
    appNavigator.push("/hadith");
    window.history.back();
    await settled();
    const closed = sheet();
    window.history.forward();
    await settled();
    expect([closed.mock.calls.length, place()]).toEqual([0, "/hadith 1"]);
    closed.mockClear();
    window.__atharBackClose!();
  });

  it("in Chrome is asked before it goes, also on the first page of a visit", () => {
    const watchers: Array<{ onclose: (() => void) | null; destroy: () => void }> = [];
    vi.stubGlobal("CloseWatcher", class { onclose = null; destroy = vi.fn(); constructor() { watchers.push(this); } });
    const under = sheet();
    const top = sheet();
    expect(watchers).toHaveLength(1);
    watchers[0]!.onclose!();
    expect([top.mock.calls.length, under.mock.calls.length, watchers.length]).toEqual([1, 0, 2]);
    window.__atharBackClose!();
    expect(under).toHaveBeenCalledTimes(1);
    expect(watchers[1]!.destroy).toHaveBeenCalled();
    // A mode of the page answers to back, and leaves Escape to the page. And the app hears its phone itself.
    sheet("mode");
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    sheet();
    expect(watchers).toHaveLength(2);
    window.__atharBackClose!();
    window.__atharBackClose!();
  });
});

describe("the iPhone's swipe", () => {
  it("is for what is open, on every page, and for the page only when nothing is", () => {
    const none = { covers: 0, modes: 0 };
    expect(backSwipeFor("/hadith", none)).toEqual({ enabled: true, follow: false });
    expect(backSwipeFor("/quran/read/2", none)).toEqual({ enabled: false, follow: false });
    for (const path of ["/hadith", "/quran/read/2", "/"]) expect(backSwipeFor(path, { covers: 1, modes: 0 })).toEqual({ enabled: false, follow: true });
    // A quiz is left by it; counting in focus, a finger may touch the edge.
    expect(backSwipeFor("/quran-vocab", { covers: 0, modes: 1 })).toEqual({ enabled: false, follow: true });
    expect(backSwipeFor("/sebha", { covers: 0, modes: 1 })).toEqual({ enabled: false, follow: false });
  });
});
