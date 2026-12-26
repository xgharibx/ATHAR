// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { SwipeRow } from "@/components/ui/SwipeRow";
import { PressMenu } from "@/components/ui/PressMenu";
import { backSwipeAllowed } from "@/lib/backSwipe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const read = (p: string) => readFileSync(p, "utf8");

describe("iOS-style touches", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    document.body.innerHTML = "";
  });

  it("segmented control: one radio group whose thumb follows the choice", () => {
    function Demo() {
      const [v, setV] = React.useState<"a" | "b" | "c">("a");
      return <SegmentedControl label="عرض" value={v} onChange={setV} options={[{ value: "a", label: "أ" }, { value: "b", label: "ب" }, { value: "c", label: "ج" }]} />;
    }
    act(() => root.render(<Demo />));
    const group = host.querySelector<HTMLElement>("[role=radiogroup]")!;
    expect(group.style.getPropertyValue("--seg-i")).toBe("0");
    act(() => host.querySelectorAll<HTMLButtonElement>("[role=radio]")[2]!.click());
    expect(group.style.getPropertyValue("--seg-i")).toBe("2");
    expect(host.querySelector("[aria-checked=true]")!.textContent).toBe("ج");
  });

  it("rolling digits: a strip per digit at its place, and the plain number for screen readers", () => {
    act(() => root.render(<RollingNumber value={307} />));
    const strips = [...host.querySelectorAll<HTMLElement>(".rolling-strip")].map((s) => s.style.transform);
    expect(strips).toEqual(["translate3d(0px, -30%, 0px)", "translate3d(0px, 0%, 0px)", "translate3d(0px, -70%, 0px)"]);
    expect(host.querySelector(".sr-only")!.textContent).toBe("307");
  });

  it("swipe row: its actions are real buttons, and reaching one by keyboard opens the row", () => {
    const remove = vi.fn();
    act(() => root.render(<SwipeRow actions={[{ key: "rm", label: "إزالة", tone: "danger", onClick: remove }]}><button type="button">الصف</button></SwipeRow>));
    const action = host.querySelector<HTMLButtonElement>(".swipe-action")!;
    act(() => action.focus());
    expect(host.querySelector(".swipe-row")!.classList.contains("is-open")).toBe(true);
    act(() => action.click());
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("press menu: a menu of actions over a preview; Escape closes it", () => {
    const onClose = vi.fn();
    const copy = vi.fn();
    act(() => root.render(<PressMenu open onClose={onClose} label="خيارات" preview={<p>نص</p>} actions={[{ key: "c", label: "نسخ", onClick: copy }]} />));
    const items = [...document.querySelectorAll("[role=menuitem]")];
    expect(items.map((i) => i.textContent)).toEqual(["نسخ"]);
    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(onClose).toHaveBeenCalled();
    act(() => (items[0] as HTMLButtonElement).click());
    expect(copy).toHaveBeenCalled();
  });

  it("iPhone edge swipe back: off where a sideways swipe means something else", () => {
    expect(backSwipeAllowed("/")).toBe(false);
    expect(backSwipeAllowed("/quran/page/5")).toBe(false);
    expect(backSwipeAllowed("/quran/read/2")).toBe(false);
    expect(backSwipeAllowed("/c/morning")).toBe(false);
    expect(backSwipeAllowed("/hadith/bukhari/1")).toBe(true);
    expect(backSwipeAllowed("/settings")).toBe(true);
    const swift = read("ios/App/App/AtharBridgeViewController.swift");
    expect(swift).toMatch(/registerPluginInstance\(BackSwipePlugin\(\)\)/);
    // Turned off at its edges: WebKit keeps the picture shown under the swipe only while the whole of it is allowed.
    expect(swift).toMatch(/allowsBackForwardNavigationGestures = true[\s\S]*edge\.isEnabled = enabled/);
    expect(swift).toMatch(/if edges\.isEmpty \{ webView\.allowsBackForwardNavigationGestures = enabled \}/);
    expect(read("src/App.tsx")).toMatch(/syncBackSwipe\(location\.pathname\)/);
  });

  it("knows by itself that the person closed the app: iOS forgets the saved state only a few seconds later", () => {
    const app = read("ios/App/App/AppDelegate.swift");
    const body = (name: string) => app.slice(app.indexOf(name), app.indexOf("\n    }\n", app.indexOf(name)));
    expect(body("func applicationWillTerminate")).toContain("set(true, forKey: Self.closedByPerson)");
    expect(body("shouldRestoreSecureApplicationState")).toContain("reopened = !UserDefaults.standard.bool(forKey: Self.closedByPerson)");
    // Forgotten at the next start, once that has been asked.
    expect(body("didFinishLaunchingWithOptions")).toContain("removeObject(forKey: Self.closedByPerson)");
  });

  it("every Modal sheet can be pulled down and slides away; all share one spring", () => {
    const modal = read("src/components/ui/Modal.tsx");
    expect(modal).toMatch(/useSheetDrag\(\{ sheet: sheetRef, handle: handleRef, backdrop: backdropRef/);
    expect(modal).toMatch(/slideSheetOut\(sheetRef\.current, backdropRef\.current, done\)/);
    expect(modal).toMatch(/data-sheet-handle=""/);
    const css = read("src/styles/globals.css");
    expect(css).toMatch(/--spring: cubic-bezier\(0\.32, 0\.72, 0, 1\)/);
    expect(css).toMatch(/--animate-athar-modal-sheet: athar-modal-sheet/);
    expect(read("src/styles/ufuq.css")).toMatch(/--u-spring: var\(--(ease-)?spring/);
  });

  it("banners at the top can be flicked away; the classic top bar takes the page title when scrolled", () => {
    expect(read("src/main.tsx")).toMatch(/\{\(t\) => <SwipeBanner t=\{t\} \/>\}/);
    expect(read("src/components/layout/AppShell.tsx")).toMatch(/useCompactTitle\(location\.pathname, topBarRef\)/);
  });

  it("a dhikr card's long press opens the menu, and a scroll does not", () => {
    const card = read("src/components/dhikr/DhikrCard.tsx");
    expect(card).toMatch(/setMenuOpen\(true\);\s*\}, 600\);/);
    expect(card).toMatch(/onTouchMove=\{\(e\) => \{[\s\S]*?clearTimeout\(longPressTimerRef\.current\)/);
    expect(card).toMatch(/<PressMenu/);
  });

  it("«أفق»: the design switch shows at the top of the tabs' screens, not only after scrolling", () => {
    expect(read("src/styles/ufuq.css")).toMatch(/\.u-topbar\.is-root \.u-topbar-title \{\s*opacity: 1;/);
  });
});
