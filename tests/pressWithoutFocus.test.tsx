// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pressWithoutFocus } from "@/lib/pressWithoutFocus";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root.render(
    <>
      <input />
      <div onMouseDown={pressWithoutFocus}><p>ذكر</p><button type="button"><span>اضغط للعدّ</span></button></div>
    </>,
  ));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** Presses it, and says whether the browser may still give it the focus. */
function mayFocus(where: string, finger: boolean) {
  const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  Object.defineProperty(press, "sourceCapabilities", { value: { firesTouchEvents: finger } });
  return host.querySelector(where)!.dispatchEvent(press);
}

describe("a finger's press on a dhikr card", () => {
  it("does not give a button the focus, which holds Android's page up", () => {
    expect(mayFocus("button span", true)).toBe(false);
  });

  it("leaves a mouse, and everything that is not a button, as they are", () => {
    expect(mayFocus("button span", false)).toBe(true);
    expect(mayFocus("p", true)).toBe(true);
  });

  it("still takes the focus from a field that is being typed in, so its keyboard closes", () => {
    host.querySelector("input")!.focus();
    expect(mayFocus("button span", true)).toBe(true);
  });

  it("is what every dhikr card does", () => {
    expect(readFileSync("src/components/dhikr/DhikrCard.tsx", "utf8")).toContain("onMouseDown={pressWithoutFocus}");
  });
});
