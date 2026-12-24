/**
 * Published fatwas of Dar al-Ifta al-Misriyya, the official house of fatwa in
 * Egypt. The index holds only their numbers and titles. The one that fits is
 * read in full on the house's own page when it is needed, so what Athar carries is
 * the house's words of today, with their number, date and mufti.
 *
 * The house lets automated readers open these pages (its robots.txt, read
 * 23 December 2026). What people see is a short part with a link to the page.
 */
import { arabicDigits, tidy } from "./texts.ts";

export type Fatwa = {
  kind: "fatwa"; id: string; name: string; house: string; title: string;
  /** The house's own number for it, which is not the number in the address. */
  number: string; date: string; by: string; question: string; text: string; url: string;
};
export const HOUSES: Record<string, { name: string; page: (n: string) => string }> = {
  dar: { name: "دار الإفتاء المصرية", page: (n) => `https://www.dar-alifta.org/ar/fatwa/details/${n}/` },
};

const ENTITIES: Record<string, string> = { nbsp: " ", quot: '"', amp: "&", lt: "<", gt: ">", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", zwnj: "", zwj: "", rlm: "", lrm: "" };
/** The words between the tags: cut at every "<", so that what is left can never make a tag again. */
const untagged = (html: string): string => html.split("<").map((part, i) => (i ? part.slice(part.indexOf(">") + 1) : part)).join("");
/** What a piece of a page says, without its marks. */
export const plain = (html: string): string => tidy(untagged(html.replace(/<br\s*\/?>/gi, " "))
  .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10) || 32))
  .replace(/&([a-z]+);/gi, (whole, n) => ENTITIES[n.toLowerCase()] ?? whole));

/** What stands in a page and is not shown: how it opens, and how it ends. */
const UNSEEN: Array<[string, string]> = [["<!--", "-->"], ["<script", "</script"], ["<style", "</style"]];
/** The page without one kind of these, each cut out whole. One that never ends takes the rest with it. */
function without(html: string, [open, end]: [string, string]): string {
  // In small letters, and as long as it was, so that a place in one is the same place in the other.
  const low = html.replace(/[A-Z]+/g, (w) => w.toLowerCase());
  let kept = "", at = 0;
  for (let from = low.indexOf(open); from >= 0; from = low.indexOf(open, at)) {
    kept += html.slice(at, from);
    const ends = low.indexOf(end, from + open.length), shut = ends < 0 ? -1 : low.indexOf(">", ends);
    if (shut < 0) return kept;
    at = shut + 1;
  }
  return kept + html.slice(at);
}

/** Reads one of the house's pages. Nothing is guessed: a page without its question, answer and number is refused. */
export function readFatwa(html: string, id: string): Fatwa | null {
  const body = UNSEEN.reduce(without, html);
  const start = body.search(/class="fatwa-details"/);
  if (start < 0) return null;
  const page = body.slice(start);
  const field = (label: string) => plain(new RegExp(`${label}\\s*:?\\s*</span>\\s*<span[^>]*>([\\s\\S]*?)</span>`).exec(page)?.[1] ?? "");
  const title = plain(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(page)?.[1] ?? "");
  const asks = /<label[^>]*>\s*السؤال\s*:?\s*<\/label>/.exec(page), answers = /<label[^>]*>\s*الجواب\s*:?\s*<\/label>/.exec(page);
  if (!title || !answers) return null;
  const question = asks && asks.index < answers.index ? plain(page.slice(asks.index + asks[0].length, answers.index)) : "";
  // The answer runs to the end of its own box.
  const rest = page.slice(answers.index + answers[0].length);
  let depth = 0, end = rest.length;
  for (const m of rest.matchAll(/<(\/?)div\b[^>]*>/gi)) { depth += m[1] ? -1 : 1; if (depth < 0) { end = m.index; break; } }
  const text = rest.slice(0, end).split(/<\/(?:p|li|h\d|div|tr)>/i).map(plain).filter(Boolean).join("\n");
  const [house = "", n = ""] = id.split(":");
  const of = HOUSES[house], number = arabicDigits(field("رقم الفتوى"));
  if (!of || text.length < 40) return null;
  return { kind: "fatwa", id, house: of.name, title, number, date: arabicDigits(field("تاريخ الفتوى")), by: field("من فتاوى").replace(/^الأستاذ الدكتور\s*\/?\s*/, "أ.د. "), question, text, url: of.page(n), name: `${of.name}${number ? `، فتوى رقم ${number}` : ""}: ${title}` };
}

/** Opens a fatwa on its house's page. */
export class Fatwas {
  private readonly fetcher: typeof fetch;
  private readonly kept = new Map<string, Promise<Fatwa | null>>();
  constructor(options: { fetcher?: typeof fetch } = {}) { this.fetcher = options.fetcher ?? ((...a) => fetch(...a)); }

  open(id: string): Promise<Fatwa | null> {
    const m = /^([a-z]+):(\d{1,6})$/.exec(id);
    if (!m || !HOUSES[m[1]!]) return Promise.resolve(null);
    const old = this.kept.get(id);
    if (old) return old;
    const page = (async () => {
      const res = await this.fetcher(HOUSES[m[1]!]!.page(m[2]!), { headers: { "user-agent": "AtharLibrary/1.0", accept: "text/html" }, signal: AbortSignal.timeout(8_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`the house's page did not open (${res.status})`);
      return readFatwa(await res.text(), id);
    })();
    this.kept.set(id, page);
    page.catch(() => this.kept.delete(id));
    if (this.kept.size > 60) this.kept.delete(this.kept.keys().next().value!);
    return page;
  }
}
