/** What to recite, as the address carries it: `?s=67&from=1&to=30`, a page `?page=562`, some ayahs `?ayahs=2:255,3:8`, or word by word `?r=1200-1216.3400-3409` for places to recite again. */
import type { QuranSounds } from "./ear/quran";
import type { Way } from "./settings";

export type Target = {
  way: "front" | "silent";
  ranges: Array<[number, number]> | null;
  /** Places to recite again, and not a passage from its beginning. */
  again: boolean;
};

const whole = (v: string | null): number | null => (v && /^\d{1,5}$/.test(v) ? Number(v) : null);

export function readTarget(q: QuranSounds, pages: Int32Array, params: URLSearchParams): Target {
  const way = params.get("way") === "silent" ? "silent" : "front";
  const ranges = readRanges(q, pages, params);
  // Reciting in the mind has no voice to be found by: it needs a passage.
  return { way: way === "silent" && !ranges ? "front" : way, ranges, again: ranges !== null && params.has("r") };
}

/** Where this way of reciting has its page, for what is in the address: `s=67&from=1&to=30`, `page=562`, `r=1200-1216`, or nothing. */
export const reciteAddress = (way: Way, what = ""): string =>
  `/quran/hifz/${way === "pocket" ? "pocket?go=1" : `recite?way=${way}`}${what && `&${what}`}`;

export function readRanges(q: QuranSounds, pages: Int32Array, params: URLSearchParams): Array<[number, number]> | null {
  const list = params.get("r");
  if (list) {
    const ranges: Array<[number, number]> = [];
    for (const part of list.split(".")) {
      const [from, to] = part.split("-").map((x) => whole(x)) as [number | null, number | null];
      // They are recited in the order given: a wird may go on from the end of the mushaf to its beginning.
      if (from === null || to === null || from >= to || to > q.words || ranges.some(([a, b]) => from < b && to > a)) return null;
      ranges.push([from, to]);
    }
    return ranges.length ? ranges : null;
  }
  const page = whole(params.get("page"));
  if (page && page >= 1 && page <= 604) return [[pages[page - 1]!, pages[page]!]];
  const ayahs = params.get("ayahs");
  if (ayahs) {
    const ranges = new Map<string, [number, number]>();
    for (const part of ayahs.split(",").slice(0, 60)) {
      const [s, a] = part.split(":").map((x) => whole(x)) as [number | null, number | null | undefined];
      if (s && a && s <= 114 && a <= q.surahAt[s]! - q.surahAt[s - 1]!) ranges.set(`${s}:${a}`, [q.first(s, a), q.after(s, a)]);
    }
    return ranges.size ? [...ranges.values()] : null;
  }
  const s = whole(params.get("s"));
  if (!s || s < 1 || s > 114) return null;
  const count = q.surahAt[s]! - q.surahAt[s - 1]!;
  const from = Math.min(count, Math.max(1, whole(params.get("from")) ?? 1));
  const to = Math.min(count, Math.max(from, whole(params.get("to")) ?? count));
  return [[q.first(s, from), q.after(s, to)]];
}

/** A lesson of these ayahs, [from, to) by their place in the mushaf: one the person chose. Without them it is the day's own. */
export const lessonAddress = (span?: [number, number]): string => `/quran/hifz/lesson${span ? `?a=${span.join("-")}` : ""}`;
export function readLesson(params: URLSearchParams): [number, number] | null {
  const [from, to] = (params.get("a") ?? "").split("-").map((x) => whole(x)) as [number | null, number | null | undefined];
  return from !== null && typeof to === "number" && from < to && to <= 6236 ? [from, to] : null;
}

export const againAddress = (ranges: Array<[number, number]>, way: Way): string => reciteAddress(way, `r=${ranges.map((r) => r.join("-")).join(".")}`);
