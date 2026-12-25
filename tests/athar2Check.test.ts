/** «تحقّق قبل أن تنشر» on the phone alone: messages as people forward them, against the Quran and the 36,064 hadith the app carries. */
import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { apart, checkMessage, checkSaying, claimOf, type Finding, isSource, looksSent, standingOf, tidyMessage } from "../supabase/functions/athar2/check";
import { answer } from "../supabase/functions/athar2/engine";
import { Library } from "../supabase/functions/athar2/library";
import { modelNamed, nothing } from "../supabase/functions/athar2/models";
import type { Speaker } from "../supabase/functions/athar2/providers";
import type { Desk } from "../supabase/functions/athar2/tools";
import { fold } from "../supabase/functions/athar2/words";
import { adviceOf } from "../src/athar2/judge";
import { worthReading } from "../src/athar2/reading";

let books: Library;
beforeAll(async () => { books = await Library.open(async (name) => new Uint8Array(fs.readFileSync(`public/data/${name}`))); await checkSaying(books, "إن الله مع الصابرين", "quran"); }, 60_000);
/** «whole/sound bukhari:2014», with the words that are not in the text between brackets. */
const told = (f: Finding) => [`${f.found}${f.beside ? "+" : ""}${f.standing ? `/${f.standing}` : ""}`, f.items.map((i) => i.id).join(","), f.words.filter((w) => w.odd).map((w) => w.text).join(" ")].filter(Boolean).join(" | ");
const check = async (message: string) => (await checkMessage(books, message)).findings.map(told);

describe("a forwarded message", () => {
  it.each<[string, string, string[]]>([
    ["flowers, marks and a call to pass it on", "🌹 قال رسول الله ﷺ: «من صام رمضان إيمانًا واحتسابًا غُفر له ما تقدم من ذنبه» 🌹\nانشرها ولك الأجر", ["whole/sound | bukhari:2014"]],
    ["a saying with nothing around it", "قال رسول الله صلى الله عليه وسلم اطلبوا العلم ولو في الصين. انشروها تؤجروا", ["none"]],
    ["the name and hour that WhatsApp adds", "[12/03/2026, 10:22 ص] محمد: السلام عليكم يا جماعة\nعن النبي (ص) أنه قال: من قال سبحان الله وبحمده في يوم مائة مرة حطت خطاياه وإن كانت مثل زبد البحر\nرواه البخاري", ["whole/sound | bukhari:6405"]],
    ["a sound hadith, and one made up beside it", "🔴 عاجل وهام 🔴\nقال رسول الله ﷺ : (من قال حين يصبح وحين يمسي سبحان الله وبحمده مائة مرة لم يأت أحد يوم القيامة بأفضل مما جاء به إلا أحد قال مثل ما قال أو زاد عليه)\nرواه مسلم\n\nوقال عليه الصلاة والسلام: من أرسل هذه الرسالة إلى عشرين شخصًا سمع خبرًا سارًا خلال أربعة أيام\n\nأمانة في عنقك انشرها", ["whole/sound | muslim:2692", "none"]],
    ["words added to a sound hadith", "إذا مات الإنسان انقطع عنه عمله إلا من ثلاثة: إلا من صدقة جارية، أو علم ينتفع به، أو ولد صالح يدعو له، ومن نشر هذه الرسالة كتبت له صدقة جارية", ["part/sound | muslim:1631 | ومن نشر هذه الرسالة كتبت له صدقة جارية"]],
    ["two verses in a row", "قال تعالى: ﴿ومن يتق الله يجعل له مخرجا ويرزقه من حيث لا يحتسب﴾ صدق الله العظيم", ["verse | 65:2,65:3"]],
    ["two verses mixed into one", "قال الله تعالى: ومن يتوكل على الله يجعل له مخرجا", ["misquoted | 65:2 | يتوكل على"]],
    ["one word of an ayah changed", "قال تعالى: وعسى أن تكرهوا شيئا وهو خير لكم والله يعلم وأنتم لا تفهمون", ["misquoted | 2:216 | تفهمون"]],
    ["an ayah that is none", "قال تعالى: وكل من سار على الدرب وصل إلى ربه", ["not a verse"]],
    ["an ayah with today's spelling, and its place", "يقول الله تعالى في كتابه الكريم: يا أيها الذين آمنوا استعينوا بالصبر والصلاة إن الله مع الصابرين (البقرة: ١٥٣)", ["verse | 2:153"]],
    ["a whole surah, and the sender's words after it", "قل هو الله أحد الله الصمد لم يلد ولم يولد ولم يكن له كفوا أحد تعدل ثلث القرآن", ["verse+ | 112:1,112:2,112:3,112:4 | تعدل ثلث القرآن"]],
    ["a hadith qudsi brought as God's words", "قال الله تعالى: أنا عند ظن عبدي بي وأنا معه إذا ذكرني", ["whole/sound | bukhari:7405"]],
    ["an ayah and a hadith in one line", "قال الله عز وجل: ادعوني أستجب لكم، وقال النبي ﷺ: الدعاء هو العبادة", ["verse | 40:60", "whole/sound | tirmidhi:2969"]],
    ["an «و» typed apart", "انما الاعمال بالنيات و انما لكل امرئ ما نوى فمن كانت هجرته الى الله و رسوله فهجرته الى الله و رسوله", ["whole/sound | abudawud:2201"]],
    ["«صلّى الله عليه وسلّم» with no name", "بمناسبة شهر رجب المبارك\nقال صلى الله عليه وسلم: من صام يومًا من رجب كان كصيام سنة", ["none"]],
    ["a companion before the Prophet ﷺ", "عن أبي هريرة رضي الله عنه أن النبي صلى الله عليه وسلم قال: إن سورة من القرآن ثلاثون آية شفعت لرجل حتى غفر له وهي سورة تبارك الذي بيده الملك\nرواه أبو داود والترمذي", ["whole/sound | tirmidhi:2891"]],
    ["the sound narration speaks, not the weak one with the same words", "*من غشنا فليس منا*", ["whole/sound | muslim:101"]],
    ["a weak hadith is called weak", "الدعاء مخ العبادة", ["whole/weak | tirmidhi:3371"]],
    ["one that scholars differ over", "أبغض الحلال إلى الله الطلاق", ["whole/differ | abudawud:2178"]],
    ["a promise with nobody named is looked at too", "دعاء عظيم: من قاله ثلاث مرات غفر الله له ذنوب سبعين سنة ودخل الجنة بغير حساب", ["none"]],
  ])("%s", async (_, message, want) => { expect(await check(message)).toEqual(want); });

  it("never finds a few everyday words: «من قرأ» is no hadith", async () => {
    expect(await check("وصلتني الرسالة دي على الواتس: «قال رسول الله ﷺ: من قرأ سورة الواقعة كل ليلة لم تصبه فاقة أبدًا. انشرها تؤجر». انشرها؟")).toEqual(["none"]);
    for (const few of ["قال رسول الله ﷺ: من قرأ", "قال النبي: إن الله", "قال رسول الله ﷺ: يوم القيامة يا رسول الله"]) for (const f of await check(few)) expect(f.startsWith("whole"), few).toBe(false);
  });
  it.each(["لا تغضب", "الحرب خدعة", "الدين النصيحة", "البر حسن الخلق", "كل مسكر حرام"])("and still knows a saying of two or three words: «%s»", async (short) => { expect((await check(`قال رسول الله ﷺ: «${short}»`))[0]).toMatch(/^whole\/sound/); });
  it.each(["إنا أرسلناك بالحق بشيرا ونذيرا ولا تسأل عن أصحاب الجحيم", "قل إن افتريته فلا تملكون لي من الله شيئا هو أعلم بما تفيضون فيه", "إن رحمة الله قريب من المحسنين", "وإذ قال موسى لقومه يا قوم اذكروا نعمة الله عليكم", "الله لا إله إلا هو الحي القيوم لا تأخذه سنة ولا نوم", "إنما يخشى الله من عباده العلماء", "وقل رب زدني علما", "ألا بذكر الله تطمئن القلوب", "يا أيها الناس إنا خلقناكم من ذكر وأنثى", "وما أرسلناك إلا رحمة للعالمين", "إن مع العسر يسرا", "كل نفس ذائقة الموت"])("knows an ayah as people type it: %s", async (typed) => { expect((await check(`قال تعالى: ${typed}`))[0]).toMatch(/^verse \|/); });
  it("tells what asks to be passed on, and what it did not look at", async () => {
    const m = await checkMessage(books, "صباح الخير يا أهل الخير، يومكم سعيد\nقال ﷺ: الكلمة الطيبة صدقة\nأرسلها إلى عشرة ولا تجعلها تقف عندك"); expect(m.passOn).toBe(true); expect(m.findings.map(told)).toEqual(["whole/sound | bukhari:2989"]); expect(m.rest).toContain("صباح الخير");
    expect((await checkMessage(books, "الدين النصيحة")).passOn).toBe(false);
  });
  it("comes out clean of links, flowers and bold marks, with its own words untouched", () => {
    expect(tidyMessage("*تنبيه*  🌷🌷 _مهم_ https://wa.me/123\n\n\n\n☆☆ من صام رمضان")).toBe("تنبيه مهم\n\nمن صام رمضان");
    expect(apart("قال رسول الله ﷺ «لا تغضب» وقال «الكلمة الطيبة صدقة»").runs.map((r) => [r.pieces.map((p) => p.text).join(" / "), r.as])).toEqual([["لا تغضب", "hadith"], ["الكلمة الطيبة صدقة", "plain"]]);
  });
});

describe("sayings that are often passed on as hadith", () => {
  it.each(["اطلبوا العلم ولو في الصين", "حب الوطن من الإيمان", "اختلاف أمتي رحمة", "النظافة من الإيمان", "صوموا تصحوا", "المعدة بيت الداء والحمية رأس الدواء", "اعمل لدنياك كأنك تعيش أبدًا، واعمل لآخرتك كأنك تموت غدًا", "خير الأسماء ما حُمّد وعُبّد", "أول ما خلق الله نور نبيك يا جابر", "رجب شهر الله، وشعبان شهري، ورمضان شهر أمتي", "رجعنا من الجهاد الأصغر إلى الجهاد الأكبر", "يس قلب القرآن", "الجنة تحت أقدام الأمهات", "الساكت عن الحق شيطان أخرس", "من عرف نفسه فقد عرف ربه", "كما تكونوا يولى عليكم", "أدبني ربي فأحسن تأديبي", "من حج ولم يزرني فقد جفاني", "تفكر ساعة خير من عبادة سنة", "علموا أولادكم السباحة والرماية وركوب الخيل", "النظر إلى وجه علي عبادة", "ارحموا عزيز قوم ذل"])("«%s» is not said to be in the books", async (saying) => {
    expect(await check(`قال رسول الله ﷺ: «${saying}»`)).toEqual(["none"]);
  });
  it.each<[string, string]>([["لا يؤمن أحدكم حتى يحب لأخيه ما يحب لنفسه", "sound"], ["المسلم من سلم المسلمون من لسانه ويده", "sound"], ["من كان يؤمن بالله واليوم الآخر فليقل خيرا أو ليصمت", "sound"], ["الراحمون يرحمهم الرحمن ارحموا من في الأرض يرحمكم من في السماء", "sound"], ["خيركم من تعلم القرآن وعلمه", "sound"], ["يسروا ولا تعسروا", "sound"], ["تبسمك في وجه أخيك صدقة", "sound"], ["التائب من الذنب كمن لا ذنب له", "differ"], ["تهادوا تحابوا", "weak"]])("«%s» is found, and stands as its graders say", async (saying, standing) => { const { findings: [f] } = await checkMessage(books, `قال رسول الله ﷺ: «${saying}»`); expect(f).toMatchObject({ found: "whole", standing }); });
});

describe("a message that keeps the words and loses the meaning", () => {
  const bare = (t: string) => t.replace(/\p{M}|\u0640|\u06E5|\u06E6/gu, "").replace(/ٱ/g, "ا");
  it.each<[string, string, string[]]>([
    ["a «لا» left out", "قال رسول الله ﷺ: يدخل الجنة قتات", ["before: لا"]], ["and another", "قال رسول الله ﷺ: يدخل الجنة من لا يأمن جاره بوائقه", ["before: لا"]], ["half of «لا … حتى»", "قال رسول الله ﷺ: يؤمن أحدكم حتى يحب لأخيه ما يحب لنفسه", ["before: لا"]],
    ["an exception cut off", "قال رسول الله ﷺ: كل أمتي يدخلون الجنة", ["after: إلا من أبى"]], ["another", "قال ﷺ: إذا مات الإنسان انقطع عنه عمله", ["after: إلا من ثلاثة إلا من صدقة جارية أو علم …"]], ["a condition taken out of the middle", "قال رسول الله ﷺ: من صام رمضان غفر له ما تقدم من ذنبه", ["inside: إيمانا واحتسابا"]],
  ])("%s is never called sound as it stands", async (_, message, want) => { const { findings: [f] } = await checkMessage(books, message); expect(f?.found).toBe("close"); expect(f?.lost?.map((l) => `${l.where}: ${bare(l.words)}`)).toEqual(want); });
  it.each<[string, string, string]>([["لا تقربوا الصلاة", "4:43", "وأنتم سكرى"], ["فويل للمصلين", "107:4,107:5", "الذين هم عن صلاتهم ساهون"], ["إن الإنسان لفي خسر", "103:2,103:3", "إلا الذين ءامنوا"]])("an ayah cut short is shown with what follows it: %s", async (quote, ids, rest) => { const { findings: [f] } = await checkMessage(books, `قال تعالى: ${quote}`); expect([f?.found, f?.items.map((i) => i.id).join(",")]).toEqual(["verse", ids]); expect(bare(f?.lost?.[0]?.words ?? "")).toContain(rest); });
  it.each(["لا يدخل الجنة من كان في قلبه مثقال ذرة من كبر", "صوموا لرؤيته وأفطروا لرؤيته", "من غشنا فليس منا", "الدين النصيحة"])("nothing is made of a quote that is whole: %s", async (quote) => { const { findings: [f] } = await checkMessage(books, `قال رسول الله ﷺ: ${quote}`); expect(f).toMatchObject({ found: "whole", standing: "sound" }); expect(f?.lost).toBeUndefined(); });
  it("shows where the words stand in the book, letter for letter", async () => {
    const { findings: [h] } = await checkMessage(books, "قال رسول الله ﷺ: من صام رمضان غفر له ما تقدم من ذنبه"), text = h!.items[0]!.text; expect(h!.lit.map((l) => bare(text.slice(l.at, l.end)))).toEqual(["من صام رمضان", "غفر له ما تقدم من ذنبه،"]);
    const { findings: [v] } = await checkMessage(books, "قال تعالى: ومن يتق الله يجعل له مخرجا ويرزقه من حيث لا يحتسب"); expect(v!.lit.map((l) => l.id)).toEqual(["65:2", "65:3"]); for (const l of v!.lit) expect(bare(v!.items.find((i) => i.id === l.id)!.text.slice(l.at, l.end))).toMatch(l.id === "65:2" ? /^ومن يتق الله يجعل له مخرجا$/ : /^ويرزقه من حيث لا يحتسب$/);
  });
});

it("one message leaves nothing behind for the next", () => {
  const list = ["قال رسول الله ﷺ: من صام رمضان\nوقال تعالى: وقل رب زدني علما\nوقال ﷺ: «الكلمة الطيبة صدقة»", "🎉 بشرى سارة 🎉\nقال رسول الله ﷺ:\nكل أمتي يدخلون الجنة\nأرسلها لكل من تحب", "كلام طويل قبل الحديث كلام طويل قبل الحديث كلام طويل. قال تعالى: إن مع العسر يسرا (الشرح: ٦). وقال النبي ﷺ: لا تغضب"], alone = list.map((m) => JSON.stringify(apart(m)));
  expect(JSON.parse(alone[1]!)).toMatchObject({ runs: [{ pieces: [{ text: "بشرى سارة" }], as: "plain" }, { pieces: [{ text: "كل أمتي يدخلون الجنة" }], as: "hadith" }], passOn: true });
  for (const a of list) for (const [i, b] of list.entries()) { apart(a); looksSent(a); expect(JSON.stringify(apart(b))).toBe(alone[i]); }
});

describe("a message in broken lines", () => {
  // The owner's card of 24 December 2026: its first line alone was looked at, and the hadith was said not to be found.
  const CARD = ["مَا مِنْ عَبْدٍ مُسْلِمٍ يُصَلِّي لِلَّهِ", "كُلَّ يَوْمٍ ثِنْتَي عَشْرَةَ رَكْعَةً", "تَطَوُّعًا غَيْرَ فَرِيضَةٍ،", "إِلَّا بَنَى اللَّهُ لَهُ", "بَيْتًا فِي الْجَنَّةِ."];
  it.each<[string, string]>([
    ["as it stands on the card", `قال رسول الله صلى الله عليه وسلم:\n${CARD.join("\n")}\nصحيح مسلم ٧٢٨`], ["in one line", `قال رسول الله ﷺ: ${CARD.join(" ")} صحيح مسلم ٧٢٨`], ["with an empty line after every line", `قال رسول الله ﷺ:\n\n${CARD.join("\n\n")}\n\nصحيح مسلم ٧٢٨`], ["with nobody named", CARD.join("\n")],
    ["with a channel over and under it", `حديث اليوم\n🌿🌿\nقال رسول الله ﷺ:\n${CARD.join("\n")}\n📖 صحيح مسلم (٧٢٨)\nتابعونا على قناة نور الهدى\n@nooralhuda`], ["among the sender's words", `صباح الخير يا أحبابي\nقال رسول الله ﷺ:\n${CARD.join("\n")}\nرواه مسلم\nخالتي تعبانة ادعولها\nرقمي ٠١٠١٢٣٤٥٦٧٨`],
  ])("a card is read to its end: %s", async (_, message) => { const { findings, rest } = await checkMessage(books, message); expect(findings.map(told)).toEqual(["whole/sound | muslim:728/3"]); expect(fold(findings[0]!.said).split(" ")).toHaveLength(fold(CARD.join(" ")).split(" ").length); expect(rest).not.toMatch(/ركعة|بيت|٠١٠/); });
  it.each(CARD.slice(0, 2).map((l) => l))("and a line of it alone is still found: %s", async (line) => { const { findings: [f] } = await checkMessage(books, `قال رسول الله ﷺ: ${line}`); expect(f).toMatchObject({ found: "whole", standing: "sound" }); });
  it("two sayings under each other are two, and a made-up line under a sound one is told apart", async () => {
    expect(await check("إنما الأعمال بالنيات\nوإنما لكل امرئ ما نوى\nالمسلم من سلم المسلمون\nمن لسانه ويده")).toEqual([expect.stringMatching(/^whole\/sound/), expect.stringMatching(/^whole\/sound/)]);
    expect(await check("قال رسول الله ﷺ:\nمن صام رمضان إيمانا\nواحتسابا غفر له\nما تقدم من ذنبه\nومن نشر هذه الرسالة كتب الله له ألف حسنة")).toEqual([expect.stringMatching(/^whole\/sound \| bukhari/), "none"]);
  });
  it.each<[string, string]>([["من صام رمضان إيمانا\nواحتسابا غفر له\nجميع ذنوبه كلها", "جميع"], ["المسلم من سلم المسلمون\nمن لسانه وماله", "وماله"], ["من كان يؤمن بالله\nواليوم الآخر\nفليتصدق كل يوم", "فليتصدق"], ["ما من عبد مسلم يصلي لله\nكل يوم عشرين ركعة\nتطوعا غير فريضة\nإلا بنى الله له بيتا في الجنة", "عشرين"], ["بني الإسلام على ست\nشهادة أن لا إله إلا الله", "ست"]])("a word changed in one of the lines is shown: %s", async (lines, word) => { const { findings } = await checkMessage(books, `قال رسول الله ﷺ:\n${lines}`); expect(findings.map((f) => f.found)).not.toContain("whole"); expect(findings.flatMap((f) => f.words.filter((w) => w.odd).map((w) => w.text))).toContain(word); });
  it.each<[string, string]>([["من هم بحسنة فلم يعملها كتبها الله عنده حسنة كاملة", "كاملة"], ["اسق يا زبير ثم أرسل إلى جارك", "جارك"], ["من صنع إليه معروف فقال لفاعله جزاك الله خيرا فقد أبلغ في الثناء", "الثناء"], ["أتريدين أن تدخلي الشيطان بيتا أخرجه الله منه", "منه"], ["آيبون تائبون عابدون ساجدون لربنا حامدون صدق الله وعده ونصر عبده وهزم الأحزاب وحده", "وحده"], ["يا عمر ألا تكفيك آية الصيف التي في آخر\nسورة النساء", "النساء"], ["من قاتل لتكون كلمة الله هي العليا\nفهو في سبيل الله عز\nوجل", "العليا فهو في سبيل الله عز وجل"]])("a saying is not cut at a word that looks like a grade or a call to send it on: %s", async (saying, last) => { const { findings: [f] } = await checkMessage(books, `قال رسول الله ﷺ: ${saying}`); expect(f?.found).toMatch(/whole|close/); expect(f?.said.endsWith(last)).toBe(true); });
  it.each<[string, string, string[]]>([
    ["a title over a supplication", "أذكار الصباح\nسبحان الله وبحمده\nعدد خلقه ورضا نفسه\nوزنة عرشه\nومداد كلماته", ["whole/sound"]], ["a list, however short its lines", "١- الدين النصيحة\n٢- الكلمة الطيبة صدقة\n٣- لا ضرر ولا ضرار", ["whole/sound", "whole/sound", "whole/sound"]], ["a hadith qudsi that says that it is one", "قال الله تعالى في الحديث القدسي:\nيا ابن آدم إنك ما دعوتني\nورجوتني غفرت لك\nعلى ما كان فيك ولا أبالي", ["whole/sound"]],
    ["who told it, on a line of its own", "عن أبي هريرة رضي الله عنه\nأن رسول الله ﷺ قال:\nمن غشنا فليس منا", ["whole/sound"]], ["an ayah between its marks, and its place", "قال تعالى:\n﴿قل يا عبادي الذين أسرفوا\nعلى أنفسهم لا تقنطوا\nمن رحمة الله﴾\nسورة الزمر ٥٣", ["verse"]], ["words of a scholar are not said to be a hadith", "من أقوال السلف\nقال ابن القيم رحمه الله:\nفي القلب شعث لا يلمه\nإلا الإقبال على الله", []],
  ])("reads %s", async (_, message, want) => { expect((await checkMessage(books, message)).findings.map((f) => `${f.found}${f.standing ? `/${f.standing}` : ""}`)).toEqual(want); });
  it.each<[string, string]>([
    ["«تابعوا» of a hadith, and not of a channel", "قال رسول الله ﷺ:\nتابعوا بين الحج والعمرة\nفإنهما ينفيان الفقر والذنوب\nكما ينفي الكير خبث الحديد"], ["«تؤجروا» of a hadith, and not of a wish that it be passed on", "قال رسول الله ﷺ:\nاشفعوا تؤجروا\nويقضي الله على لسان نبيه\nما شاء"],
    ["«اشتركوا» of a hadith", "قال رسول الله ﷺ:\nلو أن أهل السماء وأهل الأرض\nاشتركوا في دم مؤمن\nلأكبهم الله في النار"], ["a greeting that a hadith teaches", "السلام عليكم دار قوم مؤمنين\nوإنا إن شاء الله\nبكم لاحقون"], ["words said at a loss, and what is said after them", "إنا لله وإنا إليه راجعون\nاللهم أجرني في مصيبتي\nوأخلف لي خيرا منها"],
    ["who told it, and the hadith after it", "عن أبي ذر رضي الله عنه قال\nكان النبي ﷺ\nإذا أخذ مضجعه من الليل قال\nاللهم باسمك أموت وأحيا\nفإذا استيقظ قال\nالحمد لله الذي أحيانا بعد ما أماتنا\nوإليه النشور"], ["a question and its answers", "عن عبد الله قال: سألت النبي ﷺ أي\nالذنب أعظم عند الله قال\n\"أن تجعل لله ندا وهو خلقك\". قلت إن ذلك لعظيم.\nقلت ثم أي قال \"ثم أن تقتل ولدك\nتخاف أن يطعم معك\". قلت ثم أي قال\n\"ثم أن تزاني بحليلة جارك\"."],
  ])("a line that only looks like the sender's is read with its hadith: %s", async (_, message) => {
    const { findings, rest } = await checkMessage(books, message), last = message.trim().split(/\s+/).at(-1)!.replace(/[".]/g, ""), first = message.replace(/^قال رسول الله ﷺ:\n/, "").split(/\s+/).slice(0, 2).join(" ");
    expect(findings.map((f) => f.found)).toEqual(["whole"]); expect(rest).toBe(""); expect(findings[0]!.said).toContain(last); expect(findings[0]!.said.replace(/\s+/g, " ").startsWith(first)).toBe(true);
  });
  it.each(["تابعوا قناتنا على تليجرام", "اشتركوا في القناة", "تابعوا كل جديد", "السلام عليكم ورحمة الله وبركاته", "كل عام وأنتم بخير", "توفي والدي اليوم"])("and what is the sender's stays the sender's: %s", async (line) => {
    for (const message of [`${line}\nقال رسول الله ﷺ:\nاللهم بارك لأمتي\nفي بكورها`, `قال رسول الله ﷺ:\nاللهم بارك لأمتي\nفي بكورها\n${line}`]) { const { findings } = await checkMessage(books, message); expect(findings.map((f) => [f.found, f.said])).toEqual([["whole", "اللهم بارك لأمتي في بكورها"]]); }
  });
  it("a small word is the same with its «و» or its «ف» and without: «وهو», «فهو», «هو»", async () => {
    const [f] = (await checkMessage(books, "قال رسول الله ﷺ:\nمن قاتل لتكون كلمة الله هي العليا\nوهو في سبيل الله")).findings; expect(f!.found).toBe("whole"); expect(f!.words.some((w) => w.odd)).toBe(false);
  });
  it("what no book has is shown whole, and never with the sender's own words or number", async () => {
    for (const [message, said] of [["قال رسول الله ﷺ:\nالمعدة بيت الداء\nوالحمية رأس الدواء\nرواه البخاري", "المعدة بيت الداء والحمية رأس الدواء"], ["قال رسول الله ﷺ:\nعلموا أولادكم السباحة\n\nوالرماية وركوب الخيل", "علموا أولادكم السباحة والرماية وركوب الخيل"], ["قال رسول الله ﷺ: اطلبوا العلم ولو في الصين\nورقمي ٠١٠١٢٣٤٥٦٧٨\nخالتي فاطمة تعبانة ادعولها", "اطلبوا العلم ولو في الصين"]] as const) { const m = await checkMessage(books, message); expect(m.findings.map((f) => [f.found, f.said])).toEqual([["none", said]]); expect(m.rest).not.toMatch(/[٠-٩]{7}/); }
  });
  it("knows a line that is only a source from one that is of the hadith", () => { expect(["صحيح مسلم ٧٢٨", "رواه أبو داود والترمذي", "[البقرة: ١٨٦]", "سورة الكهف آية ١٠", "متفق عليه", "صححه الألباني"].map(isSource)).toEqual([true, true, true, true, true, true]); expect(["مسلم يصلي لله", "من صام رمضان", "في كتاب الله", "وحسن الخلق"].map(isSource)).toEqual([false, false, false, false]); expect(["مسلم", "سورة الواقعة"].map(isSource)).toEqual(["maybe", "maybe"]); });
  it.each<[string, string]>([["قال رسول الله ﷺ: من صلى أربعا قبل الظهر\nرواه الترمذي (427)", "tirmidhi:427"], ["ما من عبد مسلم يصلي لله\nصحيح مسلم ٧٢٨", "muslim:728"]])("opens the number that the message names: %s", (message, id) => { const [source] = message.split("\n").slice(-1); expect(claimOf("", source!).ids).toEqual([id]); });
  it("reads the ayahs of the mushaf in lines, those that carry «رضي الله عنهم» or the Prophet's name, and those that differ from another in one word", async () => {
    const all = await books.quran(), inLines = (t: string) => t.split(" ").reduce((out, w, i) => out + (i ? (i % 4 ? " " : "\n") : "") + w, ""), wrong: string[] = [];
    for (const v of [...all.filter((_, i) => i % 53 === 5), ...all.filter((x) => ["5:119", "58:22", "9:100", "98:8", "9:120", "2:214", "21:7", "16:43", "31:30", "22:62", "21:5", "9:40"].includes(x.id))]) { if (fold(v.text).split(" ").length < 5) continue; const { findings } = await checkMessage(books, `قال تعالى:\n${inLines(v.text)}`), [f] = findings; if (findings.length !== 1 || f!.found !== "verse" || f!.words.some((w) => w.odd) || !f!.items.some((i) => fold(i.text) === fold(v.text))) wrong.push(`${v.id} ${findings.map(told).join(" ; ")}`); }
    expect(wrong).toEqual([]);
  }, 60_000);
});

describe("a message pasted where a question is written", () => {
  it.each(["قال رسول الله ﷺ: من صام رمضان إيمانًا واحتسابًا غُفر له ما تقدم من ذنبه", "صباح الخير، انشرها لكل من تحب ولك الأجر إن شاء الله تعالى", "🌹 قال تعالى: ومن يتوكل على الله فهو حسبه إن الله بالغ أمره\nأمانة في عنقك"])("is told from a question: %s", (t) => { expect(looksSent(t)).toBe(true); });
  it.each(["ما حكم من صام رمضان ثم أفطر ناسيًا في نهاره؟", "قال رسول الله ﷺ: من صام رمضان إيمانًا واحتسابًا غُفر له ما تقدم من ذنبه، ما معنى الحديث", "هل صح أن رسول الله ﷺ قال: اطلبوا العلم ولو في الصين", "ذكّرني بصلاة الضحى كل يوم الساعة ٩ صباحًا", "شغّل سورة الكهف بصوت المنشاوي", "اشرح لي حديث النبي ﷺ: إنما الأعمال بالنيات وإنما لكل امرئ ما نوى", "قال ﷺ: لا تغضب"])("and a question stays a question: %s", (t) => { expect(looksSent(t)).toBe(false); });
});

describe("at scale", () => {
  let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), bare = (t: string) => t.replace(/[\u064B-\u065F\u0670\u0640]/g, ""), RANK = { sound: 3, differ: 2, ungraded: 1, weak: 0 };
  it("finds a hadith by a piece of it, never gives it a lower standing, and never passes a changed word", async () => {
    const ids = [...(books as unknown as { byId: Map<string, number> }).byId.keys()], pieces: string[] = []; let tried = 0, whole = 0, noticed = 0, changed = 0;
    while (tried < 120) {
      const [h] = await books.get(ids[Math.floor(rnd() * ids.length)]!); if (h?.kind !== "hadith") continue;
      const quote = /[""«]\s*([^""»]{40,400})[""»]/.exec(bare(h.text))?.[1]; if (!quote) continue;
      const w = quote.trim().split(/\s+/), piece = w.slice(0, 7 + Math.floor(rnd() * 14)).join(" "); if (fold(piece).split(" ").length < 7 || /صلى|عليه وسلم|الله$/.test(piece)) continue; tried++;
      const f = await checkSaying(books, piece, "hadith"); if (f.found === "close" && f.lost && !f.words.some((x) => x.odd)) { whole++; continue; } if (f.found === "whole") { whole++; expect(RANK[f.standing!], piece).toBeGreaterThanOrEqual(RANK[standingOf(h)]); pieces.push(piece); }
    }
    expect(whole / tried).toBeGreaterThan(0.93);
    for (const p of pieces.slice(0, 60)) { const w = p.split(" "), i = 1 + Math.floor(rnd() * (w.length - 2)); w[i] = "الطائرات"; changed++; const f = await checkSaying(books, w.join(" "), "hadith"); expect(f.found, p).not.toBe("whole"); if (f.found === "none" || f.words.find((x) => x.text === "الطائرات")?.odd) noticed++; }
    expect(noticed).toBe(changed);
  }, 60_000);
  it("knows every ayah in the mushaf's own words, and in a piece of them", async () => {
    const all = await books.quran(); let n = 0, lost: string[] = [];
    for (let i = 3; i < all.length; i += 61) { const v = all[i]!, w = v.text.split(/\s+/); if (fold(v.text).split(" ").length < 4) continue; n++; const f = await checkSaying(books, w.slice(0, 18).join(" "), "quran"); if (f.found !== "verse") lost.push(`${v.id} ${f.found}`); }
    expect(n).toBeGreaterThan(80); expect(lost).toEqual([]);
  }, 60_000);
});

describe("what a message says of its source", () => {
  const told = async (message: string) => (await checkMessage(books, message)).findings.map((f) => `${f.items.map((i) => i.id).join(",") || f.found} ${(f.claimed ?? []).map((c) => `${c.name}${c.there ? " ✓" : " ✗"}`).join("، ")}`.trim());
  it.each<[string, string[]]>([
    ["قال رسول الله ﷺ: «حب الوطن من الإيمان» رواه البخاري ومسلم", ["none صحيح البخاري ✗، صحيح مسلم ✗"]], ["في البخاري: من صام يوم الاثنين غُفر له ذنب سبعين سنة", ["none صحيح البخاري ✗"]], ["قال ﷺ: الدعاء مخ العبادة (متفق عليه)", ["tirmidhi:3371 صحيح البخاري ✗، صحيح مسلم ✗"]],
    ["قال رسول الله ﷺ: «من صام رمضان إيمانًا واحتسابًا غُفر له ما تقدم من ذنبه» رواه البخاري", ["bukhari:2014 صحيح البخاري ✓"]], ["قال ﷺ: اتقوا النار ولو بشق تمرة، أخرجه البخاري", ["bukhari:1417 صحيح البخاري ✓"]], ["قال ﷺ: تبسمك في وجه أخيك صدقة. رواه مسلم", ["tirmidhi:1956 صحيح مسلم ✗"]],
    ["طلب العلم فريضة على كل مسلم، عن أنس بن مالك", ["ibnmajah:224"]], ["قال ﷺ: الكلمة الطيبة صدقة. رواه أحمد", ["bukhari:2989"]],
    ["قال تعالى: {إن مع العسر يسرا} [الشرح: 6]", ["94:6 الشرح: ٦ ✓"]], ["قال تعالى: ﴿وقل رب زدني علما﴾ [البقرة: 114]", ["20:114 البقرة: ١١٤ ✗"]], ["يقول الله تعالى: ومن يتق الله يجعل له مخرجا ويرزقه من حيث لا يحتسب (سورة الطلاق: 2-3)", ["65:2,65:3 الطلاق: ٢ ✓"]], ["قال تعالى: كل نفس ذائقة الموت. سورة آل عمران آية 185", ["3:185 آل عمران: ١٨٥ ✓"]], ["إن الله لا يغير ما بقوم حتى يغيروا ما بأنفسهم سورة الرعد", ["13:11 الرعد ✓"]],
  ])("%s", async (message, want) => { expect(await told(message)).toEqual(want); });
  it("the end of a hadith that names a surah stays in it", async () => { const { findings: [f] } = await checkMessage(books, "قال رسول الله ﷺ: لا تجعلوا بيوتكم مقابر إن الشيطان ينفر من البيت الذي تقرأ فيه سورة البقرة"); expect(f).toMatchObject({ found: "whole", standing: "sound" }); expect(f!.said).toMatch(/سورة البقرة$/); });
  it("never says that a book lacks a hadith that it has", async () => {
    const ids = [...(books as unknown as { byId: Map<string, number> }).byId.keys()].filter((id) => /^(?:bukhari|muslim):/.test(id)), names: Record<string, string> = { bukhari: "البخاري", muslim: "مسلم" }; let n = 0; const wrong: string[] = [];
    for (let i = 0; i < ids.length && n < 90; i += 97) { const [h] = await books.get(ids[i]!), quote = h?.kind === "hadith" ? /["«]\s*([^"»]{40,200})["»]/.exec(h.text.replace(/\p{M}|\u0640/gu, ""))?.[1] : null; if (!quote || h?.kind !== "hadith") continue; const piece = quote.trim().split(/\s+/).slice(0, 14).join(" "); if (fold(piece).split(" ").length < 6 || /صلى|عليه/.test(piece)) continue; n++; const f = (await checkMessage(books, `قال رسول الله ﷺ: «${piece}» رواه ${names[h.book]}`)).findings[0]; if (!f?.claimed?.[0]?.there) wrong.push(`${h.id} ${piece}`); }
    expect(n).toBeGreaterThan(40); expect(wrong).toEqual([]);
  }, 60_000);
  it("nor one that it tells in other words", async () => {
    // Muslim's own wording, said to be al-Bukhari's: where al-Bukhari tells the same, that is not a fault.
    const ids = [...(books as unknown as { byId: Map<string, number> }).byId.keys()].filter((id) => id.startsWith("muslim:")); let n = 0; const wrong: string[] = [];
    for (let i = 0; i < ids.length && n < 60; i += 29) { const [h] = await books.get(ids[i]!); if (h?.kind !== "hadith" || !h.also.some((a) => a.id.startsWith("bukhari:"))) continue; const quote = /["«]\s*([^"»]{40,200})["»]/.exec(h.text.replace(/\p{M}|\u0640/gu, ""))?.[1]; if (!quote) continue; const piece = quote.trim().split(/\s+/).slice(0, 12).join(" "); if (fold(piece).split(" ").length < 6 || /صلى|عليه/.test(piece)) continue; n++; const f = (await checkMessage(books, `قال رسول الله ﷺ: «${piece}» رواه البخاري`)).findings[0]; if (!f?.claimed?.[0]?.there) wrong.push(`${h.id} ${piece}`); }
    expect(n).toBeGreaterThan(30); expect(wrong).toEqual([]);
  }, 60_000);
  it("a message in another language is not said to be «not found»", async () => { const m = await checkMessage(books, "The Prophet said: Seek knowledge even if you have to go to China. Please forward to 10 people"); expect(m).toEqual({ findings: [], passOn: false, rest: "", foreign: true }); expect((await checkMessage(books, "قال ﷺ: الدعاء مخ العبادة (Dua is the essence of worship)")).foreign).toBeUndefined(); });
  it("the ninth saying of a message is said not to have been looked at", async () => { const m = await checkMessage(books, Array.from({ length: 10 }, (_, i) => `قال رسول الله ﷺ: «الكلمة الطيبة صدقة رقم ${"ابجدهوزحط"[i]}»`).join("\n")); expect(m.findings).toHaveLength(8); expect(m.rest).toContain("رقم ط"); });
});

describe("Athar's own verdict on a saying", () => {
  const page = { kind: "book", id: "sh:6076/40", name: "أسنى المطالب (ص ٥٨)", author: "الحوت", school: "", url: "", text: "أطلبوا العلم ولو بالصين قال ابن حبان: باطل لا أصل له، وحكم ابن الجوزي بوضعه، قال النيسابوري والذهبي: لم يصح فيه إسناد." };
  const run = async (turns: Array<Array<[string, unknown]>>, found = true, question = "وصلتني: «اطلبوا العلم ولو في الصين»، هل يصح؟") => {
    let at = 0; const seen: string[] = [], sheets: string[] = [], base = { raw: [], text: "", stop: "done" as const, usage: nothing(), first: 1, ms: 1, tries: 1 };
    const speak: Speaker = async (_m, ask) => {
      if (ask.tools?.some((t) => t.name === "judge")) { sheets.push((ask.history[0] as { text: string }).text); return { ...base, calls: [{ id: "j", name: "judge", input: { results: [{ n: 1, says: "yes", id: page.id, words: "وحكم ابن الجوزي بوضعه" }] } }] }; }
      const last = ask.history.at(-1); if (last?.role === "results") seen.push(...last.results.map((r) => r.output));
      return { ...base, calls: (turns[at++] ?? []).map(([name, input], i) => ({ id: `${at}-${i}`, name, input: input as Record<string, unknown> })) };
    };
    const desk = { library: books, shamela: { find: async () => (found ? [{ page, part: page.text }] : []) }, fatwas: {}, today: new Date("2026-12-23T09:00:00Z") } as unknown as Desk, out = await answer([{ role: "user", text: question }], { model: modelNamed("luna")!, speak, desk });
    return { out, seen, sheets };
  };
  const LOOK: Array<[string, unknown]> = [["check_text", { text: "اطلبوا العلم ولو في الصين" }], ["search_hadith", { query: "من سلك طريقا يلتمس فيه علما سهل الله له به طريقا إلى الجنة" }]], SAID = { type: "verdict", said: "«اطلبوا العلم ولو في الصين»", stands: "fabricated", text: "حكم ابن الجوزي بوضعه.", from: ["sh:6076/40"], alt: "tirmidhi:2646" };
  it("is weighed with the saying before it, and offers a sound hadith in its place", async () => {
    const { out, sheets } = await run([LOOK, [["reply", { pieces: [SAID] }]]]); expect(out.pieces).toHaveLength(1); expect(out.pieces[0]!.piece).toEqual({ ...SAID, said: "اطلبوا العلم ولو في الصين" }); expect(out.pieces[0]!.marks[0]).toMatchObject({ id: "sh:6076/40", in: "text" }); expect(sheets[0]).toContain("1. «اطلبوا العلم ولو في الصين» (لا تصح نسبته إلى النبي ﷺ): حكم ابن الجوزي بوضعه.");
  });
  it("where the books and the graders bring nothing, only «not found» passes", async () => {
    const none = { type: "verdict", said: "اطلبوا العلم ولو في الصين", stands: "unknown" }, { out, seen } = await run([LOOK, [["reply", { pieces: [{ ...none, text: "لم أجد له إسنادًا، فهو حديث مكذوب." }] }]], [["mend", { pieces: [{ n: 1, ...none, text: "لم أجده في الكتب التسعة، ولا في كتب من حكموا على الأحاديث." }] }]]], false);
    expect(seen[0]).toMatch(/not prove it false/); expect(out.refused[0]!.why).toMatch(/not found is not the same as false/); expect(out.pieces.map((p) => p.piece.text)).toEqual(["لم أجده في الكتب التسعة، ولا في كتب من حكموا على الأحاديث."]);
  });
  it("tells the model word by word what the saying has, and what it leaves out", async () => {
    const told = async (saying: string) => (await run([[["check_text", { text: saying }]], [["reply", { pieces: [{ type: "unknown", text: "لم أجد." }] }]]], false, saying)).seen[0]!.replace(/[\u064B-\u0652]/g, "");
    expect(await told("يدخل الجنة قتات")).toMatch(/«لا» stands right before these words in the book, and the saying leaves it out/); expect(await told("كل أمتي يدخلون الجنة")).toMatch(/the sentence is not over: «إلا من أبى»/); expect(await told("ومن يتوكل على الله يجعل له مخرجا")).toMatch(/not as the mushaf has it: «يتوكل على» is not there:\n\[65:2\]/); expect(await told("من غشنا فليس منا")).toMatch(/this hadith has all of its words:\n\[muslim:101\]/);
  });
});

describe("what is said of a text, in the very sentence that brings it", () => {
  it.each<[string, string]>([
    ["الآية (لا إكراه في الدين) منسوخة بآية السيف بإجماع العلماء", "منسوخة بآية السيف بإجماع العلماء"],
    ["قوله تعالى: (وأعدوا لهم ما استطعتم من قوة) نزلت في غزوة أحد، والمقصود بالقوة هنا الرمي. وسورة الأنفال سورة مكية.", "نزلت في غزوة أحد، والمقصود بالقوة هنا الرمي وسورة الأنفال سورة مكية"],
    ["قال تعالى: ﴿وجعلنا من الماء كل شيء حي﴾ وده إعجاز علمي لأن جسم الإنسان ٩٠٪ ماء", "وده إعجاز علمي لأن جسم الإنسان ٩٠٪ ماء"],
    ["قال رسول الله ﷺ: «إنما الأعمال بالنيات» رواه البخاري، وهذا يدل على أن النية شرط في الأكل", "وهذا يدل على أن النية شرط في الأكل"],
    ["ومن قرأها مئة مرة لم يمرض أبدا لقوله تعالى ﴿وننزل من القرآن ما هو شفاء ورحمة للمؤمنين﴾", "ومن قرأها مئة مرة لم يمرض أبدا"],
  ])("«%s» is not passed over in silence", async (message, rest) => {
    const c = await checkMessage(books, message); expect(c.findings.map((f) => f.found)).toEqual([expect.stringMatching(/^(?:whole|verse)$/)]); expect(c.rest).toBe(rest);
    // It is sent to be read, and until it is, the message is not called sound.
    expect(worthReading(c, message)).toBe(true); expect(adviceOf(c).text).toBe("ما وجدته فيها ثابت، ولم أنظر في غيره");
  });
  it.each([
    "عن أبي هريرة رضي الله عنه أن رسول الله ﷺ قال: «من صام رمضان إيمانًا واحتسابًا غُفر له ما تقدم من ذنبه» رواه البخاري ومسلم في صحيحيهما", "عن عائشة رضي الله عنها قالت: قال رسول الله ﷺ: «تهادوا تحابوا»".replace("تهادوا تحابوا", "يا عائشة إن الله رفيق يحب الرفق في الأمر كله"),
    "عن البراء بن عازب\nقال رسول الله ﷺ:\nما من مسلمين يلتقيان فيتصافحان إلا غفر لهما قبل أن يفترقا\nأخرجه أبو داود في سننه", "السلام عليكم ورحمة الله وبركاته\nصباح الخير يا جماعة\nقال رسول الله ﷺ: «الدين النصيحة»", "قال تعالى: ﴿واستعينوا بالصبر والصلاة﴾ [البقرة: ٤٥] صدق الله العظيم\nانشرها ولك الأجر",
  ])("who told it, its source and a greeting are nothing to read: %s", async (message) => { const c = await checkMessage(books, message); expect(c.findings.length).toBe(1); expect(worthReading(c, message)).toBe(false); });
  it("a hamza is written where it is written: «النسائي», «عائشة», «الملائكة»", async () => { expect(isSource("أخرجه النسائي في سننه")).toBe(true); expect(apart("عن أم المؤمنين عائشة رضي الله عنها\nقال رسول الله ﷺ:\nالدين النصيحة").runs.flatMap((r) => r.pieces.map((x) => x.text))).toEqual(["الدين النصيحة"]); expect((await checkMessage(books, "صباح الخير\nمن كتبها على بابه حفظته الملائكة سبعين سنة")).findings.map((f) => f.found)).toEqual(["none"]); });
});
