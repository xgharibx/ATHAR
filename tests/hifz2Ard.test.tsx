// @vitest-environment jsdom
/**
 * The page on which a sheikh marks a recitation he was sent (src/ard): apart from the app, with a small file for each page
 * of the mushaf (tools/scripts/hifz2/ard.mjs). Here those files are made as the script makes them.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerPage } from "@/ard/AnswerPage";
import { LetterPage } from "@/ard/Letter";
import { loadPassage } from "@/ard/passage";
import { loadPage } from "@/ard/pages";
import { QuranSounds } from "@/hifz2/ear/quran";
import { answerIn, RIGHT, SLIP, TAJWEED, type Answer, type Letter } from "@/hifz2/letter/post";
import { ofGlyph, signAfter, written } from "@/hifz2/words";
import { parseTanzil } from "@/quran2/data/text";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let q: QuranSounds;
let root: Root;
let box: HTMLElement;

beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
  const layout = JSON.parse(gunzipSync(readFileSync("public/data/quran2/madina-layout.json.gz")).toString("utf8")) as Array<Array<[string, Array<[number, number, string]>]>>;
  const meta: unknown = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8"));
  const starts = layout.map((p) => q.first(...(p[0]![0].split(":").map(Number) as [number, number])));
  const page = (n: number) => ({
    notice: "",
    first: starts[n - 1],
    ayahs: layout[n - 1]!.map(([key, list]) => {
      const [s, a] = key.split(":").map(Number) as [number, number];
      const end = list.find(([k]) => k === 0);
      return [s, a, list.filter(([k]) => k > 0).map(([k, line, code]) => {
        const [w, count] = ofGlyph(q, s, a, k);
        return [line, code, Array.from({ length: count }, (_, i) => written({ q, text }, w + i)).join(" "), ...(signAfter({ q, text }, w + count - 1) ? ["ۖ"] : [])];
      }), ...(end ? [[end[1], end[2]]] : [])];
    }),
    next: null,
  });
  vi.stubGlobal("fetch", async (url: string) => {
    if (/^https?:/.test(url)) throw new Error("no connection");
    const name = url.split("/").pop()!.replace(".json", "");
    return new Response(JSON.stringify(name === "index" ? { pages: [...starts, q.words], meta } : page(Number(name))));
  });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo;
  window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo;
});
/** What the browser says that it is, and whether it lets a page copy. */
const on = (userAgent: string, copies: (text: string) => Promise<void> = async () => undefined) => {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: userAgent });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copies } });
};
const PHONE = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36";
const COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36";
beforeEach(() => {
  localStorage.clear();
  on(COMPUTER);
  box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

const wait = (ms = 20) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const until = async (is: () => unknown) => {
  for (let i = 0; i < 300 && !is(); i++) await wait(10);
  if (!is()) throw new Error(`it never came: ${is.toString()} | ${box.textContent?.slice(0, 500)}`);
};
const button = (name: string) => [...box.querySelectorAll("button")].find((b) => `${b.getAttribute("aria-label") ?? ""} ${b.textContent}`.includes(name));
const press = async (name: string) => {
  await until(() => button(name));
  await act(async () => button(name)!.click());
};
const word = (key: string) => box.querySelector<HTMLElement>(`[data-word="${key}"]`);
const touch = async (key: string) => {
  await until(() => word(key));
  await act(async () => word(key)!.click());
};
const letter = (from: number, to: number, x: Partial<Letter> = {}): Letter => ({ id: 5, from, to, name: "يوسف", sheikh: "أبو بكر", raw: true, noticed: [], times: null, ...x });
const open = async (l: Letter) => {
  const passage = await loadPassage(l.from, l.to, l.times);
  await act(async () => root.render(<LetterPage letter={l} passage={passage} />));
};

describe("the sheikh's page", () => {
  it("has every word of a page in its place, also where two are drawn as one", async () => {
    const p = await loadPage(27);
    expect([p.from, p.to]).toEqual([q.first(2, 177), q.after(2, 181)]);
    // 2:181: «بَعْدَ مَا» is one glyph and two words; the word after it is the fourth glyph, and the fifth word.
    expect(p.at.get("2:181:3")).toEqual([q.first(2, 181) + 2 - p.from, 2]);
    expect(p.at.get("2:181:4")).toEqual([q.first(2, 181) + 4 - p.from, 1]);
    expect(p.words.at(-1)).toMatchObject({ s: 2, a: 181, n: 13 });
    expect((await loadPassage(q.first(67, 1), q.after(67, 12))).name).toBe("الملك ١–١٢");
    expect((await loadPassage(q.first(112, 1), q.after(112, 4))).name).toBe("سورة الإخلاص");
    expect((await loadPassage(q.first(112, 1), q.after(114, 6))).name).toBe("الإخلاص ١ إلى الناس ٦");
    expect((await loadPassage(q.first(2, 255), q.after(2, 255))).name).toBe("البقرة ٢٥٥");
  });

  it("is marked by touches, says what Athar noticed, and sends an answer that comes back whole", async () => {
    const [from, to] = [q.first(112, 1), q.after(113, 5)];
    const said: string[] = [];
    on(PHONE);
    Object.defineProperty(navigator, "share", { configurable: true, value: async (d: ShareData) => void said.push(d.text!) });
    await open(letter(from, to, { noticed: [[from + 3, 1]], times: Array.from({ length: to - from }, (_, i) => i) }));
    expect(box.textContent).toContain("القارئ: يوسف");
    expect(box.textContent).toContain("والحكم لك أنت");
    // The text is Tanzil's, and says so, with a link.
    expect(box.querySelector(".ard-from")!.innerHTML).toContain('href="https://tanzil.net"');
    await press("ابدأ التصحيح");
    // Without a connection to its font the page is written in letters, on the same lines.
    await touch("112:2:1");
    expect(word("112:2:1")!.className).toContain("hz-wrong");
    expect(box.querySelector(".hz-word-card")!.textContent).toContain("الإخلاص ٢، عند ٠:٠٤");
    await touch("113:1:2");
    await press("في التجويد");
    await press("المد");
    await press("الوقف");
    await touch("112:1:4");
    expect(word("112:1:4")!.className).toContain("hz-noticed");
    expect(box.querySelector(".hz-word-card")!.textContent).toContain("نبّهه أثر هنا");
    await press("صحيحة");
    // What was not recited is not his to mark.
    await touch("114:1:1");
    expect(word("114:1:1")!.className).toBe("q2-glyph     hz-out");
    await press("تمّ");
    await press("أنهيت");
    expect(button("أرسل الرد")!.disabled).toBe(true);
    await press("يعيدها");
    expect(box.querySelector(".hz-foot")!.textContent).toContain("يفتح تطبيق المراسلة");
    await press("أرسل الرد");
    await until(() => button("انسخ الرد"));
    expect(said).toHaveLength(1);
    expect(answerIn(said[0]!)).toEqual({ id: 5, from, to, sheikh: "أبو بكر", accepted: false, note: "", marks: [{ word: from + 3, says: RIGHT }, { word: from + 4, says: SLIP }, { word: q.first(113, 1) + 1, says: TAJWEED, note: "المد، الوقف" }] } satisfies Answer);
  });

  it("on a computer it is copied; and where the browser does not let it, it stands there to be copied by hand", async () => {
    const copied: string[] = [];
    on(COMPUTER, async (text) => void copied.push(text));
    await open(letter(q.first(112, 1), q.after(112, 4)));
    await press("ابدأ التصحيح");
    await press("أنهيت");
    await press("مقبولة");
    expect(box.querySelector(".hz-foot")!.textContent).toContain("يُنسخ الرد");
    await press("أرسل الرد");
    await until(() => box.textContent!.includes("نُسخ الرد. الصقه في المحادثة"));
    expect(answerIn(copied[0]!)).toMatchObject({ id: 5, accepted: true, marks: [] });
    expect(box.querySelector("textarea")).toBeNull();
    on(COMPUTER, async () => Promise.reject(new Error("not allowed")));
    await press("نُسخ");
    await until(() => box.querySelector("textarea"));
    expect(box.textContent).toContain("لم يسمح المتصفح بنسخه");
    expect(box.querySelector("textarea")!.value).toBe(copied[0]);
  });

  it("forgets nothing when his browser closes it", async () => {
    const l = letter(q.first(112, 1), q.after(112, 4));
    await open(l);
    await press("ابدأ التصحيح");
    await touch("112:3:2");
    await act(async () => root.unmount());
    root = createRoot(box);
    await open(l);
    await until(() => word("112:3:2")?.className.includes("hz-wrong"));
    // Another letter is another one.
    await act(async () => root.unmount());
    root = createRoot(box);
    await open({ ...l, id: 6 });
    expect(button("ابدأ التصحيح")).toBeDefined();
  });

  it("shows an answer to whoever opens it in a browser, and leads into Athar", async () => {
    const a: Answer = { id: 5, from: q.first(112, 1), to: q.after(112, 4), sheikh: "أبو بكر", accepted: true, marks: [{ word: q.first(112, 2), says: SLIP, note: "أعد" }, { word: q.first(112, 1), says: RIGHT }], note: "أحسنت" };
    const passage = await loadPassage(a.from, a.to);
    await act(async () => root.render(<AnswerPage answer={a} passage={passage} />));
    expect(box.textContent).toContain("ردّ شيخك: أبو بكر");
    expect([...box.querySelectorAll(".hz-says li")].map((x) => x.textContent)).toEqual([expect.stringContaining("الإخلاص ٢، خطأ في الحفظ: أعد")]);
    const links = () => [...box.querySelectorAll("a.hz-btn")].map((x) => x.getAttribute("href")!);
    expect(links()).toEqual([expect.stringMatching(/^\/quran\/hifz\/radd#[\w-]+$/)]);
    // On a phone the app itself comes first.
    on(PHONE);
    await act(async () => root.unmount());
    root = createRoot(box);
    await act(async () => root.render(<AnswerPage answer={a} passage={passage} />));
    expect(links()).toEqual([expect.stringMatching(/^app\.athar:\/\/open\/quran\/hifz\/radd\?d=[\w-]+$/), expect.stringMatching(/^\/quran\/hifz\/radd#/)]);
    await press("أرني إياها في الصفحة");
    await until(() => word("112:2:1")?.className.includes("hz-wrong"));
    await touch("112:4:1");
    expect(word("112:4:1")!.className).not.toContain("hz-wrong");
  });
});
