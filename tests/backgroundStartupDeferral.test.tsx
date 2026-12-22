/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markStartupReady } from "@/lib/startup";

const state = vi.hoisted(() => ({ prefs: { enable3D: true, reduceMotion: false, clearReading: false, theme: "forest", transparentMode: false } }));
const sky = vi.hoisted(() => ({ props: undefined as { ready: boolean; moving: boolean; meteors: boolean } | undefined }));
vi.mock("@/store/noorStore", () => ({ useNoorStore: (selector: (value: typeof state) => unknown) => selector(state) }));
vi.mock("@/components/background/LivingSky", () => ({ default: (props: { ready: boolean; moving: boolean; meteors: boolean }) => {
  sky.props = props;
  return createElement("div", { "data-living-sky": "" });
} }));
import { NoorBackground } from "@/components/background/NoorBackground";

let root: Root | undefined;
let idleCallbacks: Array<() => void>;
let requestIdle: ReturnType<typeof vi.fn>;
let cancelIdle: ReturnType<typeof vi.fn>;
let getContext: ReturnType<typeof vi.spyOn>;
const shown = () => document.querySelector("[data-living-sky]");
const render = (home = false) => act(async () => root!.render(createElement(NoorBackground, { home })));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  document.body.innerHTML = '<div id="app-loader"></div><div id="test-root"></div>';
  idleCallbacks = [];
  requestIdle = vi.fn((callback: () => void) => { idleCallbacks.push(callback); return idleCallbacks.length; });
  cancelIdle = vi.fn();
  vi.stubGlobal("requestIdleCallback", requestIdle);
  vi.stubGlobal("cancelIdleCallback", cancelIdle);
  getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  Object.assign(state.prefs, { enable3D: true, reduceMotion: false, clearReading: false, theme: "forest" });
  document.documentElement.className = "forest";
  sky.props = undefined;
  root = createRoot(document.getElementById("test-root")!);
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  document.documentElement.className = "";
});

describe("optional background startup work", () => {
  it("shows the still sky once the page is usable, and moves it only in a quiet moment after", async () => {
    await render();
    expect(shown()).toBeNull();
    expect(requestIdle).not.toHaveBeenCalled();
    await act(async () => markStartupReady());
    await vi.waitFor(() => expect(shown()).not.toBeNull());
    expect(sky.props!.ready).toBe(false);
    expect(requestIdle).toHaveBeenCalledOnce();
    await act(async () => idleCallbacks[0]!());
    expect(sky.props).toMatchObject({ ready: true, moving: true });
    // Nothing of the graphics chip is touched by the background itself.
    expect(getContext).not.toHaveBeenCalled();
  });

  it("does not schedule a background that unmounted before readiness", async () => {
    await render();
    act(() => root!.unmount());
    root = undefined;
    markStartupReady();
    expect(requestIdle).not.toHaveBeenCalled();
  });

  it("cancels scheduled work on unmount after readiness", async () => {
    markStartupReady();
    await render();
    expect(requestIdle).toHaveBeenCalledOnce();
    act(() => root!.unmount());
    root = undefined;
    expect(cancelIdle).toHaveBeenCalledWith(1);
    sky.props = undefined;
    act(() => idleCallbacks[0]!());
    expect(sky.props).toBeUndefined();
  });

  it.each([{ reduceMotion: true }, { enable3D: false }, { clearReading: true }])("leaves the sky standing still for %j", async (prefs) => {
    Object.assign(state.prefs, prefs);
    markStartupReady();
    await render();
    await vi.waitFor(() => expect(shown()).not.toBeNull());
    await act(async () => idleCallbacks[0]!());
    expect(sky.props).toMatchObject({ ready: true, moving: false });
    expect(getContext).not.toHaveBeenCalled();
  });

  it("starts its timeout fallback only after readiness when idle callbacks are unavailable", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    await render();
    act(() => vi.advanceTimersByTime(2000));
    expect(sky.props).toBeUndefined();
    await act(async () => markStartupReady());
    await act(async () => { await vi.advanceTimersByTimeAsync(1499); });
    expect(sky.props!.ready).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(sky.props!.ready).toBe(true);
  });

  it("tells the page which sky is behind it, only while it is there, and draws none over paper", async () => {
    markStartupReady();
    await render(true);
    expect(document.documentElement.dataset.sky).toBe("night");
    expect(sky.props!.meteors).toBe(true);
    await act(async () => { document.documentElement.className = "light waraq"; });
    expect(document.documentElement.dataset.sky).toBe("paper");
    expect(shown()).toBeNull();
    act(() => root!.unmount());
    root = undefined;
    expect(document.documentElement.dataset.sky).toBeUndefined();
  });
});
