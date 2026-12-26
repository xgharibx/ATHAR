/** What the Quran's home works out: which lines of the page are seen, and whether it is Friday. */

/** So many of the page's fifteen lines are seen: enough to go on from, and what comes after the book is still on the screen. */
const LINES = 6;

/** The lines around the ayah where they stopped, [from, to): it begins on the second of them. `line`: 1 to 15. */
export function linesAround(line: number): [number, number] {
  const from = Math.min(15 - LINES, Math.max(0, line - 2));
  return [from, from + LINES];
}

/** Friday begins on Thursday at Maghrib, and ends at its own. */
export function isFriday(now: Date, maghrib: string): boolean {
  const past = now.getHours() * 60 + now.getMinutes() >= Number(maghrib.slice(0, 2)) * 60 + Number(maghrib.slice(3, 5));
  return now.getDay() === (past ? 4 : 5);
}
