// @vitest-environment jsdom
/** «تحقّق قبل أن تنشر» on the page: a message is pasted, held against the real books on the phone, told in careful words, and answered. */
import "fake-indexeddb/auto";
import { Blob as NodeBlob } from "node:buffer";
import fs from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkMessage } from "../supabase/functions/athar2/check";
import { Library } from "../supabase/functions/athar2/library";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { server, sent, canvas } = vi.hoisted(() => ({ server: { ask: vi.fn(), read: vi.fn(), review: vi.fn() }, sent: { pictures: [] as string[], words: [] as string[], fails: false }, canvas: { drawn: [] as number[][] } }));
vi.mock("@/athar2/client", async (original) => ({ ...(await original<typeof import("@/athar2/client")>()), askAthar: server.ask, askToRead: server.read, askReview: server.review }));
vi.mock("html-to-image", () => ({ toPng: async (node: HTMLElement) => { if (sent.fails) throw new Error("no picture"); return `data:text/plain,${encodeURIComponent(node.textContent ?? "")}`; } }));
vi.mock("@/lib/shareTargets", async (original) => ({ ...(await original<object>()), shareImageBlob: async (blob: Blob, o: { text?: string }) => { sent.pictures.push(await blob.text()); sent.words.push(o.text ?? ""); return "shared"; }, shareOrCopy: async (text: string) => { sent.words.push(text); return "shared"; } }));
vi.mock("@/lib/nativeUI", async (original) => ({ ...(await original<object>()), writeClipboard: async (t: string) => { sent.words.push(t); } }));
vi.mock("@/hooks/usePrayerTimes", () => ({ usePrayerTimes: () => ({ data: undefined }) }));
vi.mock("@/data/useAdhkarDB", () => ({ useAdhkarDB: () => ({ data: undefined }) }));

import { AskPage } from "@/athar2/AskPage";
import { AskError } from "@/athar2/client";
import { allowAsking } from "@/athar2/consent";
import { adviceOf, clauseOf, furtherOf, judge, replyFor, replyTo, replyWords, sayingOf, touching } from "@/athar2/judge";
import { lookInto, openLibrary, sayingIn } from "@/athar2/librarian";
import { MESSAGE_MOST, TEXT_MOST } from "@/athar2/outside";
import { LEAST, moved, WHOLE } from "@/athar2/pictures";
import { asSaid } from "@/athar2/said";
import { clearTalks, listTalks } from "@/athar2/talks";
import { asText } from "@/athar2/tell";
import { leaveLately } from "@/athar2/useTalk";
import type { Hadith, Item } from "@/athar2/types";

const file = async (name: string) => new Uint8Array(fs.readFileSync(`public/data/${name}`));
let books: Library;
beforeAll(async () => { globalThis.Blob = NodeBlob as unknown as typeof Blob; // jsdom's cannot be streamed, and the books are unpacked from a stream
  books = await Library.open(file); await openLibrary((async (url: string) => new Response(await file(String(url).replace(/^.*?data\//, "").replace(/\?.*$/, "")))) as unknown as typeof fetch); await checkMessage(books, "إن الله مع الصابرين"); }, 60_000);
const look = async (message: string) => { const c = await checkMessage(books, message); return { ...c, judged: c.findings.map(judge) }; };

describe("what is said of a saying", () => {
  it.each<[string, string, string]>([
    ["قال رسول الله ﷺ: «من صام رمضان إيمانًا واحتسابًا غُفر له ما تقدم من ذنبه»", "ok", "حديث ثابت"], ["قال ﷺ: الدعاء مخ العبادة", "no", "حديث ضعيف"], ["قال ﷺ: أبغض الحلال إلى الله الطلاق", "mind", "حديث اختلف العلماء في صحته"], ["قال رسول الله ﷺ: يدخل الجنة قتات", "no", "سقطت من أوله «لا»"], ["قال رسول الله ﷺ: كل أمتي يدخلون الجنة", "mind", "حديث ثابت، ولم يكتمل"], ["قال رسول الله ﷺ: من صام رمضان غفر له ما تقدم من ذنبه", "mind", "حديث ثابت، سقطت منه كلمات"],
    ["إذا مات الإنسان انقطع عنه عمله إلا من ثلاثة: إلا من صدقة جارية، أو علم ينتفع به، أو ولد صالح يدعو له، ومن نشر هذه الرسالة كتبت له صدقة جارية", "no", "بعضه حديث ثابت، وفيه زيادة لم أجدها"], ["قال رسول الله ﷺ: اطلبوا العلم ولو في الصين", "unknown", "لم أجده في كتب الحديث التي على هاتفك"], ["حب الوطن من الإيمان", "unknown", "لم أجده في القرآن ولا في كتب الحديث التسعة"],
    ["قال الله تعالى: أنا عند ظن عبدي بي وأنا معه إذا ذكرني", "ok", "حديث ثابت، وليس آية"], ["قال تعالى: وقل رب زدني علما", "ok", "آية من القرآن"], ["قال رسول الله ﷺ: وقل رب زدني علما", "mind", "آية من القرآن"], ["قال تعالى: ومن يتوكل على الله يجعل له مخرجا", "no", "ليست كما في المصحف"], ["قال تعالى: لا تقربوا الصلاة", "mind", "آية من القرآن، ولم تكتمل"], ["قال تعالى: وكل من سار على الدرب وصل", "no", "لم أجدها في القرآن"], ["إن مع العسر يسرا فلا تحزن يا صديقي", "mind", "آية من القرآن، ومعها كلام ليس منها"],
  ])("%s → %s: %s", async (message, tone, head) => { expect((await look(message)).judged[0]).toMatchObject({ tone, head }); });
  it("what was not found is never called false, by any word of it", async () => {
    for (const s of ["اطلبوا العلم ولو في الصين", "حب الوطن من الإيمان", "الجنة تحت أقدام الأمهات", "من عرف نفسه فقد عرف ربه", "اختلاف أمتي رحمة"]) for (const m of [s, `قال رسول الله ﷺ: ${s}`]) {
      const c = await look(m), said = [adviceOf(c).text, ...c.judged.flatMap((j) => [j.head, ...j.notes]), replyWords(replyTo(c))].join(" ");
      expect(c.judged[0]!.tone, s).toBe("unknown"); expect(said).toContain("لم أجده"); expect(said.replace("لا يعني أنه لا يصح", "")).not.toMatch(/لا يصح|مكذوب|موضوع|ضعيف|باطل|كذب|ليس حديث/); expect(furtherOf(c.findings[0]!)).toMatchObject({ name: "ابحث عن حكمه في كتب أوسع", ask: `هل يصح هذا الحديث؟ «${s}»` });
    }
  });
  it("a companion's words are not passed on as the Prophet's", () => {
    const h = { kind: "hadith", id: "abudawud:1", book: "abudawud", number: "1", name: "سنن أبي داود ١", text: "عن ابن مسعود قال \" كذا وكذا \"", begin: 0, grade: "", also: [], rulings: [{ scholar: "الألباني", ruling: "موقوف صحيح" }] } as unknown as Hadith;
    expect(judge({ said: "كذا وكذا", as: "hadith", words: [], found: "whole", items: [h], lit: [], standing: "sound", whose: "companion" })).toMatchObject({ tone: "mind", head: "من كلام صحابي، لا من كلام النبي ﷺ" });
  });
  it.each<[string, string, boolean]>([["قال ﷺ: الدعاء مخ العبادة", "لا تنشرها كما هي", true], ["قال ﷺ: الكلمة الطيبة صدقة\nوقال ﷺ: اطلبوا العلم ولو في الصين", "لا تنشرها قبل أن تعرف مصدرها", true], ["قال ﷺ: الكلمة الطيبة صدقة", "ثابت، فانشره بمصدره", false], ["قال ﷺ: الكلمة الطيبة صدقة. قال تعالى: وقل رب زدني علما", "ما فيها ثابت، فانشرها بمصادره", false], ["صباح الخير يا أهل الخير، يومكم سعيد", "ليس فيها آية ولا حديث أعرفه", false], ["كل أمتي يدخلون الجنة", "اقرأ هذا قبل أن تنشرها", false]])("one line for the whole message: %s", async (message, text, cited) => { expect(adviceOf(await look(message))).toMatchObject({ text, cited }); });
  it("a false source is told, and what the message is worth follows from it", async () => {
    const none = await look("قال رسول الله ﷺ: «حب الوطن من الإيمان» رواه البخاري ومسلم"); expect(none.judged[0]).toMatchObject({ tone: "no", head: "لم أجده في كتب الحديث التي على هاتفك" }); expect(none.judged[0]!.notes[0]).toBe("الرسالة تقول إنه في صحيح البخاري وصحيح مسلم، ولم أجده فيهما، ولا قريبًا منه."); expect(adviceOf(none).text).toBe("لا تنشرها كما هي"); expect(replyTo(none)[0]!.says).toBe("لم أجده في صحيح البخاري ولا في صحيح مسلم، ولا في غيره من كتب الحديث التسعة. فما مصدره؟");
    const other = await look("قال ﷺ: تبسمك في وجه أخيك صدقة. رواه مسلم"); expect(other.judged[0]).toMatchObject({ tone: "mind", head: "حديث ثابت" }); expect(replyTo(other)[0]!.says).toBe("حديث ثابت. ولم أجده في صحيح مسلم"); const place = await look("قال تعالى: ﴿وقل رب زدني علما﴾ [البقرة: 114]"); expect(place.judged[0]).toMatchObject({ tone: "mind", head: "آية من القرآن", notes: ["الرسالة تذكر موضعًا آخر: البقرة: ١١٤."] }); expect(replyTo(place)[0]).toMatchObject({ says: "آية من القرآن، وهذا موضعها:", name: "سورة طه، الآية ١١٤" });
    expect((await look("قال ﷺ: «الكلمة الطيبة صدقة» رواه البخاري")).judged[0]).toMatchObject({ tone: "ok", notes: [] });
  });
  it("the advice itself has a source, and it says so", async () => {
    const c = await lookInto("قال رسول الله ﷺ: اطلبوا العلم ولو في الصين", books), [at] = c.sourceLit!; expect(c.source!.id).toBe("abudawud:4992"); expect(c.source!.text.slice(at!.at, at!.end).replace(/[\u064B-\u0652]/g, "")).toBe("كفى بالمرء إثما أن يحدث بكل ما سمع");
    expect((await lookInto("قال ﷺ: الكلمة الطيبة صدقة", books)).source).toBeUndefined();
  });
});

/** As they really go round: with greetings, prayers, urging, a scholar's name, another order of the words. */
const ROUND: Array<[string, string, string[]]> = [
  ["بسم الله الرحمن الرحيم\nاللهم صل وسلم على نبينا محمد\nقال رسول الله صلى الله عليه وسلم : ( من صلى علي واحدة صلى الله عليه بها عشرا )\nأكثروا من الصلاة على النبي يوم الجمعة\nجمعة مباركة 🌸", "mind", ["قريب من حديث ثابت", "لم أجده في القرآن ولا في كتب الحديث التسعة"]],
  ["هل تعلم أن من قرأ آية الكرسي دبر كل صلاة لم يمنعه من دخول الجنة إلا أن يموت؟", "unknown", ["لم أجده في القرآن ولا في كتب الحديث التسعة"]],
  ["دعاء دخول رمضان: اللهم أهله علينا باليمن والإيمان والسلامة والإسلام", "mind", ["قريب من حديث اختلف العلماء في صحته"]],
  ["قال النبي عليه الصلاة والسلام: \"إذا كان ثلث الليل الآخر ينزل ربنا إلى السماء الدنيا فيقول: من يدعوني فأستجيب له، من يسألني فأعطيه، من يستغفرني فأغفر له\"", "mind", ["قريب من حديث ثابت، بترتيب آخر"]],
  ["سبحان الله وبحمده عدد خلقه ورضا نفسه وزنة عرشه ومداد كلماته\nأرسلها إلى ١٠ أشخاص ولك الأجر", "ok", ["حديث ثابت"]],
  ["من قال لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير في يوم مائة مرة كانت له عدل عشر رقاب", "ok", ["حديث ثابت"]],
  ["⚠️ تحذير هام ⚠️\nقال صلى الله عليه وسلم: (لعن الله الراشي والمرتشي)\nصححه الألباني", "mind", ["حديث ثابت، سقطت منه كلمات"]],
  ["قال الله تعالى : ( وإذا سألك عبادي عني فإني قريب أجيب دعوة الداع إذا دعان )\nسورة البقرة", "ok", ["آية من القرآن"]],
  ["\"وبشر الصابرين الذين إذا أصابتهم مصيبة قالوا إنا لله وإنا إليه راجعون\"", "ok", ["آيات من القرآن"]],
  ["روي عن النبي صلى الله عليه وسلم أنه قال: من صلى ليلة النصف من شعبان مائة ركعة غفر الله له", "unknown", ["لم أجده في كتب الحديث التي على هاتفك"]],
  ["الحديث القدسي: يا ابن آدم أنفق أنفق عليك", "ok", ["حديث ثابت"]],
  ["قال ابن القيم رحمه الله: في القلب شعث لا يلمه إلا الإقبال على الله", "unknown", []],
  ["عن أبي هريرة رضي الله عنه قال: قال رسول الله صلى الله عليه وسلم: إن الله لا ينظر إلى صوركم وأموالكم ولكن ينظر إلى قلوبكم وأعمالكم. رواه مسلم", "ok", ["حديث ثابت"]],
  ["أفضل الذكر لا إله إلا الله وأفضل الدعاء الحمد لله", "ok", ["حديث ثابت"]],
  ["قال تعالى : ( ادعوني استجب لكم ) فلا تيأس من الدعاء أبدا", "ok", ["آية من القرآن"]],
  ["كل بني آدم خطاء وخير الخطائين التوابون", "mind", ["حديث اختلف العلماء في صحته"]],
  ["إنا لله وإنا إليه راجعون، توفيت إلى رحمة الله الحاجة فاطمة، نسألكم الدعاء", "unknown", []],
  ["قال رسول الله ﷺ: ركعتان في جوف الليل يصليهما ابن آدم خير له من الدنيا وما فيها", "unknown", ["لم أجده في كتب الحديث التي على هاتفك"]],
  // In al-Bukhari and Muslim in other words: it is not said that they do not have it.
  ["«لو علم الناس ما في صلاة العشاء والفجر لأتوهما ولو حبوا» متفق عليه", "mind", ["قريب من حديث ثابت"]],
];
describe("messages as they really go round", () => { it.each(ROUND)("%s", async (message, tone, heads) => { const c = await look(message); expect(adviceOf(c).tone).toBe(tone); expect(c.judged.map((j) => j.head)).toEqual(heads); expect(c.judged.flatMap((j) => j.notes).join(" ")).not.toContain("الرسالة تقول إنه في"); }); });

describe("the reply that goes back", () => {
  const bare = (t: string) => t.replace(/[\u064B-\u0652\u0670]/g, "");
  it("gives the right words where the message has them wrong, and its place", async () => {
    const [line] = replyTo(await look("قال تعالى: ومن يتوكل على الله يجعل له مخرجا")); expect(line).toMatchObject({ said: "ومن يتوكل على الله يجعل له مخرجا", verse: true, name: "سورة الطلاق، الآية ٢" }); expect(bare(line!.text!)).toBe("ومن يتق ٱلله يجعل لهۥ مخرجا");
    const [short] = replyTo(await look("قال رسول الله ﷺ: يدخل الجنة قتات")); expect(short!.says).toBe("سقطت من أوله «لا». وهذا لفظه:"); expect(bare(short!.text!)).toBe("لا يدخل الجنة قتات");
  });
  it("names what was added, and never writes out a weak hadith again for others to copy", async () => {
    const [added] = replyTo(await look("إذا مات الإنسان انقطع عنه عمله إلا من ثلاثة: إلا من صدقة جارية، أو علم ينتفع به، أو ولد صالح يدعو له، ومن نشر هذه الرسالة كتبت له صدقة جارية")); expect(added!.says).toBe("بعضه حديث ثابت. أما «ومن نشر هذه الرسالة كتبت له صدقة جارية» فلم أجده فيه"); expect(added!.text).toBeUndefined();
    const [weak] = replyTo(await look("الدعاء مخ العبادة")); expect(weak).toMatchObject({ says: "حديث ضعيف", name: "جامع الترمذي ٣٣٧١، أحمد محمد شاكر: ضعيف، الألباني: ضعيف، زبير علي زئي: ضعيف" }); expect(weak!.text).toBeUndefined();
  });
  it("asks for the source of what was not found, and speaks to a man and a woman alike", async () => {
    const words = replyWords(replyTo(await look("قال رسول الله ﷺ: اطلبوا العلم ولو في الصين\nوقال ﷺ: الكلمة الطيبة صدقة"))); expect(words).toBe("جزاك الله خيرًا. نظرتُ في الرسالة قبل نشرها:\n\n• «اطلبوا العلم ولو في الصين»: لم أجده في كتب الحديث التسعة. فما مصدره؟\n\n• «الكلمة الطيبة صدقة»: حديث ثابت\n(صحيح البخاري ٢٩٨٩)"); expect(words).not.toMatch(/أخي|أختي|عزيزي|كِ/);
  });
  it("cuts a long ayah only at the mushaf's own stops, and a long hadith to what was said", async () => {
    const { findings: [f] } = await look("قال تعالى: لا تقربوا الصلاة"), v = f!.items[0]!; if (v.kind !== "verse") throw new Error("verse"); const clause = clauseOf(v, f!.lit); expect(bare(clause)).toMatch(/^يـ?ٓ?ـ?أيها|^يَـ|^ي/); expect(v.text).toContain(clause); expect(/^\s*[ۖۗۚۘ]/.test(v.text.slice(v.text.indexOf(clause) + clause.length))).toBe(true);
    const { findings: [h] } = await look("قال رسول الله ﷺ: كل أمتي يدخلون الجنة"); expect(bare(sayingOf(h!.items[0] as Hadith, h!.lit))).toBe("كل أمتي يدخلون الجنة، إلا من أبى");
  });
  it("offers Athar's sound hadith in the place of what does not stand", async () => {
    const [alt] = await books.get("tirmidhi:2646"), items = { "tirmidhi:2646": alt as Item, "sh:1/1": { kind: "book", id: "sh:1/1", name: "أسنى المطالب (ص ٥٨)", text: "" } as unknown as Item }, lines = replyFor({ type: "verdict", said: "اطلبوا العلم ولو في الصين", stands: "fabricated", text: "حكم ابن الجوزي بوضعه.", from: ["sh:1/1"], alt: "tirmidhi:2646" }, items);
    expect(lines[0]).toEqual({ said: "اطلبوا العلم ولو في الصين", says: "حكم ابن الجوزي بوضعه.", name: "أسنى المطالب (ص ٥٨)" }); expect(lines[1]!.says).toBe("والثابت في هذا المعنى:"); expect(bare(lines[1]!.text!)).toBe("من سلك طريقا يلتمس فيه علما سهل الله له طريقا إلى الجنة"); expect(replyWords(lines)).toContain("\n\nوالثابت في هذا المعنى:\n«");
    const [long] = await books.get("muslim:2699/1"), at = touching(long as Hadith, "اطلبوا العلم ولو في الصين")[0]!; expect(bare((long as Hadith).text.slice(at.at, at.end))).toBe("علما");
    expect(replyFor({ type: "verdict", said: "كلام", stands: "unknown", text: "لم أجده." }, {})[0]!.says).toBe("لم أجد له مصدرًا. فهل تعرف مصدره؟");
  });
});

// ---- the page
let root: Root | null = null, host: HTMLElement;
const wait = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)); }), until = async (ready: () => unknown) => { for (let i = 0; i < 60 && !ready(); i++) await wait(50); };
const show = async () => { host = document.body.appendChild(document.createElement("div")); root = createRoot(host); await act(async () => { root!.render(<MemoryRouter initialEntries={["/ask"]}><Routes><Route path="*" element={<AskPage />} /></Routes></MemoryRouter>); }); await wait(); };
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim().startsWith(name)), press = async (name: string) => { const b = button(name); if (!b) throw new Error(`no button «${name}»`); await act(async () => { b.click(); }); await wait(); };
const sheet = () => document.querySelector("[role=dialog]"), box = () => sheet()!.querySelector("textarea")!, fill = (words: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box(), words); box().dispatchEvent(new Event("input", { bubbles: true })); });
const text = () => document.body.textContent ?? "", asked = () => (server.ask.mock.calls.at(-1)?.[0] as Array<{ text?: string }> | undefined)?.at(-1)?.text;
/** `alone`: on the phone, and no further. */
const looks = async (message: string, alone = true) => { await press("تحقّق من رسالة أو صورة"); await fill(message); await press(alone ? "على هاتفي فقط" : "تحقّق من الرسالة"); await until(() => document.querySelector(".a2-verdict")); };
beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {}; (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof matchMedia;
  HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {}, drawImage: (...a: unknown[]) => canvas.drawn.push(a.slice(1).map(Number)) })) as never; HTMLCanvasElement.prototype.toDataURL = () => "data:image/jpeg;base64,/9j/AAAA";
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 1000 }); Object.defineProperty(HTMLImageElement.prototype, "naturalHeight", { configurable: true, get: () => 2000 }); Object.defineProperty(HTMLImageElement.prototype, "src", { configurable: true, set(this: HTMLImageElement, v: string) { this.setAttribute("src", v); setTimeout(() => this.onload?.(new Event("load"))); }, get(this: HTMLImageElement) { return this.getAttribute("src") ?? ""; } });
  URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => {};
  localStorage.clear(); leaveLately(); await clearTalks(); allowAsking(); server.ask.mockReset().mockResolvedValue(undefined); server.review.mockReset().mockResolvedValue(undefined); server.read.mockReset(); Object.assign(sent, { pictures: [], words: [], fails: false }); canvas.drawn = [];
});
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ""; });

describe("a message on Athar's page", () => {
  it("is held against the books on the phone, and nothing is sent", async () => {
    await show(); await looks("🌹 قال رسول الله ﷺ: اطلبوا العلم ولو في الصين\nوقال تعالى: ومن يتوكل على الله يجعل له مخرجا\nانشرها ولك الأجر، أمانة في عنقك");
    expect(server.ask).not.toHaveBeenCalled(); expect(server.review).not.toHaveBeenCalled(); expect(text()).toContain("لا تنشرها كما هي"); expect(document.querySelectorAll(".a2-found")).toHaveLength(2); expect(text()).toContain("لم يُرسل شيء، ولم يشارك ذكاء اصطناعي"); expect(text()).not.toContain("لم أقصد هذا، اسأل أثر");
    // What is not in the ayah is marked, and said to be so for one who hears the page.
    expect([...document.querySelectorAll(".a2-odd")].map((m) => m.textContent)).toEqual(["يتوكل على (ليست في النص)"]); expect(document.querySelectorAll(".a2-source mark").length).toBeGreaterThan(0);
  });
  it("pasted where a question is written, it opens the sheet, and stays in the box until they choose", async () => {
    await show(); const main = document.querySelector<HTMLTextAreaElement>("textarea[aria-label='سؤالك']")!, message = "قال رسول الله ﷺ: من صام رمضان إيمانًا واحتسابًا غُفر له ما تقدم من ذنبه. انشرها"; await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(main, message); main.dispatchEvent(new Event("input", { bubbles: true })); }); await press("اسأل");
    expect(server.ask).not.toHaveBeenCalled(); expect(box().value).toBe(message); expect(main.value).toBe(message); await press("تحقّق من الرسالة"); await until(() => document.querySelector(".a2-verdict")); expect(text()).toContain("حديث ثابت"); expect(main.value).toBe("");
  });
  it("in another language it says why it can't, and Athar can be asked", async () => { await show(); await looks("The Prophet said: Seek knowledge even unto China"); expect(text()).toContain("ليست بالعربية، فلا أستطيع أن أقارنها بكتب التطبيق"); expect(text()).not.toContain("رد جاهز ترسله"); await press("ليقرأها أثر"); expect(server.review.mock.calls[0]!.slice(0, 2)).toEqual(["The Prophet said: Seek knowledge even unto China", []]); });
  it("only the saying that was not found goes to Athar, and only when they ask", async () => {
    await show(); await looks("خالتي فاطمة تقول: قال رسول الله ﷺ: اطلبوا العلم ولو في الصين\nورقمي ٠١٠١٢٣٤٥٦٧"); await press("ابحث عن حكمه في كتب أوسع");
    expect(asked()).toBe("هل يصح هذا الحديث؟ «اطلبوا العلم ولو في الصين»"); expect(JSON.stringify(server.ask.mock.calls)).not.toMatch(/فاطمة|٠١٠١٢٣٤٥٦٧/); expect(JSON.stringify(server.ask.mock.calls[0]![0])).toContain("نظر الهاتف وحده في رسالة وصلت الشخص");
  });
  it("sends the reply as a picture with its words, the words alone where no picture can be made, or copies them", async () => {
    await show(); await looks("الدعاء مخ العبادة"); await press("أرسل الرد"); expect(sent.pictures[0]).toContain("حديث ضعيف"); expect(sent.words[0]).toContain("جزاك الله خيرًا"); sent.fails = true; await press("أرسل الرد"); expect(sent.pictures).toHaveLength(1); expect(sent.words[1]).toBe(sent.words[0]); await press("انسخ النص"); expect(sent.words[2]).toBe(sent.words[0]);
  });
  it("is kept with the talk, named by its own words, and can be told in full", async () => {
    await show(); await looks("الدعاء مخ العبادة"); const [talk] = await listTalks(); expect(talk!.title).toBe("رسالة: الدعاء مخ العبادة"); expect(talk!.turns[0]!.check!.findings[0]!.items[0]!.id).toBe("tirmidhi:3371");
    expect(asText(talk!.turns[0]!)).toContain("«الدعاء مخ العبادة»\nحديث ضعيف (جامع الترمذي ٣٣٧١)"); expect(asText({ ...talk!.turns[0]!, message: "خالتي فاطمة ٠١٠١٢٣٤٥٦٧ تقول…" })).not.toMatch(/فاطمة|٠١٠/); // What they wanted to stay on the phone stays there when they ask on; what they did not, goes with the question, and with what the phone found in it.
    expect(JSON.stringify(asSaid([{ ...talk!.turns[0]!, review: "alone" }], "وبعدين؟"))).not.toContain("الدعاء مخ العبادة"); const on = JSON.stringify(asSaid([{ ...talk!.turns[0]!, review: undefined }], "وبعدين؟")); expect(on).toContain("وصلني هذا الكلام، فانظر فيه: «الدعاء مخ العبادة»"); expect(on).toContain("حديث ضعيف (جامع الترمذي ٣٣٧١)");
  });
  it("folds a long one, and says how much may be asked at once", async () => {
    const long = `قال رسول الله ﷺ: «الكلمة الطيبة صدقة». ${"هذا كلام طويل من مرسل الرسالة. ".repeat(60)}`; await show(); await press("تحقّق من رسالة أو صورة"); await fill(long); expect(long.length).toBeGreaterThan(TEXT_MOST); expect(button("تحقّق من الرسالة")!.disabled).toBe(false); expect(button("ما معنى هذا الكلام؟")!.disabled).toBe(true);
    await press("على هاتفي فقط"); await until(() => document.querySelector(".a2-verdict")); expect(text()).toContain("اعرض الرسالة كاملة"); expect(text()).toContain("وفي الرسالة كلام آخر لم أنظر فيه"); await press("تحقّق من رسالة أو صورة"); await fill("ق".repeat(MESSAGE_MOST + 3)); expect(button("تحقّق من الرسالة")!.disabled).toBe(true); expect(text()).toContain("احذف منه ٣ أحرف");
  });
  it("with no internet, a question about a saying is looked up the same way", async () => {
    server.ask.mockRejectedValue(new AskError("offline")); await show(); const b = document.querySelector<HTMLTextAreaElement>("textarea[aria-label='سؤالك']")!; await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(b, "هل يصح حديث «الدعاء مخ العبادة»؟"); b.dispatchEvent(new Event("input", { bubbles: true })); }); await press("اسأل"); await until(() => document.querySelector(".a2-verdict"));
    expect(text()).toContain("أمين المكتبة: قارنتُه"); expect(text()).toContain("حديث ضعيف");
    expect(sayingIn("ما صحة حديث «الدين النصيحة»؟")).toBe("الدين النصيحة"); expect(sayingIn("«حب الوطن من الإيمان»، هل هو حديث؟")).toBe("حب الوطن من الإيمان"); expect(sayingIn("ما معنى حديث «الدين النصيحة»؟")).toBeNull(); expect(sayingIn("هل يصح الوضوء بماء البحر؟")).toBeNull();
  });
});

describe("a picture of a message", () => {
  const pick = async () => { const input = sheet()!.querySelector<HTMLInputElement>("input[type=file]")!; Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "a.png", { type: "image/png" })] }); await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(80); };
  it("is framed first, and only what is inside the frame is sent, after a touch", async () => {
    server.read.mockResolvedValue({ text: "قال رسول الله ﷺ:\nالدعاء مخ العبادة", unsure: false }); await show(); await press("تحقّق من رسالة أو صورة"); await pick();
    expect(text()).toContain("ما خارج الإطار لا يُرسل"); expect(server.read).not.toHaveBeenCalled(); const top = button("الحد الأعلى")!; expect(top.getAttribute("role")).toBe("slider"); await act(async () => { for (let i = 0; i < 5; i++) top.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); }); expect(top.getAttribute("aria-valuenow")).toBe("10");
    canvas.drawn = []; await press("أراجع كلامها أولًا"); await until(() => sheet()?.querySelector("textarea")); expect(canvas.drawn[0]!.slice(0, 4)).toEqual([0, 200, 1000, 1800]); expect(server.read).toHaveBeenCalledTimes(1); expect(box().value).toBe("قال رسول الله ﷺ:\nالدعاء مخ العبادة"); expect(text()).toContain("قارنه بالصورة كلمةً كلمة"); expect(server.ask).not.toHaveBeenCalled();
    await press("تحقّق من الرسالة"); await until(() => document.querySelector(".a2-verdict")); expect(text()).toContain("حديث ضعيف"); expect(text()).toContain("فقارن الصورة بالنص هنا كلمةً كلمة");
  });
  it("an ayah that a model read from it is never simply called right: it may have written the right word over a wrong one", async () => {
    // The picture had «لا تفهمون». GPT-6 Luna wrote «لا تعلمون», as the mushaf has it.
    const AYAH = "وعسى أن تكرهوا شيئا وهو خير لكم والله يعلم وأنتم لا تعلمون"; server.read.mockResolvedValue({ text: AYAH, unsure: false }); await show(); await press("تحقّق من رسالة أو صورة"); await pick(); await press("اقرأها وتحقّق منها"); await until(() => document.querySelector(".a2-verdict")); expect(text()).toContain("قرأ الذكاء الاصطناعي هذه الكلمات من صورة، وقد يكتب الصواب مكان خطأ فيها"); expect(document.querySelector(".a2-found .a2-verse")).not.toBeNull();
    // Typed or pasted, it needs no such word.
    await looks(AYAH); await until(() => document.querySelector(".a2-verdict") && !text().includes("قرأ الذكاء الاصطناعي هذه الكلمات")); expect(document.querySelector(".a2-found .a2-verse")).not.toBeNull(); expect(text()).not.toContain("قرأ الذكاء الاصطناعي هذه الكلمات");
  });
  it("says so when it cannot be read, or has no words, and leaves the way to type them", async () => {
    server.read.mockRejectedValueOnce(new AskError("offline")).mockResolvedValueOnce({ text: "", unsure: false }); await show(); await press("تحقّق من رسالة أو صورة"); await pick(); await press("اقرأها وتحقّق منها"); expect(text()).toContain("لا يوجد اتصال بالإنترنت"); await press("اقرأها وتحقّق منها"); expect(text()).toContain("لم أجد في هذا الجزء كلامًا يُقرأ"); await press("أكتبه بنفسي"); expect(box()).toBeTruthy();
  });
  it("pulling its edge down moves the edge, and not the sheet", async () => { await show(); await press("تحقّق من رسالة أو صورة"); await pick(); expect(document.querySelector(".a2-cut")!.closest("[data-sheet-no-drag]")).not.toBeNull(); expect(fs.readFileSync("src/hooks/useSheetDrag.ts", "utf8")).toContain("[data-sheet-no-drag]"); });
  it("the frame never closes on itself", () => { expect(moved(WHOLE, "top", 2).top).toBeCloseTo(1 - LEAST); expect(moved({ ...WHOLE, bottom: 0.5 }, "top", 0.9).top).toBeCloseTo(0.5 - LEAST); expect(moved(WHOLE, "left", -1)).toEqual(WHOLE); });
});
