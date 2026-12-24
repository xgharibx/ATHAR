/** What Athar finds when it looks: with the app's own books, and stand-ins for the two services outside. */
import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { Fatwa } from "../supabase/functions/athar2/fatwas";
import { Library } from "../supabase/functions/athar2/library";
import { type Desk, Looker } from "../supabase/functions/athar2/tools";

let books: Library;
beforeAll(async () => { books = await Library.open(async (name) => new Uint8Array(fs.readFileSync(`public/data/${name}`))); await books.findHadith("إنما الأعمال بالنيات", 1); }, 60_000);
const page = (id: string, text: string) => ({ page: { kind: "book" as const, id, name: "كتاب", author: "مؤلفه", school: "", text, previous: null, next: null }, part: text });
/** `grades`: the pages that the books of grading would give back. */
function looker(grades: Array<ReturnType<typeof page>> = []) {
  const opened: string[] = [];
  const desk = {
    library: books, today: new Date("2026-12-24T09:00:00Z"), shamela: { find: async () => grades },
    fatwas: { open: async (id: string): Promise<Fatwa> => { opened.push(id); return { kind: "fatwa", id, house: "دار الإفتاء المصرية", name: `فتوى ${id}`, title: "", number: "١", date: "", by: "", question: "", text: "الجواب", url: "" }; } },
  } as unknown as Desk;
  return { look: new Looker(desk), opened };
}

describe("a saying that is asked about", () => {
  it("is shown first from al-Bukhari or Muslim, when they have the same hadith", async () => {
    const { output } = await looker().look.run("check_text", { text: "الدين النصيحة" });
    expect(output).toMatch(/In the Quran and the nine books of hadith:\n(?:the same hadith in the two Sahihs: )?[^[]*\[(?:muslim|bukhari):/);
  });
  it("and a book whose very name grades it says so beside each of its pages", async () => {
    const { look } = looker([page("sh:1663/5717", "من قرأ سورة الواقعة كل ليلة لم تصبه فاقة"), page("sh:10757/2", "الدين النصيحة"), page("sh:99/1", "كلام آخر")]), { output } = await look.run("check_text", { text: "من قرأ سورة الواقعة كل ليلة لم تصبه فاقة" });
    expect(output).toMatch(/sh:1663\/5717[^\n]*ضعيف عنده/); expect(output).toMatch(/sh:10757\/2[^\n]*صحيح عنده/); expect(output).not.toMatch(/sh:99\/1[^\n]*عنده/);
    expect([look.opened.get("sh:1663/5717")!.more, look.opened.get("sh:99/1")!.more].map((m) => m.includes("ضعيف الجامع"))).toEqual([true, false]);
  });
});

describe("a fatwa", () => {
  it("is found under the other names of its matter: fasting, the fast, one who fasts", async () => {
    // Its title says «أثناء الصيام», and people ask of «الصائم».
    const { look, opened } = looker(), { output } = await look.run("search_fatwas", { query: "نقل الدم للصائم" });
    expect(`${opened.join()} ${output}`).toContain("dar:13036");
  });
  it("and under the other titles that the model thinks of", async () => {
    const alone = await looker().look.run("search_fatwas", { query: "زقزقة زعنفة" }), helped = await looker().look.run("search_fatwas", { query: "زقزقة زعنفة", other: ["الحجامة ونقل الدم أثناء الصيام"] });
    expect(alone.output).not.toContain("dar:13036"); expect(helped.output).toContain("dar:13036");
  });
});

describe("a page of a book", () => {
  it("comes with the part that answered the search, and keeps it when it is opened whole", async () => {
    const whole = page("sh:9/9", `${"كلام في مسألة أخرى. ".repeat(40)}والراجح أن الوتر سنة مؤكدة.`), { look } = looker([{ ...whole, part: "… والراجح أن الوتر سنة مؤكدة." }]);
    await look.run("search_books", { phrases: ["الوتر سنة مؤكدة"], shelf: "any" }); expect(look.items.get("sh:9/9")).toMatchObject({ part: "… والراجح أن الوتر سنة مؤكدة." });
    (look as unknown as { desk: { shamela: { open: unknown } } }).desk.shamela.open = async () => whole.page; await look.run("open", { ids: ["sh:9/9"] }); expect(look.items.get("sh:9/9")).toMatchObject({ part: "… والراجح أن الوتر سنة مؤكدة.", text: whole.page.text });
  });
});

describe("what may be named without being opened first", () => {
  it("is an ayah by its number, or a hadith that was shown beside another; nothing else", async () => {
    const { look } = looker();
    expect(look.named("2:255")).toBe(true);
    const found = await books.findHadith("إنما الأعمال بالنيات", 3), also = found.flatMap((f) => f.item.also.map((a) => a.id)).find((id) => !found.some((f) => f.item.id === id))!;
    expect(look.named(also)).toBe(false); await look.run("search_hadith", { query: "إنما الأعمال بالنيات" }); expect(look.named(also)).toBe(true);
    expect([look.named("dar:13036"), look.named("sh:1663/5717"), look.named("calc:1")]).toEqual([false, false, false]);
  });
});
