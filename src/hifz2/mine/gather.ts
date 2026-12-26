/**
 * After a sitting: what of it goes into «مصحفي بصوتي». Its sound is held until its record is closed; the pages that are
 * better than what was there, or new, are cut out of it, made small, and kept, one page after the other. For whoever has
 * not begun a mushaf in their voice nothing is kept: the record offers to begin with this very page.
 */
import type { Recited } from "../ear/listener";
import type { Mark, SittingRecord } from "../record";
import type { Quran } from "../words";
import { arrange, ayahsLeft, isWhole, stays, type Take } from "./best";
import { cutOf, join, pieces, vagueIn, type Cut, type Piece } from "./cut";
import { pack } from "./pack";
import { change, deleteAll, getTakesOf } from "./store";
import { RATE, type Tape } from "./tape";

/** What a sitting left, as long as its record is open. */
export type Heard = { at: number; recited: Recited[]; tape: Tape; /** The record's marks as they were at first. */ marks: Mark[] };

/** What became of a page. */
export type Gained = {
  page: number;
  /** It is there for the first time, wholly or in part; more of it is there now; better than it was; the person wanted this one; or what was there is better. */
  how: "new" | "more" | "better" | "chosen" | "had";
  /** So many of its ayahs are still to be said. */
  left: number;
  /** Something of this sitting could take the place of what is there, if the person wants it. */
  other: boolean;
};

export type Gathering = { at: number; working: boolean; pages: Gained[]; full: boolean };

let held: Heard | null = null;
/** A record that was closed while its pages were still being kept: the sound goes after that. */
let closed = false;
let now: Gathering | null = null;
let queue: Promise<unknown> = Promise.resolve();
/** Goes up when all of it is deleted: what is still being kept then comes to nothing. */
let turn = 0;
const listeners = new Set<() => void>();

const put = (g: Gathering | null) => {
  now = g;
  listeners.forEach((f) => f());
};
export const watchGathering = (f: () => void): (() => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const gathering = (at: number): Gathering | null => (now?.at === at ? now : null);

/** A sitting has ended. The one before it goes, when its pages are kept. */
export function hold(h: Heard): void {
  const before = held;
  held = h;
  closed = false;
  if (before && before.at !== h.at) void queue.finally(() => before.tape.drop());
}
export const isHeld = (at: number): boolean => held?.at === at;
export const heldOf = (at: number): Heard | null => (held?.at === at ? held : null);
/** Its record is open: the sound stays. */
export function stay(at: number): void {
  if (held?.at === at) closed = false;
}
/** Its record was closed. */
export function letGo(at: number): void {
  if (held?.at !== at) return;
  closed = true;
  void queue.finally(() => {
    if (!closed || held?.at !== at) return;
    held.tape.drop();
    held = null;
  });
}

/** Another sitting begins: whichever way the last one was left, its record is closed. */
export const letGoOfLast = (): void => void (held && letGo(held.at));

type Ready = { piece: Piece; cut: Cut; take: Omit<Take, "id"> };

/** In so many strokes a page's voice is drawn. */
export const STROKES = 48;
function shapeOf(cut: Cut, loud: Float32Array): Uint8Array {
  const all = cut.parts.flatMap(([a, b]) => Array.from(loud.subarray(a, b)));
  return Uint8Array.from({ length: STROKES }, (_, i) => {
    const part = all.slice(Math.floor((i * all.length) / STROKES), Math.max(Math.floor((i * all.length) / STROKES) + 1, Math.floor(((i + 1) * all.length) / STROKES)));
    const mean = part.reduce((n, x) => n + x, 0) / Math.max(1, part.length);
    return Math.round(255 * Math.max(0, Math.min(1, (mean - cut.room) / Math.max(6, cut.voice + 3 - cut.room))));
  });
}

/** What a sitting has for the mushaf in one's own voice, by page. */
export async function found(quran: Pick<Quran, "q" | "pages">, h: Heard, marks: Mark[]): Promise<Map<number, Ready[]>> {
  const loud = await h.tape.levels();
  const out = new Map<number, Ready[]>();
  for (const piece of pieces(quran.q, quran.pages, h.recited, marks, loud, h.marks)) {
    const cut = cutOf(piece, loud);
    const take: Omit<Take, "id"> = {
      page: piece.page,
      from: piece.from,
      to: piece.to,
      at: h.at,
      frames: cut.parts.reduce((n, [a, b]) => n + b - a, 0),
      size: 0,
      word: cut.word,
      start: cut.at,
      dear: piece.dear,
      helps: piece.helps,
      clear: Math.round(cut.voice - cut.room),
      vague: vagueIn(h.recited, piece.from, piece.to),
      shape: shapeOf(cut, loud),
    };
    out.set(piece.page, [...(out.get(piece.page) ?? []), { piece, cut, take }]);
  }
  return out;
}

/** The sound of one piece. */
export async function soundFor(h: Heard, cut: Cut): Promise<Float32Array | null> {
  const parts: Int16Array[] = [];
  for (const [a, b] of cut.parts) {
    const x = await h.tape.read(a, b);
    if (!x) return null;
    parts.push(x);
  }
  return join(cut, parts);
}

const bounds = (quran: Pick<Quran, "pages">, page: number): [number, number] => [quran.pages[page - 1]!, quran.pages[page]!];

/** One page: the best of what was there and what came. `choose`: the person wants this sitting's. Null when everything was deleted meanwhile. */
async function gatherPage(quran: Pick<Quran, "q" | "pages">, h: Heard, page: number, came: Ready[], choose: boolean): Promise<Gained | null> {
  const { q } = quran;
  const [from, to] = bounds(quran, page);
  const mine = turn;
  const had = await getTakesOf(page);
  const before = arrange(q, from, to, had);
  // A page that was kept before the app was closed comes again: what is there already is not kept twice.
  const known = (t: Take) => had.some((x) => x.at === t.at && x.from === t.from && x.to === t.to);
  let fresh = came.map(({ take }, i): Take => ({ ...take, id: -1 - i, ...(choose ? { chosen: true } : {}) })).filter((t) => choose || !known(t));
  const sounds = new Map<number, Awaited<ReturnType<typeof pack>>>();
  let after = arrange(q, from, to, [...had, ...fresh]);
  for (;;) {
    const gone = new Set<number>();
    for (const { take: t } of after) {
      if (t.id >= 0 || sounds.has(t.id) || gone.has(t.id)) continue;
      const pcm = await soundFor(h, came[-1 - t.id]!.cut);
      if (pcm) sounds.set(t.id, await pack(pcm, RATE));
      // The sound of so long ago is not in memory any more: the page is made up without it.
      else gone.add(t.id);
    }
    if (!gone.size) break;
    fresh = fresh.filter((t) => !gone.has(t.id));
    after = arrange(q, from, to, [...had, ...fresh]);
  }
  if (mine !== turn) return null;
  const used = new Set(after.map((p) => p.take.id));
  const come = fresh.filter((t) => used.has(t.id)).map(({ id, ...t }) => ({ take: { ...t, size: sounds.get(id)!.bytes.length }, sound: sounds.get(id)! }));
  const got = come.length > 0;
  if (got) await change(come, had.filter((t) => !used.has(t.id) && (choose ? t.sheikh === undefined : !stays(t))).map((t) => t.id));
  return {
    page,
    how: !got ? "had" : choose ? "chosen" : !before.length ? "new" : isWhole(from, to, before) || ayahsLeft(q, from, to, after) === ayahsLeft(q, from, to, before) ? "better" : "more",
    left: ayahsLeft(q, from, to, got ? after : before),
    other: !got && came.length > 0 && !came.every((x) => known({ ...x.take, id: 0 })),
  };
}

/** The phone has no room left: said by the storage itself, or by what ended because of it. */
const isFull = (error: unknown): boolean => [error, (error as { inner?: unknown } | null)?.inner].some((e) => (e as { name?: string } | null | undefined)?.name === "QuotaExceededError");

/** What this sitting has goes into the mushaf, page by page. */
export function gather(quran: Pick<Quran, "q" | "pages">, r: Pick<SittingRecord, "at" | "marks">, h: Heard | null = held, only?: number): Promise<Gathering | null> {
  if (!h || h.at !== r.at) return Promise.resolve(null);
  const mine = turn;
  const run = queue.then(async () => {
    const had = only !== undefined ? (gathering(r.at)?.pages ?? []) : [];
    let g: Gathering = { at: r.at, working: true, pages: had, full: false };
    put(g);
    try {
      const pages = await found(quran, h, r.marks);
      for (const [page, came] of [...pages].sort((a, b) => a[0] - b[0])) {
        if (only !== undefined && page !== only) continue;
        const gained = mine === turn ? await gatherPage(quran, h, page, came, only !== undefined) : null;
        if (!gained) break;
        g = { ...g, pages: [...g.pages.filter((x) => x.page !== page), gained].sort((a, b) => a.page - b.page) };
        put(g);
      }
      g = { ...g, working: false };
    } catch (error) {
      g = { ...g, working: false, full: isFull(error) };
    }
    put(g);
    return g;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** All of their voice goes, and what is being kept at this moment with it: nothing comes after. */
export async function forget(): Promise<void> {
  turn += 1;
  await queue;
  await deleteAll();
  put(null);
}
