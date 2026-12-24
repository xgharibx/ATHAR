/**
 * Arabic words as the library compares them: one spelling for each letter, no
 * vowel marks, and a light stem. The same code reads the books when the index
 * is made, the searches on the server, and later the searches on the phone.
 */

/** What each character becomes: a letter or digit in its one spelling, "" when it falls out, and nothing at all when it only parts two words. */
const LETTER: Array<string | undefined> = (() => {
  const out: Array<string | undefined> = new Array(0x10000), put = (from: number, to: number, as: (c: number) => string) => { for (let c = from; c <= to; c++) out[c] = as(c); };
  const same = (c: number) => String.fromCharCode(c), digit = (zero: number) => (c: number) => String(c - zero);
  put(0x0621, 0x064A, same); put(0x61, 0x7A, same); put(0x30, 0x39, same); put(0x41, 0x5A, (c) => same(c).toLowerCase());
  put(0x0660, 0x0669, digit(0x0660)); put(0x06F0, 0x06F9, digit(0x06F0));
  // Vowel marks, signs of the mushaf, the long stroke, and marks of direction that no one sees.
  for (const [from, to] of [[0x0610, 0x061A], [0x064B, 0x065F], [0x0670, 0x0670], [0x06D6, 0x06ED], [0x0640, 0x0640], [0x200B, 0x200F], [0x202A, 0x202E], [0x2066, 0x2069], [0xFEFF, 0xFEFF], [0x0621, 0x0621]]) put(from!, to!, () => "");
  for (const [from, to] of [["\u0622\u0623\u0625\u0671", "\u0627"], ["\u0649\u06CC\u0626", "\u064A"], ["\u0629", "\u0647"], ["\u0624", "\u0648"], ["\u06A9", "\u0643"]]) for (const c of from!) out[c.charCodeAt(0)] = to;
  return out;
})();
/** Letters and digits only, one spelling of each. Read a character at a time: it runs over whole books, and the server's time is short. */
export function fold(text: string): string {
  const all = String(text); let out = "", apart = false;
  for (let i = 0; i < all.length; i++) {
    const as = LETTER[all.charCodeAt(i)];
    if (as === undefined) apart = true;
    else if (as) { out += apart && out ? ` ${as}` : as; apart = false; }
  }
  return out;
}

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
/**
 * The same, for a text as it is written: the chain is over, at the latest, where
 * words are quoted. What a book adds after them, «ورواه ابن فضيل …», is no chain.
 */
export function chainOf(text: string): number {
  const quote = /["«“]\s*[^"»”\s][^"»”]{11,}/.exec(text);
  return chainEnd(fold(quote ? text.slice(0, quote.index) : text).split(" "));
}
/** «… عن أبي هريرة عن النبي ﷺ قال»: the companion is the link before the Prophet's. */
function previousLink(folded: string[], link: number): number {
  for (let j = link - 1; j >= Math.max(0, link - 17); j--) if (TELLS.test(folded[j]!)) return j;
  return link;
}
