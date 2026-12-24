// @vitest-environment jsdom
/**
 * The garden on the graphics chip (src/components/ufuq/garden/chip): the same garden the
 * browser used to draw, handed over in one go. What is tested here is that hand-over: what
 * is sent, how seldom, and what becomes of it when the light changes.
 */
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Picture } from "@/components/ufuq/garden/canvasKit";
import { AIR, AIR_SHADER } from "@/components/ufuq/garden/chip/air";
import { Beat } from "@/components/ufuq/garden/chip/Beat";
import { Brush } from "@/components/ufuq/garden/chip/Brush";
import { ChipGarden } from "@/components/ufuq/garden/chip/ChipGarden";
import { Photo } from "@/components/ufuq/garden/chip/Photo";
import { NO_MIST, type ShadeLook } from "@/components/ufuq/garden/chip/Shade";
import { Sheets } from "@/components/ufuq/garden/chip/Sheets";
import { rampOf } from "@/components/ufuq/garden/chip/Turf";
import { plainHour } from "@/components/ufuq/garden/gardenHours";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import type { GardenOptions } from "@/components/ufuq/garden/GardenEngine";
import { Meadow, plainLook, SHADES } from "@/components/ufuq/garden/meadow";
import { PaintShop, type ShopAnswer, type ShopMessage } from "@/components/ufuq/garden/paintShop";
import type { Order } from "@/components/ufuq/garden/paintOrders";
import { mistNow } from "@/components/ufuq/garden/useDayMist";
import { chipConfetti } from "@/lib/confettiChip";

type Call = [name: string, args: unknown[]];
/** A chip that says yes to everything, and remembers what it was asked. */
function fakeChip(colour = 80) {
  const calls: Call[] = [];
  let made = 0;
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (_, key) => {
      if (typeof key !== "string") return undefined;
      if (/^[A-Z][A-Z_0-9]+$/.test(key)) return key;
      return (...a: unknown[]) => {
        calls.push([key, a]);
        if (key === "getProgramParameter") return a[1] === "LINK_STATUS" ? true : 0;
        if (key.startsWith("create")) return { made: ++made, kind: key.slice(6) };
        if (key === "getUniformLocation") return {};
        if (key === "isContextLost") return false;
        if (key === "readPixels") (a[6] as Uint8Array).fill(colour);
        if (key === "getExtension") return a[0] === "OES_vertex_array_object" ? null : { loseContext() {} };
        return undefined;
      };
    },
  }) as unknown as WebGLRenderingContext;
  return { gl, calls, count: (name: string) => calls.filter(([n]) => n === name).length, of: (name: string) => calls.filter(([n]) => n === name).map(([, a]) => a) };
}
const picture = (width: number, height = width) => ({ width, height }) as unknown as Picture;
const context = () => {
  const gradient = { addColorStop() {} };
  return new Proxy({} as Record<string, unknown>, {
    get: (t, key: string) => {
      if (key in t) return t[key];
      if (key.startsWith("create") && key.endsWith("Gradient")) return () => gradient;
      if (key === "createImageData" || key === "getImageData") return (...a: number[]) => ({ data: new Uint8ClampedArray((a.at(-2) || 1) * (a.at(-1) || 1) * 4) });
      return () => undefined;
    },
    set: (t, key: string, v) => {
      t[key] = v;
      return true;
    },
  });
};

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((kind: string) => (kind === "2d" ? context() : null) as never);
  vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} quadraticCurveTo() {} });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the photograph for when the chip is away", () => {
  it("is copied by the chip, and handed over in strips with the pictures that follow", () => {
    const { gl, count, of } = fakeChip();
    const photo = new Photo(gl);
    expect(photo.develop()).toBeNull();
    photo.take(390, 844);
    expect(count("copyTexImage2D")).toBe(1);
    let image: HTMLCanvasElement | null = null;
    let pictures = 0;
    for (; !image && pictures < 60; pictures++) {
      image = photo.develop();
      // The chip is given time to finish, and then never asked for more than one strip with a picture.
      expect(count("readPixels")).toBeLessThanOrEqual(Math.max(0, pictures - 2));
    }
    expect([image!.width, image!.height]).toEqual([390, 844]);
    let row = 0;
    for (const [x, y, w, h] of of("readPixels")) {
      expect([x, y, w]).toEqual([0, row, 390]);
      row += h as number;
    }
    expect(row).toBe(844);
    expect(photo.develop()).toBeNull();
    // Nothing of it stays on the chip.
    expect(count("deleteTexture")).toBe(2);
    expect(count("deleteFramebuffer")).toBe(1);
  });

  it("is not kept where the chip hands over black", () => {
    const photo = new Photo(fakeChip(0).gl);
    photo.take(390, 844);
    for (let i = 0; i < 60; i++) expect(photo.develop()).toBeNull();
  });

  // The first try at this was (toBlob). Android's WebView then needed five times the work for every picture after it.
  it("is never asked of the browser, nor is any other canvas of the garden", () => {
    const files = readdirSync("src/components/ufuq/garden", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(40);
    for (const f of files) expect(readFileSync(`src/components/ufuq/garden/${f}`, "utf8"), f).not.toMatch(/\.(toBlob|toDataURL|captureStream)\b/);
  });
});

describe("the brush", () => {
  const corners = (b: Brush, n = 0) => {
    const where = (b as unknown as { where: Float32Array }).where;
    return [0, 1, 2, 3].map((i) => [where[(n * 4 + i) * 4]!, where[(n * 4 + i) * 4 + 1]!]);
  };
  const brush = () => {
    const chip = fakeChip();
    const b = new Brush(chip.gl, new Sheets(chip.gl));
    b.begin(390, 844, 2);
    return { b, ...chip };
  };

  it("moves, turns and leans as a canvas does", () => {
    const { b } = brush();
    b.translate(100, 200);
    b.rotate(Math.PI / 2);
    b.scale(2, 3);
    b.drawImage(picture(10) as never, 1, 1, 10, 10);
    // The image's right is the page's down, twice as long; its down is the page's left, three times.
    expect(corners(b)[0]).toEqual([expect.closeTo(97, 3), expect.closeTo(202, 3)]);
    expect(corners(b)[1]).toEqual([expect.closeTo(97, 3), expect.closeTo(222, 3)]);
    expect(corners(b)[2]).toEqual([expect.closeTo(67, 3), expect.closeTo(202, 3)]);
    const { b: c } = brush();
    c.save();
    c.translate(50, 100);
    c.transform(1, 0, -0.5, 1, 0, 0);
    c.drawImage(picture(10) as never, 0, -10, 10, 10);
    // Leaning from its foot: the foot stays, the head goes over.
    expect(corners(c)[2]).toEqual([expect.closeTo(50, 3), expect.closeTo(100, 3)]);
    expect(corners(c)[0]).toEqual([expect.closeTo(55, 3), expect.closeTo(90, 3)]);
    c.restore();
    c.drawImage(picture(10) as never, 0, 0, 10, 10);
    expect(corners(c, 1)[0]).toEqual([0, 0]);
  });

  it("asks the chip once for a thousand pieces of a sheet, and sends each image once", () => {
    const { b, count, of } = brush();
    const images = Array.from({ length: 20 }, () => picture(30, 40));
    for (let k = 0; k < 2; k++) {
      b.begin(390, 844, 2);
      for (let i = 0; i < 1000; i++) b.drawImage(images[i % 20] as never, i % 390, i % 844, 30, 40);
      b.end();
    }
    expect(count("texSubImage2D")).toBe(20);
    expect(count("drawElements")).toBe(2);
    expect(of("drawElements")[0]![1]).toBe(6000);
  });

  it("keeps the order of things, also round what has a program of its own", () => {
    const { b, calls } = brush();
    const one = picture(20);
    b.drawImage(one as never, 0, 0, 20, 20);
    b.then(() => calls.push(["grass", []]));
    b.drawImage(one as never, 0, 0, 20, 20);
    b.end();
    expect(calls.filter(([n]) => n === "drawElements" || n === "grass").map(([n]) => n)).toEqual(["drawElements", "grass", "drawElements"]);
  });

  it("adds light without covering what is there, and lays nothing down that cannot be seen", () => {
    const { b } = brush();
    const tint = (b as unknown as { tint: Uint8Array }).tint;
    b.globalAlpha = 0;
    b.drawImage(picture(9) as never, 0, 0, 9, 9);
    b.globalAlpha = 0.5;
    b.globalCompositeOperation = "lighter";
    b.drawImage(picture(9) as never, 0, 0, 9, 9);
    expect([...tint.slice(12, 16)]).toEqual([128, 128, 128, 0]);
    b.dot(5, 5, 2, 2, [200, 100, 0]);
    expect([...tint.slice(4 * 16 + 12, 4 * 16 + 16)]).toEqual([100, 50, 0, 0]);
  });

  it("is never asked for more than it has room for", () => {
    const { b } = brush();
    const one = picture(4);
    expect(() => { for (let i = 0; i < 9000; i++) b.line([0, 1, 2], [0, 1, 2], 1, [1, 2, 3]); b.drawImage(one as never, 0, 0, 4, 4); b.end(); }).not.toThrow();
  });
});

describe("the sheets", () => {
  it("lay images side by side, never on each other, and give a large one a sheet of its own", () => {
    const { gl, of } = fakeChip();
    const sheets = new Sheets(gl);
    const places = Array.from({ length: 300 }, (_, i) => sheets.of(picture(20 + ((i * 37) % 90), 16 + ((i * 53) % 120))));
    for (const [i, a] of places.entries()) {
      expect(a.x + a.w).toBeLessThanOrEqual(a.sheet.w);
      expect(a.y + a.h).toBeLessThanOrEqual(a.sheet.h);
      for (const b of places.slice(i + 1)) if (a.sheet === b.sheet) expect(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y).toBe(true);
    }
    const large = sheets.of(picture(1100, 801));
    expect([large.x, large.y, large.sheet.w, large.sheet.h]).toEqual([0, 0, 1100, 801]);
    // Every sheet is made at its full size at once, and only then written on.
    expect(of("texImage2D").every((a) => a.at(-1) === null)).toBe(true);
  });

  it("go with their light, all together; what is still wanted is sent again", () => {
    const { gl, count } = fakeChip();
    const sheets = new Sheets(gl);
    const [glow, rose, night] = [picture(48), picture(60), picture(60)];
    sheets.of(glow);
    const old = sheets.of(rose);
    sheets.turnPage();
    const fresh = sheets.of(night);
    expect(fresh.sheet).not.toBe(old.sheet);
    expect(old.sheet.gone).toBe(false);
    sheets.letGoOfOld();
    expect(old.sheet.gone).toBe(true);
    expect(fresh.sheet.gone).toBe(false);
    expect(count("deleteTexture")).toBe(1);
    const sent = count("texSubImage2D");
    expect(sheets.of(glow).sheet).toBe(fresh.sheet);
    expect(count("texSubImage2D")).toBe(sent + 1);
  });

  it("take an image again when it has been painted over, in the same place", () => {
    const { gl, count } = fakeChip();
    const sheets = new Sheets(gl);
    const one = picture(40);
    const at = sheets.of(one);
    sheets.changed(one);
    expect(count("texSubImage2D")).toBe(2);
    expect(sheets.of(one)).toBe(at);
  });
});

describe("the grass", () => {
  it("has the colours of the drawn grass, from its tips to its roots", () => {
    const ramp = rampOf(2, 5, (r, b) => [[0, [r * 100, b * 50, 10], 1], [0.5, [0, 0, 0], 1], [1, [200, 200, 200], 0]]);
    const at = (x: number, y: number) => [...ramp.data.slice((y * ramp.width + x) * 4, (y * ramp.width + x) * 4 + 4)];
    expect(ramp.width).toBe(10);
    expect(at(5 + 4, 0)[0]).toBeGreaterThan(95);
    expect(at(4, 0)[1]).toBeGreaterThan(190);
    expect(at(0, 31).slice(0, 3).every((v) => v < 8)).toBe(true);
    expect(at(0, 63)[3]).toBeLessThan(6);
  });

  it("is told of the wind in what every chip has room for, on a phone and on the widest screen", () => {
    // WebGL promises 128 of these to every page.
    expect(AIR).toBeLessThanOrEqual(100);
    expect(AIR_SHADER).toContain(`air[${AIR}]`);
  });

  it("bends by the same sums in the shader and in the page, or a seed head would float beside its blade", () => {
    const shader = readFileSync("src/components/ufuq/garden/chip/Turf.ts", "utf8");
    const page = readFileSync("src/components/ufuq/garden/meadow.ts", "utf8");
    for (const [chip, drawn] of [["sin(bend * 0.72)", "Math.sin(bend * 0.72)"], ["cos(bend * 0.82)", "Math.cos(bend * 0.82)"], ["sin(lean * 0.3) * 0.58", "Math.sin(a * 0.3) * bh * 0.58"], ["cos(lean * 0.3) * 0.62", "Math.cos(a * 0.3) * bh * 0.62"], ["wind.y * 0.62", "gust * 0.62"]]) {
      expect(shader).toContain(chip);
      expect(page).toContain(drawn);
    }
    expect(SHADES).toBe(5);
  });
});

describe("the paint shop", () => {
  const LEAF: Order = { what: "leaf", kind: "rose", mode: "day", dpr: 1, grade: { mul: [255, 255, 255], add: [0, 0, 0] } };
  const image = () => ({ canvas: picture(10) as ImageBitmap, w: 10, h: 10, ax: 0, ay: 0 });
  const withWorker = () => {
    const sent: ShopMessage[] = [];
    const worker = { postMessage: (m: ShopMessage) => sent.push(m), terminate: vi.fn(), onmessage: null as ((e: { data: ShopAnswer }) => void) | null, onerror: null as (() => void) | null };
    return { shop: new PaintShop(() => worker as unknown as Worker), sent, worker, answer: (id: number, made: ShopAnswer["image"]) => worker.onmessage!({ data: { id, image: made } }) };
  };

  it("orders an image once, however often it is asked for, and hands over the same one ever after", () => {
    const { shop, sent, answer } = withWorker();
    const who = {};
    const came = vi.fn();
    shop.onCome(came);
    for (let i = 0; i < 5; i++) expect(shop.get("a", who, () => LEAF)).toBeUndefined();
    expect(sent).toHaveLength(1);
    const leaf = image();
    answer(1, leaf);
    expect(came).toHaveBeenCalledTimes(1);
    expect(shop.get("a", {}, () => LEAF)).toBe(leaf);
    expect(sent).toHaveLength(1);
  });

  it("takes back what is wanted no more, and can be asked again", () => {
    const { shop, sent, answer } = withWorker();
    const [night, day] = [{}, {}];
    shop.get("a", night, () => LEAF);
    shop.get("b", day, () => LEAF);
    shop.forget(night);
    expect(sent.at(-1)).toEqual({ forget: [1] });
    answer(1, image());
    expect(shop.get("a", day, () => LEAF)).toBeUndefined();
    expect(sent).toHaveLength(4);
  });

  it("says so where an image cannot be painted, and asks no more", () => {
    const { shop, sent, answer } = withWorker();
    shop.get("a", {}, () => LEAF);
    answer(1, null);
    expect(shop.get("a", {}, () => LEAF)).toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("does not keep more than a phone has room for", () => {
    const { shop, answer } = withWorker();
    for (let i = 1; i <= 12; i++) {
      shop.get(`${i}`, {}, () => LEAF);
      answer(i, { ...image(), canvas: picture(1100, 1000) as ImageBitmap });
    }
    expect((shop as unknown as { bytes: number }).bytes).toBeLessThanOrEqual(40 * 1024 * 1024);
    expect(shop.get("12", {}, () => LEAF)).toBeTruthy();
  });

  it("paints in the page where there is no worker, or when it breaks down", async () => {
    vi.stubGlobal("requestIdleCallback", (f: () => void) => { setTimeout(f, 0); return 1; });
    const alone = new PaintShop(() => null);
    alone.get("a", {}, () => LEAF);
    await vi.waitFor(() => expect(alone.get("a", {}, () => LEAF)).toBeTruthy());
    const { shop, worker } = withWorker();
    shop.get("a", {}, () => LEAF);
    worker.onerror!();
    expect(worker.terminate).toHaveBeenCalled();
    await vi.waitFor(() => expect(shop.get("a", {}, () => LEAF)).toBeTruthy());
  });
});

describe("the garden on the chip", () => {
  const SHADE: ShadeLook = { night: false, page: [219, 233, 247], veil: 0.14, side: 1, mist: NO_MIST };
  type Inner = { coat: { light: { mode: string } }; next: unknown; leaving: unknown; meadow: Meadow; here: number };
  /** A shop whose images come when the test says so. */
  const plant = (over: Partial<GardenOptions> = {}, broken = false) => {
    const chip = fakeChip();
    const ordered = new Map<string, Order>();
    const come = new Map<string, unknown>();
    const forgotten: object[] = [];
    const shop = { get: (key: string, _: object, order: () => Order) => { if (!ordered.has(key)) ordered.set(key, order()); return come.get(key); }, forget: (who: object) => forgotten.push(who), onCome: () => () => {} } as unknown as PaintShop;
    const deliver = (which: (o: Order) => boolean = () => true) => { for (const [key, o] of ordered) if (!come.has(key) && which(o)) come.set(key, broken ? null : { canvas: picture(o.what === "land" ? 780 : 40), w: 40, h: 40, ax: 20, ay: 38 }); };
    const on = { turned: vi.fn(), unfit: vi.fn(), ask: vi.fn() };
    const garden = new ChipGarden(chip.gl, { mode: "day", hour: plainHour("day"), blooms: 80, day: "2026-12-24", palmFruit: true, treeFruit: false, live: true, ...over }, SHADE, shop, on);
    while (!garden.prepare());
    garden.resize(390, 844, 2);
    const inner = garden as unknown as Inner;
    const run = (seconds: number, all = true) => { for (let t = 0; t < seconds; t += 0.033) { garden.draw(0.033); if (all) deliver(); } };
    return { garden, inner, chip, ordered, deliver, on, run, forgotten };
  };

  it("asks for its images once, and is there when the land and the trees have come", () => {
    const { garden, inner, ordered, deliver, run } = plant();
    garden.draw(0.033);
    expect([...ordered.values()].map((o) => o.what).sort()).toEqual(expect.arrayContaining(["land", "mist", "model", "model", "model"]));
    run(0.3, false);
    expect(inner.here).toBe(0);
    deliver((o) => o.what === "land" || o.what === "model");
    run(1, false);
    expect(inner.here).toBe(1);
    const n = ordered.size;
    run(2);
    // The flowers' heads and leaves follow; after that nothing more is wanted.
    const all = ordered.size;
    expect(all).toBeGreaterThan(n);
    run(2);
    expect(ordered.size).toBe(all);
  });

  it("sends its images once, and then tells the chip only where things are", () => {
    const { chip, run } = plant();
    run(4);
    const sent = chip.count("texSubImage2D");
    const grass = chip.of("bufferData").filter(([to]) => to === "ELEMENT_ARRAY_BUFFER").length;
    const drawn = chip.count("drawElements");
    run(1);
    expect(chip.count("texSubImage2D")).toBe(sent);
    // The blades were sent as they stand, once: the wind is all that is told.
    expect(chip.of("bufferData").filter(([to]) => to === "ELEMENT_ARRAY_BUFFER").length).toBe(grass);
    const each = (chip.count("drawElements") - drawn) / 31;
    expect(each).toBeGreaterThan(16);
    expect(each).toBeLessThan(80);
  });

  it("waits for all of the next light, then lets the old picture fade over it, and lets its images go", () => {
    const { garden, inner, chip, deliver, on, run } = plant();
    run(3);
    garden.setOptions({ mode: "night", hour: plainHour("night") });
    run(0.5, false);
    expect(inner.coat.light.mode).toBe("day");
    expect(garden.busy).toBe(true);
    for (let i = 0; i < 12; i++) { deliver(); run(0.1, false); }
    expect(inner.coat.light.mode).toBe("night");
    expect(on.turned).toHaveBeenCalledTimes(1);
    expect(on.turned).toHaveBeenCalledWith(1.2);
    expect(inner.meadow.plants.every((p) => p.body && p.head)).toBe(true);
    const gone = chip.count("deleteTexture");
    expect(gone).toBeGreaterThan(0);
    run(2.5);
    expect(inner.leaving).toBeNull();
    expect(garden.busy).toBe(false);
  });

  it("follows the last light asked for, however fast it is asked", () => {
    const { garden, inner, run, forgotten } = plant();
    run(2);
    for (const mode of ["night", "day", "night", "day", "night"] as const) {
      garden.setOptions({ mode, hour: plainHour(mode) });
      garden.draw(0.033);
    }
    run(4);
    expect(inner.coat.light.mode).toBe("night");
    expect(inner.next).toBeNull();
    // What was asked for on the way is taken back.
    expect(forgotten.length).toBeGreaterThan(4);
  });

  it("grows a flower for each count, and while it rests has them standing", () => {
    const { garden, inner, run } = plant({ blooms: 20 });
    run(3);
    garden.setOptions({ blooms: 22 });
    expect(inner.meadow.plants.filter((p) => p.age !== null)).toHaveLength(2);
    garden.rest(true);
    expect(inner.meadow.plants.every((p) => p.age === null)).toBe(true);
    garden.setOptions({ blooms: 30 });
    expect(inner.meadow.plants.every((p) => p.age === null)).toBe(true);
    // Past fifty they join the field, without a limit but the eye's.
    garden.setOptions({ blooms: 1300 });
    expect(inner.meadow.field.count).toBe(1300 - 14 - 50);
    garden.rest(false);
    run(1);
  });

  it("keeps what stood there while a new size is painted", () => {
    const { garden, inner, run } = plant();
    run(3);
    garden.resize(390, 900, 2);
    expect(inner.leaving).toBeTruthy();
    expect(inner.here).toBe(1);
    run(0.2, false);
    expect(inner.leaving).toBeTruthy();
    run(1.5);
    expect(inner.leaving).toBeNull();
  });

  it("gives up at once where its images cannot be had", () => {
    const { on, run } = plant({}, true);
    run(0.2);
    expect(on.unfit).toHaveBeenCalled();
  });

  it("is one finished picture with motion off", () => {
    const { garden, inner, deliver, on } = plant({ live: false });
    for (let i = 0; i < 4; i++) { garden.draw(0); deliver(); }
    expect(inner.here).toBe(1);
    expect(inner.meadow.plants.every((p) => p.body && p.fade === 1)).toBe(true);
    garden.setOptions({ mode: "night", hour: plainHour("night") });
    for (let i = 0; i < 5; i++) { garden.draw(0); deliver(); }
    expect(on.turned).toHaveBeenCalledWith(0);
    expect(inner.leaving).toBeNull();
    garden.destroy();
  });
});

describe("the meadow drawn by either", () => {
  it("is laid out the same, blade for blade and flower for flower", () => {
    const layout = { w: 390, horizon: 675, bottom: 868, rows: 16, spread: 1.35, blade: [9, 64], bladeWidth: [1.1, 4.6], count: [270, 100], plantY: [690, 780], plantScale: [0.62, 1.16], margin: 14, tails: true } as const;
    const chip = { turf: { sow: vi.fn() }, blooms: { bed: () => ({ plant() {}, destroy() {}, has: () => false }) }, shop: { get: () => undefined, forget() {} } };
    const [a, b] = [new Meadow(), new Meadow(chip as never)];
    for (const m of [a, b]) {
      m.arrange(layout as never, 2);
      m.light(plainLook("day"));
      m.field.set(200, "2026-12-24", false);
    }
    expect(b.rows.map((r) => r.blades)).toEqual(a.rows.map((r) => r.blades));
    expect(b.field.pick(7)).toEqual(a.field.pick(7));
    expect(chip.turf.sow).toHaveBeenCalledTimes(1);
    expect(sceneLight(plainHour("day"), 0).mode).toBe("day");
  });
});

describe("the mist by day", () => {
  const page = (words: Array<[top: number, bottom: number]>, end = false) => {
    document.body.innerHTML = `<main>${words.map(() => '<div class="u-section-head"></div>').join("")}${end ? '<div class="u-garden-window"></div>' : ""}</main>`;
    [...document.querySelectorAll(".u-section-head")].forEach((el, i) => { el.getBoundingClientRect = () => ({ top: words[i]![0], bottom: words[i]![1], height: words[i]![1] - words[i]![0] }) as DOMRect; });
    vi.stubGlobal("innerHeight", 844);
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 3000 });
  };
  const at = (y: number) => vi.stubGlobal("scrollY", y);

  it("lies only where words stand among the trees, while the page is at its top", () => {
    page([[100, 130], [430, 470], [520, 550], [1200, 1230]]);
    at(0);
    const [top, bottom, thick] = mistNow()!;
    expect(top).toBeCloseTo(430 / 844, 1);
    expect(bottom).toBeCloseTo(550 / 844, 1);
    expect(thick).toBeGreaterThan(0.4);
    page([[100, 130]]);
    expect(mistNow()).toBeNull();
  });

  it("is thinner and everywhere while the page is read, and clears where «اليوم» opens onto the garden", () => {
    page([[100, 130]], true);
    at(600);
    expect(mistNow()![2]).toBeLessThan(0.5);
    expect(mistNow()![1]).toBeGreaterThan(1);
    at(3000 - 844);
    expect(mistNow()).toBeNull();
    page([[100, 130]], false);
    expect(mistNow()).not.toBeNull();
  });
});

describe("pictures at an even pace", () => {
  it("are asked for only when one is due", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let now = 0;
    let frames: Array<(t: number) => void> = [];
    let asked = 0;
    vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => { asked += 1; return frames.push(f); });
    vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const drawn: number[] = [];
    const beat = new Beat((since) => drawn.push(since));
    beat.start();
    const run = (ms: number) => { for (let t = 0; t < ms; t += 1000 / 60) { now += 1000 / 60; vi.advanceTimersByTime(1000 / 60); const due = frames; frames = []; for (const f of due) f(now); } };
    run(2000);
    expect(drawn.length).toBeGreaterThan(55);
    expect(drawn.length).toBeLessThan(64);
    expect(asked).toBeLessThan(drawn.length + 3);
    beat.stop();
    const n = drawn.length;
    run(500);
    expect(drawn).toHaveLength(n);
    vi.useRealTimers();
  });
});

describe("confetti on the chip", () => {
  const throwOne = () => {
    const chip = fakeChip();
    const canvas = document.createElement("canvas");
    canvas.getContext = (() => chip.gl) as never;
    let now = 0;
    let frames: Array<() => void> = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
    const confetti = chipConfetti(canvas, () => now)!;
    const run = (ms: number, frame = 16) => { for (let t = 0; t < ms; t += frame) { now += frame; const due = frames; frames = []; for (const f of due) f(); } };
    return { chip, canvas, confetti, run, waiting: () => frames.length };
  };

  it("falls by the clock: as long on a phone that was held up as on a quick one", async () => {
    for (const frame of [16, 90]) {
      const { confetti, run, canvas, waiting } = throwOne();
      let landed = false;
      void confetti({ particleCount: 40, ticks: 120 }).then(() => { landed = true; });
      expect(canvas.style.display).toBe("");
      run(1800, frame);
      await Promise.resolve();
      expect(landed).toBe(false);
      run(400, frame);
      await Promise.resolve();
      expect(landed).toBe(true);
      // Nothing is left on the screen, and nothing goes on asking for frames.
      expect(canvas.style.display).toBe("none");
      expect(waiting()).toBe(0);
    }
  });

  it("works each piece out once, and then only tells the time", () => {
    const { confetti, run, chip } = throwOne();
    void confetti({ particleCount: 85, ticks: 150 });
    run(1000);
    expect(chip.of("bufferData")).toHaveLength(1);
    expect((chip.of("bufferData")[0]![1] as Float32Array).length).toBe(85 * 6 * 14);
    expect(chip.of("drawArrays").every((a) => a[2] === 85 * 6)).toBe(true);
  });

  it("is cleared at once when asked, and whoever waits for it is told", async () => {
    const { confetti, run, canvas } = throwOne();
    const landed = confetti({ ticks: 200 });
    run(200);
    confetti.reset();
    await landed;
    expect(canvas.style.display).toBe("none");
  });

  it("leaves it to the other where there is no chip", () => {
    const canvas = document.createElement("canvas");
    canvas.getContext = (() => null) as never;
    expect(chipConfetti(canvas)).toBeNull();
  });
});
