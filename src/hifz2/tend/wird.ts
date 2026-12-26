/**
 * The day's wird, from the minutes a person gives and what they hold:
 *
 *   القريب   what was learned in the last ten days, every day;
 *   الدورة   all the rest, in a cycle of 7 to 30 days: nothing waits longer than that;
 *   الضعيف   up to a fifth of the time for places that slipped, before their turn;
 *   الدرس    what is left of the time goes to something new.
 *
 * The cycle walks through the mushaf, a share a day (all that is held ÷ the days of the
 * cycle), and begins where it stopped. Every ayah has a day by which it must come again:
 * the walk leaves its way only when one of them would be late, as when something was recited
 * outside the plan and is passed over. After missed days the round is longer by as many
 * days: nothing piles up.
 *
 * When time runs short the new is lightened first, never the review.
 */
import type { Q2Meta } from "@/quran2/data/meta";
import type { QuranSounds } from "../ear/quran";
import type { Held } from "./held";

/** How long a lesson stays «قريب» (days). */
export const NEAR_DAYS = 10;
export const LEAST_CYCLE = 7;
export const MOST_CYCLE = 30;
/** Two minutes a page, until the person's own pace is known: seconds a word (a page has 128). */
export const USUAL_PACE = 120 / 128;
/** Words on a page, on the whole. */
export const PAGE = 128;
/** Learning a word takes as long as reciting it fifteen times: half an hour a page. (Measured on whole lessons with real learners: 14 seconds a word, in short ayahs and in long ones.) */
export const LEARNING = 15;
const WEAK_SHARE = 0.2;
const NEAR_SHARE = 0.5;
/** Time kept for the weak places when the cycle's length is chosen, so that it does not change with them from day to day. */
const WEAK_ROOM = 0.1;
/** Finding a weak place and being led into it (seconds). */
const LEAD = 5;
/** The cycle gets shorter only when it can by two days or more, and not twice within a week. */
const SETTLED = 7;

/** How much new a day: nothing now, five ayahs, half a page, a page. */
export type Fresh = "none" | "five" | "half" | "page";
export type Wish = {
  minutes: number;
  /** Days, or null for the shortest that fits the minutes. */
  cycle: number | null;
  fresh: Fresh;
  /** Where the new comes from: the beginning of the mushaf, or its end, surah by surah. */
  order: "front" | "back";
};

/** The mushaf's shape, ayah by ayah. */
export type Shape = {
  ayahs: number;
  words: (id: number) => number;
  /** How much of a printed page it fills: a person counts pages, and those of the last juz have few words. */
  page: (id: number) => number;
  /** How good a place its end is to stop at: 3 a surah ends, 2 a quarter of a hizb, 1 a page, 0 none. */
  end: (id: number) => number;
  /** Does a rukuʿ end with it? The mushaf's own passages, each made for one rakʿah. */
  ruku: (id: number) => boolean;
  /** The first ayah of each surah, and after the last. */
  surahAt: ArrayLike<number>;
};

export function shapeOf(q: QuranSounds, meta: Q2Meta): Shape {
  const ayahs = q.ayahAt.length - 1;
  const words = (id: number) => q.ayahAt[id + 1]! - q.ayahAt[id]!;
  const end = new Uint8Array(ayahs);
  const mark = (s: number, a: number, how: number) => {
    const id = q.surahAt[s - 1]! + a - 1;
    if (id > 0) end[id - 1] = Math.max(end[id - 1]!, how);
  };
  for (const [s, a] of meta.pages) mark(s, a, 1);
  for (const [s, a] of meta.hizbQuarters) mark(s, a, 2);
  for (let s = 1; s <= 114; s++) end[q.surahAt[s]! - 1] = 3;
  const rukus = new Set(meta.rukus.map(([s, a]) => q.surahAt[s - 1]! + a - 2).concat(ayahs - 1));
  const page = new Float32Array(ayahs);
  meta.pages.forEach(([s, a], i) => {
    const from = q.surahAt[s - 1]! + a - 1;
    const next = meta.pages[i + 1];
    const to = next ? q.surahAt[next[0] - 1]! + next[1] - 1 : ayahs;
    for (let id = from; id < to; id++) page[id] = words(id) / (q.ayahAt[to]! - q.ayahAt[from]!);
  });
  return { ayahs, words, page: (id) => page[id]!, end: (id) => end[id]!, ruku: (id) => rukus.has(id), surahAt: q.surahAt };
}

/** Ayahs [from, to), by their place in the mushaf. */
export type Span = [number, number];
/** A place that slipped, by its words [from, to), in this ayah; the likelier it is to slip again, the sooner it comes. */
export type Place = { ayah: number; words: Span; likely: number };

export type Wird = {
  near: Span[];
  cycle: Span[];
  weak: Place[];
  fresh: Span | null;
  /** Seconds each of them takes. */
  time: { near: number; cycle: number; weak: number; fresh: number };
  /** The cycle's length, since which day it is so, and how long this round takes, honestly. */
  days: number;
  since: number;
  round: number;
  /** The new was made less than asked for, or left out, to keep the review. */
  lightened: boolean;
  /** The minutes do not carry even this cycle: how many would, and the cycle they do carry. */
  over: { minutes: number; days: number } | null;
  /** In Ramadan, when `cycle` is the night's part of the ʿarda: which night. */
  night?: number;
};

export type Given = {
  shape: Shape;
  held: Held[];
  /** Places that slipped and are due (places.ts), the likeliest to slip first. */
  weak: Place[];
  /** Today and the day of a moment, as day numbers. */
  today: number;
  dayOf: (ms: number) => number;
  /** Seconds a word. */
  pace: number;
  wish: Wish;
  /** The cycle in force. */
  was: { days: number; since: number } | null;
  /** A night of the ʿarda takes the cycle's place: its part, which night it is, and in how many nights all of it comes round. */
  night?: { spans: Span[]; number: number; days: number } | null;
};

type Waiting = {
  id: number;
  words: number;
  /** Days since it was last recited. */
  age: number;
  /** The same, for the order: what was told today and not recited comes before what was recited today. */
  rank: number;
  /** A lesson that comes into the cycle for the first time. */
  joining: boolean;
};

/**
 * How long this round takes at `rate` words a day: the cycle, or longer when days were
 * missed. `queue` has what has waited longest first.
 */
function roundOf(queue: Waiting[], rate: number, days: number): number {
  let reach = 0;
  let most = days;
  for (const x of queue) {
    reach += x.words;
    most = Math.max(most, x.age + reach / rate - 1);
  }
  return Math.ceil(most - 1e-6);
}

/** The ayahs of some stretches, one by one. */
export const listed = (list: Span[]): number[] => list.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i));

/**
 * How many more ayahs to take, so as to end at a better place: a surah's end, a quarter's, a
 * page's. `next` are the ayahs that follow, one after the other; `last` is the one taken last.
 */
export function goOn(shape: Shape, last: number, next: number[], room: number): number {
  let best = 0;
  let bestScore = shape.end(last);
  let extra = 0;
  for (let i = 0; i < next.length && next[i] === last + 1 + i; i++) {
    extra += shape.words(next[i]!);
    if (extra > PAGE || extra > room) break;
    const score = shape.end(next[i]!) - (1.4 * extra) / PAGE;
    if (score > bestScore) {
      best = i + 1;
      bestScore = score;
    }
  }
  return best;
}

/** Something recited outside the plan is passed over when it was recited this many days later than its neighbours. */
const TOO_SOON = 3;

/**
 * Today's part of the cycle. The walk goes on from where it stopped until it has a day's
 * share; then what would be late tomorrow, or later, is added, and at the end it goes on
 * to a better place to stop (a surah's end, a quarter's, a page's) when one is near.
 */
function walk(queue: Waiting[], rate: number, round: number, room: number, shape: Shape): Waiting[] {
  if (!queue.length) return [];
  const way = [...queue].sort((a, b) => a.id - b.id);
  const oldest = queue[0]!.age;
  const first = queue[0]!.rank;
  // Where it stopped: the longest waiting stretch, the one after what was recited last.
  let start = 0;
  let before = Infinity;
  for (let i = 0; i < way.length; i++) {
    const prev = way[i - 1];
    if (way[i]!.rank !== first || prev?.rank === first) continue;
    const rank = prev ? prev.rank : 1e6;
    if (rank < before) {
      before = rank;
      start = i;
    }
  }
  const taken = new Set<Waiting>();
  let words = 0;
  const take = (x: Waiting) => {
    if (taken.has(x)) return;
    taken.add(x);
    words += x.words;
  };
  for (const x of queue) {
    if (round - x.age > 0) break;
    take(x);
  }
  let end = -1;
  for (let k = 0, passed = 0; k < way.length && words < rate - 1e-6; k++) {
    const x = way[(start + k) % way.length]!;
    // How long it would have waited, had it been recited in its place on the last round.
    if (!taken.has(x) && !x.joining && oldest - passed / rate - x.age > TOO_SOON) continue;
    passed += x.words;
    take(x);
    end = (start + k) % way.length;
  }
  // What would be late: the ayahs that wait longest go first.
  for (let again = true; again; ) {
    again = false;
    let reach = 0;
    let owed = 0;
    for (const x of queue) {
      if (taken.has(x)) continue;
      reach += x.words;
      owed = Math.max(owed, reach - (round - x.age) * rate);
    }
    if (owed > 1e-6) {
      for (const x of queue) {
        if (owed <= 1e-6) break;
        if (taken.has(x)) continue;
        owed -= x.words;
        take(x);
        again = true;
      }
    }
  }
  if (end < 0) return [...taken];
  const more = way.slice(end + 1);
  const stop = more.findIndex((x) => taken.has(x) || (!x.joining && oldest - words / rate - x.age > TOO_SOON));
  const open = stop < 0 ? more : more.slice(0, stop);
  open.slice(0, goOn(shape, way[end]!.id, open.map((x) => x.id), room - words)).forEach(take);
  return [...taken];
}

/** As they are recited: from where the walk goes on, to the end, and then from the beginning. */
function inOrder(part: Waiting[]): number[] {
  const oldest = Math.max(...part.map((x) => x.rank), 0);
  const ids = part.map((x) => x.id).sort((a, b) => a - b);
  const rank = new Map(part.map((x) => [x.id, x.rank]));
  let from = 0;
  let most = 0;
  // It begins at the longest stretch of those that wait longest.
  for (let i = 0; i < ids.length; ) {
    let j = i;
    while (j < ids.length && ids[j]! - ids[i]! === j - i) j++;
    let n = 0;
    for (let k = i; k < j; k++) if (rank.get(ids[k]!)! >= oldest) n++;
    if (n > most) {
      most = n;
      from = i;
    }
    i = j;
  }
  return [...ids.slice(from), ...ids.slice(0, from)];
}

/** Ayahs one after the other, as stretches. */
export function spans(ids: number[]): Span[] {
  const out: Span[] = [];
  for (const id of ids) {
    const last = out[out.length - 1];
    if (last && last[1] === id) last[1] = id + 1;
    else out.push([id, id + 1]);
  }
  return out;
}

/** The surahs in the order in which the new is learned. */
const surahs = (order: Wish["order"]) => Array.from({ length: 114 }, (_, i) => (order === "front" ? i : 113 - i));

export const MOST_WORDS: Record<Fresh, number> = { none: 0, five: 64, half: 64, page: PAGE };
const MOST_AYAHS: Record<Fresh, number> = { none: 0, five: 5, half: 12, page: 40 };
/** A day's lesson on the whole: the cycle's length goes by this, so that it does not follow each lesson's own size. */
const USUAL_WORDS: Record<Fresh, number> = { none: 0, five: 45, half: 58, page: 118 };

/**
 * The next lesson: the first ayahs not held yet, each surah from its beginning, inside one
 * surah. A surah that would be left with an ayah or two is finished with it.
 */
export function lesson(shape: Shape, held: (id: number) => boolean, order: Wish["order"], fresh: Fresh, room = Infinity): Span | null {
  if (fresh === "none") return null;
  const most = Math.min(MOST_WORDS[fresh], room);
  for (const s of surahs(order)) {
    const end = shape.surahAt[s + 1]!;
    let from = shape.surahAt[s]!;
    while (from < end && held(from)) from++;
    if (from === end) continue;
    let to = from;
    let words = 0;
    while (to < end && !held(to) && to - from < MOST_AYAHS[fresh] && (to === from || words + shape.words(to) <= most)) words += shape.words(to++);
    const rest = to < end && end - to <= 2 ? Array.from({ length: end - to }, (_, i) => shape.words(to + i)).reduce((a, b) => a + b, 0) : Infinity;
    return [from, words + rest <= most ? end : to];
  }
  return null;
}

const wordsIn = (shape: Shape, s: Span | null): number => {
  let n = 0;
  if (s) for (let id = s[0]; id < s[1]; id++) n += shape.words(id);
  return n;
};
/** A lesson of one long ayah takes several days: a day's part of it is counted. */
export const lessonTime = (shape: Shape, s: Span | null, fresh: Fresh, pace: number): number => Math.min(wordsIn(shape, s), MOST_WORDS[fresh]) * pace * LEARNING;

export function plan(g: Given): Wird {
  const { shape, wish, today, dayOf, pace } = g;
  const all = Math.max(1, wish.minutes) * 60;

  // What is near, the latest first; if it is more than half of the time, the older ones join the cycle.
  const given = new Set(listed(g.night?.spans ?? []));
  const lessons = g.held.filter((h) => h.learned && !given.has(h.id) && today - dayOf(h.learned) < NEAR_DAYS).sort((a, b) => b.learned! - a.learned! || a.id - b.id);
  const near = new Set<number>();
  let nearTime = 0;
  for (const h of lessons) {
    const t = shape.words(h.id) * pace;
    if (nearTime + t > all * NEAR_SHARE) break;
    nearTime += t;
    near.add(h.id);
  }

  const queue: Waiting[] = g.held
    .filter((h) => !near.has(h.id))
    .map((h) => ({ h, age: Math.max(0, today - dayOf(h.read || h.since)) }))
    .map(({ h, age }) => ({
      id: h.id,
      words: shape.words(h.id),
      age,
      rank: age + (h.read ? 0 : 0.5),
      // Until the walk has taken it once: it was last recited while it was near.
      joining: Boolean(h.learned) && dayOf(h.read || h.since) - dayOf(h.learned!) < NEAR_DAYS,
    }))
    .sort((a, b) => b.rank - a.rank || a.id - b.id);
  const total = queue.reduce((n, x) => n + x.words, 0);
  // Lessons come into the walk every day, before their own time: room is kept for them.
  const joining = [...near].reduce((n, id) => n + shape.words(id), 0) / NEAR_DAYS;
  const rateFor = (days: number) => total / days + (total ? joining : 0);
  const cost = (days: number) => rateFor(days) * pace;

  // The lesson asked for, and the time that review leaves.
  const known = new Set(g.held.map((h) => h.id));
  const holds = (id: number) => known.has(id);
  const asked = lesson(shape, holds, wish.order, wish.fresh);
  const askedTime = lessonTime(shape, asked, wish.fresh, pace);
  if (g.night) return ofNight(g, g.night, all, near, nearTime, asked, holds);
  const free = all - nearTime - all * WEAK_ROOM;
  const shortest = (time: number, least = LEAST_CYCLE, most = MOST_CYCLE): number => {
    if (cost(least) <= time) return least;
    const room = time / pace - (total ? joining : 0);
    const days = room > 0 ? Math.ceil(total / room - 1e-9) : Infinity;
    return days <= most ? days : 0;
  };

  let days: number;
  let since = g.was?.since ?? today;
  let over: Wird["over"] = null;
  if (wish.cycle) days = wish.cycle;
  else {
    const fits = shortest(free - (asked ? USUAL_WORDS[wish.fresh] * pace * LEARNING : 0)) || MOST_CYCLE;
    const was = g.was?.days ?? 0;
    // The promise is kept as it is while it fits; it is made longer when it must be, and shorter when that is worth it.
    const holdsOn = was >= LEAST_CYCLE && was <= MOST_CYCLE && fits <= was && (was - fits < 2 || today - since < SETTLED);
    days = holdsOn ? was : fits;
  }
  if (cost(days) > free) {
    // Even without anything new. The weak places give way too, and then it is said openly.
    const time = all - nearTime;
    if (cost(days) > time) {
      over = { minutes: Math.ceil((nearTime + cost(days)) / 60 / 0.95), days: Math.ceil(total / Math.max(1, time / pace - joining)) };
      days = over.days;
    }
  }
  if (days !== g.was?.days) since = today;

  const rate = rateFor(days);
  const round = total ? roundOf(queue, rate, days) : days;
  const left = Math.max(0, all - nearTime - cost(days) - (cost(days) > free ? 0 : all * WEAK_ROOM));
  const roomForNew = left / (pace * LEARNING);
  const fresh = !asked || over ? null : askedTime <= left + 1e-6 ? asked : roomForNew >= 12 ? lesson(shape, holds, wish.order, wish.fresh, roomForNew) : null;
  const freshTime = Math.min(lessonTime(shape, fresh, wish.fresh, pace), Math.max(left, 0));

  // The weak places: those that are not in today's review anyway.
  const least = total ? walk(queue, rate, round, 0, shape) : [];
  const inCycle = new Set(least.map((x) => x.id));
  const leastTime = least.reduce((n, x) => n + x.words, 0) * pace;
  const { weak, time: weakTime } = weakest(g, Math.min(all * WEAK_SHARE, all - nearTime - leastTime - freshTime), (id) => inCycle.has(id) || near.has(id));
  const today_ = total ? walk(queue, rate, round, (all - nearTime - weakTime - freshTime) / pace, shape) : [];
  const again = new Set(today_.map((x) => x.id));
  const stay = weak.filter((p) => !again.has(p.ayah));

  return {
    near: spans([...near].sort((a, b) => a - b)),
    cycle: spans(inOrder(today_)),
    weak: stay,
    fresh,
    time: {
      near: nearTime,
      cycle: today_.reduce((n, x) => n + x.words, 0) * pace,
      weak: stay.reduce((n, p) => n + (p.words[1] - p.words[0]) * pace + LEAD, 0),
      fresh: freshTime,
    },
    days,
    since,
    round,
    lightened: Boolean(asked) && wordsIn(shape, fresh) < 0.7 * Math.min(wordsIn(shape, asked), MOST_WORDS[wish.fresh]),
    over,
  };
}

/** The weak places that fit into this much time, the likeliest to slip first; not those that come today anyway. */
function weakest(g: Given, room: number, comes: (ayah: number) => boolean): { weak: Place[]; time: number } {
  const weak: Place[] = [];
  let time = 0;
  for (const p of g.weak) {
    if (comes(p.ayah)) continue;
    const t = (p.words[1] - p.words[0]) * g.pace + LEAD;
    if (time + t > room) continue;
    time += t;
    weak.push(p);
  }
  return { weak, time };
}

/** A day of Ramadan: the night's part of the ʿarda is given (ramadan/arda.ts), and the rest is shared as on any day. */
function ofNight(g: Given, night: NonNullable<Given["night"]>, all: number, near: Set<number>, nearTime: number, asked: Span | null, holds: (id: number) => boolean): Wird {
  const { shape, wish, pace, today } = g;
  const time = night.spans.reduce((n, s) => n + wordsIn(shape, s), 0) * pace;
  const over = nearTime + time > all + 60 ? { minutes: Math.ceil((nearTime + time) / 60), days: night.days } : null;
  const left = Math.max(0, all - nearTime - time - (over ? 0 : all * WEAK_ROOM));
  const room = left / (pace * LEARNING);
  const fresh = !asked || over ? null : lessonTime(shape, asked, wish.fresh, pace) <= left + 1e-6 ? asked : room >= 12 ? lesson(shape, holds, wish.order, wish.fresh, room) : null;
  const freshTime = Math.min(lessonTime(shape, fresh, wish.fresh, pace), left);
  const comes = new Set([...listed(night.spans), ...near]);
  const { weak, time: weakTime } = weakest(g, Math.min(all * WEAK_SHARE, all - nearTime - time - freshTime), (id) => comes.has(id));
  return {
    near: spans([...near].sort((a, b) => a - b)),
    cycle: night.spans,
    weak,
    fresh,
    time: { near: nearTime, cycle: time, weak: weakTime, fresh: freshTime },
    days: night.days,
    since: today,
    round: night.days,
    lightened: Boolean(asked) && wordsIn(shape, fresh) < 0.7 * Math.min(wordsIn(shape, asked), MOST_WORDS[wish.fresh]),
    over,
    night: night.number,
  };
}
