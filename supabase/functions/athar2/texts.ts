/** Names and small readings that every part of the library shares. */

export const BOOKS: Record<string, string> = {
  bukhari: "صحيح البخاري", muslim: "صحيح مسلم", abudawud: "سنن أبي داود", tirmidhi: "جامع الترمذي", nasai: "سنن النسائي",
  ibnmajah: "سنن ابن ماجه", malik: "موطأ مالك", nawawi: "الأربعون النووية", qudsi: "الأربعون القدسية",
};
export const BOOK_KEYS = Object.keys(BOOKS);

/** The scholars whose rulings the books carry, in the order the data numbers them (src/data/hadithTypes.ts). */
export const GRADERS = ["الألباني", "زبير علي زئي", "شعيب الأرناؤوط", "عبد الفتاح أبو غدة", "محمد محيي الدين عبد الحميد", "محمد فؤاد عبد الباقي", "أحمد محمد شاكر", "بشار عواد معروف", "سليم الهلالي"];

export const SURAHS = ("الفاتحة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|الأنفال|التوبة|يونس|هود|يوسف|الرعد|إبراهيم|الحجر|النحل|الإسراء|الكهف|مريم|طه|الأنبياء|الحج|المؤمنون|النور|الفرقان|الشعراء|النمل|القصص|العنكبوت|الروم|لقمان|السجدة|الأحزاب|سبأ|فاطر|يس|الصافات|ص|الزمر|غافر|فصلت|الشورى|الزخرف|الدخان|الجاثية|الأحقاف|محمد|الفتح|الحجرات|ق|الذاريات|الطور|النجم|القمر|الرحمن|الواقعة|الحديد|المجادلة|الحشر|الممتحنة|الصف|الجمعة|المنافقون|التغابن|الطلاق|التحريم|الملك|القلم|الحاقة|المعارج|نوح|الجن|المزمل|المدثر|القيامة|الإنسان|المرسلات|النبأ|النازعات|عبس|التكوير|الانفطار|المطففين|الانشقاق|البروج|الطارق|الأعلى|الغاشية|الفجر|البلد|الشمس|الليل|الضحى|الشرح|التين|العلق|القدر|البينة|الزلزلة|العاديات|القارعة|التكاثر|العصر|الهمزة|الفيل|قريش|الماعون|الكوثر|الكافرون|النصر|المسد|الإخلاص|الفلق|الناس").split("|");

/** The surahs of Madinah, as the mushaf of Madinah heads them; the others are of Makkah. The app's own list is the same (a test holds the two together). */
export const MADINAN: ReadonlySet<number> = new Set([2, 3, 4, 5, 8, 9, 13, 22, 24, 33, 47, 48, 49, 55, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 76, 98, 99, 110]);

/** An ayah in today's spelling, for comparing and searching only. What people see is always the Uthmani text as it is. */
export const plainAyah = (text: string): string => text.replace(/\u0648\u0670/g, "\u0627").replace(/\u0649\u0670/g, "\u0649").replace(/\u0670/g, "\u0627").replace(/\u0671/g, "\u0627").replace(/\u0627[\u06D6-\u06ED\u064B-\u0652]*\u0627/g, "\u0627");

/** Digits as the app shows them. */
export const arabicDigits = (value: string | number): string => String(value).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
/** Words of respect that newer editions print as one sign. Many phones have no picture for it and show an empty box: the words are written out. ﷺ and ﷻ are known everywhere, and stay. */
const SIGNS: Record<string, string> = {
  "\uFD40": "رحمه الله", "\uFD41": "رضي الله عنه", "\uFD42": "رضي الله عنها", "\uFD43": "رضي الله عنهم", "\uFD44": "رضي الله عنهما", "\uFD45": "رضي الله عنهن", "\uFD46": "صلى الله عليه وآله", "\uFD47": "عليه السلام",
  "\uFD48": "عليهم السلام", "\uFD49": "عليهما السلام", "\uFD4A": "عليه الصلاة والسلام", "\uFD4B": "قدس سره", "\uFD4C": "صلى الله عليه وآله وسلم", "\uFD4D": "عليها السلام", "\uFD4E": "تبارك وتعالى", "\uFD4F": "رحمهم الله", "\uFDFE": "سبحانه وتعالى", "\uFDFF": "عز وجل",
};
const SIGN = /\s*([\uFD40-\uFD4F\uFDFE\uFDFF])\s*(?=(.?))/g, HAS_SIGN = /[\uFD40-\uFD4F\uFDFE\uFDFF]/;
export function tidy(text: unknown): string {
  const t = String(text ?? "").replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "");
  return (HAS_SIGN.test(t) ? t.replace(SIGN, (_, sign: string, after: string) => ` ${SIGNS[sign]}${/[،؛:.)\]»]/.test(after) ? "" : " "}`) : t).replace(/\s+/g, " ").trim();
}
