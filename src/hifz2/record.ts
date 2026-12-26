/**
 * «محضر العرض»: what a sitting leaves behind. Made from what the sheikh did and the
 * listener heard, by rules only; nothing is graded, and nobody is asked for a grade.
 */
import type { Habits } from "./ear/evidence";
import { COMING, MISSED, VAGUE, type Recited } from "./ear/listener";
import type { QuranSounds } from "./ear/quran";
import type { Forks } from "./forks";
import type { Prayer } from "./pray/share";
import type { Way } from "./settings";
import type { Before } from "./tend/teach";
import type { Ending, Level, Moment, Pause } from "./sheikh";
import { sameSurah } from "./words";

export type MarkKind =
  /** «تنبيه»: an alert, and the reciter needed no more. */
  | "alert"
  /** «فتح»: the word was given. */
  | "opened"
  /** «تردّد»: a pause longer than their own usual one, that they came out of alone. */
  | "pause"
  /** «لم أسمعه جيدًا»: counted for nothing. */
  | "vague"
  /** Went on in another place. */
  | "moved"
  /** Heard otherwise, but of the kind this level does not speak of. */
  | "aside";

/** The reciter's own mark, reciting silently: the word was not what they said. A reason beside those of ear/evidence.ts. */
export const SELF = 10;
/** Marked by their sheikh, for a slip of memory, and for tajweed: his word stands over the listener's. */
export const SHEIKH = 11;
export const SHEIKH_TAJWEED = 12;

export type Mark = {
  kind: MarkKind;
  words: number[];
  /** What was wrong (ear/evidence.ts), the sound asked for and the one heard; 0 for a silence. */
  reason: number;
  sound: number;
  heard: number;
  /** The place the slip came from, or slid to. */
  there?: number;
  /** The words just before are the same there: a fork (fork/map.ts). */
  fork?: true;
  /** A word of the Quran that sounds as what was said: any place it stands in. */
  like?: number;
  /** How long the pause was. */
  ms?: number;
  ending?: Ending;
  /** When, from the start (ms). */
  at: number;
  /** What the sheikh said of it. */
  note?: string;
};

/**
 * What was recited and not measured: in a prayer, where nothing listens; or to another
 * person, a sheikh or a friend. It was recited, and says nothing of how firm it is, unless
 * he marked what was not as it is (`sheikh`).
 */
export type Told = "prayed" | "person";

/** The sheikh's own word on a recitation: he heard it, near or far, and marked it (letter/). */
export type OfSheikh = { name: string; accepted: boolean; note?: string; /** The letter it answers. */ letter?: number };

export type SittingRecord = {
  /** When it began: the record's own number too. */
  at: number;
  ms: number;
  way: Way | Told;
  /** The prayer it was recited in (pray/share.ts). */
  prayer?: Prayer;
  level: Level;
  /** What was recited, [from, to), by the words' place in the Quran. */
  stretches: Array<[number, number]>;
  /** How many words were said. */
  words: number;
  marks: Mark[];
  /** Words the reciter put right before anything was said to them. */
  caught: number[];
  sheikh?: OfSheikh;
  /** The end of a lesson: these ayahs, [from, to), are held from now on, but for those in which a word was given. */
  lesson?: [number, number];
  /** What this sitting changed in the memory of what is held, as it was before (tend/teach.ts). */
  before?: Before;
  /** It came from another device of the person, long after it was recited: its marks stayed there, and only how many they were is known (rows.ts). */
  light?: Numbers;
};

/** Did Athar hear it? */
export const aloud = (r: Pick<SittingRecord, "way">): boolean => r.way === "front" || r.way === "pocket";
/** Was it heard by Athar, judged by the reciter in their mind, or marked by their sheikh? */
export const measured = (r: Pick<SittingRecord, "way" | "sheikh">): boolean => aloud(r) || r.way === "silent" || r.sheikh !== undefined;

export type Numbers = { alerts: number; opened: number; pauses: number; vague: number };

export function numbersOf(r: Pick<SittingRecord, "marks" | "light">): Numbers {
  if (r.light) return r.light;
  const count = (kind: MarkKind) => r.marks.filter((m) => m.kind === kind).length;
  return { alerts: count("alert"), opened: count("opened"), pauses: count("pause"), vague: count("vague") };
}

/**
 * Where a recitation began. The first words are said before it is known where the
 * reciter is; within three words of an ayah's beginning, that is where they began.
 */
export function beginning(q: QuranSounds, first: number): number {
  const a = q.ayahAt[q.ayahOf(first)]!;
  return first - a <= 3 ? a : first;
}

/** The stretches of the Quran in what was recited: the basmala between surahs is not counted, and a place left at once is not one. */
function stretchesOf(q: QuranSounds, recited: Recited[]): { stretches: Array<[number, number]>; words: number } {
  const stretches: Array<[number, number]> = [];
  let words = 0;
  for (const r of recited) {
    let from = -1;
    let last = -1;
    let said = 0;
    const close = () => {
      if (from >= 0 && said >= 3) {
        stretches.push([beginning(q, from), last + 1]);
        words += said;
      }
      from = last = -1;
      said = 0;
    };
    r.words.forEach((w, i) => {
      if (w >= q.words) return;
      if (from >= 0 && w !== last + 1) close();
      if (from < 0) from = w;
      last = w;
      if (r.state[i] !== COMING && r.state[i] !== MISSED) said++;
    });
    close();
  }
  return { stretches, words };
}

/** Where a slip comes from: the same words elsewhere, or at least the word that was said. */
export function trace(m: Moment, forks: Forks | null): Pick<Mark, "there" | "like" | "fork"> {
  if (m.there !== undefined) {
    const slid = forks?.ofSlide(m.words[0]!, m.there);
    return slid ? { there: slid.word, fork: true } : { there: m.there };
  }
  if (!forks || m.cause !== "slip") return {};
  if (m.as) {
    const fork = forks.ofChange(m.words[0]!, m.as);
    if (fork) return { there: fork.word, fork: true };
    const like = forks.wordOf(m.as, m.words[0]!);
    return like === null ? {} : { like };
  }
  const from = m.words[0]!;
  const to = m.words[m.words.length - 1]!;
  if (to - from + 1 !== m.words.length) return {};
  const fork = forks.ofGap(from, to);
  return fork ? { there: fork.word, fork: true } : {};
}

function markOf(m: Moment, kind: MarkKind, forks: Forks | null): Mark {
  return {
    kind,
    words: m.words,
    reason: m.reason,
    sound: m.sound,
    heard: m.heard,
    ...trace(m, forks),
    ...(m.ending ? { ending: m.ending } : {}),
    at: m.at * 20,
  };
}

export function buildRecord(input: {
  q: QuranSounds;
  forks: Forks | null;
  at: number;
  ms: number;
  way: Way;
  level: Level;
  moments: Moment[];
  quietly: Moment[];
  pauses: Pause[];
  caught: number[];
  recited: Recited[];
}): SittingRecord {
  const { q, forks } = input;
  const marks: Mark[] = [];
  const add = (m: Mark) => {
    // Words given one after the other to someone who stays silent are one opening.
    const before = marks[marks.length - 1];
    if (m.kind === "opened" && before?.kind === "opened" && !m.reason && !before.reason && before.words[before.words.length - 1] === m.words[0]! - 1 && sameSurah(q, before.words[0]!, m.words[0]!)) {
      before.words = [...before.words, ...m.words];
      if (m.ending) before.ending = m.ending;
      return;
    }
    marks.push(m);
  };
  for (const m of input.moments) add(markOf(m, m.cause === "elsewhere" && m.ending === "moved" ? "moved" : m.rung === 3 ? "opened" : "alert", forks));
  const spoken = new Set(marks.flatMap((m) => (m.kind === "moved" ? [] : m.words)));
  for (const p of input.pauses) if (!spoken.has(p.word)) marks.push({ kind: "pause", words: [p.word], reason: 0, sound: 0, heard: 0, ms: p.ms, at: p.at * 20 });
  // Words heard poorly, side by side ones together; and those that sounded otherwise in a way this level leaves alone.
  for (const r of input.recited) {
    r.words.forEach((w, i) => {
      if (r.state[i] !== VAGUE || w >= q.words || spoken.has(w)) return;
      const last = marks[marks.length - 1];
      if (last?.kind === "vague" && last.words[last.words.length - 1] === w - 1 && last.words.length < 4) last.words = [...last.words, w];
      else marks.push({ kind: "vague", words: [w], reason: 0, sound: 0, heard: 0, at: Math.max(0, r.at[i]!) * 20 });
    });
  }
  for (const m of input.quietly) if (!m.words.some((w) => spoken.has(w))) marks.push(markOf(m, "aside", forks));
  return {
    at: input.at,
    ms: input.ms,
    way: input.way,
    level: input.level,
    ...stretchesOf(q, input.recited),
    marks,
    caught: input.caught.filter((w) => !spoken.has(w)),
  };
}

/**
 * The places to recite again, and nothing else: the ayah of each mark, or in a long ayah
 * from the stop before it to the one after (`mayStop`: may one stop after this word?).
 * A mark on an ayah's first word is about the step into it, so the end of the ayah
 * before comes with it.
 */
export function placesAgain(q: QuranSounds, marks: Mark[], mayStop: (word: number) => boolean): Array<[number, number]> {
  const NEAR = 3;
  const FAR = 14;
  const JOIN = 4;
  const ranges: Array<[number, number]> = [];
  for (const m of marks) {
    if (m.kind === "moved" || m.kind === "aside" || m.kind === "vague") continue;
    const first = m.words[0]!;
    const last = m.words[m.words.length - 1]!;
    if (last >= q.words) continue;
    const a = q.ayahAt[q.ayahOf(first)]!;
    const b = q.ayahAt[q.ayahOf(last) + 1]!;
    let from = a;
    let to = b;
    if (b - a > 16) {
      from = Math.max(a, first - NEAR);
      while (from > a && first - from < FAR && !mayStop(from - 1)) from--;
      to = Math.min(b, last + 1 + NEAR);
      while (to < b && to - last <= FAR && !mayStop(to - 1)) to++;
    }
    if (first === a && a > 0 && sameSurah(q, a - 1, a)) from = Math.max(q.ayahAt[q.ayahOf(a - 1)]!, a - JOIN);
    ranges.push([from, to]);
  }
  ranges.sort((x, y) => x[0] - y[0]);
  const out: Array<[number, number]> = [];
  for (const r of ranges) {
    const l = out[out.length - 1];
    if (l && r[0] <= l[1] + 2) l[1] = Math.max(l[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** «قلتُها صحيحة»: the mark goes, and what was heard is remembered as this person's way of saying that sound. */
export function without(r: SittingRecord, mark: number): SittingRecord {
  return { ...r, marks: r.marks.filter((_, i) => i !== mark) };
}

/** The sounds that were heard as others in this recitation: [the sound, what was heard]. */
export const waysOf = (r: SittingRecord | null): Array<[number, number]> =>
  (r?.marks ?? []).filter((m) => m.sound > 0 && m.heard > 0 && m.reason !== SELF).map((m) => [m.sound, m.heard]);

export function learned(habits: Habits | null, sound: number, heard: number): Habits {
  const said = new Map(habits?.said ?? []);
  const took = new Map((habits?.took ?? []).map(([c, o, n]) => [`${c}:${o}`, n]));
  if (sound > 0 && heard > 0) {
    said.set(sound, Math.min(300, (said.get(sound) ?? 0) + 30));
    took.set(`${sound}:${heard}`, Math.min(250, (took.get(`${sound}:${heard}`) ?? 0) + 25));
  }
  return { said: [...said], took: [...took].map(([k, n]) => [...(k.split(":").map(Number) as [number, number]), n] as [number, number, number]) };
}
