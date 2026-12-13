// @vitest-environment jsdom
/**
 * The Quran section's bottom sheet: its ✕, Escape or a tap outside slide it
 * away (it is still drawn while it leaves, then gone); its top strip can be
 * held and pulled down, the sheet following the finger, closing when let go
 * far enough and springing back otherwise. It moves with the app's shared
 * sheet behaviour (useSheetDrag), so it follows the same rules as every sheet.
 */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Q2Sheet } from "@/quran2/components/ui";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let container: HTMLDivElement | null = null;

function Harness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = React.useState(true);
  return (
    <Q2Sheet
      open={open}
      onClose={() => {
        onClose();
        setOpen(false);
      }}
      label="الآية"
    >
      <p>محتوى</p>
    </Q2Sheet>
  );
}

function mount(onClose = vi.fn()) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(<Harness onClose={onClose} />));
  return onClose;
}
const sheet = () => document.querySelector<HTMLElement>(".q2-sheet");
const handle = () => document.querySelector<HTMLElement>("[data-sheet-handle]")!;
function pointer(type: string, y: number) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y }) as MouseEvent & { pointerId: number };
  Object.defineProperty(e, "pointerId", { value: 1 });
  act(() => {
    handle().dispatchEvent(e);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  // A real sheet's height: 600 px.
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 600 });
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  vi.useRealTimers();
});

describe("closing", () => {
  it("✕ slides the sheet away: still there while it leaves, then gone", () => {
    const onClose = mount();
    act(() => document.querySelector<HTMLButtonElement>(".q2-sheet-close")!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sheet()).not.toBeNull();
    expect(sheet()!.classList.contains("is-leaving")).toBe(true);
    expect(sheet()!.style.transform).toContain("100%");
    expect(sheet()!.textContent).toContain("محتوى");
    act(() => vi.advanceTimersByTime(300));
    expect(sheet()).toBeNull();
  });

  it("a tap outside and Escape close it the same way", () => {
    let onClose = mount();
    act(() => document.querySelector<HTMLElement>(".q2-sheet-back")!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(300));
    act(() => root!.unmount());
    onClose = mount();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("pulling the top strip", () => {
  it("follows the finger, and springs back when let go short", () => {
    const onClose = mount();
    pointer("pointerdown", 100);
    pointer("pointermove", 160);
    pointer("pointermove", 220);
    expect(sheet()!.style.transform).toBe("translate3d(0px, 120px, 0px)");
    act(() => vi.advanceTimersByTime(400));
    pointer("pointerup", 220);
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet()!.style.transform).toBe("");
  });

  it("closes when let go past about a third of the sheet", () => {
    const onClose = mount();
    pointer("pointerdown", 100);
    pointer("pointermove", 250);
    act(() => vi.advanceTimersByTime(400));
    pointer("pointermove", 320);
    pointer("pointerup", 320);
    // It slides the rest of the way, then closes, with nothing left to wait for.
    expect(sheet()!.style.transform).toContain("100%");
    act(() => vi.advanceTimersByTime(300));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
  });

  it("gives only a little when pulled up", () => {
    mount();
    pointer("pointerdown", 300);
    pointer("pointermove", 100);
    expect(sheet()!.style.transform).toBe("translate3d(0px, -14px, 0px)");
    pointer("pointerup", 100);
  });
});
