/** Where the app's earlier Quran addresses lead in «القرآن الكريم» (see redirects.tsx). */
const toNumber = (raw: string | null): number | null => {
  if (!raw) return null;
  const n = Number(raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Where an earlier address leads, or null for the Quran's home. */
export function quranTargetFor(from: "mushaf" | "q2" | "tafsir", pathname: string, search: string, hash = ""): string {
  const q = new URLSearchParams(search);
  const surah = toNumber(q.get("surah"));
  const ayah = toNumber(q.get("ayah"));
  const validSurah = surah && surah <= 114 ? surah : null;
  if (from === "q2") return pathname.replace(/^\/q2(?=\/|$)/, "/quran") + search;
  if (from === "tafsir") {
    if (validSurah && ayah) return `/quran/tafsir/${validSurah}/${ayah}`;
    if (validSurah) return `/quran/tafsir/read/${validSurah}`;
    return "/quran/tafsir";
  }
  // «/mushaf?surah=18&ayah=10» → the surah at its ayah; «/mushaf/293» → the printed page.
  if (validSurah) return `/quran/read/${validSurah}${ayah ? `?a=${ayah}` : ""}`;
  if (q.get("khatma")) return "/quran/khatma";
  const page = toNumber(pathname.split("/")[2] ?? null) ?? toNumber(q.get("page")) ?? toNumber(new URLSearchParams(hash.replace(/^#/, "")).get("page"));
  if (page && page <= 604) return `/quran/page/${page}`;
  return "/quran/page";
}

/**
 * «الحفظ» and «التسميع» were two sections, and «الحفظ والتسميع» is one (src/hifz2): links that
 * were saved, widgets on the home screen, notifications and older builds lead to the same thing in it.
 * A passage that was recited there is recited here; with its text in sight it was for the tajweed.
 */
export function hifzTargetFor(pathname: string, search: string): string {
  if (/^\/quran\/hifz2(\/|$)/.test(pathname)) return pathname.replace("hifz2", "hifz") + search;
  if (pathname.startsWith("/quran/hifz/similar")) return "/quran/hifz/forks";
  if (!/^\/quran\/(hifz|tasmee)\/session\/?$/.test(pathname)) return "/quran/hifz";
  const q = new URLSearchParams(search);
  const kept = new URLSearchParams();
  const ayahs = q.get("ayahs");
  const page = toNumber(q.get("page")) ?? toNumber(q.get("pages")?.split(",")[0] ?? null);
  const s = toNumber(q.get("s"));
  if (ayahs && /^[\d:,]+$/.test(ayahs)) kept.set("ayahs", ayahs);
  else if (page && page <= 604) kept.set("page", String(page));
  else if (s && s <= 114) {
    kept.set("s", String(s));
    for (const k of ["from", "to"]) if (toNumber(q.get(k))) kept.set(k, String(toNumber(q.get(k))));
  } else return "/quran/hifz";
  const what = kept.toString().replaceAll("%3A", ":").replaceAll("%2C", ",");
  return q.get("mode") === "shown" ? `/quran/tajweed/session?${what}` : `/quran/hifz/recite?way=front&${what}`;
}

