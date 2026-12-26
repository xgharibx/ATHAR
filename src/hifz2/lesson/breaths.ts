/**
 * Where a teacher stops for his student to repeat: Sheikh al-Husary's own phrases in his
 * teaching recitation (made by tools/scripts/hifz2/breaths.mjs). A learner is given a long
 * ayah in these, and it is cut nowhere else.
 */
import type { QuranSounds } from "../ear/quran";
import type { Span } from "../tend/wird";

const BASE = import.meta.env.BASE_URL ?? "/";

export class Breaths {
  private readonly lines: string[];
  constructor(file: string) {
    this.lines = file.trim().split(/\r?\n/);
    if (this.lines.length !== 6236) throw new Error("not the teacher's phrases");
  }

  /** In a few ayahs his teaching recitation is cut short, or its timing has lost words: there he is heard in his other one. */
  lost(ayah: number): boolean {
    return this.lines[ayah]!.startsWith("!");
  }

  /** The phrases of an ayah, [from, to), by their words' place in the Quran. One may begin before the end of the one before it: he went back there. */
  of(q: QuranSounds, ayah: number): Span[] {
    const first = q.ayahAt[ayah]!;
    let last = 0;
    return this.lines[ayah]!.replace("!", "").split(" ").map((x) => {
      const [a, b] = x.split("-").map(Number) as [number, number | undefined];
      const from = b === undefined ? last + 1 : a;
      last = b ?? a;
      return [first + from - 1, first + last];
    });
  }
}

let breaths: Promise<Breaths> | null = null;

export function loadBreaths(): Promise<Breaths> {
  breaths ??= fetch(`${BASE}data/hifz2/breaths.txt`)
    .then((res) => {
      if (!res.ok) throw new Error(`breaths: HTTP ${res.status}`);
      return res.text();
    })
    .then(
      (text) => new Breaths(text),
      (error) => {
        breaths = null;
        throw error;
      },
    );
  return breaths;
}
