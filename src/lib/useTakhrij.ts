/**
 * Shared data-fetching for real hadith grading (takhrij) from dorar.net —
 * bundled pre-crawled data first (instant, offline, covers the hadiths
 * people actually open most), live proxy lookup for everything else (full
 * 36k-hadith coverage). Used by every surface that shows a hadith (full
 * reader, curated Library cards) so they all fetch the same way.
 */
import { getTakhrijFor, type DorarTakhrij } from "@/lib/dorarTakhrij";
import { getBundledTakhrij } from "@/lib/dorarTakhrijBundled";
import { useLoadedFor } from "@/hooks/useLoadedFor";

export function useTakhrij(
  bookKey: string | null | undefined,
  n: number | null | undefined,
  matnText: string | null | undefined,
): { takhrij: DorarTakhrij | null; loading: boolean } {
  const { value: takhrij, loading } = useLoadedFor(bookKey && n && matnText ? `${bookKey}:${n}:${matnText}` : null, async () => {
    const bundled = await getBundledTakhrij(bookKey!, n!);
    // Use the bundled entry only if it actually carries a ruling — an
    // empty pre-crawled entry (nothing found at crawl time) shouldn't
    // block a fresh live lookup with the improved matching.
    if (bundled && (bundled.exact || bundled.others.length > 0)) return bundled;
    return getTakhrijFor(bookKey!, n!, matnText!);
  });

  return { takhrij, loading };
}
