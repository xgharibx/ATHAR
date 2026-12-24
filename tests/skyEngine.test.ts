/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gl = vi.hoisted(() => ({ made: [] as Array<{ canvas: HTMLCanvasElement; draw: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }>, works: true, breaks: false, waiting: false }));
vi.mock("@/components/background/sky/skyGl", () => ({ SkyGl: { on: (canvas: HTMLCanvasElement) => {
  if (!gl.works) return null;
  const made = { canvas, draw: vi.fn(), destroy: vi.fn(), resize: vi.fn(), forget: vi.fn(), get waiting() { return gl.waiting; }, prepare: vi.fn(() => { if (gl.breaks) throw new Error("shader"); return !gl.waiting; }) };
  gl.made.push(made);
  return made;
} } }));
import { pushBack } from "@/lib/backStack";
import { SkyEngine, type SkyOptions } from "@/components/background/sky/SkyEngine";
import { QuietPlaces } from "@/components/background/sky/quietPlaces";
import { skyPalette } from "@/components/background/sky/skyMath";

const cores = (n: number) => vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(n);
let frames: Array<(t: number) => void> = [];
let now = 0;
let host: HTMLDivElement;
let engine: SkyEngine | undefined;
const palette = skyPalette(["forest"], [2, 44, 34], [255, 255, 255], [16, 185, 129]);
const options = (over: Partial<SkyOptions> = {}): SkyOptions => ({ palette, whole: true, ready: false, moving: false, meteors: false, dark: true, dayTotal: 0, date: new Date(2026, 11, 22), roots: () => [document.querySelector("main")], ...over });
const tick = (ms = 84) => {
  now += ms;
  vi.advanceTimersByTime(ms);
  const due = frames;
  frames = [];
  for (const f of due) f(now);
  return due.length;
};
const place = (el: Element, x: number, y: number, w: number, h: number) => { el.getBoundingClientRect = () => ({ left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, x, y, toJSON: () => ({}) }) as DOMRect; };
const [still, live] = [() => host.children[0] as HTMLCanvasElement, () => host.children[1] as HTMLCanvasElement | undefined];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  // A good phone, whatever computer the tests run on: no mouse, and eight cores.
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  cores(8);
  vi.stubGlobal("requestIdleCallback", vi.fn((f: () => void) => { f(); return 1; }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  Range.prototype.getBoundingClientRect = () => ({ left: 100, top: 200, width: 120, height: 20, right: 220, bottom: 220, x: 100, y: 200, toJSON: () => ({}) }) as DOMRect;
  frames = [];
  now = 1000;
  gl.made = [];
  gl.works = true;
  gl.breaks = false;
  gl.waiting = false;
  document.body.innerHTML = '<div id="host"></div><main><p>ذكر</p></main>';
  host = document.querySelector<HTMLDivElement>("#host")!;
  Object.defineProperties(host, { clientWidth: { value: 390 }, clientHeight: { value: 844 } });
  place(host, 0, 0, 390, 844);
  for (const el of document.querySelectorAll("main, p")) place(el, 0, 100, 390, 400);
});
afterEach(() => {
  engine?.destroy();
  engine = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the sky's engine", () => {
  it("keeps the still sky until the moving one paints, and brings it back when the graphics chip lets go", () => {
    const onMoving = vi.fn();
    engine = new SkyEngine(host, options({ ready: true, moving: true, onMoving }));
    expect(still().style.opacity).toBe("1");
    expect(live()!.style.opacity).toBe("0");
    tick();
    expect(live()!.style.opacity).toBe("1");
    tick(400);
    expect(still().style.opacity).toBe("0");
    expect(onMoving).toHaveBeenLastCalledWith(true);
    live()!.dispatchEvent(new Event("webglcontextlost"));
    expect(still().style.opacity).toBe("1");
    expect(live()).toBeUndefined();
    expect(onMoving).toHaveBeenLastCalledWith(false);
    tick(3000);
    expect(gl.made).toHaveLength(2);
  });

  /** The screen's own beat: sixty frames a second, for so many milliseconds. */
  const beats = (ms: number, each?: () => void) => {
    const drawn = () => gl.made[0]!.draw.mock.calls.length;
    const before = drawn();
    let asked = 0;
    for (let t = 0; t < ms; t += 1000 / 60) {
      each?.();
      asked += tick(1000 / 60);
    }
    return { asked, drawn: drawn() - before };
  };

  it("at rest draws 30 pictures a second at an even step, and asks for no frame in between", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(300);
    const at: number[] = [];
    gl.made[0]!.draw.mockImplementation(() => at.push(now));
    const { asked, drawn } = beats(2000);
    expect(drawn).toBeGreaterThan(57);
    expect(drawn).toBeLessThan(63);
    expect(asked).toBeLessThan(drawn + 3);
    for (let i = 2; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeCloseTo(1000 / 30, 0);
  });

  it("gives a picture for every frame while a finger moves the page, so the sky never trails behind it", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(300);
    expect(beats(1000, () => document.dispatchEvent(new Event("scroll"))).drawn).toBeGreaterThan(57);
    beats(300);
    expect(beats(1000).drawn).toBeLessThan(33);
  });

  it("the Moon stands still as the page scrolls: it goes out where it is, and comes back at the top", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(1500);
    const orb = () => (gl.made[0]!.draw.mock.lastCall![0] as { orb: { y: number; show: number } }).orb;
    const { y } = orb();
    expect(orb().show).toBeGreaterThan(0.9);
    const at = vi.spyOn(window, "scrollY", "get");
    for (let i = 1; i <= 20; i++) {
      at.mockReturnValue(i * 30);
      document.dispatchEvent(new Event("scroll"));
      tick(1000 / 60);
      expect(orb().y).toBe(y);
    }
    beats(1000);
    expect(orb().show).toBe(0);
    at.mockReturnValue(0);
    document.dispatchEvent(new Event("scroll"));
    beats(2500);
    expect(orb()).toEqual(expect.objectContaining({ y }));
    expect(orb().show).toBeGreaterThan(0.9);
  });

  it("on a screen of 120 frames a second it still draws 60: more would only warm the phone", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(300);
    const before = gl.made[0]!.draw.mock.calls.length;
    for (let t = 0; t < 1000; t += 1000 / 120) {
      document.dispatchEvent(new Event("scroll"));
      tick(1000 / 120);
    }
    expect(gl.made[0]!.draw.mock.calls.length - before).toBeLessThan(63);
  });

  it("where every second frame comes late while the page scrolls, it asks for half as many", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(300);
    for (let i = 0; i < 30; i++) {
      document.dispatchEvent(new Event("scroll"));
      tick(40);
    }
    expect(beats(1000, () => document.dispatchEvent(new Event("scroll"))).drawn).toBeLessThan(33);
  });

  it("the stars come after the words softly as they pass, and at once in the first picture", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    tick();
    expect(gl.made[0]!.draw.mock.calls[0]![1]).toBe(1);
    beats(300);
    const part = gl.made[0]!.draw.mock.lastCall![1] as number;
    expect(part).toBeGreaterThan(0.05);
    expect(part).toBeLessThan(0.5);
  });

  it("asks for none when it stands still, when the page is hidden, or under an open sheet", () => {
    engine = new SkyEngine(host, options());
    for (let i = 0; i < 4; i++) tick();
    expect(tick() + tick() + tick()).toBe(0);
    engine.setMoving(true, true);
    tick();
    expect(tick()).toBe(1);
    const close = pushBack(() => {});
    expect(tick() + tick()).toBe(0);
    close();
    expect(tick(110)).toBe(1);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    expect(tick() + tick()).toBe(0);
  });

  it("with motion off it is just as rich, but painted once, and again only when the page scrolls", () => {
    engine = new SkyEngine(host, options({ ready: true }));
    for (let i = 0; i < 30; i++) tick();
    expect(live()!.style.opacity).toBe("1");
    const drawn = gl.made[0]!.draw.mock.calls.length;
    expect(tick() + tick() + tick()).toBe(0);
    document.dispatchEvent(new Event("scroll"));
    tick();
    expect(gl.made[0]!.draw.mock.calls.length).toBe(drawn + 1);
    expect(tick() + tick()).toBe(0);
  });

  it("keeps the still sky for good where the chip cannot run its programs", () => {
    gl.breaks = true;
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    tick();
    expect(live()).toBeUndefined();
    expect(gl.made[0]!.destroy).toHaveBeenCalledOnce();
    engine.setMoving(true, true);
    expect(gl.made).toHaveLength(1);
  });

  it("keeps the still sky while its pictures are on their way, and hardly asks for them", () => {
    gl.waiting = true;
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    for (let i = 0; i < 12; i++) tick();
    expect(live()).toBeUndefined();
    expect(gl.made[0]!.prepare.mock.calls.length).toBeLessThan(30);
    gl.waiting = false;
    for (let i = 0; i < 6; i++) tick();
    expect(live()!.style.opacity).toBe("1");
  });

  it("starts anew between a day sky and a night one: they are drawn from different pictures", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true, palette: skyPalette(["light"], [247, 249, 255], [180, 140, 60]), dark: false }));
    for (let i = 0; i < 6; i++) tick();
    engine.setOptions({ palette, meteors: false, dark: true });
    for (let i = 0; i < 6; i++) tick();
    expect(gl.made).toHaveLength(2);
    expect(gl.made[0]!.destroy).toHaveBeenCalledOnce();
    expect(live()!.style.opacity).toBe("1");
  });

  it("paints its first picture even when a sheet is already open over the page", () => {
    const close = pushBack(() => {});
    engine = new SkyEngine(host, options());
    expect(tick()).toBe(1);
    expect(tick() + tick()).toBe(0);
    close();
  });

  it("stays still, and says nothing of it, on a phone without WebGL", () => {
    gl.works = false;
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    tick();
    expect(live()).toBeUndefined();
    expect(still().style.opacity).toBe("1");
  });

  it("draws less often, then a lighter sky, then stands still, on a phone that cannot keep up", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    for (let i = 0; i < 60; i++) tick(240);
    expect(live()).toBeDefined();
    for (let i = 0; i < 80; i++) tick(420);
    expect(live()).toBeUndefined();
    expect(still().style.opacity).toBe("1");
  });

  const browser = (ua: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  it("an iPhone never tells its cores (it says 4 for all of them), so it is not taken for a weak phone", () => {
    cores(4);
    browser("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148");
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(300);
    expect(beats(1000).drawn).toBeGreaterThan(27);
  });

  it("a phone with few cores gets a gentler pace: 20 at rest, 30 while a finger moves the page", () => {
    cores(4);
    browser("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36");
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(300);
    const rest = beats(1000).drawn;
    expect(rest).toBeGreaterThan(17);
    expect(rest).toBeLessThan(23);
    const moved = beats(1000, () => document.dispatchEvent(new Event("scroll"))).drawn;
    expect(moved).toBeGreaterThan(27);
    expect(moved).toBeLessThan(33);
  });

  it("on a computer with a mouse it draws for every frame of the screen", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("pointer: fine") }));
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    beats(300);
    expect(beats(1000).drawn).toBeGreaterThan(57);
  });

  it("gives the graphics chip back when it goes", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true }));
    engine.destroy();
    engine = undefined;
    expect(gl.made[0]!.destroy).toHaveBeenCalledOnce();
    expect(host.children).toHaveLength(0);
  });
});

describe("finding the words", () => {
  const view = { left: 0, top: 0, w: 390, h: 844 };
  it("finds the words on the open sky and on the cards alike: a card itself hides nothing", () => {
    document.body.innerHTML = '<main><p>ذكر</p><section class="glass-strong" style="border-radius:24px;border:1px solid red"><p>داخل البطاقة</p></section><span class="sr-only">مخفي</span></main>';
    for (const el of document.querySelectorAll("main, p, span, section")) place(el, 0, 100, 390, 400);
    const at = [210, 420];
    Range.prototype.getBoundingClientRect = () => { const y = at.shift()!; return { left: 100, top: y - 10, width: 120, height: 20, right: 220, bottom: y + 10, x: 100, y: y - 10, toJSON: () => ({}) } as DOMRect; };
    const places = new QuietPlaces();
    places.read([document.querySelector("main")], view);
    expect(places.boxes(view)).toEqual([expect.objectContaining({ x: 160, y: 210, hw: 60 }), expect.objectContaining({ x: 160, y: 420, hw: 60 })]);
  });

  it("finds the words of a sliding strip, whose frame is off the screen while its page is on it", () => {
    document.body.innerHTML = '<main><div><p>دعاء اليوم</p></div></main>';
    place(document.querySelector("main")!, 0, 0, 390, 844);
    place(document.querySelector("div")!, -720, 100, 358, 200);
    place(document.querySelector("p")!, 16, 100, 358, 200);
    const places = new QuietPlaces();
    places.read([document.querySelector("main")], view);
    expect(places.boxes(view)).toHaveLength(1);
  });

  it("a field, an icon and the inside of the string of beads are quiet too", () => {
    document.body.innerHTML = '<main><input><svg></svg><button data-sky-quiet="">33</button></main>';
    place(document.querySelector("main")!, 0, 0, 390, 844);
    place(document.querySelector("input")!, 20, 100, 200, 44);
    place(document.querySelector("svg")!, 300, 100, 20, 20);
    place(document.querySelector("button")!, 83, 300, 224, 224);
    const places = new QuietPlaces();
    places.read([document.querySelector("main")], view);
    expect(places.boxes(view)).toEqual([expect.objectContaining({ x: 120, hw: 100 }), expect.objectContaining({ x: 310, hw: 10 }), expect.objectContaining({ x: 195, y: 412, round: 112 })]);
  });

  it("carries the words up as the page scrolls, and leaves the top bar where it is", () => {
    document.body.innerHTML = '<header data-app-topbar=""><b>أثر</b></header><main><p>ذكر</p></main>';
    for (const el of document.querySelectorAll("header, b, main, p")) place(el, 0, 100, 390, 300);
    const places = new QuietPlaces();
    places.read([document.querySelector("header"), document.querySelector("main")], view);
    vi.spyOn(window, "scrollY", "get").mockReturnValue(60);
    expect(places.boxes(view).map((b) => b.y)).toEqual([210, 150]);
  });
});

describe("the stars of the day's tasbeeh", () => {
  type Scene = { near: Float32Array };
  const near = () => (gl.made[gl.made.length - 1]!.draw.mock.lastCall![0] as Scene).near;
  const kinds = () => Array.from({ length: near().length / 8 }, (_, i) => near()[i * 8 + 3]);
  const beads = () => {
    const el = document.createElement("canvas");
    document.querySelector("main")!.append(el);
    place(el, 43, 250, 304, 304);
    return el;
  };

  it("stand there from the first picture, as many as the day's log says", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true, dayTotal: 40 }));
    tick();
    expect(kinds()).toEqual(new Array(40).fill(4));
  });

  it("a count sends a light up from the bead, and it becomes a star", async () => {
    const { standRound } = await import("@/components/background/sky/dayStars");
    const leave = standRound(beads());
    engine = new SkyEngine(host, options({ ready: true, moving: true, dayTotal: 3 }));
    tick(); tick();
    engine.setDayTotal(4);
    tick();
    expect(kinds().filter((k) => k === 4)).toHaveLength(3);
    expect(kinds()).toContain(5);
    for (let i = 0; i < 14; i++) tick();
    expect(kinds()).toEqual([4, 4, 4, 4]);
    leave();
  });

  it("never makes a fast count wait: past six lights a star simply appears", async () => {
    const { standRound } = await import("@/components/background/sky/dayStars");
    const leave = standRound(beads());
    engine = new SkyEngine(host, options({ ready: true, moving: true, dayTotal: 0 }));
    tick(); tick();
    for (let n = 1; n <= 10; n++) engine.setDayTotal(n);
    tick(40);
    expect(kinds().filter((k) => k === 4)).toHaveLength(4);
    leave();
  });

  it("a new day begins with none", () => {
    engine = new SkyEngine(host, options({ ready: true, moving: true, dayTotal: 80 }));
    tick();
    engine.setDayTotal(0);
    tick();
    expect(near()).toHaveLength(0);
  });
});
