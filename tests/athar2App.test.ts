// @vitest-environment jsdom
import "fake-indexeddb/auto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askAthar, AskError, TROUBLE } from "@/athar2/client";
import { allowAsking, mayAsk, withdrawAsking } from "@/athar2/consent";
import { placeOf, rowsOf, stepName, type Sum } from "@/athar2/read";
import { asSaid } from "@/athar2/said";
import { clearTalks, copyTalksBetweenOwners, deleteTalk, getTalk, listTalks, saveTalk, type Talk, titleOf, type Turn } from "@/athar2/talks";
import type { Item, Line, Piece } from "@/athar2/types";
import { asText } from "@/athar2/tell";
import { fromTheShelves, grow } from "@/athar2/useTalk";
import { setAccountStorageOwner } from "@/lib/accountStorageScope";
import { ACTIONS, RECORDS } from "../supabase/functions/athar2/phone";
import { TOOLS } from "../supabase/functions/athar2/tools";

vi.mock("@/lib/authClient", () => ({ getSession: async () => null }));
const shelf = vi.hoisted(() => ({ lookUp: vi.fn(), lookInto: vi.fn(), sayingIn: () => null }));
vi.mock("@/athar2/librarian", () => shelf);

const verse: Item = { kind: "verse", id: "2:183", name: "سورة البقرة، الآية ١٨٣", surah: 2, ayah: 183, text: "كُتِبَ عَلَيْكُمُ ٱلصِّيَامُ", tafsir: "فرض الله عليكم الصيام" } as Item;
const fatwa: Item = { kind: "fatwa", id: "dar:13051", name: "دار الإفتاء المصرية، فتوى رقم ٢١١٨: حكم إخراج زكاة الفطر نقودًا", house: "دار الإفتاء المصرية", title: "حكم إخراج زكاة الفطر نقودًا", number: "٢١١٨", date: "", by: "", question: "", text: "يجوز إخراجها نقودًا", url: "https://www.dar-alifta.org/ar/fatwa/details/13051/" } as Item;
const asked = (over: Partial<Turn> = {}): Turn => ({ id: "t1", question: "ينفع أطلع زكاة الفطر فلوس؟", at: 1, by: "athar", state: "asking", shown: [], items: {}, steps: [], ...over });
const claim = (n: number, text: string, ids: string[]): Line => ({ type: "piece", n, piece: { type: "claim", text, from: ids }, marks: ids.map((id) => ({ id, in: "text", words: "يجوز" })), items: [fatwa].filter((i) => ids.includes(i.id)) } as Line);
const done = { type: "done", first: 1, ms: 2, weighed: 1, turnedBack: 0, care: false } as Line;

/** A server that answers with these pieces of text, cut anywhere. */
const server = (parts: string[], init: ResponseInit = {}): typeof fetch => (async () => new Response(new ReadableStream({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }), init)) as unknown as typeof fetch;
const run = async (fetcher: typeof fetch, signal?: AbortSignal) => { const lines: Line[] = []; let code: string | null = null; try { await askAthar([{ role: "user", text: "سؤال" }], { fetcher, signal, on: (l) => lines.push(l) }); } catch (e) { code = e instanceof AskError ? e.code : `other: ${(e as Error).name}`; } return { lines, code }; };

describe("asking the server", () => {
  it("reads each line whole, wherever the network cut it", async () => {
    const whole = [claim(1, "أجازته دار الإفتاء.", ["dar:13051"]), done].map((l) => JSON.stringify(l)).join("\n"), bytes = new TextEncoder().encode(whole);
    // Cut in the middle of an Arabic letter and in the middle of a line; the last line has no end of its own.
    const fetcher = (async () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } }))) as unknown as typeof fetch;
    const { lines, code } = await run(fetcher);
    expect(code).toBeNull();
    expect(lines.map((l) => l.type)).toEqual(["piece", "done"]);
    expect((lines[0] as { piece: Piece }).piece.text).toBe("أجازته دار الإفتاء.");
  });
  it("sends the talk, what this app can do, and nothing else about the person but what they let go", async () => {
    const sent: RequestInit[] = [], fetcher = (async (_: string, init: RequestInit) => { sent.push(init); return new Response(`${JSON.stringify(done)}\n`); }) as unknown as typeof fetch;
    await askAthar([{ role: "user", text: "سؤال" }], { on: () => undefined, fetcher });
    const about = { can: Object.keys(ACTIONS), has: Object.keys(RECORDS) };
    expect(JSON.parse(sent[0]!.body as string)).toEqual({ messages: [{ role: "user", text: "سؤال" }], phone: about });
    await askAthar([{ role: "user", text: "سؤال" }], { on: () => undefined, fetcher, beside: { day: { khatma: "ختمتي…" }, refused: ["qadaa"], notes: ["أنا شافعي"] } });
    expect(JSON.parse(sent[1]!.body as string).phone).toEqual({ ...about, day: { khatma: "ختمتي…" }, refused: ["qadaa"], notes: ["أنا شافعي"] });
    expect(Object.keys(sent[0]!.headers as object).map((h) => h.toLowerCase()).sort().filter((h) => h !== "apikey")).toEqual(["authorization", "content-type"]);
  });
  it("tells each trouble by its name, and has words for it", async () => {
    expect((await run(server([JSON.stringify({ code: "full" })], { status: 429 }))).code).toBe("full");
    expect((await run(server(["<html>"], { status: 502 }))).code).toBe("failed");
    // Before its server is online there is no such address: it is on trial, and nothing broke.
    expect((await run(server([JSON.stringify({ code: "NOT_FOUND", message: "Requested function was not found" })], { status: 404 }))).code).toBe("trial");
    expect((await run(server([JSON.stringify({ code: "something new" })], { status: 400 }))).code).toBe("failed");
    expect((await run(server([`${JSON.stringify({ type: "error", code: "failed" })}\n`]))).code).toBe("failed");
    // Lines came, and then the connection closed without the last word.
    expect(await run(server([`${JSON.stringify(claim(1, "نص", []))}\n`]))).toMatchObject({ code: "broken", lines: [{ type: "piece" }] });
    expect((await run((async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch)).code).toBe("unreached");
    for (const t of Object.values(TROUBLE)) expect(t.title.length * t.text.length).toBeGreaterThan(0);
  });
  it("asks no network at all when the phone has none", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false), fetcher = vi.fn();
    expect((await run(fetcher as unknown as typeof fetch)).code).toBe("offline");
    expect(fetcher).not.toHaveBeenCalled();
    online.mockRestore();
  });
  it("does not wait forever on a connection that died, and is patient with a server that only thinks", async () => {
    vi.useFakeTimers();
    try {
      let to: ReadableStreamDefaultController<Uint8Array>; const say = (l: object) => to.enqueue(new TextEncoder().encode(`${JSON.stringify(l)}\n`));
      const asking = run((async () => new Response(new ReadableStream({ start(c) { to = c; } }))) as unknown as typeof fetch);
      for (let i = 0; i < 9; i++) { await vi.advanceTimersByTimeAsync(10_000); say({ type: "still" }); }
      say(claim(1, "نص", []));
      let over = false; void asking.then(() => { over = true; });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(over).toBe(false);
      await vi.advanceTimersByTimeAsync(6_000);
      expect(await asking).toMatchObject({ code: "broken" });
      const never = run((() => new Promise(() => undefined)) as unknown as typeof fetch);
      await vi.advanceTimersByTimeAsync(36_000);
      expect((await never).code).toBe("broken");
    } finally { vi.useRealTimers(); }
  });
  it("leaves a stopped question as stopped, not as a fault", async () => {
    const gone = new AbortController(), { code } = await run((async () => { gone.abort(); throw new DOMException("stopped", "AbortError"); }) as unknown as typeof fetch, gone.signal);
    expect(code).toBe("other: AbortError");
  });
});

describe("an answer as it grows", () => {
  it("stands in the order it is meant to be read, whenever each piece arrives", () => {
    let t = asked();
    for (const l of [claim(3, "ثالثة", []), claim(1, "أولى", ["dar:13051"]), { type: "refused", n: 2, piece: { type: "claim", text: "ثانية" }, why: "", by: "code", time: 1 } as Line, claim(3, "ثالثة، مصحّحة", []), done]) t = grow(t, l);
    expect(t.shown.map((s) => s.piece.text)).toEqual(["أولى", "ثالثة، مصحّحة"]);
    expect(Object.keys(t.items)).toEqual(["dar:13051"]);
    expect(t).toMatchObject({ state: "done", weighed: 1, turnedBack: 0 });
  });
  it("comes from the shelves when Athar can't answer, and says who is speaking", async () => {
    shelf.lookUp.mockResolvedValueOnce({ pieces: [{ type: "verse", id: "2:183" }], items: [verse], titles: [{ id: "dar:1", title: "حكم الصيام", url: "https://www.dar-alifta.org/ar/fatwa/details/1/" }], words: "" });
    expect(await fromTheShelves(asked({ steps: [{ tool: "search_books", about: "", found: [] }] as Turn["steps"] }), "full")).toMatchObject({ by: "librarian", state: "done", trouble: "full", steps: [], shown: [{ n: 1, piece: { id: "2:183" }, marks: [] }], titles: [{ title: "حكم الصيام" }] });
    shelf.lookUp.mockRejectedValueOnce(new Error("no books"));
    expect((await fromTheShelves(asked(), "offline")).state).toBe("failed");
  });
  it("tells how to say a request that only Athar could have taken, and looks for no texts", async () => {
    shelf.lookUp.mockClear();
    const t = await fromTheShelves(asked({ question: "ذكرني آخر الشهر أدفع الإيجار" }), "unreached");
    expect(t).toMatchObject({ by: "librarian", state: "done", request: true, trouble: "unreached" }); expect(t.shown[0]!.piece.text).toMatch(/هكذا: «ذكّرني بموعد الطبيب يوم/); expect(t.titles).toBeUndefined();
    expect(shelf.lookUp).not.toHaveBeenCalled();
  });
  it("never answers a person in danger with a search", async () => {
    shelf.lookUp.mockClear();
    const t = await fromTheShelves(asked({ question: "نفسي أنام ومصحاش تاني" }), "offline");
    expect(t).toMatchObject({ care: true, state: "done" });
    expect(t.shown[0]!.piece.text).toMatch(/الطوارئ/);
    expect(t.titles).toBeUndefined();
    expect(shelf.lookUp).not.toHaveBeenCalled();
  });
});

describe("what the server is told of the talk", () => {
  it("is what was asked and what Athar said, without the texts, and without what the librarian brought", () => {
    const said = grow(asked(), claim(1, "أجازته دار الإفتاء.", ["dar:13051"])), list = asSaid([said, asked({ by: "librarian", question: "سؤال آخر", shown: said.shown }), asked({ question: "بلا جواب" })], "وبعدين؟");
    expect(list).toEqual([{ role: "user", text: said.question }, { role: "athar", pieces: [{ type: "claim", text: "أجازته دار الإفتاء.", from: ["dar:13051"] }] }, { role: "user", text: "وبعدين؟" }]);
    expect(JSON.stringify(list)).not.toContain("يجوز إخراجها نقودًا");
    expect(asSaid(Array.from({ length: 30 }, () => said), "الأخير").length).toBe(15);
    // What the phone did is told in its own words; a card of the person's day is only named.
    const deed = { id: "d", order: { action: "play_surah" as const, args: { surah: 19 } }, at: 1, state: "done" as const, says: "سورة مريم بصوت العفاسي", n: 1 }, card = { record: "prayers" as const, title: "صلواتك في آخر ٧ أيام", rows: [["سُجّل منها", "٢٠ من ٢٣"]] as Array<[string, string]>, line: "سُجّل منها ٢٠ من ٢٣", to: "/", more: "" };
    const phone = asSaid([asked({ by: "phone", deeds: [deed, { ...deed, id: "x", state: "undone", says: "أُلغي" }], cards: [card] })], "ثم؟");
    expect(phone[1]).toEqual({ role: "athar", pieces: [], did: ["سورة مريم بصوت العفاسي", "عُرض على الهاتف وحده: صلواتك في آخر ٧ أيام"] });
    expect(JSON.stringify(phone)).not.toContain("٢٣");
  });
});

describe("past talks", () => {
  const talk = (id: string, over: Partial<Talk> = {}): Talk => ({ id, title: id, turns: [asked({ state: "done" })], createdAt: 1, updatedAt: 1, ...over });
  beforeEach(async () => { setAccountStorageOwner("local"); await clearTalks(); });
  afterEach(() => setAccountStorageOwner("local"));
  it("are listed by their time, the kept ones first, and can be removed", async () => {
    for (const t of [talk("a", { updatedAt: 1, pinned: true }), talk("b", { updatedAt: 2 }), talk("c", { updatedAt: 3 })]) await saveTalk(t);
    expect((await listTalks()).map((t) => t.id)).toEqual(["a", "c", "b"]);
    await deleteTalk("c");
    expect((await listTalks()).map((t) => t.id)).toEqual(["a", "b"]);
  });
  it("show an answer that was cut by closing the app as stopped, not as still being written", async () => {
    await saveTalk(talk("cut", { turns: [asked()] }));
    expect((await getTalk("cut"))!.turns[0]!.state).toBe("stopped");
  });
  it("are each account's own, and a guest's come along only when copied", async () => {
    const owner = "user:athar2-test" as const;
    await saveTalk(talk("mine", { updatedAt: 5, title: "الأحدث" }));
    setAccountStorageOwner(owner);
    await clearTalks();
    expect(await listTalks()).toEqual([]);
    await saveTalk(talk("mine", { updatedAt: 2, title: "الأقدم" }));
    await saveTalk(talk("theirs", { updatedAt: 3 }));
    await copyTalksBetweenOwners("local", owner);
    expect((await listTalks()).map((t) => t.title)).toEqual(["الأحدث", "theirs"]);
    expect((await listTalks("local")).length).toBe(1);
  });
  it("take their name from the first question", () => {
    expect(titleOf("  ما حكم\nالوتر؟ ")).toBe("ما حكم الوتر؟");
    expect(titleOf("كلمة ".repeat(40)).length).toBeLessThanOrEqual(60);
  });
});

describe("leave to ask", () => {
  it("is each account's own, and can be taken back", () => {
    setAccountStorageOwner("local"); withdrawAsking();
    expect(mayAsk()).toBe(false);
    allowAsking();
    expect(mayAsk()).toBe(true);
    setAccountStorageOwner("user:another");
    expect(mayAsk()).toBe(false);
    setAccountStorageOwner("local"); withdrawAsking();
    expect(mayAsk()).toBe(false);
  });
});

describe("reading an answer", () => {
  it("in plain words carries its sources with it", () => {
    let t = asked({ items: { [verse.id]: verse } });
    t = grow(t, claim(1, "أجازته دار الإفتاء.", ["dar:13051"]));
    t = { ...t, shown: [...t.shown, { n: 2, piece: { type: "verse", id: "2:183" } as Piece, marks: [] }] };
    const text = asText(t, { links: true });
    expect(text).toContain("أجازته دار الإفتاء. (دار الإفتاء المصرية، فتوى رقم ٢١١٨: حكم إخراج زكاة الفطر نقودًا)");
    expect(text).toContain("﴿كُتِبَ عَلَيْكُمُ ٱلصِّيَامُ﴾ [البقرة، الآية ١٨٣]");
    expect(text).toContain("https://www.dar-alifta.org/ar/fatwa/details/13051/");
    expect(asText(t)).not.toContain("https://");
  });
  it("opens an ayah and a hadith in the app, and a fatwa on its own page", () => {
    expect(placeOf(verse)).toEqual({ app: "/quran/read/2?a=183" });
    expect(placeOf({ kind: "hadith", book: "muslim", number: "2956" } as Item)).toEqual({ app: "/hadith/muslim?ref=2956" });
    expect(placeOf(fatwa)).toMatchObject({ web: "https://www.dar-alifta.org/ar/fatwa/details/13051/" });
    expect(placeOf({ kind: "sum" } as Item)).toBeNull();
  });
  it("writes a sum in Arabic numbers, and never an amount due where none is", () => {
    const rows = rowsOf({ what: "zakat", kind: "money", amount: 200_000, counted: 200_000, rate_percent: 2.5, reaches_nisab: false, due: 0, due_if_it_reaches: 5000, nisab: 464_000, nisab_rule: "قيمة 85 جرامًا", price_note: "سعر تقريبي" } as unknown as Sum), flat = rows.map((r) => r.join(" ")).join("\n");
    expect(flat).toContain("المال ٢٠٠٬٠٠٠");
    expect(flat).toContain("المقدار ٢٫٥٪");
    expect(flat).toContain("لا زكاة فيه");
    expect(flat).not.toMatch(/[0-9]|٥٬٠٠٠/);
  });
  it("has a name for every way of looking", () => {
    for (const tool of TOOLS.filter((t) => t.name !== "reply")) expect(stepName({ tool: tool.name, about: "", found: [] } as never), tool.name).not.toBe("بحث");
  });
});

describe("the app before «اسأل أثر» is opened", () => {
  it("loads nothing of its mind: the leave and where the talks and the kept answers lie, and no more", () => {
    // What the rest of the app names, followed through everything it needs, types aside.
    const at = (from: string, spec: string): string | null => { const base = spec.startsWith("@/") ? path.join("src", spec.slice(2)) : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null; return base === null ? null : [`${base}.ts`, `${base}.tsx`, base].find((f) => fs.existsSync(f) && fs.statSync(f).isFile())?.replaceAll("\\", "/") ?? null; };
    const needs = (f: string) => [...fs.readFileSync(f, "utf8").matchAll(/^import (?!type )([^;]*?) from "([^"]+)";/gm)].filter((m) => !/^\{\s*(?:type [^,}]+,?\s*)+\}$/.test(m[1]!)).flatMap((m) => at(f, m[2]!) ?? []), seen = new Set<string>();
    const outside = fs.readdirSync("src", { recursive: true, encoding: "utf8" }).map((f) => `src/${f.replaceAll("\\", "/")}`).filter((f) => /\.tsx?$/.test(f) && !f.startsWith("src/athar2/"));
    const follow = (f: string) => { if (seen.has(f)) return; seen.add(f); for (const n of needs(f)) if (/athar2\//.test(n)) follow(n); };
    for (const f of outside) for (const n of needs(f)) if (/athar2\//.test(n)) follow(n);
    expect([...seen].sort()).toEqual(["src/athar2/arrived.ts", "src/athar2/consent.ts", "src/athar2/keeps.ts", "src/athar2/talks.ts"]);
  });
});
