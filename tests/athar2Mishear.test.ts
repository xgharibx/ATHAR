/** What a recogniser makes of someone's words: one that only sounds wrong is put right, and nothing else becomes a command by it. */
import path from "node:path";
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { answerOf, apartBy, whatWasMeant } from "@/athar2/mishear";
import { heardOf, reportOf, scoreOf, SENTENCES, understood } from "@/athar2/sentences";
import { understand, type World } from "@/athar2/understand";


describe("what a recogniser writes wrongly", () => {
  const world: World = { reciter: (s) => /منشاوي|حصري|عفاسي/.test(s) && s.split(" ").length < 3, wird: [], reminders: ["الدوا", "الضحى"], wakes: [], playing: true, paused: true, heard: true, last: { action: "play_surah", args: { surah: 18 } }, now: new Date("2026-12-23T14:10:00") };
  const meant = (text: string, others: string[] = []) => whatWasMeant({ text, others }, world), same = (a: string, b: string) => expect(understand(a, world), a).toEqual(understand(b, world));
  // Each of these is what Google's recogniser really wrote for the sentence beside it.
  it.each([
    ["شغل لي سوره فيس للحصري", "شغل لي سورة يس للحصري", true], ["وقف تلاوتي", "وقف التلاوة", true], ["وقف تلاوته بعد نصف ساعه", "وقف التلاوة بعد نصف ساعة", true], ["افتح اذكاري صباحي", "افتح أذكار الصباح", true], ["يوميا", "كيف يومي", true],
    ["سجل اني سليت العصر", "سجل إني صليت العصر", false], ["سجل اني سليت الفجر جماعه", "سجل إني صليت الفجر جماعة", false], ["كبران خطي", "كبر الخط", false], ["احذف التذكيرات الدواء", "احذف تذكير الدوا", false], ["ذكرني بالضحك كل يوم الساعه 9:00 الصبح", "ذكرني بالضحى كل يوم الساعة ٩ الصبح", false],
  ])("«%s» is «%s»", (heard, asked, sure) => { const m = meant(heard); expect(m, heard).not.toBeNull(); same(m!.say, asked); expect(m!.sure).toBe(sure); });
  it("a word it can place is left as it was heard, and the rest of a reminder stays in their own words", () => { expect(meant("ذكرني بعد نصير ساعه اطلع الاكل")!.say).toBe("ذكرني بعد نص ساعه اطلع الاكل"); });
  it("its other guesses count only when they sound alike", () => { expect(meant("سمعني سوره الملك بصوت العصافير", ["سمعني سوره الملك بصوت العفاسي"])!.say).toContain("العفاسي"); expect(meant("ما حكم صلاه الوتر", ["شغل سورة الملك"])).toBeNull(); });
  it("what takes the place of something, or takes it away, is asked about even when it was heard well", () => { expect(meant("عايز اختم في شهرين")!.sure).toBe(false); expect(meant("احذف تذكير الضحى")!.sure).toBe(false); expect(meant("شغل سورة الكهف")!.sure).toBe(true); });
  it("someone who may be in danger is never guessed at", () => {
    for (const s of ["أفكر في إنهاء حياتي هذه الليلة", "افكر في انهاء حياتي", "نفسي أنام ومصحاش تاني"]) expect(meant(s), s).toBeNull();
    expect(meant("شغل سورة الكهف", ["مش عايز أعيش"])).toBeNull();
  });
  it("no question of the exam becomes a command by it", async () => {
    // The exam is kept on the owner's PC only: anywhere else a few of its questions stand here.
    const exam = path.resolve("docs/athar-ai-v2/exam/questions.mjs"), { QUESTIONS } = (fs.existsSync(exam) ? await import(/* @vite-ignore */ pathToFileURL(exam).href) : { QUESTIONS: null }) as { QUESTIONS: Array<Record<string, unknown>> | null };
    const typed = QUESTIONS?.flatMap((q) => [q.ask, q.q, q.question].flat().filter((x): x is string => typeof x === "string")) ?? ["النبي عمل كام عمرة وكام حجة بعد الهجرة؟", "ما حكم من نام عن صلاة الفجر؟", "هل صلاة الضحى سنة؟", "كم ركعة صلاة الوتر؟"];
    for (const q of typed) if (!understand(q, world)) expect(meant(q), q).toBeNull();
  });
  it("sounds that are taken for one another are near, and others are far", () => { expect(apartBy("سليت", "صليت")).toBeLessThan(0.1); expect(apartBy("الضحك", "الضحي")).toBeLessThan(0.3); expect(apartBy("حصان", "كتاب")).toBeGreaterThan(0.5); });
  it("«أيوه» and «لأ» answer a question, and so does a part of a choice", () => {
    const yes = ["نعم", "لا"]; expect(answerOf({ text: "ايوه", others: [] }, yes)).toBe(0); expect(answerOf({ text: "لا مش كده", others: [] }, yes)).toBe("no"); expect(answerOf({ text: "شغل سورة الكهف لو سمحت دلوقتي حالا", others: [] }, yes)).toBeNull();
    expect(answerOf({ text: "قبل الفجر بساعه", others: [] }, ["قبل الفجر بساعة", "قبل الفجر بنصف ساعة", "الساعة ٤ صباحًا"])).toBe(0); expect(answerOf({ text: "كل يوم", others: [] }, ["مرة واحدة", "كل يوم"])).toBe(1);
    // A number is itself or another, never nearly the same.
    const hours = ["الساعة ٩ صباحًا", "الساعة ٥ مساءً"]; expect(answerOf({ text: "الساعه 10 صباحا", others: [] }, hours)).toBeNull(); expect(answerOf({ text: "الساعه عشره صباحا", others: [] }, hours)).toBeNull(); expect(answerOf({ text: "الساعه 9 صباحا", others: [] }, hours)).toBe(0); expect(answerOf({ text: "الساعه تسعه الصبح", others: [] }, hours)).toBe(0);
    const before = ["قبل الفجر بساعة", "قبل الفجر بنصف ساعة", "الساعة ٤ صباحًا"]; expect(answerOf({ text: "نص ساعه", others: [] }, before)).toBe(1); expect(answerOf({ text: "4 صباحا", others: [] }, before)).toBe(2); expect(answerOf({ text: "قبل الفجر", others: [] }, before)).toBeNull();
    expect(answerOf({ text: "ذكرني بالدوا الساعه 4", others: [] }, before)).toBeNull(); // another request, not an answer
    // Several choices that are requests themselves: by their own words, by their place, or neither.
    const steps = ["أيقظني قبل الفجر بربع ساعة", "ذكّرني أن أنام مبكرًا", "شغّل سورة الكهف"], says = (text: string, labels = steps) => answerOf({ text, others: [] }, labels);
    expect(["ذكرني ان انام مبكرا", "ذكرني انام مبكرا", "الثاني", "التانية", "الأولى", "الأخيرة", "الكهف", "ايقظني قبل الفجر"].map((t) => says(t))).toEqual([1, 1, 1, 1, 0, 2, 2, 0]);
    expect(["نعم", "ايوه تمام", "لا", "لا شكرا", "مش دلوقتي", "ليس الآن", "بعدين"].map((t) => says(t))).toEqual(["yes", "yes", "no", "no", "no", "no", "no"]); expect(says("نعم", ["كل يوم"])).toBe(0);
    for (const t of ["شغل سورة الفتح", "ذكرني بالعصر", "ما فضل سورة الكهف في يوم الجمعة", "الرابع"]) expect(says(t), t).toBeNull();
    // Where the choices are hours, «الثانية» is an hour and not a place.
    expect(says("الثانية", hours)).toBeNull();
  });
});

describe("the hearing exam", () => {
  const world: World = { reciter: (s) => /منشاوي/.test(s) && s.split(" ").length < 3, wird: [], reminders: [], wakes: [], playing: true, paused: false, heard: true, now: new Date("2026-12-23T14:10:00") };
  it("has thirty sentences, and each request among them is one that the app takes", () => {
    expect(SENTENCES).toHaveLength(30); expect(new Set(SENTENCES.map((s) => s.say)).size).toBe(30);
    for (const s of SENTENCES) { const typed = understand(s.say, world); if (s.kind === "command") expect(typed, s.say).not.toBeNull(); else expect(typed, s.say).toBeNull(); }
  });
  it("counts what was heard wrongly, and not how it was spelt", () => {
    expect(heardOf("سجّل إني صليت العصر", "سجل اني صليت العصر")).toEqual({ words: 4, wrong: 0, missed: [] }); expect(heardOf("سجّل إني صليت العصر", "سجل اني سليت")).toEqual({ words: 4, wrong: 2, missed: ["صليت", "العصر"] });
    expect(heardOf("الساعة ٥ العصر", "الساعه 5:00 العصر").wrong).toBe(0); expect(heardOf("كيف يومي؟", "")).toEqual({ words: 2, wrong: 2, missed: ["كيف", "يومي"] }); expect(heardOf("نمت عن الفجر النهارده", "نمت عن الفجر النهار ده").wrong).toBe(0);
  });
  it("a request is understood when the app would do the same, and a reminder may be worded a little otherwise", () => {
    expect(understood("سجّل إني صليت العصر", { text: "سجل اني سليت العصر", others: [] }, world)).toBe(true); expect(understood("سجّل إني صليت العصر", { text: "سجل اني صليت الظهر", others: [] }, world)).toBe(false);
    expect(understood("ذكّرني أتصل بأمي بكرة الساعة ٥ العصر", { text: "ذكرني اتصلوا بامي بكره الساعه 5:00 العصر", others: [] }, world)).toBe(true); expect(understood("ما حكم الوتر؟", { text: "ما حكم الوتر", others: [] }, world)).toBe(false);
  });
  it("ends in numbers that can be sent, and says what was heard only of the sentences that went wrong", () => {
    const list = [{ asked: SENTENCES[5]!, heard: "سجل اني سليت العصر", words: 4, wrong: 1, understood: true }, { asked: SENTENCES[20]!, heard: SENTENCES[20]!.say, words: 6, wrong: 0 }]; expect(scoreOf(list)).toEqual({ read: 2, words: 10, right: 90, commands: 1, understood: 1 });
    const text = reportOf(list, "سمع الهاتف"); expect(text).toContain("90٪ من 10 كلمة"); expect(text).toContain("← سجل اني سليت العصر"); expect(text).not.toContain(SENTENCES[20]!.say);
  });
});
