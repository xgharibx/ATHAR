// @vitest-environment jsdom
/**
 * A tap on a dhikr redraws that dhikr, not the whole list. On a long list
 * (346 cards) the tap that finished a dhikr took more than half a second to
 * show, because every card, the page and the whole app were redrawn with it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as React from "react";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const celebrations = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/celebrate", () => ({
  celebrate: vi.fn(async () => { celebrations.calls += 1; }),
  preloadCelebration: vi.fn(),
}));

import { DhikrCard } from "@/components/dhikr/DhikrCard";
import { sectionStarted } from "@/lib/dhikrItemIdentity";
import { useNoorStore } from "@/store/noorStore";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  localStorage.clear();
  celebrations.calls = 0;
  useNoorStore.setState((state) => ({
    ...state,
    progress: {},
    sectionResume: {},
    lastCelebrationAt: 0,
    prefs: { ...state.prefs, autoAdvanceDhikr: false, enableHaptics: false },
  }));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const items = [0, 1, 2].map((i) => ({ text: `ذكر ${i}`, count: 1, count_description: "", minimal: false }));

/** Three cards, each in a Profiler that counts how often it is drawn. */
function renderList(commits: number[]) {
  const onCounted = () => undefined;
  act(() => {
    root!.render(createElement(React.Fragment, null, items.map((item, i) =>
      createElement(React.Profiler, { id: `card-${i}`, key: i, onRender: () => { commits[i] += 1; } },
        createElement(DhikrCard, { sectionId: "sunan_test", index: i, item, position: i, onCounted })),
    )));
  });
}
const countButtons = () => [...container!.querySelectorAll<HTMLButtonElement>('button[aria-label^="اضغط للعدّ"]')];

describe("finishing a dhikr", () => {
  it("redraws that card only, not the others", () => {
    const commits = [0, 0, 0];
    renderList(commits);
    const before = [...commits];

    act(() => { countButtons()[0].click(); });
    act(() => { vi.advanceTimersByTime(50); });

    expect(useNoorStore.getState().progress["sunan_test:0"]).toBe(1);
    expect(commits[0]).toBeGreaterThan(before[0]);
    expect(commits[1]).toBe(before[1]);
    expect(commits[2]).toBe(before[2]);
    // It celebrated, and recorded when.
    expect(useNoorStore.getState().lastCelebrationAt).toBeGreaterThan(0);
  });

  it("celebrates when it is finished, not when a finished card appears", async () => {
    useNoorStore.setState({ progress: { "sunan_test:1": 1 } });
    vi.setSystemTime(new Date("2026-12-07T08:00:00"));
    const commits = [0, 0, 0];
    renderList(commits);
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(celebrations.calls).toBe(0);
    expect(useNoorStore.getState().lastCelebrationAt).toBe(0);

    act(() => { countButtons()[0].click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(celebrations.calls).toBeGreaterThan(0);
  });
});

describe("the app watches two yes/no answers, not every count", () => {
  it("tells whether a section has been started", () => {
    expect(sectionStarted({}, {}, "morning")).toBe(false);
    expect(sectionStarted({ "evening:0": 3 }, {}, "morning")).toBe(false);
    expect(sectionStarted({ "morning:0": 0 }, {}, "morning")).toBe(false);
    expect(sectionStarted({ "morning:2": 1 }, {}, "morning")).toBe(true);
    // A key carried over from an older layout does not count as today's start.
    expect(sectionStarted({ "morning:2": 1 }, { "morning:2": true }, "morning")).toBe(false);
    // A section whose id starts like another one is not confused with it.
    expect(sectionStarted({ "morning_extra:0": 1 }, {}, "morning")).toBe(false);
  });

  it("no screen that stays on while counting watches the whole count map", () => {
    const wholeMap = /useNoorStore\(\(s\) => s\.progress\)/;
    expect(read("src/App.tsx")).not.toMatch(wholeMap);
    expect(read("src/components/layout/AppShell.tsx")).not.toMatch(wholeMap);
    expect(read("src/components/dhikr/DhikrCard.tsx")).not.toMatch(/useNoorStore\(\(s\) => s\.lastCelebrationAt\)/);
  });

  it("the side menu is mounted only on wide screens", () => {
    expect(read("src/components/layout/AppShell.tsx")).toMatch(/\{wide && <SidebarContent \/>\}/);
  });

  it("the list page hands the cards the same items between redraws", () => {
    const page = read("src/pages/Category.tsx");
    expect(page).toMatch(/items=\{sectionItems\}/);
    expect(page).not.toMatch(/items=\{section\.content\.map/);
  });
});

describe("frosted surfaces slide rather than fade (round 2)", () => {
  it("the Mushaf's bars slide out of view without fading", () => {
    const css = read("src/quran2/quran2.css");
    const hidden = css.slice(css.indexOf(".q2-mushaf.is-full:not(.has-chrome) .q2-mchrome"));
    const block = hidden.slice(0, hidden.indexOf("}"));
    expect(block).toMatch(/visibility: hidden/);
    expect(block).not.toMatch(/opacity/);
  });

  it("the «أفق» now-playing bar slides in without fading", () => {
    const shell = read("src/components/ufuq/UfuqShell.tsx");
    const at = shell.indexOf("initial={{ y: 64 }}");
    expect(at).toBeGreaterThan(-1);
    expect(shell.slice(at, at + 120)).not.toMatch(/opacity/);
  });
});
