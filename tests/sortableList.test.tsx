// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SortableList, type SortableItem } from "@/components/ui/SortableList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ITEMS: SortableItem[] = ["أ", "ب", "ج", "د"].map((t, i) => ({ id: String(i), title: `ذكر ${t}`, meta: "مرة واحدة" }));

function Harness({ onMove }: { onMove: (from: number, to: number) => void }) {
  const [items, setItems] = React.useState(ITEMS);
  return (
    <SortableList
      label="ترتيب"
      items={items}
      onMove={(from, to) => {
        onMove(from, to);
        setItems((list) => {
          const next = [...list];
          const [moved] = next.splice(from, 1);
          next.splice(to, 0, moved!);
          return next;
        });
      }}
    />
  );
}

describe("SortableList", () => {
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
  });

  it("moves a row with the arrow keys on its grip, keeps focus on it and says where it went", () => {
    const onMove = vi.fn();
    act(() => root.render(<Harness onMove={onMove} />));
    const grips = () => [...host.querySelectorAll<HTMLButtonElement>(".sortable-grip")];
    expect(grips()).toHaveLength(4);
    grips()[0]!.focus();
    act(() => { grips()[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(onMove).toHaveBeenCalledWith(0, 1);
    const titles = [...host.querySelectorAll(".sortable-title")].map((t) => t.textContent);
    expect(titles).toEqual(["ذكر ب", "ذكر أ", "ذكر ج", "ذكر د"]);
    expect(document.activeElement).toBe(grips()[1]);
    expect(host.querySelector("[aria-live]")!.textContent).toBe("نُقل إلى الموضع ٢ من ٤");
    // The ends do not move further.
    act(() => { grips()[3]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("drags with transforms only, holds scrolling while a row is held, and has a grip the finger can own", () => {
    const src = readFileSync("src/components/ui/SortableList.tsx", "utf8");
    expect(src).toMatch(/translate3d\(0, \$\{dy\}px, 0\) scale\(1\.03\)/);
    expect(src).toMatch(/addEventListener\("touchmove", preventScroll, \{ passive: false \}\)/);
    expect(src).toMatch(/LONG_PRESS_MS = 320/);
    const css = readFileSync("src/styles/sortable.css", "utf8");
    expect(css).toMatch(/\.sortable-grip \{[^}]*touch-action: none/);
    expect(css).toMatch(/\.sortable-grip \{[^}]*width: 44px;[^}]*height: 44px/);
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
    // Moving a dhikr never vibrates: only counting does.
    expect(src).not.toMatch(/haptic|vibrate/i);
  });

  it("is offered from the adhkar list's extra options, as a sheet", () => {
    const list = readFileSync("src/components/dhikr/DhikrList.tsx", "utf8");
    expect(list).toMatch(/setOrderOpen\(true\)/);
    expect(list).toMatch(/<SortableList/);
    expect(list).toMatch(/moveSectionItem\(props\.sectionId, from, to, props\.items\.length\)/);
    expect(list).not.toMatch(/reorderMode|SHOW_REORDER/);
  });
});
