/** An answer in plain words with its sources, for copying, sharing and reporting. */
import { POINTS, STANDS } from "../../supabase/functions/athar2/weigh";
import { adviceAfter, adviceOf, judge, stillFound } from "./judge";
import type { Turn } from "./talks";
import type { Item } from "./types";

const SHOWN: Record<string, (id: string, items: Record<string, Item>) => string> = {
  verse: (id, items) => { const v = items[id]; return v?.kind === "verse" ? `﴿${v.text}﴾ [${v.name.replace(/^سورة /, "")}]` : ""; },
  hadith: (id, items) => { const h = items[id]; return h?.kind === "hadith" ? `${h.text.split(" ").slice(h.begin).join(" ")}\n(${h.name}، ${h.rulings.length ? `${h.rulings[0]!.scholar}: ${h.rulings[0]!.ruling}` : h.grade})` : ""; },
};
export function asText(turn: Turn, options: { links?: boolean } = {}): string {
  const names = (ids: string[] | undefined) => { const list = [...new Set((ids ?? []).map((id) => turn.items[id]?.name ?? "").filter(Boolean))]; return list.length ? ` (${list.join("؛ ")})` : ""; };
  const lines = turn.shown.map(({ piece: p }) => {
    if (p.type === "verse" || p.type === "hadith") return SHOWN[p.type]!(p.id ?? "", turn.items);
    if (p.type === "fatwa" || p.type === "book") return turn.items[p.id ?? ""]?.name ?? "";
    if (p.type === "compare") return [p.title, ...(p.rows ?? []).map((r) => `• ${r.who}: ${r.text}${names(r.from)}`)].filter(Boolean).join("\n");
    if (p.type === "card") return "";
    if (p.type === "point") return `«${p.said}»\n${POINTS[p.stands ?? "unsure"]}: ${p.text ?? ""}${names(p.from)}`;
    if (p.type === "verdict") { const alt = p.alt ? turn.items[p.alt] : undefined; return [`«${p.said}»\n${STANDS[p.stands ?? "unknown"]}. ${p.text ?? ""}${names(p.from)}`, alt ? `والثابت في هذا المعنى:\n${SHOWN.hadith!(alt.id, turn.items)}` : ""].filter(Boolean).join("\n\n"); }
    return `${p.text ?? ""}${p.type === "claim" ? names(p.from) : ""}`;
  });
  const done = [...(turn.deeds ?? []).filter((d) => d.state === "done").map((d) => d.says), ...(turn.cards ?? []).map((c) => [c.title, ...c.rows.map(([name, v]) => `${name}: ${v}`)].join("\n"))];
  // Weighed on the phone: each saying of the message, what it comes to, and where it stands. The message itself stays out: it may name people.
  const read = turn.review === "done" && turn.shown.length > 0;
  const looked = turn.check ? [(read ? adviceAfter(turn.check, turn.shown) : adviceOf(turn.check)).text, ...(read ? stillFound(turn.check.findings, turn.shown) : turn.check.findings).map((f) => `«${f.said}»\n${judge(f).head}${f.items.length ? ` (${f.items.map((i) => i.name).join("؛ ")})` : ""}`)] : [];
  const urls = options.links ? [...new Set(Object.values(turn.items).flatMap((i) => ("url" in i && i.url && turn.shown.some((s) => [s.piece.id, ...(s.piece.from ?? []), ...(s.piece.rows ?? []).flatMap((r) => r.from)].includes(i.id)) ? [i.url] : [])))] : [];
  return [...done, ...looked, ...lines.filter(Boolean), ...(turn.titles?.length ? [turn.titles.map((t) => `• ${t.title}\n${t.url}`).join("\n")] : []), ...(urls.length ? [`الروابط:\n${urls.join("\n")}`] : [])].join("\n\n");
}
