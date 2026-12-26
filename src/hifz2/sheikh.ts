/**
 * When to speak. The listener says what it heard; this decides what a sheikh would do
 * with it: wait, tap once, say again the last words that were right, and only then give
 * the next one. Two alerts and then the word («فتح») is Al-Azhar's rule for its
 * international competition. It never speaks over the reciter: the tap may come while
 * they go on, a voice only when they stop.
 *
 * Nothing here plays or shows anything: it takes news and time, and hands out acts
 * (sitting.ts does them), so every second of it can be tested (tests/hifz2Sheikh.test.ts).
 */
import { ANOTHER, LETTER_CHANGED, SKIPPED, VOWEL_CHANGED } from "./ear/evidence";
import { DONE, ELSEWHERE, HIMSELF, MENDED, PLACE, SLIP, type EarEvent, type View } from "./ear/listener";

/** «ليّن», «كالشيخ», «كالمسابقة». */
export type Level = "gentle" | "sheikh" | "contest";

/** How far help has gone: nothing, a tap, the last words again, the word itself. */
export type Rung = 0 | 1 | 2 | 3;

/** How a moment ended: put right by the reciter, or after the word was given; passed over; or the reciter chose to go on elsewhere. */
export type Ending = "mended" | "given" | "passed" | "moved";

export type Moment = {
  id: number;
  cause: "silence" | "slip" | "elsewhere";
  /** The words it is about, by their place in the Quran. The first is the one a sheikh would give. */
  words: number[];
  /** What was wrong (evidence.ts), the sound asked for and the one heard; 0 when it is a silence. */
  reason: number;
  sound: number;
  heard: number;
  /** Where the reciter slid to. */
  there?: number;
  /** For a changed word: its sounds as they were said. */
  as?: number[];
  /** In the recitation's time, frames of 20 ms. */
  at: number;
  rung: Rung;
  ending?: Ending;
};

/** A silence longer than the reciter's usual one, that they came out of alone. */
export type Pause = { word: number; ms: number; at: number };

export type Act =
  | { do: "tap"; second: boolean }
  /** Say these words again: the last ones that were right. */
  | { do: "recall"; words: number[] }
  /** Give these words. */
  | { do: "give"; words: number[] }
  /** Nothing was said after several words were given: rest until the voice comes back. */
  | { do: "rest" };

/**
 * How long to wait inside an ayah, and at its end (ms). In 162 recitations from memory
 * half of the silences inside an ayah were under 0.9 s and nine in ten under 2.9 s, and
 * after most of the longer ones the reciter simply went on: so the wait is a few times
 * their own usual silence, within bounds. `pause` is what the record calls a long one.
 */
const INSIDE = { usual: 900, times: 3, least: 2600, most: 6000, pause: 1700 };
const AT_THE_END = { usual: 900, times: 4, least: 4500, most: 9000, pause: 2900 };
const PATIENCE: Record<Level, number> = { gentle: 1.5, sheikh: 1, contest: 0.8 };
/** Between one rung and the next. */
const NEXT_RUNG = 3000;
/** A stop this long lets a voice in. */
const A_BREATH = 500;
/** The listener tells of a word at most so long after it was said. */
const TOLD_AFTER = 1000;
/** What happens within two seconds of recitation is one moment (frames). */
const ONE_MOMENT = 100;
/** Past this many words without going back, a slip is left for the record. */
const PASSED = 7;
/** Words given one after the other to someone who says nothing, before it rests. */
const GIVEN = 3;

/** The slips each level speaks of; the others wait for the record. */
const SPEAKS_OF: Record<Level, number[]> = {
  gentle: [SKIPPED, ANOTHER],
  sheikh: [SKIPPED, ANOTHER, LETTER_CHANGED],
  contest: [SKIPPED, ANOTHER, LETTER_CHANGED, VOWEL_CHANGED],
};

/** In a lesson's turn (lesson/lesson.ts) he waits otherwise. */
export type Turn = {
  /** How long the first word is waited for (ms). In a sitting it is not waited for at all. */
  first: number;
  /** How many times longer than in a sitting he waits. */
  calm: number;
  /** How far he helps: with a tap only, when the teacher says it again anyway. */
  most: Rung;
};

export type Words = {
  /** The word that comes after this one in what is being recited; before anything is said (-1), the first. -1 when there is none, or it is not known. */
  next: (word: number) => number;
  /** Does an ayah end with this word? */
  endsAyah: (word: number) => boolean;
  /** May one stop after it: an ayah's end, or a sign for it in the mushaf? People who recite from memory stop at both alike, and longer than elsewhere. */
  mayStop?: (word: number) => boolean;
  /** Is this the way through a passage, to its end? If not, whoever stops at an ayah's end may simply have finished. */
  passage: boolean;
  /** Does a surah? Whoever stops there has finished, and is left alone. */
  endsSurah: (word: number) => boolean;
  /** Are both in one surah? */
  sameSurah: (a: number, b: number) => boolean;
};

/**
 * So much sound since the last three words that are known (ms), and the reciter talks with someone: a silence in that is
 * no stop, and nothing is said until he recites again. Among 96 people who recited it never came to more than 3.6 s, and
 * once to 6.4 in 44 minutes of juz ʿAmma by many voices; in a chat it only grows.
 */
const TALKS = 5000;

export class Sheikh {
  /** When there was no talk last (clock; -1: not yet). */
  recitedAt = -1;
  readonly moments: Moment[] = [];
  readonly pauses: Pause[] = [];
  /** Words put right by the reciter before anything was said («تدارك»). */
  readonly caught: number[] = [];
  /** Slips this level does not speak of. */
  readonly quietly: Moment[] = [];
  /** The moment being helped with, if any. */
  open: Moment | null = null;

  private readonly level: Level;
  private readonly words: Words;
  private readonly turn: Turn | null;
  /** In a lesson: since when the first word is waited for (clock). */
  private since0 = -1;
  private nextId = 1;
  /** The last word said, how long ago the voice stopped (ms), and when we were told (clock, ms). */
  private last = -1;
  private quiet = 0;
  private toldAt = 0;
  /** The recitation's own time (frames). */
  private now = 0;
  private placed = false;
  private off = false;
  /** The reciter's own silences, the latest ones: inside ayahs, and between them. */
  private readonly breaths: number[] = [];
  private readonly rests: number[] = [];
  /** The silence going on: before which word, and how long it has become. */
  private stopped: { after: number; ms: number; at: number } | null = null;
  /** When the last word came, and when a voice of his last ended (clock). */
  private cameAt = -1;
  private spokeAt = -1;
  /** When the open moment's last rung was taken (clock), and how far the reciter has gone since. */
  private rungAt = 0;
  private since = -1;
  private speaking = false;
  /** He talks with someone. */
  private talks = false;
  /** Words given in a row with nothing said in between. */
  private givenInARow = 0;
  /** Nobody answered: nothing more is said until the voice comes back. */
  private resting = false;
  /** How many moments there had been when the last word was said: the ones after it were never answered. */
  private answered = 0;

  constructor(level: Level, words: Words, turn: Turn | null = null) {
    this.level = level;
    this.words = words;
    this.turn = turn;
  }

  /** How long this reciter is waited for, inside an ayah or at its end (ms). */
  patience(afterAyah: boolean): number {
    const { times, least, most } = afterAyah ? AT_THE_END : INSIDE;
    return Math.min(most, Math.max(least, this.usual(afterAyah) * times)) * PATIENCE[this.level] * (this.turn?.calm ?? 1);
  }

  /** What the listener tells: what happened, and where the reciter is. */
  news(events: EarEvent[], view: View, clock: number): Act[] {
    const acts: Act[] = [];
    this.follow(view, clock);
    for (const e of events) {
      if (e.kind === PLACE) this.moved();
      else if (e.kind === SLIP) this.slipped(e, clock, acts);
      else if (e.kind === ELSEWHERE) acts.push(...this.slid(e, clock));
      else if (e.kind === MENDED) this.mended(e.word);
      else if (e.kind === HIMSELF) this.caught.push(e.word);
      else if (e.kind === DONE) this.end("passed");
    }
    return acts;
  }

  /**
   * Time passes: called a few times a second. `voice` tells that someone is speaking this
   * very moment (the listener's news are a second old): then nothing is said. `still` is how
   * long nobody has, by the level of the sound alone (ms): on a busy phone the listener falls
   * behind, and its own delay is no silence of the reciter's.
   */
  tick(clock: number, voice = false, still = Infinity): Act[] {
    if (this.since0 < 0 || voice) this.since0 = clock;
    if (this.speaking || this.resting || !this.placed || voice) return [];
    // Before anything was said there is no silence that the listener could tell of.
    const waits = this.turn !== null && this.last < 0;
    const quiet = Math.min(still, waits ? clock - this.since0 : this.quiet + (clock - this.toldAt));
    const m = this.open;
    if (this.talks && !this.turn && m?.cause !== "elsewhere") return [];
    if (waits && !m) return this.off || quiet < this.turn!.first ? [] : this.waiting(clock);
    if (!m) {
      if (this.off || this.last < 0 || this.words.endsSurah(this.last) || quiet < this.patience(this.breathes(this.last))) return [];
      return this.waiting(clock);
    }
    if (quiet < (m.cause === "silence" || m.rung > 1 ? NEXT_RUNG : A_BREATH)) return [];
    if (clock - this.rungAt < NEXT_RUNG) return [];
    return this.climb(clock);
  }

  /** «ذكّرني»: help now, one rung at a time, the tap left out. */
  help(clock: number): Act[] {
    if (this.speaking) return [];
    this.resting = false;
    this.givenInARow = 0;
    if (!this.open && !this.waiting(clock).length) return [];
    return this.climb(clock);
  }

  /** The next word was asked for by touching the page: it is given there, without a voice. */
  touched(clock: number): number[] {
    this.resting = false;
    this.givenInARow = 0;
    if (!this.open && !this.waiting(clock).length) return [];
    const m = this.open!;
    if (m.rung === 3) return this.further(clock);
    m.rung = 3;
    this.rungAt = clock;
    return m.words.slice(0, 3);
  }

  /** Is this one of the words spoken of, and is it still being asked for? */
  asks(word: number): "asked" | "told" | null {
    for (let i = this.moments.length - 1; i >= 0; i--) {
      const m = this.moments[i]!;
      if (m.cause === "slip" && m.words.includes(word)) return m === this.open && m.rung < 3 ? "asked" : "told";
    }
    return null;
  }

  /** A voice is sounding: the reciter is not heard, and time stands still. */
  speaks(on: boolean, clock: number): void {
    this.speaking = on;
    if (on) return;
    this.quiet = 0;
    this.toldAt = this.since0 = clock;
    this.rungAt = this.spokeAt = clock;
  }

  /** The reciter said it rightly after all («قلتُها صحيحة»). */
  forgive(word: number): void {
    for (const list of [this.moments, this.quietly]) {
      const i = list.findIndex((m) => m.cause === "slip" && m.words.includes(word));
      if (i < 0) continue;
      const m = list[i]!;
      m.words = m.words.filter((w) => w !== word);
      if (m.words.length) continue;
      list.splice(i, 1);
      if (this.open === m) this.open = null;
    }
  }

  /**
   * The sitting is over: what happened in it. Whoever stops after an ayah has most
   * likely finished there, so what was waited for after their last word is no stop.
   */
  over(): Moment[] {
    if (this.last < 0 || !this.words.endsAyah(this.last)) return this.moments;
    return this.moments.filter((m, i) => i < this.answered || m.cause !== "silence");
  }

  // ——— Where the reciter is ———

  private follow(view: View, clock: number): void {
    const last = view.last >= 0 ? view.words[view.last]! : -1;
    this.now = view.now;
    this.placed = view.placed;
    this.off = view.off;
    this.talks = view.talk * 20 >= TALKS;
    if (!this.talks) this.recitedAt = clock;
    if (last >= 0 && last !== this.last) {
      this.came(last);
      this.last = last;
      this.cameAt = clock;
    }
    // A word that has just come was said a moment ago. The listener may take a voice that sinks for the room's, but it is no silence.
    // And since he spoke himself, only the silence after him counts: the reciter was listening.
    const quiet = Math.min(view.quiet * 20, this.cameAt < 0 ? Infinity : clock - this.cameAt + TOLD_AFTER, this.spokeAt < 0 ? Infinity : Math.max(0, clock - this.spokeAt));
    // A silence that ended: usual, or longer than usual?
    if (this.stopped && quiet < this.stopped.ms) {
      const { after, ms, at } = this.stopped;
      const word = this.words.next(after);
      // Only silences that nobody broke into tell how the reciter breathes.
      if (!this.open && word >= 0) {
        const end = this.breathes(after);
        const mine = end ? this.rests : this.breaths;
        if (ms >= Math.max((end ? AT_THE_END : INSIDE).pause, this.usual(end) * 2)) this.pauses.push({ word, ms: Math.round(ms), at });
        else {
          mine.push(ms);
          if (mine.length > 20) mine.shift();
        }
      }
      this.stopped = null;
    }
    if (quiet >= 250 && last >= 0) this.stopped = { after: last, ms: Math.max(quiet, this.stopped?.ms ?? 0), at: view.now - view.quiet };
    this.quiet = quiet;
    this.toldAt = clock;
  }

  private breathes(word: number): boolean {
    return this.words.endsAyah(word) || (this.words.mayStop?.(word) ?? false);
  }

  private usual(afterAyah: boolean): number {
    const s = [...(afterAyah ? this.rests : this.breaths)].sort((a, b) => a - b);
    return s.length < 4 ? (afterAyah ? AT_THE_END : INSIDE).usual : s[s.length >> 1]!;
  }

  /** A word was said. */
  private came(word: number): void {
    this.answered = this.moments.length;
    this.givenInARow = 0;
    this.resting = false;
    const m = this.open;
    if (!m) return;
    const first = m.words[0]!;
    if (m.cause !== "slip") {
      // Going on, or going back to gather the thread first: it is over with the word it was waiting for.
      if (word >= first) this.end(m.rung === 3 ? "given" : "mended");
      return;
    }
    if (m.rung === 3 && word > Math.max(...m.words)) {
      this.end("given");
      return;
    }
    if (word > this.since + PASSED) this.end("passed");
  }

  // ——— What happened ———

  private slipped(e: EarEvent, clock: number, acts: Act[]): void {
    const speaks = SPEAKS_OF[this.level].includes(e.reason);
    const list = speaks ? this.moments : this.quietly;
    const near = list[list.length - 1];
    if (near && near.cause === "slip" && !near.ending && Math.abs(near.at - e.at) <= ONE_MOMENT) {
      if (!near.words.includes(e.word)) near.words.push(e.word);
      near.words.sort((a, b) => a - b);
      return;
    }
    const m = { cause: "slip" as const, words: [e.word], reason: e.reason, sound: e.sound, heard: e.heard, at: e.at, ...(e.as ? { as: e.as } : {}) };
    if (speaks) acts.push(...this.begin(m, clock));
    else this.quietly.push({ ...m, id: this.nextId++, rung: 0 });
  }

  /** The reciter has gone on in another place. */
  slid(e: EarEvent, clock: number): Act[] {
    const next = this.words.next(this.last);
    return next < 0 ? [] : this.begin({ cause: "elsewhere", words: [next], reason: 0, sound: 0, heard: 0, at: e.at, there: e.word }, clock);
  }

  /** The place was wrong: nothing is waited for until it is found again. */
  lost(): void {
    this.moved();
    this.placed = false;
    this.last = -1;
  }

  /** Another recitation, or the reciter went on where they slid to. */
  private moved(): void {
    this.end("moved");
    this.stopped = null;
    this.givenInARow = 0;
  }

  private mended(word: number): void {
    const m = [...this.moments, ...this.quietly].reverse().find((x) => x.cause === "slip" && x.words.includes(word));
    if (!m) return;
    if (!m.ending || m.ending === "passed") m.ending = m.rung === 3 ? "given" : "mended";
    if (this.open === m) this.open = null;
  }

  // ——— The ladder ———

  /** The reciter has stopped before the next word. */
  private waiting(clock: number): Act[] {
    const next = this.words.next(this.last);
    return next < 0 ? [] : this.begin({ cause: "silence", words: [next], reason: 0, sound: 0, heard: 0, at: this.now }, clock);
  }

  private begin(m: Omit<Moment, "id" | "rung">, clock: number): Act[] {
    this.end("passed");
    const moment: Moment = { ...m, id: this.nextId++, rung: 1 };
    this.moments.push(moment);
    this.open = moment;
    this.rungAt = clock;
    this.since = Math.max(this.last, ...m.words);
    return [{ do: "tap", second: false }];
  }

  private end(how: Ending): void {
    if (this.open && !this.open.ending) this.open.ending = how;
    this.open = null;
  }

  private climb(clock: number): Act[] {
    const m = this.open!;
    this.rungAt = clock;
    if (this.turn && m.rung >= this.turn.most) {
      this.resting = true;
      return [{ do: "rest" }];
    }
    const first = m.words[0]!;
    if (m.rung === 1) {
      m.rung = 2;
      const before = [first - 3, first - 2, first - 1].filter((w) => w >= 0 && this.words.sameSurah(w, first - 1));
      if (before.length && first > 0) return [{ do: "recall", words: before }];
    }
    if (m.rung === 2) {
      m.rung = 3;
      this.givenInARow++;
      return [{ do: "give", words: m.words.slice(0, 3) }];
    }
    // Still silent after the word was given: the next, then a few at once, and then rest.
    if (this.givenInARow >= (this.words.passage || !this.words.endsAyah(this.last) ? GIVEN : 1)) {
      this.end("given");
      this.resting = true;
      return [{ do: "rest" }];
    }
    const some = this.further(clock);
    return some.length ? [{ do: "give", words: some }] : [];
  }

  /** The word after the one just given; and once more, three together. */
  private further(clock: number): number[] {
    const some: number[] = [];
    let w = this.words.next(Math.max(...this.open!.words));
    for (let i = this.givenInARow >= 2 ? 3 : 1; i > 0 && w >= 0 && (!some.length || this.words.sameSurah(w, some[0]!)); i--) {
      some.push(w);
      w = this.words.next(w);
    }
    this.end("given");
    if (!some.length) return some;
    this.begin({ cause: "silence", words: some, reason: 0, sound: 0, heard: 0, at: this.now }, clock);
    this.open!.rung = 3;
    this.givenInARow++;
    return some;
  }
}
