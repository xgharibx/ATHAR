/** The ayahs a passage's address stands for: some ayahs, a page, or from one ayah of a surah to another. */
import { pageRange, refFromIndex, type Q2Meta } from "../data/meta";

/** «2:255,3:8» → the ayahs, those that exist only, without repeats. */
export function parseAyahList(value: string | null, meta: Q2Meta): Array<{ s: number; a: number }> {
  if (!value) return [];
  const seen = new Set<string>();
  const out: Array<{ s: number; a: number }> = [];
  for (const part of value.split(",")) {
    const m = /^(\d{1,3}):(\d{1,3})$/.exec(part.trim());
    if (!m) continue;
    const s = Number(m[1]);
    const a = Number(m[2]);
    if (s < 1 || s > 114 || a < 1 || a > meta.surahs[s - 1]!.ayahs || seen.has(`${s}:${a}`)) continue;
    seen.add(`${s}:${a}`);
    out.push({ s, a });
    if (out.length >= 60) break;
  }
  return out;
}

/** The ayahs a recitation covered («s:a»), read from its address; null if it cannot be told. */
export function coveredAyahs(target: string, meta: Q2Meta): string[] | null {
  const q = target.indexOf("?");
  if (q < 0) return null;
  const params = new URLSearchParams(target.slice(q + 1));
  const list = params.get("ayahs");
  if (list) return parseAyahList(list, meta).map((x) => `${x.s}:${x.a}`);
  const page = Number(params.get("page"));
  if (page >= 1 && page <= 604) {
    const [first, last] = pageRange(meta, page);
    const out: string[] = [];
    for (let i = first; i <= last; i++) out.push(refFromIndex(meta, i).join(":"));
    return out;
  }
  const s = Number(params.get("s"));
  if (!(s >= 1 && s <= 114)) return null;
  const count = meta.surahs[s - 1]!.ayahs;
  const from = Math.min(count, Math.max(1, Number(params.get("from")) || 1));
  const to = Math.min(count, Math.max(from, Number(params.get("to")) || from));
  const out: string[] = [];
  for (let a = from; a <= to; a++) out.push(`${s}:${a}`);
  return out;
}
