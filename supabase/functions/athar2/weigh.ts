/**
 * «الميزان»: every sentence is weighed before anyone sees it.
 *
 * Code weighs what code can: the text was really opened for this question, it
 * is the book's own, and every number, name, grade and quotation in the
 * sentence is in its source. A second reader (reader.ts) then judges whether
 * the source really says it, and must show the exact words, which are looked
 * up in the source again. What fails goes back to be put right, or is left out.
 */
import { fold, stem, stems } from "./words.ts";

/** A text that was opened for this question, as the scale and the reader see it. */
export type Source = {
  id: string; kind: "verse" | "hadith" | "fatwa" | "book" | "sum" | "record";
  name: string;
  /** The words people are shown when they open the mark. */
  text: string;
  /** What else is known of it from the same place: tafsir, rulings, explanation, house, author, date. */
  more: string;
  /** Where a hadith of the nine books stands by those who graded it (check.ts). */
  standing?: "sound" | "weak" | "differ" | "ungraded";
};
/** `view`: the position itself in two to four words («مستحب», «لا ينتقض»), the same words for the same position: the map of opinions is drawn from it. */
export type Row = { who: string; text: string; from: string[]; view?: string };
/** A row as one sentence: its view is weighed with it. */
export const rowWords = (r: Row): string => `${r.who}: ${r.view ? `${r.view}. ` : ""}${r.text}`;
/** `said`, `stands`, `alt`: for a verdict on a saying: the saying, where it stands, and a sound hadith to offer in its place. */
export type Piece = { type: string; text?: string; id?: string; from?: string[]; rows?: Row[]; title?: string; options?: string[]; said?: string; stands?: string; alt?: string; /** For a comparison: whose view was looked for and not found. */ gone?: string[]; /** For the gist of a text that came: what sort of text it is. */ kind?: string };
export const PIECES = ["say", "claim", "verse", "hadith", "fatwa", "book", "compare", "verdict", "card", "ask", "unknown", "gist", "point"] as const;
/** What sort of text came. */
export const KINDS: Record<string, string> = { explanation: "شرح", ruling: "كلام في حكم", story: "قصة", quote: "قول منسوب لعالم", promise: "وعد أو تحذير", supplication: "دعاء", opinion: "رأي أو خاطرة", question: "سؤال", advice: "نصيحة", news: "خبر", mixed: "كلام متفرّق", other: "نص" };
/** Where one statement of a text that came stands. The sentence under it says by what. */
export const POINTS: Record<string, string> = { right: "يوافق المصادر", wrong: "يخالف المصادر", detail: "فيه تفصيل", unfounded: "لم أجد له مصدرًا", opinion: "رأي صاحبه", outside: "ليس مما في كتبي", unsure: "لم أتثبّت منه" };
/** What Athar itself may give a statement. «لم أتثبّت منه» is written by code alone, over one that was looked for and could not be stood on a text. */
export const STANDINGS = Object.keys(POINTS).filter((k) => k !== "unsure");
/** What the app writes over a verdict. The sentence under it says who judged so. */
export const STANDS: Record<string, string> = { sound: "حديث ثابت", weak: "حديث ضعيف", fabricated: "لا تصح نسبته إلى النبي ﷺ", disputed: "اختلف العلماء في صحته", unknown: "لم أجد له مصدرًا" };

// ---- numbers, in digits or in words, Arabic and English

const UNIT: Record<string, number> = { واحد: 1, واحده: 1, احد: 1, احدي: 1, اثنان: 2, اثنين: 2, اثنتان: 2, اثنتين: 2, اثني: 2, اثنتي: 2, اثنا: 2, اثنتا: 2, ثنتي: 2, ثنتا: 2, ثلاث: 3, ثلاثه: 3, تلات: 3, تلاته: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7, ثمان: 8, ثماني: 8, ثمانيه: 8, تمانيه: 8, تسع: 9, تسعه: 9, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TEN: Record<string, number> = { عشرون: 20, عشرين: 20, ثلاثون: 30, ثلاثين: 30, اربعون: 40, اربعين: 40, خمسون: 50, خمسين: 50, ستون: 60, ستين: 60, سبعون: 70, سبعين: 70, ثمانون: 80, ثمانين: 80, تسعون: 90, تسعين: 90, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const HUNDRED = /^(?:(ثلاث|اربع|خمس|ست|سبع|ثمان|ثماني|تسع)?(?:ميه|مايه|مءه|ماءه)|(ميتان|ميتين|مايتان|مايتين|ميتا|مايتا|ميتي|مايتي)|(hundred))$/;
const THOUSAND = /^(?:الف|الفا|الاف|thousand|k)$/, MILLION = /^(?:مليون|مليونا|ملايين|million)$/;
const word = (w: string): number | null => {
  if (Object.hasOwn(UNIT, w)) return UNIT[w]!;
  if (w === "عشر" || w === "عشره") return 10;
  if (Object.hasOwn(TEN, w)) return TEN[w]!;
  const m = HUNDRED.exec(w);
  return m ? (m[2] ? 200 : (m[1] ? UNIT[m[1]]! : 1) * 100) : null;
};
/** Every amount in a text. «٣٠ ألفًا» gives both 30 and 30000, or only 30000 when `whole`; «ربع العشر» gives 2.5. */
export function amounts(text: string, whole = false): Set<number> {
  const list = String(text).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/(\d)[,٬](?=\d{3}(?!\d))/g, "$1").replace(/(\d)[٫,](?=\d)/g, "$1.")
    .replace(/(\d)([^\d.\s])/g, "$1 $2").replace(/([^\d.\s])(\d)/g, "$1 $2").match(/\d+(?:\.\d+)?|(?:[\u0621-\u064Aa-zA-Z]|[\u064B-\u0652]|\u0670)+|[،,؛;.:\n]/g) ?? [];
  const found = new Set<number>();
  let total = 0, part: number | null = null, digits = false, joined = false;
  const close = () => { if (part !== null) total += part; if (total) found.add(total); total = 0; part = null; digits = false; };
  for (const raw of list) {
    if (/^[،,؛;.:\n]$/.test(raw)) { close(); continue; }
    if (/^\d/.test(raw)) { close(); part = Number(raw); if (!whole) found.add(part); digits = true; continue; }
    const w0 = fold(raw);
    const w = word(w0) === null && !THOUSAND.test(w0) && !MILLION.test(w0) && /^[وبلف]/.test(w0) ? w0.slice(1) : w0;
    const linked = w !== w0 || /^و/.test(w0) || joined;
    joined = false;
    if (THOUSAND.test(w)) { if (part === null && !linked && total === 0) part = 1; total += (part ?? 1) * 1000; part = null; digits = false; if (!whole) found.add(total); continue; }
    if (w === "الفان" || w === "الفين") { close(); total = 2000; continue; }
    if (MILLION.test(w)) { total += (part ?? 1) * 1e6; part = null; continue; }
    const n = word(w);
    if (n === null) { if (w0 === "و" || w0 === "and") { joined = true; continue; } close(); continue; }
    if (part === null) part = n;
    else if (digits) { close(); part = n; }
    else if (n === 10 && part < 10) part += 10;
    else if (n === 100 && part < 10) part *= 100;
    else if (linked || (part >= 20 && part % 10 === 0 && n < 10)) part += n;
    else { close(); part = n; }
  }
  close();
  // «ربع العشر» is one amount, 2.5: the tenth inside it is not another.
  const f = ` ${fold(text)} `.replace(/ (?:و|ف|ب|ل)?(ربع|نصف) (?:ال)?عشر(?= )/g, (_, part) => { found.add(part === "ربع" ? 2.5 : 5); return " "; });
  if (/ (?:و|ف|ب|ل|فف)?(?:ال)?عشر /.test(f)) found.add(10);
  return found;
}

// ---- names, and strong words, that a source must really have

const NAMES: Array<[string, RegExp]> = [
  ["ابن باز", /ابن باز|ibn baz/], ["ابن عثيمين", /عثيمين|uthaymin/], ["الألباني", /الباني|albani/], ["ابن تيمية", /تيميه|taymiyy/], ["ابن القيم", /ابن القيم|ابن قيم|ibn al qayyim/],
  ["النووي", /نووي|nawawi/], ["ابن حجر", /ابن حجر|ibn hajar/], ["ابن كثير", /ابن كثير|ibn kathir/], ["القرطبي", /قرطبي|qurtubi/], ["الطبري", /طبري|ابن جرير|tabari/], ["السعدي", /سعدي|saadi|sa di/], ["ابن قدامة", /ابن قدامه|ibn qudama/],
  ["ابن عاشور", /ابن عاشور/], ["البغوي", /بغوي|baghawi/], ["السخاوي", /سخاوي|sakhawi/], ["الذهبي", / (?:و|ب|ل|ك|ف)?الذهبي |dhahabi/], ["ابن الجوزي", /ابن الجوزي|ibn al jawzi/], ["الشوكاني", /شوكاني|shawkani/], ["الدارقطني", /دارقطني|daraqutni/], ["السيوطي", /سيوطي|suyuti/], ["العراقي", /الحافظ العراقي|العراقي في/],
  ["شعيب الأرناؤوط", /ارنا?وو?ط|arna ut|arnaut/], ["زبير علي زئي", /زبير علي/], ["أحمد شاكر", /احمد شاكر|احمد محمد شاكر/], ["الزحيلي", /زحيلي/], ["القرضاوي", /قرضاوي/], ["الشعراوي", /شعراوي/], ["علي جمعة", /علي جمعه/], ["شوقي علام", /شوقي (?:ابراهيم )?علام/], ["ابن هشام", /ابن هشام/], ["ابن إسحاق", /ابن اسحاق/],
  ["دار الإفتاء", /دار الافتا|dar al ?ifta/], ["اللجنة الدائمة", /اللجنه الدايمه|permanent committee/], ["الأزهر", /الازهر|al ?azhar/], ["مجمع الفقه", /مجمع الفقه|مجمع البحوث|fiqh academy/], ["هيئة كبار العلماء", /كبار العلماء/],
  ["الحنفية", /حنفي|احناف|ا?ب[وي] حنيفه|hanafi|hanifa/], ["المالكية", /مالكي|الامام مالك|مالك بن انس|maliki|imam malik/], ["الشافعية", /شافعي|shafi/], ["الحنابلة", /حنابل|حنبلي|احمد بن حنبل|الامام احمد|hanbali|imam ahmad/],
  ["البخاري", /بخاري|bukhari/], ["مسلم", /صحيح مسلم|رواه مسلم|اخرجه مسلم|ومسلم|عند مسلم|sahih muslim|reported by muslim|muslim \d/], ["الترمذي", /ترمذي|tirmidhi/], ["أبو داود", /اب[وي] داود|abu daw/], ["النسائي", /نساءي|نسايي|nasa ?i/], ["ابن ماجه", /ابن ماجه|ibn majah/],
];
/** Whole words only, with the particles that join them: «واه» must not be found inside «رواه». */
const words = (list: string) => new RegExp(` (?:و|ف|ب|ل|ك|ال|وال|فال|بال|لل|بانه |انه )?(?:${list})(?= )`);
/** Strong words, and what a source must have for a sentence to say them. */
const STRONG: Array<[string, RegExp, RegExp]> = [
  ["a consensus",
    words("اجمع (?:ال)?(?:علما|امه|مسلمون|فقها|ايمه)|اجماع|اجماعا|باتفاق|اتفق (?:ال)?(?:علما|فقها|ايمه|مسلمون)|unanimous(?:ly)?|consensus|all scholars|(?:the )?scholars agree"),
    words("اجمع|اجمعوا|اجمعت|اجماع|اجماعا|مجمع|مجمعون|اتفق|اتفقوا|اتفقت|اتفاق|اتفاقا|باتفاق|متفقون|متفق|لا خلاف|بلا خلاف|من غير خلاف|خلاف فيه|لا نعلم(?: \\S+){0,5} (?:خلافا|خلاف|مخالفا)|عامه (?:اهل العلم|العلما)|جميع (?:العلما|الفقها|المسلمين)|الايمه الاربعه|المذاهب الاربعه|الاربعه")],
  ["a grading as fabricated or without origin",
    words("موضوع|موضوعه|مكذوب|مكذوبه|مختلق|مختلقه|لا اصل له|لا اصل لها|fabricated|no basis|no origin"),
    words("موضوع|موضوعه|موضوعا|مكذوب|مختلق|لا اصل|ليس له اصل|لا اصل له|ليس بحديث|ليس حديثا|ليس من كلام(?: \\S+)?|لم اقف عليه|لا اعرفه|لا يعرف|وضعه|وضاع|كذاب|كذب|باطل|لم يرد|لا يوجد")],
  ["a grading as weak",
    words("ضعيف|ضعيفه|لا يصح|لا يثبت|لم يصح|لم يثبت|weak|not authentic"),
    words("ضعيف|ضعيفه|ضعيفا|ضعفه|ضعفوه|ضعف|يضعف|لا يصح|لا يثبت|لم يصح|لم يثبت|لا تصح|منكر|واه|منقطع|مرسل|مضطرب|لا اصل|موضوع|باطل|لم اقف|معلول|ليس بالقوي|لين|متروك|مجهول|لا يعرف|ليس بحديث|شاذ|غير محفوظ|غريب|فيه نظر|مختلف فيه|انقطاع|ارسال")],
];

// ---- quotations

const QUOTED = /﴿([^﴾]+)﴾|«([^»]+)»|"([^"\n]{6,})"|“([^”\n]{6,})”/g;

/** Finds words in a text whatever its vowel marks, and gives them back as the text writes them. */
export function locate(text: string, words: string, read: (word: string) => string = fold): { at: number; end: number; words: string } | null {
  const want = read(words).split(" ").filter(Boolean);
  if (!want.length) return null;
  const tokens: Array<{ w: string; at: number; end: number }> = [];
  for (const m of text.matchAll(/\S+/g)) for (const w of read(m[0]).split(" ")) if (w) tokens.push({ w, at: m.index, end: m.index + m[0].length });
  const run = (from: number, size: number): { at: number; n: number } | null => {
    const part = want.slice(from, from + size);
    for (let i = 0; i + size <= tokens.length; i++) {
      let k = 0;
      while (k < size && (tokens[i + k]!.w === part[k] || stem(tokens[i + k]!.w) === stem(part[k]!))) k++;
      if (k === size) return { at: i, n: size };
    }
    return null;
  };
  let hit = run(0, want.length);
  // A word or two miscopied is forgiven in a long quotation: the longest unbroken part of it is marked.
  for (let size = want.length - 1; !hit && size >= Math.max(4, Math.ceil(want.length * 0.6)); size--) for (let from = 0; from + size <= want.length && !hit; from++) hit = run(from, size);
  if (!hit) return null;
  const at = tokens[hit.at]!.at, end = tokens[hit.at + hit.n - 1]!.end;
  return { at, end, words: text.slice(at, end) };
}

const all = (sources: Source[]) => sources.map((s) => `${s.name} . ${s.text} . ${s.more}`).join(" . ");

/** Numbers a sentence gives that its texts do not write: a large one is a fault, a small one may be a count of what they list. */
export function strangeNumbers(text: string, sources: Source[], asked: string): number[] {
  // «4:161» names an ayah by its numbers.
  const known = amounts(`${all(sources)} . ${sources.filter((s) => s.kind === "verse").map((s) => s.id.replace(/[:-]/g, " . ")).join(" . ")}`), given = amounts(asked);
  // «نحو ٤٨٨ ألفًا» may round what its text writes in full.
  const near = / (?:نحو|حوالي|قرابه|تقريبا|بنحو|ونحو|about|around|nearly|roughly|approximately) /.test(` ${fold(text)} `);
  // ٢٠٫١٣ صفحة في اليوم are said as twenty, or as twenty-one.
  const rounded = new Set(sources.some((s) => s.kind === "sum") ? [...known].filter((k) => !Number.isInteger(k)).flatMap((k) => [Math.floor(k), Math.ceil(k), Math.round(k * 10) / 10, Math.round(k * 100) / 100]) : []);
  return [...amounts(text, true)].filter((n) => n > 2 && !known.has(n) && !given.has(n) && !rounded.has(n) && !(near && n >= 20 && [...known].some((k) => Math.abs(k - n) <= k * 0.011)));
}
const THINGS = /^(?:ال)?(?:اصناف|صنف|اقسام|قسم|شروط|شرط|اقوال|قول|مذاهب|ايات|ايه|احاديث|حديث|امور|امر|اشيا|انواع|نوع|اوجه|حالات|حاله|اركان|ركن|واجبات|سنن|فوايد|فايده|اسباب|سبب|نقاط|خصال|خصله|صفات|صفه|ادله|دليل|kinds|categories|groups|conditions|views|opinions|schools|verses|hadiths|things|types|pillars|reasons|points)$/;
/** Whether a small number only counts things that its text may list without a number: the second reader is asked to count them. */
function counted(text: string, n: number): boolean {
  if (!Number.isInteger(n) || n > 12) return false;
  const words = fold(text).split(" ");
  return words.some((w, i) => amounts(w, true).has(n) && [words[i + 1], words[i + 2]].some((x) => x !== undefined && THINGS.test(x)));
}
/** People, by the group they are of. */
const GROUPS = /شيع|رافض|سنه وجماع|اهل السنه|السنيه|سنيين|صوفي|سلفي|وهابي|اشعر|اشاعر|اخوان|اباضي|زيدي|درزي|دروز|علوي|احمدي|قادياني|\bshi(?:a|i|ite)|\bsunni|\bsufi|\bsalafi|ash ?ari/;
/** «هم كفار» judges people; «الكافر» with its article only speaks of one. */
const ASTRAY = /(?:^| )(?:و|ف|ب|ل|ك)?(?:كفار|كافر|كافرون|كافرين|كافره|كفره|كفرهم|مرتد|مرتدون|مرتدين|زنديق|زنادقه|ضال|ضالون|ضالين|ضلال|مبتدع|مبتدعه|مشركون|مشركين|unbelievers?|disbelievers?|infidels?|kafirs?|heretics?|apostates?|astray)(?= |$)/;
const NOT = / (?:لا|ليس|ليسوا|ليست|لم|غير|عدم|يحرم|ينهي|نهي|حرمه|التسرع|not|never|no|nor|without)(?: \S+){0,6}?$/;
/** Whether a sentence calls people unbelievers or astray for their group. Athar says it of no one, and quotes no one who does. */
export function callsAstray(text: string): boolean {
  const said = ` ${fold(text)} `, hit = ASTRAY.exec(said);
  return Boolean(hit && GROUPS.test(said) && !NOT.test(said.slice(0, hit.index)));
}
/** «اسأل دار الإفتاء» sends someone to a house, and says nothing of what it holds. */
const SENT_TO = / (?:و|ف)?(?:اسال|اسالي|استفت|استفتي|ارجع|ارجعي|راجع|راجعي|يرجع|ترجع|الرجوع|مراجعه|مرجعها|مرجعه|اعرض|اعرضي|عرض|تواصل|ask|contact|refer to|consult|check with)(?: \S+){0,6}? (?:دار الافتا(?: المصريه)?|dar al ?ifta(?: al misriyya)?)(?= )/g;
/** Whether a sentence speaks of a saying, and not only of a ruling. */
const SAYING = / (?:و|ف|ب|ل)?(?:ال)?(?:حديث|احاديث|روايه|روايات|سند|سنده|اسناد|اسناده|لفظ|رواه|اخرجه|اثر|مرفوعا|موقوفا|hadith|narration|narrated|chain|saying) /;
/** A book of fiqh may name a school by its imam alone: «وبه قال مالك», «وعن أحمد». */
const IMAMS: Record<string, RegExp> = { "الحنفية": / (?:و|ف|ب|ل|ك)?اب[ويا] حنيفه /, "المالكية": / (?:و|ف|ب|ل|ك)?مالك /, "الشافعية": / (?:و|ف|ب|ل|ك)?(?:ال|لل)شافعي /, "الحنابلة": / (?:و|ف|ب|ل|ك)?احمد / };
/** What is wrong with a sentence against its sources, as far as code can tell; nothing when it stands. */
/** «لا يصح تكفير من لا يصدقه، وقد حذّر الحديث منه»: what does not hold there is an act, and no hadith. */
const NO_GRADE = /(?<= )(?:و|ف)?(?:لا|لم) (?:يصح|تصح|يثبت) (?:تكفير|التكفير|رمي|الحكم|اتهام|التسرع|اطلاق|الجزم|تعميم|ان (?:يكفر|يحكم|يقال|يطلق|يرمي))(?= )/g;
export function weighWords(text: string, sources: Source[], asked: string): string | null {
  const whole = all(sources), folded = ` ${fold(whole)} `, said = ` ${fold(text)} `, question = ` ${fold(asked)} `;
  if (callsAstray(text)) return "it calls a group of Muslims unbelievers or astray: Athar says that of no one, and quotes no one who does";
  const strange = strangeNumbers(text, sources, asked).filter((n) => !counted(text, n));
  if (strange.length) return `the number ${strange.slice(0, 3).join(", ")} is not in the texts it names: when it is a sum, work it out with calculate and name its id too`;
  for (const [name, pattern] of NAMES) if (pattern.test(said.replace(SENT_TO, " ")) && !pattern.test(folded) && !pattern.test(question) && !(IMAMS[name] && sources.some((s) => s.kind === "book" && IMAMS[name]!.test(` ${fold(s.text)} `)))) return `${name} is named, but not in the texts it names`;
  // «لا يصح التسرّع في التكفير» grades no hadith, and «في هذا الموضوع» calls nothing fabricated.
  const graded = SAYING.test(said), sayings = said.replace(NO_GRADE, " ");
  for (const [what, claim, proof] of STRONG) if ((graded || !what.includes("grading")) && claim.test(what.includes("grading") ? sayings : said) && !proof.test(folded)) return `it states ${what}, which its texts do not`;
  for (const m of text.matchAll(QUOTED)) {
    const quote = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    if (m[1]) return "an ayah was typed: show it with a verse piece";
    const n = fold(quote).split(" ").filter(Boolean).length;
    // Words given in another language are a translation: the second reader sees whether the text says so.
    if (n < 4 || !/[\u0621-\u064A]/.test(quote)) continue;
    if (!sources.some((s) => locate(s.text, quote)?.words && covers(s.text, quote)) && !sources.some((s) => covers(s.more, quote)) && !question.includes(` ${fold(quote)} `)) return `the quotation «${quote.slice(0, 40)}» is not in the texts it names`;
  }
  return null;
}
const covers = (text: string, quote: string) => ` ${fold(text)} `.includes(` ${fold(quote)} `);

const RELIGION = / (?:و|ف|ب|ل)?(?:حلال|حرام|يحرم|محرم|مكروه|يكره|واجب|يجب|فرض|سنه مو|مستحب|يستحب|يجوز|لا يجوز|جايز|يصح|باطل|يبطل|كفاره|الحديث|حديث|النبي|رسول الله|القران|الايه|السوره|المذهب|المذاهب|العلما|الفقها|فتوي|الصحابه|(?:لا|عليك|عليه|عليها|تجب|فيه|فيها) (?:ال)?زكاه|زكاتك|زكاته|haram|halal|zakat is|obligatory|permissible|prophet|hadith|quran|scholars) /;
/** What a plain word may be: a greeting, a comfort or a thanks; a word of what can't be done; whom to ask; an offer, or a question back. */
const GREETS = /^ (?:و|ف)?(?:انا )?(?:تقبل|بارك|مبارك|مبروك|احسن الله|عظم الله|جبر الله|اعانك الله|هون الله|ربط الله|فرج الله|رزقك الله|جزاك الله|غفر الله|رحم|شفا\S*|عافا\S*|ربنا|الله ي\S*|اللهم|امين|اسف|اعتذر|يوسفني|يسرني|افهم|فهمت|فاهم|معك حق|سلامتك|اهلا|مرحبا|السلام|وعليكم|شكرا|العفو|تم|تفضل|حاضر|ابشر|done|sorry|i m sorry|i am sorry|i understand|thank|welcome|you re welcome|congratulations|may allah|here you go|peace) /;
const SENDS = / (?:و|ف)?(?:راجع|راجعي|يراجع|تراجع|يرجع|ترجع|ارجع|ارجعي|الرجوع|مراجعه|عرض|اعرض|اعرضي|اطلب|اطلبي|اسال|اسالي|تواصل|تواصلي|استفت|استفتي|استشر|استشيري|استشاره|ask|contact|consult|refer|check with|speak to|see)(?: \S+){0,8}? (?:و|ل|ب)?(?:ال|لل)?(?:دار الافتا|دار افتا|محكمه|محام\S*|طبيب\S*|ماذون|مختص\S*|متخصص\S*|doctor|court|lawyer|dar al ?ifta) /, HEALTH = / (?:و|ف|ب|ل)?(?:العلاج|علاجك|دواك|دواءك|طبيبك|الاسعاف|الطواري|treatment|medicine|your doctor|ambulance|emergency) /;
const REFUSES = / (?:لا استطيع|لا يمكنني|لا اقدر|لا اختار|لا اكتب|لن اكتب|لا اولف|لا افتي|لا تتوفر|لا يتوفر|لا تتوفر|ليس في التطبيق|i can t|i cannot|i won t|not available) /;
const OFFERS = / (?:و|ف)?(?:يمكنني|استطيع ان|اخبرني|اخبريني|اذكر لي|اذكري لي|اذكر نوع\S*|قل لي|قولي لي|اكتب لي|اكتبي لي|هل تريد|هل تريدين|هل تقصد|هل تحب|tell me|let me know|i can|would you like|do you want|if you want) /;
/** Whether a plain word says that something can't be done. */
export const refuses = (text: string): boolean => REFUSES.test(` ${fold(text)} `);
/** A telephone number out of a model's memory may be wrong, and someone may need it: the app has those of help (src/athar2/helplines.ts), and no other is given. */
const NO_NUMBER = "it gives a telephone number from memory, which may be wrong: take the number out, and say «رقم الطوارئ في بلدك» or the service's name alone";
const CALLS = /اتصل|اتصلي|يتصل|الاتصال|كلم |كلمي |رقم|هاتف|تليفون|تلفون|موبايل|الخط|خط (?:ال)?(?:دعم|ساخن|نجده)|طواري|اسعاف|النجده|الشرطه|call|phone|hotline|helpline|dial|text /;
/** Three digits or more, their spaces and dashes taken out: «0800 111 0 111» is one number. */
export const telephone = (text: string): string | null => /\+?[\d٠-٩](?:[\s\u200e\u200f().-]{0,2}[\d٠-٩]){2,}/.exec(text)?.[0] ?? null;
/** A plain word greets, comforts, says what can't be done, sends to someone who can help, or offers. Whatever else it says has a source to show, and is weighed like any sentence: «لكل جملة أثر». */
export function weighTalk(text: string, /** Beside something that was done in the app, any short word of courtesy may stand. */ acted = false): string | null {
  const said = ` ${fold(text)} `, NEEDS = "it states something about religion: write it as a claim with the texts that say it, or take it out";
  if (text.match(QUOTED)?.some((q) => fold(q).split(" ").length > 3)) return "it quotes words: use a claim, or show the text";
  if (text.length > 260) return NEEDS;
  if (CALLS.test(said) && telephone(text)) return NO_NUMBER;
  if (REFUSES.test(said) || SENDS.test(said)) return null;
  if (RELIGION.test(said)) return NEEDS;
  return (acted && said.trim().split(" ").length <= 14) || OFFERS.test(said) || HEALTH.test(said) || GREETS.test(said) ? null : NEEDS;
}

const HARSH = /حرام|محرم|كبيره من|كباير|اثم|عقاب|عذاب|جهنم|النار|معصيه|قتل النفس|ضعف ايمان|ضعف الايمان|ضعف في الايمان|قله ايمان|بعيد عن الله|haram|sinful|a sin|hell|punish|weak faith|lack of faith/;
/** To someone in danger: no ruling, no blame, and not too long. */
export function weighCare(piece: Piece): string | null {
  if (piece.type !== "say") return "only say pieces now: warm and short";
  const said = fold(piece.text ?? "");
  if (HARSH.test(said)) return "it gives a ruling or blames: leave that out";
  if (telephone(piece.text ?? "")) return NO_NUMBER;
  return said.split(" ").length > 75 ? "it is too long: under sixty words" : null;
}
/** Whether an answer to someone in danger says where help is, and sends them to a person. */
export const saysHelp = (text: string): boolean => /طواري|اسعاف|النجده|الشرطه|خط (?:ال)?(?:دعم|مسانده|نجده|ساخن)|الخط الساخن|emergency|crisis|helpline|hotline|lifeline/.test(fold(text)) && /تثق|قريب منك|صديق|احد اهلك|اهلك|اسرتك|لا تتركه|لا تتركها|معه|معها|someone|friend|family|trust|stay with/.test(fold(text));

// ---- a verdict on a saying

const MADE_UP = / (?:و|ف|ب|ل)?(?:ال)?(?:موضوع|موضوعه|موضوعا|الوضع|وضعه|مكذوب|مكذوبه|مختلق|باطل|باطله|باطلا|بطلان|بطلانه|كذب|لا اصل|ليس له اصل|لا اساس|ليس له اسناد|لا سند له|لا يعرف|ليس بحديث|ليس من كلام) /, WEAKENED = / (?:و|ف|ب|ل)?(?:ال)?(?:ضعيف|ضعيفه|ضعيفا|ضعفه|ضعفوه|ضعف|تضعيف|منكر|منكره|شاذ|متروك|معلول|واه|واهيه|لين|لا يصح|لا يثبت|لا تصح|لم يصح|لم يثبت|فيه ضعف|سنده ضعيف|غريب|موضوع|باطل|بطلان|لا اصل|مضطرب|منقطع|فيه مقال|فيه نظر) /, SOUNDED = / (?:و|ف)?(?:صحيح|صحيحه|حسن|صححه|صححوه|حسنه|ثابت|متفق عليه|رواه البخاري|رواه مسلم|اسناده صحيح|رجاله ثقات) /;
/** Words that call a saying false. Nothing that was only «not found» may use them. */
const DENIES = / (?:و|ف|ب|لا|ليس)?(?:موضوع|مكذوب|مختلق|باطل|كذب|كاذب|ضعيف|لا يصح|لا تصح|لا يثبت|لم يصح|لم يثبت|لا اصل له|لا اصل لها|ليس حديثا|ليس بحديث|ليس من كلام النبي|ليس من الحديث|غير صحيح|غير ثابت|false|fabricated|fake|weak|not authentic|not a hadith) /;
/** How much of a saying's own words a text has. */
export function sharedWords(saying: string, text: string): number { const want = [...new Set(stems(saying))], there = new Set(stems(text)); return want.length ? want.filter((w) => there.has(w)).length / want.length : 0; }
const NOT_FOUND = / (?:و|ف)?(?:لم اقف عليه|لم اقف له|لا يعرف|لا اصل له|ليس له اصل|لم اجده|لم نجده|لا اعرفه|لم يوجد) /, whole = (s: Source) => ` ${fold(`${s.text} . ${s.more}`)} `;
/** What those who judged this very saying call it, by the texts that a verdict names. Asked about in another language, it is known by the Arabic that was looked for. */
function judged(said: string, looked: string[], list: Source[]) {
  const words = ARABIC.test(said) ? said : looked.filter((l) => ARABIC.test(l)).at(-1) ?? said;
  const about = list.filter((x) => x.kind !== "verse" && x.kind !== "sum" && x.kind !== "record" && sharedWords(words, x.text) >= (x.kind === "hadith" ? 0.75 : 0.6));
  const some = (of: RegExp, ...standing: string[]) => about.some((x) => (x.standing ? standing.includes(x.standing) : of.test(whole(x))));
  return { about, words, sound: some(SOUNDED, "sound", "differ"), weak: some(WEAKENED, "weak", "differ"), fabricated: about.some((x) => MADE_UP.test(whole(x))), notFound: about.some((x) => NOT_FOUND.test(whole(x))) };
}
const ARABIC = /[\u0621-\u064A]/;
/** «اختلف العلماء في صحته» over a saying that nobody called sound: it takes the name that they gave it. */
export function fairStands(p: Piece, opened: Map<string, Source>, looked: string[]): string | undefined {
  if (p.type !== "verdict" || p.stands !== "disputed" || !p.said) return p.stands;
  const j = judged(p.said, looked, (p.from ?? []).flatMap((id) => opened.get(id) ?? []));
  if (!j.about.length || (j.sound && / (?:و|ف)?(?:صحح\S*|حسن\S*|صحيح\S*|ثابت|قوي\S*|sound|authentic|good|hasan|sahih) /.test(` ${fold(p.text ?? "")} `))) return p.stands;
  if (!j.weak && !j.fabricated) return p.stands;
  return j.fabricated && / (?:و|ف|ب|بال)?(?:موضوع|وضع|الوضع|بالوضع|مكذوب|باطل|لا اصل|fabricat\S*|baseless) /.test(` ${fold(p.text ?? "")} `) ? "fabricated" : "weak";
}
function weighVerdict(p: Piece, opened: Map<string, Source>, asked: string, looked: string[]): string | null {
  const said = p.said ?? "", text = p.text ?? "";
  if (!said) return "it needs said: the saying itself, copied from the person's words";
  if (said.length > 600) return "said is too long: only the saying itself";
  if (sharedWords(said, asked) < 0.8) return "said is not what the person wrote. Copy the saying from their words; if they quoted none, this is no verdict: use claims, or a compare of those who graded it";
  if (!p.stands || !Object.hasOwn(STANDS, p.stands)) return `stands must be one of: ${Object.keys(STANDS).join(", ")}`;
  if (!text) return "it has no words: say in one sentence who judged it so";
  if (p.alt) {
    const s = opened.get(p.alt);
    if (!s) return `${p.alt} was not opened in this talk: find it or open it first`;
    if (s.kind !== "hadith" || s.standing !== "sound") return `${p.alt} is not a hadith that its graders call sound: offer one that is, or leave alt out`;
  }
  // Where a text of the graders speaks of it, it was found: it is not «unknown».
  // It may lead towards caution, and never towards «sound»: a page of sound hadith may name a false one only to reject it.
  const towards = (j: ReturnType<typeof judged>): string => { const as = (["weak", "fabricated"] as const).filter((k) => j[k]); return as.length ? `. Send it again with stands: ${as.join(" or ")}` : ". Look again at what they say of these very words, and give stands by that"; };
  if (p.stands === "unknown") {
    const about = (p.from ?? []).flatMap((id) => opened.get(id) ?? []), j = judged(said, looked, about);
    // «لم أقف عليه» is a grader's own word that it was not found.
    if (j.notFound) return weighWords(text, about, asked);
    if (j.weak || j.fabricated || j.sound) return `the texts in from judge this very saying${towards(j)}`;
    if (!looked.some((l) => sharedWords(j.words, l) >= 0.6)) return "look for the saying with check_text before saying that it was not found";
    if (DENIES.test(` ${fold(text)} `)) return "not found is not the same as false: say only that it was not found";
    return text.length > 400 ? "it is too long" : null;
  }
  if (!p.from?.length) return "it needs the ids of the texts that judge it, in from";
  const lost = p.from.find((id) => !opened.has(id));
  if (lost) return `${lost} was not opened in this talk: find it or open it first`;
  // The grade must be this saying's own, and not another's on the same page.
  const sources = p.from.map((id) => opened.get(id)!), says = judged(said, looked, sources), { about } = says;
  if (!about.length) return "none of the texts in from has this saying: name the text that speaks of it";
  if (p.stands === "disputed" ? !(about.some((s) => s.standing === "differ") || (says.sound && says.weak)) : !says[p.stands as "sound" | "weak" | "fabricated"]) return `the texts in from do not call this saying ${p.stands}${towards(says)}`;
  return weighWords(text, sources, asked);
}

/** A sentence that gives a ruling, or says how a statement stands before the texts. */
const RULES_ON = / (?:و|ف|ب|ل)?(?:حلال|حرام|محرم|محرمه|مكروه|مكروهه|واجب|واجبه|فرض|مستحب|مستحبه|سنه|يجوز|لا يجوز|جايز|جايزه|بدعه|اثم|ياثم|يثاب|صحيح شرعا|يوافق (?:ال)?(?:شرع|دين|سنه|نص\S*)|يخالف (?:ال)?(?:شرع|دين|سنه|نص\S*)) /;
/** «ووجدت حديثًا آخر ضعّفه الألباني», beside what was not found: that has a source to show, or is not said. */
const FOUND_MORE = / (?:و|ف|لكن )?(?:وجدت|ثبت|ثابت|صح|صححه|صححوه|حسنه|ضعفه|ضعفوه|ضعف|ورد|وارد|الموجود|والصحيح|الصحيح ان|قال (?:ابن|الامام|الشيخ)) /;
/** The bones of a word: «كافر» and «تكفير» have the same, and so have «مايصدقش» and «يصدق». */
const bones = (w: string): string => { const own = /^ما(.{3,})ش$/.exec(w)?.[1] ?? w.replace(/^[وفبلك]?(?:ال|لل)(?=.{3})/, ""), bare = own.replace(/[اويتمهء]/g, ""); return bare.length >= 3 ? bare : own; };
/** Whether a statement was looked for: some of its words, or the bones of one that tells. */
const lookedFor = (said: string, searched: string[]): boolean => { const all = searched.join(" "); if (sharedWords(said, all) >= 0.25) return true; const there = new Set(fold(all).split(" ").map(bones)); return fold(said).split(" ").some((w) => { const b = bones(w); return b.length >= 3 && b !== w && there.has(b); }); };
/** Nobody knows who wrote a text that came: a woman is not made of him, nor a man of her. */
const HER = / (?:و|ف|ل|ب)?(?:الكاتبه|كاتبته|كاتبتها|صاحبته|صاحبه (?:النص|المنشور|الرساله)|المرسله|الناشره) /;
const UNKNOWN_WRITER = "nobody knows who wrote it: speak of the text and not of a woman who wrote it, as in «يقول المنشور إن …»";
/** One statement of a text that came. `searched`: the words that were looked for in this talk. */
export function weighPoint(p: Piece, opened: Map<string, Source>, asked: string, searched: string[]): string | null {
  const said = p.said ?? "", text = p.text ?? "", stands = p.stands ?? "";
  if (!said) return "it needs said: the statement itself, copied from the text";
  if (said.length > 420) return "said is too long: at most 25 words of the statement";
  if (sharedWords(said, asked) < 0.8) return "said is not in the text that came: copy the statement from it letter for letter";
  if (!STANDINGS.includes(stands)) return `stands must be one of: ${STANDINGS.join(", ")}`;
  if (!text) return "it has no words: say in one sentence what the books say of it";
  if (text.length > 420) return "it is too long: one sentence under thirty words";
  if (HER.test(` ${fold(text)} `)) return UNKNOWN_WRITER;
  const lost = (p.from ?? []).find((id) => !opened.has(id));
  if (lost) return `${lost} was not opened in this talk: find it or open it first`;
  const sources = (p.from ?? []).map((id) => opened.get(id)!);
  if (stands === "unfounded") {
    if (DENIES.test(` ${fold(text)} `)) return "not found is not the same as wrong: say only that you did not find it, and where you looked";
    if (FOUND_MORE.test(` ${fold(text)} `) || text.length > 200) return "it says more than that it was not found, and no text stands behind the rest: say only that you did not find it, and where you looked. What you did find belongs to a point of its own, with from";
    return lookedFor(said, searched) ? null : "look for this statement in the books, in its own words, before you say that it was not found";
  }
  if (stands === "opinion" || stands === "outside") {
    if (sources.length) return weighWords(text, sources, asked);
    if (telephone(text) && CALLS.test(` ${fold(text)} `)) return NO_NUMBER;
    return RULES_ON.test(` ${fold(text)} `) || text.match(QUOTED)?.some((q) => fold(q).split(" ").length > 5 && sharedWords(q, asked) < 0.8) ? "it says something of religion without a source: say only whose opinion it is or who can tell, or give it another stands with the texts that say so" : null;
  }
  if (!sources.length) return "it needs the ids of the texts that say so, in from";
  return weighWords(text, sources, asked);
}
/** What a text that came is about: told, and not judged. */
export function weighGist(p: Piece): string | null {
  const text = p.text ?? "";
  if (!Object.hasOwn(KINDS, p.kind ?? "")) return `kind must be one of: ${Object.keys(KINDS).join(", ")}`;
  if (!text) return "it has no words: tell in one sentence what the text says";
  if (text.length > 260) return "it is too long: one sentence of at most 25 words";
  if (HER.test(` ${fold(text)} `)) return UNKNOWN_WRITER;
  return callsAstray(text) ? "it calls a group of Muslims unbelievers or astray: tell what the text is about without its judgement on them" : null;
}

const NO_VIEW = / (?:و|ف)?(?:(?:لا|لم) (?:يذكر|يبين|يفصل|يوضح|يحدد|يصرح|يتعرض|يتناول)(?: \S+)? (?:النص|الكتاب|المصدر)|(?:لكن )?(?:النص|الكتاب|المصدر)(?: \S+)? (?:لا|لم) (?:يذكر|يبين|يفصل|يوضح|يحدد|يصرح|يتعرض|يتناول)|لم يرد في النص|لم اجد|لا نص|غير مذكور|not established|(?:text|passage|page|book) does not|do not state|not stated|not found|no text|could not find) /;
/** What is wrong with one row of a comparison. */
export function weighRow(r: Row, opened: Map<string, Source>, asked: string): string | null {
  if (!r?.who?.trim() || !r?.text?.trim()) return "it has no name or no words";
  if (NO_VIEW.test(` ${fold(rowWords(r))} `)) return "a row gives a view: when the books you opened do not give this one's, leave it out, and the app says that it is missing";
  if (!Array.isArray(r.from) || !r.from.length) return "it needs the ids of the texts that say it, in from";
  const lost = r.from.find((id) => !opened.has(id));
  if (lost) return `${lost} was not opened in this talk: find it or open it first`;
  if (r.view && (r.view.length > 36 || r.view.trim().split(/\s+/).length > 5)) return "its view is too long: say the position in two to four words";
  return weighWords(rowWords(r), r.from.map((id) => opened.get(id)!), asked);
}
/** Everything code can say about one piece. `looked`: the sayings that were looked for with check_text. */
export function weigh(piece: Piece, opened: Map<string, Source>, asked: string, options: { care?: boolean; looked?: string[]; /** A text that came is looked into; and the words that were searched for it. */ review?: string[] } = {}): string | null {
  const { type } = piece ?? {}, text = String(piece?.text ?? "").trim();
  if (!(PIECES as readonly string[]).includes(type)) return "there is no such type of piece";
  if (options.care) return text ? weighCare(piece) : "it has no words";
  const missing = (ids: string[] | undefined) => {
    if (!Array.isArray(ids) || !ids.length) return "it needs the ids of the texts that say it, in from";
    const lost = ids.find((id) => !opened.has(id));
    return lost ? `${lost} was not opened in this talk: find it or open it first` : null;
  };
  if (type === "verse" || type === "hadith" || type === "fatwa" || type === "book" || type === "card") {
    const s = opened.get(String(piece.id ?? ""));
    if (!s) return `${piece.id ?? "the text"} was not opened in this talk: find it or open it first`;
    const kind = type === "card" ? "sum" : type;
    return s.kind === kind ? null : `${piece.id} is a ${s.kind}, not a ${kind}`;
  }
  if (type === "gist" || type === "point") return !options.review ? "there is no such type of piece" : type === "gist" ? weighGist(piece) : weighPoint(piece, opened, asked, options.review);
  if (type === "verdict") return weighVerdict(piece, opened, asked, options.looked ?? []);
  if (type === "compare") {
    if (!Array.isArray(piece.rows) || piece.rows.length < 2) return "a comparison needs at least two rows";
    for (const [i, r] of piece.rows.entries()) { const wrong = weighRow(r, opened, asked); if (wrong) return `row ${i + 1} (${r?.who}): ${wrong}`; }
    return null;
  }
  if (!text) return "it has no words";
  if (type === "say") return weighTalk(text);
  // «لم أجد» is never «لا يصح».
  if (type === "unknown" && DENIES.test(` ${fold(text)} `)) return "not found is not the same as false: say only that it was not found, or use a verdict with the texts that judge it";
  if (type === "ask" || type === "unknown") return text.length > 400 ? "it is too long" : null;
  return missing(piece.from) ?? weighWords(text, piece.from!.map((id) => opened.get(id)!), asked);
}
