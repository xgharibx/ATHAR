/**
 * What was asked of the first «أثر» stays readable, exactly as it was answered
 * then: its talks, and the replies a person had pinned. They can be read and
 * removed; a new question goes to «اسأل أثر» of today.
 */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { ReplyContent } from "@/components/companion/ReplyContent";
import { Modal } from "@/components/ui/Modal";
import { askConfirm } from "@/lib/appDialogs";
import { clearAllConversations, type CompanionConversation, deleteConversation, listConversations, listPins, type PinnedReply, removePin } from "@/lib/companionHistory";
import { arFullDate } from "@/lib/formatNumber";
import { SheetHead } from "./Source";

/** One of them, open: a whole talk, or one pinned reply. */
export type OldTalk = { id: string; title: string; at: number; said: Array<{ role: "user" | "assistant"; content: string }>; pin?: true };
const fromTalk = (c: CompanionConversation): OldTalk => ({ id: c.id, title: c.title, at: c.updatedAt, said: c.messages.filter((m) => m.content.trim()) });
const fromPin = (p: PinnedReply): OldTalk => ({ id: p.id, title: p.text.replace(/[*#>[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 70), at: p.savedAt, said: [{ role: "assistant", content: p.text }], pin: true });

export async function listOldTalks(): Promise<OldTalk[]> {
  const talks = await listConversations();
  return [...listPins().map(fromPin), ...talks.map(fromTalk).filter((t) => t.said.length)];
}
export async function clearOldTalks(): Promise<void> { for (const p of listPins()) removePin(p.id); await clearAllConversations(); }

export function OldTalksList({ list, onOpen, onGone }: { list: OldTalk[]; onOpen: (t: OldTalk) => void; onGone: () => void }) {
  const remove = async (t: OldTalk) => {
    if (!(await askConfirm({ title: t.pin ? "حذف الردّ المحفوظ؟" : "حذف المحادثة؟", body: `«${t.title}» ${t.pin ? "سيُحذف" : "ستُحذف"} من هذا الجهاز نهائيًا.`, confirmLabel: "احذف", danger: true }))) return;
    if (t.pin) removePin(t.id); else await deleteConversation(t.id);
    onGone();
  };
  if (!list.length) return null;
  return (
    <section aria-label="محادثاتك مع أثر السابق" className="mt-5">
      <h3 className="a2-label">محادثاتك مع أثر السابق</h3>
      <p className="a2-note">للقراءة فقط، كما أجابك وقتها.</p>
      <ul className="mt-1">
        {list.map((t) => (
          <li key={t.id} className="a2-row flex items-center gap-1">
            <button type="button" onClick={() => onOpen(t)} className="min-h-12 min-w-0 flex-1 text-start">
              <span className="a2-words line-clamp-2 leading-7!">{t.title || "محادثة"}</span>
              <span className="a2-note block">{t.pin ? "ردّ حفظته، " : ""}{arFullDate(new Date(t.at))}</span>
            </button>
            <button type="button" onClick={() => void remove(t)} aria-label={`احذف «${t.title}»`} className="grid h-11 w-11 place-items-center rounded-2xl text-(--muted)"><Trash2 size={17} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OldTalkSheet({ talk, onClose }: { talk: OldTalk | null; onClose: () => void }) {
  const navigate = useNavigate(), [kept, setKept] = React.useState(talk);
  if (talk && talk !== kept) setKept(talk);
  return (
    <Modal open={talk !== null} onClose={onClose} ariaLabel={kept?.title || "محادثة سابقة"} portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <SheetHead onClose={onClose}><h2 className="a2-lead line-clamp-2">{kept?.title || "محادثة"}</h2></SheetHead>
      <div className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl">
        <Dialog.Description className="a2-note">أجابها أثر السابق{kept ? ` في ${arFullDate(new Date(kept.at))}` : ""}. لم تُوزن على ميزان اليوم.</Dialog.Description>
        <div className="mt-3 grid gap-4">
          {(kept?.said ?? []).map((m, i) => (m.role === "user"
            ? <p key={i} className="a2-asked border-t border-(--stroke) pt-4 first:border-0 first:pt-0">{m.content}</p>
            : <div key={i}><ReplyContent text={m.content} size="page" onNavigate={(route) => { onClose(); navigate(route); }} /></div>))}
        </div>
      </div>
    </Modal>
  );
}
