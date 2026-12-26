/**
 * The screen a screen belongs under: where back leads when nothing lies
 * beneath it (a widget, a shortcut or a shared link opened it first).
 * Everything not named here belongs under the home.
 */
const ABOVE: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\/hadith\/(?!memo$|today$)([^/]+)\/[^/]+$/, "/hadith/$1"],
  [/^\/hadith\/.+$/, "/hadith"],
  [/^\/quran\/hifz\/(mine\/.+|radd)$/, "/quran/hifz/mine"],
  [/^\/quran\/(hifz|tajweed|tafsir|roots)\/.+$/, "/quran/$1"],
  [/^\/quran\/.+$/, "/quran"],
  [/^\/listen\/reciter\/.+$/, "/listen/reciters"],
  [/^\/listen\/qiyam\/.+$/, "/listen/qiyam"],
  [/^\/listen\/album\/.+$/, "/listen/tawasheeh"],
  [/^\/listen\/.+$/, "/listen"],
  [/^\/ijaz\/miracles\/.+$/, "/ijaz/miracles"],
  [/^\/(ijaz|library|video-library|settings)\/.+$/, "/$1"],
];

export function screenAbove(path: string): string {
  const screen = path.split(/[?#]/, 1)[0]!.replace(/(.)\/+$/, "$1");
  const rule = ABOVE.find(([pattern]) => pattern.test(screen));
  return rule ? screen.replace(rule[0], rule[1]) : "/";
}
