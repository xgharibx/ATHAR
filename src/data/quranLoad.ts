/**
 * The Quran for the app's pages outside the Quran section (the home's ayah,
 * the app's search, saved ayahs, Spotlight, «اسأل أثر»): the same verified
 * text the section reads, Tanzil's Uthmani text with its metadata, shaped as
 * before (114 surahs of ayah strings, and each ayah's page).
 *
 * One text everywhere: no second copy in the app, and nothing fetched from
 * another site. The first ayah of each surah is the ayah alone (the basmala is
 * the surah's heading, not part of its first ayah), as in the mushaf.
 */
import type { QuranDB, QuranPageMap } from "./quranTypes";
import { ayahText, loadQuran2Text } from "@/quran2/data/text";
import { loadQuran2Meta } from "@/quran2/data/meta";
import { SURAH_NAMES } from "@/lib/surahNames";
import { idbDropLegacyQuran } from "@/lib/quranIDB";

let dbPromise: Promise<QuranDB> | null = null;
let pageMapPromise: Promise<QuranPageMap> | null = null;

/** The 114 surahs, each with its name («سورة الفاتحة») and its ayahs as written. */
export function loadQuranDB(): Promise<QuranDB> {
  if (!dbPromise) {
    dbPromise = Promise.all([loadQuran2Text(), loadQuran2Meta()])
      .then(([text, meta]) => {
        // The copy an earlier version kept on the device is not read any more.
        try {
          void idbDropLegacyQuran();
        } catch {
          /* best-effort */
        }
        return text.surahs.map((surah, i) => ({
          id: surah.id,
          name: `سورة ${SURAH_NAMES[i] ?? meta.surahs[i]!.name}`,
          englishName: meta.surahs[i]!.tname,
          ayahs: surah.ayahs.map(ayahText),
        }));
      })
      .catch((error) => {
        dbPromise = null;
        throw error;
      });
  }
  return dbPromise;
}

/** Each ayah's page in the Madani mushaf of 604 pages, «s:a» → page. */
export function loadQuranPageMap(): Promise<QuranPageMap> {
  if (!pageMapPromise) {
    pageMapPromise = loadQuran2Meta()
      .then((meta) => {
        const map: Record<string, number> = {};
        let page = 0;
        for (let s = 1; s <= 114; s++) {
          for (let a = 1; a <= meta.surahs[s - 1]!.ayahs; a++) {
            const next = meta.pages[page];
            if (next && next[0] === s && next[1] === a) page++;
            map[`${s}:${a}`] = page;
          }
        }
        return { totalPages: meta.pages.length, map };
      })
      .catch((error) => {
        pageMapPromise = null;
        throw error;
      });
  }
  return pageMapPromise;
}
