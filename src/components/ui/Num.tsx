/**
 * Numbers among Arabic words. The classic writes every number on a screen in one
 * form, ١٢٣, as most of the app always did; «أفق» shows what it is given. Names,
 * codes and version numbers are not wrapped in this: they stay as they are.
 */
import * as React from "react";
import { arabicDigits } from "@/lib/prayerSchedule";
import { useNoorStore } from "@/store/noorStore";

/** "12", "3/33", "40%" → "١٢", "٣/٣٣", "٤٠٪". Words are left alone. */
export const classicDigits = (text: number | string) => arabicDigits(text).replace(/([٠-٩])\s?%/g, "$1٪");

/** The way to write a number in the design in use, for text put together in code. */
export function useDigits(): (text: number | string) => string {
  const ufuq = useNoorStore((s) => s.prefs.designMode === "ufuq");
  return ufuq ? String : classicDigits;
}

export function Num({ children }: { children: number | string | ReadonlyArray<number | string> }) {
  const ufuq = useNoorStore((s) => s.prefs.designMode === "ufuq");
  // «أفق» gets the very pieces it was given: joined into one, a letter may move by a hair.
  if (ufuq) return <>{children}</>;
  return <>{classicDigits(Array.isArray(children) ? children.join("") : (children as number | string))}</>;
}
