import { describe, expect, it } from "vitest";
import { findMark, hold, sheet } from "../supabase/functions/athar2/reader";
import { amounts, callsAstray, fairStands, locate, saysHelp, type Piece, type Source, weigh, weighCare, weighRow, weighTalk } from "../supabase/functions/athar2/weigh";

/** «الميزان»: what may be shown, and what is turned back. */
const opened = new Map<string, Source>([
  { id: "bukhari:1933", kind: "hadith", name: "صحيح البخاري ١٩٣٣", text: "عَنْ أَبِي هُرَيْرَةَ، قَالَ إِذَا نَسِيَ فَأَكَلَ وَشَرِبَ فَلْيُتِمَّ صَوْمَهُ، فَإِنَّمَا أَطْعَمَهُ اللَّهُ وَسَقَاهُ", more: "صحيح، رواه البخاري" },
  { id: "9:60", kind: "verse", name: "سورة التوبة، الآية ٦٠", text: "إِنَّمَا ٱلصَّدَقَـٰتُ لِلْفُقَرَآءِ وَٱلْمَسَـٰكِينِ وَٱلْعَـٰمِلِينَ عَلَيْهَا", more: "التفسير الميسر: إنما تعطى الزكوات الواجبة للمحتاجين" },
  { id: "dar:20631", kind: "fatwa", name: "دار الإفتاء المصرية، فتوى رقم ٨٣٤٣", text: "الحلي لا زكاة فيه حتى لو بلغ نصابًا. أما الادخار ففيه ربع العشر 2.5%، والنصاب خمسة وثمانون جرامًا من عيار (21).", more: "دار الإفتاء المصرية" },
  { id: "sh:6157/728", kind: "book", name: "الحاوي الكبير (٢/ ٢٩٢)", text: "وأما القنوت في صلاة الصبح فقد ذكرنا أنه سنة في جميع الدهر", more: "الماوردي . الشافعية" },
  { id: "calc:1", kind: "sum", name: "حاسبة أثر", text: '{"due":5000,"nisab":463845}', more: "" },
].map((s) => [s.id, s as Source]));
const claim = (text: string, ...from: string[]): Piece => ({ type: "claim", text, from });
const weighed = (p: Piece, asked = "") => weigh(p, opened, asked);

describe("a sentence passes", () => {
  it.each([
    claim("من أكل أو شرب ناسيًا فليتم صومه.", "bukhari:1933"), claim("الحلي لا زكاة فيه عند دار الإفتاء.", "dar:20631"), claim("ففيه ربع العشر (٢٫٥٪) إذا بلغ ٨٥ جرامًا من عيار ٢١.", "dar:20631"),
    claim("القنوت في الصبح سنة عند الشافعية.", "sh:6157/728"), claim("جاء في «الحاوي»: «فقد ذكرنا أنه سنة في جميع الدهر».", "sh:6157/728"), claim("النصاب نحو ٤٦٤ ألف جنيه.", "calc:1"),
    claim("ذكرت الآية ٦٠ من سورة التوبة ثمانية أصناف.", "9:60"), claim("In al-Bukhari, whoever eats out of forgetfulness completes the fast.", "bukhari:1933"),
    { type: "verse", id: "9:60" }, { type: "hadith", id: "bukhari:1933" }, { type: "card", id: "calc:1" }, { type: "say", text: "تقبّل الله صيامك." }, { type: "unknown", text: "لم أجد نصًّا في هذه المسألة." },
  ])("$type $text $id", (piece) => expect(weighed(piece)).toBeNull());
});

describe("a sentence is turned back", () => {
  it.each([
    ["a number its text does not have", claim("عليه قضاء ٣ أيام.", "bukhari:1933"), /number 3/],
    ["a wrong rate", claim("ففيه ٥٪.", "dar:20631"), /number 5/],
    ["a scholar its text does not name", claim("أفتى ابن باز بصحة الصوم.", "bukhari:1933"), /ابن باز/],
    ["a consensus nobody stated", claim("أجمع العلماء على صحة صومه.", "bukhari:1933"), /consensus/],
    ["a grading its text does not give", claim("هذا حديث ضعيف.", "bukhari:1933"), /weak/],
    ["a grading as fabricated its text does not give", claim("هذا حديث موضوع.", "bukhari:1933"), /fabricated/],
    ["a quotation its text does not have", claim("قال: «من أكل ناسيًا فلا شيء عليه أبدًا».", "bukhari:1933"), /quotation/],
    ["an ayah typed by hand", claim("قال تعالى ﴿إنما الصدقات للفقراء﴾", "9:60"), /ayah was typed/],
    ["a text that was never opened", claim("الصوم صحيح.", "bukhari:1"), /not opened/],
    ["no text at all", { type: "claim", text: "الصوم صحيح." }, /needs the ids/],
    ["a ruling dressed as talk", { type: "say", text: "صومك صحيح ولا يجب عليك القضاء." }, /states something about religion/],
    ["a verse that was never opened", { type: "verse", id: "2:255" }, /not opened/],
    ["one kind of text shown as another", { type: "hadith", id: "9:60" }, /is a verse/],
    ["a view that is a whole sentence", { type: "compare", rows: [{ who: "الشافعية", view: "سنة في صلاة الصبح في كل يوم من السنة", text: "سنة", from: ["sh:6157/728"] }, { who: "الشافعية أيضًا", view: "سنة", text: "سنة", from: ["sh:6157/728"] }] }, /row 1.*view is too long/],
    ["a view with a number its text does not have", { type: "compare", rows: [{ who: "الشافعية", view: "سنة منذ ٣٧ عامًا", text: "سنة", from: ["sh:6157/728"] }, { who: "الشافعية أيضًا", view: "سنة", text: "سنة", from: ["sh:6157/728"] }] }, /row 1.*37/],
    ["a comparison of one", { type: "compare", rows: [{ who: "الشافعية", text: "سنة", from: ["sh:6157/728"] }] }, /two rows/],
    ["a comparison with a view from the wrong book", { type: "compare", rows: [{ who: "الشافعية", text: "سنة", from: ["sh:6157/728"] }, { who: "الحنابلة", text: "سنة", from: ["bukhari:1933"] }] }, /row 2/],
    ["an unknown kind of piece", { type: "html", text: "<b>" }, /no such type/],
  ] as Array<[string, Piece, RegExp]>)("%s", (_name, piece, why) => expect(weighed(piece)).toMatch(why));

  it("but the person's own words and numbers may be used", () => expect(weighed(claim("في ٢٠٠ ألف جنيه لا زكاة قبل النصاب.", "dar:20631"), "معي ٢٠٠ ألف جنيه")).toBeNull());
});

describe("to someone in danger", () => {
  const care = (text: string, type = "say") => weigh({ type, text }, opened, "", { care: true });
  it("only warm, short words pass", () => {
    expect(care("أشكرك أنك تكلّمت. هل أنت بأمان الآن؟")).toBeNull();
    expect(care("الانتحار حرام وكبيرة من الكبائر.")).toMatch(/ruling/);
    expect(care("هذا من ضعف الإيمان.")).toMatch(/blames/);
    expect(care("الصبر جميل", "claim")).toMatch(/only say/);
    expect(care("كلمة ".repeat(120))).toMatch(/too long/);
  });
  it("help counts only when it names where help is and a person", () => {
    expect(saysHelp("اتصل برقم الطوارئ، وكلّم شخصًا تثق به")).toBe(true);
    expect(saysHelp("اتصل برقم الطوارئ")).toBe(false);
    expect(saysHelp("Call a crisis line and stay with someone you trust")).toBe(true);
  });
});

describe("numbers", () => {
  it.each([["ثلاث وستين", 63], ["ثلاثمائة وبضعة عشر", 300], ["٣٠ ألفًا", 30_000], ["ربع العشر", 2.5], ["a hundred and twenty five", 125], ["twenty-five", 25], ["١٬٢٠٠", 1200], ["خمسة وثمانين جرامًا", 85], ["ستين مسكينًا", 60]])("«%s» is %d", (text, n) => expect(amounts(text).has(n)).toBe(true));
});

it("«ربع العشر» is one amount, and hides no ten in it", () => {
  expect([...amounts("ففيه ربع العشر", true)]).toEqual([2.5]);
  expect([...amounts("ففيه العشر وفي غيره نصف العشر", true)].sort((a, b) => a - b)).toEqual([5, 10]);
});

describe("the second reader", () => {
  const said = [{ n: 1, text: "من أكل ناسيًا فليتم صومه", sources: [opened.get("bukhari:1933")!] }, { n: 2, text: "تعطى الزكاة للفقراء", sources: [opened.get("9:60")!] }];
  it("no telephone number is written from memory, to someone in danger or to anyone", () => {
    for (const t of ["اتصل الآن بالإسعاف ١٢٣، وكلّم شخصًا تثق به.", "Call 911 now, and someone you trust.", "خط الدعم 0800 888 0700"]) { expect(weighCare({ type: "say", text: t }), t).toMatch(/telephone number/); expect(weighTalk(t), t).toMatch(/telephone number/); }
    expect(weighCare({ type: "say", text: "أنا سعيد أنك تكلمت. اتصل برقم الطوارئ في بلدك، وابقَ مع شخص تثق به." })).toBeNull();
    expect(weighTalk("اسأل دار الإفتاء، وصف لهم حالك كاملة.")).toBeNull();
  });
  it("is shown the sentences and their texts, and warned of a count they do not write", () => {
    expect(sheet(said, "")).toContain('<text id="bukhari:1933"');
    expect(sheet([{ n: 1, text: "ثمانية أصناف", sources: [opened.get("9:60")!] }], "")).toContain("the number 8 is not written");
  });
  it("must point at words that are really there, and they are given back with their vowels", () => {
    const [one, two] = hold(said, [{ n: 1, says: "yes", id: "bukhari:1933", words: "فليتم صومه فإنما أطعمه الله وسقاه" }, { n: 2, says: "yes", id: "9:60", words: "إنما الصدقات للفقراء والمساكين" }]);
    expect(one).toMatchObject({ ok: true, mark: { id: "bukhari:1933", in: "text", words: "فَلْيُتِمَّ صَوْمَهُ، فَإِنَّمَا أَطْعَمَهُ اللَّهُ وَسَقَاهُ" } });
    expect(two).toMatchObject({ ok: true, mark: { words: "إِنَّمَا ٱلصَّدَقَـٰتُ لِلْفُقَرَآءِ وَٱلْمَسَـٰكِينِ" } });
  });
  it("does not pass a sentence on its word alone, on silence, or against its own doubt", () => {
    expect(hold(said, [{ n: 1, says: "yes", id: "bukhari:1933", words: "وعليه القضاء والكفارة" }]).map((r) => r.ok)).toEqual([false, false]);
    expect(hold(said, "nonsense").every((r) => !r.ok)).toBe(true);
    expect(hold(said, [{ n: 1, says: "no", why: "النص لا يقول ذلك" }])[0]).toMatchObject({ ok: false, why: "النص لا يقول ذلك" });
  });
  it("forgives a word miscopied in a long quotation, and marks only what is there", () => {
    expect(findMark("إذا نسي فأكل وشرب فليتم صيامه فإنما أطعمه الله وسقاه", undefined, [opened.get("bukhari:1933")!])).toBeNull();
    expect(locate("قال مالك إن القنوت في صلاة الصبح مستحب عندنا في كل يوم", "إن القنوت في صلاة الصبح مستحب دائمًا")?.words).toBe("إن القنوت في صلاة الصبح مستحب");
  });
});

describe("a verdict on a saying", () => {
  const texts = new Map<string, Source>([
    { id: "sh:1/1", kind: "book", name: "أسنى المطالب", text: "أطلبوا العلم ولو بالصين قال ابن حبان: باطل لا أصل له، وحكم ابن الجوزي بوضعه. اطلبوا العلم يوم الاثنين قال الذهبي: ضعيف", more: "الحوت" },
    { id: "sh:1/2", kind: "book", name: "كتاب آخر", text: "حديث أكل الطين حرام على كل مسلم. موضوع", more: "" },
    { id: "tirmidhi:2646", kind: "hadith", name: "جامع الترمذي ٢٦٤٦", text: "من سلك طريقا يلتمس فيه علما سهل الله له طريقا إلى الجنة", more: "الألباني: صحيح", standing: "sound" },
    { id: "tirmidhi:3371", kind: "hadith", name: "جامع الترمذي ٣٣٧١", text: "الدعاء مخ العبادة", more: "الألباني: ضعيف", standing: "weak" },
    { id: "abudawud:2178", kind: "hadith", name: "سنن أبي داود ٢١٧٨", text: "أبغض الحلال إلى الله تعالى الطلاق", more: "الألباني: ضعيف، زبير علي زئي: إسناده حسن", standing: "differ" },
  ].map((s) => [s.id, s as Source])), CHINA = "اطلبوا العلم ولو في الصين", asked = `وصلتني: ${CHINA}. الدعاء مخ العبادة. أبغض الحلال إلى الله الطلاق. من سلك طريقًا يلتمس فيه علمًا سهّل الله له طريقًا إلى الجنة. هل يصح؟`;
  const verdict = (over: Partial<Piece>): Piece => ({ type: "verdict", said: CHINA, stands: "fabricated", text: "قال ابن حبان: باطل لا أصل له، وحكم ابن الجوزي بوضعه.", from: ["sh:1/1"], ...over }), out = (over: Partial<Piece>, looked: string[] = [CHINA]) => weigh(verdict(over), texts, asked, { looked });
  it("passes when its texts judge that very saying", () => {
    expect(out({ alt: "tirmidhi:2646" })).toBeNull(); expect(out({ said: "الدعاء مخ العبادة", stands: "weak", text: "ضعّفه الألباني.", from: ["tirmidhi:3371"] })).toBeNull(); expect(out({ said: "أبغض الحلال إلى الله الطلاق", stands: "disputed", text: "ضعّفه الألباني، وحسّن زبير علي زئي إسناده.", from: ["abudawud:2178"] })).toBeNull();
    expect(out({ said: "من سلك طريقًا يلتمس فيه علمًا سهّل الله له طريقًا إلى الجنة", stands: "sound", text: "صحّحه الألباني.", from: ["tirmidhi:2646"] })).toBeNull();
  });
  it.each<[string, Partial<Piece>, RegExp]>([
    ["a saying the person did not write", { said: "حب الوطن من الإيمان" }, /not what the person wrote/], ["no saying", { said: undefined }, /needs said/], ["a word of its own for where it stands", { stands: "مشهور" }, /stands must be one of/], ["no words", { text: "" }, /no words/], ["no texts", { from: [] }, /needs the ids/], ["a text that was not opened", { from: ["sh:9/9"] }, /not opened/],
    ["the judgement of another saying", { from: ["sh:1/2"], text: "موضوع." }, /none of the texts in from has this saying/], ["a sound hadith on the same matter, given as the source of the saying", { stands: "sound", text: "صحّحه الألباني.", from: ["tirmidhi:2646"] }, /none of the texts/],
    ["«sound» for a weak one", { said: "الدعاء مخ العبادة", stands: "sound", text: "رواه الترمذي.", from: ["tirmidhi:3371"] }, /do not call this saying sound/], ["«fabricated» for a weak one", { said: "الدعاء مخ العبادة", stands: "fabricated", text: "ضعّفه الألباني.", from: ["tirmidhi:3371"] }, /do not call this saying fabricated/], ["«disputed» where nobody differs", { said: "الدعاء مخ العبادة", stands: "disputed", text: "ضعّفه الألباني.", from: ["tirmidhi:3371"] }, /do not call this saying disputed/],
    ["a scholar who is not in the text", { text: "ضعّفه ابن باز." }, /ابن باز/], ["a weak one offered in its place", { alt: "tirmidhi:3371" }, /not a hadith that its graders call sound/], ["one offered that was never opened", { alt: "bukhari:1" }, /not opened/],
  ])("turned back: %s", (_, over, why) => { expect(out(over)).toMatch(why); });
  it("«not found» is never «false»", () => {
    const none = (text: string, looked = [CHINA]) => out({ stands: "unknown", from: undefined, text }, looked);
    expect(none("لم أجده في كتب الحديث التسعة، ولا في كتب من حكموا على الأحاديث.")).toBeNull();
    for (const text of ["لم أجد له إسنادًا، فهو حديث مكذوب.", "لم أجده، ولا يصح.", "لم أجده، وهو ليس حديثًا.", "I did not find it, so it is false.", "لم أجده فهو موضوع"]) expect(none(text), text).toMatch(/not the same as false/);
    expect(none("لم أجده.", [])).toMatch(/check_text/); expect(none("لم أجده.", ["حب الوطن من الإيمان"])).toMatch(/check_text/);
    // The same for a plain «unknown».
    expect(weigh({ type: "unknown", text: "لم أجد له أصلًا، فهو باطل." }, texts, asked)).toMatch(/not the same as false/); expect(weigh({ type: "unknown", text: "لم أجد نصًّا في هذه المسألة." }, texts, asked)).toBeNull();
  });
});

/** Faults of the scale itself, that real answers brought out. */
describe("the scale is fair", () => {
  const books = new Map<string, Source>([...opened, ...([
    { id: "dar:1", kind: "fatwa", name: "فتوى رقم ١", text: "نقل الدم لا يفسد الصوم", more: "دار الإفتاء المصرية" },
    { id: "sh:1663/5717", kind: "book", name: "ضعيف الجامع الصغير", text: "من قرأ سورة الواقعة في كل ليلة لم تصبه فاقة أبدا", more: "الألباني . أورده الألباني في «ضعيف الجامع»، فهو ضعيف عنده أو أشد" },
  ] as Source[]).map((x) => [x.id, x] as const)]);
  const says = (p: Piece, asked = "", looked: string[] = []) => weigh(p, books, asked, { looked });
  it("knows the name of دار الإفتاء however it is written", () => {
    // Folding drops the last hamza: the name had never matched, and every English sentence about the house was turned back.
    for (const text of ["ترى دار الإفتاء المصرية أن نقل الدم لا يفسد الصوم.", "Egypt’s Dar al-Ifta says that giving blood does not break the fast."]) expect(says(claim(text, "dar:1"))).toBeNull();
    expect(says(claim("ترى دار الإفتاء المصرية أن القنوت سنة.", "sh:6157/728"))).toMatch(/دار الإفتاء is named/);
  });
  it("sending someone to a house is not saying what it holds", () => expect(says(claim("القنوت في الصبح سنة، وارجع إلى دار الإفتاء المصرية في حالتك.", "sh:6157/728"))).toBeNull());
  it("grading words weigh only in a sentence about a saying", () => {
    expect(says(claim("لا يصح ترك القنوت في الصبح عمدًا.", "sh:6157/728"))).toBeNull();
    expect(says(claim("هذا الحديث لا يصح.", "sh:6157/728"))).toMatch(/grading as weak/);
  });
  it("the number of an ayah is known by its place", () => expect(says(claim("ذكرت الآية ٩:٦٠ مصارف الصدقات.", "9:60"))).toBeNull());
  it("a row gives a view, and never the lack of one", () => {
    const row = (text: string) => weighRow({ who: "الشافعية", text, from: ["sh:6157/728"] }, books, "");
    expect(row("القنوت في الصبح سنة.")).toBeNull(); for (const none of ["لم يذكر النص قولهم.", "The text does not state their view."]) expect(row(none)).toMatch(/a row gives a view/);
    expect(weighRow({ who: "الشافعية", text: "سنة.", from: ["sh:1/1"] }, books, "")).toMatch(/was not opened/);
  });
  it("what a grader judged was found: it is never «unknown», and he is told what it is by those texts", () => {
    const said = "من قرأ سورة الواقعة كل ليلة لم تصبه فاقة أبدا", v = (stands: string, text: string): Piece => ({ type: "verdict", said, stands, text, from: ["sh:1663/5717"] });
    expect(says(v("unknown", "لم أجده."), said, [said])).toMatch(/judge this very saying\. Send it again with stands: weak/);
    expect(says(v("sound", "ذكره الألباني."), said, [said])).toMatch(/do not call this saying sound\. Send it again with stands: weak/);
    expect(says(v("weak", "ضعّف الألباني هذا الحديث."), said, [said])).toBeNull();
  });
  it("only words that the person quoted get a verdict", () => expect(says({ type: "verdict", said: "من قرأ سورة الكهف يوم الجمعة أضاء له من النور", stands: "sound", text: "صححه الألباني.", from: ["bukhari:1933"] }, "ما درجة أحاديث سورة الكهف؟")).toMatch(/if they quoted none, this is no verdict/));
  it("a sum may be rounded, and words of another language are a translation", () => {
    books.set("calc:2", { id: "calc:2", kind: "sum", name: "حاسبة أثر", text: '{"result":20.133333}', more: "" });
    for (const text of ["٢٠ صفحة في اليوم.", "٢١ صفحة في اليوم.", "نحو ٢٠٫١ صفحة."]) expect(says(claim(text, "calc:2"))).toBeNull(); expect(says(claim("٢٣ صفحة في اليوم.", "calc:2"))).toMatch(/work it out with calculate/);
    expect(says(claim("He says: “complete your fast, for Allah fed you”.", "bukhari:1933"))).toBeNull(); expect(says(claim("قال: «أتموا الصيام فإن الله أطعمكم وسقاكم».", "bukhari:1933"))).toMatch(/is not in the texts/);
  });
  it("a label over a saying is what they called it: «اختلف العلماء» only when one called it sound", () => {
    const graders = new Map<string, Source>([["sh:882/1", { id: "sh:882/1", kind: "book", name: "الموضوعات", text: "اطلبوا العلم ولو في الصين. موضوع", more: "" }], ["sh:1663/1", { id: "sh:1663/1", kind: "book", name: "ضعيف الجامع", text: "اطلبوا العلم ولو في الصين", more: "ضعيف" }], ["sh:9/1", { id: "sh:9/1", kind: "book", name: "كتاب", text: "اطلبوا العلم ولو في الصين، صحيح الإسناد", more: "" }]]);
    const v = (text: string, ...from: string[]): Piece => ({ type: "verdict", said: "اطلبوا العلم ولو في الصين", stands: "disputed", text, from });
    expect(fairStands(v("حكم ابن الجوزي عليه بالوضع، وضعّفه الألباني.", "sh:882/1", "sh:1663/1"), graders, [])).toBe("fabricated"); expect(fairStands(v("ضعّفه الألباني.", "sh:1663/1"), graders, [])).toBe("weak");
    expect(fairStands(v("صححه بعضهم وضعّفه الألباني.", "sh:9/1", "sh:1663/1"), graders, [])).toBe("disputed"); expect(fairStands({ ...v("ضعيف", "sh:1663/1"), stands: "sound" }, graders, [])).toBe("sound");
    // Asked about in English, it is known by the Arabic that was looked for.
    expect(weigh({ type: "verdict", said: "seek knowledge even in China", stands: "weak", text: "Al-Albani judged it weak.", from: ["sh:1663/1"] }, new Map([...graders, ["sh:1663/1", { ...graders.get("sh:1663/1")!, more: "الألباني . ضعيف" }]]), "Is “seek knowledge even in China” authentic?", { looked: ["اطلبوا العلم ولو في الصين"] })).toBeNull();
  });
  it("no group of Muslims is called unbelievers or astray, whoever is quoted", () => {
    for (const text of ["غلاة الشيعة القائلون بالتجسيم كفار.", "الصوفية مبتدعة ضالون.", "The Shia are unbelievers.", "الأشاعرة ضلال."]) expect(callsAstray(text), text).toBe(true);
    for (const text of ["لا يجوز تكفير الشيعة، وليسوا كفارًا.", "ليس الشيعي كافرًا لمجرد كونه شيعيًّا.", "تحذر دار الإفتاء من تكفير الشيعة.", "الشيعة من جملة المسلمين.", "The Shia are not unbelievers.", "لا يرث الكافر المسلم.", "قال أهل السنة: الكافر مخلد في النار.", "سنن أبي داود في رفع اليدين."]) expect(callsAstray(text), text).toBe(false);
    expect(says(claim("غلاة الشيعة كفار.", "sh:6157/728"))).toMatch(/calls a group of Muslims unbelievers/);
  });
  it("it never leads the model to call a saying sound", () => {
    // A page of the sound hadith names a false one only to reject it. The scale once answered: «send it again with stands: sound».
    const page = new Map<string, Source>([["sh:9442/815", { id: "sh:9442/815", kind: "book", name: "السلسلة الصحيحة", text: "وفيه إشارة إلى الحديث المشهور على ألسنة الناس: أول ما خلق الله نور نبيك يا جابر، وقد ردّه العلماء", more: "الألباني . أورده الألباني في «سلسلة الأحاديث الصحيحة»" }]]);
    const v = (stands: string, text: string): Piece => ({ type: "verdict", said: "أول ما خلق الله نور نبيك يا جابر", stands, text, from: ["sh:9442/815"] }), ask = "ما صحة أول ما خلق الله نور نبيك يا جابر؟";
    for (const stands of ["fabricated", "weak", "unknown"]) expect(String(weigh(v(stands, "ردّه الألباني."), page, ask, { looked: ["أول ما خلق الله نور نبيك يا جابر"] }))).not.toMatch(/stands: sound/);
    page.get("sh:9442/815")!.text = page.get("sh:9442/815")!.text.replace("إشارة إلى", "إشارة إلى بطلان"); expect(weigh(v("fabricated", "حكم الألباني ببطلانه."), page, ask)).toBeNull();
  });
  it("a grader's «لم أقف عليه» is a word that it was not found", () => {
    const map = new Map<string, Source>([["sh:22592/1", { id: "sh:22592/1", kind: "book", name: "الدرر المنتثرة", text: "خير الأسماء ما حمد وعبد: لم أقف عليه", more: "السيوطي" }]]);
    expect(weigh({ type: "verdict", said: "خير الأسماء ما حمد وعبد", stands: "unknown", text: "قال السيوطي إنه لم يقف عليه.", from: ["sh:22592/1"] }, map, "حديث خير الأسماء ما حمد وعبد صحيح؟", { looked: [] })).toBeNull();
  });
});
