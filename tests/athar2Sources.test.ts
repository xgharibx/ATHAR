import { describe, expect, it, vi } from "vitest";
import { Fatwas, plain, readFatwa } from "../supabase/functions/athar2/fatwas";
import { Prices } from "../supabase/functions/athar2/prices";
import { COMPARED, cut, SHELVES, Shamela } from "../supabase/functions/athar2/shamela";
import { tidy } from "../supabase/functions/athar2/texts";

type Asked = { name: string; arguments: Record<string, unknown> };
/** Plays al-Shamela's service: what it is asked is kept, and what it says is given here. */
function service(say: (asked: Asked, n: number) => unknown) {
  const asked: Asked[] = [];
  let now = 0, most = 0;
  const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const { params } = JSON.parse(String(init!.body)) as { params: Asked };
    asked.push(params);
    now++; most = Math.max(most, now);
    await new Promise((r) => setTimeout(r, 5));
    now--;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: say(params, asked.length) } }), { headers: { "content-type": "application/json" } });
  });
  return { asked, together: () => most, library: new Shamela({ fetcher: fetcher as unknown as typeof fetch, pause: 1 }) };
}
const source = (book: number, page: number, title: string, text: string) => ({ book_id: book, page_id: page, text, citation: { markdown: `[${title} (١/ ٢٥)](https://shamela.ws/book/${book}/${page})` }, navigation: { previous_page_id: page - 1, next_page_id: page + 1 } });
const row = (book: number, page: number, title: string, preview?: string) => ({ book_id: book, page_id: page, title, author: "مؤلف", ...(preview ? { preview } : {}) });

describe("al-Shamela", () => {
  it("lets each school speak from its own standard books, and no others", async () => {
    const { library, asked, together } = service(({ arguments: a }) => {
      const ids = a.book_ids as number[];
      // A book of another school slips in: it must not be shown under this one.
      return { results: [row(999, 1, "كتاب مذهب آخر"), row(ids[0]!, 7, "كتاب المذهب")], evidence: { sources: [source(999, 1, "كتاب مذهب آخر", "القنوت في صلاة الصبح بدعة"), source(ids[0]!, 7, "كتاب المذهب", "والقنوت في صلاة الصبح سنة عندنا")] } };
    });
    const schools = await library.schools(["القنوت في صلاة الصبح"]);
    expect(schools.map((s) => s.school)).toEqual(["الحنفية", "المالكية", "الشافعية", "الحنابلة", COMPARED]);
    for (const s of schools.slice(0, 4)) expect(s.passages.map((p) => [p.page.book, p.page.school])).toEqual([["كتاب المذهب", s.school]]);
    // The works that compare the schools belong to none of them.
    expect(schools[4]!.passages.every((p) => p.page.school !== COMPARED && p.page.book === "كتاب المذهب")).toBe(true);
    expect(asked.map((a) => a.name)).toEqual(expect.arrayContaining(["shamela_find_scoped"]));
    expect(together()).toBeLessThanOrEqual(2);
    expect(schools[0]!.passages[0]!.page).toMatchObject({ id: `sh:${SHELVES.hanafi!.books![0]}/7`, place: "١/ ٢٥", name: "كتاب المذهب (١/ ٢٥)", url: `https://shamela.ws/book/${SHELVES.hanafi!.books![0]}/7` });
  });
  it("opens a page before it can be cited: a preview only points the way", async () => {
    const { library, asked } = service(({ name }) => (name === "shamela_open_many" ? { pages: [source(1266, 9, "المقاصد الحسنة", "حديث: حب الوطن من الإيمان. لم أقف عليه (١)، ومعناه صحيح")] } : { results: [row(1266, 9, "المقاصد الحسنة", "…حب الوطن من الإيمان لم أقف…")] }));
    const [p] = await library.find(["حب الوطن من الإيمان"], { shelf: "hadith_graded" });
    expect(asked.map((a) => a.name)).toContain("shamela_open_many");
    expect(p!.page.text).toBe("حديث: حب الوطن من الإيمان. لم أقف عليه، ومعناه صحيح");
    expect(library.known("sh:1266/9")?.book).toBe("المقاصد الحسنة");
  });
  it("waits its turn when the library is busy, and says so when it stays busy", async () => {
    const patient = service((_a, n) => (n < 3 ? { error: "busy" } : { text: "نص الصفحة", ...source(1, 2, "كتاب", "نص الصفحة") }));
    expect((await patient.library.open("sh:1/2"))?.text).toBe("نص الصفحة");
    const closed = service(() => ({ error: "busy" }));
    await expect(closed.library.open("sh:1/2")).rejects.toThrow(/busy/);
    expect(await closed.library.open("nothing")).toBeNull();
  });
  it("knows a standard work's school however the page was come by", async () => {
    const { library } = service(() => ({ ...source(5423, 164, "المبسوط للسرخسي", "ولا قنوت في شيء من الصلوات سوى الوتر عندنا") }));
    expect((await library.open("sh:5423/164"))?.school).toBe("الحنفية");
    expect((await service(() => ({ ...source(11430, 1, "الموسوعة", "نص") })).library.open("sh:11430/1"))?.school).toBeUndefined();
  });
  it("asks the same thing once, and sends only words to look for", async () => {
    const { library, asked } = service(() => ({ results: [row(8183, 7, "بدائع", undefined)], evidence: { sources: [source(8183, 7, "بدائع", "لمس المرأة لا ينقض الوضوء عندنا")] } }));
    await library.find(["لَمْسُ المرأةِ"], { shelf: "hanafi" });
    await library.find(["لَمْسُ المرأةِ"], { shelf: "hanafi" });
    expect(asked).toHaveLength(1);
    expect(Object.keys(asked[0]!.arguments).sort()).toEqual(["book_ids", "difficulty", "limit", "query"]);
    expect(asked[0]!.arguments.query).toBe("لمس المراه");
  });
  it("cuts the page where the words stand closest together", () => {
    const page = `${"كلام في القنوت وحده. ".repeat(40)}مسألة: القنوت في صلاة الصبح سنة. ${"كلام في الصلاة وحدها. ".repeat(40)}`;
    const part = cut(page, ["القنوت في صلاة الصبح"], 160);
    expect(part).toMatchObject({ cover: 1, close: true });
    expect(part.part).toContain("القنوت في صلاة الصبح سنة");
  });
  it("shows both places when a page answers two phrases far apart", () => {
    const page = `مسألة: ولا يقنت في غير الوتر عندنا. ${"حشو طويل لا يعني السائل. ".repeat(40)}وقال مالك يسن القنوت في صلاة الصبح. ${"حشو آخر. ".repeat(40)}`;
    const { part } = cut(page, ["القنوت في صلاة الصبح", "لا يقنت في غير الوتر"], 300);
    expect(part).toContain("ولا يقنت في غير الوتر عندنا");
    expect(part).toContain("يسن القنوت في صلاة الصبح");
    expect(part.length).toBeLessThan(420);
  });
});

it("signs of respect that many phones can't draw are written out, and nothing else is touched", () => {
  expect(tidy("أنَّ عليّ \uFD41 أسلمَ، وقال ابن باز \uFD40: الحكم كذا")).toBe("أنَّ عليّ رضي الله عنه أسلمَ، وقال ابن باز رحمه الله: الحكم كذا"); expect(tidy("قال الله \uFDFF في كتابه")).toBe("قال الله عز وجل في كتابه");
  expect(tidy("قال النبي ﷺ: إنما الأعمال")).toBe("قال النبي ﷺ: إنما الأعمال"); for (let c = 0xfd40; c <= 0xfd4f; c++) expect(tidy(String.fromCharCode(c)), c.toString(16)).toMatch(/^[\u0621-\u064A ]+$/);
});

describe("a fatwa page of Dar al-Ifta", () => {
  const html = `<html><script>var x = "<label>الجواب:</label>"</script><div class="fatwa-details"><h2>حكم الزكاة في الحلي &amp; غيره</h2><div><span class="text-gold">تاريخ الفتوى:</span><span> 08 أبريل 2024 م </span></div><div><span class="text-gold">رقم الفتوى:</span><span> 8343</span></div><div><span class="text-gold">من فتاوى:</span><span> الأستاذ الدكتور / شوقي إبراهيم علام</span></div>
    <div class="question-answer"><div class="fatwa-img"><img src="a.jpg" /></div><label>السؤال:</label><p>هل في الحلي زكاة؟</p><label>الجواب:</label><p>الحلي من <a href="/x">الذهب</a> لا زكاة فيه، لقول النبي: &laquo;إنما الأعمال بالنيات&raquo;.</p><div><p>وأما الادخار ففيه ربع العشر.</p></div></div><div class="more"><p>فتاوى أخرى</p></div></div></html>`;
  it("is read whole, and nothing around it", () => {
    expect(readFatwa(html, "dar:20631")).toEqual({
      kind: "fatwa", id: "dar:20631", house: "دار الإفتاء المصرية", title: "حكم الزكاة في الحلي & غيره", number: "٨٣٤٣", date: "٠٨ أبريل ٢٠٢٤ م", by: "أ.د. شوقي إبراهيم علام", question: "هل في الحلي زكاة؟",
      text: "الحلي من الذهب لا زكاة فيه، لقول النبي: «إنما الأعمال بالنيات».\nوأما الادخار ففيه ربع العشر.", url: "https://www.dar-alifta.org/ar/fatwa/details/20631/", name: "دار الإفتاء المصرية، فتوى رقم ٨٣٤٣: حكم الزكاة في الحلي & غيره",
    });
  });
  it("is read the same when scripts, styles and comments stand in it, however they are closed, and leaves no tag behind", () => {
    const whole = readFatwa(html, "dar:20631");
    const messy = html.replace("الحلي من", '<SCRIPT type="x">if (a < b) "<label>الجواب:</label>"</SCRIPT\n >الح<!-- <p>لا</p> -->لي<style>p > a { color: red }</style > من').replace("İ", "İ");
    expect(readFatwa(messy, "dar:20631")).toEqual(whole);
    expect(readFatwa(`<!-- İİİ -->${messy}`, "dar:20631")).toEqual(whole);
    // One that never ends takes the rest with it: nothing of it is taken for the house's words.
    expect(readFatwa(html.replace("</p><label>الجواب", "</p><script><label>الجواب"), "dar:20631")).toBeNull();
    expect(plain("<scr<b>ipt>قال</scr</b>ipt> <!<!-- -->-- نعم")).not.toContain("<"); expect(plain("<b>ال</b>كلمة<br>بعدها &lt;هنا&gt;")).toBe("الكلمة بعدها <هنا>");
  });
  it("is refused when its answer can't be read, and never made up", async () => {
    expect(readFatwa("<html>الصفحة غير موجودة</html>", "dar:1")).toBeNull();
    expect(readFatwa(html.replaceAll("الجواب", "رد"), "dar:1")).toBeNull();
    const fetcher = vi.fn(async () => new Response("", { status: 404 }));
    const fatwas = new Fatwas({ fetcher: fetcher as unknown as typeof fetch });
    expect(await fatwas.open("dar:99999")).toBeNull();
    expect(await fatwas.open("other:5")).toBeNull();
    expect(await fatwas.open("dar:../../x")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("loses its marks, not its words", () => expect(plain("<b>قال</b>&nbsp;&#1575;لله <br/>تعالى")).toBe("قال الله تعالى"));
});

describe("the price of gold", () => {
  const market = (gold: unknown, rate: unknown) => new Prices({ fetcher: (async (url: string) => new Response(JSON.stringify(url.includes("gold") ? { price: gold, updatedAt: "2026-12-23T09:00:00Z" } : { rates: { EGP: rate } }))) as unknown as typeof fetch });
  it("is worked out for a gram of 21 carats in the person's money", async () => expect((await market(3603.52, 53.82674).gram21("egp"))?.price).toBeCloseTo(5456.6, 0));
  it("is left out when it looks wrong, or the currency is not known", async () => {
    expect(await market(3.5, 53).gram21("EGP")).toBeNull();
    expect(await market(3603, undefined).gram21("EGP")).toBeNull();
    expect(await market(3603, 53).gram21("جنيه")).toBeNull();
  });
});
