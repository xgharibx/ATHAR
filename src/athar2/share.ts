/** Sharing an answer: its words with their sources, or a picture of it, or the reply to a message that was checked. */
import { toPng } from "html-to-image";
import { shareImageBlob, shareOrCopy } from "@/lib/shareTargets";
import { STANDS } from "../../supabase/functions/athar2/weigh";
import type { Turn } from "./talks";
import { asText } from "./tell";

const FOOT = "أثر · لكل جملة أثر · athark.org";
export const shareWords = (turn: Turn) => shareOrCopy(`${turn.question}\n\n${asText(turn, { links: true })}\n\n${FOOT}`, { title: "أثر", copiedMessage: "نُسخ الجواب بمصادره" });

/** The reply as it stands on the page, sent as a picture with its words beside it. Where no picture can be made, the words go alone. */
export async function sendReply(card: HTMLElement, words: string): Promise<void> {
  try {
    const blob = await (await fetch(await toPng(card, { pixelRatio: 3 }))).blob();
    if ((await shareImageBlob(blob, { filename: `athar-${Date.now()}.png`, text: words, title: "أثر" })) !== "failed") return;
    // Closing the share sheet is a failure too in some browsers: nothing more is sent by itself.
    if (typeof navigator !== "undefined" && "share" in navigator) return;
  } catch { /* the words can still go */ }
  await shareOrCopy(words, { title: "أثر", copiedMessage: "نُسخ الرد" });
}

/** A quiet card: the question, the sentences, and where each one comes from. */
export async function sharePicture(turn: Turn): Promise<boolean> {
  const box = document.createElement("div"), add = (parent: HTMLElement, css: string, text = "") => { const e = document.createElement("div"); e.style.cssText = css; e.textContent = text; parent.append(e); return e; };
  box.dir = "rtl";
  box.style.cssText = "position:fixed;inset-inline-start:-2000px;top:0;width:560px;padding:36px 34px 28px;background:#0d1323;color:#eef1f8;font-family:'IBM Plex Sans Arabic',Tajawal,sans-serif;line-height:1.9";
  add(box, "font-size:21px;font-weight:700;color:#e3cf9c;margin-bottom:16px;line-height:1.7", turn.question);
  let room = 900;
  for (const { piece: p } of turn.shown) {
    if (room <= 0) break;
    const item = p.id ? turn.items[p.id] : undefined;
    if (item?.kind === "verse") { add(box, "font-family:'Amiri Quran',Amiri,serif;font-size:27px;line-height:2.2;text-align:center;margin:10px 0 0", item.text); add(box, "font-size:14px;color:#aab4c9;text-align:center;margin-bottom:12px", item.name); room -= item.text.length; continue; }
    const rows = p.type === "verdict" ? [{ who: `«${p.said}»`, text: `${STANDS[p.stands ?? "unknown"]}. ${p.text ?? ""}`, from: [...(p.from ?? [])] }] : p.type === "compare" ? (p.rows ?? []) : p.type === "claim" || p.type === "say" ? [{ who: "", text: p.text ?? "", from: p.from ?? [] }] : [];
    for (const r of rows) {
      const line = add(box, "font-size:18px;margin-top:10px");
      if (r.who) { const w = document.createElement("b"); w.style.color = "#e3cf9c"; w.textContent = `${r.who}: `; line.append(w); }
      line.append(r.text);
      const names = [...new Set(r.from.map((id) => turn.items[id]?.name).filter(Boolean))].join("؛ ");
      if (names) add(box, "font-size:13px;color:#aab4c9;line-height:1.7", names);
      room -= r.text.length + names.length / 2;
    }
  }
  add(box, "margin-top:24px;padding-top:14px;border-top:1px solid #2a3550;font-size:13.5px;color:#aab4c9", FOOT);
  document.body.append(box);
  try {
    const blob = await (await fetch(await toPng(box, { pixelRatio: 2, style: { position: "static", inset: "auto" } }))).blob();
    await shareImageBlob(blob, { filename: `athar-${Date.now()}.png`, title: "أثر" });
    return true;
  } catch { return false; } finally { box.remove(); }
}
