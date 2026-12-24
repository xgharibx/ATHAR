/**
 * Arabic words as the library compares them: one spelling for each letter, no
 * vowel marks, and a light stem. The same code reads the books when the index
 * is made, the searches on the server, and later the searches on the phone.
 */

/** Letters and digits only, one spelling of each. */
export const fold = (text: string): string => String(text)
  .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
  .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627").replace(/[\u0649\u06CC]/g, "\u064A").replace(/\u0629/g, "\u0647")
  .replace(/\u0624/g, "\u0648").replace(/\u0626/g, "\u064A").replace(/\u0621/g, "").replace(/\u06A9/g, "\u0643")
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
  .replace(/[^\u0621-\u064Aa-zA-Z0-9]+/g, " ").trim().toLowerCase();

/** Words so common in these books that finding them says nothing. */
export const COMMON = new Set(("في من علي الي عن ما لا ان او ثم لم قد هذا هذه ذلك التي الذي الذين كما كان كانت هو هي هم انا نحن انت به بها بعد قبل حتي بين عند كل بعض "
  + "قال قالت قالوا فقال فقالت فقالوا يقول حدثنا حدثني اخبرنا اخبرني رسول الله عليه النبي نبي لله بالله والله عبد بن ابي ابن ابو انه انها يا فان وان ولا وما ومن اذا فلا فلم ولم له لها لهم عنه عنها اي ايها وهو وهي فهو الا").split(" "));

/** Set phrases of respect. They come off whole, so that «صلّى» still counts where it means prayer. */
const PHRASES = / (?:صلي الله (?:تعالي )?عليه (?:وعلي اله |واله )?(?:وصحبه )?وسلم|صلوات الله (?:وسلامه )?عليه|عليه (?:الصلاه و)?السلام|رضي الله (?:تعالي )?(?:عنهما|عنهم|عنهن|عنها|عنه)|رحمه الله|عز وجل|تبارك وتعالي|سبحانه وتعالي)(?= )/g;

/** A light stem: the article, a joined particle and the common endings come off, never below three letters. */
export function stem(word: string): string {
  let s = word.replace(/^(?:وال|فال|بال|كال|لل|ال)(?=.{3,})/, "");
  if (s === word) s = s.replace(/^[وفبلك](?=.{4,})/, "");
  return s.replace(/(?:هما|كما|تما|وها|ها|هم|هن|كم|كن|نا|ون|ين|ان|ات|وا|يه|ه|ي)$/, (m) => (s.length - m.length >= 3 ? "" : m));
}

/** The words of a text that carry its meaning, as stems, in order. */
export function stems(text: string): string[] {
  const out: string[] = [];
  for (const w of ` ${fold(text)} `.replace(PHRASES, " ").split(" ")) if (w.length > 1 && !COMMON.has(w)) { const s = stem(w); if (s.length > 1) out.push(s); }
  return out;
}

const TELLS = /^[وف]?(?:حدثنا|حدثني|حدثه|حدثهم|حدثها|حدثاه|حدثوه|حدثنيه|حدثناه|حدثهما|حدثك|حدثكم|اخبرنا|اخبرني|اخبره|اخبرهم|اخبرها|اخبراه|اخبروه|اخبرته|اخبرتني|اخبرتهم|اخبرتها|اخبرهما|اخبرناه|انبانا|انباني|انباه|نبانا|نباني|ثنا|سمعت|سمع|سمعه|سمعته|سمعنا|سمعا|قرات|عن|يحدث|يحدثه|يحدثنا|يخبر|يخبرنا|بلغه|بلغني|ذكره|رواه|يرويه)$/;
const SAID = /^[وف]?(?:قال|قالت|قالا|قالوا|يقول|تقول|يقولون)$/;
const PROPHET = /^(?:ل|ب|لل|بال|وال|فال|ال)?نبي$|^(?:ل|ب|و)?رسول$/;
const ASKED = /^[وف]?(?:سال|سالت|سالنا|سالوا|سالته|سالها|يسال|سيل|سيلت|نهي|نهانا|ينهي|نهاهم|نهاني)$/;

/**
 * Where a hadith's own words begin, counted in the words of the folded text:
 * after the chain of narrators, at the companion's name. 0 when there is no chain.
 */
export function chainEnd(folded: string[]): number {
  if (!folded.length || !(TELLS.test(folded[0]!) || SAID.test(folded[0]!) || folded[0] === "و" || folded[0] === "ح")) return 0;
  let link = 0;
  for (;;) {
    let next = -1;
    for (let j = link + 1; j < Math.min(folded.length, link + 17); j++) {
      const w = folded[j]!;
      if (PROPHET.test(w) || ASKED.test(w)) break;
      if (TELLS.test(w)) { next = j; break; }
    }
    if (next < 0) break;
    link = next;
  }
  return PROPHET.test(folded[link + 1] ?? "") ? Math.max(0, previousLink(folded, link)) : link;
}
/** «… عن أبي هريرة عن النبي ﷺ قال»: the companion is the link before the Prophet's. */
function previousLink(folded: string[], link: number): number {
  for (let j = link - 1; j >= Math.max(0, link - 17); j--) if (TELLS.test(folded[j]!)) return j;
  return link;
}
