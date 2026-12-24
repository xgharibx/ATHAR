/**
 * The classic design's sky: spread evenly, moving more than the stars it
 * replaced, clear of every word, and itself in every theme.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DUST, dustCount, FAINT, gatherBoxes, lift, loneTexels, MOST_AIR, moonRoom, nearestBoxes, openness, parseColor, QUIET_EDGE, QUIET_PAD, skyKind, skyPalette, skyShape, SPEEDS, starAt, starMap, STRIDE, type QuietBox,
} from "@/components/background/sky/skyMath";
import { starTint } from "@/components/background/sky/skyStill";
import { seededRandom } from "@/components/ufuq/garden/gardenMath";

const PHONES = [[360, 640], [390, 844], [430, 932], [820, 1180], [1440, 900]] as const;
const word = (x: number, y: number, hw = 60, hh = 12): QuietBox => ({ x, y, hw, hh, round: 6 });
const css = readFileSync("src/styles/globals.css", "utf8");
const colorOf = (theme: string, name: string) => {
  const start = css.search(new RegExp(`\\n  \\.${theme} \\{`));
  const found = new RegExp(`${name}:\\s*(#[0-9a-f]{3,8})`, "i").exec(css.slice(start, css.indexOf("\n  }", start)));
  return found ? parseColor(found[1]!) : null;
};
const ROOT = { bg: parseColor("#07080b")!, fg: parseColor("#f5f7ff")!, accent: parseColor("#ffd780")!, accent2: parseColor("#9ae6ff")! };
const themeSky = (theme: string, classes = [theme]) => skyPalette(classes, colorOf(theme, "--bg") ?? ROOT.bg, colorOf(theme, "--accent") ?? ROOT.accent, colorOf(theme, "--accent-2") ?? ROOT.accent2);
const NIGHTS = ["noor", "midnight", "forest", "bees", "roses", "sapphire", "violet", "sunset", "mist", "layl", "faham"];

describe("the stars", () => {
  /** Stars on the screen: where they are and what they are. */
  const seen = (w: number, h: number, t = 0) => {
    const shape = skyShape(w, h);
    const map = starMap(shape);
    const out: Array<{ x: number; y: number; depth: number; heat: number; light: number; size: number; off: number }> = [];
    for (let i = 0; i < map.length / STRIDE; i++) {
      const o = i * STRIDE;
      const [x, y] = starAt(map, i, shape, t);
      if (map[o + 3] === DUST || x < 0 || x >= w || y < 0 || y >= h) continue;
      out.push({ x, y, depth: map[o + 3]!, heat: map[o + 6]!, light: map[o + 7]!, size: map[o + 2]!, off: Math.abs(map[o]! - shape.arch) / shape.breadth });
    }
    return out;
  };

  it("fill every part of the screen, whatever its size and whenever you look", () => {
    for (const [w, h] of PHONES) {
      for (const t of [0, 7, 60, 600, 3600, 40_000]) {
        const parts = new Array<number>(8).fill(0);
        for (const s of seen(w, h, t)) parts[Math.floor((s.y / h) * 4) * 2 + Math.floor((s.x / w) * 2)]! += 1;
        expect(Math.min(...parts), `${w}×${h} at ${t}s: ${parts.join(" ")}`).toBeGreaterThan(150);
      }
    }
  });

  it("are thousands, in the proportions of the real sky: most hardly show, a few are brilliant", () => {
    const all = seen(390, 844);
    // The old ball showed about 540, all alike.
    expect(all.length).toBeGreaterThan(4000);
    const bright = all.filter((s) => s.size >= 1).length;
    expect(bright).toBeGreaterThan(40);
    expect(bright).toBeLessThan(all.length / 20);
    expect(all.filter((s) => s.size > 1.9).length).toBeLessThan(bright / 3);
    expect(all.filter((s) => s.light < 0.4).length).toBeGreaterThan(all.length / 2);
  });

  it("are thickest along the Milky Way, which crosses the whole screen and never leaves it", () => {
    for (const [w, h] of PHONES) for (const t of [0, 90, 5000]) {
      const all = seen(w, h, t);
      expect(all.filter((s) => s.off < 1).length / all.length, `${w}×${h}`).toBeGreaterThan(0.35);
      // It passes through the middle, from one side to the other.
      const shape = skyShape(w, h);
      const off = (x: number, y: number) => (Math.hypot(x - shape.pole[0], y - shape.pole[1]) - shape.arch) / shape.breadth;
      expect(Math.abs(off(w / 2, h / 2))).toBeLessThan(0.4);
    }
  });

  it("have colours from amber to blue, and the bright ones are never all alike", () => {
    const bright = seen(390, 844).filter((s) => s.size >= 1);
    expect(bright.filter((s) => s.heat < 0.25).length).toBeGreaterThan(5);
    expect(bright.filter((s) => s.heat > 0.7).length).toBeGreaterThan(20);
    const [amber, blue] = [starTint(0), starTint(1)];
    expect(amber[0]).toBeGreaterThan(amber[2] * 2);
    expect(blue[2]).toBeGreaterThan(blue[0]);
  });

  it("rise from the lower left to the upper right, as in the east", () => {
    const shape = skyShape(390, 844);
    const map = starMap(shape);
    for (let i = 0; i < 400; i++) {
      const [x, y] = starAt(map, i, shape, 10);
      const [x2, y2] = starAt(map, i, shape, 10.1);
      if (x < 0 || x > 390 || y < 0 || y > 844) continue;
      expect(x2).toBeGreaterThan(x - 0.3);
      expect(y2).toBeLessThan(y);
    }
  });

  it("still fill the foot of the screen on a page scrolled a long way", () => {
    const shape = skyShape(390, 844);
    const map = starMap(shape);
    expect(lift(1e6, 2)).toBeLessThanOrEqual(90);
    let low = 0;
    for (let i = 0; i < map.length / STRIDE; i++) {
      if (map[i * STRIDE + 3] === DUST) continue;
      const [x, y] = starAt(map, i, shape, 100, 12_000);
      if (x >= 0 && x < 390 && y > 738 && y < 844) low += 1;
    }
    expect(low).toBeGreaterThan(60);
  });

  it("cross the screen faster than the old ball of stars did (half of them above 3.2 px a second)", () => {
    const shape = skyShape(390, 844);
    const map = starMap(shape);
    const speeds: number[] = [];
    for (let i = 0; i < map.length / STRIDE; i++) {
      const [x, y] = starAt(map, i, shape, 50);
      const [x2, y2] = starAt(map, i, shape, 50.1);
      if (x < 0 || x > 390 || y < 0 || y > 844 || Math.abs(x2 - x) > 20) continue;
      speeds.push(Math.hypot(x2 - x, y2 - y) * 10);
    }
    speeds.sort((a, b) => a - b);
    expect(speeds[speeds.length >> 1]).toBeGreaterThan(4);
    expect(SPEEDS[0] < SPEEDS[1] && SPEEDS[1] < SPEEDS[2]).toBe(true);
  });

  it("are the same every time the app opens", () => {
    const shape = skyShape(390, 844);
    expect(starMap(shape)).toEqual(starMap(shape));
  });

  it("bring الثريا and الجبّار only when they are up", () => {
    const shape = skyShape(390, 844);
    const without = starMap(shape).length / STRIDE;
    expect(starMap(shape, { figures: { pleiades: true, orion: false } }).length / STRIDE).toBe(without + 8);
    expect(starMap(shape, { figures: { pleiades: true, orion: true } }).length / STRIDE).toBe(without + 17);
  });
});

describe("the quiet places", () => {
  it("no star shows inside a word, and all of them do away from it", () => {
    const box = word(200, 100);
    for (let x = 140; x <= 260; x += 5) for (let y = 88; y <= 112; y += 2) expect(openness([box], x, y)).toBe(0);
    expect(openness([box], 200, 140)).toBe(1);
    expect(openness([box], 290, 100)).toBe(1);
  });

  it("the words of a line and the lines of a paragraph become one box", () => {
    expect(gatherBoxes([word(100, 50, 30), word(170, 52, 30)])).toHaveLength(1);
    expect(gatherBoxes([word(200, 50), word(196, 80), word(205, 110)])).toEqual([expect.objectContaining({ y: 80, hh: 42 })]);
    expect(gatherBoxes([word(100, 50, 30), word(270, 90, 30)])).toHaveLength(2);
  });

  it("a joined box never grows past its words: a long dua once swallowed the whole screen", () => {
    const r = seededRandom(7);
    for (let page = 0; page < 60; page++) {
      // A paragraph, and labels scattered round it.
      const words = [word(195, 400, 165, 60), ...Array.from({ length: 40 }, () => word(20 + r() * 350, 20 + r() * 800, 8 + r() * 50, 6 + r() * 8))];
      const joined = gatherBoxes(words);
      const area = (list: QuietBox[]) => list.reduce((sum, b) => sum + b.hw * b.hh * 4, 0);
      expect(area(joined)).toBeLessThanOrEqual(area(words) * MOST_AIR + 1);
      expect(Math.max(...joined.map((b) => b.hh))).toBeLessThan(200);
    }
  });

  it("keeps the ones on the screen when there are too many", () => {
    const many = Array.from({ length: 120 }, (_, i) => word(200, -600 + i * 60));
    const kept = nearestBoxes(gatherBoxes(many), 844, 48);
    expect(kept).toHaveLength(48);
    for (const b of many) if (b.y > 0 && b.y < 844) expect(kept).toContainEqual(b);
  });

  it("the Moon leaves before a word reaches it", () => {
    expect(moonRoom([word(300, 156)], 78, 156, 32)).toBe(1);
    expect(moonRoom([word(140, 156)], 78, 156, 32)).toBe(0);
  });

  it("the painters fade a star at a word exactly as the arithmetic does", () => {
    const gl = readFileSync("src/components/background/sky/skyShaders.ts", "utf8");
    expect(gl).toContain("smoothstep(${QUIET_EDGE}.0, 0.0, d)");
    expect(readFileSync("src/components/background/sky/skyGl.ts", "utf8")).toContain("const hw = b.hw + QUIET_PAD;");
    // Looked up at the star's own middle: it fades whole.
    expect(gl).toContain("texture2D(hush, at.xy).r");
    const box = word(200, 100);
    expect(openness([box], 260 + QUIET_PAD, 100)).toBe(0);
    expect(openness([box], 260 + QUIET_PAD + QUIET_EDGE, 100)).toBe(1);
  });
});

describe("the Milky Way and the air", () => {
  const shaders = readFileSync("src/components/background/sky/skyShaders.ts", "utf8");
  it("its noise comes ready and no phone works it out: an Adreno 610 filled the clouds with squares", () => {
    // No chance made up in a shader, and no loop over it.
    expect(shaders).not.toMatch(/float hash|0\.1031|43758|for \(int/);
    expect(shaders).toContain("export const JOIN_FRAGMENT");
  });
  it("the pictures are small, and of the size the shader reads them at", () => {
    const from = readFileSync("src/components/background/sky/skyPictures.ts", "utf8");
    for (const [name, w, h, most] of [["air", 512, 512, 300], ["phone", 1024, 1024, 320], ["wide", 2048, 1024, 420]] as const) {
      const file = readFileSync(`src/assets/sky/${name}.webp`);
      expect(file.length).toBeLessThan(most * 1024);
      expect(from).toMatch(new RegExp(`url: ${name}, w: ${w}, h: ${h}\\b`));
      // Four in one: the first on top, three of half its size below. Lossless and lossy WebP keep their size in different places.
      const [exact, close] = [file.indexOf("VP8L"), file.indexOf("VP8 ")];
      const bits = exact > 0 ? file.readUInt32LE(exact + 9) : 0;
      const size = exact > 0 ? [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1] : [file.readUInt16LE(close + 14) & 0x3fff, file.readUInt16LE(close + 16) & 0x3fff];
      expect(size).toEqual([w, h * 2]);
      // The clouds stretch theirs far: nothing may be lost from it.
      expect(exact > 0).toBe(name === "air");
      // Numbers, not colours: no profile to put them right by.
      expect(file.includes("ICCP")).toBe(false);
    }
  });
  it("one Milky Way serves every phone: its middle is where the stars are thickest, on all of them", () => {
    for (const [w, h] of [[320, 568], [360, 640], [360, 804], [390, 844], [430, 932]] as const) {
      const { arch, near, far, breadth } = skyShape(w, h);
      expect(Math.abs((arch - near) / (far - near) - 0.4429)).toBeLessThan(0.016);
      expect(Math.abs(breadth / (far - near) / 0.1956 - 1)).toBeLessThan(0.3);
    }
  });
  it("counts the wrong points of a smooth picture, and none in a right one", () => {
    const smooth = Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => 128 + 90 * Math.sin((i >> 2) % 32 / 5) * Math.cos((i >> 7) / 6));
    expect(loneTexels(smooth, 32, 32)).toBe(0);
    for (const [x, y] of [[5, 5], [20, 9], [11, 27]] as const) smooth[(y * 32 + x) * 4 + 1] = smooth[(y * 32 + x) * 4 + 1]! > 128 ? 0 : 255;
    expect(loneTexels(smooth, 32, 32)).toBe(3);
  });
  it("asks no chip for the power of a number below zero, which has no answer there", () => {
    for (const [, base] of shaders.matchAll(/\bpow\(([^,]+),/g)) expect(base).toMatch(/^(max\(0\.0|powder|uv\.x)/);
  });
  it("a star is where the Milky Way's own light is, so the two turn as one", () => {
    // The shader looks a star up by its own way round the pole; the band is drawn turned by the same speed.
    expect(shaders).toContain("along = vec2(a.y / turn.y + turn.w");
    expect(readFileSync("src/components/background/sky/skyGl.ts", "utf8")).toContain("(s.t * SPEEDS[0]) % shape.span");
  });
  it("nothing is darker behind the words: a patch that follows them slides about as the page scrolls", () => {
    // Only the stars look up where the words are; the clouds, the mist and the Milky Way never do.
    const program = (name: string) => shaders.slice(shaders.indexOf(`export const ${name}`)).split("}`;")[0]!;
    for (const name of ["AIR_FRAGMENT", "VEIL_FRAGMENT", "SKY_VERTEX", "SKY_FRAGMENT", "PLATE_FRAGMENT"]) expect(program(name), name).not.toMatch(/hush|words/);
    expect(program("STARS_FRAGMENT")).toContain("texture2D(hush");
    expect(readFileSync("src/components/background/sky/skyStill.ts", "utf8").match(/this\.hush\(/g)).toHaveLength(1);
  });
  it("its light has a ceiling, at the same place on the screen always, so words can be read anywhere on it", () => {
    for (const name of ["VEIL_FRAGMENT", "SKY_FRAGMENT"]) expect(shaders.slice(shaders.indexOf(`export const ${name}`)).split("}`;")[0]).toContain("under(");
    // A star behind a word is far too faint to be taken for a dot of a letter.
    expect(FAINT * 255).toBeLessThan(12);
  });
  it("a picture is cheap: the air a few times a second, whatever is soft drawn small, the whole screen once", () => {
    const gl = readFileSync("src/components/background/sky/skyGl.ts", "utf8");
    expect(gl).toContain("const AIR_EVERY = 1 / 6;");
    // The Milky Way is laid on a net: no angle is worked out for each point of the screen.
    expect(shaders).not.toContain("atan(");
    expect(gl.match(/this\.wholeSheet\(\)/g)!.length).toBeLessThanOrEqual(3);
  });
  it("dust hangs in the air, most of it fine", () => {
    expect(dustCount(390, 844)).toBeGreaterThan(100);
  });
});

describe("the colours", () => {
  const stops = (base: string) => [...base.slice(base.indexOf("linear-gradient")).matchAll(/rgb\((\d+) (\d+) (\d+)\)/g)].map((m) => m.slice(1).map(Number) as [number, number, number]);
  const lum = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const contrast = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  it("sorts the themes: skies, pages with a pattern of their own, daylight, and paper", () => {
    for (const t of [...NIGHTS, "dark"]) expect(skyKind([t]), t).toBe("night");
    for (const t of ["fanous", "sajjada", "mihrab", "shafaq", "mushaf"]) expect(skyKind([t]), t).toBe("woven");
    expect(skyKind(["sama", "sama-isha"])).toBe("woven");
    expect(skyKind(["light"])).toBe("day");
    for (const t of ["bustan", "waraq", "teen", "jura", "andalus", "sakina", "diwan"]) expect(skyKind(["light", t]), t).toBe("paper");
  });

  it("keeps the pattern of the themes that have one, and draws nothing over paper", () => {
    for (const t of ["sajjada", "mihrab", "mushaf"]) expect(themeSky(t).base, t).toBeNull();
    const paper = themeSky("waraq", ["light", "waraq"]);
    expect([paper.base, paper.milky, paper.clouds]).toEqual([null, 0, 0]);
  });

  it("«فحم» is pure black, with neutral white stars", () => {
    const sky = themeSky("faham");
    expect(sky.base).toBe("rgb(0 0 0)");
    expect([sky.milky, sky.clouds, sky.glow, sky.plain]).toEqual([0, 0, 0, true]);
  });

  it("غابة goes from green, to very dark, to black", () => {
    const c = stops(themeSky("forest").base!);
    expect(c[0]![1]).toBeGreaterThan(c[0]![0] * 1.8);
    expect(lum(c[7]!)).toBeLessThan(lum(c[0]!) / 4);
    expect(c[c.length - 1]).toEqual([0, 0, 0]);
  });

  it("no two dark themes share a sky, and words are readable on all of them", () => {
    const seen = new Map<string, string>();
    for (const t of NIGHTS) {
      const { base } = themeSky(t);
      expect(seen.get(base!), t).toBeUndefined();
      seen.set(base!, t);
      for (const c of stops(base!)) expect(contrast(colorOf(t, "--fg") ?? ROOT.fg, c), t).toBeGreaterThan(7);
    }
    for (const c of stops(themeSky("light").base!)) expect(contrast(colorOf("light", "--fg")!, c)).toBeGreaterThan(7);
  });
});

describe("what stands in front of the sky", () => {
  const style = readFileSync("src/styles/livingSky.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("every rule waits for the sky, so «أفق» and the live garden are never touched", () => {
    const rules = [...style.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "").matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1]!.trim());
    expect(rules.length).toBeGreaterThan(20);
    for (const r of rules) for (const s of r.split(/,\n/)) expect(s.trim()).toMatch(/^(html(:is\()?\[data-sky|html:not\(\[data-design="ufuq"\]\) |html\.light:not\(\[data-design="ufuq"\]\) |html\.hadiqa |\.sky-base|\[data-living-stars\]|\.misbaha$)/);
  });
  it("never thins what floats over a scrolling page by mixing in a see-through colour", () => {
    expect(style).not.toMatch(/background[^;]*color-mix\([^;)]*var\(--card/);
  });
  it("blurs nothing, and takes the blur from everything else in the classic design", () => {
    expect(style).not.toMatch(/blur\(/);
    expect(style).toMatch(/html:not\(\[data-design="ufuq"\]\) :is\(\*, ::before, ::after\) \{\s*-webkit-backdrop-filter: none !important;\s*backdrop-filter: none !important;/);
  });
  it("the cards are clear, and the nav bar and the buttons are left as they were", () => {
    const card = /body\.transparent-mode :is\(main, aside, \.app-footer\)[^{]*\{([^}]*)\}/.exec(style)![1]!;
    for (const a of [...card.split("border-color")[0]!.matchAll(/rgb\([\d ]+ \/ ([\d.]+)\)/g)].map((m) => Number(m[1]))) {
      // 8 in a hundred deeper since 2026-12-24, as the owner asked, and still clear.
      expect(a).toBeGreaterThanOrEqual(0.18);
      expect(a).toBeLessThanOrEqual(0.28);
    }
    expect(style).not.toMatch(/button|bg-\(--accent\)|\.fab/);
    expect(/\.floating-nav,[^{]*\{([^}]*)\}/.exec(style)![1]).toMatch(/^\s*background-color: rgb\(10 12 18 \/ 0\.94\);\s*$/);
  });
});
