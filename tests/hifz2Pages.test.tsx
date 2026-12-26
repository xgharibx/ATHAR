// @vitest-environment jsdom
/**
 * «الحفظ والتسميع»: its pages, from the one button to the record. The ear is played by hand
 * (what it tells is written here); everything else is the app's own.
 */
import "fake-indexeddb/auto";
import { Blob as NodeBlob } from "node:buffer";
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRouter } from "@/components/AppRouter";
import type { EarEvent, EarNews, Recited, View } from "@/hifz2/ear/ear";
import { LETTER_CHANGED, SKIPPED } from "@/hifz2/ear/evidence";
import { COMING, PLACE, SAID, SLIP, WRONG } from "@/hifz2/ear/listener";
import { GOING } from "@/hifz2/ear/quran";
import { soundOf } from "@/hifz2/ear/sounds";
import { getHabits, lastSittings, removeSitting, saveSitting } from "@/hifz2/db";
import Home from "@/hifz2/pages/Home";
import Recite from "@/hifz2/pages/Recite";
import ForkPage from "@/hifz2/pages/Fork";
import RecordPage from "@/hifz2/pages/Record";
import type { Mark } from "@/hifz2/record";
import { DEFAULTS, setSettings } from "@/hifz2/settings";
import { loadSounds, written } from "@/hifz2/words";
import type { QuranSounds } from "@/hifz2/ear/quran";
import { claimAudioFocus } from "@/lib/audioFocus";
import { goBack } from "@/lib/backStack";
import { openedAt } from "./hifz2Stage";
import { parseTanzil } from "@/quran2/data/text";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 20_000 });

const ear = vi.hoisted(() => ({ news: null as unknown, opened: [] as unknown[], recited: [] as unknown[], calls: [] as string[], installed: true, here: false }));
vi.mock("@/hifz2/ear/ear", () => ({
  theEar: async () => ({
    prepare: async () => undefined,
    open: async (what: unknown, news: unknown) => {
      ear.opened.push(what);
      ear.news = news;
      return {
        deafen: (on: boolean) => void ear.calls.push(on ? "deaf" : "hears"),
        rest: async (on: boolean) => (ear.calls.push(on ? "rests" : "back"), true),
        lookAgain: () => void ear.calls.push("look again"),
        clip: async () => new Float32Array(16_000),
        close: async () => ({ recited: ear.recited, frames: 0 }),
      };
    },
  }),
}));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => ear.here, earInstalled: async () => ear.installed, earMegabytes: () => 23, installEar: async (step: (n: number) => void) => (step(1), void (ear.installed = true)) }));
vi.mock("@/hifz2/voice", () => ({
  allowSound: () => undefined,
  playBack: () => (ear.calls.push("his own voice"), { done: Promise.resolve(), stop: () => undefined }),
  ReciterVoice: class {
    near() {}
    async say(words: number[]) {
      ear.calls.push(`says ${words.length}`);
      return true;
    }
    tap() {
      ear.calls.push("tap");
    }
    hush() {}
  },
}));
vi.mock("@/lib/appDialogs", () => ({ askConfirm: async () => true }));

let q: QuranSounds;
let box: HTMLElement;
let root: Root;
let where = "";
let go: (to: string) => void = () => undefined;
const Where = () => {
  const l = useLocation();
  const n = useNavigate();
  React.useEffect(() => {
    go = (to) => void n(to);
    where = l.pathname + l.search;
  });
  return null;
};
const wait = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const until = async (is: () => unknown, what = is.toString()) => {
  for (let i = 0; i < 250 && !is(); i++) await wait(10);
  if (!is()) throw new Error(`it never came: ${what} | ${where} | ${document.body.textContent?.slice(0, 600)}`);
};
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => `${b.getAttribute("aria-label") ?? ""} ${b.textContent}`.includes(name));
const press = async (name: string) => {
  await until(() => button(name), `the button «${name}»`);
  await act(async () => button(name)!.click());
  await wait();
};
/** The phone's own back button. */
const back = async () => {
  await act(async () => void goBack());
  await wait();
};
const text = (sel: string) => document.querySelector(sel)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const word = (key: string) => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number];
  return q.first(s, a) + w - 1;
};
const glyph = (key: string) => document.querySelector<HTMLElement>(`[data-word="${key}"]`)!;

const open = async (at: string) => {
  openedAt(at);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <AppRouter>
          <div className="q2">
            <Routes>
              <Route path="quran/hifz" element={<Home />} />
              <Route path="quran/hifz/recite" element={<Recite />} />
              <Route path="quran/hifz/record/:at" element={<RecordPage />} />
              <Route path="quran/hifz/fork" element={<ForkPage />} />
              <Route path="*" element={<p>elsewhere</p>} />
            </Routes>
          </div>
          <Where />
        </AppRouter>
      </QueryClientProvider>,
    ),
  );
};

/** What the ear would tell: the words from `from` on, up to `last`, and how some of them stand. */
const tell = (from: number, last: number, events: Partial<EarEvent>[] = [], stand: Record<number, number> = {}) => {
  const words = Int32Array.from({ length: last - from + 30 }, (_, i) => from + i);
  const state = Uint8Array.from(words, (w) => stand[w] ?? (w <= last ? SAID : COMING));
  const view: View = { words, state, now: 500, last: last - from, from, placed: true, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 };
  const said = words.filter((w) => w <= last);
  ear.recited = [{ words: said, at: said.map((_, i) => i * 25), state: Uint8Array.from(said, (w) => stand[w] ?? SAID) } satisfies Recited];
  return act(async () => (ear.news as EarNews).onNews(events.map((e) => ({ kind: PLACE, word: from, reason: 0, at: 100, now: 500, sound: 0, heard: 0, ...e })), view, 0));
};

beforeAll(async () => {
  globalThis.Blob = NodeBlob as unknown as typeof Blob;
  vi.stubGlobal("fetch", async (url: string) => {
    if (/^https?:/.test(url)) throw new Error("no connection");
    return new Response(new Uint8Array(readFileSync(`public${url}`)));
  });
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  q = await loadSounds();
}, 30_000);
beforeEach(() => {
  setSettings({ ...DEFAULTS, noticed: true });
  Object.assign(ear, { news: null, opened: [], recited: [], calls: [], installed: true, here: false });
  box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  window.history.replaceState(null, "", "/");
  await wait(30);
});

describe("the one button", () => {
  it("first says what Athar is not, once; then listens from anywhere", async () => {
    setSettings({ noticed: false });
    await open("/quran/hifz");
    await press("ابدأ التلاوة");
    await until(() => text(".hz-notice").includes("أثر ليس شيخًا"));
    expect(where).toBe("/quran/hifz");
    await press("فهمت");
    await until(() => ear.opened.length);
    expect(where).toBe("/quran/hifz/recite?way=front");
    expect(ear.opened[0]).toEqual({ ranges: null, habits: null, tape: "memory" });
    expect(text(".hz-seek h2")).toBe("اتلُ من أي موضع");
  });

  it("offers the listener when it is not on the device yet", async () => {
    ear.installed = false;
    await open("/quran/hifz");
    await press("نزّل المستمع (٢٣ م.ب)");
    await until(() => !document.querySelector("#hz-ear"));
  });

  it("puts it in place by itself when its files are here already", async () => {
    Object.assign(ear, { installed: false, here: true });
    await open("/quran/hifz");
    await until(() => ear.installed);
    await until(() => !document.querySelector("#hz-ear"));
  });

  it("is offered too when a sitting was opened without it", async () => {
    ear.installed = false;
    await open("/quran/hifz/recite?way=front");
    await until(() => where === "/quran/hifz");
    await until(() => button("نزّل المستمع"));
    expect(ear.opened).toEqual([]);
  });
});

describe("a sitting aloud", () => {
  it("the page comes back, a slip is asked for and then shown, and the record keeps it", async () => {
    await open("/quran/hifz/recite?way=front");
    await until(() => ear.news);
    const from = word("2:58:1");
    const slip = word("2:58:6");
    await tell(from, word("2:58:5"));
    await until(() => glyph("2:58:5"));
    expect(text(".hz-top h1")).toBe("البقرة ٥٨");
    expect(glyph("2:58:5").className).toContain("hz-said hz-now");
    expect(glyph("2:58:4").className).not.toContain("hz-now");
    expect(glyph("2:58:6").className).toContain("hz-next");
    expect(glyph("2:59:1").className).toContain("hz-blank");

    const at = q.formAt[slip * 4 + GOING]!;
    const as = [...q.sounds.subarray(at, at + q.formLength[slip * 4 + GOING]!)];
    as[as.indexOf(soundOf("ف"))] = soundOf("و");
    await tell(from, slip + 3, [{ kind: SLIP, word: slip, reason: LETTER_CHANGED, sound: soundOf("ف"), heard: soundOf("و"), as }], { [slip]: WRONG });
    expect(ear.calls).toContain("tap");
    expect(glyph("2:58:6").className).toContain("hz-asked");
    // The word is not given away with the first alert.
    expect(text(".hz-moment")).toContain("كلمة ليست كما هي هنا");
    expect(document.querySelector(".hz-moment .hz-q")).toBeNull();

    for (const n of [7, 10, 12]) await tell(from, slip + n, [], { [slip]: WRONG });
    expect(glyph("2:58:6").className).toContain("hz-wrong");
    expect(text(".hz-moment")).toContain("التي قلتَها في الأعراف ١٦١");

    await press("انتهيت");
    await until(() => document.querySelector(".hz-nums"));
    expect(where).toMatch(/^\/quran\/hifz\/record\/\d+$/);
    expect([...document.querySelectorAll(".hz-nums b")].map((b) => b.textContent)).toEqual(["١", "٠", "٠", "٠"]);
    await until(() => glyph("2:58:6"));
    expect(glyph("2:58:6").className).toContain("hz-wrong");
    expect(glyph("2:59:15").className).toContain("hz-out");

    await press("اسمع نفسك");
    await press("القارئ");
    expect(ear.calls.slice(-2)).toEqual(["his own voice", "says 4"]);
    // The two places beside each other, on a page of their own; and back to the record.
    await press("انظر المفترق");
    await until(() => document.querySelector(".hz-road"));
    expect([where, text(".hz-top h1")]).toEqual(["/quran/hifz/fork?x=2.58.6-7.161.7", "البقرة ٥٨ والأعراف ١٦١"]);
    expect(text(".hz-two-ways.is-here")).toContain("فَكُلُوا۟");
    await back();
    await until(() => document.querySelector(".hz-nums"));

    // It is on the first page now, among the sittings.
    await act(async () => go("/quran/hifz"));
    await until(() => text(".hz-past").includes("البقرة ٥٨"));
    expect(text(".hz-past")).toContain("تنبيه واحد");
  });

  it("«قلتُها صحيحة»: the mark goes for good, and the way of saying it is learned", async () => {
    const [last] = await lastSittings(1);
    await open(`/quran/hifz/record/${last!.at}`);
    await press("قلتُها صحيحة");
    await until(() => text(".hz-clean").includes("عرضٌ بلا تنبيه"));
    expect((await lastSittings(1))[0]!.marks).toEqual([]);
    expect(await getHabits()).toEqual({ said: [[soundOf("ف"), 30]], took: [[soundOf("ف"), soundOf("و"), 25]] });
    // Its sound was only in memory, and is gone.
    expect(button("اسمع نفسك")).toBeUndefined();
    await press("احذف هذا المحضر");
    await until(() => where === "/quran/hifz");
    expect(await lastSittings(5)).toEqual([]);
    // Its address leads nowhere now, and says so.
    await act(async () => go(`/quran/hifz/record/${last!.at}`));
    await press("إلى عروضك");
    expect(where).toBe("/quran/hifz");
  });

  it("after a long recitation the slips come first, and the rest when asked for", async () => {
    const stop = (w: number): Mark => ({ kind: "pause", words: [w], reason: 0, sound: 0, heard: 0, ms: 3000, at: w });
    const at = 1_700_000_000_000;
    const first = q.first(78, 1);
    const slip: Mark = { kind: "alert", words: [q.first(78, 31)], reason: SKIPPED, sound: 0, heard: 0, ending: "passed", at: 5 };
    await saveSitting(q, { at, ms: 3_900_000, way: "front", level: "sheikh", stretches: [[first, q.after(114, 6)]], words: 2300, marks: [...Array.from({ length: 30 }, (_, i) => stop(first + i * 5)), slip], caught: [] });
    await open(`/quran/hifz/record/${at}`);
    await until(() => document.querySelector(".hz-marks"));
    const rows = () => [...document.querySelectorAll(".hz-mark")];
    expect(rows()).toHaveLength(10);
    expect(rows()[0]!.textContent).toContain("فاتتك كلمة");
    // It opens on the page of the first of them.
    expect(text(".hz-pager")).toContain("الصفحة ٥٨٣");
    await press("أظهر ٢١ علامة أخرى");
    expect(rows()).toHaveLength(31);
    await removeSitting(q, (await lastSittings(1))[0]!);
  });

  it("back ends it: its record takes its place, and back from there never finds the sitting again", async () => {
    await open("/quran/hifz");
    await until(() => button("ابدأ التلاوة"));
    await act(async () => go("/quran/hifz/recite?way=front&s=67"));
    await until(() => ear.news);
    await tell(q.first(67, 1), q.first(67, 3));
    await back();
    await until(() => document.querySelector(".hz-nums"));
    expect(where).toMatch(/^\/quran\/hifz\/record\/\d+$/);
    await back();
    await until(() => button("ابدأ التلاوة"));
    expect(where).toBe("/quran/hifz");
    // With nothing recited there is no record: back is the page it was opened from.
    ear.news = null;
    await act(async () => go("/quran/hifz/recite?way=front&s=67"));
    await until(() => ear.news);
    ear.recited = [];
    await back();
    await until(() => where === "/quran/hifz");
    await back();
    expect(where).toBe("/quran");
    await removeSitting(q, (await lastSittings(1))[0]!);
  });

  it("left in the middle, what was recited is still kept", async () => {
    await open("/quran/hifz/recite?way=front&s=67");
    await until(() => ear.news);
    expect(ear.opened[0]).toMatchObject({ ranges: [[q.first(67, 1), q.after(67, 30)]] });
    await tell(q.first(67, 1), q.first(67, 3));
    await act(async () => go("/quran"));
    await until(() => text("p") === "elsewhere");
    await wait(60);
    expect((await lastSittings(1))[0]).toMatchObject({ stretches: [[q.first(67, 1), q.first(67, 3) + 1]] });
  });

  it("gives nothing of the page away before it is known where the reciter began", async () => {
    await open("/quran/hifz/recite?way=front");
    await until(() => ear.news);
    const from = word("2:59:1");
    const words = Int32Array.from({ length: 40 }, (_, i) => from + i);
    const view: View = { words, state: Uint8Array.from(words, (_, i) => (i < 3 ? SAID : COMING)), now: 500, last: 2, from: -1, placed: true, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 };
    await act(async () => (ear.news as EarNews).onNews([{ kind: PLACE, word: from, reason: 0, at: 100, now: 500, sound: 0, heard: 0 }], view, 0));
    await until(() => glyph("2:59:2"));
    expect(glyph("2:59:2").className).toContain("hz-said");
    expect(document.querySelectorAll(".hz-sheet .hz-out")).toHaveLength(0);
    for (const k of ["2:58:1", "2:59:9", "2:61:1"]) expect(glyph(k).className, k).toContain("hz-blank");
    // Then the words before it are as printed, and those after it stay blank.
    await tell(from, from + 4);
    expect(glyph("2:58:1").className).toContain("hz-out");
    expect(glyph("2:59:9").className).toContain("hz-blank");
  });

  it("left while it was still opening, the microphone does not stay open", async () => {
    const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await open("/quran/hifz/recite?way=front");
    await until(() => ear.calls.includes("rests"));
    expect(text(".hz-dock-text b")).toBe("توقفتُ. لا أسمع الآن");
    seen.mockRestore();
  });

  it("the app's radio stops when someone begins to recite, and a radio that begins stops the listening", async () => {
    const stopped = vi.fn();
    claimAudioFocus("radio", stopped);
    await open("/quran/hifz/recite?way=front");
    await until(() => ear.news);
    expect(stopped).toHaveBeenCalledTimes(1);
    await act(async () => claimAudioFocus("radio", stopped));
    expect(ear.calls).toEqual(["rests"]);
  });

  it("out of sight, nothing is heard; it goes on when asked", async () => {
    await open("/quran/hifz/recite?way=front");
    await until(() => ear.news);
    const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(ear.calls).toEqual(["rests"]);
    expect(text(".hz-dock-text b")).toBe("توقفتُ. لا أسمع الآن");
    seen.mockRestore();
    await press("أكمل");
    expect(ear.calls).toEqual(["rests", "back", "hears"]);
    expect(text(".hz-dock-text b")).toBe("أسمعك، وأبحث عن موضعك");
  });
});

describe("in silence", () => {
  it("a passage is chosen, comes back by touch, and what was not as said is marked", async () => {
    setSettings({ way: "silent", passage: [112, 1, 4] });
    await open("/quran/hifz");
    await press("اختر موضعًا وابدأ");
    await press("ابدأ: سورة الإخلاص");
    await until(() => where.startsWith("/quran/hifz/recite?way=silent&s=112&from=1&to=4"));
    await press("أظهر ما قلت");
    await until(() => glyph("112:1:4"));
    expect(glyph("112:1:4").className).toContain("hz-said");
    expect(glyph("112:2:1").className).toContain("hz-next");
    await act(async () => glyph("112:1:2").click());
    expect(glyph("112:1:2").className).toContain("hz-wrong");
    await press("كلمة");
    expect(glyph("112:2:1").className).toContain("hz-given");
    // A touch on a blank brings back the next step.
    await act(async () => glyph("112:4:1").click());
    expect(glyph("112:2:2").className).toContain("hz-said");
    await press("أظهر ما قلت");
    await press("أظهر ما قلت");
    expect(ear.opened).toEqual([]);
    await press("انتهيت");
    await until(() => document.querySelector(".hz-nums"));
    expect([...document.querySelectorAll(".hz-nums b")].map((b) => b.textContent)).toEqual(["١", "١", "٠", "٠"]);
    expect(text(".hz-marks")).toContain("لم تكن كما قلتها");
    // The two are side by side: one place.
    await press("أعد الموضع وحده");
    expect(where).toMatch(/^\/quran\/hifz\/recite\?way=silent&r=\d+-\d+/);
  });
});

describe("the page's own letters", () => {
  it("nobody waits for them before an empty page: the words are written meanwhile, and then as printed", async () => {
    const files = globalThis.fetch;
    let arrive: () => void = () => undefined;
    const letters = new Promise<Response>((ok) => (arrive = () => ok(new Response(new Uint8Array(8)))));
    vi.stubGlobal("fetch", async (url: string) => (/\.woff2$/.test(url) ? (await letters).clone() : files(url)));
    vi.stubGlobal("FontFace", class { load = async () => this; });
    Object.defineProperty(document, "fonts", { configurable: true, value: { add: () => undefined, ready: Promise.resolve() } });
    try {
      // A page that no other test has opened.
      setSettings({ way: "silent", passage: [36, 1, 5] });
      await open("/quran/hifz/recite?way=silent&s=36&from=1&to=5");
      await until(() => document.querySelector(".q2-madina.is-blank"));
      await until(() => glyph("36:3:1"));
      expect(document.querySelector(".q2-madina-lines")!.className).toContain("is-text");
      // Hidden or not, each word is there in its place, as the app's text writes it.
      expect(glyph("36:3:1").textContent).toBe(written({ q, text: parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8")) }, word("36:3:1")));
      expect(glyph("36:1:1").className).toContain("hz-blank");
      await act(async () => arrive());
      await until(() => !document.querySelector(".is-text"));
      expect(document.querySelector<HTMLElement>(".q2-madina-lines")!.style.fontFamily).toContain("q2-madina-p440");
      expect(glyph("36:1:1").className).toContain("hz-blank");
    } finally {
      vi.stubGlobal("fetch", files);
      Reflect.deleteProperty(document, "fonts");
    }
  });
});
