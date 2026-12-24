/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AT_REST_MS, onPageMoving } from "@/lib/pageMoving";

describe("whether the page is on the move", () => {
  let now = 0;
  let off = () => {};
  const heard: boolean[] = [];
  const wait = (ms: number) => {
    now += ms;
    vi.advanceTimersByTime(ms);
  };
  const scroll = (el: EventTarget = document) => el.dispatchEvent(new Event("scroll"));
  beforeEach(() => {
    now = 10_000;
    heard.length = 0;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(performance, "now").mockImplementation(() => now);
    off = onPageMoving((moving) => heard.push(moving));
  });
  afterEach(() => {
    off();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("says so once as it starts, and once when it has come to rest", () => {
    document.dispatchEvent(new Event("touchstart"));
    for (let i = 0; i < 30; i++) {
      scroll();
      wait(16);
    }
    expect(heard).toEqual([true]);
    wait(AT_REST_MS);
    expect(heard).toEqual([true, false]);
  });

  it("goes on for as long as a page that was let go still runs", () => {
    document.dispatchEvent(new Event("touchend"));
    for (let i = 0; i < 400; i++) {
      scroll();
      wait(16);
    }
    expect(heard).toEqual([true]);
  });

  it("counts a list inside the page too", () => {
    const list = document.body.appendChild(document.createElement("div"));
    document.dispatchEvent(new Event("wheel"));
    scroll(list);
    expect(heard).toEqual([true]);
    list.remove();
  });

  it("lets a page that scrolls by itself pass", () => {
    scroll();
    document.dispatchEvent(new Event("touchend"));
    wait(5000);
    scroll();
    expect(heard).toEqual([]);
  });
});
