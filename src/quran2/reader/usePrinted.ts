/** A printed page of the Madina mushaf and all it is drawn with: its words on their lines, its own font, and where the page after it begins. */
import * as React from "react";
import { useQueries } from "@tanstack/react-query";
import { loadMadinaPage, madinaFont, type MadinaPage } from "../data/madina";
import type { Q2Text } from "../data/text";
import { forever } from "../hooks";

/** The surah that begins on the page after, and the line its first word is on: its title may stand at this page's foot. */
function nextStart(after: MadinaPage | undefined): { s: number; line: number } | null {
  const first = after?.glyphs[0];
  if (!first || first.a !== 1) return null;
  const word = after.glyphs.find((g) => g.s === first.s && g.a === 1 && g.n === 1);
  return word ? { s: first.s, line: word.line } : null;
}

export type Printed = {
  data: MadinaPage | undefined;
  /** The page's own font; null while it cannot be had: the words are then written in the section's Quran font, on the same lines. */
  family: string | null;
  next: { s: number; line: number } | null;
  words: ((s: number, a: number, n: number) => string | undefined) | undefined;
  /** It can be drawn. */
  ready: boolean;
  failed: boolean;
};

/** So long is waited for a page's own letters (ms): then its words stand there in the section's font, until they come. */
const PATIENCE = 900;

export function usePrinted(page: number, text: Q2Text | undefined): Printed {
  const [late, setLate] = React.useState(0);
  React.useEffect(() => {
    const timer = setTimeout(() => setLate(page), PATIENCE);
    return () => clearTimeout(timer);
  }, [page]);
  const count = React.useCallback((s: number, a: number) => text?.surahs[s - 1]?.ayahs[a - 1]?.words.length, [text]);
  const word = React.useCallback((s: number, a: number, n: number) => {
    const w = text?.surahs[s - 1]?.ayahs[a - 1]?.words[n - 1];
    return w ? `${w.text}${w.after?.replace(/\s+/g, "") ?? ""}` : undefined;
  }, [text]);
  const [layout, after, font] = useQueries({
    queries: [
      { queryKey: ["q2", "madina", page], queryFn: () => loadMadinaPage(page, count), enabled: Boolean(text), ...forever },
      { queryKey: ["q2", "madina", page + 1], queryFn: () => loadMadinaPage(page + 1, count), enabled: Boolean(text) && page < 604, ...forever },
      { queryKey: ["q2", "madina-font", page, "plain"], queryFn: () => madinaFont(page, "plain"), ...forever },
    ],
  });
  return {
    data: layout.data,
    family: font.data ?? null,
    next: nextStart(after.data),
    words: font.data ? undefined : word,
    ready: Boolean(layout.data && (font.data || font.isError || late === page)),
    failed: layout.isError,
  };
}
