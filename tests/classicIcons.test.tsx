/** @vitest-environment jsdom */
/**
 * The classic design speaks one language: its own drawings in place of emoji, and
 * every number written as ١٢٣. «أفق» shows exactly what it is given.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ prefs: { designMode: "classic" } }));
vi.mock("@/store/noorStore", () => ({ useNoorStore: (pick: (s: typeof state) => unknown) => pick(state) }));
import { drawnFor, SkyIcon, SkyText } from "@/components/icons/SkyIcon";
import { SKY_WINDOWS, skyWindowSvg } from "@/components/icons/skyWindows";
import { classicDigits, Num } from "@/components/ui/Num";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { getSectionIdentity } from "@/lib/sectionIdentity";

const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
beforeEach(() => { state.prefs.designMode = "classic"; });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the classic's own icons", () => {
  it("each drawing is whole, and uses nothing from outside", () => {
    expect(SKY_WINDOWS.length).toBeGreaterThan(25);
    for (const name of SKY_WINDOWS) {
      const doc = new DOMParser().parseFromString(skyWindowSvg(name), "image/svg+xml");
      expect(doc.querySelector("parsererror"), name).toBeNull();
      expect(skyWindowSvg(name), name).not.toMatch(/href|https?:\/\/(?!www\.w3\.org\/2000\/svg)|undefined|NaN/);
      // Whatever it paints with, it carries.
      for (const [, id] of skyWindowSvg(name).matchAll(/url\(#(\w+)\)/g)) expect(doc.getElementById(id!), `${name} #${id}`).not.toBeNull();
    }
  });

  it("every section of adhkar has one, and the great ones have their own", () => {
    const art = (id: string) => getSectionIdentity(id).art;
    expect([art("morning"), art("evening"), art("sleep"), art("hajj"), art("istighfar_100")]).toEqual(["dawn", "dusk", "night", "kaaba", "rain"]);
    const db = JSON.parse(readFileSync("public/data/adhkar.json", "utf8")) as { sections?: Array<{ id: string }> };
    for (const s of db.sections ?? []) expect(SKY_WINDOWS, s.id).toContain(art(s.id));
  });

  it("stand in for the emoji the classic's lists carry", () => {
    const emoji = /\p{Extended_Pictographic}\uFE0F?/gu;
    for (const file of ["src/data/duas.ts", "src/data/companions.ts", "src/data/seerahTimeline.ts", "src/pages/Library.tsx", "src/data/reminderTemplates.ts"]) {
      for (const line of readFileSync(file, "utf8").split("\n")) if (/\b(icon|defaultIcon):/.test(line)) for (const [e] of line.matchAll(emoji)) expect(drawnFor(e), `${file} ${e}`).not.toBeNull();
    }
  });

  // The owner, 2026-12-24: «أفق»'s emoji are to be like the classic's.
  it("are the same in «أفق»: one language of icons in every design", () => {
    const classic = [html(h(SkyIcon, null, "📿")), html(h(SkyText, null, "أسبوع متواصل ✨"))];
    expect(html(h(SkyIcon, null, "📿"))).toContain("<img");
    expect(html(h(SkyText, null, "أسبوع متواصل ✨"))).toMatch(/^أسبوع متواصل <svg/);
    state.prefs.designMode = "ufuq";
    expect([html(h(SkyIcon, null, "📿")), html(h(SkyText, null, "أسبوع متواصل ✨"))]).toEqual(classic);
    // Its own lists wear them too, each in one frame and not in two.
    expect(readFileSync("src/components/ufuq/UfuqHome.tsx", "utf8")).toContain('<span className="u-collection-icon" aria-hidden="true"><SkyIcon art={identity.art}>');
    expect(readFileSync("src/styles/skyIcon.css", "utf8")).toMatch(/\.u-collection-icon, \.u-explore-icon\):has\(> \.sky-icon:only-child\) \{ background: none/);
  });

  // As drawings, the twelve on the home of «أفق» held a scroll up for half a second when they first came into view (2026-12-24).
  it("become small finished pictures ahead of time, one in each quiet moment", async () => {
    const quiet: Array<() => void> = [];
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("requestIdleCallback", (f: () => void) => quiet.push(f));
    let n = 0;
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => `blob:${++n}` }));
    const picture = HTMLImageElement.prototype as { decode?: () => Promise<void> };
    picture.decode = async () => {};
    const paper = { drawImage: vi.fn(), getImageData: () => ({ data: [0, 0, 0, 255] }) };
    const onChip = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(paper as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["x"])));
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(h("p", null, h(SkyIcon, null, "🌙"), h(SkyIcon, null, "📿"))));
    const shown = () => [...host.querySelectorAll("img")].map((i) => i.src.slice(0, 14));
    expect(shown()).toEqual(["data:image/svg", "data:image/svg"]);
    const moment = () => act(async () => { quiet.shift()!(); await Promise.resolve(); });
    // Those on the page before all the others, and never two at once.
    expect(quiet).toHaveLength(1);
    await moment();
    await moment();
    expect(shown().sort()).toEqual(["blob:1", "blob:2"]);
    expect(quiet).toHaveLength(1);
    // Never on the graphics chip, where everything else would wait for it.
    expect(onChip.mock.calls.every(([, how]) => (how as { willReadFrequently?: boolean }).willReadFrequently)).toBe(true);
    for (let i = 0; quiet.length && i < 60; i++) await moment();
    expect(n).toBe(SKY_WINDOWS.length);
    await act(async () => root.unmount());
    delete picture.decode;
  });

  it("are never written inside a text, where their name would be printed: it happened once, in a shared picture", () => {
    for (const file of files("src").filter((f) => f.endsWith(".tsx"))) {
      const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const line of code.split("\n")) expect(line, file).not.toMatch(/`[^`]*<(SkyIcon|SkyText|Num)[ >][^`]*`/);
    }
  });
});

describe("one form of digits on a screen", () => {
  it("writes ١٢٣ in the classic, with its own percent sign, and leaves the words alone", () => {
    expect(classicDigits("التقدّم: 3/33، 40%")).toBe("التقدّم: ٣/٣٣، ٤٠٪");
    expect(html(h(Num, null, [3, "/", 33]))).toBe("٣/٣٣");
    expect(html(h(RollingNumber, { value: 7 }))).toContain("<span>٧</span>");
  });
  it("gives «أفق» the very pieces it was given", () => {
    state.prefs.designMode = "ufuq";
    expect(html(h(Num, null, [3, "/", 33]))).toBe("3/33");
    expect(html(h(RollingNumber, { value: 7 }))).toContain("<span>7</span>");
  });
});

describe("words large and dark enough to read", () => {
  const style = readFileSync("src/styles/livingSky.css", "utf8");
  it("no size under 11 px is left out of the rule that lifts it", () => {
    const rule = /:is\((\[class~="text-\[8px\]"\][^)]*)\)/.exec(style)![1]!;
    for (const file of files("src/pages").concat(files("src/components")).filter((f) => f.endsWith(".tsx") && !f.includes("ufuq"))) {
      for (const [size, n] of readFileSync(file, "utf8").matchAll(/(?<![:\w-])text-\[(\d+(?:\.\d+)?)px\]/g)) if (Number(n) < 11) expect(rule, `${file} ${size}`).toContain(`"${size}"`);
    }
  });
  it("the prayer ring keeps its warning colours: moonlight never covers them", () => {
    expect(style).toMatch(/\.sky-ring:not\(\[data-phase\]\) \{/);
    expect(readFileSync("src/components/layout/PrayerCountdown.tsx", "utf8")).toMatch(/type === "forbidden" \? "wait" : .* && isUrgent \? "soon" : undefined/);
  });
});
