/**
 * What the Quran's home shows of «الحفظ والتسميع» (quran2/home): a few numbers and shapes, read from the phone once the
 * home is on the screen. No page of the section is opened for it, and nothing is worked out that takes long.
 */
import { getForks, getHeld, getLetters } from "./db";
import { getTakes } from "./mine/store";

export type Glance = {
  /** The ayahs that are held, by their place in the mushaf (0 to 6235). */
  held: number[];
  /** Places that were mixed up: the two ayahs of each, «2:58» and «7:161». The latest first. */
  forks: Array<[string, string]>;
  /** «مصحفي بصوتي»: the pages in which their voice is kept, and its strokes in the latest. */
  mine: { pages: number; shape: number[] | null };
  /** Recitations that went to their sheikh and have no answer yet, and those that have. */
  letters: { waiting: number; answered: number };
};

const ayah = (word: string): string => word.slice(0, word.lastIndexOf(":"));

export async function loadGlance(): Promise<Glance> {
  const [held, forks, takes, letters] = await Promise.all([getHeld(), getForks(), getTakes(), getLetters()]);
  const pairs = new Map(forks.sort((a, b) => b.last - a.last).map((f) => [[ayah(f.here), ayah(f.there)].sort().join("|"), [ayah(f.here), ayah(f.there)] as [string, string]]));
  const latest = takes.reduce<(typeof takes)[number] | null>((x, t) => (!x || t.at > x.at ? t : x), null);
  return {
    held: held.map((h) => h.id).sort((a, b) => a - b),
    forks: [...pairs.values()].slice(0, 7),
    mine: { pages: new Set(takes.map((t) => t.page)).size, shape: latest ? Array.from(latest.shape) : null },
    letters: { waiting: letters.filter((x) => !x.answer).length, answered: letters.filter((x) => x.answer).length },
  };
}
