/**
 * Whether a message speaks of wanting to die, of self-harm, or of being
 * harmed. «اسأل أثر» offers no suggested questions under an answer to such a
 * message.
 *
 * A copy of `showsDistress` in supabase/functions/athar2/person.ts, for the
 * suggestions the app makes by itself. tests/companionPerson.test.ts holds the
 * two together.
 */

/** Plain letters: no vowel marks, one spelling of alif, ya and ta marbuta. */
function plain(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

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
