// @vitest-environment jsdom
/**
 * The Madina page fonts come after the phone app is installed: a moment after it
 * opens they are fetched in the background, from the page read last on to the
 * end and then from the first page; never on the website, when switched off, or
 * on a phone saving data; stopped in the background and resumed after.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ on: true }));
vi.mock("@capacitor/core", async (orig) => {
  const real = await orig<typeof import("@capacitor/core")>();
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => native.on, getPlatform: () => (native.on ? "ios" : "web") } };
});

const fonts = vi.hoisted(() => ({
  saved: 0,
  calls: [] as Array<{ order: readonly number[] | undefined; signal: AbortSignal | undefined }>,
  hold: null as null | Promise<void>,
}));
vi.mock("@/quran2/data/madina", () => ({
  madinaFontsSaved: async () => fonts.saved,
  saveMadinaFonts: async (_kind: string, onProgress: (n: number) => void, signal?: AbortSignal, order?: readonly number[]) => {
    fonts.calls.push({ order, signal });
    if (fonts.hold) await fonts.hold;
    if (signal?.aborted) return { saved: fonts.saved, total: 604 };
    onProgress(604);
    return { saved: 604, total: 604 };
  },
}));
vi.mock("@/quran2/data/meta", () => ({
  loadQuran2Meta: async () => ({}),
  // Al-Kahf 1 is on page 293.
  pageOf: (_m: unknown, s: number, a: number) => (s === 18 && a === 1 ? 293 : 1),
}));

async function fresh() {
  vi.resetModules();
  const mod = await import("@/quran2/data/madinaAutoDownload");
  const { useQ2Store } = await import("@/quran2/store");
  return { ...mod, useQ2Store };
}

// Each test's module adds its own page listeners: removed after the test, so tests stay apart.
const added: Array<{ target: EventTarget; type: string; fn: EventListenerOrEventListenerObject }> = [];
for (const target of [document, window] as EventTarget[]) {
  const add = target.addEventListener.bind(target);
  target.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
    added.push({ target, type, fn });
    add(type, fn, opts);
  }) as typeof target.addEventListener;
}

beforeEach(() => {
  native.on = true;
  fonts.saved = 0;
  fonts.calls = [];
  fonts.hold = null;
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
});
afterEach(() => {
  for (const { target, type, fn } of added.splice(0)) target.removeEventListener(type, fn);
  vi.useRealTimers();
  localStorage.clear();
});

describe("the download order", () => {
  it("covers every page once: from the page read last to the end, then from the first page", async () => {
    const { madinaDownloadOrder } = await fresh();
    const order = madinaDownloadOrder(293);
    expect(order).toHaveLength(604);
    expect(new Set(order).size).toBe(604);
    expect(order.slice(0, 3)).toEqual([293, 294, 295]);
    expect(order[604 - 293]).toBe(604);
    expect(order.slice(-2)).toEqual([291, 292]);
    expect(madinaDownloadOrder(0)[0]).toBe(1);
    expect(madinaDownloadOrder(9999)[0]).toBe(604);
  });
});

describe("in the phone apps", () => {
  it("starts a few seconds after the app opens, from where you read", async () => {
    const { startMadinaAutoDownload, madinaAutoState, useQ2Store } = await fresh();
    useQ2Store.setState({ lastRead: { s: 18, a: 1, at: 1 } });
    startMadinaAutoDownload();
    expect(fonts.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(4100);
    expect(fonts.calls).toHaveLength(1);
    expect(fonts.calls[0]!.order?.[0]).toBe(293);
    expect(madinaAutoState()).toEqual({ saved: 604, running: false });
  });

  it("does nothing once every page is on the device", async () => {
    fonts.saved = 604;
    const { startMadinaAutoDownload } = await fresh();
    startMadinaAutoDownload();
    await vi.advanceTimersByTimeAsync(4100);
    expect(fonts.calls).toHaveLength(0);
  });

  it("stays off when switched off, or when the phone asks apps to save data", async () => {
    let m = await fresh();
    m.useQ2Store.setState((st) => ({ prefs: { ...st.prefs, autoMadinaFonts: false } }));
    m.startMadinaAutoDownload();
    await vi.advanceTimersByTimeAsync(4100);
    expect(fonts.calls).toHaveLength(0);

    localStorage.clear();
    m = await fresh();
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true } });
    m.startMadinaAutoDownload();
    await vi.advanceTimersByTimeAsync(4100);
    expect(fonts.calls).toHaveLength(0);
    Object.defineProperty(navigator, "connection", { configurable: true, value: undefined });
  });

  it("stops when the app goes to the background and carries on when it is back", async () => {
    let release!: () => void;
    fonts.hold = new Promise<void>((r) => (release = r));
    const { startMadinaAutoDownload, madinaAutoState } = await fresh();
    startMadinaAutoDownload();
    await vi.advanceTimersByTimeAsync(4100);
    expect(madinaAutoState().running).toBe(true);
    const first = fonts.calls[0]!.signal!;

    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(first.aborted).toBe(true);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(madinaAutoState().running).toBe(false);

    fonts.hold = null;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fonts.calls).toHaveLength(2);
    expect(madinaAutoState()).toEqual({ saved: 604, running: false });
  });
});

describe("on the website", () => {
  it("never downloads by itself (each page's font is fetched as it is read)", async () => {
    native.on = false;
    const { startMadinaAutoDownload } = await fresh();
    startMadinaAutoDownload();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fonts.calls).toHaveLength(0);
  });
});
