/**
 * «أمين المكتبة»: finds texts on the phone itself, when there is no internet,
 * or when the day's questions are used up. No AI takes part, and it says so.
 * It reads the same books, through the same index, as Athar's server.
 */
import { publicDataUrl } from "@/data/publicAssetUrl";
import { checkMessage } from "../../supabase/functions/athar2/check";
import { Library } from "../../supabase/functions/athar2/library";
import { plainAyah } from "../../supabase/functions/athar2/texts";
import { locate } from "../../supabase/functions/athar2/weigh";
import { COMMON, fold, stem } from "../../supabase/functions/athar2/words";
import type { Item, Piece } from "./types";
import { ADVICE_FROM, adviceOf, type Check } from "./judge";

let opened: Promise<Library> | null = null;
export function openLibrary(fetcher: typeof fetch = (...a) => fetch(...a)): Promise<Library> {
  opened ??= Library.open(async (name) => {
    const res = await fetcher(publicDataUrl(`data/${name}`));
    if (!res.ok) throw new Error(`library: ${name} ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }).catch((e) => { opened = null; throw e; });
  return opened;
}

/** Everyday words, as the books would say them. */
const BOOKISH: Record<string, string> = Object.fromEntries(`
فلوس نقود|الفلوس المال|فلوسي مالي|اطلع اخراج|اطلعها اخراجها|ادفع دفع|بيتي بيت|ابويا ابي|ابوي ابي|امي ام|اخويا اخي|اختي اخت|جوزي زوج|مراتي زوجه|مراته زوجته|بنتي بنت|ابني ابن|عيالي اولاد|ولادي اولاد|جيراني الجار|جاري الجار|صاحبي صاحب|حماتي ام الزوجه
نمت نام|صحيت استيقظ|بنام ينام|نسيت نسي|ناسي ناسيا|كلت اكل|اكلت اكل|شربت شرب|صليت صلي|اصلي يصلي|بصلي يصلي|اصوم صيام|صايم صائم|صايمه صائم|افطر الفطر|بفطر الفطر|توضيت توضا|متوضي وضوء|اتوضي وضوء|حلفت حلف|حلف يمين|نذرت نذر|كدبت كذب|بكدب الكذب|زعلان غضب|متعصب غضب|اتخانقت خصومه|بشتم الشتم|شتمت الشتم|سرقت السرقه|عملت فعل|اتجوز النكاح|اتجوزت تزوج|جواز نكاح|الجواز النكاح|طلقني طلاق|طلقتها طلاق|مات موت|ماتت موت|توفي موت
هدوم ثياب|هدومي ثيابي|جزمه نعل|الشراب الجورب|شراب جورب|سناني السواك|ضوافر الاظفار|شعري شعر|دقن لحيه|دقني لحيه|حواجب نمص|تاتو وشم|برفان طيب|كلب كلب|قطه هره|فار فاره|خمره خمر|سجاير تدخين|الموسيقي المعازف|اغاني غناء|مزيكا معازف
النهارده اليوم|بكره غدا|امبارح امس|الصبح الفجر|بليل الليل|الجمعه الجمعه|كتير كثير|شويه قليل|كويس حسن|وحش سوء|حلم رؤيا|حلمت رؤيا|تعبانه مريض|تعبان مريض|عيان مريض|الدوره الحيض|دوره حيض|حامل حمل|بتولد نفاس
سلف قرض|استلف قرض|سلفه قرض|دين دين|ديون دين|شغل عمل|شغلي عمل|مرتب اجر|تقسيط اجل|فوايد ربا|بنك بنك|ورث ميراث|الورث الميراث|وصيه وصيه|هديه هديه|غش غش|نصب غش
زعل غضب|خايف خوف|خوف خوف|قلقان هم|مهموم هم|مخنوق ضيق|حزين حزن|مبسوط فرح|وحيد وحده|ذنوب ذنب|ذنوبي ذنب|اتوب توبه|توبت توبه|استغفر استغفار|حسد حسد|عين العين|سحر سحر|رزق رزق|صبر صبر
`.trim().split(/[|\n]/).map((p) => { const [a, ...b] = p.trim().split(" "); return [a!, b.join(" ")]; }));
/** Words that ask, and carry nothing to look for. */
const ASKING = new Set("ايه اي ازاي ازي ليه لي فين امتي مين كام كم هل متي كيف لماذا ماذا اين ممكن ينفع يجوز اقدر لازم عايز عايزه عاوز عاوزه اعمل افعل اسال سوال حكم ما معني يعني لو سمحت لو ولو طيب بس كده ده دي دا اللي الي علشان عشان انا انت احنا هو هي مش لا ولا نعم في من عن علي الي او ثم قد ان اذا هذا هذه ذلك صح صحيح غلط حرام حلال حلو اقول قول قولي قل what how when who is are the a an of in on my i do does can should".split(" "));

/** The words of a question worth looking for, in the books' own language. */
export function bookish(question: string): string {
  return fold(question).split(" ").flatMap((w) => {
    const bare = w.replace(/^(?:و|ب|ل|ف)(?=.{4,})/, "");
    const said = BOOKISH[w] ?? BOOKISH[bare] ?? BOOKISH[w.replace(/^ال/, "")];
    if (said) return said.split(" ");
    return ASKING.has(w) || ASKING.has(bare) || (COMMON.has(w) && w.length < 4) ? [] : [w];
  }).join(" ").trim();
}

/** How much of a question a text must hold to be shown at all. */
const NEAR = 0.42;

const bare = (w: string) => w.replace(/^(?:و|ف)?(?:ال|بال|لل|كال|ل|ب|ك)?(?=.{3,})/, "");
/**
 * Whether a text really has the question's words, and not only look-alikes:
 * «وترى» is not «الوتر». Two words asked for together must stand together.
 */
export function trulyHas(text: string, words: string): boolean {
  const want = [...new Set(words.split(" ").map(bare))].filter((w) => w.length > 1), there = fold(plainAyah(text)).split(" ").map(bare);
  const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && stem(a) === stem(b));
  const at = want.map((w) => there.flatMap((t, i) => (alike(t, w) ? [i] : []))), held = at.filter((p) => p.length);
  if (want.length <= 1) return held.length === want.length && want.length > 0;
  if (held.length < 2) return false;
  // Somewhere two different words of the question are neighbours, or nearly.
  return held.some((p, i) => held.some((q, j) => i < j && p.some((x) => q.some((y) => Math.abs(x - y) <= (want.length === 2 ? 2 : 6)))));
}

export type FoundTitle = { id: string; title: string; url: string };
export type Shelf = { pieces: Piece[]; items: Item[]; titles: FoundTitle[]; words: string };

/** What the books on the phone have closest to a question. Nothing far-fetched: few texts, or none. */
export async function lookUp(question: string, library?: Library): Promise<Shelf> {
  const books = library ?? await openLibrary(), words = bookish(question), said = fold(question), plain = said.split(" ").filter((w) => !ASKING.has(w)).join(" ");
  const none: Shelf = { pieces: [], items: [], titles: [], words };
  // «البقرة ٢٥٥» or «2:255»: the place itself.
  const place = /(?:^|\D)(\d{1,3}):(\d{1,3})(?:\D|$)/.exec(question.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)));
  if (place) { const v = await books.get(`${place[1]}:${place[2]}`); if (v.length) return { ...none, items: v, pieces: v.map((x) => ({ type: "verse", id: x.id })) }; }
  if (!words) return none;
  // As typed, and in the books' words: whichever is closer wins.
  const both = async <T extends { item: { id: string }; score: number; cover: number }>(find: (q: string) => Promise<T[]>): Promise<T[]> => {
    const all = (await Promise.all([find(words), words === said ? Promise.resolve([] as T[]) : find(question)])).flat(), best = new Map<string, T>();
    for (const f of all) { const old = best.get(f.item.id); if (!old || old.score < f.score) best.set(f.item.id, f); }
    return [...best.values()].filter((f) => f.cover >= NEAR).sort((a, b) => b.score * b.cover - a.score * a.cover);
  };
  const [hadith, ayahs] = await Promise.all([both((q) => books.findHadith(q, 5)), both((q) => books.findAyahs(q, 4))]);
  const top = Math.max(0, ...hadith.map((h) => h.score * h.cover)), high = Math.max(0, ...ayahs.map((a) => a.score * a.cover));
  const near = [...ayahs.filter((a) => a.score * a.cover >= Math.max(high * 0.6, 4)).slice(0, 2), ...hadith.filter((h) => h.score * h.cover >= Math.max(top * 0.55, 4)).slice(0, 4)].map((f) => f.item as Item).filter((x) => trulyHas(x.kind === "verse" ? `${x.text} ${x.tafsir}` : (x as { text: string }).text, words) || trulyHas((x as { text: string }).text, plain));
  // Titles of fatwas are in today's language: the question's own words often fit them best.
  const named = new Map<string, { id: string; title: string; score: number; cover: number }>();
  for (const t of [...books.findFatwas(words, 6), ...(plain && plain !== words ? books.findFatwas(plain, 6) : [])]) { const old = named.get(t.id); if (!old || old.cover < t.cover) named.set(t.id, t); }
  const titles = [...named.values()].filter((t) => t.cover >= NEAR).sort((a, b) => b.cover - a.cover || b.score - a.score).slice(0, 4).map((t) => ({ id: t.id, title: t.title, url: `https://www.dar-alifta.org/ar/fatwa/details/${t.id.split(":")[1]}/` }));
  return { words, titles, items: near, pieces: near.map((x) => ({ type: x.kind, id: x.id })) };
}

/** A turn for the screen between one saying and the next: a slow phone stays awake to the finger. */
const breathe = () => new Promise<void>((next) => setTimeout(next));
/** «تحقّق قبل أن تنشر»: a message held against the books on the phone. Nothing of it goes out. */
export async function lookInto(message: string, library?: Library): Promise<Check> {
  const books = library ?? await openLibrary(), check = await checkMessage(books, message, breathe);
  if (!adviceOf(check).cited) return check;
  const [source] = await books.get(ADVICE_FROM.id), at = source?.kind === "hadith" ? locate(source.text, ADVICE_FROM.words) : null;
  return source?.kind === "hadith" && at ? { ...check, source, sourceLit: [{ id: source.id, at: at.at, end: at.end }] } : check;
}
/** «هل يصح حديث …؟»: a question that is itself a saying to look into, and the saying. Null when it asks for something else. */
const ASKS = /(?:^| )(?:يصح|صح|صحه|صحيح|صحيحه|درجه|ثبت|ثابت|ينفع انشر|انشرها|اتحقق|تحقق)(?= |$)|(?:^| )(?:ده|دا|هذا|هو|هل) حديث(?= |$)|حديث (?:ولا|ام) /;
export function sayingIn(question: string): string | null {
  const quote = /[«"“]([^»"”]{6,})[»"”]/.exec(question)?.[1]?.trim(), rest = quote ? question.replace(quote, " ") : question;
  return quote && ASKS.test(fold(rest)) ? quote : null;
}
