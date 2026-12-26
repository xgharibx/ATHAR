/**
 * Numbers among Arabic words, written in one form on every screen and in every
 * design: ١٢٣, as in the Quran. Names, codes and version numbers are not wrapped
 * in this: they stay as they are, and so does the text of a dhikr.
 */
import { arabicDigits } from "@/lib/prayerSchedule";

/** "12", "3/33", "40%" → "١٢", "٣/٣٣", "٤٠٪". Words are left alone. */
export const inDigits = (text: number | string) => arabicDigits(text).replace(/([٠-٩])\s?%/g, "$1٪");

export function Num({ children }: { children: number | string | ReadonlyArray<number | string> }) {
  return <>{inDigits(Array.isArray(children) ? children.join("") : (children as number | string))}</>;
}
