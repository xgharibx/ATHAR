import { useNoorStore } from "@/store/noorStore";
import { useQ2Store, type Q2UfuqPalette } from "./store";

export type QuranLook = "paper" | "night" | "afaq";

/** The looks to choose from, and their names: «أفق» only in the «أفق» design. */
export const LOOK_CHOICES: Array<{ look: QuranLook; label: string }> = [
  { look: "afaq", label: "أفق" },
  { look: "paper", label: "فاتح" },
  { look: "night", label: "داكن" },
];

/**
 * The look of the Quran: in the classic designs, «سَحَر» (parchment) or «ليل»;
 * in «أفق», «أفق» itself by default (its sky, garden and colours), or either.
 */
export function useQuranLook(): {
  look: QuranLook;
  ufuq: boolean;
  cycle: () => void;
  next: QuranLook;
  /** Choose a look outright (in the classic designs «أفق» stands for the parchment). */
  choose: (look: QuranLook) => void;
  /** The page dark or light, as the printed page's own button sets it: back to the light look you had. */
  setDark: (dark: boolean) => void;
} {
  const ufuq = useNoorStore((s) => s.prefs.designMode === "ufuq");
  const palette = useQ2Store((s) => s.prefs.palette);
  const ufuqPalette = useQ2Store((s) => s.prefs.ufuqPalette ?? "afaq");
  const ufuqDay = useQ2Store((s) => s.prefs.ufuqDay ?? "afaq");
  const setPrefs = useQ2Store((s) => s.setPrefs);
  const look: QuranLook = ufuq ? ufuqPalette : palette;
  const order: Q2UfuqPalette[] = ["afaq", "paper", "night"];
  const next: QuranLook = ufuq ? order[(order.indexOf(ufuqPalette) + 1) % order.length]! : palette === "night" ? "paper" : "night";
  const choose = (l: QuranLook) => {
    if (!ufuq) {
      setPrefs({ palette: l === "night" ? "night" : "paper" });
      return;
    }
    // The light look you leave for the night is the one the day brings back.
    if (l === "night" && ufuqPalette !== "night") setPrefs({ ufuqPalette: "night", ufuqDay: ufuqPalette });
    else setPrefs({ ufuqPalette: l });
  };
  const cycle = () => choose(next);
  const setDark = (dark: boolean) => choose(dark ? "night" : ufuq ? ufuqDay : "paper");
  return { look, ufuq, cycle, next, choose, setDark };
}
