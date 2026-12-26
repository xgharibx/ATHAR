/**
 * The printed letters of today's pages, brought before they are recited. The phone apps fetch the
 * 604 pages' letters by themselves after they are installed, from the page last read on
 * (madinaAutoDownload); what is to be recited today should not wait for its turn. Whoever has
 * switched that off, or saves data, gets each page's letters when it is opened, as always.
 */
import { Capacitor } from "@capacitor/core";
import { saveMadinaFonts } from "@/quran2/data/madina";
import { useQ2Store } from "@/quran2/store";
import { inWords } from "./tend/names";
import type { Tend } from "./tend/useTend";
import { pageOfWord, type Quran } from "./words";

/** The printed pages of what is still to be recited today, in its order: what was missed of the night comes first. */
export function pagesToday(quran: Pick<Quran, "q" | "pages">, tend: Pick<Tend, "rows" | "night">): number[] {
  const words = [...inWords(quran, tend.night?.left ?? []), ...tend.rows.flatMap((r) => (r.part === "weak" ? r.left : inWords(quran, r.left)))];
  const out = new Set<number>();
  for (const [from, to] of words) for (let p = pageOfWord(quran.pages, from); p <= pageOfWord(quran.pages, to - 1); p++) out.add(p);
  return [...out];
}

let busy = false;

/** Fetches those that are not on the phone yet. With no connection nothing happens, and the next visit tries again. */
export async function bringLetters(quran: Pick<Quran, "q" | "pages">, tend: Pick<Tend, "rows" | "night">): Promise<void> {
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (busy || saving || !Capacitor.isNativePlatform() || useQ2Store.getState().prefs.autoMadinaFonts === false) return;
  busy = true;
  try {
    await saveMadinaFonts("plain", () => undefined, undefined, pagesToday(quran, tend));
  } catch {
    // The page is written in the text's own font until its letters come.
  } finally {
    busy = false;
  }
}
