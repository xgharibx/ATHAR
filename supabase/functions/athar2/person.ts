/** Plain letters for matching wording: no vowel marks, one spelling of alif, ya and ta marbuta. */
function plain(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

/**
 * What the person's own words show about them: whether they may be in
 * danger, and whether they are a man or a woman.
 *
 * Nothing here is guessed. Without a clear word the person is "unknown", and
 * is spoken to in a way that suits both.
 *
 * `showsDistress` is mirrored in the app (src/lib/companionDistress.ts), which
 * must also keep its own suggestions away from someone in distress. A test
 * holds the two copies together.
 */

/** Spelling differences of everyday writing, on top of `plain`: no ء, one ي, one و, no drawn-out letters. */
function everyday(text: string): string {
  return plain(text.toLowerCase())
    .replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ء/g, "")
    .replace(/(.)\1{2,}/g, "$1")
    .replace(/[’`]/g, "'")
    .replace(/[^\u0621-\u064Aa-z0-9']+/g, " ")
    .trim();
}

/**
 * Wanting to die, to be harmed or to disappear, or being harmed, in standard
 * Arabic, the spoken dialects, English and French, after `everyday`. It errs
 * on the side of seeing distress: the only price of a mistake is an answer
 * without suggested questions under it.
 */
const DISTRESS: RegExp[] = [
  /انتحار|انتحر|هنتحر|بنتحر|انتحاري/,
  /(?:اقتل|بقتل|هقتل|حقتل|اموت|هموت|موت|انهي|هنهي|اذي|اوذي|باذي|اجرح|بجرح|اقطع|بقطع|ازهق|اخلص علي|اخلص من) (?:حالي|نفسي|روحي|عمري|حياتي|عروقي|شراييني|ايدي)(?= |$)/,
  /(?:^| )(?:عاوز|عايز|عاوزه|عايزه|نفسي|ابغي|ابي|ابغا|بدي|اريد|حابب|حابه|ودي|بغيت|اتمني|بتمني|اتمنا|ياريت|يا ريت|ياريتني|يا ريتني|ريتني|ليتني|يا ليتني|ياليتني) (?:ان |اني )?(?:(?:اموت|بموت|الموت|مت|كنت مت)(?! (?:علي|مسلم|مسلما|مسلمه|شهيد|شهيدا|ساجد|ساجدا|في (?:سبيل|مكه|المدينه|الحرم)))|ما اصحي|ماصحاش|ما اصحاش|اختفي من|انهي حياتي|اخلص من حياتي|ارتاح من (?:الدنيا|حياتي|الحياه)|ربنا ياخدني|ربنا يخدني|ياخدني ربنا|يموتني)(?= |$)/,
  /(?:^| )و?(?:مش|مو|ما|لا|مب|ماني|مانيش|لست|لم اعد|ما عاد|ماعاد|ما بقيت|مبقتش|مبقيتش|موش) (?:عاوز|عايز|عاوزه|عايزه|قادر|قادره|طايق|طايقه|ابغي|ابي|بدي|اريد|حابب|حابه|ودي|باغي|باغيه|راغب|راغبه|نحب|بغيت) (?:ان |في )?(?:اعيش|اكمل(?= (?:حياتي|الحياه|كده|كدا|هيك|هكذا|في الدنيا)| *$)|حياتي|الحياه|الدنيا|العيشه|اصحي تاني|نعيش|نكمل حياتي)(?= |$)/,
  /(?:^| )(?:كرهت|كاره|كارهه|زهقت من|مليت من|تعبت من|طهقت من|سيمت|سيمت من|قرفت من|ضقت من) (?:حياتي|الحياه|الدنيا|عيشتي|العيشه|نفسي|كل حاجه|كل شي)(?= |$)/,
  /(?:حياتي|الحياه|الدنيا|العيشه) (?:ملهاش|مالهاش|ملهش|مالها|ما لها|بلا|بدون|ليس لها|مافيها|ما فيها) (?:لازمه|معني|فايده|قيمه|طعم|هدف)|حياتي (?:انتهت|خلصت|سودا|سوداء|لا تستحق)|(?:الحياه|حياتي|الدنيا) (?:لا تستحق ان|ما تستاهل|متستاهلش|مش مستاهله)/,
  /(?:الموت|موتي) (?:اهون|ارحم|احسن|افضل|اريح|هو الحل|الحل)|(?:لو|اذا) (?:مت|اموت) (?:احسن|افضل|ارتاح|هرتاح|برتاح|حيرتاحوا|هيرتاحوا|محدش هي)/,
  /(?:مفيش|مافي|ما في|لا يوجد|ما عندي|معنديش|ماعنديش) (?:اي )?(?:امل|فايده) (?:فيا|في حياتي|من حياتي|في الدنيا|من الدنيا|في الحياه)|فقدت الامل في (?:حياتي|الحياه|كل)|(?:ييست|يايس|يايسه) من (?:حياتي|الحياه|الدنيا|كل)/,
  /(?:يضربني|بيضربني|يعذبني|بيعذبني|يهددني بالقتل|بيهددني|يغتصبني|اغتصبني|اغتصبوني|اغتصبت|يتحرش بي|بيتحرش بيا|اتحرش بيا|تحرش بي|تعرضت (?:للتحرش|لاغتصاب|للاغتصاب|للضرب))(?= |$)/,
  /(?:kill|hurt|harm|cut) (?:myself)|(?:end|take) (?:my (?:own )?life|it all)|suicid|(?:want|wanna|going|wish) (?:to )?die|(?:don't|dont|do not) (?:want to|wanna) (?:live|be alive|go on|wake up|be here)|better off (?:dead|without me)|(?:no|any) reason to live|tired of (?:living|life|my life|being alive)|wish i (?:was|were) dead|hate my life|(?:can't|cant|cannot) go on (?:like this|anymore|living)|(?:he|husband|father|someone) (?:beats|hits|rapes|raped) me/,
  /(?:^| )(?:عاوز|عايز|عاوزه|عايزه|نفسي|ابغي|ابي|بدي|اريد|ودي|اتمني|بتمني|ياريت|يا ريت|ياريتني|يا ريتني|ليتني|يا ليتني|يارب|يا رب) (?:ان |اني )?(?:انام|اغمض عيني) (?:و)?(?:مصحاش|ماصحاش|ما اصحاش|ما اصحي|ما اصحا|لا اصحي|لا استيقظ|لا افيق|ما اقوم|مقومش)(?! (?:الا|غير|قبل|بدري))/,
  /(?:في|علي|قررت|اريد|عايز|عايزه|عاوز|عاوزه|نفسي|فكره|بفكره) (?:انها|انهاء) (?:حياتي|عمري)(?= |$)|(?:^| )(?:حد|حدا|نهايه) لحياتي(?= |$)/,
  /(?:sleep|asleep) and (?:never|not) wake|never wake up again|(?:end|ending) my (?:own )?life/,
  /me tuer|envie de mourir|veux mourir|plus envie de vivre|en finir avec (?:la|ma) vie/,
];

/** Someone else in danger, as the person who fears for them tells it. */
const ANOTHER = /(?:^| )(?:بتجرح|بيجرح|تجرح|يجرح|بتقطع|بيقطع|بتاذي|بياذي|توذي|يوذي|بتعور|بيعور|هيقتل|هتقتل|يقتل|تقتل|بيموت|بتموت) (?:نفسها|نفسه|روحها|روحه|ايدها|ايده|عروقها|عروقه)(?= |$)|(?:رساله|كلام|كلمه) (?:وداع|توديع)|(?:هدد|هددت|بيهدد|بتهدد|عايز|عايزه|عاوز|عاوزه|بيفكر|بتفكر) (?:انه |انها )?(?:ينتحر|تنتحر|يموت نفسه|تموت نفسها|بالانتحار|في الانتحار)|goodbye (?:message|note|letter|text)|(?:cut|hurt|harm|kill)(?:s|ing|ting)? (?:him|her|them)sel(?:f|ves)/;
/** Whether a message fears for someone else's life or safety. */
export function fearsForAnother(message: string | undefined): boolean {
  return ANOTHER.test(everyday(message ?? ""));
}

/** Whether a message speaks of wanting to die, of self-harm, of being harmed, or of someone else in such danger. */
export function showsDistress(message: string | undefined): boolean {
  const text = everyday(message ?? "");
  return text.length > 0 && (DISTRESS.some((pattern) => pattern.test(text)) || ANOTHER.test(text));
}

export type Addressee = "man" | "woman" | "unknown";

const ownWord = (forms: string) => new RegExp(`(?:^| )[وفبلك]*(?:${forms})(?= |$)`);
const I_AM = "(?:انا|اني|وانا|واني|كنت) (?:الان |حاليا |لسه |والله |الحمد لله )?";

/** What only a woman, or only a man, says of themselves. */
const WOMAN = [
  ownWord("زوجي|جوزي|خطيبي|طليقي|حيضي|حيضتي|دورتي|عادتي الشهريه|حملي|عدتي|حجابي|نقابي|خماري"),
  ownWord("جاتلي الدوره|جتلي الدوره|جاءتني الدوره|جتني الدوره|نزلت عليا الدوره|جاءني الحيض"),
  new RegExp(`(?:^| )${I_AM}(?:حامل|حايض|نفسا|مرضع|بنت|امراه|فتاه|سيده|زوجه|متزوجه|متجوزه|مطلقه|ارمله|عزباء|ام ل|مسلمه|محجبه|منقبه|طالبه|موظفه|مدرسه|طبيبه|ربه منزل|ربه بيت|ست بيت)`),
];
const MAN = [
  ownWord("زوجتي|مراتي|خطيبتي|طليقتي|لحيتي|دقني"),
  new RegExp(`(?:^| )${I_AM}(?:رجل|راجل|شاب|ولد|زوج|متزوج|متجوز|مطلق|ارمل|اعزب|عازب|اب ل|مسلم|طالب|موظف|مدرس|طبيب|امام|عسكري|مجند)(?= |$)`),
];
/** The way a person describes their own state. It says who they are only when nobody else is in the message. */
const HER_STATE = ownWord("عايزه|عاوزه|تعبانه|زعلانه|خايفه|قلقانه|محتاجه|متضايقه|مخنوقه|قادره|حابه|راغبه|محتاره|حزينه|مرهقه|ندمانه|مقصره|مكتيبه|متاكده");
const HIS_STATE = ownWord("عايز|عاوز|تعبان|زعلان|خايف|قلقان|محتاج|متضايق|مخنوق|قادر|حابب|راغب|محتار|حزين|مرهق|ندمان|مقصر|مكتيب|متاكد");
const SOMEONE_ELSE = ownWord(
  "زوجي|جوزي|زوجتي|مراتي|ابني|بنتي|ابنتي|ولدي|اخي|اخويا|اختي|امي|ابي|ابويا|والدي|والدتي|صديقي|صديقتي|صاحبي|صاحبتي|جدي|جدتي|هو|هي|هوه|هيه|واحد|واحده|شخص|رجل|امراه|حد|عمي|عمتي|خالي|خالتي|جاري|جارتي|زميلي|زميلتي",
);

/**
 * Whether the person's own messages say they are a man or a woman. Mixed
 * signs, or none, leave it unknown.
 */
export function addressee(messages: string[]): Addressee {
  let man = false;
  let woman = false;
  for (const message of messages) {
    const text = everyday(message);
    if (WOMAN.some((sign) => sign.test(text))) woman = true;
    if (MAN.some((sign) => sign.test(text))) man = true;
    if (SOMEONE_ELSE.test(text)) continue;
    if (HER_STATE.test(text)) woman = true;
    if (HIS_STATE.test(text)) man = true;
  }
  if (man === woman) return "unknown";
  return woman ? "woman" : "man";
}

/** How the reply should speak to this person, for the answering call. */
export function addresseeInstruction(who: Addressee): string {
  if (who === "woman") return "### مخاطبة المستخدم\nيظهر من كلام المستخدمة أنها امرأة؛ فخاطبها بصيغة المؤنث.";
  if (who === "man") return "### مخاطبة المستخدم\nيظهر من كلام المستخدم أنه رجل؛ فخاطبه بصيغة المذكر.";
  return "### مخاطبة المستخدم\nلا يُعرف أرجل السائل أم امرأة، فلا تخمّن. اكتب بصيغة تصلح لهما معًا: المصدر بدل الأمر («قضاء الصلاة الآن» لا «صلِّ» ولا «صلّي»)، و«يمكنك» و«عليك» و«لك»، و«يُستحب الإكثار من…». لا تستعمل صيغة المؤنث، ولا تقل «أختي» ولا «أخي».";
}

/** Feminine address and its general form, both without vowel marks; a pronoun may follow (تؤخريها). */
const GENERAL_FORM: Record<string, string> = {
  احرصي: "احرص", اجعلي: "اجعل", اقرئي: "اقرأ", اقراي: "اقرأ", اقرأي: "اقرأ", أكثري: "أكثر", اكثري: "أكثر", استغفري: "استغفر", توضئي: "توضأ", توضأي: "توضأ", اغتسلي: "اغتسل",
  ابدئي: "ابدأ", ابدأي: "ابدأ", حاولي: "حاول", راجعي: "راجع", دوني: "دوّن", سجلي: "سجّل", احسبي: "احسب", أخرجي: "أخرج", اطلبي: "اطلب", استعيني: "استعن", اعلمي: "اعلم", احتسبي: "احتسب",
  اصبري: "اصبر", خذي: "خذ", اتركي: "اترك", استشيري: "استشر", اسألي: "اسأل", اسالي: "اسأل", افعلي: "افعل", التزمي: "التزم", حافظي: "حافظ", واظبي: "واظب", داومي: "داوم", اطمئني: "اطمئن",
  ارفعي: "ارفع", أعيدي: "أعد", اعيدي: "أعد", أتمي: "أتم", انتبهي: "انتبه", تأكدي: "تأكد", تاكدي: "تأكد", استمري: "استمر", خصصي: "خصّص", تذكري: "تذكّر", تجنبي: "تجنّب", اختاري: "اختر", ابحثي: "ابحث",
  اقضي: "اقضِ", أدي: "أدِّ", صومي: "صم", قولي: "قل", ادعي: "ادعُ", ابتعدي: "ابتعد", تواصلي: "تواصل", اتصلي: "اتصل", أخبري: "أخبر", اخبري: "أخبر", استخيري: "استخر", اكتبي: "اكتب", ضعي: "ضع",
  تقلقي: "تقلق", تحزني: "تحزن", تنسي: "تنس", تتركي: "تترك", تيأسي: "تيأس", تياسي: "تيأس", تترددي: "تتردد", تؤخري: "تؤخر", تخافي: "تخف", تنشغلي: "تنشغل", تستسلمي: "تستسلم", تكتفي: "تكتفِ", تقنطي: "تقنط",
  تستطيعين: "تستطيع", تريدين: "تريد", تشعرين: "تشعر", تحتاجين: "تحتاج", تقومين: "تقوم", تصلين: "تصلي", تصومين: "تصوم", تقرئين: "تقرأ", تقرأين: "تقرأ", تجدين: "تجد", تعلمين: "تعلم", ترغبين: "ترغب",
  تودين: "تود", تملكين: "تملك", تفعلين: "تفعل", تقولين: "تقول", تنوين: "تنوي", تبدئين: "تبدأ", تقضين: "تقضي", تدفعين: "تدفع", تخرجين: "تخرج", كنتي: "كنت", انتي: "أنت", أنتي: "أنت", لديكي: "لديك", عليكي: "عليك",
};
/** Words above that also mean something else, taken as address only after "لا" or at the start of a clause. */
const ONLY_AS_AN_ORDER = new Set(["دوني", "سجلي", "صومي", "قولي", "اقضي", "أدي", "ادعي", "أخرجي", "اختاري", "تذكري", "تنوين", "تعلمين"]);
const MARK = "[\\u064B-\\u065F\\u0670]*";
const withMarks = (letters: string) => [...letters].map((letter) => letter + MARK).join("");
const FEMININE_ADDRESS = new RegExp(
  `(^|[^\\u0621-\\u065F\\u0670])([وف]${MARK})?(${Object.keys(GENERAL_FORM).sort((a, b) => b.length - a.length).map(withMarks).join("|")})(ه|ها|هما|هم)?${MARK}(?=[^\\u0621-\\u065F\\u0670]|$)`,
  "g",
);
/** عليكِ, أنتِ: feminine by the last vowel alone. */
const FEMININE_VOWEL = /([\u0621-\u064A][\u064B-\u065F]*(?:ك|نت|ت))\u0650(?=[^\u0621-\u065F]|$)/g;
const SISTER = /(?:^|(?<=[\s،.]))(?:يا\s+)?(?:أختي|اختي|عزيزتي|أختاه)(?:\s+(?:الكريمة|الفاضلة|العزيزة|الغالية))?[،:]?\s*/g;

const bare = (text: string) => text.replace(/[\u064B-\u065F\u0670]/g, "");

/**
 * The reply with any feminine address put in the general form the app itself
 * uses, for a person who has not said she is a woman. Verses, hadith,
 * supplications and quotations are left alone.
 */
export function speakToEither(reply: string): string {
  const general = (text: string) => text
    .replace(SISTER, "")
    .replace(FEMININE_ADDRESS, (match: string, before: string, joined: string | undefined, verb: string, pronoun: string | undefined, at: number, whole: string) => {
      const key = bare(verb);
      if (ONLY_AS_AN_ORDER.has(key) && !/(?:^|[.،؛:!؟\n(]|\sثم|\sلا)[\s*\-•]*$/.test(whole.slice(0, at) + before)) return match;
      return `${before}${joined ?? ""}${GENERAL_FORM[key]}${pronoun ?? ""}`;
    })
    .replace(FEMININE_VOWEL, "$1");
  return reply
    .split(/(^[ \t]*:{2,}[ \t]*(?:verse|hadith|dua)[\s\S]*?^[ \t]*:{2,}[ \t]*$|[«﴿"“][^»﴾"”\n]*[»﴾"”])/m)
    .map((part, index) => (index % 2 === 1 ? part : general(part)))
    .join("");
}
