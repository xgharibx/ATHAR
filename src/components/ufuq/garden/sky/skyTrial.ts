/**
 * Remembers whether this phone can draw the open sky. A chip that draws it wrong is not
 * asked again. And one that brings the whole app down in the middle of its first try,
 * twice, is not asked a third time.
 */
const KEY = "athar_open_sky_v1";
const NO = "no";
const MOST_TRIES = 2;

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function write(value: string | null) {
  try {
    if (value === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
  } catch {
    // Only for this visit, then.
  }
}

/** Whether to try at all. */
export function skyWorthTrying(): boolean {
  const known = read();
  return known !== NO && !(Number(known) >= MOST_TRIES);
}
/**
 * About to ask something of the chip: if the app never comes back from it, this is what is left. Call what it returns
 * when it has: an app that was only closed between two steps holds nothing against the chip.
 */
export function skyTrying(): () => void {
  const before = read();
  write(String((Number(before) || 0) + 1));
  return () => write(before);
}
/** It came through all of it. */
export const skyTried = () => write(null);
/** It cannot. */
export const skyFailed = () => write(NO);
