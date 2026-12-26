// @vitest-environment jsdom
/**
 * The Quran's home (src/quran2/pages/Hub.tsx, src/quran2/home): the person's mushaf open where they stopped, their
 * khatma, «الحفظ والتسميع» shown and begun from here, and a door to every other place of the section.
 */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getHeld, hold, keepLetter, release } from "@/hifz2/db";
import { loadGlance } from "@/hifz2/glance";
import * as voice from "@/hifz2/mine/store";
import { keepNote } from "@/hifz2/ring";
import { DEFAULTS, setSettings } from "@/hifz2/settings";
import Hub from "@/quran2/pages/Hub";
import { isFriday, linesAround } from "@/quran2/home/when";
import { dayKey } from "@/quran2/hooks";
import { addBits, emptyBits } from "@/quran2/reading/khatma";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { setUp } from "./hifz2Stage";

/** The page is seen as soon as it is looked for. */
class Seen {
  static asked: Array<IntersectionObserverInit | undefined> = [];
  constructor(private readonly f: IntersectionObserverCallback, how?: IntersectionObserverInit) { Seen.asked.push(how); }
  observe(el: Element) { this.f([{ isIntersecting: true, target: el } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
let where = "";
let root: Root;
let box: HTMLElement;
const Where = () => {
  const l = useLocation();
  React.useEffect(() => void (where = l.pathname + l.search));
  return null;
};
const wait = (ms = 0) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const until = async (f: () => unknown, what = "it") => {
  for (let i = 0; i < 200; i++) {
    if (f()) return;
    await wait(15);
  }
  throw new Error(`waited for ${what}: ${document.body.textContent?.slice(0, 400)}`);
};
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const text = (sel: string) => document.querySelector(sel)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const press = async (name: string) => {
  const b = all("button").find((x) => (x.getAttribute("aria-label") ?? x.textContent ?? "").includes(name));
  if (!b) throw new Error(`no button «${name}»`);
  await act(async () => b.click());
};
const open = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/quran"]}><Hub /><Where /></MemoryRouter></QueryClientProvider>));
  await until(() => document.querySelector(".qh-book .q2-glyph"), "the open page");
};

beforeAll(() => {
  setUp();
  vi.stubGlobal("IntersectionObserver", Seen);
  HTMLMediaElement.prototype.play = async () => undefined;
});
beforeEach(async () => {
  localStorage.clear();
  setSettings({ ...DEFAULTS, noticed: true });
  await release((await getHeld()).map((h) => h.id));
  useQ2Store.setState({ lastRead: null, marks: {}, readLog: {}, khatma: { bits: emptyBits(), startedAt: Date.now(), goalDays: null, finished: [] } });
  useNoorStore.setState({ khatmaDays: null, khatmaStartISO: null });
  box = document.createElement("div");
  box.className = "q2";
  document.body.append(box);
  root = createRoot(box);
});
afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root.unmount());
  box.remove();
});

describe("the open mushaf", () => {
  it("for someone new it is open at al-Fatiha", async () => {
    await open();
    expect(all(".qh-book .q2-mline")).toHaveLength(8);
    expect(text(".qh-leaf-head")).toBe("الجزء الأولسورة الفاتحة");
    expect(document.querySelector(".qh-book.is-right")).toBeTruthy();
    expect(all(".qh-book .is-sel")).toEqual([]);
    expect(text(".qh-khatma")).toContain("ابدأ ختمة، ونوزّعها على أيامك");
    expect(document.querySelector(".qh-week")).toBeNull();
    expect(text(".qh-wird")).toContain("قل ما تحفظه، وكم دقيقة في يومك");
    await press("ابدأ من الفاتحة");
    expect(where).toBe("/quran/page/1");
  });

  it("else at the lines where they stopped, on the side of the fold where that page lies", async () => {
    useQ2Store.setState({ lastRead: { s: 67, a: 27, at: Date.now() } });
    await open();
    expect(all(".qh-book .q2-mline")).toHaveLength(6);
    const lit = all(".qh-book .is-sel").map((x) => x.dataset.ayah);
    expect(new Set(lit)).toEqual(new Set(["67:27"]));
    expect(text(".qh-leaf-foot")).toBe("٥٦٤");
    const book = document.querySelector<HTMLElement>(".qh-book")!;
    // An even page: on the left, and few leaves are left after it.
    expect(book.className).toContain("is-left");
    expect(Number(book.style.getPropertyValue("--leaves"))).toBeCloseTo(40 / 604, 5);
    // The glyphs of a page font mean nothing to a screen reader: the way in is named instead.
    expect(document.querySelector(".qh-leaf")!.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector(".qh-touch")!.getAttribute("aria-label")).toBe("افتح المصحف حيث وقفت: سورة الملك، الآية ٢٧، الصفحة ٥٦٤");
    await press("تابع القراءة");
    expect(where).toBe("/quran/page/564");
    await press("مع القارئ");
    expect(where).toBe("/quran/read/67?a=27");
  });

  it("shows the line before it, and always six lines of the page", () => {
    expect([1, 2, 3, 9, 14, 15].map(linesAround)).toEqual([[0, 6], [0, 6], [1, 7], [7, 13], [9, 15], [9, 15]]);
  });

  it("leads to any other place", async () => {
    await open();
    await press("السور");
    expect(where).toBe("/quran/index");
    await press("الأجزاء");
    expect(where).toBe("/quran/index?by=juz");
    await press("البحث");
    expect(where).toBe("/quran/search");
    await press("الصفحات");
    await until(() => document.querySelector(".q2-pagepick-input"), "the page chooser");
    const input = document.querySelector<HTMLInputElement>(".q2-pagepick-input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "٢٩٣");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("انتقل");
    expect(where).toBe("/quran/page/293");
  });

  it("al-Kahf is one touch away on Friday, which begins at Thursday's Maghrib", () => {
    const at = (day: number, h: number, m = 0) => isFriday(new Date(2026, 11, day, h, m), "17:05");
    // 24 December 2026 is a Thursday.
    expect([at(24, 16), at(24, 17, 4), at(24, 17, 5), at(25, 3), at(25, 17, 4), at(25, 17, 5), at(26, 9)]).toEqual([false, false, true, true, true, false, false]);
  });
});

describe("the page's order", () => {
  it("their mushaf, then «الحفظ والتسميع» and its places, then the khatma and the rest", async () => {
    await open();
    const order = all(".qh-book, .qh-go, .qh-ways, .qh-panel, .qh-doors, .qh-khatma, .qh-rows").map((x) => x.className.split(" ").find((c) => c.startsWith("qh-")));
    expect(order).toEqual(["qh-book", "qh-go", "qh-ways", "qh-panel", "qh-doors", "qh-khatma", "qh-rows", "qh-rows", "qh-rows"]);
  });
});

describe("the khatma", () => {
  it("says what today asks for, and shows the week", async () => {
    const bits = addBits(emptyBits(), Array.from({ length: 640 }, (_, i) => i)).bits;
    useQ2Store.setState({ khatma: { bits, startedAt: Date.now() - 9 * 86_400_000, goalDays: 30, finished: [] }, readLog: { [dayKey()]: 12 } });
    useNoorStore.setState({ khatmaDays: 30, khatmaStartISO: dayKey(new Date(Date.now() - 9 * 86_400_000)) });
    await open();
    expect(text(".qh-khatma")).toMatch(/^ختمتي١٠٪اقرأ اليوم \S+ صفحة لتختم في موعدك/);
    expect(document.querySelector(".qh-week")!.getAttribute("aria-label")).toBe("قرأت اليوم ١٢ آية");
    expect(all(".qh-week i").filter((x) => x.style.height !== "0px")).toHaveLength(1);
    await press("ختمتي");
    expect(where).toBe("/quran/khatma");
  });
});

describe("«الحفظ والتسميع»", () => {
  it("the words come back as they are said; at one he stops, a knock, and he puts it right", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    await open();
    const n = (cls: string) => all(`.qh-living .${cls}`).length;
    await until(() => n("hz-blank") > 20, "the blank lines");
    const words = n("hz-blank") + n("hz-said");
    // It waits until most of it stands clear of the bar at the bottom.
    expect(Seen.asked).toContainEqual({ threshold: 0.7, rootMargin: "0px 0px -15% 0px" });
    const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    await pass(3000);
    expect(text(".qh-says")).toBe("أسمعك…");
    expect(n("hz-said")).toBeGreaterThan(5);
    let knocked = 0;
    for (let i = 0; i < 60 && !knocked; i++) {
      await pass(200);
      knocked = n("hz-asked");
    }
    expect(knocked).toBe(1);
    expect(text(".qh-says")).toBe("نقرة: راجع الكلمة");
    await pass(1700);
    expect([n("hz-asked"), n("hz-mended")]).toEqual([0, 1]);
    await pass(12_000);
    expect([n("hz-blank"), n("hz-said")]).toEqual([0, words]);
    expect(document.querySelector(".qh-living")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("begins with one touch, and tells of the day's wird", async () => {
    keepNote({ day: 1, done: false, today: "", later: "", until: Date.now() + 3_600_000, left: 742, from: "البقرة ١٤٢", pages: 83.4 });
    setSettings({ plan: { minutes: 20, cycle: null, fresh: "none", order: "back" } });
    await open();
    expect(text(".qh-wird")).toBe("وِردك اليوم١٢ دقيقة، من البقرة ١٤٢");
    expect(text(".qh-doors")).toContain("تحفظ ٨٣ صفحة");
    // The listener is not on this device yet: by the section's own first page, which brings it.
    await press("ابدأ التلاوة");
    await until(() => where.startsWith("/quran/hifz"), "the way in");
    expect(where).toBe(`/quran/hifz?go=${encodeURIComponent("/quran/hifz/recite?way=front")}`);
  });

  it("its doors show the person's own: what they hold, what they mixed up, their voice, their sheikh", async () => {
    await hold([0, 1, 2, 3, 4, 5, 6], "told", 5);
    await keepLetter({ id: 9, from: 1, to: 2, sheikh: "س", takes: [] });
    const take = { page: 604, from: 1, to: 9, at: 77, frames: 10, size: 3, word: new Int32Array([1]), start: new Int32Array([0]), dear: [], clear: 20, helps: 0, vague: [], shape: Uint8Array.from({ length: 48 }, (_, i) => i * 5) };
    await voice.change([{ take, sound: { bytes: new Uint8Array([1]) } as never }], []);
    const g = await loadGlance();
    expect(g).toMatchObject({ held: [0, 1, 2, 3, 4, 5, 6], forks: [], mine: { pages: 1 }, letters: { waiting: 1, answered: 0 } });
    await open();
    await until(() => text(".qh-doors").includes("صوتك في صفحة"), "their voice");
    expect(text(".qh-doors")).toContain("تلاوتك عنده");
    // al-Fatiha lights a little of the first juz, and nothing else.
    expect(all(".qh-doors .p-lamp")).toHaveLength(1);
    await voice.deleteAll();
  });
});

describe("every door", () => {
  it("leads to a page of the app, and no two to the same", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    const routes = new Set([...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]!));
    const src = ["src/quran2/pages/Hub.tsx", "src/quran2/home/HifzPanel.tsx", "src/quran2/home/OpenMushaf.tsx"].map((f) => readFileSync(f, "utf8")).join("\n").replaceAll("${HOME}", "/quran/hifz");
    const doors = [...src.matchAll(/to: ["`]([^"`]+)["`]/g)].map((m) => m[1]!);
    expect(doors).toHaveLength(18);
    expect(new Set(doors).size).toBe(18);
    for (const to of doors) {
      const path = to.split("?")[0]!.slice(1);
      expect(routes.has(path) || routes.has(path.replace(/^quran\//, "")), to).toBe(true);
    }
    // The words of the Quran are read from its text, and never written here.
    for (const mark of ["\u0671", "\u06e1", "\u06d6", "\u06da"]) expect(src).not.toContain(mark);
  });
});
