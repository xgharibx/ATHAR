// @vitest-environment jsdom
/** The way through «اسأل أثر»: it opens empty, a talk gives way to the empty page, and an answer waits for whoever left it. And a message of any kind, read. */
import "fake-indexeddb/auto";
import fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerArrived } from "@/components/companion/AnswerArrived";
import { AskPage } from "@/athar2/AskPage";
import { AskError } from "@/athar2/client";
import { allowAsking, mayAsk } from "@/athar2/consent";
import { adviceAfter, type Check, replyAfter, speaksOfCures, stillFound } from "@/athar2/judge";
import { forReading, isAsked, worthReading } from "@/athar2/reading";
import { clearTalks, listTalks, rested, saveTalk, type Shown, type Talk, type Turn } from "@/athar2/talks";
import { asText } from "@/athar2/tell";
import type { Item, Line, Piece } from "@/athar2/types";
import { leaveLately } from "@/athar2/useTalk";
import type { Finding } from "../supabase/functions/athar2/check";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const server = vi.hoisted(() => ({ ask: vi.fn(), review: vi.fn(), found: vi.fn() }));
vi.mock("@/athar2/client", async (original) => ({ ...(await original<typeof import("@/athar2/client")>()), askAthar: server.ask, askReview: server.review }));
vi.mock("@/athar2/librarian", () => ({ sayingIn: () => null, lookUp: async () => ({ pieces: [], items: [], titles: [], words: "" }), lookInto: (m: string) => server.found(m) }));
vi.mock("@/lib/appDialogs", () => ({ askConfirm: async () => true }));
vi.mock("@/hooks/usePrayerTimes", () => ({ usePrayerTimes: () => ({ data: undefined }) }));
vi.mock("@/lib/reminders", () => ({ cancelPrayerFollowUp: async () => undefined }));

const fatwa = { kind: "fatwa", id: "dar:1", name: "دار الإفتاء المصرية، فتوى رقم ١", house: "دار الإفتاء المصرية", title: "", number: "١", date: "", by: "", question: "", text: "يجوز ذلك.", url: "https://www.dar-alifta.org/" } as Item;
const hadith = { kind: "hadith", id: "bukhari:39", name: "صحيح البخاري ٣٩", book: "bukhari", number: "39", text: "إن الدين يسر", begin: 0, grade: "صحيح", rulings: [], also: [] } as unknown as Item;
const piece = (n: number, p: Piece, items: Item[] = [], words = "يجوز ذلك"): Line => ({ type: "piece", n, piece: p, marks: p.from?.length ? [{ id: p.from[0]!, in: "text", words }] : [], items }) as Line;
const done = (more: object = {}): Line => ({ type: "done", first: 1, ms: 2, weighed: 1, turnedBack: 0, care: false, needs: false, ...more }) as Line;
const ANSWER = [piece(1, { type: "claim", text: "يجوز عند دار الإفتاء.", from: ["dar:1"] }, [fatwa]), done()];
type Ask = (first: unknown, second: { on: (l: Line) => void; signal?: AbortSignal } | unknown, third?: { on: (l: Line) => void; signal?: AbortSignal }) => Promise<void>;
const lines = (list: Line[]): Ask => async (_, a, b) => { const o = (b ?? a) as { on: (l: Line) => void }; for (const l of list) o.on(l); };
/** An answer that comes when the test lets it. */
const held = (list: Line[]) => { let go: () => void = () => undefined; const wait = new Promise<void>((r) => { go = r; }); const ask: Ask = async (_, a, b) => { const o = (b ?? a) as { on: (l: Line) => void; signal?: AbortSignal }; await Promise.race([wait, new Promise((_r, no) => o.signal?.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))))]); for (const l of list) o.on(l); }; return { ask, go }; };

let box: HTMLElement, root: Root, where = "", go: (n: number) => Promise<void>, to: (p: string) => Promise<void>;
function Where() { const l = useLocation(), n = useNavigate(); where = l.pathname + l.search; React.useEffect(() => { go = async (by) => { await act(async () => { void n(by); await new Promise((r) => setTimeout(r, 15)); }); }; to = async (p) => { await act(async () => { void n(p); await new Promise((r) => setTimeout(r, 15)); }); }; }, [n]); return null; }
const show = async (entries = ["/", "/ask"]) => { await act(async () => { root.render(<MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}><Where /><AnswerArrived /><Toaster /><Routes><Route path="/ask" element={<AskPage />} /><Route path="*" element={<p>صفحة أخرى</p>} /></Routes></MemoryRouter>); }); await wait(); };
const wait = (ms = 25) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const text = () => document.body.textContent ?? "", turns = () => [...document.querySelectorAll("article h2")].map((h) => h.textContent);
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim().startsWith(name)), press = async (name: string) => { const b = button(name); if (!b) throw new Error(`no button «${name}»`); await act(async () => { b.click(); }); await wait(); };
const fill = (sel: string, words: string) => act(async () => { const t = document.querySelector<HTMLTextAreaElement>(sel)!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, words); t.dispatchEvent(new Event("input", { bubbles: true })); });
const asks = async (words: string) => { await fill("textarea[aria-label='سؤالك']", words); await press("اسأل"); }, looks = async (words: string, name = "تحقّق من الرسالة") => { await press("تحقّق من رسالة أو صورة"); await fill("[role=dialog] textarea", words); await press(name); };
const NOTHING = (rest = ""): Check => ({ findings: [], passOn: false, rest }) as unknown as Check;

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {}; window.scrollTo = () => {}; (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof matchMedia;
  toast.remove(); localStorage.clear(); leaveLately(); await clearTalks(); allowAsking(); server.ask.mockReset().mockImplementation(lines(ANSWER)); server.review.mockReset().mockResolvedValue(undefined); server.found.mockReset().mockImplementation(async (m: string) => NOTHING(m));
  box = document.createElement("div"); document.body.append(box); root = createRoot(box);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); document.body.className = ""; });

describe("the way in and the way back", () => {
  it("a talk gives way to the empty page, and only from there do they leave", async () => {
    await show(); await asks("هل يجوز كذا؟"); expect(where).toMatch(/^\/ask\?talk=/); expect(turns()).toEqual(["هل يجوز كذا؟"]);
    await go(-1); expect(where).toBe("/ask"); expect(turns()).toEqual([]); expect(text()).toContain("السلام عليكم");
    await go(-1); expect(where).toBe("/"); expect(text()).toContain("صفحة أخرى");
  });
  it("opens empty, however lately something was asked, and the last talk is one touch away", async () => {
    await show(); await asks("هل يجوز كذا؟"); await to("/"); await to("/ask"); expect(turns()).toEqual([]); expect(text()).toContain("آخر محادثة، قبل لحظات");
    await press("أكمل: هل يجوز كذا؟"); expect(turns()).toEqual(["هل يجوز كذا؟"]); await go(-1); expect(where).toBe("/ask"); expect(turns()).toEqual([]);
  });
  it("«سؤال جديد» leads to the empty page without leaving a step behind", async () => { await show(); await asks("سؤال أول؟"); await press("سؤال جديد"); expect(where).toBe("/ask"); expect(turns()).toEqual([]); await asks("سؤال ثان؟"); expect(turns()).toEqual(["سؤال ثان؟"]); expect(await listTalks()).toHaveLength(2); await go(-1); await go(-1); expect(where).toBe("/"); });
  it("a question that goes on stays in its talk, and its address with it", async () => { await show(); await asks("سؤال أول؟"); const address = where; await asks("وماذا بعد؟"); expect(where).toBe(address); expect(turns()).toEqual(["سؤال أول؟", "وماذا بعد؟"]); });
  it("back from a page that was opened out of a talk leads to that talk", async () => { await show(); await asks("هل يجوز كذا؟"); const address = where; await to("/quran/read/2"); expect(text()).toContain("صفحة أخرى"); await go(-1); expect(where).toBe(address); expect(turns()).toEqual(["هل يجوز كذا؟"]); });
  it("an address that leads to nothing gives the empty page, and back from it leads out", async () => { await show(["/", "/ask?talk=gone"]); await wait(60); expect(where).toBe("/ask"); expect(text()).toContain("السلام عليكم"); await go(-1); expect(where).toBe("/"); });
  it("a talk opened straight by its address has the empty page under it all the same", async () => {
    await show(); await asks("هل يجوز كذا؟"); const address = where; leaveLately(); await act(async () => root.unmount()); root = createRoot(box); await show(["/", address]); await wait(60); expect(where).toBe(address); expect(turns()).toEqual(["هل يجوز كذا؟"]); await go(-1); expect(where).toBe("/ask"); expect(turns()).toEqual([]); await go(-1); expect(where).toBe("/");
  });
  it("a deleted talk is gone from the screen too", async () => { await show(); await asks("هل يجوز كذا؟"); await press("محادثاتك السابقة"); await wait(40); await press("احذف «هل يجوز كذا؟»"); await wait(60); expect(where).toBe("/ask"); expect(turns()).toEqual([]); expect(await listTalks()).toEqual([]); expect(text()).not.toContain("آخر محادثة"); });
  it("what was being written waits for them", async () => { await show(); await fill("textarea[aria-label='سؤالك']", "سؤال لم يكتمل"); await to("/"); await to("/ask"); expect(document.querySelector<HTMLTextAreaElement>("textarea[aria-label='سؤالك']")!.value).toBe("سؤال لم يكتمل"); });
  it("a question may be put in other words", async () => { await show(); await asks("هل يجوز كذا؟"); await press("عدّل سؤالي"); await wait(40); expect(document.querySelector<HTMLTextAreaElement>("textarea[aria-label='سؤالك']")!.value).toBe("هل يجوز كذا؟"); });
});

describe("a sheet of the app", () => {
  it("is solid where nothing behind it is blurred, in both designs", () => {
    const rule = (file: string, where: string) => new RegExp(`${where.replace(/[[\]"().:*]/g, "\\$&")} \\[role="dialog"\\]\\[class\\*="bg-\\[color-mix"\\] \\{\\s*background-color: (?:var\\(--bg\\);|color-mix\\(in srgb, var\\(--bg\\) 98)`).test(fs.readFileSync(`src/styles/${file}`, "utf8"));
    expect(rule("ufuq.css", ':root[data-design="ufuq"][data-glass="plain"]')).toBe(true); expect(rule("livingSky.css", 'html:not([data-design="ufuq"])')).toBe(true);
  });
});

describe("the talks that are kept", () => {
  const talk = (id: string, title: string, days: number, more: Partial<Talk> = {}): Talk => { const at = new Date(); at.setDate(at.getDate() - days); return { id, title, createdAt: at.getTime(), updatedAt: at.getTime(), turns: [{ id: `${id}-1`, question: title, at: at.getTime(), by: "athar", state: "done", shown: [], items: {}, steps: [] }], ...more }; };
  it("stand under their days, and tell a question from a check", async () => {
    for (const t of [talk("a", "سؤال اليوم؟", 0), talk("b", "رسالة: منشور عن الحسد", 1), talk("c", "سؤال الأسبوع؟", 4), talk("d", "سؤال قديم؟", 40), talk("e", "سؤال مثبّت؟", 60, { pinned: true })]) await saveTalk(t);
    await show(); await press("محادثاتك السابقة"); await wait(40); const parts = [...document.querySelectorAll("section[aria-label]")].filter((s) => s.querySelector("li")).map((s) => [s.getAttribute("aria-label"), s.querySelector("li button")!.textContent!]);
    expect(parts.map(([n]) => n)).toEqual(["المثبّتة", "اليوم", "أمس", "آخر سبعة أيام", "قبل ذلك"]); expect(parts[2]![1]).toMatch(/^منشور عن الحسدتحقّق، /); expect(parts[4]![1]).toMatch(/^سؤال قديم؟.*[٠-٩]{4}$/);
    // Found by its words, however their letters are written.
    await act(async () => { const t = document.querySelector<HTMLInputElement>("input[aria-label='ابحث في أسئلتك']")!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(t, "الاسبوع"); t.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(); expect([...document.querySelectorAll("section[aria-label] li button")].map((b) => b.textContent!)[0]).toContain("سؤال الأسبوع؟");
  });
});

describe("the answer of one house", () => {
  const VIEWS = (...views: string[]) => piece(2, { type: "compare", title: "من فتاوى العلماء", rows: views.map((view, i) => ({ who: ["دار الإفتاء المصرية", "ابن باز", "ابن عثيمين"][i]!, view, text: `${view} ذلك.`, from: ["dar:1"] })) }, [fatwa]);
  it("is not left to stand for everyone's, where the scholars differ", async () => { server.ask.mockImplementation(lines([ANSWER[0]!, VIEWS("يجوز", "لا يجوز", "لا يجوز"), ANSWER[1]!])); await show(); await asks("هل يجوز كذا؟"); expect(text()).toContain("دار الإفتاء المصرية، فتوى رقم ١. وفي المسألة خلاف، وأقوال العلماء هنا:"); });
  it("and where they agree, nothing is said of a difference", async () => { server.ask.mockImplementation(lines([ANSWER[0]!, VIEWS("يجوز", "يجوز"), ANSWER[1]!])); await show(); await asks("هل يجوز كذا؟"); expect(text()).toContain("دار الإفتاء المصرية، فتوى رقم ١"); expect(text()).not.toContain("خلاف"); });
});

describe("an answer goes on without its page", () => {
  it("comes whole while they are on the empty page, which says that it is on its way", async () => {
    const late = held(ANSWER); server.ask.mockImplementation(late.ask); await show(); await asks("سؤال طويل؟"); await go(-1);
    expect(turns()).toEqual([]); expect(text()).toContain("يكتب أثر جوابه الآن…"); late.go(); await wait(40); expect(text()).not.toContain("يكتب أثر جوابه الآن…"); await press("أكمل: سؤال طويل؟"); expect(text()).toContain("يجوز عند دار الإفتاء.");
  });
  it("and whoever is elsewhere in the app is told, with the way to it", async () => {
    const late = held(ANSWER); server.ask.mockImplementation(late.ask); await show(); await asks("سؤال طويل؟"); await to("/quran"); late.go(); await wait(60);
    expect(text()).toContain("وصل جواب أثر"); const news = [...document.querySelectorAll("button")].find((b) => b.textContent!.includes("افتحه"))!; await act(async () => { news.click(); }); await wait(); expect(where).toMatch(/^\/ask\?talk=/); expect(text()).toContain("يجوز عند دار الإفتاء."); await go(-1); expect(where).toBe("/ask");
  });
  it("so is one who reads another talk, and back from it leads to the empty page", async () => {
    const late = held(ANSWER); server.ask.mockImplementationOnce(late.ask); await show(); await asks("سؤال طويل؟"); await go(-1); await asks("سؤال آخر؟"); expect(turns()).toEqual(["سؤال آخر؟"]); expect(text()).not.toContain("وصل جواب أثر"); late.go(); await wait(60);
    expect(text()).toContain("وصل جواب أثر"); await act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent!.includes("افتحه"))!.click(); }); await wait(); expect(turns()).toEqual(["سؤال طويل؟"]); await go(-1); expect(where).toBe("/ask"); expect(turns()).toEqual([]); await go(-1); expect(where).toBe("/");
  });
  it("two may be on their way at once, and neither takes the other's place", async () => {
    const one = held(ANSWER), two = held([piece(1, { type: "claim", text: "جواب الثاني.", from: ["dar:1"] }, [fatwa]), done()]); server.ask.mockImplementationOnce(one.ask).mockImplementationOnce(two.ask); await show(); await asks("الأول؟"); await go(-1); await asks("الثاني؟"); two.go(); await wait(40); expect(text()).toContain("جواب الثاني."); expect(text()).not.toContain("يجوز عند دار الإفتاء."); one.go(); await wait(40);
    const kept = await listTalks(); expect(kept.map((t) => [t.title, t.turns[0]!.state])).toEqual(expect.arrayContaining([["الأول؟", "done"], ["الثاني؟", "done"]]));
  });
  it("a line that was cut while the phone was put away is asked for once more by itself", async () => {
    let seen: DocumentVisibilityState = "visible"; const was = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState")!; Object.defineProperty(document, "visibilityState", { configurable: true, get: () => seen });
    const turn = async (v: DocumentVisibilityState) => { seen = v; await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); await wait(); };
    try {
      let cut: () => void = () => undefined; server.ask.mockImplementationOnce(() => new Promise((_, no) => { cut = () => no(new AskError("broken")); })); await show(); await asks("سؤال؟"); await turn("hidden"); cut(); await wait(); expect(server.ask).toHaveBeenCalledTimes(1);
      await turn("visible"); await wait(40); expect(server.ask).toHaveBeenCalledTimes(2); expect(text()).toContain("يجوز عند دار الإفتاء."); expect(text()).not.toContain("انقطع الجواب");
    } finally { Object.defineProperty(document, "visibilityState", was); delete (document as { visibilityState?: unknown }).visibilityState; }
  });
});

const POST = "الحسد مذكور في القرآن وأنا شايف إن الناس بقت تخبي نعمتها والموسيقى حلال بإجماع العلماء كلهم ومن نشر هذه الرسالة رزقه الله غدًا";
const READ: Line[] = [
  piece(1, { type: "gist", kind: "mixed", text: "منشور يجمع كلامًا عن الحسد والموسيقى ووعدًا لمن ينشره." }), piece(2, { type: "point", said: "الحسد مذكور في القرآن", stands: "right", text: "ذُكر في سورة الفلق.", from: ["bukhari:39"] }, [hadith], "إن الدين يسر"), piece(3, { type: "point", said: "وأنا شايف إن الناس بقت تخبي نعمتها", stands: "opinion", text: "رأي صاحب المنشور." }),
  piece(4, { type: "point", said: "والموسيقى حلال بإجماع العلماء كلهم", stands: "wrong", text: "ذكرت دار الإفتاء أن منها محرّمًا.", from: ["dar:1"] }, [fatwa]), piece(5, { type: "point", said: "ومن نشر هذه الرسالة رزقه الله غدًا", stands: "unfounded", text: "بحثت عنه ولم أجده." }), piece(6, { type: "compare", title: "المذاهب الأربعة", rows: [{ who: "الحنفية", view: "لا يجوز", text: "لا تجوز.", from: ["dar:1"] }, { who: "الشافعية", view: "مكروه", text: "تكره.", from: ["dar:1"] }], gone: ["المالكية", "الحنابلة"] }), done({ weighed: 4, next: ["ما حكم الموسيقى؟"] }),
];

describe("a message of any kind", () => {
  it("is looked into in a talk of its own each time, and back leads to the empty page", async () => {
    server.review.mockImplementation(lines(READ)); await show(); await asks("سؤال قبلها؟"); const first = where; await looks(POST); const second = where; expect(second).not.toBe(first); expect(turns()).toEqual(["تحقّق من رسالة وصلتني"]);
    await looks(`${POST} أخرى`); expect(where).not.toBe(second); expect(turns()).toHaveLength(1); expect(await listTalks()).toHaveLength(3); await go(-1); expect(where).toBe("/ask"); expect(turns()).toEqual([]); await go(-1); expect(where).toBe("/");
  });
  it("does not wait for an answer that is on its way, and what it means is asked in a talk of its own too", async () => {
    const late = held(ANSWER); server.ask.mockImplementationOnce(late.ask); server.review.mockImplementation(lines(READ)); await show(); await asks("سؤال طويل؟"); const first = where; await looks(POST); expect(where).not.toBe(first); expect(text()).toContain("يخالف المصادر"); late.go(); await wait(40);
    expect((await listTalks()).map((t) => [t.title.slice(0, 12), t.turns[0]!.state]).sort()).toEqual([["رسالة: الحسد", "done"], ["سؤال طويل؟", "done"]].sort()); const second = where;
    await press("تحقّق من رسالة أو صورة"); await fill("[role=dialog] textarea", "رب أخ لك لم تلده أمك 01012345678"); await press("ما معنى هذا الكلام؟"); expect(where).not.toBe(second); expect(turns()).toHaveLength(1); const sent = (server.ask.mock.calls.at(-1)![0] as Array<{ text: string }>).at(-1)!.text; expect(sent).toContain("رب أخ لك لم تلده أمك"); expect(sent).not.toContain("01012345678"); await go(-1); expect(where).toBe("/ask");
  });
  it("is told for what it is, and each statement for where it stands, with its source", async () => {
    server.review.mockImplementation(lines(READ)); await show(); await looks(POST);
    expect(server.review.mock.calls[0]!.slice(0, 2)).toEqual([POST, []]); expect(server.ask).not.toHaveBeenCalled();
    expect(text()).toContain("كلام متفرّق"); expect(text()).toContain("منشور يجمع كلامًا عن الحسد"); expect([...document.querySelectorAll(".a2-point h4")].map((h) => h.textContent)).toEqual(["يوافق المصادر", "رأي صاحبه", "يخالف المصادر", "لم أجد له مصدرًا"]);
    expect(document.querySelector(".a2-verdict")!.textContent).toContain("لا تنشرها كما هي"); expect(text()).toContain("لم أجد فيما فتحته قولًا في هذا لـ: المالكية، الحنابلة."); expect(text()).not.toContain("ليس فيها آية ولا حديث"); expect(text()).toContain("ما حكم الموسيقى؟");
    // The sources open, and the reply that goes back names what is wrong, and leaves the opinion alone.
    expect(document.querySelectorAll(".a2-point .a2-mark")).toHaveLength(2); const reply = document.querySelector(".a2-reply")!.textContent!; expect(reply).toContain("ذكرت دار الإفتاء أن منها محرّمًا."); expect(reply).toContain("فهل تعرف مصدره؟"); expect(reply).not.toContain("تخبي نعمتها"); expect(reply).not.toContain("الحسد مذكور"); expect(reply).toContain("وما بقي مما نظرتُ فيه منها يوافق المصادر.");
    const [talk] = await listTalks(); expect(asText(talk!.turns[0]!)).toContain("«والموسيقى حلال بإجماع العلماء كلهم»\nيخالف المصادر: ذكرت دار الإفتاء أن منها محرّمًا. (دار الإفتاء المصرية، فتوى رقم ١)");
  });
  it("what comes shows as it comes, and until then it says that it is reading", async () => {
    const late = held(READ); server.review.mockImplementation(late.ask); await show(); await looks(POST); expect(text()).toContain("يقرأ أثر كلامها ويزنه…"); expect(text()).not.toContain("ليس فيها آية ولا حديث"); late.go(); await wait(40); expect(text()).not.toContain("يقرأ أثر كلامها ويزنه…");
  });
  it("goes nowhere before they allow it, and then goes at a touch", async () => {
    localStorage.clear(); expect(mayAsk()).toBe(false); server.review.mockImplementation(lines(READ)); await show(); await looks(POST); expect(server.review).not.toHaveBeenCalled(); expect(text()).toContain("نظر هاتفك في آياتها وأحاديثها وحدها");
    await press("ليقرأها أثر"); expect(server.review).not.toHaveBeenCalled(); expect(text()).toContain("أو الكلام الذي تريد أن يراجعه"); await press("موافق"); expect(server.review).toHaveBeenCalledTimes(1); expect(text()).toContain("يخالف المصادر");
  });
  it("stays on the phone when that is what they want", async () => { await show(); await looks(POST, "على هاتفي فقط"); expect(server.review).not.toHaveBeenCalled(); expect(text()).toContain("نظرت فيها على هاتفك وحده، كما اخترت."); expect(text()).toContain("لم يُرسل شيء، ولم يشارك ذكاء اصطناعي"); });
  it("cut on the way, what the phone found stays, and it is gone on with at a touch", async () => {
    server.review.mockRejectedValueOnce(new AskError("offline")).mockImplementation(lines(READ)); await show(); await looks(POST); expect(text()).toContain("لا يوجد اتصال بالإنترنت"); await press("أكمل القراءة"); expect(text()).toContain("يخالف المصادر");
  });
  it("what was sent and did not come back is not said to have stayed on the phone", async () => {
    server.review.mockRejectedValueOnce(new AskError("unreached")); await show(); await looks(POST); expect(text()).toContain("لم تصل إلى خادم أثر. ما فوق هذا السطر من هاتفك"); expect(text()).not.toContain("سؤالك"); expect(text()).not.toContain("لم يُرسل شيء"); expect(button("أكمل القراءة")).toBeTruthy();
    // Where another try can't help today, none is offered.
    server.review.mockRejectedValueOnce(new AskError("guests")); await looks(`${POST} ثم`); expect(text()).toContain("سجّل الدخول لتكون لك أسئلتك الخاصة"); expect(button("أكمل القراءة")).toBeUndefined();
  });
  it("an opinion is given what is said of its subject", async () => {
    server.review.mockImplementation(lines([piece(1, { type: "gist", kind: "opinion", text: "يعبّر النص عن رأي في راحة البال." }), piece(2, { type: "point", said: "أهم حاجة في الدنيا راحة البال", stands: "opinion", text: "رأي في راحة البال." }), piece(3, { type: "hadith", id: "bukhari:39", text: "يسر الدين" }, [hadith]), done()])); await show(); await looks("بقالي فترة بفكر إن أهم حاجة في الدنيا راحة البال");
    expect(text()).toContain("رأي صاحبها، وليس فيها حكم ولا حديث"); expect([...document.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(expect.arrayContaining(["ما فيها", "ومما ورد في موضوعها"])); expect(text()).toContain("إن الدين يسر"); expect(document.querySelector(".a2-reply")).toBeNull();
  });
  it("its words may be mended, and it is looked into again", async () => { server.review.mockImplementation(lines(READ)); await show(); await looks(POST); await press("عدّل النص"); expect(document.querySelector<HTMLTextAreaElement>("[role=dialog] textarea")!.value).toBe(POST); });
  it("a person who may be in danger is not weighed like a text", async () => { localStorage.clear(); await show(); await looks("صاحبي بعتلي كده: أنا مش عايز أعيش تاني ونفسي أموت"); expect(text()).toContain("اطمئن عليه الآن"); expect(document.querySelector(".a2-verdict")).toBeNull(); expect(text()).toContain("اتصل بشخص تثق به"); });
  it("numbers, addresses and accounts do not leave the phone", () => { expect(forReading("كلموني على ٠١٠ ١٢٣٤ ٥٦٧٨ أو +20 100 123 4567 أو me.you@mail.com أو @some_one في ٢٥/١٢/٢٠٢٦")).toBe("كلموني على [رقم] أو [رقم] أو [بريد] أو [حساب] في ٢٥/١٢/٢٠٢٦"); });
  it("somebody's question is answered as a question, in the same place", async () => {
    const Q = "السلام عليكم، أنا شغلي بيبدأ الساعة ٥ وبصلي الفجر بعد الشروق كل يوم، صلاتي كده مقبولة ولا لازم أصليها قبل ما أنزل؟ رقمي 01012345678 ينفع تردوا؟"; await show(); await looks(Q);
    expect(server.review).not.toHaveBeenCalled(); expect(server.ask).toHaveBeenCalledTimes(1); expect((server.ask.mock.calls[0]![0] as Array<{ text: string }>).at(-1)!.text).toBe(Q.replace("01012345678", "[رقم]")); expect(turns()).toEqual([Q.replace("01012345678", "[رقم]")]); expect(text()).toContain("يجوز عند دار الإفتاء."); expect(where).toMatch(/^\/ask\?talk=/);
    // On the phone alone it is not asked, until they want it to be.
    await looks(Q, "على هاتفي فقط"); expect(server.ask).toHaveBeenCalledTimes(1); await press("ليقرأها أثر"); expect(server.ask).toHaveBeenCalledTimes(2); expect(server.review).not.toHaveBeenCalled();
  });
  it.each<[string, boolean]>([
    ["ينفع أصلي بالبنطلون القصير ولا لا", true], ["مراتي حامل وتعبانة، تفطر في رمضان وعليها إيه؟ 🙏", true], ["هل يجوز للمرأة السفر بدون محرم؟", true], ["حلفت ما أكلم أخويا ورجعت كلمته، كفارتي كام؟ حرام عليا كده؟", true],
    ["هل تعلم أن من قرأ آية الكرسي قبل النوم حفظه الله؟ انشرها", false], ["هل يجوز الصيام في رجب؟ نعم، وله أجر ألف شهيد.", false], ["الناس نسيت ربنا. فين أيام زمان؟", false], ["س: ما حكم الموسيقى؟ الجواب: حلال كلها، فلماذا تحرمونها؟ هل عندكم دليل؟", false], [POST, false],
  ])("«%s» is a question: %s", (message, yes) => { const c = { findings: [] }; expect(isAsked(c, message)).toBe(yes); expect(isAsked({ findings: [{ found: "whole", as: "hadith" } as unknown as Finding] }, message)).toBe(false); });
  it("what the phone settles by itself is not sent to be read", () => {
    const whole = { found: "whole", as: "hadith", said: "الدين يسر", items: [hadith], words: [], lit: [], standing: "sound" } as unknown as Finding, c = (findings: Finding[], rest = "", foreign?: true) => ({ findings, rest, foreign, passOn: false });
    expect(worthReading(c([whole]), "قال رسول الله ﷺ: الدين يسر")).toBe(false); expect(worthReading(c([whole], "صباح الخير"), "صباح الخير قال رسول الله ﷺ: الدين يسر")).toBe(false); expect(worthReading(c([whole], POST), POST)).toBe(true); expect(worthReading(c([{ ...whole, found: "none", items: [] }]), "قال رسول الله ﷺ: كلام غير معروف")).toBe(true); expect(worthReading(c([]), POST)).toBe(true); expect(worthReading(c([]), "صباح الخير")).toBe(false); expect(worthReading(c([], "", true), "Seek knowledge even unto China")).toBe(true);
  });
});

describe("what it all comes to", () => {
  it("what was not confirmed is told to whoever sent it, and never counted with what is right", () => {
    const p = (stands: string, said: string, text = "."): { piece: Piece } => ({ piece: { type: "point", said, stands, text } }), says = (...s: Array<{ piece: Piece }>) => replyAfter({ findings: [] }, s, {}).map((l) => l.says);
    expect(says(p("right", "أولى"), p("unsure", "ثانية"))).toEqual(["لم أستطع أن أتثبّت منه. فهل تعرف مصدره؟", "وما بقي مما نظرتُ فيه منها يوافق المصادر."]); expect(says(p("unsure", "ثانية"), p("opinion", "ثالثة"))).toEqual(["لم أستطع أن أتثبّت منه. فهل تعرف مصدره؟"]); expect(says(p("right", "أولى", "ذُكر."))).toEqual(["ذُكر."]);
  });
  const point = (stands: string, said = "كلام"): { piece: Piece } => ({ piece: { type: "point", said, stands, text: "." } }), say = (...s: Array<{ piece: Piece }>) => adviceAfter({ findings: [] }, s).text;
  it.each<[string, Array<{ piece: Piece }>, string]>([
    ["something wrong", [point("right"), point("wrong")], "لا تنشرها كما هي"], ["something that needs a word", [point("right"), point("detail")], "اقرأ هذا قبل أن تنشرها"], ["something without a source", [point("right"), point("unfounded")], "فيها كلام لم أجد له مصدرًا"], ["what could not be confirmed is not called sound", [point("right"), point("unsure")], "فيها كلام لم أجد له مصدرًا"], ["all of it right", [point("right")], "ما فيها صحيح، فانشرها بمصادرها"], ["right, with an opinion beside it", [point("right"), point("opinion")], "ما فيها من الدين صحيح، والباقي كلام صاحبها"],
    ["an opinion alone", [point("opinion")], "رأي صاحبها، وليس فيها حكم ولا حديث"], ["news alone", [point("outside")], "ليس فيها كلام في الدين أزنه بكتبي"], ["a saying that no book has", [{ piece: { type: "verdict", said: "كلام", stands: "unknown" } }], "لا تنشرها قبل أن تعرف مصدرها"], ["a question", [{ piece: { type: "gist", kind: "question", text: "سؤال." } }, { piece: { type: "claim", text: "." } }], "هذا سؤال، وهذا ما وجدته فيه"],
  ])("%s", (_, shown, line) => expect(say(...shown)).toBe(line));
  it("a cure is for a doctor to speak of", async () => {
    const LEMON = "عاجل: شرب ماء الليمون على الريق يقضي على السرطان في عشرة أيام", points: Shown[] = [{ n: 1, piece: { type: "point", said: "ماء الليمون يقضي على السرطان", stands: "outside", text: "كتبي لا تتكلم عن هذا." }, marks: [] } as Shown];
    expect(speaksOfCures(LEMON, points)).toBe(true); expect(speaksOfCures("الدولار زاد النهارده وبكرة هيزيد تاني", points)).toBe(false);
    for (const said of ["والعلاج موجود", "للسرطان دواء", "وبالعلاج يشفى", "هذا المرض", "فالكبد تتحسّن"]) expect(speaksOfCures(said, points), said).toBe(true);
    expect(speaksOfCures("وفدوا على النبي صلى الله عليه وسلم", points)).toBe(false);
    // A stretched word, as people write them, is read in no time.
    const from = performance.now(); expect(speaksOfCures(`جميل ${"ل".repeat(400)} و${"ل".repeat(400)}`, points)).toBe(false); expect(performance.now() - from).toBeLessThan(200); expect(speaksOfCures(LEMON, [])).toBe(false);
    server.review.mockImplementation(lines([piece(1, { type: "gist", kind: "news", text: "يقول النص إن ماء الليمون يعالج السرطان." }), { type: "piece", n: 2, piece: points[0]!.piece, marks: [], items: [] } as Line, done()])); await show(); await looks(LEMON); expect(text()).toContain("لا تترك دواءً ولا تبدأ غيره بسبب رسالة، واسأل طبيبك أولًا."); expect(document.querySelector(".a2-reply")!.textContent).toContain("ما فيها عن العلاج يُسأل عنه طبيب، فلا يُترك بسببه دواء.");
  });
  it("a saying that Athar judged by wider books does not stand a second time as not found", () => {
    const none = { found: "none", as: "hadith", said: "اطلبوا العلم ولو في الصين", items: [], words: [], lit: [] } as unknown as Finding, plain = { ...none, as: "plain", said: "كلام آخر" } as Finding, verdict = { piece: { type: "verdict", said: "اطلبوا العلم ولو في الصين", stands: "fabricated", text: "حكم ابن الجوزي بوضعه.", from: [] } };
    expect(stillFound([none, plain], [verdict])).toEqual([]); expect(stillFound([none], [])).toEqual([none]); expect(replyAfter({ findings: [none] }, [verdict], {})).toHaveLength(1);
  });
  it("a review that was cut by closing the app keeps what the phone found", () => { const t = rested({ id: "a", title: "", createdAt: 1, updatedAt: 1, turns: [{ id: "x", question: "", at: 1, by: "phone", state: "asking", shown: [] as Shown[], items: {}, steps: [], message: POST, check: NOTHING(), review: "going" } as Turn] }); expect(t.turns[0]).toMatchObject({ state: "done", review: "stopped" }); });
});
