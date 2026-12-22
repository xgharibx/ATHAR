/** @vitest-environment jsdom */
/**
 * The misbaha of the classic design: the string is the count of this round, the
 * day's stars are the day's log, and counting never waits for either.
 */
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BEADS, countedInRound, GAP, nearestTurn, placeAngle, placesMoved, PLACES, pull, STEP } from "@/components/sebha/misbahaMath";
import { CROSSING, flightAt, MOST_STARS, seatInSky, seatRound, standRound, starsFor, theRing } from "@/components/background/sky/dayStars";

const TOP = -Math.PI / 2;
const at = (place: number, count: number) => placeAngle(place, placesMoved(count));

describe("the string of beads", () => {
  it("starts with every bead waiting to the right of the gap, and the شاهد closing the string", () => {
    expect(at(0, 0)).toBeCloseTo(TOP + GAP / 2);
    expect(at(1, 0)).toBeCloseTo(TOP + GAP / 2 + STEP);
    expect(at(BEADS, 0)).toBeCloseTo(TOP + GAP / 2 + BEADS * STEP);
  });

  it("each count takes one bead across the gap", () => {
    // Just counted: the last place on the left of the gap.
    const left = TOP + GAP / 2 + (PLACES - 1) * STEP;
    for (const n of [1, 2, 17, 33]) expect(at(n - 1, n)).toBeCloseTo(left);
    // The next one waits at its right.
    for (const n of [1, 2, 17, 32]) expect(at(n, n)).toBeCloseTo(TOP + GAP / 2);
  });

  it("at 33 the شاهد waits at the gap; the 34th count takes it across with the first bead of a new round", () => {
    expect(at(BEADS, 33)).toBeCloseTo(TOP + GAP / 2);
    expect(placesMoved(33)).toBe(33);
    expect(placesMoved(34)).toBe(35);
    expect(at(0, 34)).toBeCloseTo(TOP + GAP / 2 + (PLACES - 1) * STEP);
    expect(at(BEADS, 34)).toBeCloseTo(TOP + GAP / 2 + (PLACES - 2) * STEP);
  });

  it("lights this round's beads: none, all thirty-three, one again, and at 100 three rounds and one", () => {
    expect([0, 1, 33, 34, 66, 67, 99, 100].map(countedInRound)).toEqual([0, 1, 33, 1, 33, 1, 33, 1]);
  });

  it("no two beads ever stand in one place", () => {
    for (const n of [0, 1, 32, 33, 34, 99, 100, 999]) {
      const spots = Array.from({ length: PLACES }, (_, j) => at(j, n)).sort((a, b) => a - b);
      for (let i = 1; i < spots.length; i++) expect(spots[i]! - spots[i - 1]!).toBeGreaterThan(STEP * 0.99);
    }
  });

  it("the string settles in under half a second, and never waits when counting fast", () => {
    let s = { at: 5, speed: 0 };
    let frames = 0;
    while (s.at !== 6 && frames < 100) { s = pull(s, 6, 1 / 60); frames++; }
    expect(frames).toBeLessThan(36);
    // Ten counts a second: it is never more than a bead and a half behind.
    s = { at: 0, speed: 0 };
    for (let n = 1; n <= 40; n++) for (let f = 0; f < 6; f++) { s = pull(s, n, 1 / 60); expect(n - s.at).toBeLessThan(1.6); }
  });

  it("a reset turns the short way, not back through every bead", () => {
    expect(Math.abs(nearestTurn(placesMoved(100), 0))).toBeLessThanOrEqual(PLACES / 2);
    for (const j of [0, 7, BEADS]) expect(Math.cos(placeAngle(j, nearestTurn(102, 0)))).toBeCloseTo(Math.cos(placeAngle(j, 102)));
  });
});

describe("the day's stars", () => {
  it("are as many as the day's count, up to a hundred", () => {
    expect([0, 1, 33, 100, 101, 5000].map(starsFor)).toEqual([0, 1, 33, MOST_STARS, MOST_STARS, MOST_STARS]);
  });

  it("stand in the same places after a reload", () => {
    for (const i of [0, 32, 99]) {
      expect(seatRound(i, 390)).toEqual(seatRound(i, 390));
      expect(seatInSky(i, 390, 844)).toEqual(seatInSky(i, 390, 844));
    }
  });

  it("stand round the string, never on a bead and never off the screen", () => {
    for (const w of [360, 390, 430, 820]) for (let i = 0; i < MOST_STARS; i++) {
      const s = seatRound(i, w);
      expect(Math.hypot(s.x, s.y)).toBeGreaterThan(141);
      expect(Math.abs(s.x)).toBeLessThan(w / 2 - 8);
    }
  });

  it("every thirty-third is larger", () => {
    expect(seatRound(32, 390).size).toBeGreaterThan(1.5);
    expect(seatRound(65, 390).size).toBeGreaterThan(1.5);
    expect(Math.max(...[0, 1, 2, 30, 31, 33, 34].map((i) => seatRound(i, 390).size))).toBeLessThan(1.55);
  });

  it("a light leaves the bead and lands on its star", () => {
    const f = { from: [195 + CROSSING[0], 400 + CROSSING[1]] as [number, number], to: [40, 420] as [number, number], at: 0, star: 0 };
    expect(flightAt(f, 0)).toEqual(f.from);
    expect(flightAt(f, 1)).toEqual(f.to);
  });

  it("the string says where it is only while it is on the page", () => {
    const el = document.createElement("i");
    const leave = standRound(el);
    expect(theRing()).toBe(el);
    leave();
    expect(theRing()).toBeNull();
  });
});

describe("the misbaha on the page", () => {
  let host: HTMLDivElement;
  let root: Root;
  let drawn: number;
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    drawn = 0;
    const g = new Proxy({}, { get: (_, k) => (k === "createImageData" ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === "createRadialGradient" ? () => ({ addColorStop: () => {} }) : k === "clearRect" ? () => { drawn += 1; } : () => {}), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(g as never);
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("draws when a bead moves, then rests completely", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
    const { Misbaha } = await import("@/components/sebha/Misbaha");
    act(() => root.render(<Misbaha count={4} />));
    expect(drawn).toBe(1);
    act(() => { vi.advanceTimersByTime(500); });
    expect(drawn).toBe(1);
    act(() => root.render(<Misbaha count={5} />));
    act(() => { vi.advanceTimersByTime(300); });
    expect(drawn).toBeGreaterThan(8);
    act(() => { vi.advanceTimersByTime(6000); });
    const rested = drawn;
    act(() => { vi.advanceTimersByTime(3000); });
    expect(drawn).toBe(rested);
    expect(host.querySelector("canvas")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("only the picture changed: the press, the label and the count are the page's own, and «أفق» keeps its ring", () => {
    const page = readFileSync("src/pages/Sebha.tsx", "utf8");
    const ring = page.slice(page.indexOf("function CircularRing"), page.indexOf("// ─── Format timestamp"));
    expect(ring).toContain("usePressCounter(onClick)");
    expect(ring).toContain('aria-label="اضغط للعد"');
    expect(ring).toContain('aria-keyshortcuts="Space"');
    expect(page).toContain('const beads = prefs.designMode !== "ufuq"');
    expect(page).toContain("beads={beads ? count : undefined}");
    const misbaha = readFileSync("src/components/sebha/Misbaha.tsx", "utf8");
    expect(misbaha).not.toMatch(/haptic|incQuick|setState\(/i);
  });
});
