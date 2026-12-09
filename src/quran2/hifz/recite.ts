/**
 * «القرآن الكريم» — following a recitation from memory, word by word.
 *
 * The speech recogniser writes what it hears in everyday spelling, and makes
 * mistakes: a word heard wrongly, two words written as one, a cough. So the
 * words heard are not checked one at a time against the next expected word
 * (one misheard word would then stop everything after it); the whole of what
 * was heard is laid over the passage, the way two texts are compared:
 *
 * - a heard word close enough to the expected one is that word, said;
 * - a heard word in place of another is that word, said wrongly (missed);
 * - an expected word with nothing heard for it was left out (missed);
 * - heard words that fit nowhere (a repeat, «أعوذ بالله», a cough) are passed over.
 *
 * Only what comes after the last word said is still to come; everything before
 * it is either said or missed. The comparison runs again with every update of
 * the recogniser, over the last stretch only (what is well behind is settled),
 * so it stays quick on a long passage.
 *
 * At the end, the share of words said gives a suggested grade for the memory
 * model; the person can always choose another.
 *
 * Strict (اختياري): the recitation does not move past a word said wrongly or
 * left out. What was heard after it is set aside and the word waits, lit, to
 * be said again; after three tries it is given (as missed) and the recitation
 * goes on. Each such word is a slip, kept for «مواضع تعثّرك».
 */
import { plainKey, skeletonKey, wordKeys } from "../data/arabic";
import { distance } from "../tajweed/levenshtein";
import type { Grade } from "./fsrs";

export type WordMark = "ok" | "missed";

export type ReciteTracker = {
  /** Feed the words heard so far in a recogniser segment (the text grows as it listens). */
  hear: (segment: string, text: string, final: boolean) => void;
  /** The recitation is over: the last words of an unfinished segment count too. */
  finalize: () => void;
  readonly position: number;
  readonly marks: ReadonlyArray<WordMark | undefined>;
  /** The last few words the recogniser wrote, as it wrote them. */
  readonly lastHeard: string;
  /** How many words were heard in all. */
  readonly heardCount: number;
  /** Strict: the word waiting to be said again (−1: none), and the tries so far on it. */
  readonly stuck: { at: number; tries: number };
  /** Strict: the words that needed saying again (indexes), however they ended. */
  readonly slips: ReadonlySet<number>;
  summary: () => { said: number; missed: number; total: number; done: boolean; grade: Grade };
};

/** The suggested grade for a share of the page said correctly. */
export function gradeFor(share: number): Grade {
  if (share >= 0.97) return 4;
  if (share >= 0.85) return 3;
  if (share >= 0.6) return 2;
  return 1;
}

/** A heard word is the expected one from this likeness on (1 is the same word). */
export const SAME_WORD = 0.65;
/**
 * The comparison's score: a word said earns up to 1 (by likeness); a wrong word,
 * a word left out and a heard word that fits nowhere each cost a little. So a
 * stretch of the passage is only taken as reached when words were truly said in
 * it, and one wrong word never stops the words after it from counting.
 */
const WRONG = 0.5;
const LEFT_OUT = 0.5;
const EXTRA = 0.4;
/** Heard words further back than this are settled and not compared again. */
const SETTLE_AFTER = 16;
/** Strict: tries on one word before it is given and the recitation goes on. */
export const STRICT_TRIES = 3;

const bare = (text: string) => text.replace(/\s+/g, "");

/**
 * The opening letters of some surahs («الٓمٓ»، «كٓهيعٓصٓ») are recited by their
 * names, and the recogniser writes the names: «ألف لام ميم». Runs of letter names
 * become the letters, as the mushaf writes them; a lone name only where it can be
 * nothing else («صاد»، «قاف»، «نون»).
 */
const LETTER_NAMES: Record<string, string> = {
  الف: "ا", اليف: "ا", لام: "ل", ميم: "م", صاد: "ص", را: "ر", راء: "ر", كاف: "ك", ها: "ه", هاء: "ه",
  يا: "ي", ياء: "ي", عين: "ع", طا: "ط", طاء: "ط", سين: "س", حا: "ح", حاء: "ح", قاف: "ق", نون: "ن",
};
const LONE_NAMES = new Set(["صاد", "قاف", "نون"]);
export function lettersByName(words: string[]): string[] {
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 2 || (run.length === 1 && LONE_NAMES.has(bare(plainKey(run[0]!))))) {
      const letters = run.map((w) => LETTER_NAMES[bare(plainKey(w))]!).join("");
      // «حمٓ ۝ عٓسٓقٓ» (ash-Shura 1–2) are two words of the mushaf, said in one breath.
      if (letters === "حمعسق") out.push("حم", "عسق");
      else out.push(letters);
    } else out.push(...run);
    run = [];
  };
  for (const w of words) {
    if (LETTER_NAMES[bare(plainKey(w))]) run.push(w);
    else {
      flush();
      out.push(w);
    }
  }
  flush();
  return out;
}

type ExpectedWord = { keys: string[]; skeleton: string };

/** Opening letters the recogniser may write as one word, the way they sound («ياسين» for «يسٓ»). */
const SPELLED_OPENINGS: Record<string, string[]> = { يس: ["ياسين"], طه: ["طاها"], حم: ["حاميم"], طس: ["طاسين"], طسم: ["طاسينميم"] };

function prepare(word: string): ExpectedWord {
  const keys = [...new Set(wordKeys(word).map(bare))].filter(Boolean);
  keys.push(...(SPELLED_OPENINGS[bare(plainKey(word))] ?? []));
  return { keys, skeleton: bare(skeletonKey(word)) };
}

/** How alike a heard word (or two heard words together) is to an expected word: 0 to 1. */
export function likeness(want: ExpectedWord, heardRaw: string): number {
  const heard = bare(plainKey(heardRaw));
  if (!heard) return 0;
  let best = 0;
  for (const key of want.keys) {
    if (key === heard) return 1;
    // Short words must be heard exactly: «من» is not «ما».
    if (key.length <= 2 || heard.length <= 2) continue;
    best = Math.max(best, 1 - distance(key, heard) / Math.max(key.length, heard.length));
  }
  const sk = bare(skeletonKey(heardRaw));
  if (want.skeleton.length >= 3 && sk === want.skeleton) best = Math.max(best, 0.9);
  return best;
}

type Step = "said" | "wrong" | "joined" | "left" | "extra";

/**
 * Lay heard words over expected words (the heard ones used up in full, the
 * expected ones only as far as they go). Returns, for each expected word
 * reached, whether it was said, and how many expected words were reached.
 */
export function alignWords(
  expected: ExpectedWord[],
  heard: string[],
  /** The likeness of expected word i with heard word j (or heard words j−1 and j together); cached by the caller. */
  likenessOf?: (i: number, j: number, two: boolean) => number,
): { said: boolean[]; heardAt: number[]; reached: number } {
  const n = expected.length;
  const m = heard.length;
  const w = m + 1;
  const score = new Float64Array((n + 1) * w).fill(-Infinity);
  const step = new Uint8Array((n + 1) * w);
  const STEPS: Step[] = ["said", "wrong", "joined", "left", "extra"];
  score[0] = 0;
  const sims = new Map<number, number>();
  const sim = (i: number, j: number, two = false) => {
    if (likenessOf) return likenessOf(i, j, two);
    const key = (i * w + j) * 2 + (two ? 1 : 0);
    let v = sims.get(key);
    if (v === undefined) {
      v = likeness(expected[i]!, two ? `${heard[j - 1]}${heard[j]}` : heard[j]!);
      sims.set(key, v);
    }
    return v;
  };
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const k = i * w + j;
      if (!i && !j) continue;
      let best = -Infinity;
      let how = 0;
      const offer = (v: number, st: number) => {
        if (v > best) {
          best = v;
          how = st;
        }
      };
      if (i && j) {
        const sm = sim(i - 1, j - 1);
        const from = score[(i - 1) * w + j - 1]!;
        if (sm >= SAME_WORD) offer(from + sm, 0);
        else offer(from - WRONG, 1);
      }
      // Two heard words for one expected word («يا أيها» for «يَٰٓأَيُّهَا»).
      if (i && j >= 2) {
        const sm = sim(i - 1, j - 1, true);
        if (sm >= SAME_WORD) offer(score[(i - 1) * w + j - 2]! + sm - 0.05, 2);
      }
      if (i) offer(score[(i - 1) * w + j]! - LEFT_OUT, 3);
      if (j) offer(score[i * w + j - 1]! - EXTRA, 4);
      score[k] = best;
      step[k] = how;
    }
  }
  // Where the expected text reached ends best (what follows is still to come); among equals, the furthest.
  let end = 0;
  for (let i = 1; i <= n; i++) if (score[i * w + m]! >= score[end * w + m]!) end = i;
  const said = new Array<boolean>(end).fill(false);
  const heardAt = new Array<number>(end).fill(-1);
  let i = end;
  let j = m;
  while (i > 0 || j > 0) {
    const how = STEPS[step[i * w + j]!]!;
    if (how === "said" || how === "wrong") {
      said[i - 1] = how === "said";
      heardAt[i - 1] = j - 1;
      i--;
      j--;
    } else if (how === "joined") {
      said[i - 1] = true;
      heardAt[i - 1] = j - 1;
      i--;
      j -= 2;
    } else if (how === "left") {
      i--;
    } else {
      j--;
    }
  }
  return { said, heardAt, reached: end };
}

export function createReciteTracker(expectedWords: string[], onChange?: () => void, options: { strict?: boolean } = {}): ReciteTracker {
  const strict = Boolean(options.strict);
  const expected = expectedWords.map(prepare);
  const n = expected.length;
  const marks: Array<WordMark | undefined> = new Array(n).fill(undefined);
  /** Every word heard, in order; a segment's words are added once they are stable. */
  const heard: string[] = [];
  const consumed = new Map<string, number>();
  /** The latest text of each segment not yet final. */
  const open = new Map<string, string>();
  /** Settled up to here: expected words before `fixedI` and heard words before `fixedJ` are not compared again. */
  let fixedI = 0;
  let fixedJ = 0;
  let pos = 0;
  let lastHeard = "";
  let stuck = { at: -1, tries: 0 };
  const slips = new Set<number>();
  // Likeness of an expected word with a heard word, kept across updates (heard words never change once
  // added): each pair is worked out once. Per heard word, a map from the expected word's index.
  const single: Array<Map<number, number>> = [];
  const joined: Array<Map<number, number>> = [];
  const cachedLikeness = (gi: number, gj: number, two: boolean) => {
    const store = two ? joined : single;
    const row = (store[gj] ??= new Map());
    let v = row.get(gi);
    if (v === undefined) {
      v = likeness(expected[gi]!, two ? `${heard[gj - 1]}${heard[gj]}` : heard[gj]!);
      row.set(gi, v);
    }
    return v;
  };

  const update = () => {
    const window = Math.min(n, fixedI + Math.max(30, (heard.length - fixedJ) * 2 + 20));
    const i0 = fixedI;
    const j0 = fixedJ;
    const { said, heardAt, reached } = alignWords(expected.slice(fixedI, window), heard.slice(fixedJ), (i, j, two) => cachedLikeness(i0 + i, j0 + j, two));
    // Everything before the last word said is settled as said or missed; after it, still to come.
    let last = -1;
    for (let k = 0; k < reached; k++) if (said[k]) last = k;
    for (let k = fixedI; k < n; k++) marks[k] = undefined;
    if (strict) {
      // A word before the last one said was said wrongly or left out: stop there.
      let slip = -1;
      for (let k = 0; k <= last; k++) {
        if (!said[k]) {
          slip = k;
          break;
        }
      }
      if (slip >= 0) {
        const at = fixedI + slip;
        for (let k = fixedI; k < at; k++) marks[k] = "ok";
        const tries = stuck.at === at ? stuck.tries + 1 : 1;
        slips.add(at);
        if (tries >= STRICT_TRIES) {
          // Given after three tries: missed, and on to the next word.
          marks[at] = "missed";
          fixedI = at + 1;
          stuck = { at: -1, tries: 0 };
        } else {
          fixedI = at;
          stuck = { at, tries };
        }
        // What was heard after the slip is set aside: the recitation picks up again from the word.
        fixedJ = heard.length;
        pos = fixedI;
        onChange?.();
        return;
      }
    }
    for (let k = 0; k <= last; k++) marks[fixedI + k] = said[k] ? "ok" : "missed";
    const before = pos;
    pos = last >= 0 ? fixedI + last + 1 : fixedI;
    if (stuck.at >= 0 && pos > stuck.at) stuck = { at: -1, tries: 0 };
    // Settle what is well behind the newest words: compared again it could only shift the newest.
    for (let k = last; k >= 0; k--) {
      if (said[k] && heardAt[k] >= 0 && heardAt[k]! < heard.length - fixedJ - SETTLE_AFTER) {
        fixedI += k + 1;
        fixedJ += heardAt[k]! + 1;
        break;
      }
    }
    if (pos !== before || last >= 0) onChange?.();
  };

  const add = (words: string[]) => {
    if (!words.length) return;
    heard.push(...words);
    lastHeard = heard.slice(-6).join(" ");
    update();
  };

  return {
    hear(segment, text, final) {
      const words = lettersByName(text.split(/\s+/).filter(Boolean));
      // The last word of an unfinished segment may still change: wait for it.
      const stable = final ? words : words.slice(0, -1);
      const already = consumed.get(segment) ?? 0;
      if (final) open.delete(segment);
      else open.set(segment, text);
      const fresh = stable.slice(already);
      consumed.set(segment, Math.max(already, stable.length));
      // What is being heard is shown as it comes, the word still forming included.
      const forming = !final && words.length > stable.length ? words[words.length - 1]! : "";
      if (fresh.length) {
        heard.push(...fresh);
        lastHeard = [...heard.slice(forming ? -5 : -6), ...(forming ? [forming] : [])].join(" ");
        update();
      } else if (forming) {
        lastHeard = [...heard.slice(-5), forming].join(" ");
        onChange?.();
      }
    },
    finalize() {
      const tail: string[] = [];
      for (const [segment, text] of open) {
        const words = lettersByName(text.split(/\s+/).filter(Boolean));
        tail.push(...words.slice(consumed.get(segment) ?? 0));
        consumed.set(segment, words.length);
      }
      open.clear();
      add(tail);
    },
    get position() {
      return pos;
    },
    get marks() {
      return marks;
    },
    get lastHeard() {
      return lastHeard;
    },
    get heardCount() {
      return heard.length;
    },
    get stuck() {
      return stuck;
    },
    get slips() {
      return slips;
    },
    summary() {
      const said = marks.filter((m) => m === "ok").length;
      const missed = n - said;
      return { said, missed, total: n, done: pos >= n, grade: gradeFor(n ? said / n : 0) };
    },
  };
}
