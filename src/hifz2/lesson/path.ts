/**
 * The way through a lesson, one thing to do after the other, by what came of the one before:
 *
 *   اسمع                 the ayah, in the teacher's voice;
 *   ردّد والنص أمامك      each of his phrases, right after him;
 *   ردّد والنص يخفّ       the whole ayah, with only the beginnings given;
 *   من حفظك              until it is right twice in a row, with no help;
 *
 * then together with what was learned before it, so that the steps between the ayahs are
 * learned too; and at the end all of it. What slipped is practised where it slipped, and
 * nobody is held at one place: after some tries the lesson goes on, and it comes back later.
 *
 * «قدر ما يمكن ضبطه بالإعادة مرتين بالرفق»: twice, gently, is al-Zarnuji's measure for a
 * beginner's lesson. More in one sitting adds little; coming back later the same day, and
 * the next, adds much (tend/back.ts).
 *
 * Nothing here sounds, listens or waits (lesson.ts does), so every turn of it can be tested.
 */
import type { Span } from "../tend/wird";
import { fivesOf, wordsIn, type Piece } from "./pieces";

export type Step = "whole" | "hear" | "echo" | "fade" | "heart" | "join" | "all";

export type Task = {
  step: Step;
  /** The piece it is about; when it reaches over several, the last of them, and the first. */
  piece: number;
  since: number;
  /** The words to hear or to say, [from, to). */
  words: Span;
  /** How many right ones in a row are still asked for. */
  left: number;
  /** It is asked for once more: something slipped. */
  again: boolean;
};

/** What came of a turn. */
export type Outcome = {
  /** Every word said, as it is, and no help given. */
  clean: boolean;
  /** The words that slipped or were given, by their place in the Quran. */
  slips: number[];
  /** A word had to be given. */
  given: boolean;
  /** Words that were not heard well. Nothing is held against them; from memory the ayah is asked for once more. */
  unsure?: number[];
};

/** The five are heard one after the other before the first is learned, when they are no more than so many words: a minute or so. */
const HEARD_FIRST = 40;
/** From memory: right so many times in a row. */
const TWICE = 2;
/** An ayah of fewer words has no beginning to be given: it goes straight to memory. */
const FADES = 4;
/** What is said together with a new ayah: about so many words back. */
const BACK = 30;
/** After so many tries the lesson goes on; and after an ayah was said again so often, with all of its steps. */
const TRIES: Record<Step, number> = { whole: 1, hear: 1, echo: 3, fade: 3, heart: 5, join: 3, all: 3 };
const ENOUGH = 8;
/** A hard word is practised with its neighbours, in a phrase of at least so many words. */
const PRACTISE = 5;

export class Path {
  now: Task | null = null;
  /** The pieces learned so far, from the first of the lesson on. */
  learned: number;
  /** Was all of it said from memory at the end, with no word given? */
  whole = false;
  /** How often each piece had to be said again. */
  readonly again = new Map<number, number>();

  readonly pieces: Piece[];
  readonly from: number;
  readonly to: number;
  readonly fives: Span[];
  private queue: Task[] = [];
  private readonly tries = new Map<string, number>();
  /** How it stood before the last turn. */
  private before: { now: Task; queue: Task[]; learned: number; tries: Array<[string, number]>; again: Array<[number, number]> } | null = null;

  /** Pieces [from, to) are today's; those before `from` were learned on an earlier day, or before a break. */
  constructor(pieces: Piece[], from: number, to: number) {
    this.pieces = pieces;
    this.from = this.learned = from;
    this.to = to;
    this.fives = fivesOf(from, to);
    // Where it stopped the last time: what was learned then is said once, before something new.
    if (from > 0) this.queue.push(this.over("join", this.back(from - 1, 0), from - 1));
    this.fives.forEach(([a, b], n) => {
      if (b - a > 1 && wordsIn(pieces.slice(a, b)) <= HEARD_FIRST) this.queue.push(this.over("whole", a, b - 1));
      for (let i = a; i < b; i++) {
        this.learn(i);
        const last = i === b - 1;
        if (last && n === this.fives.length - 1) this.queue.push(this.over("all", from, i));
        else if (last && n > 0) this.queue.push(this.over("join", Math.max(from, a - 1), i));
        else if (i > a) this.queue.push(this.over("join", last ? a : this.back(i, a), i));
      }
    });
    this.next();
  }

  /** The five that is being learned. */
  get five(): number {
    const at = this.now?.piece ?? this.to - 1;
    return Math.max(0, this.fives.findIndex(([a, b]) => at >= a && at < b));
  }

  /** What came of what was asked. True when it is asked for once more only because it was not heard well. */
  took(o: Outcome): boolean {
    const t = this.now;
    if (!t) return false;
    this.before = { now: t, queue: [...this.queue], learned: this.learned, tries: [...this.tries], again: [...this.again] };
    if (o.clean && o.unsure?.length && this.onceMore(t, o.unsure)) return true;
    this.goOn(t, o);
    return false;
  }

  private goOn(t: Task, o: Outcome): void {
    const key = `${t.step} ${t.words.join("-")}`;
    const tries = (this.tries.get(key) ?? 0) + 1;
    if (o.clean || t.step === "hear" || t.step === "whole") {
      if (t.step === "heart" && t.left > 1) {
        this.now = { ...t, left: t.left - 1, again: false };
        return;
      }
      this.done(t, key, true);
      return;
    }
    const slipped = this.slipped(t, o.slips);
    for (const i of slipped) this.again.set(i, (this.again.get(i) ?? 0) + 1);
    if (tries >= TRIES[t.step] || slipped.some((i) => this.again.get(i)! >= ENOUGH)) {
      this.done(t, key, false);
      return;
    }
    this.tries.set(key, tries);
    const once = { ...t, again: true };
    if (t.step === "echo") this.queue.unshift(...(tries > 1 ? this.practise(t, o.slips) : []), once);
    else if (t.step === "heart") this.queue.unshift(...(o.given || tries > 1 ? this.phrases(t, o.slips) : []), ...(o.given && tries === 1 ? this.fade(t.piece) : []), { ...once, left: this.need });
    else if (t.step === "fade") this.queue.unshift(...this.phrases(t, o.slips), once);
    else {
      // Where it slipped, the ayah is said alone once more, and then all together.
      const back = slipped.flatMap((i) => [...this.phrases({ ...t, piece: i, since: i }, o.slips), this.task("heart", i, 1)]);
      this.queue.unshift(...back, once);
    }
    this.next();
  }

  /** «قلتُها صحيحة»: the last turn was right after all, and the lesson goes on from there. False when there is none to speak of. */
  forgive(): boolean {
    const { before } = this;
    if (!before) return false;
    this.now = before.now;
    this.queue = before.queue;
    this.learned = before.learned;
    this.tries.clear();
    before.tries.forEach(([k, n]) => this.tries.set(k, n));
    this.again.clear();
    before.again.forEach(([k, n]) => this.again.set(k, n));
    this.took({ clean: true, slips: [], given: false });
    this.before = null;
    return true;
  }

  /** «أحفظها»: whoever knows this ayah already says it once, and goes on. */
  skip(): void {
    const t = this.now;
    if (!t || t.step === "join" || t.step === "all") return;
    const at = t.step === "whole" ? this.learned : t.piece;
    const rest = this.queue.findIndex((x) => x.step === "heart" && x.piece === at);
    if (t.step !== "heart") this.queue.splice(0, rest + 1);
    this.queue.unshift(this.task("heart", at, 1));
    this.next();
  }

  /** As a teacher who did not hear a word asks for that ayah alone, and does not ask twice. */
  private onceMore(t: Task, words: number[]): boolean {
    if (t.step !== "heart" && t.step !== "join" && t.step !== "all") return false;
    const key = `heard ${t.step} ${t.words.join("-")}`;
    if (this.tries.has(key)) return false;
    this.tries.set(key, 1);
    if (t.step === "heart") return true;
    if (t.step === "all") this.whole = true;
    this.queue.unshift(...this.slipped(t, words).map((i) => this.task("heart", i, 1)));
    this.next();
    return true;
  }

  // ——— The parts of it ———

  private task(step: Step, piece: number, left = 1): Task {
    const p = this.pieces[piece]!;
    return { step, piece, since: piece, words: [p.from, p.to], left, again: false };
  }
  /** Several pieces, one after the other. */
  private over(step: Step, since: number, piece: number): Task {
    return { step, piece, since, words: [this.pieces[since]!.from, this.pieces[piece]!.to], left: 1, again: false };
  }
  /** The first piece to say together with this one. */
  private back(piece: number, least: number): number {
    let k = piece;
    let words = 0;
    while (k > least && (k === piece || words + wordsIn(this.pieces.slice(k - 1, k)) <= BACK)) words += wordsIn(this.pieces.slice(--k, k + 1));
    return k;
  }

  private learn(piece: number): void {
    this.queue.push(this.task("hear", piece));
    for (const words of this.pieces[piece]!.breaths) this.queue.push({ ...this.task("echo", piece), words });
    this.queue.push(...this.fade(piece), this.task("heart", piece, this.need));
  }
  /** Where the lesson is one ayah, all of it at the end is that ayah once more. */
  private get need(): number {
    return this.to - this.from === 1 ? TWICE - 1 : TWICE;
  }
  private fade(piece: number): Task[] {
    const p = this.pieces[piece]!;
    return p.to - p.from >= FADES ? [this.task("fade", piece)] : [];
  }

  /** The pieces of a turn in which something slipped. */
  private slipped(t: Task, slips: number[]): number[] {
    const out: number[] = [];
    for (let i = t.since; i <= t.piece; i++) if (slips.some((w) => w >= this.pieces[i]!.from && w < this.pieces[i]!.to)) out.push(i);
    return out;
  }
  /** The teacher's phrases in which something slipped, to be said after him again. */
  private phrases(t: Task, slips: number[]): Task[] {
    const p = this.pieces[t.piece]!;
    // Where a phrase begins before the end of the last one, its words are in both: once is enough.
    const seen = new Set<number>();
    return p.breaths.flatMap((words) => {
      const mine = slips.filter((w) => w >= words[0] && w < words[1] && !seen.has(w));
      mine.forEach((w) => seen.add(w));
      return mine.length ? [{ ...this.task("echo", t.piece), words, again: true }] : [];
    });
  }
  /** A hard word, with the words beside it. */
  private practise(t: Task, slips: number[]): Task[] {
    const [from, to] = t.words;
    const w = slips.find((x) => x >= from && x < to);
    if (w === undefined || to - from < PRACTISE) return [];
    return [{ ...t, words: [Math.max(from, w - 1), Math.min(to, w + 2)], again: true }];
  }

  private done(t: Task, key: string, clean: boolean): void {
    this.tries.delete(key);
    if (t.step === "heart") this.learned = Math.max(this.learned, t.piece + 1);
    if (t.step === "all") this.whole = clean;
    this.next();
  }
  private next(): void {
    this.now = this.queue.shift() ?? null;
  }
}
