/**
 * A lesson, led from beginning to end without a touch. The teacher says it, a drop says
 * «دورك», the learner says it, and what came of it decides what comes next (path.ts). Each
 * turn of the learner is a sitting of its own (sitting.ts), with the same listener, the same
 * sheikh and the same ladder of help, but one microphone for all of them.
 *
 * Nobody has to look, and nobody is hurried: whoever says nothing hears it once more, and
 * then it waits for their voice.
 */
import type { Ear, Trouble } from "../ear/ear";
import type { Habits } from "../ear/evidence";
import type { QuranSounds } from "../ear/quran";
import { Meter } from "../meter";
import { waysOf, type SittingRecord } from "../record";
import type { Level } from "../sheikh";
import { Sitting, type Ended } from "../sitting";
import type { Span } from "../tend/wird";
import type { Path, Outcome, Task } from "./path";
import type { Teacher } from "./teacher";
import type { Tones } from "./tones";
import { Turns } from "./turns";

export type Phase =
  /** His voice and the listener are being made ready. */
  | "opening"
  /** The teacher is speaking. */
  | "teacher"
  /** «دورك». */
  | "yours"
  /** A moment between the two. */
  | "between"
  /** Nobody answered twice: it waits for the voice. */
  | "waiting"
  | "paused"
  | "done"
  | "broken";

export type LessonShown = {
  phase: Phase;
  trouble: Trouble | null;
  task: Task | null;
  /** What the teacher is saying, [from, to), and the word he is at (-1: none). */
  says: Span | null;
  saying: number;
  /** The words with which he began the learner's turn: they are not asked for. */
  lead: Span | null;
  /** The learner's turn, or the last one: how its words look is asked of it. */
  sitting: Sitting | null;
  /** Goes up when a word looks otherwise than before. */
  version: number;
  /** What came of the last turn, for a moment. */
  came: "right" | "again" | "unheard" | null;
  /** The words that slipped in it; and may it still be said that they were right? */
  slips: number[];
  open: boolean;
  /** An ayah has just been learned. */
  taken: boolean;
  learned: number;
  five: number;
  /** The teacher cannot be heard: the page has the words, and the lesson goes on by them. */
  mute: boolean;
};

export type LessonEnd = {
  /** All of today's part, said from memory at the end. */
  record: SittingRecord | null;
  /** Was it said with no word given? */
  whole: boolean;
  learned: number;
  again: Map<number, number>;
  ms: number;
};

export type LessonTools = {
  q: QuranSounds;
  ear: Ear;
  voice: Teacher;
  tones: Tones;
  habits: Habits | null;
  mayStop?: (word: number) => boolean;
  /** One more is learned: kept, in case the lesson is cut off here. */
  keep?: (learned: number) => void;
  /** «قلتُها صحيحة»: how they say these sounds, [the sound, what is heard], kept for the next time. */
  learns?: (ways: Array<[number, number]>) => void;
  clock?: () => number;
  wait?: (ms: number) => Promise<void>;
};

/** How long the first word of a turn is waited for (ms), and how much more calmly than in a sitting. */
const FIRST = 5500;
const CALM = 1.5;
/** «النص يخفّ»: after so long a stop at the end of a phrase the next one's first word is given (ms). */
const NEXT_PHRASE = 1300;
/** Saying something else altogether, for so long (ms). */
const ELSEWHERE = 5000;
/** The room's echo, and the drop itself, before the microphone hears again (ms). */
const HUSH = 120;
/** Between one thing and the next (ms). */
const PAUSE = 450;
/** The sign that an ayah is learned stays so long (ms). */
const TAKEN = 1900;
/** Nobody there: after this long the microphone is let go of (ms). */
const LEFT = 75_000;
/** So often in one lesson an ayah is asked for again because a word of it was not heard well: in a noisy place it would never end. */
const UNSURE = 3;

const WHOLE: Outcome = { clean: true, slips: [], given: false };

export class Lesson {
  shown: LessonShown = { phase: "opening", trouble: null, task: null, says: null, saying: -1, lead: null, sitting: null, version: 0, came: null, slips: [], open: false, taken: false, learned: 0, five: 0, mute: false };

  readonly path: Path;
  private readonly level: Level;
  private readonly tools: LessonTools;
  private readonly turns: Turns;
  private readonly clock: () => number;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly meter = new Meter();
  private readonly listeners = new Set<() => void>();
  private readonly watchers = new Set<(level: number) => void>();
  /** Goes up whenever what is going on is broken off. */
  private run = 0;
  /** The words the teacher has just said: he does not say them twice in a row. */
  private heard = "";
  /** He says it once more before the turn. */
  private repeat = false;
  private silent = 0;
  private unheard = 0;
  private unsure = 0;
  private slips: number[] = [];
  private last: SittingRecord | null = null;
  private startedAt = -1;
  private away = 0;
  private awayAt = -1;
  /** It is being taken up again, and the microphone has not come back yet; and was it paused anew before it did? */
  private returning = false;
  private notYet = false;
  private over: Promise<LessonEnd> | null = null;

  constructor(path: Path, level: Level, tools: LessonTools) {
    this.path = path;
    this.level = level;
    this.tools = tools;
    this.clock = tools.clock ?? (() => performance.now());
    this.wait = tools.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.turns = new Turns(tools.ear, tools.habits, {
      onLevel: (level) => {
        this.meter.add(level, this.clock());
        this.shows(level);
      },
      onTrouble: (what) => {
        if (what === "call") void this.pause(what);
        else if (what === "back") void (this.shown.trouble === "call" && this.resume());
        else this.broken(what);
      },
    });
    this.shown = { ...this.shown, learned: path.learned, five: path.five, task: path.now };
  }

  // ——— For the page ———

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };
  get = (): LessonShown => this.shown;
  watchLevel = (f: (level: number) => void): (() => void) => {
    this.watchers.add(f);
    return () => void this.watchers.delete(f);
  };
  private shows(level: number): void {
    this.watchers.forEach((f) => f(level));
  }
  private put(patch: Partial<LessonShown>): void {
    this.shown = { ...this.shown, ...patch };
    this.listeners.forEach((f) => f());
  }

  // ——— Its life ———

  /** Begins, and goes on by itself. */
  async start(): Promise<void> {
    const { q, voice } = this.tools;
    const { pieces, from, to, now } = this.path;
    if (!now) return;
    const run = ++this.run;
    try {
      const [at] = await Promise.all([
        voice.prepare(pieces[Math.max(0, from - 1)]!.ayah, q.ayahOf(pieces[to - 1]!.to - 1) + 1).catch(() => false),
        this.turns.begin([now.words]),
      ]);
      if (!at) this.put({ mute: true });
    } catch {
      // Refused, or held by another: the ear has said which.
      if (this.shown.phase !== "broken") this.broken("stopped");
      return;
    }
    if (run !== this.run || this.over) return;
    this.startedAt = this.clock();
    await this.go();
  }

  async pause(trouble: Trouble | null = null): Promise<void> {
    const { phase } = this.shown;
    if (this.over || phase === "done" || phase === "broken") return;
    if (phase === "paused") {
      if (!this.returning) return;
      this.notYet = true;
      this.put({ trouble });
      return;
    }
    this.awayAt = this.clock();
    this.put({ phase: "paused", trouble, came: null });
    await this.breakOff();
    await this.turns.rest(true);
  }

  async resume(): Promise<void> {
    if (this.over || this.returning || this.shown.phase !== "paused") return;
    this.returning = true;
    this.notYet = false;
    // A turn that a call had stopped is not taken up in its middle.
    await this.breakOff();
    const back = await this.turns.rest(false);
    this.returning = false;
    if (!back || this.over) return;
    if (this.notYet) return void (await this.turns.rest(true));
    this.turns.attend(false);
    // Paused before it had begun: it begins now.
    if (this.startedAt < 0) this.startedAt = this.clock();
    else if (this.awayAt >= 0) this.away += this.clock() - this.awayAt;
    this.awayAt = -1;
    this.repeat = true;
    this.silent = 0;
    this.put({ phase: "between", trouble: null });
    await this.go();
  }

  /** «أعدها عليّ»: the teacher once more, and then the turn anew. */
  async hearAgain(): Promise<void> {
    if (!this.goesOn()) return;
    await this.breakOff();
    this.repeat = true;
    this.silent = 0;
    await this.go();
  }

  /** «أحفظها». */
  async skip(): Promise<void> {
    if (!this.goesOn()) return;
    await this.breakOff();
    this.path.skip();
    await this.go();
  }

  /** «قلتُها صحيحة». */
  async forgive(): Promise<void> {
    if (!this.goesOn() || !this.shown.open) return;
    await this.breakOff();
    const { run } = this;
    const before = this.path.learned;
    const ways = waysOf(this.record);
    if (this.path.forgive()) {
      if (ways.length) {
        this.turns.believe(ways);
        this.tools.learns?.(ways);
      }
      await this.praise(before);
    }
    // Paused, or something else asked for, while the drops were falling.
    if (run === this.run) await this.go();
  }

  /** The end, whether it came by itself or the learner leaves. */
  finish(): Promise<LessonEnd> {
    this.over ??= this.end();
    return this.over;
  }

  private goesOn(): boolean {
    return !this.over && ["teacher", "yours", "between", "waiting"].includes(this.shown.phase);
  }

  private async end(): Promise<LessonEnd> {
    if (this.awayAt >= 0) this.away += this.clock() - this.awayAt;
    const ms = this.startedAt < 0 ? 0 : Math.max(0, this.clock() - this.startedAt - this.away);
    await this.breakOff();
    await this.turns.end();
    const { path } = this;
    return { record: path.now ? null : this.last, whole: path.whole, learned: path.learned, again: path.again, ms };
  }

  /** Whatever is being said or listened to is over, and nothing comes of it. */
  private async breakOff(): Promise<void> {
    this.run++;
    this.tools.voice.hush();
    const { sitting } = this.shown;
    this.put({ sitting: null, says: null, saying: -1, came: null, taken: false, open: false });
    this.turns.attend(false);
    await sitting?.finish().catch(() => null);
  }

  private broken(what: Trouble): void {
    if (this.over) return;
    this.run++;
    this.tools.voice.hush();
    this.put({ phase: "broken", trouble: what });
  }

  // ——— One thing after the other ———

  private async go(): Promise<void> {
    const run = ++this.run;
    const on = () => run === this.run && !this.over;
    while (on() && this.path.now) {
      const t = this.path.now;
      this.put({ task: t, five: this.path.five, sitting: null, lead: null, came: null });
      if (t.step === "whole" || t.step === "hear") {
        await this.teach([t.words]);
        if (!on()) return;
        this.path.took(WHOLE);
        await this.wait(PAUSE);
        continue;
      }
      const o = await this.ask(t, on);
      if (!on() || this.deaf()) return;
      if (o === "silent") {
        this.repeat = true;
        if (++this.silent > 1 && !(await this.attend(on))) return;
        continue;
      }
      this.silent = 0;
      if (o === "unheard" && ++this.unheard < 3) {
        this.repeat = true;
        this.put({ phase: "between", came: "unheard" });
        await this.wait(PAUSE);
        continue;
      }
      const came = o === "unheard" ? WHOLE : this.unsure < UNSURE ? o : { ...o, unsure: [] };
      this.unheard = 0;
      this.slips = came.slips;
      const before = this.path.learned;
      if (t.step === "all") this.last = this.record;
      if (this.path.took(came)) {
        this.unsure++;
        this.put({ phase: "between", came: "unheard", slips: came.unsure!, open: true });
        await this.wait(PAUSE * 2);
      } else if (came.clean) await this.praise(before);
      else {
        this.put({ phase: "between", came: "again", slips: came.slips, open: true });
        // Whoever was not told of it during the turn is told now.
        if (!this.told) this.tools.voice.tap(false);
        await this.wait(PAUSE * 2);
      }
    }
    if (on()) this.put({ phase: "done", task: null, sitting: null, came: null, taken: false, learned: this.path.learned });
  }

  /** The ear itself has stopped: the page says so, and nothing goes on. */
  private deaf(): boolean {
    return this.shown.phase === "broken";
  }

  private async praise(before: number): Promise<void> {
    const run = this.run;
    const taken = this.path.learned > before;
    this.put({ phase: "between", came: "right", slips: [], open: false, taken, learned: this.path.learned });
    if (taken) this.tools.keep?.(this.path.learned);
    await this.wait((taken ? this.tools.tones.taken() : this.tools.tones.right()) + (taken ? TAKEN : PAUSE));
    if (run === this.run) this.put({ taken: false });
  }

  /** The teacher says these stretches, and the page follows him. False when he cannot be heard. */
  private async teach(list: Span[]): Promise<boolean> {
    const run = this.run;
    let ok = true;
    for (const [from, to] of list) {
      this.put({ phase: "teacher", says: [from, to], saying: -1 });
      ok = await this.tools.voice.play(from, to, (word) => run === this.run && this.put({ saying: word }));
      if (run !== this.run) return false;
      this.heard = `${from}-${to}`;
      if (!ok) break;
    }
    if (ok === this.shown.mute) this.put({ mute: !ok });
    this.put({ says: null, saying: -1 });
    return ok;
  }

  /** The words with which he begins a stretch for the learner: a word or two, and never much of the first ayah. */
  private lead(t: Task): Span | null {
    if (t.step !== "fade" && t.step !== "join" && t.step !== "all") return null;
    const p = this.path.pieces[t.since]!;
    return [p.from, p.from + Math.max(1, Math.min(2, Math.floor((p.to - p.from) / 4)))];
  }

  /** A turn: what is said before it, the drop, and the learner. */
  private async ask(t: Task, on: () => boolean): Promise<Outcome | "silent" | "unheard"> {
    const { voice, tones, q, habits } = this.tools;
    const lead = this.lead(t);
    const breaths = this.path.pieces.slice(t.since, t.piece + 1).flatMap((p) => p.breaths);
    if (this.repeat || (t.step === "echo" && (t.again || this.heard !== t.words.join("-")))) {
      // Of a long stretch only the beginning is said again, and what slipped in it.
      await this.teach(t.step === "join" || t.step === "all" ? [lead!] : [t.words]);
    } else if (t.step === "heart" && t.again) {
      await this.teach(breaths.filter(([a, b]) => this.slips.some((w) => w >= a && w < b)).slice(0, 2));
    }
    if (!on()) return "silent";
    if (lead && !(this.repeat && t.step !== "fade")) {
      await this.wait(this.repeat ? PAUSE : 0);
      await this.teach([lead]);
    }
    if (!on()) return "silent";
    this.put({ lead });
    this.repeat = false;
    this.heard = "";
    await this.wait(HUSH);
    await this.wait(tones.yours() + HUSH);
    if (!on()) return "silent";
    const mute = this.shown.mute;
    const sitting = new Sitting(
      {
        way: "front",
        ranges: [t.words],
        level: this.level,
        voice: !mute,
        turn: { first: FIRST, calm: CALM, most: t.step === "echo" ? 1 : 3, said: lead ? Array.from({ length: lead[1] - lead[0] }, (_, i) => lead[0] + i) : [] },
      },
      { q, ear: this.turns, speaker: voice, habits, forks: async () => null, clock: this.clock, meter: this.meter, mayStop: this.tools.mayStop },
    );
    const told = { moments: 0 };
    const stop = [
      sitting.subscribe(() => {
        const { phase, version, moment, trouble } = sitting.shown;
        if (moment) told.moments = Math.max(told.moments, moment.id);
        if (!on() || this.shown.sitting !== sitting) return;
        this.put({
          version: version + this.base,
          phase: phase === "speaking" ? "teacher" : phase === "paused" ? "paused" : phase === "broken" ? "broken" : "yours",
          trouble,
        });
      }),
      sitting.watchLevel((level) => this.shows(level)),
    ];
    this.base = this.shown.version + 1;
    this.put({ phase: "yours", sitting, version: this.base, slips: [], open: false });
    try {
      await sitting.start();
      await this.until(sitting, t, breaths, on);
      if (!on() || this.deaf()) return "silent";
      const ended = await sitting.finish();
      if (!on()) return "silent";
      this.told = told.moments > 0;
      this.record = ended?.record ?? null;
      return this.weigh(t, ended);
    } finally {
      stop.forEach((f) => f());
    }
  }
  private base = 0;
  private told = false;
  private record: SittingRecord | null = null;

  /** Until the turn is over: its last word said, help that led nowhere, or something else said altogether. */
  private async until(sitting: Sitting, t: Task, breaths: Span[], on: () => boolean): Promise<void> {
    const begins = new Set(breaths.map((b) => b[0]));
    const given = new Set<number>();
    let offAt = -1;
    while (on()) {
      const { phase, resting, off, moment, next } = sitting.shown;
      if (phase === "done" || phase === "broken" || phase === "closing" || resting) return;
      const clock = this.clock();
      if (!off || phase !== "listening") offAt = -1;
      else if (offAt < 0) offAt = clock;
      else if (clock - offAt > ELSEWHERE) return;
      // «النص يخفّ»: at the end of a phrase he gives the first word of the next, and it is no alert.
      if (t.step === "fade" && !this.shown.mute && phase === "listening" && !moment && begins.has(next) && !given.has(next) && sitting.shown.last >= 0 && this.meter.quietFor(clock) > NEXT_PHRASE) {
        given.add(next);
        sitting.prompt([next]);
      }
      await this.wait(100);
    }
  }

  private weigh(t: Task, ended: Ended | null): Outcome | "silent" | "unheard" {
    const words = t.words[1] - t.words[0];
    if (!ended) return "silent";
    // With the words before one's eyes a stop is a stop: whoever goes on by themselves has not slipped.
    const read = t.step === "echo" || t.step === "fade";
    const marks = ended.record.marks.filter((m) => (m.kind === "alert" && !(read && m.reason === 0 && m.ending === "mended")) || m.kind === "opened" || m.kind === "moved");
    // Nothing of it was said, and nothing else of the Quran either.
    if (ended.missing.length + ended.unsure.length >= words && !marks.some((m) => m.there !== undefined)) return "silent";
    const slips = [...new Set([...marks.flatMap((m) => m.words), ...ended.missing])].filter((w) => w >= t.words[0] && w < t.words[1]).sort((a, b) => a - b);
    const given = ended.missing.length > 0 || marks.some((m) => m.kind === "opened");
    if (marks.length || slips.length) return { clean: false, slips, given };
    const unsure = [...ended.record.marks.flatMap((m) => (m.kind === "vague" ? m.words : [])), ...ended.unsure];
    return unsure.length > Math.max(1, words / 3) ? "unheard" : { ...WHOLE, unsure };
  }

  /** It is quiet, until there is a voice. False when nobody came, or something else happened. */
  private async attend(on: () => boolean): Promise<boolean> {
    this.put({ phase: "waiting", sitting: null });
    this.turns.attend(true);
    const since = this.clock();
    let voice = 0;
    while (on() && voice < 3) {
      await this.wait(100);
      voice = this.meter.quietFor(this.clock()) < 150 ? voice + 1 : 0;
      if (this.clock() - since > LEFT) {
        await this.pause();
        return false;
      }
    }
    if (!on()) return false;
    this.turns.attend(false);
    this.silent = 0;
    return true;
  }
}
