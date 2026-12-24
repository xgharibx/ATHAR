/**
 * «السبحة»'s planting: each dhikr is planted in sight, the flower keeps its
 * place, and counting fast never makes a queue.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bloomTarget } from "@/components/ufuq/garden/gardenMath";
import { gardenPlants, HEROES, OWN_BLOOMS } from "@/components/ufuq/garden/gardenPlan";
import { FIELD_MOST, FIELD_OPEN, fieldPlan, hillBlooms, type FieldFlower } from "@/components/ufuq/garden/flowerField";
import { MAX_PLANTINGS, PlantingBed } from "@/components/ufuq/garden/PlantingBed";
import { Meadow, PLANTING, type MeadowLayout } from "@/components/ufuq/garden/meadow";
import { BEAT_MS, GardenWatch, Heartbeat, SILENT_MS, STALLS } from "@/components/ufuq/garden/gardenWatch";
import { FramePace } from "@/components/ufuq/garden/framePace";
import { packSheet, type SheetSprite } from "@/components/ufuq/garden/spriteSheet";
import { GardenEngine } from "@/components/ufuq/garden/GardenEngine";
import type { AnyCanvas } from "@/components/ufuq/garden/canvasKit";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const DAY = "2026-12-21";

/** Just enough canvas to run the drawing without a screen. */
class FakeContext {
  [key: string]: unknown;
  static make() {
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
}
class FakeCanvas {
  private ctx = FakeContext.make();
  constructor(public width: number, public height: number) {}
  getContext() {
    return this.ctx;
  }
}

let frames: Array<(t: number) => void> = [];
let clock = 0;
function run(seconds: number, frame = 40) {
  for (let i = 0; i < Math.round((seconds * 1000) / frame); i++) {
    clock += frame;
    const due = frames;
    frames = [];
    for (const cb of due) cb(clock);
  }
}

beforeEach(() => {
  frames = [];
  clock = 0;
  vi.stubGlobal("OffscreenCanvas", FakeCanvas);
  vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} quadraticCurveTo() {} });
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
});
afterEach(() => vi.unstubAllGlobals());

type Inner = { meadow: Meadow; lights: Array<{ to: object }> };
const field = (m: Meadow) => m.field as unknown as { flowers: FieldFlower[]; fresh: FieldFlower[]; coat: { laid: number; look: { mode: string } } };
const canvas = () => new FakeCanvas(1, 1) as unknown as AnyCanvas;
function bed(blooms = OWN_BLOOMS, live = true) {
  const b = PlantingBed.create(canvas(), { mode: "night", day: DAY, blooms, live })!;
  b.resize(350, 140, 1);
  b.start();
  return { b, inner: b as unknown as Inner };
}

describe("today's flowers keep their place", () => {
  it("are the same after every load, and each new one only adds", () => {
    const ten = gardenPlants(DAY, 10);
    expect(gardenPlants(DAY, 10)).toEqual(ten);
    expect(gardenPlants(DAY, 25).slice(0, ten.length)).toEqual(ten);
    expect(new Set(gardenPlants(DAY, 50).map((p) => p.id)).size).toBe(OWN_BLOOMS + 50);
  });

  it("are a new garden each day, whose own flowers stay", () => {
    const today = gardenPlants(DAY, 20);
    const tomorrow = gardenPlants("2026-12-22", 20);
    expect(tomorrow.filter((p) => !p.planted)).toEqual(today.filter((p) => !p.planted));
    expect(tomorrow.filter((p) => p.planted)).not.toEqual(today.filter((p) => p.planted));
  });

  it("start with a rose in the middle, and never bunch up", () => {
    const planted = gardenPlants(DAY, 50, 0);
    expect(planted[0]).toMatchObject({ kind: "rose", variant: 0, slot: 0.5 });
    // Each fifth of the bed gets its share.
    for (let i = 0; i < 5; i++) expect(planted.filter((p) => Math.min(4, Math.floor(p.slot * 5)) === i).length).toBeGreaterThanOrEqual(5);
    for (const p of planted) {
      expect(p.slot).toBeGreaterThanOrEqual(0);
      expect(p.slot).toBeLessThanOrEqual(1);
    }
  });

  it("grow in drifts: a flower's neighbours are mostly of its own kind", () => {
    for (const day of [DAY, "2026-12-22", "2027-03-01"]) {
      const drift = gardenPlants(day, 50, 0).filter((p) => p.kind !== "rose");
      expect(new Set(drift.map((p) => p.kind)).size).toBe(5);
      const alike = drift.filter((p) => {
        const near = [...drift].filter((q) => q !== p).sort((a, b) => Math.abs(a.slot - p.slot) - Math.abs(b.slot - p.slot))[0];
        return near.kind === p.kind;
      });
      expect(alike.length / drift.length).toBeGreaterThan(0.6);
    }
  });

  it("gives every rose room of its own, in the bed and in the page's garden", () => {
    for (const day of [DAY, "2026-12-22", "2027-03-01", "d"]) {
      const roses = gardenPlants(day, 50).filter((p) => p.kind === "rose");
      for (const a of roses) for (const b of roses) {
        if (a === b) continue;
        // In a phone's pixels: a head is about 30 across.
        expect(Math.hypot((a.slot - b.slot) * 362, (a.depth - b.depth) * 84)).toBeGreaterThan(20);
      }
    }
  });

  it("gives a rose at the 33rd, the 66th and every hundredth count", () => {
    const roses = gardenPlants(DAY, HEROES, 0).filter((p) => p.kind === "rose").map((p) => p.index + 1);
    expect(roses).toContain(1);
    expect(roses).toContain(33);
    for (const count of [66, 100, 200, 1000]) expect(fieldPlan(DAY, count - HEROES - 1).kind).toBe("rose");
  });

  it("holds in the page's garden too, across a reload", () => {
    const make = (blooms: number) => {
      const e = GardenEngine.create(canvas(), canvas(), { mode: "night", blooms, day: DAY, palmFruit: false, treeFruit: false, live: false })!;
      e.resize(390, 844, 1);
      return e as unknown as { meadow: Meadow; setOptions(o: object): void };
    };
    const grown = make(OWN_BLOOMS);
    for (const blooms of [16, 20, 36, 90, 400]) grown.setOptions({ blooms });
    const places = (e: { meadow: Meadow }) => [...e.meadow.plants.map((p) => [p.plan.id, p.x, p.y, p.size]), ...field(e.meadow).flowers.map((f) => [f.n, f.x, f.y, f.k, f.plan.kind, f.plan.variant])];
    expect(places(grown)).toEqual(places(make(400)));
    expect(places(grown)).toHaveLength(400);
  });
});

describe("the field", () => {
  const planted = (n: number, w = 350, live = false) => {
    const b = PlantingBed.create(canvas(), { mode: "night", day: DAY, blooms: OWN_BLOOMS + n, live })!;
    b.resize(w, 140, 1);
    const { meadow } = b as unknown as Inner;
    return { b, meadow, shown: meadow.plants.filter((p) => p.plan.planted).length + field(meadow).flowers.length };
  };

  it("shows a flower for every count, past fifty and past a thousand", () => {
    for (const n of [0, 1, 49, 50, 51, 130, 1000]) expect(planted(n).shown).toBe(n);
  });

  it("stops getting denser where no eye could tell, and goes on standing", () => {
    const { b, meadow, shown } = planted(50_000);
    expect(shown).toBe(HEROES + FIELD_MOST);
    expect(field(meadow).coat.laid).toBe(FIELD_MOST);
    // A wide screen has room for more.
    expect(planted(50_000, 1200).shown).toBeGreaterThan(shown);
    b.destroy();
  });

  it("stands in sweeps, is another field each day, and is spread evenly", () => {
    const plans = Array.from({ length: 600 }, (_, i) => fieldPlan(DAY, i));
    expect(Array.from({ length: 600 }, (_, i) => fieldPlan(DAY, i))).toEqual(plans);
    expect(Array.from({ length: 600 }, (_, i) => fieldPlan("2026-12-23", i).kind)).not.toEqual(plans.map((p) => p.kind));
    expect(new Set(plans.map((p) => p.kind)).size).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < 6; i++) {
      const share = plans.filter((p) => Math.min(5, Math.floor(p.slot * 6)) === i).length;
      expect(share).toBeGreaterThan(75);
      expect(share).toBeLessThan(125);
    }
    // Next to a flower stands one of its kind far more often than chance would put it there.
    const alike = plans.filter((p) => {
      const away = (q: typeof p) => ((q.slot - p.slot) / p.s) ** 2 + (1 / q.s - 1 / p.s) ** 2;
      const near = plans.filter((q) => q !== p).sort((a, b) => away(a) - away(b))[0];
      return near.kind === p.kind;
    });
    const chance = [...new Set(plans.map((p) => p.kind))].reduce((sum, k) => sum + (plans.filter((p) => p.kind === k).length / plans.length) ** 2, 0);
    expect(alike.length / plans.length).toBeGreaterThan(chance * 1.7);
    for (const p of plans) {
      expect(p.s).toBeGreaterThanOrEqual(0.23);
      expect(p.s).toBeLessThanOrEqual(1);
    }
  });

  it("sends each count's light to its own flower, which opens as the light lands", () => {
    const { b, inner } = bed(OWN_BLOOMS + HEROES);
    run(0.5);
    b.dhikr(OWN_BLOOMS + HEROES + 1, 1);
    const [flower] = field(inner.meadow).flowers;
    expect(inner.lights.map((l) => l.to)).toEqual([flower]);
    run(0.6);
    expect(flower.age).toBeLessThan(0);
    run(0.3);
    expect(inner.lights).toHaveLength(0);
    expect(flower.age).toBeGreaterThan(0);
    run(FIELD_OPEN + 0.2);
    // Open, it lies with the others and is not drawn by itself any more.
    expect(field(inner.meadow).fresh).toHaveLength(0);
    expect(field(inner.meadow).coat.laid).toBe(1);
    b.destroy();
  });

  it("keeps up with any speed: a few lights in the air, and every flower there", () => {
    const { b, inner } = bed(OWN_BLOOMS + 40);
    run(0.5);
    for (let n = 41; n <= 200; n++) {
      b.dhikr(OWN_BLOOMS + n, 1);
      run(0.08);
      expect(inner.lights.length).toBeLessThanOrEqual(7);
      expect(field(inner.meadow).fresh.length).toBeLessThan(40);
    }
    run(PLANTING.settled);
    expect(field(inner.meadow).coat.laid).toBe(150);
    // Five hundred at once, from another phone: only the last are seen to open.
    b.dhikr(OWN_BLOOMS + 700, 500);
    expect(field(inner.meadow).fresh.length).toBeLessThan(40);
    run(3);
    expect(field(inner.meadow).coat.laid).toBe(650);
    b.destroy();
  });

  it("is painted again for another light before that light shows", () => {
    const { b, inner } = bed(OWN_BLOOMS + 400);
    run(2);
    b.setOptions({ mode: "night", hour: { from: "fajr", to: "fajr", t: 0 } });
    b.setOptions({ mode: "day", hour: { from: "day", to: "day", t: 0 } });
    for (let i = 0; i < 100 && field(inner.meadow).coat.look.mode === "night"; i++) run(0.04);
    expect(field(inner.meadow).coat.look.mode).toBe("day");
    expect(field(inner.meadow).coat.laid).toBe(350);
    b.destroy();
  });

  it("lets the hills bloom last, some counts at a time", () => {
    expect(hillBlooms(HEROES + 100)).toBe(0);
    expect(hillBlooms(300)).toBeGreaterThan(0);
    expect(hillBlooms(1000)).toBeGreaterThan(hillBlooms(300));
    // The still land is painted again only every twentieth count.
    expect(new Set(Array.from({ length: 200 }, (_, i) => hillBlooms(300 + i))).size).toBeLessThanOrEqual(11);
    expect(hillBlooms(1e9)).toBe(hillBlooms(1e6));

    const e = GardenEngine.create(canvas(), canvas(), { mode: "night", blooms: OWN_BLOOMS + 900, day: DAY, palmFruit: false, treeFruit: false, live: true })!;
    e.resize(390, 844, 1);
    e.start();
    const land = e as unknown as { hills: { day: string; n: number } };
    run(2);
    expect(land.hills).toEqual({ day: DAY, n: hillBlooms(900) });
    // At the new day they start again, under the same light.
    e.setOptions({ day: "2026-12-22", blooms: OWN_BLOOMS + 3 });
    for (let i = 0; i < 200 && land.hills.n; i++) run(0.04);
    expect(land.hills.n).toBe(0);
    e.destroy();
  });

  it("does not draw the page's garden again for every count while it rests", () => {
    const e = GardenEngine.create(canvas(), canvas(), { mode: "night", blooms: OWN_BLOOMS, day: DAY, palmFruit: false, treeFruit: false, live: true })!;
    e.resize(390, 844, 1);
    e.start();
    run(0.5);
    e.stop();
    let drawn = 0;
    (e as unknown as { ctx: Record<string, unknown> }).ctx.clearRect = () => { drawn += 1; };
    for (let n = 1; n <= 100; n++) e.setOptions({ blooms: OWN_BLOOMS + n });
    expect(drawn).toBe(0);
    e.start();
    run(1);
    expect(drawn).toBeGreaterThan(0);
    expect(field((e as unknown as Inner).meadow).coat.laid).toBe(50);
    e.destroy();
  });
});

describe("a dhikr is planted", () => {
  it("grows from a seed of light to a standing flower", () => {
    const { b, inner } = bed();
    run(0.5);
    b.dhikr(OWN_BLOOMS + 1, 1);
    expect(b.planting).toBe(1);
    run(PLANTING.bloom - 0.6);
    expect(b.planting).toBe(1);
    run(PLANTING.settled);
    expect(b.planting).toBe(0);
    expect(inner.meadow.plants.every((p) => p.age === null)).toBe(true);
    b.destroy();
  });

  it("never queues: at most two are planted at once, however fast the counting", () => {
    const { b, inner } = bed();
    run(0.5);
    for (let n = 1; n <= 100; n++) {
      b.dhikr(bloomTarget(n, n), 1);
      // Two are planted with a seed of light; those that come meanwhile get a small one each.
      if (n >= 3 && n <= 8) expect(inner.lights).toHaveLength(Math.min(6, n - 2));
      run(0.12);
      expect(b.planting).toBeLessThanOrEqual(MAX_PLANTINGS);
      expect(inner.lights.length).toBeLessThanOrEqual(7);
    }
    expect(inner.meadow.plants.filter((p) => p.plan.id.startsWith(DAY)).length).toBe(HEROES);
    expect(field(inner.meadow).flowers).toHaveLength(100 - HEROES);
    // The last count's flower is done as soon as any other would be.
    run(PLANTING.settled + 0.5);
    expect(inner.meadow.plants.every((p) => p.age === null)).toBe(true);
    b.destroy();
  });

  it("opens sooner when counting goes on, without a jump", () => {
    const time = (feed: boolean) => {
      const { b, inner } = bed();
      run(0.5);
      b.dhikr(OWN_BLOOMS + 1, 1);
      const p = inner.meadow.plants.find((x) => x.seeded)!;
      let took = 0;
      let last = 0;
      while ((p.age ?? Infinity) < PLANTING.bloom && took < 20) {
        if (feed && took % 1 < 0.04) b.dhikr(OWN_BLOOMS + 1, 1);
        run(0.04);
        took += 0.04;
        if (p.age !== null) {
          expect(p.age - last).toBeLessThan(0.13);
          last = p.age;
        }
      }
      b.destroy();
      return took;
    };
    expect(time(true)).toBeLessThan(time(false) - 0.8);
  });

  it("keeps growing when the phone is turned", () => {
    const { b, inner } = bed();
    run(0.5);
    b.dhikr(OWN_BLOOMS + 1, 1);
    run(3);
    const age = inner.meadow.plants.find((p) => p.seeded)!.age!;
    b.resize(640, 120, 1);
    expect(inner.meadow.plants.find((p) => p.seeded)!.age).toBe(age);
    b.destroy();
  });

  it("starts a new garden at the new day, and stands still when motion is off", () => {
    const { b, inner } = bed(OWN_BLOOMS + 5);
    b.dhikr(OWN_BLOOMS + 6, 1);
    b.setOptions({ day: "2026-12-22", blooms: OWN_BLOOMS });
    expect(inner.meadow.plants.some((p) => p.plan.id.startsWith(DAY))).toBe(false);
    b.destroy();

    const quiet = bed(OWN_BLOOMS, false);
    expect(frames).toHaveLength(0);
    quiet.b.dhikr(OWN_BLOOMS + 1, 1);
    expect(quiet.inner.meadow.plants.filter((p) => p.plan.id.startsWith(DAY))).toHaveLength(1);
    expect(quiet.inner.meadow.plants.every((p) => p.age === null)).toBe(true);
    quiet.b.destroy();
  });
});

describe("the meadow", () => {
  const LAYOUT: MeadowLayout = { w: 390, horizon: 675, bottom: 868, rows: 16, spread: 1.35, blade: [9, 64], bladeWidth: [1.1, 4.6], count: [270, 100], plantY: [692, 776], plantScale: [0.62, 1.16], margin: 14, tails: true };
  const field = (w = 390) => {
    const m = new Meadow();
    m.arrange({ ...LAYOUT, w }, 1);
    m.setPlants(gardenPlants(DAY, 20), false);
    return m;
  };

  it("leaves no bare ground: every row reaches into the one behind it", () => {
    const { rows } = field();
    for (let r = 1; r < rows.length; r++) expect(rows[r].y - rows[r].h * 0.8).toBeLessThan(rows[r - 1].y);
    // Across the front rows too, no gap wider than a finger's.
    for (const row of rows.slice(4)) {
      const x = row.blades.map((b) => b.x).sort((a, b) => a - b);
      expect(Math.max(...x.slice(1).map((v, i) => v - x[i]))).toBeLessThan(40);
    }
  });

  it("answers the wind late, and settles: nothing jumps", () => {
    const m = field();
    let fastest = 0;
    let before = m.plants.map((p) => p.s);
    for (let i = 0; i < 900; i++) {
      m.step(1 / 30);
      for (const [k, p] of m.plants.entries()) fastest = Math.max(fastest, Math.abs(p.s - before[k]));
      before = m.plants.map((p) => p.s);
      for (const p of m.plants) expect(Math.abs(p.s)).toBeLessThan(2);
    }
    expect(fastest).toBeGreaterThan(0.005);
    expect(fastest).toBeLessThan(0.2);
  });

  it("parts under a finger on both sides, then swings back", () => {
    const at = (touched: boolean) => {
      const m = field();
      const row = m.rows[10];
      const lean = (x: number) => row.pos[Math.round((x + 14) / 9)];
      const read = () => [lean(180), lean(220)];
      for (let i = 0; i < 12; i++) {
        if (touched) m.touch(200, row.y - row.h / 2, 0);
        m.step(1 / 30);
      }
      const during = read();
      for (let i = 0; i < 180; i++) m.step(1 / 30);
      return { during, after: read() };
    };
    const calm = at(false);
    const touched = at(true);
    expect(touched.during[0]).toBeLessThan(calm.during[0] - 0.25);
    expect(touched.during[1]).toBeGreaterThan(calm.during[1] + 0.25);
    touched.after.forEach((v, i) => expect(v).toBeCloseTo(calm.after[i], 1));
  });

  it("does not let a wide screen cost in proportion to its width", () => {
    const blades = (w: number) => field(w).rows.reduce((n, r) => n + r.blades.length, 0);
    expect(blades(1560)).toBeLessThan(blades(390) * 3);
  });

  it("only listens to the finger: scrolling and taps are the page's", () => {
    const touch = read("src/components/ufuq/garden/gardenTouch.ts");
    expect(touch).not.toMatch(/preventDefault|setPointerCapture|stopPropagation/);
    expect(touch.match(/passive: true/g)).toHaveLength(2);
  });
});

describe("a slow phone", () => {
  it("sees the heads of standing flowers as soon as each is painted, not all at the end", () => {
    const m = new Meadow();
    m.arrange({ w: 350, horizon: 56, bottom: 148, rows: 9, spread: 1.2, blade: [8, 36], bladeWidth: [1, 3], count: [60, 30], plantY: [74, 128], plantScale: [0.74, 1], margin: 20, tails: false }, 1);
    m.setPlants(gardenPlants(DAY, 30), false);
    const inner = m as unknown as { standingStep(p: object): number; stepsFrom(p: object, at: number): number[] };
    for (const p of m.plants) {
      const top = inner.standingStep(p);
      expect(inner.stepsFrom(p, top)).toEqual([top]);
      // One that comes up quietly passes through few steps, and always through the last.
      const steps = inner.stepsFrom(p, 0);
      expect(steps.length).toBeLessThan(8);
      expect(steps.at(-1)).toBe(top);
      expect(inner.stepsFrom({ ...p, seeded: true }, 0)).toHaveLength(top + 1);
    }
  });

  it("still sees its flower open in the same few seconds", () => {
    for (const frame of [40, 150, 400]) {
      const { b } = bed();
      run(1, frame);
      b.dhikr(OWN_BLOOMS + 1, 1);
      run(PLANTING.bloom - 1.2, frame);
      expect(b.planting).toBe(1);
      run(2, frame);
      expect(b.planting).toBe(0);
      b.destroy();
    }
  });

  it("is noticed by the time between frames, and not by one pause", () => {
    const quick = new FramePace();
    const paused = new FramePace();
    const slow = new FramePace();
    let noticed = 0;
    for (let i = 0; i < 200; i++) {
      expect(quick.slow(34)).toBe(false);
      expect(paused.slow(i % 40 === 0 ? 9000 : 34)).toBe(false);
      if (slow.slow(90)) noticed += 1;
    }
    expect(noticed).toBeGreaterThan(2);
  });

  it("starts again, drawn in the page, when its worker freezes — and only then", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    const page = { hidden: false };
    vi.stubGlobal("document", page);
    let frozen = 0;
    const watch = new GardenWatch(() => { frozen += 1; });
    watch.moving(true);
    // Its code may still be on the way.
    vi.advanceTimersByTime(SILENT_MS * 2);
    expect(frozen).toBe(0);
    for (let i = 0; i < 20; i++) {
      watch.beat();
      vi.advanceTimersByTime(BEAT_MS);
    }
    expect(frozen).toBe(0);
    // Hidden or resting, silence is no freeze.
    page.hidden = true;
    vi.advanceTimersByTime(SILENT_MS * 4);
    page.hidden = false;
    watch.moving(false);
    vi.advanceTimersByTime(SILENT_MS * 4);
    expect(frozen).toBe(0);
    watch.moving(true);
    vi.advanceTimersByTime(SILENT_MS + 1500);
    expect(frozen).toBe(1);
    vi.advanceTimersByTime(SILENT_MS * 4);
    expect(frozen).toBe(1);
    vi.useRealTimers();
  });

  it("starts again too when it is held up again and again, but not for being slow", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", { hidden: false });
    /** Pictures `usual` ms apart, every `nth` of them `late`. */
    const garden = (usual: number, nth: number, late: number, seconds: number) => {
      let frozen = 0;
      const watch = new GardenWatch(() => { frozen += 1; });
      watch.moving(true);
      const heart = new Heartbeat((held) => watch.beat(held));
      for (let t = 0, i = 0; t < seconds * 1000; i++) {
        const gap = i % nth === nth - 1 ? late : usual;
        t += gap;
        vi.advanceTimersByTime(gap);
        heart.frame();
      }
      watch.moving(false);
      return frozen;
    };
    expect(garden(60, 60, 1300, 25)).toBe(1);
    // One long picture now and then is no freeze, and neither is a phone this slow all the time.
    expect(garden(40, 500, 1300, 60)).toBe(0);
    expect(garden(600, 4, 900, 60)).toBe(0);
    expect(STALLS).toBeGreaterThan(1);
    vi.useRealTimers();
  });

  it("draws every standing flower from one sheet", () => {
    const { b, inner } = bed(OWN_BLOOMS + 30, false);
    const sheets = new Set(inner.meadow.plants.flatMap((p) => [p.body?.canvas, p.head?.canvas]));
    expect(sheets.size).toBe(1);
    expect(sheets.has(undefined)).toBe(false);
    b.destroy();
  });

  it("lays the pieces of a sheet apart, and keeps to one it can hold", () => {
    const piece = (w: number, h: number): SheetSprite => ({ canvas: new FakeCanvas(w, h) as unknown as AnyCanvas, w, h, ax: 0, ay: 0 });
    const sheet = packSheet(Array.from({ length: 60 }, (_, i) => piece(60 + (i % 7) * 30, 40 + (i % 5) * 25)))!;
    for (const a of sheet) for (const b of sheet) {
      if (a === b) continue;
      const apart = a.at!.x + a.at!.w <= b.at!.x || b.at!.x + b.at!.w <= a.at!.x || a.at!.y + a.at!.h <= b.at!.y || b.at!.y + b.at!.h <= a.at!.y;
      expect(apart).toBe(true);
    }
    expect(packSheet(Array.from({ length: 40 }, () => piece(900, 900)))).toBeNull();
  });
});

describe("text over the garden", () => {
  it("is read off a card's paper, never off the grass", () => {
    const css = read("src/styles/ufuq.css");
    expect(css).toContain('[data-ufuq-look="garden"] .glass:not([class*=" bg-"], [class^="bg-"])');
    expect(css).toContain(".glass.bg-accent-8");
    expect(css).toContain('[data-ufuq-look="garden"] .ls-entry');
    // Headings stand on no card, and nothing is put behind them: neither a patch nor a glow (tests/clearCards.test.tsx).
    expect(css).not.toMatch(/\.u-section-head h2[^{]*\)::before \{/);
    expect(read("src/pages/Library.tsx")).toContain("var(--u-surface, transparent)");
  });
});

describe("the window on «السبحة»", () => {
  it("is there only with «أفق»'s garden, and asks for one garden moving at a time", () => {
    const page = read("src/pages/Sebha.tsx");
    expect(page).toContain('prefs.designMode === "ufuq" && prefs.ufuqLook !== "plain"');
    expect(page.indexOf("<PlantingWindow")).toBeLessThan(page.indexOf("<CircularRing percent"));
    const window = read("src/components/ufuq/garden/PlantingWindow.tsx");
    expect(window).toContain("coverGarden()");
    // Only a count vibrates in Athar (lib/haptics.ts): a flower opening does not.
    expect(window).not.toMatch(/haptic/i);
  });
});
