// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const plugin = {
  setBackSwipe: vi.fn(async () => undefined),
  copyText: vi.fn(async () => ({ systemConfirms: true })),
  pickDate: vi.fn(async () => ({ value: "2026-11-20" })),
  pickTime: vi.fn(async () => ({ value: "05:30" })),
  setPullToRefresh: vi.fn(async () => undefined),
  endPullToRefresh: vi.fn(async () => undefined),
  vaultWrite: vi.fn(async () => undefined),
  vaultRemove: vi.fn(async () => undefined),
  vaultClear: vi.fn(async () => undefined),
  addListener: vi.fn(async () => ({ remove: vi.fn() })),
  confirm: vi.fn(async () => ({ ok: true })),
  prompt: vi.fn(async (): Promise<{ value?: string; cancelled?: boolean }> => ({ value: "قائمة الفجر" })),
  actionSheet: vi.fn(async () => ({ index: 1 })),
  pickOne: vi.fn(async () => ({ index: 2 })),
};
let native = true;
let platform: "ios" | "android" = "ios";
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => native,
    isPluginAvailable: () => native,
    getPlatform: () => (native ? platform : "web"),
  },
  registerPlugin: () => plugin,
}));

describe("native controls", () => {
  beforeEach(() => {
    native = true;
    platform = "ios";
    Object.values(plugin).forEach((f) => f.mockClear());
  });

  it("uses the phone's pickers in the app and offers «مسح» when there is a date", async () => {
    const { pickNativeDate, pickNativeTime } = await import("@/lib/nativeUI");
    expect(await pickNativeDate({ value: "2026-11-19", min: "2026-01-01" })).toBe("2026-11-20");
    expect(plugin.pickDate).toHaveBeenCalledWith({ value: "2026-11-19", min: "2026-01-01", clearable: true });
    expect(await pickNativeTime("05:00")).toBe("05:30");
    // The pickers are the phone's own, light or dark as the phone is: the app's look is not passed.
    document.documentElement.classList.add("light");
    await pickNativeTime("05:00");
    expect(plugin.pickTime).toHaveBeenLastCalledWith({ value: "05:00" });
    document.documentElement.classList.remove("light");
    plugin.pickDate.mockRejectedValueOnce(new Error("cancelled"));
    expect(await pickNativeDate({})).toBeNull();
  });

  it("asks with the phone's own alert in the app, and the app's sheet in a browser", async () => {
    const { askConfirm, askText } = await import("@/lib/appDialogs");
    expect(await askConfirm({ title: "حذف القائمة؟", body: "لا يمكن التراجع.", confirmLabel: "حذف", danger: true })).toBe(true);
    expect(plugin.confirm).toHaveBeenCalledWith({ title: "حذف القائمة؟", message: "لا يمكن التراجع.", confirmLabel: "حذف", danger: true });
    expect(await askText({ title: "اسم القائمة", initial: "قائمتي" })).toBe("قائمة الفجر");
    expect(plugin.prompt).toHaveBeenCalledWith({ title: "اسم القائمة", value: "قائمتي" });
    plugin.prompt.mockResolvedValueOnce({ cancelled: true });
    expect(await askText({ title: "اسم القائمة" })).toBeNull();
    // In a browser the plugin is never asked (the sheet answers there).
    native = false;
    plugin.confirm.mockClear();
    const pending = askConfirm({ title: "حذف؟" });
    expect(plugin.confirm).not.toHaveBeenCalled();
    void pending;
  });

  it("offers a choice of actions with the phone's own sheet: the index, or null when dismissed", async () => {
    const { nativeChoose } = await import("@/lib/nativeUI");
    expect(await nativeChoose({ title: "سورة الفاتحة", actions: [{ label: "أ" }, { label: "ب", destructive: true }] })).toBe(1);
    plugin.actionSheet.mockResolvedValueOnce({ index: -1 });
    expect(await nativeChoose({ actions: [{ label: "أ" }] })).toBeNull();
    native = false;
    expect(await nativeChoose({ actions: [{ label: "أ" }] })).toBeUndefined();
  });

  it("opens drop-down lists as the phone's own list, with the current choice", async () => {
    const { nativePickOne } = await import("@/lib/nativeUI");
    expect(await nativePickOne({ title: "السورة", options: ["الفاتحة", "البقرة", "آل عمران"], selected: 0 })).toBe(2);
    expect(plugin.pickOne).toHaveBeenCalledWith({ title: "السورة", options: ["الفاتحة", "البقرة", "آل عمران"], selected: 0 });
    plugin.pickOne.mockResolvedValueOnce({ index: -1 });
    expect(await nativePickOne({ options: ["أ"], selected: 0 })).toBeNull();
    plugin.pickOne.mockRejectedValueOnce(new Error("not implemented"));
    expect(await nativePickOne({ options: ["أ"], selected: 0 })).toBeUndefined();
    native = false;
    expect(await nativePickOne({ options: ["أ"], selected: 0 })).toBeUndefined();
  });

  it("on Android, menus, lists and questions stay the app's own sheets", async () => {
    platform = "android";
    const { hasNativeMenus, nativeChoose, nativeConfirm, nativeAskText, nativePickOne } = await import("@/lib/nativeUI");
    expect(hasNativeMenus()).toBe(false);
    expect(await nativePickOne({ options: ["أ"], selected: 0 })).toBeUndefined();
    expect(await nativeChoose({ actions: [{ label: "أ" }] })).toBeUndefined();
    expect(await nativeConfirm({ title: "حذف؟" })).toBeUndefined();
    expect(await nativeAskText({ title: "الاسم" })).toBeUndefined();
    expect(plugin.pickOne).not.toHaveBeenCalled();
    expect(plugin.actionSheet).not.toHaveBeenCalled();
    expect(plugin.confirm).not.toHaveBeenCalled();
  });

  it("keeps the web pickers in a browser", async () => {
    native = false;
    const { pickNativeDate, pickNativeTime } = await import("@/lib/nativeUI");
    expect(await pickNativeDate({})).toBeUndefined();
    expect(await pickNativeTime()).toBeUndefined();
  });

  it("copies natively and reports when the system confirmed it", async () => {
    const { writeClipboard } = await import("@/lib/nativeUI");
    expect(await writeClipboard("ذكر")).toBe(true);
    expect(plugin.copyText).toHaveBeenCalledWith({ text: "ذكر" });
  });

  it("turns the back swipe off and on", async () => {
    const { setBackSwipe } = await import("@/lib/nativeUI");
    await setBackSwipe(false);
    expect(plugin.setBackSwipe).toHaveBeenCalledWith({ enabled: false });
  });
});

describe("saved-data copy", () => {
  afterEach(() => vi.useRealTimers());

  it("mirrors saves shortly after, removals at once, and a clear entirely", async () => {
    vi.useFakeTimers();
    const { startNativeVault, __test } = await import("@/lib/nativeVault");
    startNativeVault();
    localStorage.setItem("noor_store_v1", "{\"a\":1}");
    localStorage.setItem("scroll_y:/quran", "120");
    expect(plugin.vaultWrite).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1600);
    expect(plugin.vaultWrite).toHaveBeenCalledWith({ key: "noor_store_v1", value: "{\"a\":1}" });
    expect(plugin.vaultWrite).not.toHaveBeenCalledWith(expect.objectContaining({ key: "scroll_y:/quran" }));
    localStorage.removeItem("noor_store_v1");
    expect(plugin.vaultRemove).toHaveBeenCalledWith({ key: "noor_store_v1" });
    localStorage.clear();
    expect(plugin.vaultClear).toHaveBeenCalled();
    expect(__test.pending.size).toBe(0);
  });
});

describe("keyboard inset", () => {
  it("publishes how much of the screen the keyboard covers", async () => {
    const listeners: Record<string, () => void> = {};
    const vv = { height: 844, offsetTop: 0, addEventListener: (e: string, cb: () => void) => (listeners[e] = cb), removeEventListener: () => {} };
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 844, configurable: true });
    const { startKeyboardInset } = await import("@/lib/keyboardInset");
    startKeyboardInset();
    expect(document.documentElement.style.getPropertyValue("--kb")).toBe("0px");
    vv.height = 500;
    listeners.resize!();
    expect(document.documentElement.style.getPropertyValue("--kb")).toBe("344px");
    expect(document.documentElement.hasAttribute("data-keyboard")).toBe(true);
  });
});
