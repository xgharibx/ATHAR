import * as React from "react";

/**
 * Something a page loads for a `key` (a hadith, a day; null: nothing to load).
 * It is kept with its key: another key never shows the one before, and a page
 * that is come back to has it still, without asking again or blinking. What
 * failed is asked for again then.
 */
export function useLoadedFor<T>(key: string | null, load: () => Promise<T>): { value: T | null; loading: boolean; failed: boolean } {
  const [got, setGot] = React.useState<{ key: string; value: T | null; failed: boolean } | null>(null);
  const has = React.useRef<string | null>(null);
  const latest = React.useRef(load);
  React.useLayoutEffect(() => {
    latest.current = load;
  });
  React.useEffect(() => {
    if (key === null || has.current === key) return;
    let wanted = true;
    latest.current().then(
      (value) => {
        if (!wanted) return;
        has.current = key;
        setGot({ key, value, failed: false });
      },
      () => {
        if (wanted) setGot({ key, value: null, failed: true });
      },
    );
    return () => {
      wanted = false;
    };
  }, [key]);
  const mine = got?.key === key ? got : null;
  return { value: mine?.value ?? null, loading: key !== null && !mine, failed: mine?.failed ?? false };
}
