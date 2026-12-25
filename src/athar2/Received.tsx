/**
 * «تحقّق قبل أن تنشر»: a message that another app sent, or that is pasted here,
 * or a picture of one. The person reads it and says what to do with it. Holding
 * it against the books is done on the phone; until they ask Athar something about
 * it, nothing of it leaves.
 */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ClipboardPaste, Fingerprint, ImagePlus } from "lucide-react";
import toast from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import { arCount, arNum } from "@/lib/formatNumber";
import { type Arrived, ASK_OF, MESSAGE_MOST, onlyLinks, pasted, readable, TEXT_MOST } from "./outside";
import { forReading } from "./reading";
import { openPicture, type Picture } from "./pictures";
import { PictureCut } from "./Picture";
import { SheetHead } from "./Source";

const letters = (n: number): string => (n === 1 ? "حرفًا واحدًا" : n > 99 && n % 100 < 3 ? `${arNum(n)} حرف` : arCount(n, { one: "حرفًا", two: "حرفين", few: "أحرف" }));
const NAME: Partial<Record<Arrived["kind"], string>> = { here: "تحقّق قبل أن تنشر", picture: "صورة وصلتك" };

export function ReceivedSheet({ arrived, onClose, onCheck, onAsk, onWrite }: { arrived: Arrived | null; onClose: () => void; onCheck: (message: string, pictured: boolean, alone: boolean) => void; onAsk: (question: string) => void; onWrite: (text: string) => void }) {
  const [kept, setKept] = React.useState(arrived), [text, setText] = React.useState(arrived ? readable(arrived.text) : "");
  /** `read`: its words are already in the box, to be looked over beside it. */
  const [picture, setPicture] = React.useState<{ of: Picture; read: boolean; unsure: boolean; guessed?: boolean } | null>(null);
  const box = React.useRef<HTMLTextAreaElement>(null);
  if (arrived && arrived !== kept) { setKept(arrived); setText(readable(arrived.text)); setPicture(null); }
  const show = (of: Picture | null) => { if (of) setPicture({ of, read: false, unsure: false }); else toast.error("لم تُفتح هذه الصورة. جرّب صورة أخرى، أو الصق الكلام."); };
  React.useEffect(() => {
    if (arrived?.kind !== "picture") return;
    let gone = false;
    // A phone that could not open it hands over none, and that is said.
    void (arrived.picture ? openPicture(arrived.picture) : Promise.resolve(null)).then((of) => { if (!gone) show(of); });
    return () => { gone = true; };
  }, [arrived]);
  // As tall as its text, up to a point, and then it scrolls. The sheet brings its box a moment after the text: it is measured then too.
  const fit = (b: HTMLTextAreaElement | null) => { if (!b) return; b.style.height = "auto"; b.style.height = `${b.scrollHeight + 2}px`; };
  React.useLayoutEffect(() => fit(box.current), [text, arrived, picture]);
  const hold = React.useCallback((b: HTMLTextAreaElement | null) => { box.current = b; fit(b); }, []);
  const paste = async () => { const t = await pasted(); if (t) setText(readable(t)); else { box.current?.focus(); toast("الصق الرسالة في المربع"); } };

  const link = kept !== null && onlyLinks(kept.text), said = text.trim(), over = said.length - MESSAGE_MOST, some = said.length > 1, long = said.length > TEXT_MOST, cutting = picture !== null && !picture.read;
  const note = over > 0 ? `النص طويل. احذف منه ${letters(over)}.` : !said ? "" : kept?.cut && !picture ? "وصل أول النص فقط، لأنه طويل." : `${picture?.read ? (picture.unsure ? "بعض الكلام لم يكن واضحًا. راجعه على الصورة قبل أن تتحقّق منه." : picture.guessed ? "قارنه بالصورة كلمةً كلمة. إن كان في آية مشهورة خطأ، فقد يكتب القارئ الآلي الصواب مكانه." : "راجعه على الصورة، فقد تخطئ القراءة في كلمة.") : "يقارن هاتفك ما فيها من آيات وأحاديث."} وليُوزن بقية كلامها، يُرسل نصها إلى خادم أثر ثم إلى OpenAI، من غير أرقام الهواتف.`;
  return (
    <Modal open={arrived !== null} onClose={onClose} ariaLabel={NAME[kept?.kind ?? "share"] ?? "نص وصلك"} portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <SheetHead onClose={onClose}><h2 className="a2-lead flex items-center gap-2"><Fingerprint className="h-6 w-6 text-(--a2-gold)" aria-hidden="true" /> {NAME[kept?.kind ?? "share"] ?? "نص وصلك"}</h2></SheetHead>
      <div className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl">
        {cutting ? <><Dialog.Description className="sr-only">صورة لم يُرسل منها شيء بعد. اختر الجزء الذي فيه الكلام.</Dialog.Description><PictureCut picture={picture.of} onType={() => { setPicture(null); setTimeout(() => box.current?.focus()); }} onRead={(t, of, unsure, guessed, look) => { const got = t.slice(0, MESSAGE_MOST); setText(got); setPicture({ of, read: true, unsure, guessed }); /* Every word was clear: it is looked into at once, and its words stand above what came of it. */ if (!look && !unsure) onCheck(got, guessed, false); }} /></> : (
          <>
            <Dialog.Description className="a2-words">{link ? "وصل رابط وحده، وأثر لا يفتح الروابط. انسخ النص نفسه من الصفحة، ثم شاركه أو الصقه هنا." : picture?.read ? "هذا ما قرأه أثر في الصورة." : kept?.kind === "here" ? "الصق أي كلام وصلك أو رأيته: حديثًا، أو منشورًا، أو شرحًا، أو رأيًا. أو اختر صورة منه." : "لم يُرسل شيء بعد. اقرأه، واحذف منه ما لا تريد، ثم اختر."}</Dialog.Description>
            {picture?.read ? <img src={picture.of.url} alt="الجزء الذي قُرئ من الصورة" className="a2-read-from" /> : null}
            <textarea ref={hold} value={text} onChange={(e) => setText(e.target.value)} dir="auto" rows={3} placeholder="الصق الرسالة هنا" aria-label="النص الذي وصلك" aria-describedby="a2-received-note" style={{ fontSize: "max(16px, 1rem)" }} className="a2-field a2-received mt-3 w-full" />
            {said && kept?.kind !== "here" ? null : (
              <div className="a2-steps mt-2">
                <button type="button" className="a2-chip is-gold min-h-11!" onClick={() => void paste()}><ClipboardPaste aria-hidden="true" /> الصق</button>
                <label className="a2-chip is-gold min-h-11! cursor-pointer"><ImagePlus aria-hidden="true" /> من صورة<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openPicture(f).then(show); }} /></label>
              </div>
            )}
            <p id="a2-received-note" className={over > 0 ? "a2-unknown mt-2" : "a2-note mt-2"} role="status">{note}</p>
            <div className="mt-4 grid gap-2">
              <button type="button" disabled={!some || over > 0} onClick={() => onCheck(said, Boolean(picture?.read && picture.guessed), false)} className="a2-btn min-h-12 rounded-2xl bg-(--accent) px-4 font-bold text-(--on-accent) disabled:opacity-45">تحقّق من الرسالة</button>
              {said ? <button type="button" disabled={!some || over > 0} onClick={() => onCheck(said, Boolean(picture?.read && picture.guessed), true)} className="a2-btn min-h-12 rounded-2xl border border-(--stroke) px-4 font-semibold disabled:opacity-45">على هاتفي فقط، ولا يُرسل شيء</button> : null}
              {said ? ASK_OF.map(({ name, about }) => <button key={name} type="button" disabled={!some || long} onClick={() => onAsk(about(forReading(said)))} className="a2-btn min-h-12 rounded-2xl border border-(--stroke) px-4 font-semibold disabled:opacity-45">{name}</button>) : null}
              {said ? <button type="button" disabled={!some || long} onClick={() => onWrite(said)} className="a2-btn min-h-12 rounded-2xl border border-(--stroke) px-4 font-semibold disabled:opacity-45">أكتب سؤالًا عنه</button> : null}
              {long && over <= 0 ? <p className="a2-note">الرسالة أطول من سؤال واحد. تحقّق منها كلها، أو اترك منها ما تسأل عنه.</p> : null}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
