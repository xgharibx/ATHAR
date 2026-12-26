/** The Quran's pages have a design of their own, and the short videos fill the screen. */
const OWN_PAPER = /^\/(quran|mushaf|q2|tafsir|tasmee|ijaz|shorts)(\/|$)/;
/** Where people stop to read: a hadith, a dua, a story, a chapter of adhkar. */
const FOR_READING =
  /^\/(c|hadith|duas|asma|stories|seerah|companions|companion|ask|angels|divine-books|islam-pillars|faith-pillars|faith-branches|major-sins|prayer-guide|wudu|ruqyah|library\/.+|adhkar\/custom|sources)(\/|$)/;

/**
 * How much of the garden the cards of a page let through (src/styles/ufuq.css): some of it, less
 * where people stop to read, or none.
 */
export function cardsOf(pathname: string): "clear" | "reading" | null {
  if (OWN_PAPER.test(pathname)) return null;
  return FOR_READING.test(pathname) ? "reading" : "clear";
}
