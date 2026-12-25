/**
 * Finding something on the page that is looked at. Other screens wait beneath
 * it in the same document (src/components/KeptScreens.tsx), with parts of the
 * same names; what they draw outside themselves (a sheet, a bar's buttons)
 * waits too, and React gives it `display: none`.
 */
const WAITING = '.kept:not([data-on]), [style*="display: none"]';

export function allOnGlass(selector: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.closest(WAITING));
}

export function findOnGlass(selector: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(selector)) if (!el.closest(WAITING)) return el;
  return null;
}

/** The screen on the glass, without the bars around it. */
export function screenOnGlass(): HTMLElement | null {
  return findOnGlass(".screen") ?? findOnGlass("main") ?? document.getElementById("root");
}
