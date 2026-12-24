// @vitest-environment jsdom
/**
 * The garden keeps the prayer times: which light it stands in at each minute,
 * how one light becomes the next, and the small lives that come with it.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gardenHour, hourKey, plainHour, TURN, type HourBlend } from "@/components/ufuq/garden/gardenHours";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import { fireflyLight, wingBeat } from "@/components/ufuq/garden/gardenLives";
import { GardenEngine } from "@/components/ufuq/garden/GardenEngine";
import { PlantingBed } from "@/components/ufuq/garden/PlantingBed";
import { PLANTING, type Meadow } from "@/components/ufuq/garden/meadow";
import type { AnyCanvas } from "@/components/ufuq/garden/canvasKit";
import { isDarkOutside, ORDINARY_DAY, readSkyTimes, type SkyTimes } from "@/lib/skyTimes";
import { buildWidgetPayload } from "@/lib/prayerWidget";

const at = (h: number, m = 0) => h * 60 + m;
const CAIRO: SkyTimes = { fajr: at(5, 14), sunrise: at(6, 47), asr: at(14, 48), maghrib: at(17, 0), isha: at(18, 23) };
/** A northern summer: Isha after midnight. */
const NORTH: SkyTimes = { fajr: at(2, 50), sunrise: at(4, 40), asr: at(17, 30), maghrib: at(21, 35), isha: at(0, 10) };

describe("the light of each hour", () => {
  it("is the real one, on the side the person chose", () => {
    const night = (m: number) => hourKey(gardenHour(m, CAIRO, "night"));
    expect(night(at(23))).toBe("night");
    expect(night(at(3))).toBe("night");
    expect(night(CAIRO.fajr)).toBe("night");
    expect(night(CAIRO.fajr + TURN)).toBe("fajr");
    expect(night(CAIRO.sunrise - 1)).toBe("fajr");
    expect(night(CAIRO.maghrib)).toBe("maghrib");
    expect(night(CAIRO.isha - TURN)).toBe("maghrib");
    // The red leaves the sky at Isha.
    expect(night(CAIRO.isha)).toBe("night");

    const day = (m: number) => hourKey(gardenHour(m, CAIRO, "day"));
    expect(day(CAIRO.sunrise)).toBe("sunrise");
    expect(day(at(11))).toBe("day");
    expect(day(CAIRO.asr)).toBe("day");
    expect(day(CAIRO.asr + TURN)).toBe("asr");
    expect(day(CAIRO.maghrib - 1)).toBe("sunrise");
  });

  it("never leaves that side: day stays day, and night stays night", () => {
    for (const times of [CAIRO, NORTH, ORDINARY_DAY]) {
      for (let m = 0; m < 1440; m++) {
        const night = gardenHour(m, times, "night");
        const day = gardenHour(m, times, "day");
        for (const h of [night.from, night.to]) expect(["night", "fajr", "maghrib"]).toContain(h);
        for (const h of [day.from, day.to]) expect(["day", "sunrise", "asr"]).toContain(h);
        expect(sceneLight(night, 0.5).mode).toBe("night");
        expect(sceneLight(day, 0.5).mode).toBe("day");
      }
    }
  });

  it("changes in small steps, minute after minute, all round the clock", () => {
    const LONGEST = 0.26;
    for (const times of [CAIRO, NORTH, ORDINARY_DAY]) {
      for (const side of ["night", "day"] as const) {
        const share = (b: HourBlend, h: string) => (b.from === h ? 1 - b.t : 0) + (b.to === h ? b.t : 0) + (b.from === b.to && b.from === h ? b.t : 0);
        let before = gardenHour(1439, times, side);
        for (let m = 0; m < 1440; m++) {
          const now = gardenHour(m, times, side);
          for (const h of ["night", "fajr", "maghrib", "day", "sunrise", "asr"]) expect(Math.abs(share(now, h) - share(before, h))).toBeLessThanOrEqual(LONGEST);
          before = now;
        }
      }
    }
  });
});

describe("one light becomes the next", () => {
  it("passes through everything between the two", () => {
    const from = sceneLight(plainHour("night"), 1);
    const to = sceneLight({ from: "fajr", to: "fajr", t: 0 }, 1);
    const half = sceneLight({ from: "night", to: "fajr", t: 0.5 }, 1);
    expect(half.stars).toBeCloseTo((from.stars + to.stars) / 2);
    expect(half.fogA).toBeCloseTo((from.fogA + to.fogA) / 2);
    expect(half.horizon.a).toBeCloseTo(to.horizon.a / 2);
    for (const i of [0, 1, 2]) {
      expect(half.ridge[0][i]).toBeCloseTo((from.ridge[0][i] + to.ridge[0][i]) / 2);
      expect(half.field.tip[i]).toBeCloseTo((from.field.tip[i] + to.field.tip[i]) / 2);
      expect(half.bed.sky[2][i]).toBeCloseTo((from.bed.sky[2][i] + to.bed.sky[2][i]) / 2);
    }
    expect(half.sky).toHaveLength(from.sky.length);
    expect(half.mode).toBe("night");
  });

  it("has as many colours in every sky, so any two can blend", () => {
    const skies = (["night", "fajr", "maghrib", "day", "sunrise", "asr"] as const).map((h) => sceneLight({ from: h, to: h, t: 0 }, 0.5).sky);
    for (const sky of skies) {
      expect(sky).toHaveLength(6);
      expect(sky.map((s) => s[0])).toEqual([...sky.map((s) => s[0])].sort((a, b) => a - b));
    }
  });

  it("keeps the hills pale with distance, and the light on the left, at every hour", () => {
    for (const h of ["night", "fajr", "maghrib", "day", "sunrise", "asr"] as const) {
      const light = sceneLight({ from: h, to: h, t: 0 }, 0.6);
      const bright = light.ridge.map((c) => c[0] + c[1] + c[2]);
      expect(bright[0]).toBeGreaterThan(bright[1]);
      expect(bright[1]).toBeGreaterThan(bright[2]);
      expect(light.dir[0]).toBeLessThan(0);
      expect(light.body.x).toBeLessThan(0.5);
    }
    // Lamps are lit from Maghrib to Fajr, and dew lies from Fajr until the sun has risen.
    expect(sceneLight({ from: "maghrib", to: "maghrib", t: 0 }, 0).lamp).toBeGreaterThan(0.5);
    expect(sceneLight({ from: "sunrise", to: "sunrise", t: 0 }, 0)).toMatchObject({ lamp: 0, dew: 1 });
    expect(sceneLight(plainHour("day"), 0).dew).toBe(0);
  });
});

describe("the clock of the sky", () => {
  const KEY = "noor_widget_prayer_v2";
  const timings = { Fajr: "05:14 (EET)", Sunrise: "06:47 (EET)", Dhuhr: "11:55", Asr: "14:48", Maghrib: "17:00", Isha: "18:23" };
  afterEach(() => localStorage.clear());

  it("reads today's real prayer times, with the sunrise", () => {
    expect(readSkyTimes()).toBeNull();
    localStorage.setItem(KEY, JSON.stringify(buildWidgetPayload(timings, "2026-12-22")));
    expect(readSkyTimes()).toEqual(CAIRO);
    // A record from before this version, and a broken one.
    const old = { ...buildWidgetPayload(timings, "2026-12-22"), sunrise: undefined };
    localStorage.setItem(KEY, JSON.stringify(old));
    expect(readSkyTimes()?.sunrise).toBe(CAIRO.fajr + 80);
    localStorage.setItem(KEY, "{oops");
    expect(readSkyTimes()).toBeNull();
  });

  it("paints the first frame by the same times, before the app is loaded", () => {
    const script = /<script id="design-bootstrap">([\s\S]*?)<\/script>/.exec(readFileSync("index.html", "utf8"))![1];
    const root = document.documentElement;
    localStorage.setItem("athar_design_v1", JSON.stringify({ design: "ufuq", palette: "time", look: "live" }));
    localStorage.setItem(KEY, JSON.stringify(buildWidgetPayload(timings, "2026-12-22")));
    vi.useFakeTimers();
    for (const [h, m] of [[0, 30], [5, 30], [6, 40], [6, 50], [12, 0], [16, 55], [17, 5], [23, 0]]) {
      const now = new Date(2026, 11, 22, h, m);
      vi.setSystemTime(now);
      root.removeAttribute("data-ufuq-palette");
      new Function(script)();
      expect(root.getAttribute("data-ufuq-palette")).toBe(isDarkOutside(now) ? "night" : "day");
    }
    vi.useRealTimers();
  });

  it("is dark from Maghrib until the sun rises", () => {
    const dark = (h: number, m: number, times = CAIRO) => isDarkOutside(new Date(2026, 11, 22, h, m), times);
    expect(dark(17, 1)).toBe(true);
    expect(dark(23, 30)).toBe(true);
    expect(dark(5, 30)).toBe(true);
    expect(dark(6, 46)).toBe(true);
    expect(dark(6, 48)).toBe(false);
    expect(dark(16, 59)).toBe(false);
    expect(dark(0, 30, NORTH)).toBe(true);
    expect(dark(20, 0, NORTH)).toBe(false);
  });
});

/** Just enough canvas to run the drawing without a screen. */
function fakeContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => {
      if (key in target) return target[key];
      if (key.startsWith("create") && key.endsWith("Gradient")) return () => gradient;
      if (key === "createImageData" || key === "getImageData") return (...a: number[]) => ({ data: new Uint8ClampedArray((a[a.length - 2] || 1) * (a[a.length - 1] || 1) * 4) });
      return () => undefined;
    },
    set: (target, key: string, value) => {
      target[key] = value;
      return true;
    },
  });
}
class FakeCanvas {
  private ctx = fakeContext();
  constructor(public width: number, public height: number) {}
  getContext() {
    return this.ctx;
  }
}

describe("the garden changes its light", () => {
  let frames: Array<(t: number) => void> = [];
  let clock = 0;
  const run = (until: () => boolean, most = 4000) => {
    let n = 0;
    while (!until() && n++ < most) {
      clock += 40;
      const due = frames;
      frames = [];
      for (const cb of due) cb(clock);
    }
    return n;
  };
  const canvas = () => new FakeCanvas(1, 1) as unknown as AnyCanvas;
  const DAY = "2026-12-22";
  type Inner = { turn: unknown; leaving: { left: number; image: unknown } | null; light: { mode: string; dark: number }; meadow: Meadow; awake: boolean };

  beforeEach(() => {
    frames = [];
    clock = 0;
    vi.stubGlobal("document", undefined);
    vi.stubGlobal("OffscreenCanvas", FakeCanvas);
    vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} quadraticCurveTo() {} });
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
    // The engine's own clock goes with the frames.
    let ticks = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock + ++ticks * 0.0005);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const garden = (live = true) => {
    const e = GardenEngine.create(canvas(), canvas(), { mode: "day", hour: plainHour("day"), blooms: 20, day: DAY, palmFruit: true, treeFruit: false, live })!;
    e.resize(390, 844, 1);
    if (live) e.start();
    return { e, inner: e as unknown as Inner };
  };

  it("paints the night beside the day, then lets the day fade over it", () => {
    const { e, inner } = garden();
    run(() => inner.meadow.plants.every((p) => p.body));
    e.setOptions({ mode: "night", hour: plainHour("night") });
    // Nothing on the screen has changed yet.
    expect(inner.light.mode).toBe("day");
    expect(inner.turn).toBeTruthy();
    run(() => !inner.turn);
    expect(inner.light.mode).toBe("night");
    expect(inner.leaving?.left).toBeGreaterThan(1);
    // The flowers are there from the first moment: none blinks out.
    expect(inner.meadow.plants.every((p) => p.body && p.head)).toBe(true);
    const frames = run(() => !inner.leaving);
    expect(frames).toBeGreaterThan(25);
    expect(frames).toBeLessThan(40);
    e.destroy();
  });

  // Two canvases, and from a worker each reaches the screen by itself: with the
  // land changed first, the whole garden flashed to day for one picture.
  it("covers the garden with the old picture before the land changes under it", () => {
    const { e, inner } = garden();
    run(() => inner.meadow.plants.every((p) => p.body));
    const seen: string[] = [];
    const screen = e as unknown as { bg: Record<string, unknown>; ctx: Record<string, unknown> };
    screen.bg.drawImage = () => seen.push("land");
    screen.ctx.drawImage = (image: unknown) => {
      if (inner.leaving && image === inner.leaving.image) seen.push(`old ${screen.ctx.globalAlpha}`);
    };
    e.setOptions({ mode: "night", hour: plainHour("night") });
    run(() => !inner.turn);
    run(() => !inner.leaving);
    const land = seen.indexOf("land");
    expect(seen.filter((x) => x === "land")).toHaveLength(1);
    expect(land).toBeGreaterThanOrEqual(2);
    // Fully covered for some pictures before it, and for some after.
    expect(seen.slice(0, land + 3).filter((x) => x !== "land").every((x) => x === "old 1")).toBe(true);
    expect(seen.at(-1)).not.toBe("old 1");
    e.destroy();
  });

  it("follows the last thing asked for, however fast it is asked", () => {
    const { e, inner } = garden();
    for (const mode of ["night", "day", "night", "day", "night"] as const) {
      e.setOptions({ mode, hour: plainHour(mode) });
      run(() => false, 1);
    }
    run(() => !inner.turn && !inner.leaving);
    expect(inner.light.mode).toBe("night");
    e.destroy();
  });

  it("changes with motion off too, without a fade, and then rests", () => {
    const { e, inner } = garden(false);
    expect(inner.awake).toBe(false);
    e.setOptions({ hour: { from: "day", to: "asr", t: 0.5 } });
    run(() => !inner.turn);
    expect(inner.leaving).toBeNull();
    run(() => !inner.awake, 5);
    expect(inner.awake).toBe(false);
    e.destroy();
  });

  it("stands still while the page moves under a finger, and goes on from the same moment", () => {
    const { e, inner } = garden();
    const draws = vi.spyOn(e as unknown as { drawFrame(t: number): void }, "drawFrame");
    run(() => inner.meadow.plants.every((p) => p.body));
    const at = () => draws.mock.lastCall![0];
    const before = at();
    e.setHeld(true);
    run(() => false, 2);
    const count = draws.mock.calls.length;
    // Three seconds of scrolling: no picture, and no frame asked for.
    run(() => false, 75);
    expect(draws.mock.calls.length).toBe(count);
    expect(inner.awake).toBe(false);
    e.setHeld(false);
    run(() => false, 3);
    expect(draws.mock.calls.length).toBeGreaterThan(count);
    expect(at() - before).toBeLessThan(0.4);
    e.destroy();
  });

  it("sees a change of light through first, also while the page moves", () => {
    const { e, inner } = garden();
    run(() => inner.meadow.plants.every((p) => p.body));
    e.setHeld(true);
    run(() => !inner.awake);
    e.setOptions({ mode: "night", hour: plainHour("night") });
    run(() => !inner.turn && !inner.leaving);
    expect(inner.light.mode).toBe("night");
    expect(inner.leaving).toBeNull();
    run(() => !inner.awake, 5);
    expect(inner.awake).toBe(false);
    e.destroy();
  });

  it("is never left empty by a new size while the page moves", () => {
    const { e, inner } = garden();
    run(() => inner.meadow.plants.every((p) => p.body));
    e.setHeld(true);
    run(() => !inner.awake);
    const draws = vi.spyOn(e as unknown as { drawFrame(t: number): void }, "drawFrame");
    e.resize(390, 900, 1);
    expect(draws).toHaveBeenCalled();
    e.destroy();
  });

  it("does not disturb a rose that is opening on «السبحة»", () => {
    const b = PlantingBed.create(canvas(), { mode: "day", hour: plainHour("day"), day: DAY, blooms: 14, live: true })!;
    b.resize(350, 140, 1);
    b.start();
    const inner = b as unknown as Inner;
    run(() => false, 10);
    b.dhikr(15, 1);
    run(() => false, 50);
    const rose = inner.meadow.plants.find((p) => p.seeded)!;
    const age = rose.age!;
    b.setOptions({ mode: "night", hour: plainHour("night") });
    run(() => !inner.turn);
    expect(inner.light.mode).toBe("night");
    expect(rose.age).toBeGreaterThanOrEqual(age);
    expect(b.planting).toBe(1);
    run(() => b.planting === 0, (PLANTING.settled * 1000) / 40);
    expect(b.planting).toBe(0);
    // It has just opened: dew lies on it, and dries.
    run(() => rose.wet > 0.5, 60);
    expect(rose.wet).toBeGreaterThan(0.5);
    run(() => rose.age === null && rose.wet === 0);
    expect(rose.wet).toBe(0);
    b.destroy();
  });
});

describe("the small lives", () => {
  it("shine quickly and fade slowly", () => {
    const shine = Array.from({ length: 200 }, (_, i) => fireflyLight(i / 100));
    const peak = shine.indexOf(Math.max(...shine));
    expect(peak).toBeLessThan(25);
    expect(shine[peak]).toBeCloseTo(1);
    expect(shine.filter((v) => v > 0.02).length).toBeGreaterThan(peak * 5);
    expect(fireflyLight(3)).toBe(0);
  });

  it("flap, then glide", () => {
    const beats = Array.from({ length: 900 }, (_, i) => wingBeat(i / 60, 0));
    const still = beats.filter((v, i) => i && Math.abs(v - beats[i - 1]) < 0.002).length;
    expect(still).toBeGreaterThan(200);
    expect(still).toBeLessThan(700);
    expect(Math.min(...beats)).toBeLessThan(-0.8);
  });
});
