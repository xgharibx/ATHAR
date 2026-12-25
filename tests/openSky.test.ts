/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gl = vi.hoisted(() => ({ made: [] as Array<{ canvas: HTMLCanvasElement; draw: ReturnType<typeof vi.fn>; resize: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }>, works: true, breaks: null as null | "unfit" | "slow" | "offline" }));
vi.mock("@/components/ufuq/garden/sky/HorizonGl", () => {
  class UnfitChip extends Error {}
  class NoPictures extends Error {}
  return { UnfitChip, NoPictures, moonSize: () => 32, HorizonGl: { on: (canvas: HTMLCanvasElement) => {
    if (!gl.works) return null;
    const prepare = () => {
      if (gl.breaks) throw gl.breaks === "unfit" ? new UnfitChip() : gl.breaks === "offline" ? new NoPictures() : new Error("slow");
      return true;
    };
    const made = { canvas, draw: vi.fn(), destroy: vi.fn(), resize: vi.fn(), setMoon: vi.fn(), freshen: vi.fn(), waiting: false, weak: false, prepare };
    gl.made.push(made);
    return made;
  } } };
});
const photos = vi.hoisted(() => ({ taken: 0 }));
vi.mock("@/components/ufuq/garden/chip/Photo", () => ({ Photo: class {
  private left = 0;
  take() { photos.taken += 1; this.left = 5; }
  develop() { return this.left && !--this.left ? Object.assign(document.createElement("canvas"), { className: "photograph" }) : null; }
  drop() { this.left = 0; }
} }));
import { plainHour } from "@/components/ufuq/garden/gardenHours";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import { groundOf } from "@/components/ufuq/garden/gardenMath";
import { OpenSky, type OpenSkyOptions } from "@/components/ufuq/garden/sky/OpenSky";
import { mixLook, plainSky, skyLook, weatherOf, type SkyLook } from "@/components/ufuq/garden/sky/skyLook";
import { AIR_FRAGMENT, SKY_FRAGMENT, STARS_VERTEX, VEIL_FRAGMENT } from "@/components/ufuq/garden/sky/skyShaders";
import { ringOf, sowStars, SPAN, starAt, STRIDE } from "@/components/ufuq/garden/sky/skyStars";
import { skyFailed, skyTried, skyTrying, skyWorthTrying } from "@/components/ufuq/garden/sky/skyTrial";

const HOURS = ["night", "fajr", "maghrib", "day", "sunrise", "asr"] as const;
const lightOf = (hour: (typeof HOURS)[number], lit = 0.8) => sceneLight(plainHour(hour), lit);

describe("the light of the open sky", () => {
  it("gives its shaders every number they ask for, at every hour", () => {
    const painter = readFileSync("src/components/ufuq/garden/sky/HorizonGl.ts", "utf8");
    const looks = HOURS.map((hour) => skyLook(lightOf(hour)));
    for (const shader of [AIR_FRAGMENT, VEIL_FRAGMENT, SKY_FRAGMENT, STARS_VERTEX]) {
      for (const [, names] of shader.matchAll(/uniform (?:float|vec\d) ([^;]+);/g)) {
        for (const name of names!.split(",").map((n) => n.trim())) {
          const own = new RegExp(`\\b${name}(?::|,)`).test(painter);
          if (!own) for (const look of looks) expect(look[name], name).toBeDefined();
        }
      }
    }
    for (const look of looks) for (const v of Object.values(look)) expect(v.every(Number.isFinite)).toBe(true);
  });

  it("asks the chip for no chance of its own", () => {
    for (const shader of [AIR_FRAGMENT, VEIL_FRAGMENT, SKY_FRAGMENT, STARS_VERTEX]) expect(shader).not.toMatch(/fract\(\s*sin|43758/);
  });

  it("passes from one light to the next number by number, also when both are already blends", () => {
    const day = skyLook(lightOf("day"));
    const night = skyLook(lightOf("night"));
    const half = mixLook(day, night, 0.5);
    expect(half.sun![0]).toBeCloseTo(0.5);
    expect(half.c0![2]).toBeCloseTo((day.c0![2]! + night.c0![2]!) / 2);
    expect(mixLook(day, night, 0)).toBe(day);
    expect(mixLook(day, night, 1)).toBe(night);
    const between = skyLook(sceneLight({ from: "night", to: "fajr", t: 0.5 }, 0.8));
    const [a, b] = [night.c5![0]!, skyLook(lightOf("fajr")).c5![0]!];
    expect(between.c5![0]).toBeCloseTo((a + b) / 2, 1);
  });

  it("lets the sun and the Moon come and go where they stand, never fly across the sky", () => {
    const low = skyLook(lightOf("sunrise"));
    const night = skyLook(lightOf("night"));
    for (const t of [0.1, 0.5, 0.9]) {
      expect(mixLook(low, night, t).sunAt).toEqual(low.sunAt);
      expect(mixLook(low, night, t).moonAt).toEqual(night.moonAt);
    }
    // From العصر to the hills the sun does travel.
    const asr = skyLook(lightOf("asr"));
    expect(mixLook(asr, low, 0.5).sunAt![1]).toBeCloseTo((asr.sunAt![1]! + low.sunAt![1]!) / 2);
  });

  it("lets the Moon and a high sun leave with the page, and keeps a low sun on the hills", () => {
    expect(skyLook(lightOf("night")).moonAt![2]).toBe(1);
    expect(skyLook(lightOf("day")).sunAt![2]).toBe(1);
    expect(skyLook(lightOf("sunrise")).sunAt![2]).toBe(0);
  });

  it("has the hour's plain colours for behind it", () => {
    expect(plainSky(lightOf("day"), 675)).toMatch(/^linear-gradient\(180deg, #5e97dc 0px, .* 675px\)$/);
  });

  it("gives each day its own weather, never empty and never shut", () => {
    const days = Array.from({ length: 30 }, (_, i) => weatherOf(20_800 + i));
    expect(Math.min(...days)).toBeGreaterThan(0.4);
    expect(Math.max(...days)).toBeLessThan(0.76);
    expect(new Set(days.map((d) => d.toFixed(3))).size).toBeGreaterThan(25);
  });
});

describe("the stars of the open sky", () => {
  const all = { pleiades: true, orion: true };
  it("shows thousands on a phone, and the same ones every time", () => {
    const stars = sowStars(390, 675, all);
    expect(stars.length % STRIDE).toBe(0);
    let seen = 0;
    for (let i = 0; i < stars.length / STRIDE; i++) {
      expect(stars[i * STRIDE + 1]).toBeLessThanOrEqual(SPAN);
      const [x, y] = starAt(stars, i, 390, 675, 0);
      if (x > 0 && x < 390 && y > 0 && y < 600) seen += 1;
    }
    expect(seen).toBeGreaterThan(3000);
    expect(sowStars(390, 675, all)).toEqual(stars);
    expect(sowStars(390, 675, all, 9000).length).toBeLessThan(stars.length);
  });

  it("puts الثريا and الجبّار where they stand when the garden opens, only when they are up", () => {
    const [w, ground] = [390, 675];
    const stars = sowStars(w, ground, all);
    const n = stars.length / STRIDE;
    // الثريا's eight stars, then the nine of الجبّار.
    const [x, y] = starAt(stars, n - 17, w, ground, 0);
    expect(x).toBeCloseTo(w * 0.785, 0);
    expect(y).toBeCloseTo(ground * 0.175, 0);
    expect(sowStars(w, ground, { pleiades: false, orion: false }).length / STRIDE).toBe(n - 17);
  });

  it("lays one Milky Way over a phone and over a wide screen, not one stretched to its width", () => {
    const phone = ringOf(390, 675);
    const wide = ringOf(1440, 720);
    expect(phone[0]).toBeCloseTo(-0.72 * 390 - 40);
    expect(wide[3]).toBeLessThan(phone[3] * 2);
    // It crosses the middle of the wide sky, over the hills.
    expect(wide[0] + wide[2]).toBeGreaterThan(1440 * 0.4);
    expect(wide[0] + wide[2]).toBeLessThan(1440 * 0.8);
    // Every star it can show is off to the right of the pole.
    expect(wide[0]).toBeLessThanOrEqual(-40);
  });

  it("stands on the same hills as the garden", () => {
    expect(groundOf(844)).toBeCloseTo(675.2);
    expect(readFileSync("src/components/ufuq/garden/GardenEngine.ts", "utf8")).toContain("this.groundY = groundOf(this.h);");
  });
});

describe("what a phone can do", () => {
  beforeEach(() => localStorage.clear());
  it("is not asked again once it drew the sky wrong", () => {
    expect(skyWorthTrying()).toBe(true);
    skyFailed();
    expect(skyWorthTrying()).toBe(false);
  });
  it("is asked no third time when the first try twice brought the app down", () => {
    skyTrying();
    expect(skyWorthTrying()).toBe(true);
    skyTrying();
    expect(skyWorthTrying()).toBe(false);
  });
  it("holds nothing against a phone whose app was only closed between two steps", () => {
    for (let i = 0; i < 5; i++) skyTrying()();
    expect(localStorage.getItem("athar_open_sky_v1")).toBeNull();
    // One bad start before stays remembered until a start that comes through.
    skyTrying();
    skyTrying()();
    expect(localStorage.getItem("athar_open_sky_v1")).toBe("1");
    skyTried();
    skyTrying();
    expect(skyWorthTrying()).toBe(true);
  });
});

describe("running the open sky", () => {
  let frames: Array<(t: number) => void> = [];
  let now = 0;
  let host: HTMLDivElement;
  let sky: OpenSky | undefined;
  const onGone = vi.fn();
  const start = (over: Partial<OpenSkyOptions> = {}) => {
    sky = new OpenSky(host, { light: lightOf("night"), live: true, above: 0, date: new Date(2026, 11, 22, 22), onGone, ...over }, 390, 844);
    return sky;
  };
  const tick = (ms = 1000 / 60) => {
    now += ms;
    vi.advanceTimersByTime(ms);
    const due = frames;
    frames = [];
    for (const f of due) f(now);
    return due.length;
  };
  const run = (ms: number) => {
    let asked = 0;
    for (let t = 0; t < ms; t += 1000 / 60) asked += tick();
    return asked;
  };
  const drawn = () => gl.made[0]!.draw.mock.calls.map(([m]) => m as { look: SkyLook; t: number; gone: number; moon: number });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
    vi.stubGlobal("requestIdleCallback", (f: () => void) => { f(); return 1; });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(performance, "now").mockImplementation(() => now);
    localStorage.clear();
    onGone.mockClear();
    Object.assign(gl, { made: [], works: true, breaks: null });
    frames = [];
    now = 1000;
    document.body.innerHTML = "<div></div>";
    host = document.body.firstElementChild as HTMLDivElement;
  });
  afterEach(() => {
    sky?.destroy();
    sky = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("shows the hour's plain colours at once, and the moving sky over them", () => {
    start();
    expect(host.children[0]!.className).toBe("u-garden-sky");
    expect(host.children[1]).toBe(gl.made[0]!.canvas);
    expect(gl.made[0]!.canvas.classList.contains("is-here")).toBe(false);
    tick();
    expect(gl.made[0]!.canvas.classList.contains("is-here")).toBe(true);
    expect(skyWorthTrying()).toBe(true);
    expect(localStorage.getItem("athar_open_sky_v1")).toBeNull();
  });

  it("draws 30 pictures a second at rest, and asks for no frame in between", () => {
    start();
    run(300);
    const before = drawn().length;
    const asked = run(2000);
    const n = drawn().length - before;
    expect(n).toBeGreaterThan(57);
    expect(n).toBeLessThan(63);
    expect(asked).toBeLessThan(n + 3);
  });

  // 1.2.155 had it stand still for as long as a finger moved the page. That hid what it cost, and everything behind the page froze.
  it("goes on at the same pace while the page scrolls", () => {
    start();
    run(300);
    const before = drawn().length;
    for (let i = 0; i < 120; i++) {
      document.dispatchEvent(new Event("touchmove"));
      window.dispatchEvent(new Event("scroll"));
      tick();
    }
    const n = drawn().length - before;
    expect(n).toBeGreaterThan(57);
    expect(n).toBeLessThan(63);
  });

  it("never moves the Moon with the page: it goes out where it stands, and comes back at the top", () => {
    start();
    run(300);
    expect(drawn().at(-1)!.moon).toBe(1);
    sky!.setAway(true);
    run(200);
    const { moon } = drawn().at(-1)!;
    expect(moon).toBeLessThan(0.6);
    expect(moon).toBeGreaterThan(0);
    run(1000);
    expect(drawn().at(-1)!.moon).toBe(0);
    sky!.setAway(false);
    run(1200);
    expect(drawn().at(-1)!.moon).toBe(1);
    expect(new Set(drawn().map((m) => m.gone))).toEqual(new Set([0]));
  });

  it("is painted at its new size at once", () => {
    start();
    run(300);
    const before = drawn().length;
    sky!.resize(390, 900);
    run(100);
    expect(drawn().length).toBeGreaterThan(before);
  });

  describe("with the garden before it", () => {
    const front = () => ({ busy: false, prepare: vi.fn(() => true), resize: vi.fn(), draw: vi.fn(), rest: vi.fn(), spare: vi.fn(), destroy: vi.fn() });

    it("draws both as one picture: the sky, then the garden, at every step", () => {
      const garden = front();
      start({ front: () => garden });
      run(1000);
      expect(garden.resize).toHaveBeenCalledWith(390, 844, expect.any(Number));
      expect(garden.draw.mock.calls.length).toBe(drawn().length);
      const [sky1, garden1] = [gl.made[0]!.draw.mock.invocationCallOrder, garden.draw.mock.invocationCallOrder];
      expect(sky1.every((n, i) => n < garden1[i]! && (i + 1 >= sky1.length || garden1[i]! < sky1[i + 1]!))).toBe(true);
    });

    it("sees through what the garden has begun, also when it rests behind another", () => {
      const garden = front();
      start({ front: () => garden });
      run(300);
      sky!.setResting(true);
      expect(garden.rest).toHaveBeenLastCalledWith(true);
      run(200);
      const still = drawn().length;
      run(500);
      expect(drawn().length).toBe(still);
      garden.busy = true;
      sky!.ask();
      run(500);
      expect(drawn().length).toBeGreaterThan(still + 10);
      garden.busy = false;
      run(100);
      const done = drawn().length;
      run(500);
      expect(drawn().length).toBe(done);
    });

    it("leaves all of it to the browser where the garden's images cannot be had, and lets the garden go with the chip", () => {
      const garden = front();
      start({ front: () => garden });
      run(100);
      sky!.unfit();
      run(50);
      expect(onGone).toHaveBeenCalledTimes(1);
      expect(garden.destroy).toHaveBeenCalled();
    });

    // Seen in an iPhone simulator on 2026-12-24: an empty sky for two seconds between the photograph and the garden.
    it("shows the photograph until the garden is back, and never an empty sky", () => {
      const garden = front();
      // The garden says what the light is each time it is made (LiveGardenBackdrop.tsx).
      start({ front: () => {
        sky?.turn(lightOf("night"), 0);
        return garden;
      } });
      const shown = () => host.querySelectorAll(".u-garden-sky > .photograph").length;
      run(2500);
      expect(shown()).toBe(1);
      garden.busy = true;
      gl.made[0]!.canvas.dispatchEvent(new Event("webglcontextlost"));
      run(4000);
      const { canvas } = gl.made[1]!;
      expect(canvas.isConnected).toBe(true);
      expect(shown()).toBe(1);
      expect(canvas.classList.contains("is-here")).toBe(false);
      garden.busy = false;
      run(100);
      expect(canvas.classList.contains("is-here")).toBe(true);
    });

    it("does not wait for ever for a garden that does not come", () => {
      const garden = front();
      start({ front: () => garden });
      run(2500);
      garden.busy = true;
      gl.made[0]!.canvas.dispatchEvent(new Event("webglcontextlost"));
      run(14_000);
      expect(gl.made[1]!.canvas.classList.contains("is-here")).toBe(true);
    });

    it("keeps a photograph of the garden for when the chip is taken away", () => {
      photos.taken = 0;
      start({ front });
      const under = host.querySelector<HTMLElement>(".u-garden-sky")!;
      const shown = () => under.querySelectorAll(".photograph").length;
      run(1000);
      expect(photos.taken).toBe(0);
      run(1500);
      expect(photos.taken).toBe(1);
      expect(shown()).toBe(1);
      run(2000);
      expect(photos.taken).toBe(1);
      // Another light: the photograph of the last one goes, and a new one is taken once it has settled.
      sky!.turn(lightOf("day"), 1);
      expect(shown()).toBe(0);
      run(3500);
      expect(photos.taken).toBe(2);
      expect(shown()).toBe(1);
      gl.made[0]!.canvas.dispatchEvent(new Event("webglcontextlost"));
      expect(shown()).toBe(1);
      expect(under.style.visibility).toBe("");
    });

    // Seen in an iPhone simulator on 2026-12-24: «اليوم» stood in the shade of the adhkar page until the chip was back.
    it("takes another photograph once a garden that has changed has settled, and keeps the last one until then", () => {
      photos.taken = 0;
      const garden = front();
      start({ front: () => garden });
      const shown = () => host.querySelector(".u-garden-sky > .photograph");
      run(2500);
      expect(photos.taken).toBe(1);
      const first = shown();
      expect(first).not.toBeNull();
      // Another page lays another shade over it.
      garden.busy = true;
      run(700);
      garden.busy = false;
      run(1000);
      expect(photos.taken).toBe(1);
      expect(shown()).toBe(first);
      run(1500);
      expect(photos.taken).toBe(2);
      expect(shown()).not.toBe(first);
      expect(shown()).not.toBeNull();
      run(5000);
      expect(photos.taken).toBe(2);
    });
  });

  it("has the Moon above the screen on a page that does not open onto the sky, and glides to it from another", () => {
    start({ above: 211 });
    tick();
    expect(drawn()[0]!.gone).toBe(211);
    sky!.setAbove(0);
    run(60);
    expect(drawn().at(-1)!.gone).toBeGreaterThan(0);
    expect(drawn().at(-1)!.gone).toBeLessThan(211);
    run(600);
    expect(drawn().at(-1)!.gone).toBe(0);
  });

  it("puts one layer less together once the moving sky covers the plain colours, and has them back when the chip goes", () => {
    start();
    run(300);
    const under = host.querySelector<HTMLElement>(".u-garden-sky")!;
    expect(under.style.visibility).toBe("");
    run(1200);
    expect(under.style.visibility).toBe("hidden");
    gl.made[0]!.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(under.style.visibility).toBe("");
  });

  it("holds still with the garden's old picture, then passes to the new light with it", () => {
    start();
    run(300);
    sky!.turn(lightOf("day"), 1.2, 0.2);
    run(150);
    expect(drawn().at(-1)!.look.sun![0]).toBe(0);
    run(650);
    const { sun } = drawn().at(-1)!.look;
    expect(sun![0]).toBeGreaterThan(0.2);
    expect(sun![0]).toBeLessThan(0.8);
    run(900);
    expect(drawn().at(-1)!.look.sun![0]).toBe(1);
  });

  it("stands still when motion is off, and shows a new light at once", () => {
    start({ live: false });
    run(500);
    const before = drawn().length;
    expect(before).toBeLessThan(4);
    run(1000);
    expect(drawn().length).toBe(before);
    sky!.turn(lightOf("day"), 0);
    run(100);
    expect(drawn().length).toBe(before + 1);
    expect(drawn().at(-1)!.look.sun![0]).toBe(1);
    expect(drawn().at(-1)!.t).toBe(0);
  });

  it("rests behind another garden, but is never left without its first picture", () => {
    start();
    sky!.setResting(true);
    run(500);
    const before = drawn().length;
    expect(before).toBeGreaterThan(0);
    run(1000);
    expect(drawn().length).toBe(before);
    sky!.setResting(false);
    run(500);
    expect(drawn().length).toBeGreaterThan(before + 10);
  });

  it("leaves the sky to the garden where there is no WebGL, and remembers a chip that draws it wrong", () => {
    gl.works = false;
    start();
    expect(onGone).toHaveBeenCalledTimes(1);
    expect(skyWorthTrying()).toBe(true);
    sky!.destroy();
    gl.works = true;
    gl.breaks = "unfit";
    start();
    expect(onGone).toHaveBeenCalledTimes(2);
    expect(skyWorthTrying()).toBe(false);
  });

  it("holds nothing against the chip when the pictures did not come, and one try when it was slow", () => {
    gl.breaks = "offline";
    start();
    expect(onGone).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("athar_open_sky_v1")).toBeNull();
    sky!.destroy();
    gl.breaks = "slow";
    start();
    expect(localStorage.getItem("athar_open_sky_v1")).toBe("1");
  });

  it("comes back after the chip was taken away, over its plain colours", () => {
    start();
    run(100);
    gl.made[0]!.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(host.children).toHaveLength(1);
    run(3100);
    expect(gl.made).toHaveLength(2);
    expect(host.children).toHaveLength(2);
    expect(onGone).not.toHaveBeenCalled();
  });

  it("does not wake the chip out of sight, and wakes it when the app comes back", () => {
    start();
    run(100);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    gl.made[0]!.canvas.dispatchEvent(new Event("webglcontextlost"));
    sky!.setResting(true);
    run(5000);
    expect(gl.made).toHaveLength(1);
    hidden.mockReturnValue(false);
    sky!.setResting(false);
    expect(gl.made).toHaveLength(2);
    run(5000);
    expect(gl.made).toHaveLength(2);
  });

  it("asks a phone that cannot keep up for less and less, and then lets the garden do it, with its last picture still there", () => {
    start();
    for (let i = 0; i < 600 && !onGone.mock.calls.length; i++) tick(240);
    expect(gl.made[0]!.resize).toHaveBeenCalledTimes(2);
    expect(onGone).toHaveBeenCalledTimes(1);
    expect(gl.made[0]!.canvas.isConnected).toBe(true);
    vi.advanceTimersByTime(12_000);
    expect(gl.made[0]!.canvas.isConnected).toBe(false);
    expect(gl.made[0]!.destroy).toHaveBeenCalled();
  });
});
