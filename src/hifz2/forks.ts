/**
 * «المفترق»: where the reciter's words come from. Memory slips between two places that
 * are nearly the same: someone says «وكلوا منها» in al-Baqarah 58, and it is said so in
 * al-A'raf 161. The other place is found here in the Quran's own words, by their
 * sounds: it is only told when the words around it are the same there, and the word
 * itself is as the reciter said it.
 */
import { canon } from "./ear/evidence";
import { ALONE, GOING, type QuranSounds } from "./ear/quran";

/** The same words, said otherwise in another place. `word` is that place's word; `same` is how many words around it are the same. */
export type Fork = { word: number; same: number };

export class Forks {
  private readonly q: QuranSounds;
  /** Every word of the Quran by a number: two words that sound the same have the same one. */
  private readonly name: Int32Array;
  private readonly names = new Map<string, number>();
  /** Where each of them stands. */
  private readonly places: number[][] = [];
  /**
   * And by how each sounds said alone. What stands beside a word changes its end («نَعِيمٍ» before «وَ» and before
   * «عَلَى»), and right before two places part the words beside it are not the same.
   */
  readonly alone: Int32Array;
  readonly alonePlaces: number[][] = [];

  constructor(q: QuranSounds) {
    this.q = q;
    this.name = this.number(GOING, this.names, this.places);
    this.alone = this.number(ALONE, new Map(), this.alonePlaces);
  }

  private number(form: number, names: Map<string, number>, places: number[][]): Int32Array {
    const { sounds, formAt, formLength, words } = this.q;
    return Int32Array.from({ length: words }, (_, w) => {
      const key = canon(sounds, formAt[w * 4 + form]!, formLength[w * 4 + form]!);
      let n = names.get(key);
      if (n === undefined) {
        names.set(key, (n = places.length));
        places.push([]);
      }
      places[n]!.push(w);
      return n;
    });
  }

  /** Do two words sound the same in their places? */
  same(a: number, b: number): boolean {
    return this.name[a] === this.name[b];
  }
  /** In how many places does this word stand, sounding so? */
  often(w: number): number {
    return this.places[this.name[w]!]!.length;
  }

  /** How many words in a row are the same before `a` and `b`, and after them (up to four each way, inside the surah). */
  private around(a: number, b: number, afterA = a, afterB = b): [number, number] {
    const { alone, q } = this;
    let before = 0;
    while (before < 4 && a - before > 0 && b - before > 0 && alone[a - before - 1] === alone[b - before - 1]) before++;
    let after = 0;
    while (after < 4 && afterA + after + 1 < q.words && afterB + after + 1 < q.words && alone[afterA + after + 1] === alone[afterB + after + 1]) after++;
    return [before, after];
  }

  /** Word `w` was said with these sounds: where does it stand so, among the same words? */
  ofChange(w: number, as: number[]): Fork | null {
    const n = this.names.get(canon(as, 0, as.length));
    if (n === undefined || n === this.name[w]) return null;
    return this.best(this.places[n]!.map((x) => [x, ...this.around(w, x)] as const));
  }

  /** A word of the Quran that sounds like this, wherever it stands; not the word asked for. */
  wordOf(as: number[], not: number): number | null {
    const n = this.names.get(canon(as, 0, as.length));
    return n === undefined || n === this.name[not] ? null : this.places[n]![0]!;
  }

  /** Words `from` … `to` were left out: where do the words on either side of them stand together? */
  ofGap(from: number, to: number): Fork | null {
    if (from < 1 || to + 1 >= this.q.words) return null;
    const joined = this.places[this.name[to + 1]!]!.filter((x) => x > 0 && (x < from || x > to + 1) && this.name[x - 1] === this.name[from - 1]);
    // The words after the gap follow the words before it there. What is the same is counted on both sides of the joint,
    // and there must be some on each: «والأرض إن» stands in many places.
    return this.best(joined.map((x) => [x, ...this.around(from, x, to, x - 1)] as const).filter(([, before, after]) => before > 1 && after > 0));
  }

  /**
   * The reciter slid from before word `w` to about word `there`: did they go the way of the same words? Then it is told
   * exactly where that way goes on: after the words that were said here just before.
   */
  ofSlide(w: number, there: number): Fork | null {
    let found: Fork | null = null;
    for (let d = 0; d <= 8; d = d > 0 ? -d : 1 - d) {
      const x = there + d;
      if (x < 1 || x >= this.q.words || x === w) continue;
      const [same] = this.around(w, x);
      if (same >= 2 && same > (found?.same ?? 0)) found = { word: x, same };
    }
    return found;
  }

  /** The place with the most words the same; none when it hangs on a single common word, or when several fit as well. */
  private best(list: Array<readonly [number, number, number]>): Fork | null {
    const good = list.map(([word, before, after]) => ({ word, same: before + after })).filter((f) => f.same >= 2);
    if (!good.length) return null;
    const most = Math.max(...good.map((f) => f.same));
    const first = good.filter((f) => f.same === most);
    return first.length === 1 || most >= 4 ? first[0]! : null;
  }
}
