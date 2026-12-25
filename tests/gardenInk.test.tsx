// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chooseInk, GLANCE, glanceNow, inkLacks, lackOver, readOver, showGlance, type Glance, type Lack } from "@/components/ufuq/garden/gardenInk";
import { findWords, inkWords, useGardenInk } from "@/components/ufuq/garden/useGardenInk";
import { useGardenGlance } from "@/components/ufuq/garden/useGardenGlance";
import { plainHour } from "@/components/ufuq/garden/gardenHours";
import { NO_ORCHARD } from "@/components/ufuq/garden/orchard";
import { Grove, LEANS } from "@/components/ufuq/garden/grove";
import { gardenPlaces } from "@/components/ufuq/garden/gardenPlaces";
import { Meadow } from "@/components/ufuq/garden/meadow";
import type { Order, Painted } from "@/components/ufuq/garden/paintOrders";

const shop = vi.hoisted(() => ({ apart: true, get: vi.fn(), forget: vi.fn(), come: new Set<() => void>(), onCome: (fn: () => void) => { shop.come.add(fn); return () => shop.come.delete(fn); } }));
vi.mock("@/components/ufuq/garden/paintShop", () => ({ paintShop: () => shop }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const LEAF = [34, 52, 28, 255];
const SKY = [0, 0, 0, 0];
/** A garden of w × h points of the page: leaves wherever `leaf` says so, and the day's sky elsewhere. */
function garden(w: number, h: number, leaf: (x: number, y: number) => boolean): Glance {
  const [cols, rows] = [w / GLANCE, h / GLANCE];
  const points = new Uint8ClampedArray(cols * rows * 4);
  for (let i = 0; i < cols * rows; i++) points.set(leaf((i % cols) * GLANCE, Math.floor(i / cols) * GLANCE) ? LEAF : SKY, i * 4);
  return { cols, rows, lack: inkLacks(points) };
}

/** Every element lies where its `data-at` says: left, top, right, bottom. */
function lay(html: string): HTMLElement {
  document.body.innerHTML = `<main>${html}</main>`;
  return document.body.firstElementChild as HTMLElement;
}
const inks = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>("[data-at]")].map((e) => `${e.textContent}:${e.dataset.inkNow ?? "navy"}`);

beforeEach(() => {
  let of: Element;
  vi.spyOn(Range.prototype, "selectNodeContents").mockImplementation((n) => { of = n as Element; });
  Range.prototype.getBoundingClientRect = () => {
    const [left, top, right, bottom] = (of as HTMLElement).dataset.at!.split(",").map(Number) as [number, number, number, number];
    return { left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top } as DOMRect;
  };
});
afterEach(() => {
  showGlance(null);
  vi.restoreAllMocks();
  shop.come.clear();
  document.body.innerHTML = "";
});

describe("which ink is read best", () => {
  it("is navy on the day's sky and on stone, and white on dark leaves", () => {
    const over = (point: number[]) => {
      const [navy, white] = inkLacks(Uint8ClampedArray.from(point));
      return { navy: navy!, white: white! };
    };
    const sky = over(SKY);
    expect(sky.navy).toBe(0);
    expect(sky.white).toBeGreaterThan(25);
    expect(over([240, 232, 215, 255]).navy).toBe(0);
    const leaf = over(LEAF);
    expect(leaf.white).toBe(0);
    expect(leaf.navy).toBeGreaterThan(45);
    // Half a leaf with the sky behind it is lighter than the leaf.
    expect(over([...LEAF.slice(0, 3), 128]).navy).toBeLessThan(leaf.navy);
    expect(readOver("navy", 0.62)).toBeGreaterThan(75);
    expect(readOver("white", 0.05)).toBeGreaterThan(90);
  });

  it("is measured only where the word is, and only on the screen", () => {
    const right = garden(100, 60, (x) => x >= 50);
    expect(lackOver(right, { left: 0, top: 10, right: 50, bottom: 30 }).navy).toBe(0);
    expect(lackOver(right, { left: 50, top: 10, right: 100, bottom: 30 }).navy).toBeGreaterThan(45);
    const half = lackOver(right, { left: 40, top: 10, right: 60, bottom: 30 });
    expect(half.navy).toBeCloseTo(50, 0);
    for (const box of [{ left: 0, top: -40, right: 90, bottom: -10 }, { left: 0, top: 90, right: 90, bottom: 120 }]) expect(lackOver(right, box)).toEqual({ navy: 0, white: 0 });
  });

  it("has an edge of sky where a tree sways behind the word, since either ink is lost at some moment", () => {
    // A leaf that comes and goes with the wind: what each moment says is kept.
    const points = (first: number[]) => Uint8ClampedArray.from([...first, ...SKY, ...LEAF]);
    const worst = inkLacks(points(SKY));
    expect([...inkLacks(points(LEAF), worst)]).toEqual([...worst]);
    const [come, sky, leaf] = [0, 4, 8].map((i) => ({ navy: worst[i]!, white: worst[i + 1]! })) as [Lack, Lack, Lack];
    expect(come).toEqual({ navy: leaf.navy, white: sky.white });
    for (const was of ["navy", "white", "edged"] as const) {
      expect(chooseInk(come, was)).toBe("edged");
      expect(chooseInk(sky, was)).toBe("navy");
      expect(chooseInk(leaf, was)).toBe("white");
    }
  });

  it("does not go back and forth for a trifle", () => {
    expect(chooseInk({ navy: 6, white: 4 }, "navy")).toBe("navy");
    expect(chooseInk({ navy: 6, white: 4 }, "white")).toBe("white");
    expect(chooseInk({ navy: 11, white: 40 }, "navy")).toBe("navy");
    expect(chooseInk({ navy: 11, white: 40 }, "edged")).toBe("edged");
    expect(chooseInk({ navy: 20, white: 40 }, "navy")).toBe("edged");
  });

  it("is chosen for all that the wind does, but a moment in twenty", () => {
    const at = gardenPlaces(390, 844).grove;
    const [air, grove] = [Object.assign(Object.create(Meadow.prototype) as Meadow, { time: 0 }), new Grove()];
    const { tall } = grove as unknown as { tall: Array<{ s: number }> };
    const leans: number[] = [];
    for (let i = 0; i < 30 * 600; i++) {
      air.time += 1 / 30;
      grove.step(1 / 30, air.time, at, (x, z) => air.wind(x, z));
      leans.push(...tall.map(({ s }) => s));
    }
    const beyond = leans.filter((s) => s < LEANS[0]! || s > LEANS.at(-1)!).length / leans.length;
    expect(beyond).toBeLessThan(0.05);
    // And no more of them than the wind needs.
    expect(leans.filter((s) => s < LEANS[1]!).length / leans.length).toBeGreaterThan(0.2);
    expect(leans.filter((s) => s > LEANS.at(-2)!).length / leans.length).toBeGreaterThan(0.1);
  });
});

describe("the words on the garden", () => {
  const strip = '<div><span data-ink="" data-at="10,10,50,30">الفجر</span><b data-ink="" data-at="10,40,40,60">٥:١٦</b></div><p data-at="60,10,90,30">بلا علامة</p>';

  it("take the ink of what is behind them, each word whole", () => {
    const root = lay(strip);
    const words = findWords(root);
    const at = { left: 0, top: 0 };
    inkWords(words, garden(100, 100, (x, y) => (x >= 24 && y >= 36) || x >= 60), at);
    expect(inks(root)).toEqual(["الفجر:navy", "٥:١٦:edged", "بلا علامة:navy"]);
    // The page moves up, and the leaves stay where they are: the words choose again without being measured again.
    const { calls } = vi.mocked(Range.prototype.selectNodeContents).mock;
    const measured = calls.length;
    const low = garden(100, 100, (_, y) => y < 34);
    inkWords(words, low, at);
    expect(inks(root).slice(0, 2)).toEqual(["الفجر:white", "٥:١٦:navy"]);
    inkWords(words, low, { left: 0, top: -28 });
    expect(inks(root)[1]).toBe("٥:١٦:white");
    expect(calls).toHaveLength(measured);
    // Off the screen they keep what they have, and cost nothing.
    const lack = new Proxy(low.lack, { get: (_, key) => { throw new Error(`read ${String(key)}`); } });
    inkWords(words, { ...low, lack }, { left: 0, top: -400 });
    expect(inks(root)[1]).toBe("٥:١٦:white");
    inkWords(words, garden(100, 100, () => false), at);
    expect(root.querySelectorAll("[data-ink-now]")).toHaveLength(0);
  });

  it("are the page's own ink again where there is no glance", () => {
    const root = lay(strip);
    const words = findWords(root);
    inkWords(words, garden(100, 100, () => true), { left: 0, top: 0 });
    expect(root.querySelectorAll("[data-ink-now]")).toHaveLength(2);
    inkWords(words, null, { left: 0, top: -900 });
    expect(root.querySelectorAll("[data-ink-now]")).toHaveLength(0);
  });

  it("follow the page as it scrolls and changes, and are asked nothing without a glance", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((fn) => frames.push(fn));
    const run = () => { for (const fn of frames.splice(0)) fn(0); };
    const Page = ({ word }: { word: string }) => {
      const root = React.useRef<HTMLDivElement>(null);
      useGardenInk(root);
      return <div ref={root}><span data-ink="" data-at="10,10,50,30">{word}</span></div>;
    };
    const host = document.body.appendChild(document.createElement("div"));
    const root: Root = createRoot(host);
    act(() => root.render(<Page word="العشاء" />));
    window.dispatchEvent(new Event("scroll"));
    expect(frames).toHaveLength(0);
    showGlance(garden(100, 100, () => true));
    run();
    expect(inks(host)).toEqual(["العشاء:white"]);
    // However often it scrolls, once a picture.
    for (let i = 0; i < 5; i++) window.dispatchEvent(new Event("scroll"));
    expect(frames).toHaveLength(1);
    run();
    act(() => root.render(<Page word="الفجر" />));
    await Promise.resolve();
    expect(frames).toHaveLength(1);
    showGlance(null);
    run();
    expect(inks(host)).toEqual(["الفجر:navy"]);
    act(() => root.unmount());
    window.dispatchEvent(new Event("scroll"));
    expect(frames).toHaveLength(0);
  });

  it("are marked on «اليوم»: all that stand on the garden, and not the next prayer in its square", () => {
    const home = read("src/components/ufuq/UfuqHome.tsx");
    expect(home).toContain("useGardenInk(root)");
    for (const word of ["{gregorian}", "{hijri}", "{ufuqGreeting(hour)}", "الصلاة القادمة", "{schedule.next.label}", "{prayer.label}", "{time}", "صدقةٌ جارية", "اترك أثرًا طيبًا"]) {
      expect(home).toMatch(new RegExp(`data-ink=""[^>]*>${word.replace(/[{}().]/g, "\\$&")}`));
    }
    const next = home.slice(home.indexOf('"u-sky-slot is-next"'), home.indexOf(") : (", home.indexOf('"u-sky-slot is-next"')));
    expect(next).toContain("{time}");
    expect(next).not.toContain("data-ink");
    // Nothing is laid behind them, and nothing glows: an edge is a line of the sky's colour, as sharp as the letters.
    const css = read("src/styles/ufuq.css");
    const rules = [...css.matchAll(/([^{}]*data-ink[^{}]*)\{([^}]*)\}/g)].map(([, on, body]) => [on!, body!]);
    expect(rules).toHaveLength(3);
    for (const [on, body] of rules) {
      expect(body).not.toMatch(/background|stroke|filter/);
      expect(/shadow/.test(body!)).toBe(on!.includes('data-ink-now="edged"'));
    }
    const edge = rules.find(([on]) => on!.includes("edged"))![1]!.match(/text-shadow: ([^;]+);/)![1]!.split(", ");
    for (const line of edge) expect(line).toMatch(/^-?[\d.]+(px)? -?[\d.]+(px)? var\(--e\)$/);
  });
});

describe("the glance", () => {
  const image = { canvas: { width: 2, height: 1 }, w: 4, h: 2, ax: 0, ay: 0 } as unknown as Painted;
  const sight = { hour: plainHour("day"), orchard: NO_ORCHARD, dates: true, fruit: false, live: true };
  const Backdrop = (p: { on: boolean; there: boolean; apart?: boolean; live?: boolean }) => {
    useGardenGlance({ on: p.on, there: p.there, apart: Boolean(p.apart) }, { ...sight, live: p.live ?? true });
    return null;
  };
  let root: Root;
  const show = (p: Parameters<typeof Backdrop>[0]) => act(() => root.render(<Backdrop {...p} />));
  beforeEach(() => {
    shop.apart = true;
    shop.get.mockReset();
    shop.forget.mockReset();
    root = createRoot(document.body.appendChild(document.createElement("div")));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(8) }) } as unknown as CanvasRenderingContext2D & ImageBitmapRenderingContext & WebGLRenderingContext & WebGL2RenderingContext);
  });
  afterEach(() => act(() => root.unmount()));

  it("is asked for by day, and used once the garden can be seen", () => {
    show({ on: false, there: true });
    expect(shop.get).not.toHaveBeenCalled();
    show({ on: true, there: false });
    const [key, , order] = shop.get.mock.calls[0] as [string, object, () => Order];
    expect(order()).toMatchObject({ what: "glance", live: true, dates: true, screen: { w: window.innerWidth, h: window.innerHeight, dpr: 1 / GLANCE } });
    shop.get.mockReturnValue(image);
    act(() => shop.come.forEach((fn) => fn()));
    expect(glanceNow()).toBeNull();
    show({ on: true, there: true });
    expect(glanceNow()).toMatchObject({ cols: 2, rows: 1 });
    expect(document.documentElement.style.getPropertyValue("--u-ink-edge")).toMatch(/^(#|rgb)/);
    // A garden that stands still is another picture.
    show({ on: true, there: true, live: false });
    expect(shop.get.mock.calls.at(-1)![0]).not.toBe(key);
    show({ on: false, there: true });
    expect(glanceNow()).toBeNull();
    expect(shop.come.size).toBe(0);
  });

  it("is painted by a worker or not at all where the browser draws the garden itself", () => {
    shop.apart = false;
    show({ on: true, there: true, apart: true });
    expect(shop.get).not.toHaveBeenCalled();
    show({ on: true, there: true });
    expect(shop.get).toHaveBeenCalled();
  });
});
