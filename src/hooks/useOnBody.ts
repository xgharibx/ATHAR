import * as React from "react";

/** What may be said on <body>, and by what: a sheet or a cover; the tasbeeh counting in focus; the Quran section's own sky (its palette). */
type Mark = "sheet" | "tasbeehFocus" | "quranSky";
const said = new Map<Mark, string[]>();

/**
 * Says on <body> that something is there (`data-sheet`, `data-quran-sky`…), for
 * the styles of what stands elsewhere: the bars that step aside for it. A rule
 * that looks for it itself (`body:has(…)`) has the browser search the whole page,
 * and once more in every frame in which anything moves. What waits out of sight
 * says nothing (its effects have ended).
 */
export function useOnBody(mark: Mark, value: string | false): void {
  React.useLayoutEffect(() => {
    if (!value) return;
    const all = said.get(mark) ?? [];
    said.set(mark, all);
    all.push(value);
    document.body.dataset[mark] = value;
    return () => {
      all.splice(all.lastIndexOf(value), 1);
      const left = all.at(-1);
      if (left) document.body.dataset[mark] = left;
      else delete document.body.dataset[mark];
    };
  }, [mark, value]);
}
