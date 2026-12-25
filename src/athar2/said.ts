/** The talk so far, in the words the server is given. */
import type { Said } from "./client";
import { type Check, judge } from "./judge";
import { forReading } from "./reading";
import type { Turn } from "./talks";

/** What the phone found in a message, in one line for each saying: whoever asks on about it asks about these too. */
const foundIn = (check: Check): string[] => check.findings.slice(0, 5).map((f) => `الهاتف وجد «${f.said.replace(/\s+/g, " ").slice(0, 70)}»: ${judge(f).head}${f.items[0] ? ` (${f.items[0].name})` : ""}`.slice(0, 200));
/** The talk so far, as the server reads it: words and ids only. What the librarian brought is not an answer of Athar's. */
export function asSaid(turns: Turn[], question: string): Said[] {
  const said: Said[] = [];
  for (const t of turns) {
    // A message they had looked into, unless they wanted it to stay on the phone: they ask on about its words.
    if (t.message && t.check && t.review !== "alone") {
      said.push({ role: "user", text: `وصلني هذا الكلام، فانظر فيه: «${forReading(t.message).replace(/\s+/g, " ").slice(0, 1_300)}»` }, { role: "athar", pieces: t.shown.map((s) => s.piece), did: foundIn(t.check).length ? foundIn(t.check) : ["لم يجد الهاتف فيه آية ولا حديثًا"] });
      continue;
    }
    // A card of the person's day is named, and what it says is not told: it was not sent.
    const did = [...(t.deeds ?? []).filter((d) => d.state === "done").map((d) => d.says), ...(t.cards ?? []).map((c) => `عُرض على الهاتف وحده: ${c.title}`), ...(t.check ? ["نظر الهاتف وحده في رسالة وصلت الشخص"] : [])], pieces = t.by === "athar" ? t.shown.map((s) => s.piece) : [];
    if (!pieces.length && !did.length) continue;
    said.push({ role: "user", text: t.question }, { role: "athar", pieces, ...(did.length ? { did } : {}) });
  }
  return [...said.slice(-14), { role: "user", text: question }];
}
