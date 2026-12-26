/**
 * One sitting, aloud: the ear tells, the sheikh decides, the reciter's voice helps,
 * and the page shows the words that were said. Nothing here draws or listens by
 * itself, so a whole sitting can be played in a test (tests/hifz2Sitting.test.ts).
 */
import type { Ear, EarEvent, Recited, Sitting as OpenEar, Trouble, View } from "./ear/ear";
import type { Habits } from "./ear/evidence";
import { COMING, DONE, ELSEWHERE, MISSED, PLACE, SAID, SAID_JUST_NOW, SLIP, UNCLEAR, VAGUE, WAS_MENDED, WRONG } from "./ear/listener";
import type { QuranSounds } from "./ear/quran";
import type { Forks } from "./forks";
import { Meter } from "./meter";
import type { Tape } from "./mine/tape";
import { beginning, buildRecord, trace, type SittingRecord } from "./record";
import type { Way } from "./settings";
import { Sheikh, type Act, type Level, type Moment, type Turn } from "./sheikh";
import { Steady } from "./steady";
import type { Speaker } from "./voice";
import { endsSurah, sameSurah } from "./words";

/** How a word looks on the page. A word with none of these is a blank, still to come. */
export type Look =
  | "said"
  /** Said a moment ago, and not known yet whether it was as it is here: its line glows, and the word is not given away. */
  | "heard"
  /** Not as it is here; it is being asked for, and not shown yet. */
  | "asked"
  /** Not as it is here, and shown. */
  | "wrong"
  /** Put right by the reciter. */
  | "mended"
  /** Given to them. */
  | "given"
  /** Not heard well. */
  | "vague";

export type Phase = "opening" | "listening" | "speaking" | "paused" | "done" | "closing" | "broken";

export type Shown = {
  phase: Phase;
  trouble: Trouble | null;
  /** Is it known where the reciter is? If not: the places it could be. */
  placed: boolean;
  maybe: number[];
  /** The first word of what is being recited, and the last one said (-1: none yet), by their place in the Quran. */
  first: number;
  last: number;
  /** The word waited for. */
  next: number;
  /** Goes up whenever a word looks otherwise than before. */
  version: number;
  /** What is being helped with, or was a moment ago. */
  moment: Moment | null;
  /** Something is being recited that is not this place. */
  off: boolean;
  /** Words are being lost, heard too poorly to say anything of them. */
  faint: boolean;
  /** Nobody answered the help: it waits for the voice. */
  resting: boolean;
  /** One place is done, and this is the first word of the next. */
  turning: number;
};

export type Plan = {
  way: Way;
  /** Stretches of words to recite in order, [from, to); none: from wherever the reciter begins. */
  ranges: Array<[number, number]> | null;
  level: Level;
  voice: boolean;
  /** Places to recite again: the reciter leads into the first one too. */
  lead?: boolean;
  /** Hold its sound until its record is closed, for «مصحفي بصوتي» (mine/gather.ts): in memory, or where whoever keeps their voice has it. */
  tape?: "memory" | "file";
  /** A lesson's turn: it ends with its last word, he helps otherwise, and the teacher has said these words of it already. */
  turn?: Turn & { said: number[] };
};

export type Tools = {
  q: QuranSounds;
  ear: Ear;
  speaker: Speaker;
  habits: Habits | null;
  forks: () => Promise<Forks | null>;
  clock?: () => number;
  /** In a lesson: the one that knows the room from the turns before. */
  meter?: Meter;
  /** Where the mushaf has a sign that one may stop (silent.ts). */
  mayStop?: (word: number) => boolean;
};

export type Ended = {
  record: SittingRecord;
  clips: Map<number, Float32Array>;
  /** Of a passage: the words that were never said, but for those that were given. */
  missing: number[];
  /** Words that were taken for said, and in the end were not: most likely said too faintly. */
  unsure: number[];
  /** Everything as it was recited, and its sound, when that was held. */
  recited: Recited[];
  tape: Tape | null;
};

/** The next word of these stretches. */
export function follows(q: QuranSounds, ranges: Array<[number, number]> | null): (word: number) => number {
  if (!ranges) return (w) => (w < 0 || w + 1 >= q.words ? -1 : w + 1);
  return (w) => {
    if (w < 0) return ranges[0]?.[0] ?? -1;
    for (let i = 0; i < ranges.length; i++) {
      const [from, to] = ranges[i]!;
      if (w >= from && w < to) return w + 1 < to ? w + 1 : (ranges[i + 1]?.[0] ?? -1);
    }
    return -1;
  };
}

/** So much sound may wait to be understood (ms). With more than this the ear is late, as on a busy phone. */
const LATE = 2500;
/** How long a moment stays in sight after it is over (ms). */
const STAYS = { mended: 2600, given: 4500, passed: 9000, moved: 0 } as const;
/** The room's echo of the reciter's voice (ms). */
const ECHO = 180;
/** The sound kept around a mark, before and after it (frames). */
const CLIP_BEFORE = 70;
const CLIP_AFTER = 80;
const CLIPS = 80;
/** The end of a passage was said and the voice went on past it: it is over all the same (ms). */
const PAST = 3500;
/** Something else is being recited: only when it has held this long, and until it has stopped this long (ms). */
const OFF = 1200;
const ON = 2500;
/** In a lesson the words were heard a moment ago: whoever seems to say another place is most likely only heard badly, unless it goes on for so long (ms). */
const SLIDES = 2000;
/** What a learner says in place of the words asked for is mostly from beside them: no further off than so many words. */
const BESIDE = 60;
/** Where the isti'adha and the basmala stand in the Quran itself. */
const OPENINGS = new Set(["1:1", "16:98", "27:30"]);
/** This long without a voice, and the sitting is over (ms). */
const LEFT = 150_000;
/** In a pocket, this long without a recitation, too: people talk, and nobody recites any more (ms). */
const TALK = 300_000;
/**
 * A lesson's turn is over when its last word was said and nothing has been heard for this long (ms). Where it
 * is not quiet, when the voice has stopped for longer. The listener tells of a word some time after it was
 * said: when the voice stops a word or two before the end, it is asked to hurry, and once more if the last word was not told then.
 *
 * Of 500 ayahs by some sixty learners the last word would be cut in 17; with a coarser meter, in 113.
 */
const TURN_OVER = 700;
const TURN_OVER_NOISY = 1000;
/** The last word was heard, and not the one before it: it may be a word like it («مسفرة» for «مستبشرة»), and the learner is only taking a breath. */
const TURN_OVER_LEAP = 1700;
const HURRY = [300, 700];
const NEAR_THE_END = 3;

export class Sitting {
  shown: Shown = { phase: "opening", trouble: null, placed: false, maybe: [], first: -1, last: -1, next: -1, version: 0, moment: null, off: false, faint: false, resting: false, turning: -1 };

  private readonly plan: Plan;
  private readonly tools: Tools;
  private readonly clock: () => number;
  private readonly sheikh: Sheikh;
  private readonly meter: Meter;
  private readonly next: (word: number) => number;
  private readonly steady: Steady;
  private readonly looks = new Map<number, Look>();
  /** How the listener last told of each word. */
  private readonly seen = new Map<number, number>();
  /** The words that were taken for said at one time or another. */
  private readonly once = new Set<number>();
  /** Words given to the reciter: whatever is heard of them is not counted. */
  private readonly given = new Set<number>();
  private readonly clips = new Map<number, Float32Array>();
  private readonly listeners = new Set<() => void>();
  private readonly watchers = new Set<(level: number) => void>();
  private open: OpenEar | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private forks: Forks | null = null;
  private startedAt = 0;
  /** When the first word was heard, how long the pauses were, and when the last one began (clock). */
  private begunAt = -1;
  private away = 0;
  private awayAt = -1;
  private overAt = -1;
  private heardAt = -1;
  /** When there was reason to wait for a recitation anew. */
  private waitsAt = -1;
  /** When the last word was said, and since when what is heard is, or is not, from somewhere else. */
  private saidAt = -1;
  private offAt = -1;
  private onAt = -1;
  /** The next place the reciter has led into already. */
  private led = -1;
  /** Is it a noisy place? And when words were lost to it. */
  private noisy = false;
  /** How much sound waited to be understood when the ear last told of anything, and when that was. */
  private behind = 0;
  private newsAt = -1;
  private readonly lost: number[] = [];
  /** In a lesson's turn: how its words stood when every one of them had been said, and when that was. Whoever then says it once more, or goes on to the next ayah, changes nothing. */
  private won: Recited | null = null;
  private wonAt = -1;
  private ended: Promise<Ended | null> | null = null;

  constructor(plan: Plan, tools: Tools) {
    this.plan = plan;
    this.tools = tools;
    this.clock = tools.clock ?? (() => performance.now());
    this.meter = tools.meter ?? new Meter();
    const { q } = tools;
    this.next = follows(q, plan.ranges);
    this.steady = new Steady(this.next);
    this.sheikh = new Sheikh(plan.level, {
      next: this.next,
      endsAyah: (w) => q.endsAyah(w),
      mayStop: tools.mayStop,
      passage: plan.ranges !== null,
      // In a passage, the end is where the passage ends.
      endsSurah: (w) => !plan.ranges && endsSurah(q, w),
      sameSurah: (a, b) => sameSurah(q, a, b),
    }, plan.turn ?? null);
    for (const w of plan.turn?.said ?? []) this.given.add(w);
    if (plan.ranges) {
      const first = plan.ranges[0]![0];
      this.shown = { ...this.shown, placed: true, first, next: first };
    }
  }

  // ——— For the page ———

  subscribe = (f: () => void): (() => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };
  get = (): Shown => this.shown;
  look = (word: number): Look | undefined => this.looks.get(word);
  /** The voice's level, 0 to 1, about ten times a second: too often for the page's own drawing. */
  watchLevel = (f: (level: number) => void): (() => void) => {
    this.watchers.add(f);
    return () => void this.watchers.delete(f);
  };
  /** Where what was said comes from, as far as it is known. */
  trace = (m: Moment): ReturnType<typeof trace> => trace(m, this.forks);

  private put(patch: Partial<Shown>): void {
    let same = true;
    for (const k of Object.keys(patch) as Array<keyof Shown>) if (this.shown[k] !== patch[k]) same = false;
    if (same) return;
    this.shown = { ...this.shown, ...patch };
    this.listeners.forEach((f) => f());
  }

  // ——— Its life ———

  async start(): Promise<void> {
    this.startedAt = Date.now();
    void this.tools.forks().then((f) => (this.forks = f), () => undefined);
    const { plan, tools } = this;
    if (plan.voice && plan.ranges) tools.speaker.near(plan.ranges[0]![0]);
    try {
      const open = await tools.ear.open(
        { ranges: plan.ranges, habits: tools.habits, ...(plan.tape ? { tape: plan.tape } : {}) },
        {
          onNews: (events, view, behind) => this.news(events, view, behind),
          onLevel: (level) => {
            this.meter.add(level, this.clock());
            this.watchers.forEach((f) => f(level));
          },
          onTrouble: (what) => this.trouble(what),
        },
      );
      // Left while it was opening.
      if (this.ended || this.shown.phase === "broken") return void open.close();
      this.open = open;
      this.heardAt = this.waitsAt = this.clock();
      // A call may be going on already: then it waits.
      if (this.shown.phase === "opening") this.put({ phase: "listening" });
      this.timer = setInterval(() => this.tick(), plan.turn ? 80 : 200);
      if (plan.lead && plan.ranges) this.lead(plan.ranges[0]![0]);
    } catch {
      if (this.shown.phase !== "broken") this.trouble("stopped");
    }
  }

  pause(): void {
    const { phase, trouble } = this.shown;
    if (phase !== "listening" && phase !== "speaking" && !(phase === "paused" && trouble)) return;
    this.tools.speaker.hush();
    void this.open?.rest(true);
    if (this.awayAt < 0) this.awayAt = this.clock();
    this.put({ phase: "paused", trouble: null });
  }

  async resume(): Promise<void> {
    if (this.shown.phase !== "paused") return;
    // The microphone may have been taken meanwhile: then the ear says so itself.
    if (this.shown.trouble !== "call" && !((await this.open?.rest(false)) ?? false)) return;
    if (this.shown.phase !== "paused") return;
    this.away += this.clock() - this.awayAt;
    this.awayAt = -1;
    this.heardAt = this.waitsAt = this.clock();
    this.sheikh.speaks(false, this.clock());
    this.open?.deafen(false);
    this.put({ phase: "listening", trouble: null });
  }

  /** The end: everything recited, as a record. Null when nothing was. */
  finish(): Promise<Ended | null> {
    this.ended ??= this.end();
    return this.ended;
  }

  private async end(): Promise<Ended | null> {
    if (this.awayAt >= 0) this.away += this.clock() - this.awayAt;
    this.stop();
    // Whoever went elsewhere, and stopped there, did not come back.
    if (this.slide) this.sheikh.slid(this.slide.event, this.clock());
    this.slide = null;
    const { open } = this;
    this.put({ phase: "closing" });
    const heard = open ? await open.close().catch(() => null) : null;
    const tape = open?.tape ?? null;
    this.open = null;
    const recited = this.won ? [this.won] : heard?.recited;
    const record = recited && this.record(recited, this.overAt >= 0 ? this.overAt : this.clock());
    if (!record) {
      tape?.drop();
      return null;
    }
    const said = new Set(recited.flatMap((r) => [...r.words].filter((_, i) => r.state[i] !== COMING)));
    const not = (this.plan.ranges ?? []).flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i)).filter((w) => !said.has(w) && !this.given.has(w));
    return { record, clips: this.clips, missing: not.filter((w) => !this.once.has(w)), unsure: not.filter((w) => this.once.has(w)), recited, tape };
  }

  private record(recited: Recited[], over: number): SittingRecord | null {
    const { tools, plan, sheikh } = this;
    const r = buildRecord({
      q: tools.q,
      forks: this.forks,
      at: this.startedAt,
      ms: this.begunAt < 0 ? 0 : Math.max(0, Math.round(over - this.begunAt - this.away)),
      way: plan.way,
      level: plan.level,
      moments: sheikh.over(),
      quietly: sheikh.quietly,
      pauses: sheikh.pauses,
      caught: [...new Set(sheikh.caught)],
      recited,
    });
    // A turn of a lesson may be a word or two, which is no recitation to keep.
    return r.words > 0 || r.marks.length || plan.turn ? r : null;
  }

  /** The record as far as the page itself knows it: kept now and then, in case the phone closes the app in the middle. */
  draft(): SittingRecord | null {
    if (this.ended || this.begunAt < 0) return null;
    const words = Int32Array.from(this.seen.keys()).sort();
    const recited = { words, at: new Int32Array(words.length), state: Uint8Array.from(words, (w) => this.seen.get(w)!) };
    return this.record([recited], this.awayAt >= 0 ? this.awayAt : this.clock());
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.tools.speaker.hush();
  }

  // ——— What the reciter may ask ———

  /** «ذكّرني». */
  help(): void {
    if (this.shown.phase !== "listening") return;
    void this.act(this.sheikh.help(this.clock()));
    this.settle();
  }

  /** In a lesson: the teacher says these words of it, and the learner goes on. It is no alert. */
  prompt(words: number[]): void {
    if (this.shown.phase !== "listening") return;
    for (const w of words) this.given.add(w);
    void this.speak(words, false);
  }

  /** A blank was touched: the next word comes on the page, without a voice. */
  reveal(): void {
    if (this.shown.phase !== "listening" && this.shown.phase !== "paused") return;
    this.give(this.sheikh.touched(this.clock()));
    this.settle();
  }

  /** «لستُ هنا». */
  lookAgain(): void {
    if (this.plan.ranges) return;
    this.sheikh.lost();
    this.steady.forget();
    this.open?.lookAgain();
    this.put({ placed: false, maybe: [], last: -1, next: -1, moment: null, off: false });
  }

  /** «قلتُها صحيحة», at once. */
  forgive(words: number[]): void {
    for (const w of words) {
      this.sheikh.forgive(w);
      this.dress(w, "said");
    }
    this.put({ version: this.shown.version + 1 });
    this.settle();
  }

  // ——— What the ear tells ———

  private news(events: EarEvent[], view: View, behind: number): void {
    if (this.won) return;
    const { q, speaker } = this.tools;
    const clock = this.clock();
    // What was heard and is not understood yet counts as silence only as far as it was one.
    const told = clock - Math.max(0, Math.min(behind, this.meter.quietFor(clock)));
    const heard = view.last >= 0 ? view.words[view.last]! : -1;
    const at = this.steady.at(heard < q.words ? heard : -1, clock, events.some((e) => e.kind === PLACE));
    // The isti'adha stands in an-Nahl as well, and the basmala in an-Naml: whoever says them before a passage has gone nowhere.
    // Another ayah is sometimes taken for them; but whoever is beside the words asked for is not opening anything.
    const opens = heard >= q.words;
    const nowhere = (word: number) => this.goesPast(word) || (opens && !this.beside(word));
    const goesOn = (at >= 0 && at !== this.shown.last) || (opens && !(this.slide && this.beside(this.slide.event.word)));
    const mine = this.slides(events.filter((e) => !(e.kind === SLIP && this.given.has(e.word)) && !(e.kind === ELSEWHERE && nowhere(e.word))), clock, goesOn);
    const acts = this.sheikh.news(mine, at === heard ? view : { ...view, last: view.words.indexOf(at) }, told);
    for (const e of mine) if (e.kind === SLIP || e.kind === UNCLEAR) this.keep(e.word, e.at);
    if (at !== this.shown.last || view.quiet === 0) this.heardAt = clock;
    if (at >= 0 && this.begunAt < 0) this.begunAt = clock;
    if (at !== this.shown.last) this.saidAt = clock;
    if (view.off) {
      this.onAt = -1;
      if (this.offAt < 0) this.offAt = clock;
    } else if (this.offAt >= 0) {
      if (this.onAt < 0) this.onAt = clock;
      if (at !== this.shown.last || clock - this.onAt > ON) this.offAt = -1;
    }
    if (this.shown.phase === "closing") return;
    this.noisy = view.noisy;
    this.behind = behind;
    this.newsAt = clock;
    for (const e of mine) if (e.kind === UNCLEAR) this.lost.push(clock);
    const first = this.plan.ranges || view.from < 0 ? this.shown.first : beginning(q, view.from);
    this.dressAll(view);
    // The words said before it was known where: nobody could follow them, so nothing is held against them.
    if (first !== this.shown.first) for (let w = first; w < view.from; w++) this.dress(w, "said");
    if (this.plan.voice && at >= 0 && at !== this.shown.last) speaker.near(at);
    this.put({
      placed: this.plan.ranges ? true : view.placed && at >= 0,
      maybe: view.maybe.length || this.shown.maybe.length ? view.maybe : this.shown.maybe,
      first,
      last: at,
      next: this.next(at),
      off: this.offAt >= 0 && clock - this.offAt > OFF,
      turning: this.turns(at) ? this.next(at) : -1,
      faint: this.lost.length > 1 && clock - this.lost[this.lost.length - 2]! < 45_000,
      ...(this.given.has(at) || view.quiet ? {} : { resting: false }),
    });
    if (events.some((e) => e.kind === DONE) || (this.plan.ranges && at >= 0 && this.next(at) < 0 && clock - this.saidAt > PAST)) {
      this.overAt = clock;
      this.settle();
      this.put({ phase: "done" });
      return;
    }
    if (this.plan.turn && !this.sheikh.open && this.complete(view)) {
      this.won = { words: view.words.slice(), at: new Int32Array(view.words.length), state: view.state.slice() };
      this.wonAt = clock;
      this.slide = null;
    }
    void this.act(acts);
    this.settle();
  }

  /** Has every word of the turn been said, and is it known of each that it was as it is? */
  private complete(view: View): boolean {
    const sure = new Set([...view.words].filter((_, i) => view.state[i] === SAID || view.state[i] === WAS_MENDED));
    return this.plan.ranges!.every(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i).every((w) => sure.has(w) || this.given.has(w)));
  }

  /** In a lesson's turn someone is told that they are elsewhere only when it holds, and nothing of the turn has come since. */
  private slides(events: EarEvent[], clock: number, goesOn: boolean): EarEvent[] {
    if (!this.plan.turn) return events;
    const away = events.find((e) => e.kind === ELSEWHERE);
    if (goesOn) this.slide = null;
    else if (away) this.slide ??= { event: away, since: clock };
    const rest = events.filter((e) => e.kind !== ELSEWHERE);
    if (!this.slide || clock - this.slide.since < SLIDES) return rest;
    rest.push(this.slide.event);
    this.slide = null;
    return rest;
  }
  private slide: { event: EarEvent; since: number } | null = null;

  /** In a lesson: is this word from beside the words asked for? */
  private beside(word: number): boolean {
    const { q } = this.tools;
    const first = this.plan.ranges?.[0]?.[0];
    if (!this.plan.turn || first === undefined || word >= q.words) return false;
    return Math.abs(word - first) < BESIDE && sameSurah(q, word, first) && !OPENINGS.has(q.ref(word).slice(0, 2).join(":"));
  }

  /** Whoever goes on reciting past the end of a place has not strayed. */
  private goesPast(word: number): boolean {
    const at = this.steady.word;
    return this.plan.ranges !== null && at >= 0 && this.next(at) !== at + 1 && word > at && word - at < 40;
  }

  /** Is this word the end of one place, with another to come? */
  private turns(word: number): boolean {
    const next = this.next(word);
    return this.plan.ranges !== null && word >= 0 && next >= 0 && next !== word + 1;
  }

  /** From one place to the next, the reciter says the words before it, and you go on. It is no alert. */
  private lead(next: number): void {
    if (this.led === next) return;
    this.led = next;
    const { q } = this.tools;
    const before = [next - 3, next - 2, next - 1].filter((w) => w >= 0 && sameSurah(q, w, next));
    if (this.plan.voice && before.length) void this.speak(before, false);
  }

  private trouble(what: Trouble): void {
    if (this.ended) return;
    if (what === "call") {
      this.tools.speaker.hush();
      if (this.awayAt < 0) this.awayAt = this.clock();
      this.put({ phase: "paused", trouble: what });
    } else if (what === "back") {
      if (this.shown.phase === "paused" && this.shown.trouble === "call") void this.resume();
    } else {
      this.stop();
      this.put({ phase: "broken", trouble: what });
    }
  }

  /** The sound around a mark, for the reciter to hear afterwards. It stays in memory, until the record is closed. */
  private keep(word: number, at: number): void {
    const { open, clips } = this;
    if (!open || clips.has(word) || clips.size >= CLIPS) return;
    void open.clip(Math.max(0, at - CLIP_BEFORE), at + CLIP_AFTER).then(
      (pcm) => pcm && clips.set(word, pcm),
      () => undefined,
    );
  }

  /** The last word of the turn was heard: has the learner finished? */
  private finished(last: number, clock: number): boolean {
    const [from] = this.plan.ranges!.find(([a, b]) => last >= a && last < b)!;
    const leapt = last > from && !this.given.has(last - 1) && (this.seen.get(last - 1) ?? COMING) === COMING;
    return leapt ? this.meter.voiceAt >= 0 && this.meter.silentFor(clock) > TURN_OVER_LEAP : this.stopped(clock);
  }
  /** What is left of the turn was heard for a moment, and then taken for something else, and the voice has stopped: it was said, most likely, and not heard well. Nobody is helped with it as if they had forgotten. */
  private faded(last: number, clock: number): boolean {
    for (let w = this.next(last); w >= 0; w = this.next(w)) if (!this.once.has(w)) return false;
    return this.meter.voiceAt >= 0 && this.meter.silentFor(clock) > TURN_OVER_LEAP;
  }
  /** Is the voice over? Where it is not quiet, only its height tells. */
  private stopped(clock: number): boolean {
    const { meter } = this;
    return meter.voiceAt >= 0 && (meter.silentFor(clock) > TURN_OVER || (this.noisy && meter.quietFor(clock) > TURN_OVER_NOISY));
  }

  private hurried = 0;
  private hurry(clock: number, last: number): void {
    const quiet = this.meter.quietFor(clock);
    if (quiet < HURRY[0]!) this.hurried = 0;
    if (quiet < (HURRY[this.hurried] ?? Infinity) || this.meter.voiceAt < 0 || last < 0) return;
    let left = 0;
    for (let w = this.next(last); w >= 0 && left <= NEAR_THE_END; w = this.next(w)) left++;
    if (left === 0 || left > NEAR_THE_END) return;
    this.hurried++;
    this.open?.hurry();
  }

  /** Is there a voice that was heard and is not understood yet? Until it is, the silence after it says nothing: the word that is waited for may have been said. */
  private late(clock: number): boolean {
    const waits = this.newsAt < 0 ? 0 : this.behind + clock - this.newsAt;
    return waits > LATE && (this.noisy || this.meter.voiceAt < 0 || waits > this.meter.quietFor(clock));
  }

  private tick(): void {
    const { phase } = this.shown;
    const clock = this.clock();
    if (phase === "listening") {
      // Where it is not quiet, only the listener knows whose voice it is.
      const still = this.noisy ? Infinity : this.meter.quietFor(clock);
      const voice = still < 300;
      const { turning, last } = this.shown;
      if (this.won) {
        if (this.stopped(clock) || clock - this.wonAt > PAST) {
          this.overAt = clock;
          this.put({ phase: "done" });
        }
        return;
      }
      if (this.plan.turn) this.hurry(clock, last);
      if (this.plan.turn && last >= 0 && (this.next(last) < 0 ? this.finished(last, clock) : this.faded(last, clock))) {
        this.overAt = clock;
        this.put({ phase: "done" });
        return;
      }
      const late = this.late(clock);
      if (turning >= 0 && this.led !== turning) {
        if (!voice && !late && this.meter.quietFor(clock) > 700) this.lead(turning);
      } else void this.act(this.sheikh.tick(clock, voice, late ? 0 : still));
      const recited = Math.max(this.waitsAt, this.sheikh.recitedAt);
      const talk = this.plan.way === "pocket" && clock - recited > TALK;
      if (talk || clock - this.heardAt > LEFT) {
        this.overAt = talk ? recited : this.heardAt;
        this.put({ phase: "done" });
      }
    }
    this.settle();
  }

  // ——— What the sheikh does ———

  private async act(acts: Act[]): Promise<void> {
    for (const a of acts) {
      if (this.shown.phase !== "listening") return;
      if (a.do === "tap") this.tools.speaker.tap(false);
      else if (a.do === "rest") this.put({ resting: true });
      else {
        if (a.do === "give") this.give(a.words);
        if (!this.plan.voice) this.tools.speaker.tap(a.do === "recall");
        else await this.speak(a.words, a.do === "recall");
      }
    }
  }

  private async speak(words: number[], recall: boolean): Promise<void> {
    this.sheikh.speaks(true, this.clock());
    this.open?.deafen(true);
    this.put({ phase: "speaking" });
    this.settle();
    const said = await this.tools.speaker.say(words).catch(() => false);
    // No voice came: a knock in its place. Not when it was cut short by a pause.
    if (!said && this.shown.phase === "speaking" && this.shown.moment) this.tools.speaker.tap(recall);
    await new Promise((r) => setTimeout(r, ECHO));
    this.sheikh.speaks(false, this.clock());
    this.heardAt = this.waitsAt = this.clock();
    // Paused or left meanwhile.
    if (this.shown.phase !== "speaking") return;
    this.open?.deafen(false);
    this.put({ phase: "listening" });
  }

  private give(words: number[]): void {
    let changed = false;
    for (const w of words) {
      this.given.add(w);
      if (this.dress(w, "given")) changed = true;
    }
    if (changed) this.put({ version: this.shown.version + 1 });
  }

  /** The moment in sight: the one being helped with, or the last one for a while after it is over. */
  private settle(): void {
    const { sheikh } = this;
    const clock = this.clock();
    let m = sheikh.open;
    if (m) this.over = null;
    else {
      const last = sheikh.moments[sheikh.moments.length - 1];
      if (last?.ending && this.shown.moment?.id === last.id) this.over ??= { id: last.id, until: clock + STAYS[last.ending] };
      if (last && this.over?.id === last.id && clock < this.over.until) m = last;
    }
    // The same moment further on is a new thing to show.
    const { moment } = this.shown;
    if (m && moment && m.id === moment.id && m.rung === moment.rung && m.ending === moment.ending && m.words.length === moment.words.length) return;
    this.put({ moment: m ? { ...m, words: [...m.words] } : null });
    if (m || moment) this.redress([...(m?.words ?? []), ...(moment?.words ?? [])]);
  }
  private over: { id: number; until: number } | null = null;

  // ——— How the words look ———

  private dress(word: number, look: Look | undefined): boolean {
    if (this.looks.get(word) === look) return false;
    if (look) this.looks.set(word, look);
    else this.looks.delete(word);
    return true;
  }

  /** A word that was told of looks otherwise once it has been given, or passed over. */
  private redress(words: number[]): void {
    let changed = false;
    for (const w of words) {
      const now = this.looks.get(w);
      if (now !== "asked" && now !== "wrong") continue;
      if (this.dress(w, this.sheikh.asks(w) === "asked" ? "asked" : "wrong")) changed = true;
    }
    if (changed) this.put({ version: this.shown.version + 1 });
  }

  private dressAll(view: View): void {
    const { q } = this.tools;
    let changed = false;
    view.words.forEach((w, i) => {
      if (w >= q.words) return;
      if (view.state[i] !== COMING || this.seen.has(w)) this.seen.set(w, view.state[i]!);
      if (view.state[i] !== COMING) this.once.add(w);
      const look = this.lookOf(w, view.state[i]!);
      // While it is not sure that the reciter is further on, no blank there shows its word.
      if (look && this.steady.waiting && w > this.steady.word && !this.looks.has(w)) return;
      // What was shown is not hidden again, unless it is asked for.
      if (look === "heard" && this.looks.get(w) === "said") return;
      if (this.dress(w, look)) changed = true;
    });
    if (changed) this.put({ version: this.shown.version + 1 });
  }

  private lookOf(w: number, state: number): Look | undefined {
    if (this.given.has(w)) return "given";
    if (state === SAID) return "said";
    if (state === SAID_JUST_NOW) return "heard";
    if (state === WAS_MENDED) return this.sheikh.asks(w) ? "mended" : "said";
    if (state === VAGUE) return "vague";
    if (state === WRONG || state === MISSED) {
      const asked = this.sheikh.asks(w);
      return asked === null ? "said" : asked === "asked" ? "asked" : "wrong";
    }
    return undefined;
  }
}
