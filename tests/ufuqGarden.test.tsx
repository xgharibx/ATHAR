// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import {
  bloomTarget,
  isNightByNextPrayer,
  moonIllumination,
  moonPhase,
  seededRandom,
  eveningFigures,
} from "@/components/ufuq/garden/gardenMath";
import { GardenEngine } from "@/components/ufuq/garden/GardenEngine";
import { plainHour } from "@/components/ufuq/garden/gardenHours";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import { mosquePlace } from "@/components/ufuq/garden/gardenLand";
import { MODEL_STAGES, modelFlowerHead } from "@/components/ufuq/garden/flowerModel";
import { gardenPlants } from "@/components/ufuq/garden/gardenPlan";
import { arrive, fadeFrozen } from "@/components/ufuq/garden/gardenWatch";
import { mix } from "@/components/ufuq/garden/gardenSprites";
import { normalizeUfuqLook, normalizeUfuqPalette, resolveUfuqPalette, UFUQ_GARDEN_META_COLORS } from "@/lib/design";
import { applyUfuqDesign } from "@/hooks/useApplyTheme";
import { searchSettings } from "@/lib/settingsCatalog";
import { useNoorStore } from "@/store/noorStore";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!("ResizeObserver" in globalThis)) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

describe("a garden that froze", () => {
  it("leaves its picture until the new garden has faded in", async () => {
    const host = document.createElement("div");
    const [land, front] = [document.createElement("canvas"), document.createElement("canvas")];
    host.append(land, front);
    let done = () => {};
    const finished = new Promise<void>((resolve) => { done = resolve; });
    land.animate = front.animate = (() => ({ finished })) as unknown as typeof land.animate;
    fadeFrozen(land, front);
    await Promise.resolve();
    expect(host.childElementCount).toBe(2);
    done();
    await finished;
    await Promise.resolve();
    expect(host.childElementCount).toBe(0);
  });

  // The new garden reads its pictures first; faded in before that, it was a black screen for a second.
  it("stays in full sight until the new garden has its first picture", () => {
    const host = document.createElement("div");
    const [froze, fresh] = [document.createElement("canvas"), document.createElement("canvas")];
    host.append(froze, fresh);
    const faded: Element[] = [];
    froze.animate = function (this: Element) { faded.push(this); return { finished: new Promise(() => undefined) }; } as unknown as typeof froze.animate;
    const shown = arrive([fresh], [froze]);
    expect(fresh.style.visibility).toBe("hidden");
    expect(faded).toHaveLength(0);
    shown();
    expect(fresh.style.visibility).toBe("");
    expect(faded).toEqual([froze]);
    shown();
    expect(faded).toHaveLength(1);
    for (const file of ["LiveGardenBackdrop", "PlantingWindow"]) expect(read(`src/components/ufuq/garden/${file}.tsx`)).toContain("frozenRef.current.splice(0)");
  });

  it("goes at once where the browser cannot fade it", () => {
    const host = document.createElement("div");
    const canvas = document.createElement("canvas");
    (canvas as { animate?: unknown }).animate = undefined;
    host.append(canvas);
    fadeFrozen(canvas);
    expect(host.childElementCount).toBe(0);
  });
});

describe("the sky over the garden", () => {
  it("knows tonight's moon", () => {
    // Known new moon and full moon.
    const newMoon = moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14)));
    expect(Math.min(newMoon, 1 - newMoon)).toBeLessThan(0.01);
    const full = moonPhase(new Date(Date.UTC(2024, 0, 25, 17, 54)));
    expect(Math.abs(full - 0.5)).toBeLessThan(0.04);
    const firstQuarter = moonPhase(new Date(Date.UTC(2024, 1, 16, 15, 1)));
    expect(Math.abs(firstQuarter - 0.25)).toBeLessThan(0.04);
  });

  it("lights the right share of the disc", () => {
    expect(moonIllumination(0)).toBeCloseTo(0);
    expect(moonIllumination(0.25)).toBeCloseTo(0.5);
    expect(moonIllumination(0.5)).toBeCloseTo(1);
  });

  it("turns to night after Maghrib and back to day", () => {
    expect(isNightByNextPrayer("العشاء", 19)).toBe(true);
    expect(isNightByNextPrayer("الفجر", 2)).toBe(true);
    expect(isNightByNextPrayer("الظهر", 9)).toBe(false);
    expect(isNightByNextPrayer("المغرب", 16)).toBe(false);
    expect(isNightByNextPrayer(null, 22)).toBe(true);
    expect(resolveUfuqPalette("time", false, true)).toBe("night");
    expect(resolveUfuqPalette("time", true, false)).toBe("day");
  });
});

describe("one light over the garden", () => {
  it("is as bright as tonight's Moon: a moonless night is darker and starrier", () => {
    const full = sceneLight(plainHour("night"), 1);
    const none = sceneLight(plainHour("night"), 0);
    expect(none.stars).toBeGreaterThan(full.stars);
    expect(none.rimA).toBeLessThan(full.rimA / 3);
    for (const i of [0, 1, 2]) expect(none.mult[i]).toBeLessThan(full.mult[i]);
    expect(sceneLight(plainHour("day"), 1)).toMatchObject({ stars: 0, moon: 0, lamp: 0 });
    expect(full.lamp).toBe(1);
  });

  it("comes from where the Moon or the sun stands", () => {
    for (const mode of ["day", "night"] as const) {
      const light = sceneLight(plainHour(mode), 1);
      expect(light.body.x).toBeLessThan(0.5);
      expect(light.dir[0]).toBeLessThan(0);
      // The hills grow paler with distance.
      const bright = light.ridge.map((c) => c[0] + c[1] + c[2]);
      expect(bright[0]).toBeGreaterThan(bright[1]);
      expect(bright[1]).toBeGreaterThan(bright[2]);
    }
  });

  it("starts with the colour the phone's bars take", () => {
    expect(sceneLight(plainHour("night"), 1).sky[0][1]).toBe(UFUQ_GARDEN_META_COLORS.night);
    expect(sceneLight(plainHour("day"), 0).sky[0][1]).toBe(UFUQ_GARDEN_META_COLORS.day);
  });

  it("shows الثريا and الجبّار only in the months they are in the evening sky", () => {
    expect(eveningFigures(0)).toEqual({ pleiades: true, orion: true });
    expect(eveningFigures(9)).toEqual({ pleiades: true, orion: false });
    expect(eveningFigures(6)).toEqual({ pleiades: false, orion: false });
  });

  it("stands the mosque in the open, between the palm and the pomegranate", () => {
    for (const w of [360, 390, 430, 1280]) {
      const { x, k } = mosquePlace(w, 675);
      expect(x - 52 * k).toBeGreaterThan(w * 0.08 + 20);
      expect(x).toBeLessThan(w * 0.5);
    }
  });

  it("draws round stars, never squares", () => {
    const sky = read("src/components/ufuq/garden/gardenSky.ts");
    const stars = sky.slice(sky.indexOf("private drawStars"), sky.indexOf("private drawMoon"));
    expect(stars).not.toContain("fillRect");
  });
});

describe("the garden grows", () => {
  it("always blooms, and every dhikr plants one flower, with no most", () => {
    const base = bloomTarget(0, 0);
    expect(base).toBeGreaterThan(0);
    // A tasbeeh is among the day's dhikr already: it is not counted twice.
    for (const n of [1, 2, 33, 50, 51, 130, 1_000, 100_000]) expect(bloomTarget(n, n)).toBe(base + n);
    // Adhkar ticked off count as well.
    expect(bloomTarget(33, 40)).toBe(base + 40);
    expect(bloomTarget(-5, -5)).toBe(base);
    expect(bloomTarget(NaN, NaN)).toBe(base);
  });

  it("is the same garden every time on the same screen", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("steps aside where there is no canvas", () => {
    const opts = { mode: "night" as const, blooms: 14, palmFruit: false, treeFruit: false, live: true };
    expect(GardenEngine.create(document.createElement("canvas"), document.createElement("canvas"), opts)).toBeNull();
  });

  it("quotes the hadith of the seedlings of Paradise with its source", () => {
    const home = read("src/components/ufuq/UfuqHome.tsx");
    expect(home).toContain("غِراسَها: سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر");
    expect(home).toContain("رواه الترمذي (٣٤٦٢)، وحسّنه الألباني");
  });
});

describe("the live garden", () => {
  it("mixes colours for light and shade", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#102030", "#102030", 0.7)).toBe("#102030");
    expect(mix("#ff0000", "#0000ff", 2)).toBe("#0000ff");
  });

  it("opens each flower over several stages, with roses in more than one colour", () => {
    expect(MODEL_STAGES).toBeGreaterThanOrEqual(16);
    expect(new Set(gardenPlants("2026-12-21", 50).filter((p) => p.kind === "rose").map((p) => p.variant)).size).toBeGreaterThan(1);
    // No canvas here: painting quietly gives nothing rather than throwing.
    expect(() => modelFlowerHead("rose", 0, 0.5, 40, "night", 2)).not.toThrow();
  });

  it("draws real plants, not shapes: palm fronds of leaflets, rose petals, a drawn moon", () => {
    const engine = read("src/components/ufuq/garden/GardenEngine.ts");
    for (const used of ["paintFrond", "paintPalmTrunk", "paintPomegranate", "paintCypress", "Meadow", "GardenSky"]) {
      expect(engine).toContain(used);
    }
    expect(read("src/components/ufuq/garden/gardenSky.ts")).toContain("private paintMoon(");
    // A flower earned by a tasbeeh grows: the stem rises, then the bud opens, petal by petal.
    const meadow = read("src/components/ufuq/garden/meadow.ts");
    expect(meadow).toContain("const bud = smooth(0.42, 0.7, G);");
    expect(meadow).toContain("smooth(0.62, 1, G)");
    // Loaded ahead of the switch to «أفق», so it appears with the design, whole (ufuqLazy.ts).
    expect(read("src/components/ufuq/UfuqShell.tsx")).toContain("<LiveGardenLazy />");
    expect(read("src/components/ufuq/ufuqLazy.ts")).toContain('import("@/components/ufuq/garden/LiveGardenBackdrop")');
  });
});

describe("the filmed garden is retired", () => {
  it("ships no footage or photographs", () => {
    for (const file of ["night.mp4", "day.mp4", "night.jpg", "day.jpg"]) {
      expect(existsSync(resolve(process.cwd(), `public/garden/${file}`))).toBe(false);
    }
    expect(existsSync(resolve(process.cwd(), "src/components/ufuq/garden/GardenBackdrop.tsx"))).toBe(false);
    // The moon is drawn (the cartoon one people preferred), not a photograph.
    expect(existsSync(resolve(process.cwd(), "public/garden/moon.jpg"))).toBe(false);
  });

  it("gives anyone who had it the drawn garden instead", () => {
    expect(normalizeUfuqLook("garden")).toBe("live");
  });
});

describe("the look and the brand", () => {
  it("defaults to the garden, by the hour, inside «أفق»", () => {
    expect(normalizeUfuqLook(undefined)).toBe("live");
    expect(normalizeUfuqPalette(undefined)).toBe("time");
    expect(normalizeUfuqLook("plain")).toBe("plain");
    expect(normalizeUfuqPalette("time")).toBe("time");
  });

  it("marks the look on <html> and tints the bars with the garden's sky", () => {
    const color = applyUfuqDesign("night", "live");
    expect(document.documentElement.dataset.ufuqLook).toBe("garden");
    expect(color).toBe(UFUQ_GARDEN_META_COLORS.night);
    expect(read("index.html")).toContain('root.setAttribute("data-ufuq-look"');
  });

  it("uses Athar's own mark, taken from the app icon", () => {
    expect(existsSync(resolve(process.cwd(), "public/brand/athar-print.png"))).toBe(true);
    expect(existsSync(resolve(process.cwd(), "public/brand/athar-word.png"))).toBe(true);
    const shell = read("src/components/ufuq/UfuqShell.tsx");
    expect(shell).toContain("brand/athar-print.png");
    expect(shell).toContain("همسة تطمئن قلبك،");
  });

  it("reaches the classic design only through its «حديقة الليل» theme", () => {
    expect(read("src/styles/globals.css")).not.toContain("ufuq-look");
    const shell = read("src/components/layout/AppShell.tsx");
    expect(shell).toContain('prefs.theme === "hadiqa"');
    expect(shell).toContain('<LiveGardenBackdrop forcedMode="night" />');
  });
});

describe("garden settings", () => {
  let container: HTMLDivElement | null = null;
  afterEach(() => {
    container?.remove();
    container = null;
    useNoorStore.getState().setPrefs({ designMode: "classic", ufuqLook: "live", gardenLive: true });
  });

  it("is found by search", () => {
    expect(searchSettings("الحديقة")[0]?.item.id).toBe("ufuq-look");
    expect(searchSettings("المغرب").map((r) => r.item.id)).toContain("ufuq-palette");
  });

  it("offers the garden, its motion switch and the plain look", async () => {
    useNoorStore.getState().setPrefs({ designMode: "ufuq" });
    const { SettingsPage } = await import("@/pages/Settings");
    container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/settings/appearance"]}>
          <Routes>
            <Route path="/settings/:group?" element={<SettingsPage />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    expect(container.textContent).toContain("حركة المشهد");
    expect(container.textContent).toContain("الوقت");
    const plain = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find((b) => b.textContent?.includes("بسيط"))!;
    await act(async () => plain.click());
    expect(useNoorStore.getState().prefs.ufuqLook).toBe("plain");
    expect(container.textContent).not.toContain("حركة المشهد");
    await act(async () => root.unmount());
  });
});

describe("«حديقة الليل» in the classic design", () => {
  it("is offered among the classic themes as a dark one", async () => {
    const { THEME_CHOICES, isDarkTheme, themeLabel } = await import("@/lib/settingsTheme");
    expect(THEME_CHOICES.map((c) => c.id)).toContain("hadiqa");
    expect(themeLabel("hadiqa")).toBe("حديقة الليل");
    expect(isDarkTheme("hadiqa")).toBe(true);
  });

  it("paints the right colours from the first frame", async () => {
    const { THEME_META_COLORS, applyThemeForTest } = await import("@/hooks/useApplyTheme");
    expect(THEME_META_COLORS.hadiqa).toBe("#010207");
    const catalog = JSON.parse(/<script id="theme-bootstrap-colors" type="application\/json">([^<]+)<\/script>/.exec(read("index.html"))![1]!);
    expect(catalog.themes.hadiqa).toBe(THEME_META_COLORS.hadiqa);
    delete document.documentElement.dataset.design;
    applyThemeForTest("hadiqa");
    expect(document.documentElement.classList.contains("hadiqa")).toBe(true);
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#010207");
  });

  it("has its own colours and stays readable in the see-through mode", () => {
    const css = read("src/styles/globals.css");
    expect(css).toContain(".hadiqa {");
    expect(css).toContain(".hadiqa body.transparent-mode .glass");
  });
});
