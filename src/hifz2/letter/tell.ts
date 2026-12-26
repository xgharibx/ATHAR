/** The letter and the answer as messages: whoever cannot open the link still reads what was said. */
import { arDigits } from "@/quran2/data/arabic";
import { answerLink, RIGHT, SLIP, TAJWEED, shortLink, type Answer, type Letter, type Noticed, type Says } from "./post";

/** What a word is called on the sheikh's page and in his message. */
export const SAYS: Record<Says, string> = { [SLIP]: "خطأ في الحفظ", [TAJWEED]: "ملاحظة في التجويد", [RIGHT]: "صحيحة" };
export const NOTICES: Record<Noticed, string> = { 1: "نبّهه أثر هنا", 2: "فتح عليه أثر هنا", 3: "توقف هنا", 4: "لم يسمعها أثر جيدًا" };
/** What a sheikh says of tajweed most often: by a touch instead of typing. */
export const TAJWEED_NOTES = ["المد", "الغنة", "الإظهار", "الإدغام", "الإخفاء", "القلقلة", "المخرج", "التفخيم", "الترقيق", "الوقف"] as const;

/** «٢:٠٥». */
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `${arDigits(Math.floor(s / 60))}:${arDigits(String(s % 60).padStart(2, "0"))}`;
};

/** `passage`: what was recited, by its name. */
export function letterText(x: Letter, passage: string): string {
  // Names stand alone: one like «أبو بكر» would change with the words around it.
  return `السلام عليكم ورحمة الله،\nهذه تلاوتي: ${passage}.\nأرجو أن تسمعها، ثم تعلّم على ما أخطأتُ فيه من هنا، وتصلني ملاحظاتك:\n${shortLink(x)}`;
}

/** `word`: a word as the mushaf writes it, `place`: its ayah by name. */
export function answerText(x: Answer, passage: string, word: (w: number) => string, place: (w: number) => string): string {
  const said = x.marks.filter((m) => m.says !== RIGHT);
  const lines = said.map((m) => `• ${place(m.word)}: «${word(m.word)}»، ${SAYS[m.says]}${m.note ? `: ${m.note}` : ""}`);
  const right = x.marks.filter((m) => m.says === RIGHT);
  return [
    `سمعتُ تلاوتك: ${passage}.`,
    x.accepted ? (lines.length ? "مقبولة، وهذه ملاحظات:" : "مقبولة، بارك الله فيك.") : lines.length ? "أعدها بعد مراجعة هذه:" : "أعدها عليّ.",
    ...lines,
    ...(right.length ? [`وما نبّهك أثر عليه هنا صحيح: ${right.map((m) => `«${word(m.word)}»`).join("، ")}`] : []),
    ...(x.note ? [x.note] : []),
    "لتوضع هذه الملاحظات في أثر، افتح:",
    answerLink(x),
  ].join("\n");
}
