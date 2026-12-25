// @vitest-environment jsdom
/** «راجعها لاحقًا» and «خاطرة الجمعة» on Athar's own page: kept under an answer, brought back on its day, and said by a command. */
import "fake-indexeddb/auto";
import { Capacitor } from "@capacitor/core";
import { Blob as NodeBlob } from "node:buffer";
import fs from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BrowserRouter, MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AskPage } from "@/athar2/AskPage";
import { KeepChip } from "@/athar2/Review";
import { allowAsking } from "@/athar2/consent";
import { dropKeep, getKeep, type Keep, listKeeps, putKeep } from "@/athar2/keeps";
import { clearTalks } from "@/athar2/talks";
import type { Item, Line } from "@/athar2/types";
import { leaveLately } from "@/athar2/useTalk";
import { copyLocalDataIntoAccount, hasLocalCompanionData } from "@/lib/accountDataImport";
import { accountScopedStorageKey } from "@/lib/accountStorageScope";
import { openCount } from "@/lib/backStack";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { Library } from "../supabase/functions/athar2/library";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const server = vi.hoisted(() => ({ ask: vi.fn(), library: null as unknown }));
const bell = vi.hoisted(() => ({ set: [] as Array<{ id: number; title: string; schedule: { at: Date } }>, granted: true }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: { checkPermissions: async () => ({ display: bell.granted ? "granted" : "denied" }), requestPermissions: async () => ({ display: bell.granted ? "granted" : "denied" }), createChannel: async () => undefined, cancel: async ({ notifications }: { notifications: Array<{ id: number }> }) => { bell.set = bell.set.filter((n) => !notifications.some((x) => x.id === n.id)); }, schedule: async ({ notifications }: { notifications: typeof bell.set }) => { bell.set.push(...notifications); }, getPending: async () => ({ notifications: bell.set }) } }));
vi.mock("@/athar2/client", async (original) => ({ ...(await original<typeof import("@/athar2/client")>()), askAthar: server.ask }));
vi.mock("@/athar2/librarian", async (original) => ({ ...(await original<typeof import("@/athar2/librarian")>()), openLibrary: async () => server.library }));
vi.mock("@/hooks/usePrayerTimes", () => ({ usePrayerTimes: () => ({ data: { data: { timings: { Fajr: "05:15", Sunrise: "06:46", Dhuhr: "11:54", Asr: "14:42", Maghrib: "17:00", Isha: "18:24" } } } }) }));
vi.mock("@/lib/reminders", async (original) => ({ ...(await original<typeof import("@/lib/reminders")>()), cancelPrayerFollowUp: async () => undefined }));
vi.mock("@/data/useAdhkarDB", () => ({ useAdhkarDB: () => ({ data: undefined }) }));

const FATWA = { kind: "fatwa", id: "dar:2118", name: "دار الإفتاء المصرية، فتوى رقم ٢١١٨", text: "يجوز إخراج زكاة الفطر نقودًا.", url: "https://www.dar-alifta.org/x" } as unknown as Item;
const answerOf = (text: string): Line[] => [{ type: "piece", n: 1, piece: { type: "claim", text, from: ["dar:2118"] }, marks: [], items: [FATWA] } as Line, { type: "done", first: 1, ms: 2, weighed: 1, turnedBack: 0, care: false } as Line];
const answers = (lines: Line[]) => async (_: unknown, { on }: { on: (l: Line) => void }) => { for (const l of lines) on(l); };

let box: HTMLElement, root: Root, where = "", go: (to: string) => void = () => undefined;
const Where = () => { const l = useLocation(), n = useNavigate(); React.useEffect(() => { go = (to) => void n(to); }, [n]); where = l.pathname + l.search; return null; };
const wait = (ms = 25) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const until = async (is: () => unknown, ms = 2_000) => { for (let i = 0; i < ms / 10 && !(await is()); i++) await wait(10); if (!(await is())) throw new Error(`it never came: ${is.toString()} | ${document.body.textContent?.slice(0, 600)}`); };
const show = async (at = "/ask") => { await act(async () => { root.render(<MemoryRouter initialEntries={[at]}><AskPage /><Where /></MemoryRouter>); }); await wait(); };
const reopen = async (at = "/ask") => { await act(async () => root.unmount()); root = createRoot(box); leaveLately(); await show(at); };
const stage = () => document.querySelector<HTMLElement>(".a2-review"), all = (from: ParentNode = document) => [...from.querySelectorAll("button")], button = (name: string | RegExp, from: ParentNode = document) => all(from).find((b) => { const n = (b.getAttribute("aria-label") ?? b.textContent ?? "").trim(); return typeof name === "string" ? n === name : name.test(n); });
const press = async (name: string | RegExp, from?: ParentNode) => { const b = button(name, from); if (!b) throw new Error(`no button «${name}» among: ${all(from).map((x) => x.textContent?.trim()).join(" · ")}`); await act(async () => { b.click(); }); await wait(15); };
const say = async (text: string) => { await act(async () => { const t = document.querySelector("textarea")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, text); t.dispatchEvent(new Event("input", { bubbles: true })); }); await press("اسأل"); await wait(40); };
const lastTurn = () => [...document.querySelectorAll(".a2-turn")].at(-1)!, words = () => lastTurn().textContent ?? "";
const day = async (iso: string) => { vi.setSystemTime(new Date(iso)); };
const kept = (id: string, due: string, question = `سؤال ${id}`): Keep => ({ id, question, at: Date.parse("2026-12-20T10:00"), by: "athar", card: null, due, shown: [{ n: 1, marks: [], piece: { type: "claim", text: `جواب ${id}`, from: ["dar:2118"] } }, { n: 2, marks: [], piece: { type: "ask", text: "أي مذهب؟", options: ["الحنفي"] } }], items: { "dar:2118": FATWA } });

beforeAll(async () => { globalThis.Blob = NodeBlob as unknown as typeof Blob; server.library = await Library.open(async (name) => new Uint8Array(await fs.promises.readFile(`public/data/${name}`))); }, 30_000);
beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {}; (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof matchMedia;
  vi.useFakeTimers({ now: new Date("2026-12-23T15:15:00"), toFake: ["Date"] }); localStorage.clear(); leaveLately(); await clearTalks(); for (const k of await listKeeps()) await dropKeep(k.id);
  useNoorStore.setState({ prayerLog: {}, quranDailyAyahs: {}, sectionCompletions: {}, customReminders: [], lastIbadahResetISO: "2026-12-23" }); useQ2Store.setState({ readLog: {} });
  server.ask.mockReset().mockImplementation(answers(answerOf("أجازت دار الإفتاء إخراجها نقودًا."))); allowAsking();
  box = document.createElement("div"); document.body.append(box); root = createRoot(box);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); document.body.className = ""; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("under an answer", () => {
  it("keeps it with one touch, says when it returns, and lets it go with another", async () => {
    await show(); await say("ينفع أطلع زكاة الفطر فلوس؟"); await press("راجعها لاحقًا"); await until(() => button("تعود غدًا"));
    const [one] = await listKeeps(); expect(one).toMatchObject({ question: "ينفع أطلع زكاة الفطر فلوس؟", due: "2026-12-24", card: null }); expect(one!.items["dar:2118"]).toBeDefined(); expect(button("تعود غدًا")!.getAttribute("aria-pressed")).toBe("true");
    await press("تعود غدًا"); await until(() => button("راجعها لاحقًا")); expect(await listKeeps()).toEqual([]);
  });
  it("let go by mistake after months, and kept again, it returns when it would have", async () => {
    await show(); await say("ينفع أطلع زكاة الفطر فلوس؟"); await press("راجعها لاحقًا"); await until(() => button("تعود غدًا")); const [one] = await listKeeps(), card = { s: 60, d: 4, last: Date.now(), due: Date.now(), reps: 5, lapses: 0 }; await act(async () => { await putKeep({ ...one!, due: "2027-03-01", card }); }); await until(() => button("تعود بعد شهرين")); await press("تعود بعد شهرين"); await until(() => button("راجعها لاحقًا")); await press("راجعها لاحقًا"); await until(() => button("تعود بعد شهرين")); expect((await listKeeps())[0]).toMatchObject({ due: "2027-03-01", card });
  });
  it("follows its question when another answers it", async () => {
    // The librarian's answer was kept while there was no internet; then the question was asked again, and Athar answered it.
    await putKeep({ ...kept("t1", "2026-12-30"), by: "librarian" }); const turn = { id: "t1", question: "سؤال t1", at: 1, by: "athar" as const, state: "done" as const, steps: [], items: {}, shown: [{ n: 1, marks: [], piece: { type: "say" as const, text: "جواب جديد" } }] }, all = await listKeeps();
    await act(async () => { root.render(<KeepChip turn={turn} keeps={all} />); }); await until(async () => (await getKeep("t1"))!.by === "athar"); expect(await getKeep("t1")).toMatchObject({ due: "2026-12-30", shown: [{ piece: { text: "جواب جديد" } }] }); expect(button("تعود بعد ٧ أيام")).toBeDefined();
  });
  it("is not under what the phone did or showed, nor under words to someone in danger", async () => {
    await show(); await say("كم صلاة فاتتني هذا الأسبوع؟"); await until(() => lastTurn().querySelector(".a2-week, .a2-day, .a2-card")); expect(button("راجعها لاحقًا", lastTurn())).toBeUndefined();
    server.ask.mockImplementation(answers([{ type: "piece", n: 1, piece: { type: "say", text: "أنا معك." }, marks: [], items: [] } as unknown as Line, { type: "done", first: 1, ms: 2, weighed: 0, turnedBack: 0, care: true } as Line])); await say("تعبت من حياتي"); await until(() => /أنا معك/.test(words())); expect(button("راجعها لاحقًا", lastTurn())).toBeUndefined();
  });
  it("survives the talk it came from", async () => {
    await show(); await say("ينفع أطلع زكاة الفطر فلوس؟"); await press("راجعها لاحقًا"); await until(() => button("تعود غدًا")); for (const d of await indexedDB.databases()) if (/athar2-talks/.test(d.name!)) await new Promise((ok) => { const q = indexedDB.open(d.name!); q.onsuccess = () => { const s = [...q.result.objectStoreNames], t = q.result.transaction(s, "readwrite"); for (const n of s) t.objectStore(n).clear(); t.oncomplete = () => { q.result.close(); ok(0); }; }; });
    await day("2026-12-24T09:00:00"); await reopen("/ask?review=1"); await until(stage); expect(stage()!.textContent).toContain("ينفع أطلع زكاة الفطر فلوس؟"); expect(where).toBe("/ask");
  });
});

describe("on its day", () => {
  it("the first page says so, and nothing is said before that day", async () => {
    await putKeep(kept("a", "2026-12-24")); await putKeep(kept("b", "2026-12-30")); await show(); expect(button(/للمراجعة/)).toBeUndefined(); await day("2026-12-24T09:00:00"); await reopen(); expect(button(/^سؤال واحد للمراجعة/)).toBeDefined(); await press(/^سؤال واحد للمراجعة/); await until(stage); expect(stage()!.textContent).toContain("١ من ١");
  });
  it("the question alone first; then its answer with its sources; then how well it was known", async () => {
    await putKeep(kept("a", "2026-12-22", "ما حكم الأول؟")); await putKeep(kept("b", "2026-12-23", "ما حكم الثاني؟")); await show("/ask?review=1"); await until(stage); const s = () => stage()!;
    // The longest waiting first, and nothing of its answer in the page, for the ear as for the eye.
    expect(s().textContent).toContain("ما حكم الأول؟"); expect(s().textContent).toContain("تذكّر الجواب، ثم افتحه"); expect(s().textContent).not.toContain("جواب a"); expect(button("جيد", s())).toBeUndefined(); expect(document.activeElement?.textContent).toContain("أرني الجواب");
    await press("أرني الجواب"); expect(s().textContent).toContain("جواب a"); expect(s().querySelector(".a2-mark, [aria-label*='مصدر'], [aria-label*='المصدر']"), "the mark of its source").toBeTruthy();
    // What was asked of the person back then is not asked again here.
    expect(s().textContent).not.toContain("أي مذهب؟"); const grades = [...s().querySelectorAll(".a2-grade")].map((g) => g.textContent); expect(grades).toEqual(["نسيتهاغدًا", "بصعوبةغدًا", "جيدبعد ٤ أيام", "متقنةبعد أسبوعين"]);
    await press(/^جيد/, s()); await until(() => s().textContent!.includes("ما حكم الثاني؟")); expect(s().textContent).toContain("٢ من ٢"); expect(await getKeep("a")).toMatchObject({ due: "2026-12-27" });
    await press("أرني الجواب"); await press(/^نسيتها/, s()); await until(() => s().textContent!.includes("راجعت سؤالين")); expect(await getKeep("b")).toMatchObject({ due: "2026-12-24" }); expect(s().textContent).toContain("أقرب ما يعود منها غدًا."); await press("حسنًا"); await until(() => !stage()); expect(button(/للمراجعة$/)).toBeUndefined();
  });
  it("touched twice in haste, it is one choice", async () => {
    await putKeep(kept("a", "2026-12-21")); await putKeep(kept("b", "2026-12-22")); await putKeep(kept("c", "2026-12-23")); await show("/ask?review=1"); await until(stage); await press("أرني الجواب"); const good = button(/^جيد/, stage()!)!; await act(async () => { good.click(); good.click(); }); await wait(40); expect(stage()!.textContent).toContain("٢ من ٣"); expect(stage()!.textContent).toContain("سؤال b"); expect((await getKeep("a"))!.card!.reps).toBe(1);
  });
  it("the last choice can be taken back, as it was", async () => {
    await putKeep(kept("a", "2026-12-23")); await show("/ask?review=1"); await until(stage); expect(button("تراجع", stage()!)).toBeUndefined(); await press("أرني الجواب"); await press(/^متقنة/, stage()!); await until(() => stage()!.textContent!.includes("راجعت سؤالًا واحدًا")); expect((await getKeep("a"))!.due).toBe("2027-01-06");
    await press("تراجع", stage()!); await until(() => button(/^جيد/, stage()!)); expect(await getKeep("a")).toMatchObject({ due: "2026-12-23", card: null }); expect(stage()!.textContent).toContain("جواب a"); expect(button("تراجع", stage()!)).toBeUndefined(); await press(/^جيد/, stage()!); await until(async () => (await getKeep("a"))!.due === "2026-12-27");
  });
  it("left halfway, what was not reached is still due; and the back button closes it", async () => {
    await putKeep(kept("a", "2026-12-22")); await putKeep(kept("b", "2026-12-23")); await show("/ask?review=1"); await until(stage); const before = openCount(); expect(before).toBeGreaterThan(0); expect(document.body.classList.contains("a2-voice-on")).toBe(true); await press("أرني الجواب"); await press(/^جيد/, stage()!); await press("إنهاء", stage()!); await until(() => !stage()); expect(openCount()).toBe(before - 1); expect(document.body.classList.contains("a2-voice-on")).toBe(false); expect(button(/^سؤال واحد للمراجعة/)).toBeDefined(); expect((await getKeep("b"))!.due).toBe("2026-12-23");
  });
  it("where nothing is due any more, or nothing was kept, it says that", async () => {
    await show("/ask?review=1"); await until(stage); expect(stage()!.textContent).toContain("لم تحفظ شيئًا للمراجعة بعد"); expect(stage()!.textContent).not.toMatch(/راجعت|تمّت/); await press("حسنًا", stage()!); await until(() => !stage()); await act(async () => { await putKeep(kept("a", "2026-12-27")); }); await reopen("/ask?review=1"); await until(stage); expect(stage()!.textContent).toContain("لا شيء حان وقته الآن"); expect(stage()!.textContent).toContain("أقرب ما يعود بعد ٤ أيام.");
  });
  it("when the phone has no room, it says so and stays where it is", async () => {
    await putKeep(kept("a", "2026-12-23")); await show("/ask?review=1"); await until(stage); await press("أرني الجواب"); const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => { throw new DOMException("full", "QuotaExceededError"); }; try { await press(/^جيد/, stage()!); await wait(30); } finally { IDBObjectStore.prototype.put = put; } expect(stage()!.textContent).toContain("جواب a"); expect((await getKeep("a"))!.due).toBe("2026-12-23");
  });
});

describe("its reminder, on a phone", () => {
  const onPhone = () => { bell.set = []; bell.granted = true; vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true); vi.spyOn(Capacitor, "getPlatform").mockReturnValue("android"); };
  const ours = () => bell.set.filter((n) => n.id === 9703); afterEach(() => { vi.restoreAllMocks(); });
  it("is asked about once, with the first answer that is kept; it counts each once, and the list knows that it is on", async () => {
    await show(); await say("ينفع أطلع زكاة الفطر فلوس؟"); onPhone(); await press("راجعها لاحقًا"); await until(() => /أذكّرك يوم تعود؟/.test(words())); expect(ours()).toEqual([]); await press(/^نعم.*٨:٠٠/); await until(() => ours().length === 1); expect(ours()[0]).toMatchObject({ title: "سؤال واحد للمراجعة" }); expect(ours()[0]!.schedule.at).toEqual(new Date("2026-12-24T20:00:00")); expect(words()).not.toContain("أذكّرك يوم تعود؟");
    await press(/محادثات/); await press(/^ما حفظته للمراجعة/); await until(() => button("وقت التذكير")); expect(button("وقت التذكير")!.textContent).toMatch(/٨/); expect(document.querySelector<HTMLInputElement>("[role=dialog] input[type=checkbox]")!.checked).toBe(true);
    // Turned off there, nothing rings; and with nothing kept, nothing rings either.
    await act(async () => { document.querySelector<HTMLInputElement>("[role=dialog] input[type=checkbox]")!.click(); }); await until(() => ours().length === 0);
  });
  it("where the phone refuses, it stays off and says so", async () => {
    await show(); await say("ينفع أطلع زكاة الفطر فلوس؟"); onPhone(); bell.granted = false; await press("راجعها لاحقًا"); await until(() => button(/^نعم/)); await press(/^نعم.*٨:٠٠/); await wait(40); expect(ours()).toEqual([]); expect(localStorage.getItem("athar2_revise_v1")).toContain('"on":false'); expect(await listKeeps()).toHaveLength(1);
  });
});

describe("said as a command", () => {
  it("«احفظ هذا الجواب» keeps the last answer, and «تراجع» takes it back", async () => {
    await show(); await say("احفظ هذا الجواب"); expect(words()).toContain("لا جواب في هذه المحادثة لأحفظه"); await say("ينفع أطلع زكاة الفطر فلوس؟"); await say("احفظ هذا الجواب"); await until(() => /حفظتها للمراجعة/.test(words())); expect(words()).toContain("تعود غدًا إن شاء الله."); expect(await listKeeps()).toHaveLength(1);
    await say("راجعها لاحقا"); expect(words()).toContain("محفوظة من قبل، وتعود غدًا."); await say("تراجع"); await until(() => /أُلغي: لن تعود للمراجعة/.test(words())); expect(await listKeeps()).toEqual([]); expect(server.ask).toHaveBeenCalledTimes(1);
  });
  it("«راجع معي» opens what is due, and says when there is nothing", async () => {
    await show(); await say("راجع معي"); expect(words()).toContain("لم تحفظ شيئًا للمراجعة بعد"); expect(words()).toContain("«الحفظ»"); expect(stage()).toBeNull(); await act(async () => { await putKeep(kept("a", "2026-12-26")); }); await say("راجع معي"); expect(words()).toContain("أقربها بعد ٣ أيام."); expect(stage()).toBeNull(); await act(async () => { await putKeep(kept("b", "2026-12-23")); }); await wait(); await say("راجع معي"); await until(stage); expect(stage()!.textContent).toContain("سؤال b"); expect(server.ask).not.toHaveBeenCalled();
  });
});

describe("«خاطرة الجمعة»", () => {
  const record = () => useNoorStore.setState({ prayerLog: Object.fromEntries([18, 19, 20, 21, 22, 23, 24].map((d) => [`2026-12-${d}`, { Fajr: d % 2 === 0 && d > 20, Dhuhr: true, Asr: true, Maghrib: true, Isha: true }])) as never });
  it("waits on the first page on its day, and is told there without anything being sent", async () => {
    record(); await day("2026-12-24T10:00:00"); await show(); expect(button(/^خاطرة الجمعة/)).toBeUndefined(); await day("2026-12-25T10:00:00"); await reopen(); await press(/^خاطرة الجمعة/); await until(() => lastTurn().querySelector(".a2-week")); expect(words()).toContain("سجّلت هذا الأسبوع ٣٠ صلاة من ٣٥."); expect(words()).toContain("وأقلّها تسجيلًا الفجر."); expect(words()).toContain("لم يُرسل شيء");
    // The dots, without a count of what was not recorded, and without a button to add it to a debt.
    expect(words()).not.toMatch(/٥ صلوات لم|فات|القضاء/); expect(lastTurn().querySelector("bdi, .a2-verse, .a2-hadith, blockquote, [lang=ar]"), "its text").toBeTruthy(); expect(words()).toContain("خطوة صغيرة للأسبوع القادم؟"); expect(button("استمع", lastTurn())).toBeDefined(); expect(button("راجعها لاحقًا", lastTurn())).toBeUndefined(); expect(server.ask).not.toHaveBeenCalled();
  });
  it("opens from its reminder, once, and does not wait on Saturday for whoever saw it", async () => {
    record(); await day("2026-12-25T10:00:00"); await show("/ask?friday=1"); await until(() => document.querySelector(".a2-week")); expect(where).toMatch(/^\/ask\?talk=/); expect(document.querySelectorAll(".a2-turn")).toHaveLength(1); await day("2026-12-26T10:00:00"); await reopen(); expect(button(/^خاطرة الجمعة/)).toBeUndefined();
  });
  it("its step is done on the phone when touched", async () => {
    record(); await day("2026-12-25T10:00:00"); await show("/ask?friday=1"); await until(() => document.querySelector(".a2-week")); const step = all(lastTurn()).find((b) => /^(?:ذكّرني|أيقظني)/.test(b.textContent!.trim()))!; expect(step).toBeDefined(); await act(async () => { step.click(); }); await until(() => useNoorStore.getState().customReminders.length === 1); expect(server.ask).not.toHaveBeenCalled();
  });
});

describe("a reminder touched while the page is open", () => {
  const touch = async (to: string) => { await act(async () => { go(to); }); await wait(40); };
  it("opens the review over whatever was open, each time it is touched", async () => {
    await putKeep(kept("a", "2026-12-23")); await show(); expect(stage()).toBeNull(); await press(/محادثات/); await touch("/ask?review=1"); await until(stage); expect(where).toBe("/ask"); expect(document.querySelectorAll("[role=dialog][data-state=open]")).toHaveLength(1); await press("إنهاء", stage()!); await until(() => !stage()); await touch("/ask?review=1"); await until(stage);
  });
  it("also when the way it comes gives it no name of its own", async () => {
    const come = async (to: string) => { await act(async () => { window.history.pushState(null, "", to); window.dispatchEvent(new PopStateEvent("popstate")); }); await wait(40); };
    await putKeep(kept("a", "2026-12-23")); window.history.pushState(null, "", "/ask?v2=on"); await act(async () => { root.render(<BrowserRouter><AskPage /></BrowserRouter>); }); await wait(); await come("/ask?review=1"); await until(stage); await press("إنهاء", stage()!); await until(() => !stage()); await come("/ask?review=1"); await until(stage); window.history.pushState(null, "", "/");
  });
  it("tells the week, once for each touch", async () => {
    useNoorStore.setState({ prayerLog: { "2026-12-21": { Fajr: true, Dhuhr: true } } as never }); await day("2026-12-25T10:00:00"); await show(); expect(document.querySelectorAll(".a2-turn")).toHaveLength(0); await touch("/ask?friday=1"); await until(() => document.querySelector(".a2-week")); expect(document.querySelectorAll(".a2-turn")).toHaveLength(1); expect(where).toMatch(/^\/ask\?talk=/); await wait(60); expect(document.querySelectorAll(".a2-turn")).toHaveLength(1); const first = where; await touch("/ask?friday=1"); await wait(60); expect(document.querySelectorAll(".a2-turn")).toHaveLength(1); expect(where).toMatch(/^\/ask\?talk=/); expect(where).not.toBe(first);
  });
  it("and in the way React mounts twice while it is being made, still once", async () => {
    useNoorStore.setState({ prayerLog: { "2026-12-21": { Fajr: true } } as never }); await day("2026-12-25T10:00:00"); await act(async () => { root.render(<React.StrictMode><MemoryRouter initialEntries={["/ask?friday=1"]}><AskPage /><Where /></MemoryRouter></React.StrictMode>); }); await until(() => document.querySelector(".a2-week")); await wait(60); expect(document.querySelectorAll(".a2-turn")).toHaveLength(1);
  });
});

describe("the list of what was kept", () => {
  it("shows each and its day, takes one away with a way back, and leads to the review", async () => {
    await putKeep(kept("a", "2026-12-23", "ما حكم الأول؟")); await putKeep(kept("b", "2027-01-20", "ما حكم الثاني؟")); await show(); await press("محادثاتك السابقة").catch(() => press(/محادثات/)); await press(/^ما حفظته للمراجعة/); await until(() => /أجوبة اخترت أن تتذكّرها/.test(document.body.textContent!)); const text = () => document.body.textContent!;
    expect(text()).toContain("حان وقتها"); expect(text()).toContain("تعود بعد ٤ أسابيع"); await press("احذف «ما حكم الثاني؟»"); await until(async () => (await listKeeps()).length === 1); expect(text()).toContain("حُذف «ما حكم الثاني؟»."); await press("تراجع"); await until(async () => (await listKeeps()).length === 2); await press(/^راجع الآن: سؤال واحد/); await until(stage); expect(stage()!.textContent).toContain("ما حكم الأول؟");
  });
});

describe("into an account", () => {
  it("a guest's kept answers and choices go with them, only when they ask for it", async () => {
    expect(await hasLocalCompanionData()).toBe(false); localStorage.setItem("athar2_friday_v1", '{"seen":"2026-12-25"}'); localStorage.setItem("athar2_revise_v1", '{"on":true,"time":"21:00"}'); expect(await hasLocalCompanionData()).toBe(false); await putKeep(kept("a", "2026-12-24")); expect(await hasLocalCompanionData()).toBe(true);
    await copyLocalDataIntoAccount("user:amina" as never); expect(await listKeeps("user:amina" as never)).toEqual([]); await copyLocalDataIntoAccount("user:amina" as never, () => true, { includeCompanionData: true }); expect((await listKeeps("user:amina" as never)).map((k) => k.id)).toEqual(["a"]); expect(localStorage.getItem(accountScopedStorageKey("athar2_revise_v1", "user:amina" as never))).toContain("21:00"); expect(localStorage.getItem(accountScopedStorageKey("athar2_friday_v1", "user:amina" as never))).toContain("2026-12-25");
  });
});
