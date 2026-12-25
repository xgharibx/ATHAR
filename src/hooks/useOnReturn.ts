/**
 * A page stays alive beneath the one opened over it (src/components/KeptScreens.tsx).
 * React stops its effects meanwhile and runs all of them again when it is come
 * back to, as if it were opened anew, while what it knows has stayed. Two things
 * follow for a page:
 *
 * - An effect does not set back what the person did (a filter, a half-written
 *   note). What belongs to a certain hadith or word is kept with its name and
 *   compared while drawing, or set back with `useOnChange`.
 * - What it read once and another page may have changed since (saved things, the
 *   hour) is read again: `useOnReturn`.
 */
import * as React from "react";

/** Runs when the page is come back to, before it is seen. Not when it opens. */
export function useOnReturn(again: () => void): void {
  const opened = React.useRef(false);
  const latest = React.useRef(again);
  React.useLayoutEffect(() => {
    latest.current = again;
  });
  React.useLayoutEffect(() => {
    if (opened.current) latest.current();
    opened.current = true;
  }, []);
}

/** A saved thing that other pages change too: `read` when the page opens, and again each time it is come back to. */
export function useReread<T>(read: () => T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = React.useState(read);
  useOnReturn(() => setValue(read()));
  return [value, setValue];
}

/**
 * Runs once when `value` is another than when the page was last drawn: where
 * something is set back for a new hadith, a new word. (While drawing, as React
 * asks: the old is never seen, and coming back to the page is no change.)
 */
export function useOnChange(value: unknown, change: () => void): void {
  const [last, setLast] = React.useState(value);
  if (!Object.is(last, value)) {
    setLast(value);
    change();
  }
}

/** An action a page takes by itself as it opens (it goes to what its address names) and when `deps` change: never as it is come back to. */
export function useAsItOpens(action: () => void | (() => void), deps: React.DependencyList): void {
  const done = React.useRef<React.DependencyList | null>(null);
  const latest = React.useRef(action);
  React.useLayoutEffect(() => {
    latest.current = action;
  });
  React.useEffect(() => {
    if (done.current?.every((dep, i) => Object.is(dep, deps[i]))) return;
    done.current = deps;
    return latest.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
