import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { around, beginOf, type Hadith, Library } from "../supabase/functions/athar2/library";
import { readPack, shelve, writePack } from "../supabase/functions/athar2/pack";
import { chainEnd, fold, stem, stems } from "../supabase/functions/athar2/words";

/** The whole library of «اسأل أثر», made here from the app's own files as it is made for the server. */
let dir = "";
let library: Library;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "athar2-"));
  execFileSync(process.execPath, ["tools/scripts/build-athar2-library.mjs", dir]);
  library = await Library.open(async (name) => new Uint8Array(await fs.promises.readFile(name.startsWith("ask/") ? path.join(dir, name.slice(4)) : path.join("public/data", name))));
}, 60_000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("words", () => {
  it("are compared by their letters, whatever the marks and spelling", () => {
    expect(fold("الصَّلَاةُ عَلَىٰ وقتِها، ١٢")).toBe("الصلاه علي وقتها 12");
    expect(stem(fold("والصدقات"))).toBe(stem(fold("صدقة")));
    expect(stems("صلى الله عليه وسلم")).toEqual([]);
    expect(stems("صلى ركعتين").length).toBe(2);
  });
  it("know where a chain of narrators ends", () => {
    const words = fold("حدثنا مسدد، حدثنا يحيى، عن عبيد الله، قال حدثني نافع، عن ابن عمر، أن النبي صلى الله عليه وسلم نهى عن بيع حبل الحبلة").split(" ");
    expect(words.slice(chainEnd(words)).join(" ")).toMatch(/^عن ابن عمر ان النبي/);
    expect(chainEnd(fold("إنما الأعمال بالنيات").split(" "))).toBe(0);
  });
});

describe("the index", () => {
  // Compared unpacked: another version of Node may pack the same bytes otherwise.
  it("ships as its builder makes it; when this fails, run tools/scripts/build-athar2-library.mjs", () => {
    const [made, shipped] = [path.join(dir, "library.bin"), "public/data/ask/library.bin"].map((file) => gunzipSync(fs.readFileSync(file)));
    expect(made!.equals(shipped!)).toBe(true);
  });
  it("is read back as it was written", () => {
    const pack = { ...shelve({ a: [["صوم", "نسي"], []], b: [["نسي"]] }), tables: { n: Uint16Array.from([1, 700]), t: new TextEncoder().encode("اسم") }, notes: { v: 1 } };
    const back = readPack(writePack(pack));
    expect(back.dictionary).toEqual(["صوم", "نسي"]);
    expect([...back.shelves.a!.words]).toEqual([0, 1]);
    expect([...back.shelves.a!.start]).toEqual([0, 2, 2]);
    expect([...back.tables.n!]).toEqual([1, 700]);
    expect(new TextDecoder().decode(back.tables.t)).toBe("اسم");
  });
  // 847 hadith could be opened by their number and never be found, for a chain that says «مثله» was taken for one without words (24 December 2026).
  it("holds the words of every hadith that has any", () => {
    const { dictionary, shelves } = (library as unknown as { pack: { dictionary: string[]; shelves: Record<string, { start: Uint32Array; words: Uint16Array }> } }).pack, { start, words } = shelves.hadith!, ids = (library as unknown as { byId: Map<string, number> }).byId, lost: string[] = []; let quoted = 0, empty = 0;
    for (const book of ["bukhari", "muslim", "abudawud", "tirmidhi", "nasai", "ibnmajah", "malik"]) for (const file of fs.readdirSync(`public/data/hadith/books/${book}`)) for (const h of (JSON.parse(fs.readFileSync(`public/data/hadith/books/${book}/${file}`, "utf8")) as { hadiths: Array<{ n: number; a?: number; r?: string; t: string }> }).hadiths) {
      const id = `${book}:${h.r ?? h.a ?? h.n}`, i = ids.get(id); if (i === undefined) continue; if (start[i] === start[i + 1]) empty++;
      const want = stems([...h.t.matchAll(/["«]\s*([^"»]+?)\s*["»]/g)].map((m) => m[1]).join(" ")); if (want.length < 3) continue; quoted++;
      const has = new Set(Array.from(words.subarray(start[i]!, start[i + 1]!), (w) => dictionary[w])); if (want.filter((w) => has.has(w)).length < want.length * 0.8) lost.push(id);
    }
    expect(quoted).toBeGreaterThan(20_000); expect(lost).toEqual([]); expect(empty).toBeLessThan(620);
  }, 60_000);
  it.each([["كتب الله له من الأجر مثله يوم أصيب", "ibnmajah:1600"], ["لو كنت متخذا خليلا لاتخذته خليلا ولكن أخوة الإسلام أفضل", "bukhari:3657"], ["أشهد أن لا إله إلا الله وحده لا شريك له وأشهد أن محمدا عبده ورسوله من توضأ فقال", "muslim:234/2"]])("finds by its order what a search would pass over: «%s»", (words, id) => { const found = library.traces(words, 12).map((t) => t.id); expect([...found, ...found.flatMap((f) => library.alike(f))]).toContain(id); });
  it("brings a short piece made of everyday words", async () => { expect((await library.findHadith("ما من عبد مسلم يصلي لله", 8)).map((h) => h.item.id)).toContain("muslim:728/3"); });
  it("stays small enough to be held in memory whole", () => {
    expect(fs.statSync(path.join(dir, "library.bin")).size).toBeLessThan(4_000_000);
    expect(library.notes).toMatchObject({ hadith: 36_064, ayahs: 6_236 });
  });
});

describe("finding a hadith", () => {
  it.each([
    ["من نسي وهو صائم فأكل أو شرب فليتم صومه", "bukhari:1933"], ["إنما الأعمال بالنيات", "bukhari:1"], ["إذا شرب الكلب في إناء أحدكم فليغسله سبعا", "bukhari:172"],
    ["المسح على الخفين للمسافر ثلاثة أيام وللمقيم يوم وليلة", "muslim:276/1"], ["الدين النصيحة لله ولكتابه ولرسوله", "muslim:55/1"], ["ما ظنك باثنين الله ثالثهما في الغار", "bukhari:3653"],
    ["لي خمسة أسماء أنا محمد وأحمد والماحي والحاشر والعاقب", "bukhari:3532"], ["ملك الجبال إن شئت أن أطبق عليهم الأخشبين", "bukhari:3231"], ["كلمتان خفيفتان على اللسان ثقيلتان في الميزان", "bukhari:6406"],
    ["توفي رسول الله ودرعه مرهونة عند يهودي بثلاثين صاعا من شعير", "bukhari:2916"], ["الدنيا سجن المؤمن وجنة الكافر", "muslim:2956"], ["فيما سقت السماء العشر وما سقي بالنضح نصف العشر", "bukhari:1483"],
  ])("«%s» leads to it among the first six", async (query, id) => {
    const found = await library.findHadith(query, 6);
    expect(found.some((f) => f.item.id === id || library.same(f.item.id, id))).toBe(true);
  });
  it("shows each one once, from its strongest book, with the others named", async () => {
    const [first] = await library.findHadith("إنما الأعمال بالنيات وإنما لكل امرئ ما نوى");
    expect(first!.item.book).toBe("bukhari");
    expect(first!.item.also.map((a) => a.id.split(":")[0])).toEqual(expect.arrayContaining(["muslim", "abudawud", "tirmidhi", "nasai", "ibnmajah"]));
    expect(library.same("bukhari:1", "muslim:1907/1")).toBe(true);
    // Two companions, two counts of days: alike in words, and not the same hadith.
    expect(library.same("bukhari:4297", "bukhari:4299")).toBe(false);
  });
  it("gives the scholars' own rulings, and says so when there is none", async () => {
    const [weak] = await library.get("abudawud:2178") as Hadith[];
    expect(weak!.rulings.length).toBeGreaterThan(1);
    expect(weak!.grade).toContain("الألباني: ضعيف");
    expect((await library.get("bukhari:1") as Hadith[])[0]!.grade).toBe("صحيح، رواه البخاري");
    expect((await library.get("nawawi:32") as Hadith[])[0]!.grade).toContain("لا حكم عليه");
  });
  it("opens it with its explanation, and never makes one up", async () => {
    const [h] = await library.get("bukhari:1") as Hadith[];
    expect(h!.explanation?.lessons.length).toBeGreaterThan(0);
    expect(h!.text.split(" ").slice(h!.begin, h!.begin + 3).join(" ")).toMatch(/عُمَرَ/);
    expect(await library.get("bukhari:999999")).toEqual([]);
    expect(await library.get("nothing")).toEqual([]);
    expect(library.has("muslim:1162/2")).toBe(true);
  });
  it("cuts a long text around the words that were asked for", () => {
    const text = `حدثنا فلان، عن فلان، عن أنس، قال ${"كلام طويل ".repeat(80)}ثم أمر بصدقة الفطر قبل الخروج ${"وكلام بعده ".repeat(80)}`;
    const part = around(text, "صدقة الفطر", 200);
    expect(part).toContain("بصدقة الفطر");
    expect(part.length).toBeLessThan(260);
    expect(beginOf("حدثنا فلان ، عن أنس ، قال كنا")).toBe(3);
  });
});

describe("the Quran", () => {
  it.each([["قل يا عبادي الذين أسرفوا على أنفسهم لا تقنطوا من رحمة الله", "39:53"], ["إنما الصدقات للفقراء والمساكين والعاملين عليها", "9:60"], ["وأحل الله البيع وحرم الربا", "2:275"], ["الله الصمد", "112:2"]])("«%s» is found", async (query, id) => {
    expect((await library.findAyahs(query, 6)).map((f) => f.item.id)).toContain(id);
  });
  it("is opened by ayah, by range and by short surah, in Tanzil's own words", async () => {
    const source = fs.readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8");
    const [kursi] = await library.get("2:255");
    expect(source).toContain(`2|255|${kursi!.text}`);
    expect((await library.get("2:255-257")).length).toBe(3);
    const ikhlas = await library.get("112");
    expect(ikhlas.map((a) => a.id)).toEqual(["112:1", "112:2", "112:3", "112:4"]);
    // The basmala opens the surah and is not part of its first ayah, but for al-Fatiha.
    expect(fold(ikhlas[0]!.text)).not.toContain("بسم");
    expect(fold((await library.get("1:1"))[0]!.text)).toContain("بسم");
    expect(await library.get("2:999")).toEqual([]);
  });
});

describe("the fatwas and the sayings people send", () => {
  it("finds official fatwas by their titles", () => {
    expect(library.findFatwas("إخراج زكاة الفطر نقودا")[0]).toMatchObject({ id: "dar:13051" });
    expect(library.findFatwas("فوائد البنوك", 3).map((f) => f.id)).toContain("dar:15661");
  });
  it("tells a hadith from a saying that no book has", async () => {
    const [real] = await library.compare("الدنيا سجن المؤمن وجنة الكافر");
    expect(real).toMatchObject({ share: 1 });
    expect(real!.item.id).toBe("muslim:2956");
    const [none] = await library.compare("حب الوطن من الإيمان");
    expect(none!.share).toBeLessThan(0.7);
  });
});
