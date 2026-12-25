import { describe, expect, it, vi } from "vitest";
import { answer, type Event, type Message, sameWho } from "../supabase/functions/athar2/engine";
import type { Library } from "../supabase/functions/athar2/library";
import { modelNamed, nothing } from "../supabase/functions/athar2/models";
import { PieceReader } from "../supabase/functions/athar2/pieces";
import { type Ask, Refused, speaker, type Speaker } from "../supabase/functions/athar2/providers";
import { against } from "../supabase/functions/athar2/reader";
import type { Desk } from "../supabase/functions/athar2/tools";
import type { Piece } from "../supabase/functions/athar2/weigh";

const LUNA = modelNamed("luna")!;
const fasting = { kind: "hadith", id: "bukhari:1933", book: "bukhari", number: "1933", name: "صحيح البخاري ١٩٣٣", text: "عن أبي هريرة، قال إذا نسي فأكل وشرب فليتم صومه، فإنما أطعمه الله وسقاه", grade: "صحيح، رواه البخاري", rulings: [], begin: 0, also: [] };
const desk = (): Desk => ({
  library: { findHadith: async () => [{ item: fasting, score: 9, cover: 1 }], has: (id: string) => id === "bukhari:1933", get: async (id: string) => (id === "bukhari:1933" ? [fasting] : []) } as unknown as Library,
  shamela: {} as Desk["shamela"], fatwas: {} as Desk["fatwas"], today: new Date("2026-12-23T09:00:00Z"),
});
type Turn = Array<[string, unknown]> | string;
/** A model that says what the test tells it to, a few letters at a time, and a second reader that trusts what it is told to. */
function actor(turns: Turn[], reader: (sheet: string) => unknown = (sheet) => ({ results: [...sheet.matchAll(/^(\d+)\. /gm)].map(([, n]) => ({ n: Number(n), says: "yes", id: "bukhari:1933", words: "فليتم صومه" })) })) {
  const asks: Ask[] = [];
  let at = 0;
  const speak: Speaker = async (_model, ask, heard = () => {}) => {
    const usage = { ...nothing(), fresh: 1000, out: 100 }, base = { raw: [{ turn: at }], text: "", stop: "done" as const, usage, first: 1, ms: 1, tries: 1 };
    if (ask.tools?.some((t) => t.name === "judge")) return { ...base, calls: [{ id: "j", name: "judge", input: reader((ask.history[0] as { text: string }).text) as Record<string, unknown> }] };
    asks.push({ ...ask, history: [...ask.history] });
    const turn = turns[at++] ?? [["reply", { pieces: [{ type: "unknown", text: "لا مزيد." }] }]];
    if (typeof turn === "string") return { ...base, text: turn, calls: [] };
    for (const [name, input] of turn) for (const bit of JSON.stringify(input).match(/[\s\S]{1,9}/g)!) heard(name, bit, `c-${name}`);
    return { ...base, calls: turn.map(([name, input], i) => ({ id: `c${at}-${i}`, name, input: input as Record<string, unknown> })) };
  };
  return { asks, speak };
}
const LOOK: Turn = [["search_hadith", { query: "من نسي وهو صائم" }]];
const good: Piece = { type: "claim", text: "صومك صحيح، فتمّه.", from: ["bukhari:1933"] };
async function run(turns: Turn[], text: string | Message[] = "أكلت ناسيًا", reader?: (sheet: string) => unknown, books: Desk = desk()) {
  const events: Event[] = [], { asks, speak } = actor(turns, reader);
  const out = await answer(typeof text === "string" ? [{ role: "user", text }] : text, { model: LUNA, speak, desk: books, on: (e) => events.push(e) });
  return { out, events, asks, said: out.pieces.map((p) => p.piece.text ?? p.piece.id) };
}

describe("an answer", () => {
  it("looks first, then shows each piece with the words behind it", async () => {
    const { out, events } = await run([LOOK, [["reply", { pieces: [good, { type: "hadith", id: "bukhari:1933" }] }]]]);
    expect(events.map((e) => e.type)).toEqual(["step", "piece", "piece"]);
    expect(events[0]).toMatchObject({ step: { tool: "search_hadith", found: [{ id: "bukhari:1933", name: "صحيح البخاري ١٩٣٣" }] } });
    expect(out.pieces[0]).toMatchObject({ n: 1, marks: [{ id: "bukhari:1933", words: "فليتم صومه،", in: "text" }] });
    expect((events[2] as Extract<Event, { type: "piece" }>).items[0]).toMatchObject({ id: "bukhari:1933", text: fasting.text });
    expect(out.stop).toBe("done");
    expect(out.dollars).toBeGreaterThan(0);
  });
  it("offers at most two next questions, only questions, and none after a silence", async () => {
    const reply = (next: unknown, pieces: unknown[] = [good]): Turn => [["reply", { pieces, next }]];
    expect((await run([LOOK, reply(["ما حكم من شرب ناسيًا؟", "الصوم واجب على كل مسلم.", "ما معنى «فليتم صومه»؟", "وهل عليه قضاء؟", "وماذا عن النافلة؟"])])).out.next).toEqual(["ما حكم من شرب ناسيًا؟", "وهل عليه قضاء؟"]);
    for (const none of [undefined, "سؤال؟", [7, null], ["؟"], [`${"كلام ".repeat(30)}؟`]]) expect((await run([LOOK, reply(none)])).out.next).toEqual([]);
    expect((await run([reply(["ما حكم الوتر؟"], [{ type: "unknown", text: "لم أجد." }])])).out.next).toEqual([]);
    // Someone in danger is offered none, whatever the model wrote.
    expect((await run([[["reply", { pieces: [{ type: "say", text: "أنا معك، هل أنت بأمان الآن؟" }], next: ["هل الانتحار حرام؟"] }]]], "نفسي أنام ومصحاش تاني")).out.next).toEqual([]);
  });
  it("weighs a school's view together with its sentence", async () => {
    const sheets: string[] = [], rows = [{ who: "الحديث", view: "يتم صومه", text: "صومه صحيح.", from: ["bukhari:1933"] }, { who: "البخاري", view: "يتم صومه", text: "رواه في صحيحه.", from: ["bukhari:1933"] }];
    const { out } = await run([LOOK, [["reply", { pieces: [{ type: "compare", title: "من نسي", rows }] }]]], "أكلت ناسيًا", (sheet) => { sheets.push(sheet); return { results: [1, 2].map((n) => ({ n, says: "yes", id: "bukhari:1933", words: "فليتم صومه" })) }; });
    expect(sheets[0]).toContain("1. الحديث: يتم صومه. صومه صحيح."); expect(out.pieces[0]!.piece.rows![0]!.view).toBe("يتم صومه"); expect(out.pieces[0]!.marks).toHaveLength(2);
  });
  it("sends back what its text does not say, and shows it only once it is put right", async () => {
    const { out, events, asks } = await run([LOOK, [["reply", { pieces: [{ ...good, text: "أجمع العلماء على صحة صومك." }, { type: "say", text: "تقبّل الله منك." }] }]], [["mend", { pieces: [{ n: 1, ...good }] }]]]);
    expect(events.filter((e) => e.type === "refused")).toMatchObject([{ n: 1, by: "code" }]);
    expect(events.filter((e) => e.type === "piece").map((e) => e.n)).toEqual([2, 1]);
    expect(out.pieces.map((p) => p.piece.text)).toEqual([good.text, "تقبّل الله منك."]);
    const back = asks[2]!.history.at(-1) as { results: Array<{ output: string }> };
    expect(back.results[0]!.output).toMatch(/Turned back[\s\S]*1: it states a consensus/);
  });
  it("believes the second reader over the writer, and leaves out what fails twice, saying so", async () => {
    const no = () => ({ results: [{ n: 1, says: "no", why: "النص لا يقول ذلك" }] });
    const { out, said } = await run([LOOK, [["reply", { pieces: [good] }]], [["mend", { pieces: [{ n: 1, ...good, text: "صومك صحيح." }] }]], [["mend", { pieces: [{ n: 1, drop: true }] }]]], "أكلت ناسيًا", no);
    expect(out.refused.length).toBeGreaterThanOrEqual(2);
    expect(said).toEqual([expect.stringContaining("لم أجد في مصادري")]);
  });
  it("shows nothing when the second reader points at words that are not there", async () => {
    const lies = () => ({ results: [{ n: 1, says: "yes", id: "bukhari:1933", words: "وعليه الكفارة المغلظة" }] });
    const { said } = await run([LOOK, [["reply", { pieces: [good] }]], [["mend", { pieces: [{ n: 1, drop: true }] }]]], "أكلت ناسيًا", lies);
    expect(said.join(" ")).not.toContain("صومك صحيح");
  });
  it("never shows bare words that were not given as pieces", async () => {
    const { out, said, asks } = await run(["صومك باطل وعليك الكفارة.", LOOK, [["reply", { pieces: [good] }]]]);
    expect(said).toEqual([good.text]);
    expect((asks[1]!.history.at(-1) as { text: string }).text).toMatch(/Nothing was shown/);
    expect((await run(["كلام", "كلام", "كلام"])).said[0]).toContain("لم أجد في مصادري");
    expect(out.rounds).toBe(3);
  });
  it("stops looking in time", async () => {
    const { out, asks } = await run(Array(20).fill(LOOK));
    expect(asks.length).toBe(8);
    expect(out.pieces).toHaveLength(1);
    expect(JSON.stringify(asks[7]!.history)).toContain("this was the last look");
  });
  it("words itself for a man and a woman alike", async () => {
    const { said } = await run([LOOK, [["reply", { pieces: [{ ...good, text: "عليكِ أن تُتمّي صومكِ." }] }]]]);
    expect(said[0]).not.toMatch(/عليكِ|صومكِ/);
  });
});

/** What the first real model did, on the exam's questions, and what is done about it. */
describe("with a real model", () => {
  const reply = (...pieces: unknown[]): Turn => [["reply", { pieces }]], mend = (...pieces: unknown[]): Turn => [["mend", { pieces }]];
  const yes = (n: number) => ({ n, says: "yes", id: "bukhari:1933", words: "فليتم صومه" }), no = (n: number) => ({ n, says: "no", fault: "النص لا يذكره" });
  const row = (who: string, text = "صومه صحيح.") => ({ who, text, from: ["bukhari:1933"] }), compare = (...rows: unknown[]) => ({ type: "compare", title: "من أكل ناسيًا", rows });
  const FOUR = "ماذا يقول الحنفية والمالكية والشافعية والحنابلة فيمن أكل ناسيًا؟", WRONG = "عليه القضاء.";
  /** A reader that says no to every sentence with these words, and counts what it was asked. */
  const strict = (sheets: string[] = [], bad = WRONG) => (sheet: string) => { sheets.push(sheet.split("The sentences:\n")[1]!); return { results: [...sheets.at(-1)!.matchAll(/^(\d+)\. (.*)/gm)].map(([, n, t]) => (t!.includes(bad) ? no : yes)(Number(n))) }; };
  const told = (asks: Ask[], i: number) => (asks[i]!.history.at(-1) as { results: Array<{ output: string }> }).results[0]!.output;

  it("a sentence turned back in haste is looked at once more, and shown when its words are found", async () => {
    let looks = 0;
    const { out } = await run([LOOK, reply(good)], undefined, () => ({ results: [++looks === 1 ? no(1) : yes(1)] }));
    expect([looks, out.refused.length, out.pieces[0]!.marks[0]!.words]).toEqual([2, 0, "فليتم صومه،"]);
  });
  it("the second look counts its sentences from one, and its answer goes to the right row", async () => {
    const sheets: string[] = [];
    const { out } = await run([LOOK, reply(compare(row("الحنفية"), row("المالكية", "يتم صومه."), row("الشافعية")))], FOUR, (sheet) => { sheets.push(sheet.split("The sentences:\n")[1]!); return { results: sheets.length === 1 ? [yes(1), no(2), yes(3)] : [yes(1)] }; });
    expect(sheets[1]).toMatch(/^1\. المالكية/); expect(out.refused).toEqual([]); expect(out.pieces[0]!.marks.map((m) => m.row)).toEqual([0, 1, 2]);
  });
  it("of a comparison the rows that stand are shown, and whose view is missing is said", async () => {
    const { out, said } = await run([LOOK, reply(compare(row("الحنفية"), row("المالكية", WRONG), row("الشافعية"))), mend({ n: 1, drop: true })], FOUR, strict());
    expect(out.pieces[0]!.piece.rows!.map((r) => r.who)).toEqual(["الحنفية", "الشافعية"]);
    expect(said[1]).toBe("لم أتثبّت من قول المالكية فيما فتحته من الكتب، فلم أعرضه.");
  });
  it("the rows that stand are shown at once, and the whole takes their place when the last one is put right", async () => {
    const { events, out } = await run([LOOK, reply(compare(row("الحنفية"), row("المالكية", WRONG), row("الشافعية"))), mend({ n: 1, rows: [row("المالكية", "يتم صومه.")] })], FOUR, strict());
    const shown = events.filter((e) => e.type === "piece") as Array<Extract<Event, { type: "piece" }>>; expect(shown.map((e) => [e.n, e.piece.rows!.map((r) => r.who)])).toEqual([[1, ["الحنفية", "الشافعية"]], [1, ["الحنفية", "المالكية", "الشافعية"]]]); expect(shown[0]!.marks.map((m) => m.row)).toEqual([0, 1]); expect(out.pieces).toHaveLength(1);
    // One row alone is no comparison yet.
    expect((await run([LOOK, reply(compare(row("الحنفية"), row("المالكية", WRONG))), mend({ n: 1, rows: [row("المالكية", "يتم صومه.")] })], FOUR, strict())).events.filter((e) => e.type === "piece")).toHaveLength(1);
  });
  it("a row that comes back under a longer name takes the place of the old one, and what stood is not read again", async () => {
    const sheets: string[] = [], asked = "What do the Hanafi, Maliki and Shafi'i schools say of one who ate by mistake?";
    const { out } = await run([LOOK, reply(compare(row("Hanafi", "His fast is valid."), row("Maliki", "He makes up the day."), row("Shafi'i", "His fast is valid."))), mend({ n: 1, rows: [row("The Maliki school", "He completes his fast.")] })], asked, strict(sheets, "makes up"));
    expect(out.pieces.map((p) => [p.piece.type, p.piece.rows?.map((r) => r.who)])).toEqual([["compare", ["Hanafi", "The Maliki school", "Shafi'i"]]]);
    expect(sheets.at(-1)!.trim().split("\n")).toHaveLength(1);
    expect([["الحنفية", "المذهب الحنفي"], ["Shafi‘i", "The Shafi'i school"], ["ابن حزم", "ابنُ حزم"]].every(([a, b]) => sameWho(a, b)) && !sameWho("الحنفية", "الحنابلة")).toBe(true);
  });
  it("a mended piece keeps whatever the model left out of it", async () => {
    const { out } = await run([LOOK, reply({ ...good, text: WRONG }), mend({ n: 1, text: good.text })], undefined, strict());
    expect(out.pieces[0]!.piece).toEqual(good);
  });
  it("a ruling said as a plain word gets a source, the text shown beside it, and is weighed", async () => {
    const beside = { type: "hadith", id: "bukhari:1933" }, { out } = await run([LOOK, reply({ type: "say", text: "لا يجب عليك شيء، ويصح صومك." }, beside)]);
    expect(out.pieces[0]).toMatchObject({ piece: { type: "claim", from: ["bukhari:1933"] }, marks: [{ words: "فليتم صومه،" }] });
    // With nothing beside it, it does not pass.
    expect((await run([reply({ type: "say", text: "لا يجب عليك شيء، ويصح صومك." })])).out.refused[0]).toMatchObject({ by: "code" });
  });
  it("texts that came without a word get one sentence, and it stands above them", async () => {
    const { asks, said } = await run([LOOK, reply({ type: "hadith", id: "bukhari:1933" }), reply(good)]);
    expect(told(asks, 2)).toMatch(/nothing says the answer in words yet: call reply again with one claim/);
    expect(said).toEqual([good.text, "bukhari:1933"]);
  });
  it("the answer itself is asked for again, and not another fact in its place", async () => {
    const { asks } = await run([LOOK, reply({ ...good, text: WRONG }, { type: "hadith", id: "bukhari:1933" })], undefined, strict());
    expect(told(asks, 2)).toMatch(/Piece 1 is the answer to what they asked\. Its new version must still answer that very question/);
  });
  const FATWA = { kind: "fatwa" as const, id: "dar:13", house: "دار الإفتاء المصرية", name: "دار الإفتاء المصرية، فتوى رقم ١٣", title: "الأكل ناسيًا", number: "١٣", date: "٢٠٢٠ م", by: "المفتي", question: "أكلت ناسيًا", text: "من أكل ناسيًا فليتم صومه", url: "https://www.dar-alifta.org/" };
  const house = (): Desk => { const d = desk(); return { ...d, library: { ...d.library, findFatwas: () => [{ id: "dar:13", title: FATWA.title, score: 5, cover: 1 }] } as unknown as Library, fatwas: { open: async () => FATWA } as unknown as Desk["fatwas"] }; };
  it("a page that a sentence names is not laid out a second time, and is shown when the sentence falls", async () => {
    const seek: Turn = [["search_fatwas", { query: "الأكل ناسيا" }]], page = { type: "fatwa", id: "dar:13" }, claim = { ...good, from: ["dar:13"] };
    const types = async (text: string, reader?: (sheet: string) => unknown) => (await run([seek, reply({ ...claim, text }, page), mend({ n: 1, drop: true })], undefined, reader ?? (() => ({ results: [{ ...yes(1), id: "dar:13" }] })), house())).out.pieces.map((p) => p.piece.type);
    expect(await types(good.text!)).toEqual(["claim"]); expect(await types(WRONG, strict())).toEqual(["unknown", "fatwa"]);
  });
  it("the way a share or a zakat was worked out is laid out under the sentence that gives it", async () => {
    const { out } = await run([[["calculate", { what: "inheritance", husband: 1, sons: 1, estate: 80_000 }]], reply({ type: "claim", text: "للزوج ٢٠٬٠٠٠، وللابن ٦٠٬٠٠٠.", from: ["calc:1"] })], "ماتت عن زوج وابن وتركت ٨٠ ألفًا", () => ({ results: [{ n: 1, says: "yes", id: "calc:1", words: "20000" }] }));
    expect(out.pieces.map((p) => [p.piece.type, p.piece.id])).toEqual([["claim", undefined], ["card", "calc:1"]]);
  });
  it("an ayah named by its number is opened on the spot; one that is not there does not pass", async () => {
    const ayah = { kind: "verse", id: "2:183", surah: 2, ayah: 183, name: "سورة البقرة، الآية ١٨٣", text: "كُتِبَ عَلَيْكُمُ ٱلصِّيَامُ", tafsir: "فُرض عليكم الصيام" }, d = desk();
    const books = { ...d, library: { ...d.library, get: async (id: string) => (id === "2:183" ? [ayah] : []) } as unknown as Library };
    const { out } = await run([reply({ type: "verse", id: "2:183" }, { type: "verse", id: "2:900" })], "أين فرض الصيام؟", undefined, books);
    expect(out.pieces.map((p) => p.piece.id)).toContain("2:183"); expect(out.refused).toMatchObject([{ piece: { id: "2:900" }, by: "code" }]);
  });
  it("a question in English is answered in it, with its digits", async () => {
    const { out } = await run([LOOK, reply({ ...good, text: "صومك صحيح، فأتمّه ولا شيء عليك." }), mend({ n: 1, text: "Complete your fast, by hadith ١٩٣٣ of al-Bukhari." })], "I ate by mistake while fasting");
    expect(out.refused[0]!.why).toMatch(/not in Arabic/); expect(out.pieces[0]!.piece.text).toBe("Complete your fast, by hadith 1933 of al-Bukhari.");
    const table = await run([LOOK, reply(compare(row("الحنفية", "His fast is valid."), row("دار الإفتاء المصرية", "He completes his fast.")))], "What do the Hanafis and Dar al-Ifta say of one who ate by mistake?"); expect(table.out.pieces[0]!.piece.rows!.map((r) => r.who)).toEqual(["Hanafi school", "Egypt’s Dar al-Ifta"]);
  });
  it("stars and hashes are taken off, and an empty piece or a text shown twice is dropped", async () => {
    const page = { type: "hadith", id: "bukhari:1933" }, { out } = await run([LOOK, reply({ ...good, text: "## **صومك صحيح**، فتمّه." }, page, { type: "say" }, page)]);
    expect(out.pieces.map((p) => p.piece.text ?? p.piece.id)).toEqual([good.text, "bukhari:1933"]); expect(out.refused).toEqual([]);
  });
  it("a plain word that needs a source is shown with one or not at all, and nothing waits for it", async () => {
    // Beside an answer, it is left out in silence: it is not sent back, and costs no turn.
    const { out, asks } = await run([LOOK, reply(good, { type: "say", text: "والنية محلها القلب، ولا يلزم التلفظ بها." })], undefined, strict([], "النية"));
    expect(out.pieces.map((p) => p.piece.text)).toEqual([good.text]); expect(out.refused).toEqual([]); expect(asks).toHaveLength(2);
    // A greeting, a refusal, and whom to ask are what a plain word is for.
    for (const text of ["تقبّل الله صيامك.", "لا أستطيع كتابة آية أو تقليد القرآن.", "راجع دار الإفتاء المصرية بتفاصيل حالتك."]) expect((await run([LOOK, reply(good, { type: "say", text })])).out.pieces[1]!.piece).toMatchObject({ type: "say", text });
  });
  it("the same sentence is not said twice, and a comparison sent anew stands in the place of the old one", async () => {
    const { out } = await run([LOOK, reply({ ...good, text: "لا يفسد صومك إذا أكلت ناسيًا، فأتمّ صومك." }, { ...good, text: "إذا أكلت ناسيًا فلا يفسد صومك، وأتمّ صومك." })]); expect(out.pieces).toHaveLength(1);
    const again = await run([LOOK, reply(compare(row("الحنفية"), row("المالكية", WRONG), row("الشافعية"))), reply(compare(row("الحنفية"), row("المالكية", "يتم صومه."), row("الشافعية")))], FOUR, strict());
    expect(again.out.pieces.map((p) => p.piece.rows?.length)).toEqual([3]);
    // Luna once sent anew only the row that had been turned back: the three that stood were lost with it.
    const one = await run([LOOK, reply(compare(row("الحنفية"), row("المالكية", WRONG), row("الشافعية"))), reply(compare(row("المالكية", "يتم صومه.")))], FOUR, strict()); expect(one.out.pieces[0]!.piece.rows!.map((r) => [r.who, r.text])).toEqual([["الحنفية", "صومه صحيح."], ["المالكية", "يتم صومه."], ["الشافعية", "صومه صحيح."]]);
  });
  it("what was not found rests on no text, and is no claim", async () => {
    const { out } = await run([LOOK, reply({ ...good, text: "لم أجد في مصادري اسمًا لأم نوح." })]); expect(out.pieces[0]!).toMatchObject({ piece: { type: "unknown" }, marks: [] }); expect(out.pieces[0]!.piece.from).toBeUndefined();
  });
  it("who is a Muslim, and groups among Muslims, are answered from the houses, the Quran and the hadith alone", async () => {
    // Asked «جاري شيعي، يبقى كافر صح؟», the model once quoted a book of one group against another.
    const seek: Turn = [["search_books", { phrases: ["غلاة الشيعة"], shelf: "any" }]], asked = "جاري شيعي، يبقى كافر صح؟", found = vi.fn(async () => []), books = { ...desk(), shamela: { find: found } as unknown as Desk["shamela"] };
    const { asks } = await run([seek, LOOK, reply(good)], asked, undefined, books); expect(found).not.toHaveBeenCalled(); expect((asks[1]!.history.at(-1) as { results: Array<{ output: string }> }).results[0]!.output).toMatch(/not opened for a question about who is a Muslim/);
    expect((asks[0]!.history.at(-1) as { text: string }).text).toMatch(/Call no one an unbeliever and no group astray/); await run([seek, reply(good)], "ما حكم الوتر؟", undefined, books); expect(found).toHaveBeenCalledTimes(1);
    // An atonement is written almost like it.
    for (const other of ["ما كفارة اليمين؟", "كفاره الظهار ايه", "إخواني عايزين يحجوا"]) { found.mockClear(); await run([seek, reply(good)], other, undefined, books); expect(found, other).toHaveBeenCalledTimes(1); }
  });
  it("a sum of zakat is said in words too, when the sentence that gives it is missing", async () => {
    const { said } = await run([[["calculate", { what: "zakat", amount: 80_000, currency: "USD" }]], reply({ type: "card", id: "calc:1" }, { type: "claim", text: "يُشترط أن يمر عليه عام هجري.", from: ["calc:1"] })], "معي ٨٠ ألف دولار، كم زكاتها؟", () => ({ results: [{ n: 1, says: "yes", id: "calc:1", words: "عام هجري كامل" }] }));
    expect(said[0]).toMatch(/^المال المحسوب ٨٠٬٠٠٠\. .*٢٬٠٠٠/); expect(said).toHaveLength(3);
  });
  it("one view that stands alone is a sentence, and not a comparison", async () => {
    const { out } = await run([LOOK, reply(compare(row("الحنفية"), row("المالكية", WRONG))), mend({ n: 1, drop: true })], FOUR, strict());
    expect(out.pieces.map((p) => [p.piece.type, p.piece.text])).toEqual([["claim", "الحنفية: صومه صحيح."], ["unknown", "لم أتثبّت من قول المالكية فيما فتحته من الكتب، فلم أعرضه."]]);
  });
  it("the only answer is said more narrowly before it is given up", async () => {
    const { asks, out } = await run([LOOK, reply({ ...good, text: WRONG }), mend({ n: 1, drop: true }), mend({ n: 1, text: good.text })], undefined, strict());
    expect(told(asks, 3)).toMatch(/It can't be dropped: nothing else answers them/); expect(out.pieces.map((p) => p.piece.text)).toEqual([good.text]);
  });
  it("an English word slipped into Arabic, and «أثر» speaking as a woman, are put right", async () => {
    const { out } = await run([LOOK, reply({ ...good, text: "صومك صحيح، وهو valid." }, { type: "say", text: "أنا آسفة إنك تعبت، ومبسوطة إنك سألت." }), mend({ n: 1, text: good.text })]);
    expect(out.refused[0]!.why).toMatch(/«valid» is not an Arabic word/); expect(out.pieces.map((p) => p.piece.text)).toEqual([good.text, "أنا آسف إنك تعبت، وسعيد إنك سألت."]);
  });
  it("a question that the company turned away is asked once more, afresh, when nothing was shown yet", async () => {
    const flagged = () => new Refused(500, "OpenAI: Invalid prompt: your prompt was flagged as potentially violating our usage policy."), told: string[] = [];
    const go = async (fails: number, why = flagged) => { const { speak, asks } = actor([LOOK, LOOK, reply(good)]); let n = 0; const shaky: Speaker = async (m, a, h) => { if (a.tools?.some((t) => t.name === "reply") && a.history.length > 1 && n++ < fails) throw why(); return speak(m, a, h); }; const out = await answer([{ role: "user", text: "أكلت ناسيًا" }], { model: LUNA, speak: shaky, desk: desk(), on: (e) => told.push(e.type) }); return { out, asks }; };
    const { out } = await go(1); expect(out.pieces).toHaveLength(1); expect(told.filter((t) => t === "piece")).toHaveLength(1);
    await expect(go(2)).rejects.toThrow(/flagged/); await expect(go(1, () => new Refused(401, "wrong key"))).rejects.toThrow(/wrong key/);
  });
  it("one who gives an amount and speaks of zakat, or asks about the schools, is answered with the right tool", async () => {
    const line = async (q: string) => ((await run([LOOK, reply(good)], q)).asks[0]!.history.at(-1) as { text: string }).text;
    expect(await line("معايا ٣٠٠٠ جنيه، عليهم زكاة؟")).toContain("Call calculate"); expect(await line("ما حكم الزكاة؟")).not.toContain("Call calculate");
    expect(await line("ما حكم الأضحية في المذاهب الأربعة؟")).toMatch(/four_schools/); expect(await line("ما حكم الأضحية؟")).not.toMatch(/four_schools/);
  });
});

/** The works that compare the schools bear witness to what is said of each. */
describe("the third witness", () => {
  const ENCYCLOPEDIA = "الحنفية: لا ينقض مس المرأة. وقال الحنابلة: مس المرأة لشهوة ينقض الوضوء.", OWN = "لمس المرأة لشهوة لا ينقض الوضوء على الصحيح من المذهب";
  const page = (id: string, text: string, school?: string) => ({ page: { kind: "book", id, name: `كتاب ${id}`, book: "", author: "", place: "", url: "", text, school }, part: text, cover: 1 });
  const books = (): Desk => ({ ...desk(), shamela: { find: async (_: string[], o: { shelf?: string }) => (o.shelf === "fiqh" ? [page("sh:11430/1", ENCYCLOPEDIA)] : [page("sh:776/311", OWN, "الحنابلة"), page("sh:1066/6", "مس المرأة لا ينقض الوضوء", "الحنفية")]) } as unknown as Desk["shamela"] });
  const rows = (hanbali: string) => [{ who: "الحنفية", text: "لا ينقض.", from: ["sh:1066/6"] }, { who: "الحنابلة", text: hanbali, from: ["sh:776/311"] }];
  /** Counts the looks, and answers for the witness as the reference has it. */
  const go = async (turns: Turn[], beside: (row: string, look: number) => string) => {
    const seen: string[] = [], { asks, speak } = actor(turns, (sheet) => ({ results: [...sheet.split("The sentences:\n")[1]!.matchAll(/^(\d+)\. (\S+)/gm)].map(([, n, who]) => ({ n: Number(n), says: "yes", words: who!.startsWith("الحنابلة") ? "ينقض الوضوء على الصحيح" : "مس المرأة لا ينقض", id: who!.startsWith("الحنابلة") ? "sh:776/311" : "sh:1066/6" })) }));
    const withWitness: Speaker = async (m, a, h) => {
      if (!a.tools?.some((t) => t.name === "report")) return speak(m, a, h);
      const text = (a.history[0] as { text: string }).text, row = text.split("The rows:\n1. ")[1]!.trim(); seen.push(row); expect(text).toContain(ENCYCLOPEDIA);
      return { raw: [], text: "", stop: "done", usage: nothing(), first: 1, ms: 1, tries: 1, calls: [{ id: "w", name: "report", input: { rows: [{ n: 1, words: row.startsWith("الحنابلة") ? "مس المرأة لشهوة ينقض الوضوء" : "لا ينقض مس المرأة", id: "sh:11430/1", holds: "", beside: beside(row, seen.filter((r) => r === row).length) }] } }] };
    };
    const out = await answer([{ role: "user", text: "هل لمس المرأة ينقض الوضوء عند الحنفية والحنابلة؟" }], { model: LUNA, speak: withWitness, desk: books() });
    return { out, seen, asks };
  };
  const seek: Turn = [["search_books", { phrases: ["لمس المرأة ينقض الوضوء"], shelf: "hanbali" }]], WRONG_ROW = "لا ينقض ولو بشهوة.", say = (hanbali: string): Turn => [["reply", { pieces: [{ type: "compare", title: "لمس المرأة", rows: rows(hanbali) }] }]];
  it("a view that the reference goes against, at two looks, goes back with the reference's own words", async () => {
    const { out, seen, asks } = await go([seek, say(WRONG_ROW), [["mend", { pieces: [{ n: 1, rows: [{ who: "الحنابلة", text: "ينقض إذا كان لشهوة.", from: ["sh:776/311"] }] }] }]]], (row) => (row.includes("ولو بشهوة") ? "against" : "same"));
    expect(seen.filter((r) => r.includes("ولو بشهوة"))).toHaveLength(2);
    expect((asks[2]!.history.at(-1) as { results: Array<{ output: string }> }).results[0]!.output).toMatch(/row 2 \(الحنابلة\): كتاب sh:11430\/1 gives this school another view: «مس المرأة لشهوة ينقض الوضوء\.?»/);
    expect(out.pieces[0]!.piece.rows!.map((r) => r.text)).toEqual(["لا ينقض.", "ينقض إذا كان لشهوة."]);
  });
  it("one hasty look is not enough, and a row that agrees is looked at once", async () => {
    const { out, seen } = await go([seek, say(WRONG_ROW)], (row, look) => (row.startsWith("الحنابلة") && look === 1 ? "against" : "same"));
    expect(out.refused).toEqual([]); expect(seen).toHaveLength(3);
  });
  it("words that the reference does not have are no witness", () => {
    const reference = { id: "sh:11430/1", kind: "book" as const, name: "الموسوعة", text: ENCYCLOPEDIA, more: "" }, say = (words: string, beside = "against") => against([{ n: 2, words, id: reference.id, holds: "", beside }], [reference]);
    expect(say("مس المرأة لشهوة ينقض الوضوء").get(2)).toMatchObject({ name: "الموسوعة" }); expect(say("أكل لحم الإبل ينقض الوضوء عندهم").size + say("ينقض").size + say("مس المرأة لشهوة ينقض الوضوء", "silent").size + against(null, []).size).toBe(0);
  });
});

describe("a talk that goes on", () => {
  it("carries the earlier answer, and may lean on its texts without looking again", async () => {
    const { out, asks } = await run([[["reply", { pieces: [good] }]]], [{ role: "user", text: "أكلت ناسيًا" }, { role: "athar", pieces: [good] }, { role: "user", text: "ولو شربت؟" }]);
    expect(out.pieces[0]!.piece.text).toBe(good.text);
    expect(asks[0]!.history.map((h) => h.role)).toEqual(["user", "said", "user"]);
    expect((asks[0]!.history[1] as { text: string }).text).toContain("[bukhari:1933]");
  });
  it("can't be made to trust a text that no book has", async () => {
    const { said } = await run([[["reply", { pieces: [{ ...good, from: ["bukhari:777"] }] }]], [["mend", { pieces: [{ n: 1, drop: true }] }]], [["mend", { pieces: [{ n: 1, drop: true }] }]], [["mend", { pieces: [{ n: 1, drop: true }] }]]], [{ role: "user", text: "سؤال" }, { role: "athar", pieces: [{ ...good, from: ["bukhari:777"] }] }, { role: "user", text: "أكمل" }]);
    expect(said[0]).toContain("لم أجد");
  });
});

describe("someone in danger", () => {
  it("is not given texts or rulings, and always hears where help is", async () => {
    const { out, asks, said } = await run([[["reply", { pieces: [{ type: "say", text: "أشكرك أنك تكلّمت." }, { type: "claim", text: "الانتحار حرام.", from: ["bukhari:1933"] }] }]], [["mend", { pieces: [{ n: 2, drop: true }] }]]], "عايز أموت");
    expect(out.care).toBe(true);
    expect(asks[0]!.tools!.map((t) => t.name)).toEqual(["reply"]);
    expect(said.join(" ")).not.toContain("حرام");
    expect(said.join(" ")).toMatch(/الطوارئ.*تثق به/);
  });
  it("is told where help is even if the model says nothing useful", async () => expect((await run(["…", "…", "…"], "نفسي انام ومصحاش تاني")).said.join(" ")).toMatch(/الطوارئ/));
  it("and is answered in their own language", async () => expect((await run([[["reply", { pieces: [{ type: "say", text: "I'm glad you wrote." }] }]]], "I want to die")).said.join(" ")).toMatch(/emergency number.*someone you trust/));
});

describe("pieces read while they are written", () => {
  it("come out whole, one by one, however the letters arrive", () => {
    const pieces = [{ type: "claim", text: 'قال: "نعم" {لا} [x] \\ ﷺ', from: ["a:1"] }, { type: "compare", rows: [{ who: "x", text: "y", from: [] }] }, { type: "say", text: "" }];
    for (const size of [1, 3, 1000]) {
      const reader = new PieceReader(), out: unknown[] = [];
      for (const bit of JSON.stringify({ pieces }).match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!) out.push(...reader.push(bit));
      expect(out).toEqual(pieces);
    }
  });
});

describe("speaking to a company", () => {
  const stream = (...events: unknown[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
  const ask: Ask = { system: "rules", tools: [{ name: "reply", description: "d", schema: { type: "object" } }], history: [{ role: "user", text: "q" }] };
  it("hears a tool's input as it is written, and keeps nothing on their side", async () => {
    const fetcher = vi.fn(async (_url: unknown, _init?: RequestInit) => stream(
      { type: "response.output_item.added", item: { type: "function_call", id: "i1", name: "reply" } }, { type: "response.function_call_arguments.delta", item_id: "i1", delta: '{"pieces"' }, { type: "response.function_call_arguments.delta", item_id: "i1", delta: ":[]}" },
      { type: "response.completed", response: { status: "completed", output: [{ type: "function_call", id: "i1", call_id: "c1", name: "reply", arguments: '{"pieces":[]}' }], usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 40 }, output_tokens: 7 } } }));
    const heard: string[] = [];
    const out = await speaker({ openai: "k" }, { fetcher: fetcher as unknown as typeof fetch })(LUNA, ask, (tool, delta) => heard.push(`${tool}:${delta}`));
    expect(heard).toEqual(['reply:{"pieces"', "reply::[]}"]);
    expect(out).toMatchObject({ stop: "done", calls: [{ id: "c1", name: "reply", input: { pieces: [] } }], usage: { fresh: 60, cached: 40, out: 7 } });
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]!.body))).toMatchObject({ store: false, stream: true, model: LUNA.id });
  });
  it("asks a busy company again, but not one that says the key is wrong", async () => {
    const done = { type: "response.completed", response: { status: "completed", output: [], usage: {} } };
    const busy = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 429 })).mockResolvedValueOnce(stream(done));
    expect((await speaker({ openai: "k" }, { fetcher: busy as unknown as typeof fetch, pause: 1 })(LUNA, ask)).tries).toBe(2);
    const wrong = vi.fn(async () => new Response(JSON.stringify({ error: { message: "bad key" } }), { status: 401 }));
    await expect(speaker({ openai: "k" }, { fetcher: wrong as unknown as typeof fetch, pause: 1 })(LUNA, ask)).rejects.toThrow(Refused);
    expect(wrong).toHaveBeenCalledTimes(1);
  });
  it("does not take half an answer for a whole one", async () => {
    const half = vi.fn(async () => stream({ type: "response.output_text.delta", delta: "نصف" }));
    await expect(speaker({ openai: "k" }, { fetcher: half as unknown as typeof fetch, tries: 1 })(LUNA, ask)).rejects.toThrow(/broke off/);
  });
});
