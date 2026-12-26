/**
 * The listener. It takes the model's sounds as they come, follows the reciter,
 * judges each word once it has settled, and tells what is worth telling: where the
 * reciter is, a word left out or said wrongly, a slip into another place, a silence.
 * Before it tells of a slip it listens to that moment again, and of a changed word
 * twice; the slip must still be there each time.
 */
import { CLASSES as C, top } from "./sounds";
import { GOING, type QuranSounds } from "./quran";
import { Aside } from "./aside";
import { Atlas, soundsOf, type Place } from "./atlas";
import { agree, ANOTHER, LETTER_CHANGED, SKIPPED, type Evidence, type Finding, type Habits } from "./evidence";
import { COSTS, Follower, REPLACED, type Costs } from "./follower";
import { Judge, said, type Heard } from "./judge";
import { OPENING, Road, Stretch } from "./stretch";

/** What is told. */
export const PLACE = 1;
export const SLIP = 2;
export const MENDED = 3;
export const ELSEWHERE = 4;
export const WAITING = 5;
export const DONE = 6;
/** Something seemed wrong, and hearing it again cleared it. */
export const SPARED = 7;
/** A word said wrongly that the reciter went back for and said rightly, before anything was told. */
export const HIMSELF = 8;
/** Something was wrong there, but it was heard too poorly to blame anyone. */
export const UNCLEAR = 9;

/** Why a place is told: the first one; another recitation begun after a pause or after the isti'adha; or a slide into another place in the flow. */
export const FIRST = 0;
export const ANEW = 1;
export const ASTRAY = 2;

/** Something that happened. Times are in frames of 20 ms: `at` in the recitation, `now` when it was told. */
export type EarEvent = {
  kind: number;
  word: number;
  reason: number;
  at: number;
  now: number;
  /** For a changed word: the sound asked for, the one heard, and all the word's sounds as they were said. */
  sound: number;
  heard: number;
  as?: number[];
};

/** How a word stands on the page. */
export const COMING = 0;
export const SAID = 1;
/** Said, and not known yet whether it was as it is: the page does not show the word, so as not to give it away. */
export const SAID_JUST_NOW = 2;
export const WRONG = 3;
export const MISSED = 4;
export const WAS_MENDED = 5;
export const VAGUE = 6;

/**
 * A stretch as it was recited: each of its words in order, when it was first said (frames, -1 if it was not), and how
 * it stood at the end. And the walk itself, for whoever keeps the sound (mine/cut.ts).
 */
export type Recited = { words: Int32Array; at: Int32Array; state: Uint8Array; walk?: Walk };

/**
 * Word after word as it was said, also what was said twice: its place in the Quran (the isti'adha and the basmala come
 * after the last word), when it began (frames), and how it was: 0 not judged, 1 right, more than that not as it is.
 */
export type Walk = { word: Int32Array; time: Int32Array; verdict: Uint8Array };

/** What the page shows. */
export type View = {
  /** The words in sight, by their place in the Quran, and how each one stands. */
  words: Int32Array;
  state: Uint8Array;
  now: number;
  /** The word just said, by its place among them. */
  last: number;
  /** The first word of this recitation, by its place in the Quran; -1 before it has begun. */
  from: number;
  /** Is it known where the reciter is? If not yet: the places it could be, when the same words stand in several. */
  placed: boolean;
  maybe: number[];
  off: boolean;
  noisy: boolean;
  /** How long the reciter has been silent (frames). */
  quiet: number;
  /** How much sound there has been since the last three words that are known, or since the first (frames). It stays small for whoever recites, also when he says his last words again and again; whoever talks makes it grow. */
  talk: number;
};

/** The rules of when to speak, in frames of 20 ms. */
export const MANNER = {
  hold: 2,
  beyond: 2,
  leap: 2,
  settle: 20,
  silence: 80,
  silenceAtEnd: 200,
  lost: 100,
  begin: 60,
  rest: 60,
  patience: 50,
  pause: 90,
  anew: 150,
  move: 40,
  follow: 400,
  /** How many times a moment is heard again before a changed word is told. */
  views: 2,
  evidence: 5,
  /** How unsure the hearing may be before nobody is blamed (natural log). */
  murk: 0.25,
  noisy: 0.04,
  strict: -0.25,
  /** By how much quieter than the reciter another voice is, and by how much louder a nearer one (decibels). */
  quieter: 8,
  nearer: 6,
};
export type Manner = typeof MANNER;

/** The same moment heard again, more carefully: frames [from, to), or null when it cannot be. Each `view` of it is a little different. */
export type Second = (from: number, to: number, view: number) => Promise<Float32Array | null>;

const RING = 6000;
/** How far back a place is looked for. */
const FAR_BACK = 2500;

/** A word may be shown before it is judged when none of its sounds was heard less surely than this (natural log). */
const PLAIN = -1.2;
/** A word that is neither plain nor judged is shown all the same after this long; one that is doubted waits longer (frames). */
const LATE = 150;
const LATER = 400;

const SILENCE = new Float32Array(C).fill(-12);
SILENCE[0] = 0;

type Again = { there: boolean[]; found: Array<Finding | null> };
/** One word on the way: its slot, which of its forms was said, and when it began. */
type Step = { slot: number; form: number; time: number };

export class Listener {
  private readonly quran: QuranSounds;
  private readonly atlas: Atlas;
  private readonly aside: Aside;
  private readonly road: Road;
  private readonly follower: Follower;
  private readonly small: Follower;
  private readonly judge = new Judge();
  private readonly table: Evidence;
  private evidence: Evidence;
  readonly manner: Manner;
  /** Hears a moment again. */
  second: Second | null = null;
  /** How loud a frame is (decibels). */
  loud: ((frame: number) => number) | null = null;
  habits: Habits | null = null;

  private readonly ring = new Float32Array(RING * C);
  private readonly level = new Float32Array(RING);
  /** How loud this reciter's right words are; and the loudest sound so far, until some are known. */
  private own = NaN;
  private loudest = -99;
  private now = 0;
  /** How many frames of sound there have been, all in all, and how many there had been at each frame. */
  private sounds = 0;
  private readonly soundsAt = new Int32Array(RING);
  private lastSound = -1;
  private firstSound = -1;
  private anywhere = false;
  private passage: Int32Array = new Int32Array(0);
  private s: Stretch | null = null;
  private offSince = -1;
  private offTold = false;
  private waitedAt = -1;
  private done = false;
  private events: EarEvent[] = [];
  view: View = { words: new Int32Array(0), state: new Uint8Array(0), now: 0, last: -1, from: -1, placed: false, maybe: [], off: false, noisy: false, quiet: 0, talk: 0 };
  /** The stretches left behind when the reciter moved to another place. */
  private past: Recited[] = [];

  // Where?
  /** The first frame of what has no place yet, or of the stretch being walked. */
  private since = -1;
  /** Of the last search: how many sounds were looked for, and whether they were everything said since then. */
  private searched = 0;
  private whole = false;
  private found: Place[] = [];
  /** A place found from a few words holds only when more words agree; until then nothing is told as a slip. */
  private firm = false;
  private placedAt = 0;
  private came = 0;
  /** When the reciter began again after a pause, until it is known where; and the last entry of the walk before it. */
  private begins = -1;
  private beganAfter = 0;
  private rested = 0;
  /** The isti'adha or the basmala was said since then. */
  private announced = false;
  /** When a slide into another place was told, and which place. */
  private strayed = 0;
  private strayedTo = -1;
  /** When sound last came after a pause. */
  private latest = 0;
  private noisyAt = -1;
  private noisyNow = false;

  constructor(quran: QuranSounds, atlas: Atlas, table: Evidence, manner: Partial<Manner> = {}, costs: Costs = COSTS) {
    this.quran = quran;
    this.atlas = atlas;
    this.table = table;
    this.evidence = table.fresh();
    this.aside = new Aside(quran);
    this.road = new Road(quran);
    this.manner = { ...MANNER, ...manner };
    this.follower = new Follower(quran, costs);
    this.small = new Follower(quran, costs);
  }

  /** Listen to these words, in this order. */
  listenTo(words: Int32Array): void {
    this.anywhere = false;
    this.passage = words;
    this.fresh();
    this.s = this.stretch(words, 0, words.length);
    this.s.open(this.follower, this.now);
    this.show([], []);
  }
  /**
   * The same reciter, and other words to say now: a lesson's next turn. What was learned of
   * the voice stays, how loud it is and how it says each sound.
   */
  turnTo(words: Int32Array): void {
    const { own, loudest, evidence } = this;
    this.listenTo(words);
    this.own = own;
    this.loudest = loudest;
    this.evidence = evidence;
  }
  /** «قلتُها صحيحة»: from now on this is how they say that sound. */
  believe(sound: number, heard: number): void {
    this.evidence.believe(sound, heard);
  }
  /** Listen from wherever the reciter begins. */
  listenAnywhere(): void {
    this.anywhere = true;
    this.passage = new Int32Array(0);
    this.fresh();
    this.s = null;
  }
  /** The place was wrong: look for it again from what is said from now on. */
  lookAgain(): void {
    if (!this.anywhere) return;
    this.leave();
    this.s = null;
    this.firm = false;
    this.offTold = false;
    this.begins = this.offSince = this.strayedTo = this.firstSound = this.since = -1;
    this.show([], []);
  }

  /** Keep what was recited on the stretch being left. */
  private leave(): void {
    if (this.s && (this.firm || !this.anywhere) && this.s.n > 0) this.past.push(this.recitedOn(this.s));
  }

  private stretch(own: Int32Array | null, lo: number, hi: number): Stretch {
    const s = new Stretch(this.road, own, lo, hi);
    s.onRight = (k) => this.heardRight(k);
    return s;
  }

  private fresh(): void {
    this.own = NaN;
    this.loudest = -99;
    this.since = this.begins = this.strayedTo = this.offSince = this.waitedAt = this.firstSound = this.lastSound = -1;
    this.firm = this.announced = this.offTold = this.done = false;
    this.sounds = 0;
    this.past = [];
    this.evidence = this.table.fresh(this.habits);
  }

  /** New settled sounds: `n` frames of `lp` from frame `skip`. */
  async hear(lp: Float32Array, skip: number, n: number): Promise<void> {
    const { ring, level, follower, manner } = this;
    for (let i = 0; i < n; i++) {
      const t = this.now + i;
      const at = (skip + i) * C;
      ring.set(lp.subarray(at, at + C), (t % RING) * C);
      level[t % RING] = this.loud ? this.loud(t) : 0;
      if (top(lp, at) !== 0) {
        this.loudest = Math.max(this.loudest - 0.01, this.near(t));
        if (this.mine(t)) {
          if (this.firstSound < 0 || t - this.lastSound > manner.pause) {
            this.latest = t - 5;
            if (this.anywhere && this.s && this.begins < 0) {
              this.begins = this.latest;
              this.beganAfter = this.s.n - 1;
              this.rested = t - this.lastSound;
              this.announced = false;
            }
          }
          this.lastSound = t;
          this.sounds++;
          if (this.firstSound < 0) this.firstSound = t;
        }
      }
      this.soundsAt[t % RING] = this.sounds;
      if (this.s) follower.step(lp, at);
    }
    this.now += n;
    if (this.anywhere && this.s) this.nearer();
    if (!this.s) this.place();
    else {
      this.walk();
      this.judgeSettled();
      if (this.anywhere) {
        if (!this.firm) this.confirm();
        else if (this.begins >= 0) this.resume();
      }
      if (!this.anywhere || this.firm) await this.decide();
      this.wander();
    }
    this.silence();
    if (this.s) {
      this.s.along(follower);
      if (follower.records > 60_000) follower.tidy();
    }
    this.show([], []);
  }

  /** The newest sounds, not settled yet: only to show words sooner, and only those that simply go on from the last one. A step back or a leap waits until it is settled. */
  peek(lp: Float32Array, skip: number, n: number): void {
    const { s, follower } = this;
    if (!s || n <= 0) return;
    follower.save();
    for (let i = 0; i < n; i++) follower.step(lp, (skip + i) * C);
    const seen: Step[] = [];
    for (let r = follower.look(false); r >= 0 && seen.length < 64 && (s.n === 0 || follower.idOf(r) > s.id[s.n - 1]!); r = follower.before(r)) {
      seen.push({ slot: follower.slotOf(r), form: follower.formOf(r), time: follower.timeOf(r) });
    }
    follower.restore();
    const more: number[] = [];
    const steps: Step[] = [];
    for (let i = Math.max(0, s.n - 8); i < s.n; i++) steps.push({ slot: s.slot[i]!, form: s.form[i]!, time: s.time[i]! });
    let at = s.n > 0 ? s.slot[s.n - 1]! : -1;
    for (const x of seen.reverse()) {
      if (at >= 0 && x.slot !== at + 1) break;
      more.unshift(x.slot);
      steps.push(x);
      at = x.slot;
    }
    this.show(more, this.plainly(steps, seen[more.length]?.time ?? this.now + n, lp, skip));
  }

  /**
   * Which of the words said last were heard sound by sound? They come back on the page at
   * once. A word that was said otherwise has a sound that is missing: it waits to be judged,
   * and is never shown before it is asked for. `end` is where the last of these steps ends,
   * and `lp` has the sounds that are not settled yet.
   */
  private plainly(steps: Step[], end: number, lp: Float32Array, skip: number): number[] {
    const { quran, judge, now } = this;
    const s = this.s!;
    const out: number[] = [];
    for (let j = 0; j < steps.length; j++) {
      const { slot, form, time } = steps[j]!;
      if (s.plain[slot] || s.right[slot] || s.free(slot) || time < now - RING + 10) continue;
      const w = s.word(slot);
      if (w >= quran.words) continue;
      const a = Math.max(0, time - 3);
      const b = Math.min(j + 1 < steps.length ? steps[j + 1]!.time : end, a + 750);
      if (b <= a) continue;
      const part = new Float32Array((b - a) * C);
      for (let t = a; t < b; t++) {
        const from = t < now ? (t % RING) * C : (skip + t - now) * C;
        part.set((t < now ? this.ring : lp).subarray(from, from + C), (t - a) * C);
      }
      const f = w * 4 + form;
      const h = judge.sounds(part, quran.sounds, quran.formAt[f]!, quran.formLength[f]!, 0, b - a);
      if (!h || h.some((x) => x.sure <= PLAIN)) continue;
      // What is not settled yet is only shown; it is looked at again once it is.
      if (time < now) s.plain[slot] = 1;
      out.push(slot);
    }
    return out;
  }

  /** The loudest within a tenth of a second or so: a quiet letter stands beside its vowel. */
  private near(t: number): number {
    let m = -99;
    for (let i = Math.max(0, t - 6, this.now - RING + 1); i <= t; i++) m = Math.max(m, this.level[i % RING]!);
    return m;
  }
  /** Another voice, or any noise, makes everything unsure: the last 24 seconds tell it. */
  private noisy(): boolean {
    if (this.noisyAt !== this.now) {
      this.noisyAt = this.now;
      this.noisyNow = this.manner.noisy > 0 && -this.sure(this.now - 1200, this.now) > this.manner.noisy;
    }
    return this.noisyNow;
  }
  /** Are quieter voices left out? Only where it is not quiet: whoever is alone may speak softly, or move away from the phone. */
  private apart(): boolean {
    return this.manner.quieter > 0 && this.loud !== null && this.noisy();
  }
  private least(): number {
    return (Number.isNaN(this.own) ? this.loudest : this.own) - this.manner.quieter;
  }
  /** Is this the reciter's own voice, or someone's farther away? */
  private mine(t: number): boolean {
    return !this.apart() || this.near(t) > this.least();
  }

  /** Frames [a, b) of what was heard, in one piece. */
  private frames(a: number, b: number): Float32Array {
    const o = new Float32Array(Math.max(0, b - a) * C);
    for (let t = a; t < b; t++) o.set(this.ring.subarray((t % RING) * C, (t % RING) * C + C), (t - a) * C);
    return o;
  }

  // ——— Where? ———

  private place(): void {
    if (this.firstSound < 0) return;
    if (this.since < 0) this.since = Math.max(0, this.firstSound - 5);
    if (this.now - this.firstSound < this.manner.begin) return;
    const p = this.search();
    if (p) this.settleAt(p, FIRST);
  }

  /**
   * A clearly louder voice for two seconds, where it is not quiet: until now it was
   * someone farther away who was followed. Whoever is nearer is the reciter.
   */
  private nearer(): void {
    const { manner, now, ring } = this;
    if (manner.quieter <= 0 || Number.isNaN(this.own) || now < 120 || !this.noisy()) return;
    let n = 0;
    let over = 0;
    let first = -1;
    for (let t = Math.max(0, now - 150); t < now; t++) {
      if (top(ring, (t % RING) * C) === 0) continue;
      n++;
      if (this.near(t) > this.own + manner.nearer) {
        over++;
        if (first < 0) first = t;
      }
    }
    if (n < 25 || over < 0.7 * n) return;
    while (first > Math.max(0, now - 500) && this.near(first - 1) > this.own + manner.nearer / 2) first--;
    this.s = null;
    this.firm = false;
    this.own = NaN;
    this.loudest = -99;
    this.since = Math.max(0, first - 5);
    this.firstSound = this.latest = first;
    this.begins = -1;
    this.offTold = false;
    this.offSince = this.strayedTo = -1;
  }

  /** The sounds of frames [a, b), each once, without those of a voice farther away. */
  private heard(a: number, b: number, line: Uint8Array, when: Int32Array | null): number {
    const lp = this.frames(a, b);
    if (this.apart()) {
      const least = this.least();
      for (let t = a; t < b; t++) {
        let m = -99;
        for (let i = Math.max(0, t - 6); i <= Math.min(b - 1, t + 6); i++) m = Math.max(m, this.level[i % RING]!);
        if (m <= least) lp.set(SILENCE, (t - a) * C);
      }
    }
    return soundsOf(lp, 0, b - a, line, when);
  }

  /**
   * Look for what was said since the last pause, then for the last eight seconds; if
   * they could be two places, for the last sixteen. What is only said around a
   * recitation is set aside for good.
   */
  private search(): Place | null {
    const { now, aside } = this;
    this.since = Math.max(this.since, now - FAR_BACK);
    const line = new Uint8Array(800);
    const when = new Int32Array(800);
    const n = this.heard(this.since, now, line, when);
    let k = aside.in(line, n);
    if (k > 0) {
      const t = k < n ? this.since + when[k]! - 2 : now;
      for (let i = 0; i < n; i++) when[i] = when[i]! + this.since - t;
      this.since = t;
    }
    if (aside.still) return null;
    const all = k;
    let before = -1;
    this.searched = 0;
    for (const last of [Math.min(400, now - this.latest), 400, 800]) {
      k = all;
      while (k < n && when[k]! < now - this.since - last) k++;
      if (k === before) continue;
      before = k;
      if (n - k < 8) continue;
      this.searched = n - k;
      this.whole = k === all;
      const f = (this.found = this.atlas.find(line.slice(k, n), this.searched, 6));
      if (Atlas.sure(f, this.searched) && !aside.twin(f[0]!)) return f[0]!;
    }
    return null;
  }

  /** Does what was said before the last pause belong right before this place? Then the recitation began there, and only now is it known where. */
  private joins(p: Place): boolean {
    const from = Math.max(this.since, this.latest - 600);
    const line = new Uint8Array(300);
    const n = this.heard(from, this.latest, line, null);
    if (n < 8) return false;
    return this.atlas.find(line, n, 6).some((x) => x.cost < 0.35 && x.from >= p.from - 90 && x.to <= p.from + 3);
  }

  private settleAt(p: Place, how: number): void {
    const { now, quran, road, follower } = this;
    if (this.latest > this.since + 60 && now - this.latest > 20 && !this.joins(p)) {
      this.since = this.latest;
      this.whole = true;
    }
    const place = road.placeOf[p.from]!;
    const a = this.stretch(null, Math.max(0, place - (this.whole ? 12 : 70)), road.words.length);
    a.openNear(follower, this.since, place, !this.whole);
    for (let t = this.since; t < now; t++) follower.step(this.ring, (t % RING) * C);
    this.leave();
    this.s = a;
    this.offSince = -1;
    this.offTold = false;
    this.waitedAt = this.begins = -1;
    this.firm = false;
    this.placedAt = now;
    this.came = how;
    this.walk();
    this.judgeSettled();
    let b = a.begun();
    while (b >= 0 && b < a.n && a.free(a.slot[b]!)) b++;
    if (b >= a.n) b = -1;
    let w = b >= 0 ? a.word(a.slot[b]!) : p.from;
    if (b < 0) {
      for (let d = 1; d <= 4 && !quran.opensAyah(w); d++) {
        if (quran.opensAyah(p.from + d)) w = p.from + d;
        else if (p.from >= d && quran.opensAyah(p.from - d)) w = p.from - d;
      }
    }
    this.tell(PLACE, w, how, this.since);
  }

  /** Look for the place again as more is said: does it hold, or was it another? */
  private confirm(): void {
    const s = this.s!;
    if (this.now - this.placedAt > 500) {
      this.firm = true;
      s.holds();
      return;
    }
    const p = this.search();
    if (!p || (this.searched < 28 && this.now - this.lastSound < 100)) return;
    if (this.here(p)) {
      this.firm = true;
      s.holds();
    } else this.settleAt(p, this.came);
  }

  /**
   * After a pause the reciter goes on, goes back a little, or begins something else.
   * The next words are looked for in the whole Quran too, and until it is known,
   * nothing said since the pause is judged.
   */
  private resume(): void {
    const s = this.s!;
    const { now, manner, quran } = this;
    if (s.n === 0) return;
    const recent = (i: number) => s.time[i]! >= this.begins - 10;
    if (recent(s.n - 1) && s.free(s.slot[s.n - 1]!) && s.n > 1 && s.free(s.slot[s.n - 2]!)) this.announced = true;
    // Four words in a row, not far from where the pause was: that is here.
    let run = s.free(s.slot[s.n - 1]!) ? 0 : 1;
    while (run > 0 && run < 4 && !s.free(s.slot[Math.max(0, s.n - run - 1)]!) && s.n - run > 0 && s.slot[s.n - run] === s.slot[s.n - run - 1]! + 1 && recent(s.n - run - 1)) run++;
    const from = s.slot[s.n - Math.max(1, run)]!;
    const before = this.beganAfter >= 0 && this.beganAfter < s.n ? s.slot[this.beganAfter]! : from;
    const near = from - before <= 3 && before - from <= 60;
    if (near && run >= 4) {
      this.begins = -1;
      return;
    }
    // Two or three so far: most likely going on. Wait for the next.
    if (near && run >= 2 && !s.off) return;
    if (now - this.begins > 1000 && !s.off && run >= 3) {
      this.begins = -1;
      return;
    }
    if (now - this.begins > FAR_BACK) this.begins = now - FAR_BACK;
    if (now - this.begins < manner.begin) return;
    const keep = this.since;
    this.since = this.begins;
    const p = this.search();
    if (this.since > this.begins) this.announced = true;
    const spoken = this.announced;
    if (!p) {
      this.begins = this.since;
      this.since = keep;
      return;
    }
    if (this.here(p)) {
      const b = this.begins;
      this.begins = -1;
      this.since = keep;
      // Here, but only after the isti'adha or the basmala and further on: another recitation, not words left out.
      if (spoken) {
        for (let i = 1; i < s.n; i++) {
          if (s.time[i]! < b - 5) continue;
          if (s.slot[i]! - s.far[i - 1]! > 3) {
            s.since = s.time[i]!;
            this.tell(PLACE, s.word(s.slot[i]!), ANEW, s.time[i]!);
          }
          break;
        }
      }
      return;
    }
    if (this.fitsHere(p, this.beganAfter)) {
      this.since = keep;
      return;
    }
    let opens = false;
    for (let d = -3; d <= 3; d++) opens ||= p.from + d >= 0 && quran.opensAyah(p.from + d);
    this.moved(p, this.begins, keep, spoken || (opens && this.rested >= manner.anew));
  }

  /**
   * Another place. A new recitation moves the page there. A slide in the flow is told,
   * and the page stays where it was, as a sheikh's finger would: most come back.
   * Whoever goes on there is followed.
   */
  private moved(p: Place, from: number, keep: number, anew: boolean): void {
    const s = this.s!;
    const { now } = this;
    if (anew || s.n - Math.max(0, s.begun()) < 12) {
      this.settleAt(p, anew ? ANEW : ASTRAY);
      return;
    }
    if (!this.offTold) {
      this.offTold = true;
      this.since = keep;
      if (this.strayedTo >= 0 && Math.abs(p.from - this.strayedTo) < 20 && now - this.strayed < 1000) return;
      this.strayed = now;
      this.strayedTo = p.from;
      this.tell(ELSEWHERE, p.from, 0, from);
      return;
    }
    if (now - this.strayed < this.manner.follow) {
      this.since = keep;
      return;
    }
    this.settleAt(p, ASTRAY);
  }

  /** The words fit another place best, but nearly as well right after what was said before: then the reciter most likely goes on, and it is better to wait. */
  private fitsHere(p: Place, entry: number): boolean {
    const s = this.s!;
    if (s.n === 0) return false;
    const e = s.slot[Math.max(0, Math.min(entry, s.n - 1))]!;
    for (const x of this.found) {
      if (x.cost >= p.cost + 0.25) continue;
      for (let k = Math.max(OPENING, e - 60); k <= Math.min(s.total - 1, e + 12); k++) {
        const w = s.word(k);
        if (w >= x.from && w <= x.to) return true;
      }
    }
    return false;
  }

  /** Is the walk now where the atlas says? */
  private here(p: Place): boolean {
    const s = this.s!;
    for (let i = s.n - 1; i >= Math.max(0, s.n - 3); i--) {
      const w = s.word(s.slot[i]!);
      if (w >= p.from - 3 && w <= p.to + 3) return true;
    }
    return false;
  }

  /** Saying something that is not here: is it another place? It is looked for once two seconds of sound went by without a right word followed by its own next one. */
  private wander(): void {
    const s = this.s;
    if (!s) return;
    const { now } = this;
    const solid = s.solid();
    if (this.anywhere && (solid < 0 || this.begins >= 0)) return;
    const from = Math.max(solid, this.since, 0);
    if (from !== this.offSince) {
      this.offSince = from;
      if (now - this.lastSound < 60 && now - from < 30) this.offTold = false;
    }
    if ((this.offTold && !this.anywhere) || this.lastSound - from < this.manner.lost || now - this.lastSound > 60) return;
    const before = this.since;
    this.since = from;
    const p = this.search();
    const began = this.since;
    if (!p || this.here(p) || this.fitsHere(p, s.firstAfter(from) - 1)) {
      this.since = before;
      return;
    }
    if (this.anywhere) {
      this.moved(p, from, before, began > from);
      return;
    }
    this.since = before;
    if (!this.passage.some((w) => w >= p.from && w <= p.to)) {
      this.offTold = true;
      this.tell(ELSEWHERE, p.from, 0, from);
    }
  }

  /** Before words are told as left out: were the words since then said in another place altogether? */
  private elsewhere(from: number): boolean {
    const s = this.s!;
    const before = this.since;
    this.since = Math.max(from, this.now - 400);
    const p = this.search();
    if (!p || this.here(p) || this.fitsHere(p, s.firstAfter(from) - 1)) {
      this.since = before;
      return false;
    }
    if (this.anywhere) {
      this.moved(p, from, before, false);
      return true;
    }
    this.since = before;
    if (this.passage.some((w) => w >= p.from && w <= p.to)) return false;
    if (!this.offTold) {
      this.offTold = true;
      this.offSince = from;
      this.tell(ELSEWHERE, p.from, 0, from);
    }
    return true;
  }

  // ——— The walk so far ———

  private walk(): void {
    const s = this.s!;
    const f = this.follower;
    const r = f.look(false);
    let keep = 0;
    s.off = f.offText;
    s.rest = f.resting;
    const stack: number[] = [];
    for (let x = r; x >= 0; x = f.before(x)) {
      const id = f.idOf(x);
      // The entries' numbers only grow: is this one among them?
      let lo = 0;
      let hi = s.n - 1;
      let i = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const v = s.id[mid]!;
        if (v === id) {
          i = mid;
          break;
        }
        if (v < id) lo = mid + 1;
        else hi = mid - 1;
      }
      if (i >= 0) {
        keep = i + 1;
        break;
      }
      stack.push(x);
    }
    while (s.n > keep) s.unsay();
    for (let x = stack.pop(); x !== undefined; x = stack.pop()) s.say(f.slotOf(x), f.formOf(x), f.timeOf(x), f.howOf(x), f.idOf(x), this.soundsAt[Math.max(0, f.timeOf(x)) % RING]!);
  }

  private judgeSettled(): void {
    const s = this.s!;
    const { now, quran, manner, evidence, level } = this;
    evidence.other = this.noisy() ? manner.strict : -2.5;
    for (let i = Math.max(0, s.n - 60); i < s.n; i++) {
      if (s.verdict[i] !== 0) continue;
      const settled =
        i + 2 < s.n || (i + 1 < s.n && now - s.time[i + 1]! >= manner.settle) || (i + 1 === s.n && s.rest && now - this.lastSound >= manner.rest);
      if (!settled) continue;
      const w = s.word(s.slot[i]!);
      const a = s.time[i]!;
      const b = Math.min(i + 1 < s.n ? s.time[i + 1]! : now, a + 750);
      if (w >= quran.words || a < now - RING + 10) {
        s.judged(i, 1, null);
        continue;
      }
      const early = i > 0 ? Math.max(0, Math.min(24, a - now + RING - 2, a - s.time[i - 1]! - 2)) : 0;
      const part = this.frames(a - early, Math.max(a + 1, b));
      const end = early + Math.max(1, b - a);
      const laid = this.lay(part, w * 4 + s.form[i]!, early, early, end);
      const before = this.edge(i - 1, i, true);
      const after = this.edge(i + 1, i, false);
      const f = laid ? evidence.weigh(laid.h, said(part, laid.at, end), before, after, quran.opensAyah(w), manner.evidence) : null;
      if (laid) {
        if (f) s.kept[i] = laid.h;
        else evidence.learn(laid.h, before, after);
      }
      s.judged(i, f ? 1 + f.reason : 1, f);
      if (!f && this.loud) {
        let m = -99;
        for (let t = a; t < Math.max(a + 1, b); t++) m = Math.max(m, level[t % RING]!);
        this.own = Number.isNaN(this.own) ? m : this.own + 0.12 * (m - this.own);
      }
    }
  }

  /**
   * Lay a word over its frames, from `t` to `end`. When its first sound was not heard,
   * another may have been said there and have gone to the word before: then it begins
   * as much earlier (at most `room`) as makes the rest of it fit.
   */
  private lay(lp: Float32Array, form: number, t: number, room: number, end: number): { h: Heard[]; at: number } | null {
    const { quran, judge } = this;
    const at = quran.formAt[form]!;
    const n = quran.formLength[form]!;
    let h = judge.sounds(lp, quran.sounds, at, n, t, end);
    if (!h) return null;
    let where = t;
    if (h[0]!.sure <= -5) {
      const fit = (x: Heard[]) => x.reduce((o, y) => o + Math.max(-9, y.sure), 0);
      let best = fit(h) + 3;
      for (let back = 4; back <= room; back += 4) {
        const g = judge.sounds(lp, quran.sounds, at, n, t - back, end);
        if (g && fit(g) > best) {
          best = fit(g);
          h = g;
          where = t - back;
        }
      }
    }
    return { h, at: where };
  }

  /** The two sounds next to a word, on the side of entry `j`: they may leak into its edge. */
  private edge(j: number, i: number, before: boolean): number[] | null {
    const s = this.s!;
    if (j >= 0 && j < s.n) return this.edgeOf(s.word(s.slot[j]!), s.form[j]!, before);
    const k = s.slot[i]! + (before ? -1 : 1);
    return k < 0 || k >= s.total ? null : this.edgeOf(s.word(k), GOING, before);
  }
  private edgeOf(w: number, form: number, last: boolean): number[] {
    const q = this.quran;
    const p = q.formAt[w * 4 + form]!;
    const n = q.formLength[w * 4 + form]!;
    const o: number[] = [];
    for (let i = 0; i < Math.min(2, n); i++) o.push(q.sounds[last ? p + n - 1 - i : p + i]!);
    return o;
  }

  // ——— What to tell ———

  private async decide(): Promise<void> {
    const s = this.s!;
    const { manner, quran } = this;
    // Nobody told us where the recitation begins. What came before the place was known cannot be blamed.
    const begun = this.anywhere ? s.begun() : 0;
    if (s.n === 0 || begun < 0) return;
    const first = s.slot[begun]!;
    const far = s.far[s.n - 1]!;
    // Words left out: something later was said twice over, and it stayed so.
    for (let k = Math.max(first, far - 400); k <= far; k++) {
      if (s.free(k)) continue;
      if (s.said[k] || s.told[k] || s.cleared[k]) {
        s.held[k] = 0;
        if (s.said[k]) this.heardRight(k);
        continue;
      }
      // A long leap needs more proof than one word left out: the same few words often come again further on.
      let end = k;
      while (end < far && !s.said[end + 1] && !s.free(end + 1)) end++;
      if (s.beyond(k) >= manner.beyond + Math.min(end - k, manner.leap)) {
        s.held[k] = s.held[k]! + 1;
        if (s.held[k]! < manner.hold) {
          k = end;
          continue;
        }
      } else {
        s.held[k] = 0;
        k = end;
        continue;
      }
      const i = s.firstBeyond(k);
      const replaced = i >= 0 && s.how[i] === REPLACED;
      const at = i >= 0 ? s.time[i]! : this.now;
      // Whoever went back is putting it right: wait until they pass here again.
      if (s.slot[s.n - 1]! <= end) {
        s.held[k] = 0;
        k = end;
        continue;
      }
      // After a pause: not before it is known where the reciter is.
      if (this.begins >= 0 && i >= 0 && s.time[i]! >= this.begins - 10) {
        k = end;
        continue;
      }
      if (end - k >= manner.leap && i >= 0 && this.elsewhere(s.time[i]!)) return;
      // Nobody asked for a passage, and page after page was passed over: that is a move, not words left out.
      if (this.anywhere && end - k >= manner.move && i >= 0) {
        s.since = s.time[i]!;
        const w = s.word(s.slot[i]!);
        this.tell(PLACE, w, quran.opensAyah(w) ? ANEW : ASTRAY, s.time[i]!);
        return;
      }
      const views = [await this.again(k, end, 0)];
      // Where it is not quiet, a third time.
      if (this.noisy()) views.push(await this.again(k, end, 1));
      const reason = replaced ? ANOTHER : SKIPPED;
      for (let q = k; q <= end; q++) {
        if (s.told[q] || s.cleared[q]) continue;
        if (views.some((x) => x && x.there[q - k] && !x.found[q - k])) {
          s.cleared[q] = 1;
          this.tell(SPARED, s.word(q), reason, at);
        } else if (this.murky(at)) {
          s.cleared[q] = 1;
          s.vague[q] = 1;
          this.tell(UNCLEAR, s.word(q), reason, at);
        } else {
          s.told[q] = reason;
          this.tell(SLIP, s.word(q), reason, at);
        }
      }
      k = end;
    }
    // Words said, but not as they are.
    for (let i = Math.max(begun, s.n - 60); i < s.n; i++) {
      const k = s.slot[i]!;
      const f = s.finding[i];
      // Said rightly before, and now otherwise? Then only another word of the Quran counts.
      if (k < first || s.verdict[i]! < 2 || !f || s.told[k] || s.cleared[k] || (s.right[k]! > 0 && !f.word) || s.pending(k)) continue;
      const at = s.time[i]!;
      const next = i + 1 < s.n ? s.slot[i + 1]! : -1;
      // Whoever goes back right after it has noticed: wait for the second time. Said rightly then, it was never a slip to tell.
      if (i + 1 < s.n && next <= k) {
        let j = i + 1;
        while (j < s.n && s.slot[j]! < k) j++;
        if (j === s.n) continue;
        if (s.slot[j] === k) {
          if (s.verdict[j] === 1) {
            s.cleared[k] = 1;
            this.learn(i);
            this.tell(HIMSELF, s.word(k), f.reason, at);
          }
          continue;
        }
      }
      // A letter or a vowel can wait a little: the reciter may put it right unasked.
      if (f.reason >= LETTER_CHANGED && i + 1 < s.n && this.now - s.time[i + 1]! < manner.patience) continue;
      if (this.begins >= 0 && at >= this.begins - 10) continue;
      // A changed word stands between its own neighbours; a lone word that nearly fits is most likely from somewhere else.
      if (!(i + 1 < s.n ? next === k + 1 || (next <= k && k - next < 12) : i > 0 && s.slot[i - 1] === k - 1)) continue;
      let spare = false;
      for (let v = 0; v < manner.views && !spare; v++) {
        const x = await this.again(k, k, v);
        spare = x !== null && x.there[0]! && !agree(f, x.found[0]!);
      }
      if (spare) {
        s.cleared[k] = 1;
        this.learn(i);
        this.tell(SPARED, s.word(k), f.reason, at);
      } else if (this.murky(at)) {
        s.cleared[k] = 1;
        s.vague[k] = 1;
        s.kept[i] = null;
        this.tell(UNCLEAR, s.word(k), f.reason, at);
      } else {
        this.learn(i);
        s.told[k] = f.reason;
        this.tell(SLIP, s.word(k), f.reason, at, f.sound, f.heard, f.as);
      }
    }
  }

  /** How surely the sounds of frames [a, b) were heard, on the whole: 0 is certain, less is not (natural log). */
  private sure(a: number, b: number): number {
    const { ring, now } = this;
    let last = 0;
    let n = 0;
    let sum = 0;
    let most = 0;
    for (let t = Math.max(0, a, now - RING); t < Math.min(b, now); t++) {
      const at = (t % RING) * C;
      const m = top(ring, at);
      if (m !== 0) {
        const p = Math.max(-3, ring[at + m]!);
        if (m !== last) {
          sum += most;
          n++;
          most = p;
        } else most = Math.max(most, p);
      }
      last = m;
    }
    return n === 0 ? 0 : (sum + most) / n;
  }
  /** Was it heard too poorly there to blame anyone? The stretch itself speaks, and twice as much the last 24 seconds. */
  private murky(at: number): boolean {
    return this.manner.murk > 0 && -(this.sure(at - 75, at + 50) + 2 * this.sure(this.now - 1200, this.now)) > this.manner.murk;
  }

  private learn(i: number): void {
    const s = this.s!;
    const h = s.kept[i];
    if (!h) return;
    this.evidence.learn(h, this.edge(i - 1, i, true), this.edge(i + 1, i, false));
    s.kept[i] = null;
  }

  private heardRight(k: number): void {
    const s = this.s!;
    if (!s.told[k] || s.mended[k] || !s.right[k]) return;
    s.mended[k] = 1;
    this.tell(MENDED, s.word(k), s.told[k]!, this.now);
  }

  /** Listen again to the moment of slots [from, to]: which of them are there after all? Null when it cannot be done. */
  private async again(from: number, to: number, view: number): Promise<Again | null> {
    const s = this.s!;
    const { quran, small, manner, now } = this;
    if (!this.second || to - from > 12 || manner.views < 1) return null;
    let a = -1;
    let b = -1;
    for (let i = s.n - 1; i >= 0; i--) {
      const k = s.slot[i]!;
      if (k > to && (b < 0 || i < b)) b = i;
      if (k <= to && k >= from) {
        if (a < 0) a = i;
        b = Math.max(b, i);
      }
      if (k < from) {
        if (a < 0 || i < a) a = i;
        break;
      }
    }
    if (a < 0) a = 0;
    if (b < 0) b = s.n - 1;
    const i0 = Math.max(0, a - 1);
    const i1 = Math.min(s.n - 1, b + 1);
    let f0 = Math.max(0, s.time[i0]! - 4);
    let f1 = i1 + 1 < s.n ? s.time[i1 + 1]! : now;
    if (f1 - f0 > 900) {
      f0 = Math.max(f0, s.time[a]! - 4);
      f1 = Math.min(f1, f0 + 900);
    }
    const lo = Math.min(s.slot[i0]!, from);
    const hi = Math.max(s.slot[i1]!, to);
    if (hi - lo > 40 || f1 - f0 < 10) return null;
    const lp = await this.second(f0, f1, view);
    if (!lp) return null;
    const n = hi - lo + 1;
    small.open(s.words(lo, hi + 1), s.frees(lo, hi + 1), lo, 0, 0);
    for (let i = 1; i < n; i++) small.mayStart(i, 0.5 * i);
    for (let t = 0; t < f1 - f0; t++) small.step(lp, t * C);
    const o: Again = { there: new Array<boolean>(to - from + 1).fill(false), found: new Array<Finding | null>(to - from + 1).fill(null) };
    let end = f1 - f0;
    for (let r = small.look(true); r >= 0; end = small.timeOf(r), r = small.before(r)) {
      const k = small.slotOf(r);
      if (k < from || k > to || o.there[k - from]) continue;
      const x = s.word(k);
      const t = small.timeOf(r);
      const p = small.before(r);
      const early = p >= 0 ? Math.max(0, Math.min(24, t - small.timeOf(p) - 2)) : 0;
      const till = Math.max(t + 1, end);
      const laid = this.lay(lp, x * 4 + small.formOf(r), t, early, till);
      if (!laid) continue;
      o.there[k - from] = true;
      const before = k > lo ? this.edgeOf(s.word(k - 1), GOING, true) : null;
      const after = k < hi ? this.edgeOf(s.word(k + 1), GOING, false) : null;
      o.found[k - from] = this.evidence.weigh(laid.h, said(lp, laid.at, till), before, after, quran.opensAyah(x), manner.evidence - 1);
    }
    return o;
  }

  private silence(): void {
    const s = this.s;
    const { quran, manner } = this;
    if (!s || s.n === 0 || this.lastSound < 0) return;
    const last = s.slot[s.sure()]!;
    const w = s.word(last);
    const quiet = this.now - this.lastSound;
    if (!this.anywhere && last === s.total - 1 && !this.done && quiet >= 50) {
      this.done = true;
      this.tell(DONE, w, 0, this.lastSound);
      return;
    }
    if (this.waitedAt === this.lastSound || this.done || s.off) return;
    if (quiet >= (w < quran.words && quran.endsAyah(w) ? manner.silenceAtEnd : manner.silence) && last + 1 < s.total) {
      this.waitedAt = this.lastSound;
      this.tell(WAITING, s.word(last + 1), 0, this.lastSound);
    }
  }

  private tell(kind: number, word: number, reason: number, at: number, sound = 0, heard = 0, as?: number[]): void {
    this.events.push({ kind, word, reason, at, now: this.now, sound, heard, ...(as ? { as } : {}) });
  }

  // ——— For the page and the record ———

  private stateOf(s: Stretch, q: number): number {
    if (s.told[q]) return s.mended[q] ? WAS_MENDED : s.told[q]! <= ANOTHER && !s.said[q] ? MISSED : WRONG;
    if (s.vague[q]) return VAGUE;
    if (!s.said[q] && !s.cleared[q]) return COMING;
    const known = s.cleared[q] || s.right[q] || s.plain[q] || this.now - s.saidAt[q]! > (s.doubted[q] ? LATER : LATE);
    return known ? SAID : SAID_JUST_NOW;
  }

  private recitedOn(s: Stretch): Recited {
    const begun = this.anywhere ? s.begun() : 0;
    const first = s.first(begun);
    const from = first < 0 ? s.total : first;
    const to = s.far[s.n - 1]! + 1;
    const slots: number[] = [];
    for (let q = from; q < to; q++) if (!s.free(q)) slots.push(q);
    return {
      words: Int32Array.from(slots, (q) => s.word(q)),
      at: Int32Array.from(slots, (q) => s.saidAt[q]!),
      state: Uint8Array.from(slots, (q) => (this.stateOf(s, q) === SAID_JUST_NOW ? SAID : this.stateOf(s, q))),
      walk: s.walk(begun),
    };
  }

  /** Everything recited in this sitting, stretch by stretch. */
  recited(): Recited[] {
    const s = this.s;
    return s && s.n > 0 ? [...this.past, this.recitedOn(s)] : [...this.past];
  }

  /** The places it could be, while the same words stand in several: the middle word of each, the likeliest first, four at most. */
  private maybe(): number[] {
    const { found } = this;
    if (!this.anywhere || this.s || this.searched < 12 || found.length < 2 || found[0]!.cost > 0.3) return [];
    const near = found.filter((p) => p.cost < found[0]!.cost + 0.12);
    return near.length < 2 ? [] : near.slice(0, 4).map((p) => (p.from + p.to) >> 1);
  }

  /** `more` are words that are not settled yet, the last one first; `plain` those that were heard plainly. */
  private show(more: number[], plain: number[]): void {
    const s = this.s;
    const v: View = { words: new Int32Array(0), state: new Uint8Array(0), now: this.now, last: -1, from: -1, placed: s !== null, maybe: this.maybe(), off: s !== null && s.off, noisy: this.noisyNow, quiet: this.lastSound < 0 ? 0 : this.now - this.lastSound, talk: this.sounds - (s && s.n > 0 ? s.sounds[Math.max(0, s.n - 3)]! : 0) };
    if (s && s.n > 0) {
      const begun = s.first(this.anywhere ? s.begun() : 0);
      const first = begun < 0 ? s.slot[0]! : begun;
      const far = s.far[s.n - 1]!;
      // A lone word somewhere else may be a stammer, or another voice: the page goes there with the second one.
      const at = s.sure();
      const here = more.length && at === s.n - 1 ? more[0]! : s.slot[at]!;
      const lo = Math.max(first, here - 240);
      const hi = Math.min(s.total, Math.max(Math.min(far, here + 240), ...more) + 60);
      v.words = s.words(lo, hi);
      v.state = new Uint8Array(hi - lo);
      for (let q = lo; q < hi; q++) v.state[q - lo] = this.stateOf(s, q);
      for (const q of more) if (q >= lo && q < hi && v.state[q - lo] === COMING) v.state[q - lo] = SAID_JUST_NOW;
      for (const q of plain) if (q >= lo && q < hi && v.state[q - lo] === SAID_JUST_NOW) v.state[q - lo] = SAID;
      v.last = here - lo;
      let opens = begun;
      while (opens >= 0 && opens < s.total && s.free(opens)) opens++;
      if (opens >= 0 && opens < s.total) v.from = s.word(opens);
    } else if (s) {
      const n = Math.min(s.total - OPENING, 60);
      v.words = s.words(OPENING, OPENING + n);
      v.state = new Uint8Array(n);
    }
    this.view = v;
  }

  /** Every event so far, taken out. */
  drain(): EarEvent[] {
    const l = this.events;
    this.events = [];
    return l;
  }
}
