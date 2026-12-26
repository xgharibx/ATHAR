// @vitest-environment jsdom
/** What is under a finger is marked for as long as it is there (src/lib/tapped.ts), for the styles of what is pressed. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followTouches } from "@/lib/tapped";

let stop = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<div role="button" id="card"><button id="star"><i id="icon"></i></button></div>
    <button id="off" disabled>off</button><button id="other">other</button><p id="words">words</p>`;
  stop = followTouches();
});
afterEach(() => { stop(); vi.useRealTimers(); });

const finger = (type: string, on: string, more: Partial<PointerEventInit> = {}) =>
  document.getElementById(on)!.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: more.clientX ?? 100, clientY: more.clientY ?? 100 }), {
    pointerId: more.pointerId ?? 1, pointerType: more.pointerType ?? "touch", isPrimary: more.isPrimary ?? true,
  }));
const pressed = () => [...document.querySelectorAll("[data-pressed]")].map((e) => e.id);

describe("what is under a finger", () => {
  it("is marked while it is held, and the innermost alone", () => {
    finger("pointerdown", "icon");
    expect(pressed()).toEqual([]);
    vi.advanceTimersByTime(50);
    expect(pressed()).toEqual(["star"]);
    vi.advanceTimersByTime(5000);
    expect(pressed()).toEqual(["star"]);
    finger("pointerup", "icon");
    vi.advanceTimersByTime(100);
    expect(pressed()).toEqual([]);
  });

  it("a quick tap is seen as well", () => {
    finger("pointerdown", "star");
    vi.advanceTimersByTime(20);
    finger("pointerup", "star");
    expect(pressed()).toEqual(["star"]);
    vi.advanceTimersByTime(100);
    expect(pressed()).toEqual([]);
  });

  it("a finger that scrolls presses nothing", () => {
    finger("pointerdown", "star");
    finger("pointermove", "star", { clientY: 84 });
    vi.advanceTimersByTime(300);
    expect(pressed()).toEqual([]);
    // Held first and then drawn away, or taken by the browser for its own scrolling.
    for (const [type, at] of [["pointermove", { clientY: 60 }], ["pointercancel", {}]] as const) {
      finger("pointerdown", "star");
      vi.advanceTimersByTime(100);
      expect(pressed()).toEqual(["star"]);
      finger(type, "star", at);
      expect(pressed()).toEqual([]);
      finger("pointerup", "star");
      vi.advanceTimersByTime(300);
      expect(pressed()).toEqual([]);
    }
  });

  it("the next one takes over, a second finger does not", () => {
    finger("pointerdown", "star");
    vi.advanceTimersByTime(50);
    finger("pointerdown", "words", { pointerId: 2, isPrimary: false });
    // (A second finger ends it: two of them zoom.)
    expect(pressed()).toEqual([]);
    finger("pointerdown", "star");
    finger("pointerup", "star");
    finger("pointerdown", "other");
    vi.advanceTimersByTime(50);
    expect(pressed()).toEqual(["other"]);
  });

  it("not what is switched off, nor words, nor under a mouse, which has «:active»", () => {
    finger("pointerdown", "off");
    vi.advanceTimersByTime(100);
    finger("pointerdown", "words");
    vi.advanceTimersByTime(100);
    finger("pointerdown", "star", { pointerType: "mouse" });
    vi.advanceTimersByTime(100);
    expect(pressed()).toEqual([]);
  });

  it("nothing stays marked when the app goes out of sight", () => {
    finger("pointerdown", "star");
    vi.advanceTimersByTime(100);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pressed()).toEqual([]);
  });
});
