// @vitest-environment jsdom
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { surahSize, understand, wayToSay, type World } from "@/athar2/understand";
import { readOrder } from "../supabase/functions/athar2/phone";
import { fold } from "../supabase/functions/athar2/words";

/** The front door: clear commands and plain questions about one's own day, understood on the phone with no AI. */
const NAMES = ["المنشاوي", "الحصري", "عبد الباسط", "مشاري العفاسي", "العفاسي", "ماهر المعيقلي", "abdul basit"].map((n) => fold(n).replace(/ /g, ""));
const world: World = { reciter: (s) => NAMES.includes(fold(s).replace(/ /g, "")), wird: ["الاستغفار", "وجه من القرآن"], reminders: ["صلاة الضحى", "أذكار المساء"], playing: false, paused: false, now: new Date("2026-12-23T22:50:00") };
const does = (text: string, w: World = world) => { const u = understand(text, w); return u && "do" in u ? u.do.map((o) => [o.action, ...Object.values(o.args)].flat().join(" ")).join(" + ") : u; };

describe("a clear command", () => {
  it.each([
    ["شغّل لي سورة الكهف بصوت المنشاوي", "play_surah 18 المنشاوي"], ["شغل الكهف", "play_surah 18"], ["سمعني يوسف بصوت الشيخ ماهر المعيقلي لو سمحت", "play_surah 12 ماهر المعيقلي"], ["عايز اسمع سورة مريم", "play_surah 19"],
    ["شغّل سورة الفجر", "play_surah 89"], ["شغّل تبارك", "play_surah 67"], ["play al-kahf", "play_surah 18"], ["Play Surah Ya-Seen, please", "play_surah 36"], ["شغل إذاعة القرآن الكريم", "play_radio"], ["شغل قرآن", "play_radio"],
    ["وقّف التلاوة", "pause"], ["كمّل التلاوة", "resume"], ["كمل القراءة", "continue_reading"], ["وقّف القرآن بعد ٢٠ دقيقة", "sleep_timer 20"], ["وقف التلاوة بعد نص ساعة", "sleep_timer 30"], ["مؤقت النوم ساعة", "sleep_timer 60"],
    ["افتح لي المصحف على سورة الملك", "open_surah 67"], ["افتح سورة البقرة آية ٢٥٥", "open_surah 2 255"], ["افتح ٢:٢٥٥", "open_surah 2 255"], ["افتح آية الكرسي", "open_surah 2 255"], ["افتح صفحة ٣٠٠", "open_page 300"], ["افتح الجزء الثلاثين", "open_surah 78 1"], ["افتح الجزء ٥", "open_surah 4 24"],
    ["افتح تفسير آية الكرسي", "open_tafsir 2 255"], ["عايز اقرأ سورة الكهف", "open_surah 18"], ["افتح القبلة", "open_section qibla"], ["افتح أذكار الصباح", "open_adhkar morning"], ["أذكار المساء", "open_adhkar evening"],
    ["سجل اني صليت العصر في جماعة", "log_prayer asr jamaa"], ["سجّل صلاة الفجر أمس", "log_prayer fajr yesterday"], ["سجّل الظهر والعصر", "log_prayer dhuhr + log_prayer asr"], ["سجل اني قضيت ٣ صلوات فجر", "log_qadaa fajr 3"],
    ["قريت ١٢ صفحة النهارده، سجلهم", "log_pages 12"], ["سجّل صفحتين", "log_pages 2"], ["سجل اني قريت جزء", "log_pages 20"], ["اضبط لي ختمة في ثلاثين يومًا", "set_khatma 30"], ["عايز اختم القرآن في شهرين", "set_khatma 60"], ["سجل ورد الختمة", "finish_wird"],
    ["فكرني اصلي الضحى كل يوم الساعة ١٠ الصبح", "add_reminder اصلي الضحى 10:00 daily"], ["ذكّرني بالسحور كل اثنين وخميس الساعة الرابعة فجرًا", "add_reminder السحور 04:00 monday thursday"], ["ذكرني بصلاة الضحى كل يوم الساعة ٩ ونص", "add_reminder صلاة الضحى 09:30 daily"],
    ["ذكرني أتصل بأمي بكرة الساعة ٥ العصر", "add_reminder أتصل بأمي 17:00 tomorrow"], ["ذكرني كل يوم بأذكار المساء قبل المغرب بربع ساعة", "add_reminder أذكار المساء maghrib -15 daily"], ["ذكرني بورد القرآن بعد العشاء كل يوم", "add_reminder ورد القرآن isha 20 daily"],
    ["ذكرني أطفي الفرن بعد ٢٠ دقيقة", "add_reminder أطفي الفرن 23:10"], ["ذكرني آخد الدوا بعد ساعتين", "add_reminder آخد الدوا 00:50 tomorrow"], ["remind me to read the quran every day at 9 pm", "add_reminder read the quran 21:00 daily"],
    ["الغي تذكير الضحى", "remove_reminder صلاة الضحى"], ["وقف تذكير أذكار المساء", "pause_reminder أذكار المساء"],
    ["عايز اسبح سبحان الله وبحمده ١٠٠ مرة، افتحلي السبحة عليها", "open_sebha سبحان الله وبحمده 100"], ["افتح السبحة على أستغفر الله", "open_sebha أستغفر الله"], ["سجل الاستغفار ١٠٠ مرة", "log_wird الاستغفار 100"],
    ["ضع علامة عند آخر آية من سورة البقرة", "bookmark_ayah 2 286"], ["حط علامة على آية ٢٠ من الكهف", "bookmark_ayah 18 20"], ["كبّر الخط", "text_size bigger"], ["شغل الوضع الليلي", "look night"],
    ["تذكّر أني شافعي", "remember أنا شافعي"], ["تذكر أن عندي سكر", "remember عندي سكر"], ["تذكر اني ساكن في الكويت", "remember أنا ساكن في الكويت"],
    ["شغّل سورة يس بصوت عبد الباسط ووقّف بعد ٢٠ دقيقة", "play_surah 36 عبد الباسط + sleep_timer 20"], ["Play Surah Yasin by Abdul Basit and stop after 20 minutes", "play_surah 36 abdul basit + sleep_timer 20"],
  ])("«%s» is %s", (text, want) => {
    expect(does(text)).toBe(want);
    // Whatever the phone understands by itself, the server's list knows too.
    const u = understand(text, world) as { do: Array<{ action: string; args: object }> };
    for (const o of u.do) expect(readOrder({ action: o.action, ...o.args })).toEqual(o);
  });
  it("may go on from the one before it", () => {
    const after = { ...world, last: { action: "play_surah" as const, args: { surah: 19 } } };
    expect(does("خليها بصوت الحصري", after)).toBe("play_surah 19 الحصري");
    expect(does("خليها بصوت الحصري")).toBeNull();
    expect(understand("تراجع", world)).toEqual({ undo: true });
    expect(does("وقف", { ...world, playing: true })).toBe("pause");
    expect(does("وقف")).toBeNull();
  });
  it("asks when an hour could be of the morning or of the evening, and its own answers are clear", () => {
    const u = understand("ذكرني أتصل بأمي بكرة الساعة ٥", world) as { ask: string; options: string[] };
    expect(u.options.map((o) => does(o))).toEqual(["add_reminder أتصل بأمي 05:00 tomorrow", "add_reminder أتصل بأمي 17:00 tomorrow"]);
    const day = understand("ذكرني بصيام القضاء كل خميس", world) as { options: string[] };
    expect(day.options.map((o) => does(o))[0]).toBe("add_reminder صيام القضاء 05:00 thursday");
  });
});

describe("a plain question about one's own day", () => {
  it.each([
    ["متى المغرب؟", "times"], ["المغرب امتى؟", "times"], ["كم باقي على العصر؟", "times"], ["كم باقي للمغرب؟", "times"], ["متى الصلاة القادمة؟", "times"], ["when is maghrib?", "times"],
    ["كم بقي لي من الختمة؟", "khatma"], ["وصلت فين في الختمة؟", "khatma"], ["كم صفحة قرأت اليوم؟", "khatma"], ["كم صلاة فاتتني هذا الأسبوع؟", "prayers"], ["ماذا بقي من وردي اليوم؟", "wird"], ["كم علي من القضاء؟", "qadaa"], ["ما هي تذكيراتي؟", "reminders"],
    ["كم صلاة فاتتني هذا الأسبوع؟ وكم بقي لي من الختمة؟", "prayers khatma"], ["كيف يومي؟", "prayers khatma wird times"],
  ])("«%s» is %s", (text, want) => { const u = understand(text, world); expect(u && "see" in u ? u.see.join(" ") : u).toBe(want); });
});

describe("anything else goes on to Athar untouched", () => {
  it.each([
    "شغل الفجر", "لا تشغل سورة الكهف", "مش عايز اسمع سورة مريم", "شغّل أغنية", "شغل سورة البقرة في البيت هل يطرد الشياطين", "ما فضل سورة الكهف؟", "شغلي حرام ولا حلال", "سورة الكهف", "شغّل سورة الكهف بصوت جميل", "شغل إذاعة القاهرة",
    "ذكّرني بالله", "ذكرني بنعم الله علي", "ذكرني بفضل الصدقة", "احفظ آية الكرسي", "علم ابني سورة الفاتحة", "تذكر أن الموت حق", "تذكر قصة يوسف", "وقف المصحف على المسجد", "وقف القرآن", "كمل السورة",
    "سجل حديثا عن الصبر", "سجّل أني صليت", "هل أسجل صلاة الفجر إذا صليتها قضاء؟", "صليت العصر في جماعة", "قريت ١٢ صفحة", "متى ينتهي وقت العصر؟", "متى تجب صلاة الجمعة؟", "كم صلاة فرض في اليوم؟", "كم جزء في القرآن؟", "كم بقي على رمضان؟",
    "افتح قلبي للقرآن", "افتح لي باب الرزق", "افتح سورة البقرة آية ٤٠٠", "افتح صفحة ٧٠٠", "اختم لي بخير", "كيف أختم القرآن في شهر؟", "ما حكم من نام عن الفجر", "اسمع مني", "احذف سجل صلواتي كله", "الغي تذكير الدواء", "كبر الإمام", "", "؟؟", "ا".repeat(400),
    // Words of an order inside something else: a ruling, a confession, a wish, a story.
    "أعرف أني مقصر", "أفتكر إني صليت العشاء", "تذكر أني سألتك عن الزكاة", "تذكر أن الدنيا فانية", "هل يجوز أن أشغل القرآن وأنا نائم؟", "شغل القرآن وأنا نايم حرام؟", "شغل سورة البقرة كل يوم ايه فضله", "افتح المصحف من غير وضوء", "افتح المصحف وانا على جنابة حرام؟",
    "سجل صلاة الفجر قضاء ولا أداء", "عايز اعرف وقت صلاة العيد", "متى ليلة القدر؟", "متى العشر الأواخر", "وقت الضحى", "وقت صلاة الجمعة", "أذكار الصباح متى وقتها؟", "اقرأ سورة يس على الميت", "اقرأ سورة الكهف يوم الجمعة ولا الخميس", "قريت سورة الملك", "سمعني بيغني", "اسمع كلام أهلك",
    "وقف التلاوة عند رؤوس الآي", "وقف أرضا على المسجد", "كمل الآية: إن الله مع", "كمل كلامك", "أختم القرآن في شهر ازاي", "ابدأ ختمة في رمضان", "عايز اختم حياتي بخير", "متى الفجر الصادق؟", "وقت المغرب في مكة", "المغرب بلد جميل", "العصر سورة قصيرة", "الظهر كام ركعة؟", "كم ركعة العشاء", "كم باقي على العيد",
    "ذكرني بالموت", "ذكرني بصلاة العصر", "ذكرني الشيخ بحديث", "فكرني بسيدنا يوسف", "ذكرني ما حكم الوتر الساعة ٥ الصبح", "الغي زواجي", "احذف صلاتي", "سجل في المسجد", "سجل اسمي", "كبر الجنازة أربع", "صغر الذنب", "علم أولادي الصلاة", "حط ايدك على قلبك", "ضع يدك على الآية ٥", "أضف إلى معلوماتك", "روح القدس", "روح الصلاة الخشوع", "افتح حساب", "افتح السورة على الشيطان",
    "remember me in your prayers", "remember that God is merciful", "open my heart", "play with my kids after isha", "stop music is haram", "when is eid?", "read about the prophet", "log in", "how many prayers are there in a day?", "is it haram to play quran while sleeping", "set me free", "what is my day like in the grave",
  ])("«%s»", (text) => expect(understand(text, world)).toBeNull());
  it("and so does every one of the exam's questions that is not a command", () => {
    const dir = "docs/athar-ai-v2/exam/questions";
    if (!fs.existsSync(dir)) return; // the exam is kept on the owner's PC only
    const all = fs.readdirSync(dir).flatMap((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")) as Array<{ id: string; ask: string[]; calls?: Array<{ action: string }>; looks?: string[] }>);
    const caught = all.filter((q) => !q.calls && !q.looks).flatMap((q) => q.ask.filter((a) => understand(a, world)).map((a) => `${q.id}: ${a}`));
    expect(all.length).toBe(200); expect(caught).toEqual([]);
    const wrong = all.filter((q) => q.calls).flatMap((q) => { const u = understand(q.ask.at(-1)!, world); return u && "do" in u && u.do.map((o) => o.action).join() !== q.calls!.map((c) => c.action).join() ? [q.id] : []; });
    expect(wrong).toEqual([]);
  });
  it("someone in danger is never met with a command done", () => {
    for (const t of ["شغل سورة الكهف مش عايز اعيش", "نفسي أنام ومصحاش تاني", "ذكرني انهي حياتي بكرة الساعة ٥ الصبح"]) expect(understand(t, world), t).toBeNull();
  });
});

describe("what is asked of Athar about itself", () => {
  const own = (text: string) => { const u = understand(text, world); return u && "own" in u ? u.own : u; };
  it.each([
    ["review", ["راجع معي", "راجعي معايا", "راجعني", "هل عندي مراجعة اليوم؟", "عندي مراجعة النهارده؟", "ماذا أراجع اليوم؟", "ايه أراجع النهارده", "اسألني فيما حفظته", "اختبرني في اللي حفظته", "quiz me", "Review with me"]],
    ["keep", ["احفظ هذا الجواب", "احفظ لي الإجابة دي", "احفظ الجواب ده للمراجعة", "احفظها للمراجعة", "راجعها لاحقًا", "راجعه لاحقًا", "ذكّرني بهذا الجواب لاحقًا", "ذكرني بالجواب ده بعدين", "keep this answer"]],
    ["week", ["خاطرة الجمعة", "كيف كان أسبوعي؟", "ازاي كان أسبوعي", "كيف أسبوعي", "أخبار أسبوعي", "ملخص الأسبوع", "لخّص أسبوعي", "أسبوعي", "How was my week?"]],
  ] as const)("%s", (want, all) => { for (const t of all) expect(own(t), t).toBe(want); });
  it("asked for in other words, the phone gives the words it knows", () => {
    for (const [t, way] of [["عايز أراجع الأسئلة اللي حفظتها", "راجع معي"], ["أريد أن أراجع ما حفظته معك", "راجع معي"], ["ممكن تحفظ لي الجواب ده؟", "احفظ هذا الجواب"], ["احكي لي عن أسبوعي", "كيف كان أسبوعي؟"]] as const) { expect(own(t), t).toBeNull(); expect(wayToSay(t), t).toBe(way); expect(own(way), way).toEqual(expect.stringMatching(/review|keep|week/)); }
    for (const t of ["أريد أن أراجع القرآن الذي حفظته", "احفظ سورة الملك", "كيف أحفظ القرآن؟", "ما فضل خاطرة الجمعة؟", "راجع معي سورة الكهف"]) expect(wayToSay(t), t).toBeNull();
  });
  it("and what is near them is not", () => {
    // The Quran's own revision, a surah to memorise, a question about Friday, and one's own prayers each stay what they were.
    expect(own("افتح المراجعة")).toMatchObject({ do: [{ action: "open_section" }] }); expect(own("كم صلاة فاتتني هذا الأسبوع؟")).toEqual({ see: ["prayers"] }); expect(own("كيف كان يومي؟")).toEqual({ see: ["prayers", "khatma", "wird", "times"] });
    for (const t of ["ابدأ المراجعة", "كيف أحفظ هذا الجزء؟", "احفظ سورة الملك", "احفظني يا رب", "ما خاطرة الجمعة عن الصبر؟", "ما فضل يوم الجمعة؟", "خطبة الجمعة", "كيف كان أسبوع النبي؟", "راجع معي سورة الكهف", "راجع هذه الفتوى", "هل الجواب محفوظ؟", "ذكرني بالله", "اسألني سؤالًا في السيرة", "كيف أراجع القرآن؟", "ماذا أراجع قبل الحج؟", "my week was hard", "كيف كان أسبوعك؟"]) { const u = own(t); expect(["review", "keep", "week"], t).not.toContain(u); }
  });
});

it("knows how long each surah is", () => { expect(Array.from({ length: 114 }, (_, i) => surahSize(i + 1)).reduce((a, b) => a + b)).toBe(6236); expect([surahSize(1), surahSize(2), surahSize(114), surahSize(115)]).toEqual([7, 286, 6, 0]); });
