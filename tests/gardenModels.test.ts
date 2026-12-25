/**
 * The models of the garden: the bostan, the rise with its mosque, the palm and the trees.
 * Their pictures are whole and small, their lights mix as they should, the first
 * picture waits for them only so long, and the garden stands without them too.
 */
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import shapes from "@/assets/garden/models.json";
import { lawnOf, lightModel, toneOf, type Model, type ModelLight, type Models, type Shape } from "@/components/ufuq/garden/gardenModels";
import { bostanAir, bostanGrows, bostanPlace, bostanPoint, hillAir } from "@/components/ufuq/garden/bostan";
import { Butterflies, KINDS, wingLift } from "@/components/ufuq/garden/butterflies";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import { plainHour, type Hour } from "@/components/ufuq/garden/gardenHours";
import { GardenEngine } from "@/components/ufuq/garden/GardenEngine";
import { PlantingBed } from "@/components/ufuq/garden/PlantingBed";
import type { AnyCanvas, Ctx2D } from "@/components/ufuq/garden/canvasKit";
import type { Meadow, Plant } from "@/components/ufuq/garden/meadow";

const at = (path: string) => resolve(process.cwd(), path);
const NAMES = Object.keys(shapes) as Array<keyof typeof shapes>;

/** Width and height, from the head of a WebP file. */
function sizeOf(path: string): [number, number] {
  const b = readFileSync(path);
  expect(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12)).toBe("RIFFWEBP");
  const kind = b.toString("latin1", 12, 16);
  if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") {
    const v = b.readUInt32LE(21);
    return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1];
  }
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
}

/** A canvas that keeps its points; an image drawn on it fills it with one colour. */
class Points {
  data: Uint8ClampedArray;
  drawn: unknown[][] = [];
  constructor(public width: number, public height: number) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }
  getContext() {
    const keep: Record<string, unknown> = {
      drawImage: (image: { fill?: number[] }, ...rest: unknown[]) => {
        this.drawn.push([image, ...rest]);
        if (image.fill) for (let i = 0; i < this.data.length; i++) this.data[i] = image.fill[i % 4];
      },
      getImageData: (_x: number, y: number, w: number, h: number) => ({ data: this.data.slice(y * this.width * 4, (y * this.width + w * h) * 4) }),
      putImageData: (image: { data: Uint8ClampedArray }, _x: number, y: number) => this.data.set(image.data, y * this.width * 4),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }),
    };
    return new Proxy(keep, {
      get: (target, key: string) => (key in target ? target[key] : /^create.*Gradient$/.test(key) ? () => ({ addColorStop() {} }) : () => undefined),
      set: (target, key: string, value) => {
        target[key] = value;
        return true;
      },
    });
  }
}
const canvas = () => new Points(1, 1) as unknown as AnyCanvas;

let frames: Array<(t: number) => void> = [];
let clock = 0;
const run = (seconds: number) => {
  for (let i = 0; i < seconds * 25; i++) {
    clock += 40;
    const due = frames;
    frames = [];
    for (const cb of due) cb(clock);
  }
};
beforeEach(() => {
  frames = [];
  clock = 0;
  vi.stubGlobal("OffscreenCanvas", Points);
  vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} quadraticCurveTo() {} });
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A small model: every point covered, with each light as given. */
function model(lights: number[], colour = [255, 255, 255, 255], name = "hill"): Model {
  const shape: Shape = { w: 20, h: 12, scale: 1, panels: [1, ...lights.map(() => 1)], parts: [{ name, x: 0, y: 0, w: 20, h: 12, ax: 10, ay: 12 }] };
  const values = [255, ...lights.map((v) => Math.round(255 * v ** (1 / 2.2)))];
  return { shape, lights: Uint8Array.from({ length: 20 * 12 * values.length }, (_, i) => values[Math.floor(i / 240)]), colour: { fill: colour } as unknown as CanvasImageSource };
}
const models = (): Models => ({ hill: model([0.5, 0.3, 0.5, 0.2, 0.1]), bostan: model([0.5, 0.3, 0.5, 0.2, 0.1], undefined, "bostan"), trees: model([0.5, 0.3, 0.5, 0.2, 0.1], undefined, "palm-1"), palm: model([0.5, 0.3, 0.5], undefined, "trunk"), pomegranate: model([0.5, 0.3, 0.5], undefined, "tree"), cypress: model([0.5, 0.3, 0.5], undefined, "tree") });

describe("the pictures of the models", () => {
  it("are the sizes the app expects, and small in all", () => {
    let bytes = 0;
    for (const name of NAMES) {
      const { w, h, panels, parts } = shapes[name];
      expect(sizeOf(at(`src/assets/garden/${name}.webp`))).toEqual([w, h * panels.length]);
      expect(sizeOf(at(`src/assets/garden/${name}-colour.webp`))).toEqual([Math.ceil(w / 2), Math.ceil(h / 2)]);
      for (const p of parts) {
        expect(p.x + p.w).toBeLessThanOrEqual(w);
        expect(p.y + p.h).toBeLessThanOrEqual(h);
      }
      for (const file of [name, `${name}-colour`]) bytes += statSync(at(`src/assets/garden/${file}.webp`)).size;
    }
    expect(bytes).toBeLessThan(1100 * 1024);
  });

  it("carry every part the garden moves", () => {
    const grove = readFileSync(at("src/components/ufuq/garden/grove.ts"), "utf8");
    const crown = [...grove.matchAll(/\["(\w+)", -?[\d.]+, [\d.]+\]/g)].map((m) => m[1]);
    expect(crown.sort()).toEqual(shapes.palm.parts.map((p) => p.name).sort());
    expect(shapes.pomegranate.parts.map((p) => p.name)).toEqual(["tree", "fruit"]);
  });

  it("are kept for the website offline, and can be made again from the repository", () => {
    expect(readFileSync(at("vite.config.ts"), "utf8")).toContain('"assets/{hill,bostan,trees,palm,pomegranate,cypress}-*.webp"');
    for (const name of NAMES) expect(readFileSync(at("tools/garden-models/render.mjs"), "utf8")).toContain(`${name}: "./${name}.mjs"`);
    expect(readFileSync(at("docs/CONTENT_LICENSES.md"), "utf8")).toContain("tools/garden-models");
  });
});

describe("one model under every hour's light", () => {
  const mixed = (m: Model, light: ModelLight, air?: () => number) => {
    const { lit, jobs } = lightModel(m, light, air);
    for (const job of jobs) job();
    return [...(lit.canvas as unknown as Points).data.slice(-4)];
  };
  const of = (hour: Hour) => sceneLight(plainHour(hour), 0.9).model;
  const bright = (c: number[]) => c[0] + c[1] + c[2];

  it("is brightest at noon, golden at العصر, and blue by moonlight", () => {
    const stone = model([0.5, 0.4, 0.5, 0, 0]);
    const [day, asr, night] = (["day", "asr", "night"] as const).map((h) => mixed(stone, of(h)));
    expect(bright(day)).toBeGreaterThan(bright(night) * 2);
    expect(asr[0] - asr[2]).toBeGreaterThan(day[0] - day[2] + 20);
    expect(night[2]).toBeGreaterThan(night[0]);
  });

  it("is lit by its lamps after dark, warmly, and not by day", () => {
    const wall = [0.05, 0.05, 0.1];
    const lamps = (hour: "day" | "night" | "fajr" | "maghrib") => mixed(model([...wall, 0.5, 0]), of(hour)).map((v, i) => v - mixed(model([...wall, 0, 0]), of(hour))[i]);
    expect(bright(lamps("day"))).toBe(0);
    for (const hour of ["night", "fajr", "maghrib"] as const) {
      const warm = lamps(hour);
      expect(warm[0]).toBeGreaterThan(40);
      expect(warm[0]).toBeGreaterThan(warm[2]);
    }
  });

  it("keeps empty ground empty, and fades into the air with distance", () => {
    const m = model([0.2, 0.2, 0.2, 0, 0]);
    const near = mixed(m, of("day"), () => 0);
    const far = mixed(m, of("day"), () => 1);
    expect(bright(far)).toBeGreaterThan(bright(near));
    m.lights.fill(0, 0, 240);
    expect(mixed(m, of("day"))[3]).toBe(0);
  });

  it("is painted in pieces, and the whole of it", () => {
    const big = shapes.palm;
    const lights = new Uint8Array(big.w * big.h * big.panels.length).fill(200);
    const { lit, jobs } = lightModel({ shape: big, lights, colour: { fill: [200, 200, 200, 255] } as unknown as CanvasImageSource }, of("day"));
    expect(jobs.length).toBeGreaterThan(5);
    for (const job of jobs) job();
    const { data } = lit.canvas as unknown as Points;
    expect(data[3]).toBe(200);
    expect(data[data.length - 1]).toBe(200);
  });

  it("gives the ground beside it the same green", () => {
    const [r, g, b] = toneOf([0.1, 0.18, 0.04], of("day"), 0.6, 0);
    expect(g).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(b);
    expect(bright(toneOf([0.1, 0.18, 0.04], of("night"), 0.6, 0))).toBeLessThan((r + g + b) / 2);
  });
});

describe("the bostan", () => {
  it("shows the whole mosque between the trees on every phone, far off and high, the garden running toward us", () => {
    const [door, below, metre] = shapes.hill.marks.mosque;
    for (const w of [360, 390, 412, 430]) {
      const place = bostanPlace(w, 675);
      // From one minaret to the other.
      expect(place.x + (door! - 23 * metre!) * place.k).toBeGreaterThan(w * 0.2);
      expect(place.x + (door! + 23 * metre!) * place.k).toBeLessThan(w * 0.66);
      // On the rise beyond the bostan: half as large as things at its end, and well above them.
      const [, end, near] = bostanPoint(place, 0, 0, 0);
      expect(metre! * place.k).toBeLessThan(near * 0.55);
      expect(place.y + below! * place.k).toBeLessThan(end - 60);
      const rows = [9, 30, 50, 70].map((z) => bostanPoint(place, 0, 0, z)[1]);
      expect([...rows].sort((a, b) => a - b)).toEqual(rows);
      // It ends where the grass begins.
      expect(Math.abs(bostanPoint(place, 0, 0, 77)[1] - 675)).toBeLessThan(14);
    }
  });

  it("lets the last flowers up on its lawns, never on the water or the paths", () => {
    const lawn = model([0.3, 0.3, 0.3, 0, 0], [198, 255, 123, 255]);
    const stone = model([0.3, 0.3, 0.3, 0, 0], [255, 236, 205, 255]);
    expect(lawnOf(lawn)(5, 5)).toBe(true);
    expect(lawnOf(stone)(5, 5)).toBe(false);
    expect(lawnOf(lawn)(-3, 5)).toBe(false);
    const { x, y } = bostanPlace(390, 675);
    expect(bostanGrows({ bostan: lawn, hill: stone }, 390, 675)(x, y - 3)).toBe(true);
    expect(bostanGrows({ bostan: stone, hill: lawn }, 390, 675)(x, y - 3)).toBe(false);
    // Where the bostan's picture is empty, the grass of the rise shows.
    const empty = model([0.3, 0.3, 0.3, 0, 0], [198, 255, 123, 255]);
    empty.lights.fill(0, 0, 240);
    expect(bostanGrows({ bostan: empty, hill: lawn }, 390, 675)(x, y - 3)).toBe(true);
    expect(bostanGrows({ bostan: empty, hill: stone }, 390, 675)(x, y - 3)).toBe(false);
    // Beside them the ground is open, but not the sky above it.
    const both = bostanGrows({ bostan: stone, hill: stone }, 390, 675);
    expect(both(x + 100, 670)).toBe(true);
    expect(both(x + 100, 600)).toBe(false);
  });

  // The owner, 2026-12-25: «I don't want the mist».
  it("has clear air before it: the far mosque keeps its colours, and near things are clearer than what is behind them", () => {
    for (let y = 0; y <= 1; y += 0.05) {
      expect(hillAir(y)).toBeLessThan(0.35);
      expect(bostanAir(y)).toBeLessThan(0.07);
    }
    expect(bostanAir(1)).toBeLessThan(hillAir(1));
    const drawn = ["GardenEngine.ts", "gardenSky.ts", "paintOrders.ts", "chip/ChipGarden.ts", "chip/Shade.ts"].map((file) => readFileSync(at(`src/components/ufuq/garden/${file}`), "utf8")).join("\n");
    expect(drawn).not.toMatch(/mist/i);
    // By day nothing at all lies over it behind clear cards.
    expect(readFileSync(at("src/components/ufuq/garden/LiveGardenBackdrop.tsx"), "utf8")).toContain("veil: stage || clearDay ? 0");
  });
});

describe("the first picture", () => {
  const garden = (coming: Promise<Models | null>, live = true) => {
    const e = GardenEngine.create(canvas(), canvas(), { mode: "day", hour: plainHour("day"), blooms: 40, day: "2026-12-22", palmFruit: true, treeFruit: true, live })!;
    e.expect(coming);
    e.resize(390, 844, 1);
    e.start();
    return { e, inner: e as unknown as { painted: boolean; models: Models | null; turn: unknown; plants: { grove: unknown } | null } };
  };

  it("waits for the models, then shows them from the start", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let come: (m: Models) => void = () => undefined;
    const { e, inner } = garden(new Promise((r) => { come = r; }));
    let shown = 0;
    e.onShown = () => { shown += 1; };
    e.setOptions({ blooms: 50 });
    run(0.5);
    expect(inner.painted).toBe(false);
    expect(shown).toBe(0);
    come(models());
    await vi.advanceTimersByTimeAsync(1);
    run(0.5);
    // The page is told once, and only then shows it.
    expect(shown).toBe(1);
    expect(inner.painted).toBe(true);
    expect(inner.plants?.grove).toBeTruthy();
    run(1);
    e.destroy();
  });

  it("waits only so long: then it is drawn without them, and they fade in when they come", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let come: (m: Models) => void = () => undefined;
    const { e, inner } = garden(new Promise((r) => { come = r; }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(inner.painted).toBe(true);
    expect(inner.plants?.grove).toBeNull();
    run(0.5);
    come(models());
    await vi.advanceTimersByTimeAsync(1);
    expect(inner.turn).toBeTruthy();
    for (let i = 0; i < 60 && inner.turn; i++) run(0.2);
    expect(inner.plants?.grove).toBeTruthy();
    e.destroy();
  });

  it("stands as it is drawn where the pictures cannot be read, and is not disturbed once it is gone", async () => {
    const { e, inner } = garden(Promise.resolve(null));
    await Promise.resolve();
    await Promise.resolve();
    expect(inner.painted).toBe(true);
    expect(inner.plants?.grove).toBeNull();
    run(1);
    e.destroy();
    const late = garden(new Promise((r) => { setTimeout(() => r(models()), 5); }));
    late.e.destroy();
    await new Promise((r) => { setTimeout(r, 20); });
    expect(late.inner.painted).toBe(false);
  });

  it("is a finished one with motion off", async () => {
    const { e, inner } = garden(Promise.resolve(models()), false);
    await Promise.resolve();
    await Promise.resolve();
    expect(inner.plants?.grove).toBeTruthy();
    expect(frames).toHaveLength(0);
    e.destroy();
  });

  it("has the same mosque in the window on «السبحة»", async () => {
    const b = PlantingBed.create(canvas(), { mode: "night", day: "2026-12-22", blooms: 20, live: true })!;
    b.expect(Promise.resolve(models().hill));
    b.resize(350, 140, 1);
    b.start();
    const inner = b as unknown as { hill: unknown; still: unknown; waiting: boolean };
    run(0.2);
    expect(inner.still).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    expect(inner.waiting).toBe(false);
    run(0.2);
    expect(inner.hill).toBeTruthy();
    expect(inner.still).toBeTruthy();
    b.destroy();
  });
});

describe("what hangs in the trees", () => {
  it("is there only when it has been earned", () => {
    const parts = (palmFruit: boolean, treeFruit: boolean) => {
      const front = new Points(1, 1);
      const e = GardenEngine.create(canvas(), front as unknown as AnyCanvas, { mode: "day", hour: plainHour("day"), blooms: 20, day: "2026-12-22", palmFruit, treeFruit, live: false })!;
      const m = models();
      m.palm.shape.parts.push({ ...m.palm.shape.parts[0], name: "dates1", x: 777 });
      m.pomegranate.shape.parts.push({ ...m.pomegranate.shape.parts[0], name: "fruit", x: 888 });
      (e as unknown as { models: Models }).models = m;
      e.resize(390, 844, 1);
      const seen = front.drawn.filter((d) => d.length === 9).map((d) => d[1]);
      e.destroy();
      return [seen.includes(777), seen.includes(888)];
    };
    expect(parts(false, false)).toEqual([false, false]);
    expect(parts(true, false)).toEqual([true, false]);
    expect(parts(false, true)).toEqual([false, true]);
  });
});

describe("the butterflies", () => {
  const flower = (x: number): Plant => ({ plan: { kind: "daisy" }, age: null, fade: 1, tx: x, ty: 700, y: 730, size: 20, s: 0 }) as unknown as Plant;
  const meadow = { plants: Array.from({ length: 14 }, (_, i) => flower(20 + i * 26)) } as unknown as Meadow;
  const quiet = new Points(1, 1).getContext() as unknown as Ctx2D;
  type Inner = { all: Array<{ x: number; y: number; to: Plant | null; u: number }> };

  it("are of five kinds, and raise their wings in beats and glides", () => {
    expect(KINDS).toHaveLength(5);
    const lifts = Array.from({ length: 900 }, (_, i) => wingLift(i / 30, 1));
    expect(Math.max(...lifts)).toBeLessThan(1.45);
    expect(Math.min(...lifts)).toBeGreaterThan(-0.6);
    const still = lifts.slice(1).filter((v, i) => Math.abs(v - lifts[i]) < 0.02).length;
    expect(still).toBeGreaterThan(90);
    expect(still).toBeLessThan(700);
  });

  it("fly without a jump, come down on flowers, and never two on one", () => {
    const b = new Butterflies(meadow);
    b.arrange(390, 675, 169);
    const { all } = b as unknown as Inner;
    expect(all.length).toBeGreaterThanOrEqual(6);
    let landed = 0;
    let before = all.map(({ x, y }) => [x, y]);
    for (let i = 0; i < 3000; i++) {
      b.draw(quiet, i / 30, 1 / 30, true, false);
      all.forEach((f, k) => {
        expect(Math.hypot(f.x - before[k][0], f.y - before[k][1])).toBeLessThan(16);
        if (f.to && f.u >= 1) landed += 1;
      });
      before = all.map(({ x, y }) => [x, y]);
      const chosen = all.flatMap((f) => (f.to ? [f.to] : []));
      expect(new Set(chosen).size).toBe(chosen.length);
    }
    expect(landed / (3000 * all.length)).toBeGreaterThan(0.25);
  });

  it("rest on flowers in a still picture, and wait where there are none", () => {
    const b = new Butterflies(meadow);
    b.arrange(390, 675, 169);
    b.draw(quiet, 0, 0, false, false);
    expect((b as unknown as Inner).all.every((f) => f.to && f.u === 1)).toBe(true);
    const none = new Butterflies({ plants: [] } as unknown as Meadow);
    none.arrange(390, 675, 169);
    expect(() => none.draw(quiet, 1, 0.03, false, true)).not.toThrow();
  });
});
