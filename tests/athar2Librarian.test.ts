import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { bookish, lookUp, trulyHas } from "@/athar2/librarian";
import { Library } from "../supabase/functions/athar2/library";

/** «أمين المكتبة»: texts from the phone's own books, with no internet and no AI. */
let library: Library;
beforeAll(async () => { library = await Library.open(async (name) => new Uint8Array(await fs.promises.readFile(`public/data/${name}`))); });

describe("the librarian", () => {
  it("turns everyday words into the books' words", () => {
    expect(bookish("ينفع أطلع زكاة الفطر فلوس؟")).toBe("اخراج زكاه الفطر نقود");
    expect(bookish("ايه حكم؟")).toBe("");
  });
  it.each([
    ["ينفع أطلع زكاة الفطر فلوس؟", "dar:13051"], ["الدنيا سجن المؤمن وجنة الكافر", "muslim:2956"], ["2:255", "2:255"], ["٢:٢٥٥ معناها ايه", "2:255"], ["أكلت ناسي وأنا صايم", "bukhari:6669"], ["فوائد البنوك حلال ولا حرام", "dar:15661"],
  ])("«%s» leads to %s", async (question, id) => {
    const shelf = await lookUp(question, library), got = [...shelf.items.map((i) => i.id), ...shelf.titles.map((t) => t.id)];
    expect(got.some((g) => g === id || library.same(g, id))).toBe(true);
  });
  it("brings nothing rather than something far-fetched", async () => {
    for (const q of ["مين هيكسب الماتش النهارده", "عايز وصفة كيكة شوكولاتة بالكريمة", "؟؟"]) expect((await lookUp(q, library)).pieces.length).toBeLessThanOrEqual(1);
  });
  it("is not fooled by words that only look alike", async () => {
    const shelf = await lookUp("ما حكم صلاة الوتر؟", library);
    expect(shelf.items.filter((i) => i.kind === "verse")).toEqual([]);
    for (const i of shelf.items) expect((i as { text: string }).text.replace(/[\u064B-\u0652]/g, "")).toMatch(/الوتر/);
    expect(shelf.titles.some((x) => x.title.includes("الوتر"))).toBe(true);
    expect(trulyHas("وَتَرَىٰ كُلَّ أُمَّةٍ جَاثِيَةً", "صلاه الوتر")).toBe(false);
    expect(trulyHas("من نسي صلاة الوتر فليصلها", "صلاه الوتر")).toBe(true);
  });
  it("never shows more than a few texts", async () => expect((await lookUp("الصلاة", library)).pieces.length).toBeLessThanOrEqual(6));
});
