// @vitest-environment jsdom
import "fake-indexeddb/auto";
import fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AskHere from "@/athar2/AskHere";
import { AskPage } from "@/athar2/AskPage";
import { AskError } from "@/athar2/client";
import { allowAsking, mayAsk, withdrawAsking } from "@/athar2/consent";
import { clearTalks, listTalks } from "@/athar2/talks";
import type { Item, Line } from "@/athar2/types";
import { leaveLately } from "@/athar2/useTalk";
import { addNote, forgetAll, leaveOf } from "@/athar2/about";
import { useNoorStore } from "@/store/noorStore";
import ExplorePage from "@/pages/Explore";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const server = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/athar2/client", async (original) => ({ ...(await original<typeof import("@/athar2/client")>()), askAthar: server.ask }));
vi.mock("@/athar2/librarian", () => ({ sayingIn: () => null, lookUp: async () => ({ pieces: [{ type: "hadith", id: "muslim:749" }], items: [hadith], titles: [{ id: "dar:1", title: "حكم صلاة الوتر", url: "https://www.dar-alifta.org/ar/fatwa/details/1/" }], words: "" }) }));
vi.mock("@/hooks/usePrayerTimes", () => ({ usePrayerTimes: () => ({ data: { data: { timings: { Fajr: "05:15", Sunrise: "06:46", Dhuhr: "11:54", Asr: "14:42", Maghrib: "17:00", Isha: "18:24" } } } }) }));
vi.mock("@/lib/reminders", () => ({ cancelPrayerFollowUp: async () => undefined }));
vi.mock("@/data/useAdhkarDB", () => ({ useAdhkarDB: () => ({ data: undefined }) }));

const fatwa = { kind: "fatwa", id: "dar:13051", name: "دار الإفتاء المصرية، فتوى رقم ٢١١٨", house: "دار الإفتاء المصرية", title: "", number: "٢١١٨", date: "", by: "", question: "", text: "الحمد لله. يجوز إخراج زكاة الفطر نقودًا، وهو مذهب الحنفية.", url: "https://www.dar-alifta.org/ar/fatwa/details/13051/" } as Item;
const hadith = { kind: "hadith", id: "muslim:749", name: "صحيح مسلم ٧٤٩", book: "muslim", number: "749", text: "حدثنا فلان قال صلاة الليل مثنى مثنى", begin: 3, grade: "صحيح، رواه مسلم", rulings: [], also: [] } as unknown as Item;
const ANSWER: Line[] = [
  { type: "step", step: { tool: "search_fatwas", about: "زكاة الفطر نقودا", found: [{ id: "dar:13051", name: fatwa.name }] } } as Line,
  { type: "piece", n: 1, piece: { type: "claim", text: "أجازت دار الإفتاء إخراجها نقودًا.", from: ["dar:13051"] }, marks: [{ id: "dar:13051", in: "text", words: "يجوز إخراج زكاة الفطر نقودًا" }], items: [fatwa] } as Line,
  { type: "refused", n: 2, piece: { type: "claim", text: "وهو قول الجمهور." }, why: "not there", by: "reader", time: 1 } as Line,
  { type: "done", first: 1, ms: 2, weighed: 1, turnedBack: 1, care: false } as Line,
];
type Ask = (messages: unknown, o: { on: (l: Line) => void; signal: AbortSignal }) => Promise<void>;
const answers = (lines: Line[]): Ask => async (_, { on }) => { for (const l of lines) on(l); };

let box: HTMLElement, root: Root, where = "", go: (n: number) => Promise<void>;
function Where() { const l = useLocation(), n = useNavigate(); where = l.pathname + l.search; React.useEffect(() => { go = async (by) => { await act(async () => { void n(by); await new Promise((r) => setTimeout(r, 5)); }); }; }, [n]); return null; }
const show = async (path: string, page: React.ReactNode = <Routes><Route path="/ask" element={<AskPage />} /><Route path="*" element={null} /></Routes>) => {
  await act(async () => { root.render(<MemoryRouter initialEntries={[path]}><Where />{page}</MemoryRouter>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
};
const text = () => document.body.textContent ?? "";
const button = (name: string | RegExp) => [...document.querySelectorAll("button")].find((b) => { const n = b.getAttribute("aria-label") ?? b.textContent ?? ""; return typeof name === "string" ? n.trim() === name : name.test(n); });
const press = async (name: string | RegExp) => { const b = button(name); if (!b) throw new Error(`no button «${String(name)}»`); await act(async () => { b.click(); await new Promise((r) => setTimeout(r, 5)); }); };
const type = async (words: string) => act(async () => { const t = document.querySelector<HTMLTextAreaElement>("textarea")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, words); t.dispatchEvent(new Event("input", { bubbles: true })); });
const asks = async (words: string) => { await type(words); await press("اسأل"); };

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {};
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof matchMedia;
  vi.useFakeTimers({ now: new Date("2026-12-23T15:15:00"), toFake: ["Date"] }); leaveLately(); forgetAll(); useNoorStore.setState({ prayerLog: {}, lastIbadahResetISO: "2026-12-23" });
  localStorage.clear(); await clearTalks(); server.ask.mockReset().mockImplementation(answers(ANSWER));
  box = document.createElement("div"); document.body.append(box); root = createRoot(box);
});
afterEach(async () => { vi.useRealTimers(); await act(async () => root.unmount()); document.body.replaceChildren(); document.body.className = ""; });

describe("the first question", () => {
  it("does not leave the phone before the person says so", async () => {
    await show("/ask");
    await asks("ينفع أطلع زكاة الفطر فلوس؟");
    expect(server.ask).not.toHaveBeenCalled();
    expect(text()).toMatch(/OpenAI/); expect(text()).toMatch(/المكتبة الشاملة/);
    await press("ليس الآن");
    expect(server.ask).not.toHaveBeenCalled(); expect(mayAsk()).toBe(false);
    // The question is still there to be sent, and not lost.
    expect(document.querySelector("textarea")!.value).toBe("ينفع أطلع زكاة الفطر فلوس؟");
    await press("اسأل"); await press("موافق");
    expect(server.ask).toHaveBeenCalledTimes(1); expect(mayAsk()).toBe(true);
  });
  it("that came from elsewhere in the app waits for the same leave", async () => {
    await show("/ask?ask=%D8%B3%D8%A4%D8%A7%D9%84");
    expect(server.ask).not.toHaveBeenCalled();
    expect(where).toBe("/ask");
    await press("موافق");
    expect(server.ask.mock.calls[0]![0]).toEqual([{ role: "user", text: "سؤال" }]);
  });
});

describe("an answer", () => {
  beforeEach(() => allowAsking());
  it("shows each sentence with the mark that opens its source on the very words", async () => {
    await show("/ask"); await asks("ينفع أطلع زكاة الفطر فلوس؟");
    expect(text()).toContain("أجازت دار الإفتاء إخراجها نقودًا.");
    // What the scale turned back is counted, and its words are nowhere.
    expect(text()).toContain("وردّ واحدة"); expect(text()).not.toContain("الجمهور");
    await press(/^أثر هذه الجملة/);
    expect(document.querySelector("mark")!.textContent).toBe("يجوز إخراج زكاة الفطر نقودًا");
    expect([...document.querySelectorAll("a")].some((a) => a.href === "https://www.dar-alifta.org/ar/fatwa/details/13051/")).toBe(true);
  });
  it("says what stands behind it, carries a fatwa without giving one, and offers the next questions", async () => {
    server.ask.mockImplementationOnce(answers([...ANSWER.slice(0, -1), { ...ANSWER.at(-1)!, next: ["متى يكون آخر وقتها؟"] } as Line]));
    await show("/ask"); await asks("ينفع أطلع زكاة الفطر فلوس؟");
    expect([...document.querySelectorAll("ul[aria-label='ما وراء الجواب'] li")].map((l) => l.textContent!.trim())).toEqual(["قرأ فتوى", "راجع جملة"]);
    expect(text()).toContain("هذا نقل عن فتوى منشورة، وليس فتوى في حالتك."); expect(text()).toContain("أثر ينقل عن المصادر، ولا يُفتي");
    await press("متى يكون آخر وقتها؟"); expect((server.ask.mock.calls[1]![0] as Array<{ text?: string }>).at(-1)!.text).toBe("متى يكون آخر وقتها؟");
    // Only the last answer offers them: the older one's questions are gone from the page.
    expect(button("متى يكون آخر وقتها؟")).toBeUndefined();
  });
  it("is kept on the phone, and opens again from past talks", async () => {
    await show("/ask"); await asks("ينفع أطلع زكاة الفطر فلوس؟");
    expect((await listTalks())[0]!.turns[0]!.shown.length).toBe(1);
    await press("سؤال جديد");
    expect(text()).not.toContain("أجازت دار الإفتاء");
    await press("محادثاتك السابقة"); await press(/^ينفع أطلع زكاة الفطر فلوس؟.*[٠-٩]/);
    expect(text()).toContain("أجازت دار الإفتاء إخراجها نقودًا.");
  });
  it("carries what came before to the next question", async () => {
    await show("/ask"); await asks("ينفع أطلع زكاة الفطر فلوس؟"); await asks("وامتى وقتها؟");
    expect(server.ask.mock.calls[1]![0]).toEqual([{ role: "user", text: "ينفع أطلع زكاة الفطر فلوس؟" }, { role: "athar", pieces: [{ type: "claim", text: "أجازت دار الإفتاء إخراجها نقودًا.", from: ["dar:13051"] }] }, { role: "user", text: "وامتى وقتها؟" }]);
  });
  it("rises to the top of the screen when the question is not the first, with room for its answer under it", async () => {
    const risen: string[] = []; Element.prototype.scrollIntoView = function (this: Element) { risen.push(this.getAttribute("aria-label") ?? ""); };
    await show("/ask"); await asks("الأول");
    expect(risen).toEqual([]);
    await asks("الثاني");
    expect(risen).toEqual(["الثاني"]);
    expect([...document.querySelectorAll("article")].map((a) => a.classList.contains("is-last"))).toEqual([false, true]);
  });
  it("can be stopped, and says it is not whole", async () => {
    server.ask.mockImplementation(((_, { on, signal }) => new Promise<void>((_ok, no) => { on(ANSWER[1]!); signal.addEventListener("abort", () => no(new DOMException("stopped", "AbortError"))); })) as Ask);
    await show("/ask"); await asks("سؤال"); await press("أوقف الجواب");
    expect(text()).toContain("أوقفت الجواب قبل أن يكتمل"); expect(text()).toContain("أجازت دار الإفتاء");
    expect(button("أعد السؤال")).toBeTruthy();
  });
  it("cut half way keeps what was weighed, and says it was cut", async () => {
    server.ask.mockImplementation((async (_, { on }) => { on(ANSWER[1]!); throw new AskError("broken"); }) as Ask);
    await show("/ask"); await asks("سؤال");
    expect(text()).toContain("أجازت دار الإفتاء"); expect(text()).toContain("توقّف الاتصال قبل أن يكتمل الجواب");
    expect(text()).not.toContain("أمين المكتبة");
  });
});

describe("when Athar can't answer", () => {
  beforeEach(() => allowAsking());
  it("the librarian brings texts, and says that no AI took part", async () => {
    server.ask.mockRejectedValue(new AskError("full"));
    await show("/ask"); await asks("صلاة الوتر");
    expect(text()).toContain("بلغت الأسئلة حدّها الآن"); expect(text()).toContain("لم يشارك فيها ذكاء اصطناعي");
    expect(text()).toContain("صلاة الليل مثنى مثنى"); expect(text()).toContain("حكم صلاة الوتر");
    expect(text()).not.toContain("وزنها الميزان"); expect(button("كيف أجاب القديم؟")).toBeUndefined();
  });
  it("a person in danger is told where help is, with nothing to copy or share", async () => {
    server.ask.mockRejectedValue(new AskError("offline"));
    await show("/ask"); await asks("نفسي أنام ومصحاش تاني");
    expect(text()).toContain("رقم الطوارئ"); expect(text()).not.toContain("صلاة الليل");
    for (const b of ["نسخ", "مشاركة", "صورة", "كيف أجاب القديم؟"]) expect(button(b), b).toBeUndefined();
  });
});

const wait = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const sentWith = (i: number) => (server.ask.mock.calls[i]![1] as { beside: { day: Record<string, string>; refused: string[]; notes: string[] } }).beside;
describe("a clear command", () => {
  it("is done on the phone at once, with a way back, and neither leave nor a server is needed", async () => {
    await show("/ask"); await asks("سجّل أني صليت العصر"); await wait();
    expect(useNoorStore.getState().prayerLog["2026-12-23"]).toEqual({ Asr: true });
    expect(text()).toContain("سُجّلت صلاة العصر اليوم"); expect(text()).toContain("لم يُرسل شيء");
    await press("تراجع");
    expect(useNoorStore.getState().prayerLog).toEqual({}); expect(text()).toContain("أُلغي، وعاد كل شيء كما كان");
    expect(server.ask).not.toHaveBeenCalled(); expect(mayAsk()).toBe(false);
  });
  it("shows the person's own day without sending it", async () => {
    await show("/ask"); await asks("متى المغرب؟"); await wait();
    expect(text()).toContain("المغرب بعد ساعة و٤٥ دقيقة"); expect(text()).toContain("لم يُرسل شيء"); expect(server.ask).not.toHaveBeenCalled();
  });
  it("opens a page of the app, and the talk is there when they come back", async () => {
    await show("/ask"); await asks("افتح سورة الملك"); await wait();
    expect(where).toBe("/quran/read/67");
    await go(-1); expect(where).toMatch(/^\/ask\?talk=/); expect(document.querySelector("article h2")!.textContent).toBe("افتح سورة الملك");
    // Even with nothing left in the memory of the page, its address brings it from the phone's store.
    const address = where; leaveLately(); await act(async () => root.unmount()); root = createRoot(box); await show(address); await wait(30); expect(document.querySelector("article h2")!.textContent).toBe("افتح سورة الملك");
  });
  it("draws the week, and adds what was not prayed to the qadaa only when they say it was not, with a way back", async () => {
    const days = Object.fromEntries(["17", "18", "19", "20", "21", "22"].map((d) => [`2026-12-${d}`, { Fajr: d !== "19", Dhuhr: true, Asr: true, Maghrib: true, Isha: d !== "18" }]));
    useNoorStore.setState({ prayerLog: { ...days, "2026-12-23": { Fajr: true, Dhuhr: true, Asr: true } }, qadaaOwed: { "p:fajr": 3 } } as never);
    await show("/ask"); await asks("كم صلاة فاتتني هذا الأسبوع؟"); await wait();
    expect(document.querySelectorAll(".a2-week tbody tr")).toHaveLength(5); expect(document.querySelectorAll(".a2-week .is-open")).toHaveLength(2); expect(useNoorStore.getState().qadaaOwed).toEqual({ "p:fajr": 3 });
    await press("لم أصلّها، أضفها إلى القضاء"); await wait();
    expect(useNoorStore.getState().qadaaOwed).toEqual({ "p:fajr": 4, "p:isha": 1 }); expect(text()).toContain("أُضيف إلى القضاء: صلاة فجر واحدة."); expect(server.ask).not.toHaveBeenCalled();
    await press("تراجع"); expect(useNoorStore.getState().qadaaOwed["p:isha"] ?? 0).toBe(1); expect(useNoorStore.getState().qadaaOwed["p:fajr"]).toBe(3);
  });
  it("leaves room for a message they received, and sends nothing before it is pasted", async () => {
    await show("/ask"); await press(/^تحقّق قبل أن تنشر/); const sheet = document.querySelector("[role=dialog]")!; expect(sheet.textContent).toContain("الصق أي كلام وصلك أو رأيته"); expect(sheet.querySelector("textarea")!.value).toBe(""); expect(document.querySelectorAll("article")).toHaveLength(0); expect(server.ask).not.toHaveBeenCalled();
  });
  it("asks which it is when an hour could be two, and its answer is a command", async () => {
    await show("/ask"); await asks("ذكرني أتصل بأمي بكرة الساعة ٥"); await wait();
    expect(text()).toContain("صباحًا أم مساءً؟"); await press("مساءً"); await wait();
    expect(text()).toContain("سأذكّرك: أتصل بأمي"); expect(useNoorStore.getState().customReminders[0]).toMatchObject({ atTimeOfDay: "17:00", startDate: "2026-12-24" });
    // The choice is short, and what was asked stands in the talk in full.
    expect([...document.querySelectorAll("article h2")].at(-1)!.textContent).toBe("ذكرني أتصل بأمي بكرة الساعة ٥ مساءً");
  });
  it("goes on to Athar when that was not what they meant", async () => {
    allowAsking(); await show("/ask"); await asks("متى المغرب؟"); await wait(); await press("لم أقصد هذا، اسأل أثر");
    expect(server.ask).toHaveBeenCalledTimes(1); expect((server.ask.mock.calls[0]![0] as Array<{ text?: string }>).at(-1)!.text).toBe("متى المغرب؟");
  });
});

describe("what Athar asks of the phone", () => {
  beforeEach(() => allowAsking());
  const order = { type: "do", n: 1, action: "log_prayer", args: { prayer: "asr" } } as Line, end = ANSWER.at(-1)!;
  it("is done once, though it be asked for twice, and told by the phone and not by the AI", async () => {
    server.ask.mockImplementation(answers([order, order, { type: "piece", n: 2, piece: { type: "say", text: "أعانك الله." }, marks: [], items: [] } as Line, end]));
    await show("/ask"); await asks("خلصت صلاة العصر يا أثر فاكتبها عندك"); await wait();
    expect([...text().matchAll(/سُجّلت صلاة العصر اليوم/g)].length).toBeGreaterThan(0); expect(document.querySelectorAll(".a2-deed")).toHaveLength(1); expect(text()).toContain("أعانك الله.");
  });
  it("waits for leave, shows the very line, and sends that line and no other", async () => {
    server.ask.mockImplementationOnce(answers([{ type: "need", records: ["prayers"] } as Line, { ...end, needs: true } as Line]));
    await show("/ask"); await asks("انصحني في المحافظة على صلاتي بحسب ما سجلت"); await wait();
    expect(server.ask).toHaveBeenCalledTimes(1); expect(sentWith(0)).toEqual({ day: {}, refused: [], notes: [] });
    const line = document.querySelector("q")!.textContent!;
    expect(line).toMatch(/^صلواتي في آخر ٧ أيام/); expect(text()).toContain("بحروفه");
    await press("أرسلها وأجبني"); await wait();
    expect(server.ask).toHaveBeenCalledTimes(2); expect(sentWith(1)).toEqual({ day: { prayers: line }, refused: [], notes: [] });
    expect(text()).toContain("أُرسل مع سؤالك: صلواتك في آخر ٧ أيام"); expect(leaveOf("prayers")).toBe("ask");
  });
  it("is told no when they say no, and nothing goes", async () => {
    server.ask.mockImplementationOnce(answers([{ type: "need", records: ["prayers", "khatma"] } as Line, { ...end, needs: true } as Line]));
    await show("/ask"); await asks("كيف أرتب يومي؟"); await wait(60); await press("أجبني من دونها"); await wait();
    expect(sentWith(1)).toEqual({ day: {}, refused: ["prayers", "khatma"], notes: [] }); expect(text()).not.toContain("أُرسل مع سؤالك");
  });
  it("remembers their choice when they ask it to, and then goes by itself, and still says what went", async () => {
    server.ask.mockImplementation((async (_m, o) => { const b = (o as unknown as { beside: { day: Record<string, string> } }).beside; for (const l of b.day.wird ? [end] : [{ type: "need", records: ["wird"] } as Line, { ...end, needs: true } as Line]) o.on(l); }) as Ask);
    await show("/ask"); await asks("رتب لي ما بقي علي اليوم"); await wait();
    await act(async () => [...document.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].at(-1)!.click()); await press("أرسلها وأجبني"); await wait();
    expect(leaveOf("wird")).toBe("always");
    await asks("وماذا عن الغد؟"); await wait();
    expect(document.querySelector("q")).toBeNull(); expect(sentWith(3).day.wird).toMatch(/^وردي اليوم/); expect([...text().matchAll(/أُرسل مع سؤالك: وِردك اليوم/g)]).toHaveLength(2);
  });
});

describe("what it knows about the person", () => {
  it("goes with a question, is shown to have gone, and is gone when they delete it", async () => {
    allowAsking(); addNote("أنا مبتدئ في الحفظ");
    await show("/ask"); await asks("كيف أحفظ سورة الملك؟"); await wait();
    expect(sentWith(0).notes).toEqual(["أنا مبتدئ في الحفظ"]); expect(text()).toContain("شيء مما يعرفه أثر عنك");
    await press("محادثاتك السابقة"); await press(/^ما يعرفه أثر عنك/); await press("احذف «أنا مبتدئ في الحفظ»");
    await asks("وماذا بعد؟"); await wait();
    expect(sentWith(1).notes).toEqual([]);
  });
});

describe("its doors in the app", () => {
  it("lead to it by its own name, and nothing leads to the first «أثر» any more", async () => {
    await show("/", <ExplorePage />);
    await press(/^اسأل أثرلكل جملة أثر/);
    expect(where).toBe("/ask");
    const files = (fs.readdirSync("src", { recursive: true, encoding: "utf8" })).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/${f.replaceAll("\\", "/")}`);
    // Its links in old replies are led on by the route itself (App.tsx).
    for (const f of files) if (f !== "src/lib/companionRoutes.ts") expect(fs.readFileSync(f, "utf8"), f).not.toMatch(/["'`]\/companion(?:[?"'`]|$)/m);
    expect(fs.readFileSync("src/App.tsx", "utf8")).toContain('<Route path="companion" element={<ToAsk />} />');
  });
  it("say V2 nowhere", () => {
    for (const f of [...fs.readdirSync("src/athar2").map((f) => `src/athar2/${f}`), "src/pages/Library.tsx", "src/components/ufuq/ufuqNav.ts", "src/components/layout/AppShell.tsx", "src/components/layout/CommandPalette.tsx", "src/components/settings/groups/PrivacyGroup.tsx", "public/privacy.html"]) expect(fs.readFileSync(f, "utf8"), f).not.toMatch(/\bV2\b/);
  });
  it("take a question the app put together as it is, even one that quotes a long text", async () => {
    allowAsking();
    const q = `قرأت هذا الحديث، ساعدني أن أعيشه: «${"كلمة ".repeat(60)}»`;
    await show(`/ask?straight=1&ask=${encodeURIComponent(q)}`); await wait();
    expect((server.ask.mock.calls[0]![0] as Array<{ text?: string }>).at(-1)!.text).toBe(q.trim());
    expect(where).toMatch(/^\/ask\?talk=/);
  });
});

describe("a question from inside a reader", () => {
  const here = <Routes><Route path="/quran" element={<AskHere subject="عن الآية ٢٥٥ من سورة البقرة" offers={["ما سبب نزولها؟"]} label="سؤالك عن الآية" place="ayah" about="2:255" />} /><Route path="/ask" element={<AskPage />} /></Routes>;
  const said = (n: number) => (server.ask.mock.calls[n]![0] as Array<{ text?: string }>).map((m) => m.text);
  it("waits for the same leave, names its text once, and is answered in its place with its sources", async () => {
    await show("/quran", here); await press("ما سبب نزولها؟");
    expect(server.ask).not.toHaveBeenCalled(); await press("موافق"); await wait();
    expect(said(0)).toEqual(["عن الآية ٢٥٥ من سورة البقرة: ما سبب نزولها؟"]);
    expect(document.querySelector("article h3")!.textContent).toBe("ما سبب نزولها؟");
    expect(text()).toContain("أجازت دار الإفتاء إخراجها نقودًا."); expect(document.querySelectorAll(".a2-mark").length).toBeGreaterThan(0); expect(where).toBe("/quran");
  });
  it("goes on from there, and in «اسأل أثر» itself, as one talk", async () => {
    allowAsking(); await show("/quran", here); await press("ما سبب نزولها؟"); await wait();
    await act(async () => { const t = document.querySelector<HTMLInputElement>("input[aria-label='سؤالك عن الآية']")!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(t, "وما فضلها؟"); t.dispatchEvent(new Event("input", { bubbles: true })); });
    await press("اسأل"); await wait();
    expect(said(1).filter(Boolean)).toEqual(["عن الآية ٢٥٥ من سورة البقرة: ما سبب نزولها؟", "وما فضلها؟"]);
    await press("أكمل في «اسأل أثر»"); await wait();
    expect(where).toMatch(/^\/ask\?talk=/); expect([...document.querySelectorAll("article h2")].map((h) => h.textContent)).toEqual(["عن الآية ٢٥٥ من سورة البقرة: ما سبب نزولها؟", "وما فضلها؟"]);
    expect(await listTalks()).toHaveLength(1);
  });
  it("begins a talk of its own, whatever was being asked before", async () => {
    allowAsking(); await show("/ask"); await asks("كم زكاة مالي؟"); await wait();
    await act(async () => { root.unmount(); }); root = createRoot(box);
    await show("/quran", here); await press("ما سبب نزولها؟"); await wait();
    expect(said(1)).toEqual(["عن الآية ٢٥٥ من سورة البقرة: ما سبب نزولها؟"]);
  });
});

describe("leave", () => {
  it("is taken back in Settings", async () => {
    const { PrivacyGroup } = await import("@/components/settings/groups/PrivacyGroup");
    await show("/", <PrivacyGroup />);
    expect(text()).toContain("إذن «اسأل أثر»"); expect(button("سحب الإذن")).toBeUndefined();
    allowAsking();
    await show("/", <PrivacyGroup key="again" />);
    await press("سحب الإذن");
    expect(mayAsk()).toBe(false); expect(button("سحب الإذن")).toBeUndefined();
    withdrawAsking();
  });
});
