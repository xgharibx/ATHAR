/** The sheets around an answer: how it was made, and the leave to ask. */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Fingerprint, Mic } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { arNum } from "@/lib/formatNumber";
import { type EarKind, serverHears } from "./ear";
import { stepName } from "./read";
import { SheetHead } from "./Source";
import type { Turn } from "./talks";

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <Modal open={open} onClose={onClose} ariaLabel={title} portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <SheetHead onClose={onClose}><h2 className="a2-lead">{title}</h2></SheetHead>
      <div className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl">{children}</div>
    </Modal>
  );
}

/** «ما وراء الجواب»: what was opened, and how its sentences were weighed. */
export function BehindSheet({ turn, onClose }: { turn: Turn | null; onClose: () => void }) {
  const [kept, setKept] = React.useState(turn);
  if (turn && turn !== kept) setKept(turn);
  return (
    <Sheet open={turn !== null} onClose={onClose} title="ما وراء هذا الجواب">
      <Dialog.Description className="a2-words">
        لا تُعرض جملة في الدين حتى تُوزن: يتحقق الكود من أن مصدرها فُتح وأن أرقامها وأسماءها فيه، ثم يقرأ قارئ ثانٍ المصدر ويشير إلى الكلمات التي تقولها. وما لا يثبت يُصحَّح أو لا يُعرض.
      </Dialog.Description>
      {kept?.turnedBack ? <p className="a2-unknown mt-3">في هذا الجواب ردّ الميزان {arNum(kept.turnedBack)} قبل أن يُعرض.</p> : null}
      {kept?.sent ? (
        <>
          <h3 className="a2-label mt-5">ما أُرسل مع سؤالك</h3>
          <ul className="mt-1">
            {kept.sent.day.map((d) => <li key={d.record} className="a2-row"><p className="a2-words font-semibold">{d.title}</p><q className="a2-words">{d.line}</q></li>)}
            {kept.sent.notes.map((n) => <li key={n} className="a2-row"><p className="a2-note">مما يعرفه أثر عنك</p><q className="a2-words">{n}</q></li>)}
          </ul>
        </>
      ) : null}
      {kept?.steps.length ? <h3 className="a2-label mt-5">ما فتحه أثر لسؤالك</h3> : null}
      <ol className="mt-1">
        {(kept?.steps ?? []).map((s, i) => (
          <li className="a2-row" key={i}>
            <p className="a2-words font-semibold">{stepName(s)}</p>
            {s.about && s.tool !== "calculate" ? <p className="a2-note">{s.about}</p> : null}
            {s.found.length ? (
              <details><summary className="a2-note min-h-9 cursor-pointer underline underline-offset-4">النصوص: {arNum(s.found.length)}</summary><ul className="a2-steps mt-1">{s.found.map((f) => <li key={f.id} className="a2-chip">{f.name}</li>)}</ul></details>
            ) : null}
            {s.trouble ? <p className="a2-note">لم يُجب هذا المصدر الآن.</p> : null}
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

/** Who writes down what is said, on this device. */
const WRITES: Record<EarKind | "iphone", string> = {
  phone: "يكتب كلامَك برنامجُ التعرّف على الصوت في هاتفك. هو من Google في أكثر الهواتف، وقد يُرسل صوتك إليها ليُكتب.",
  iphone: `يكتب كلامَك برنامجُ التعرّف على الصوت من Apple، وقد يُرسل صوتك إليها.${serverHears() ? " وما لا يفهمه أثر منه يُرسل صوته إلى OpenAI ليُكتب أدقّ." : ""}`,
  browser: "يكتب كلامَك متصفّحك، وقد يُرسل صوتك إلى الشركة التي صنعته.",
  server: "يُرسل صوت سؤالك إلى OpenAI ليُكتب، ولا يُطلب منها حفظه.",
};
/** Before the first spoken word. It asks for leave to ask as well, where that was not given yet. */
export function HearingLeaveSheet({ open, ear, asks, onAllow, onClose }: { open: boolean; ear: EarKind | "iphone" | null; asks: boolean; onAllow: () => void; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} ariaLabel="قبل أن تتكلم" portalClassName="z-(--z-cover-sheet)">
      <div className="a2 overflow-y-auto px-5 pb-7 pt-3" dir="rtl">
        <h2 className="a2-lead flex items-center gap-2"><Mic className="h-6 w-6 text-(--a2-gold)" aria-hidden="true" /> قبل أن تتكلم</h2>
        <Dialog.Description asChild>
          <div className="a2-words mt-2 stack-y-2">
            {ear ? <p>{WRITES[ear]}</p> : null}
            <p>لا يسمع أثر شيئًا قبل أن تضغط، ولا يحفظ صوتك. وترى ما كُتب منه أمامك، فتصحّحه إن شئت.</p>
            <p>ويجيبك أثر كتابةً. ولا تسمع إلا آيات القرآن، بصوت القارئ الذي اخترته.</p>
            {asks ? <p>وليجيبك أثر، يُرسل سؤالك مكتوبًا وما سبقه في هذه المحادثة وما طلبت أن يتذكّره عنك إلى OpenAI، وكلمات البحث وحدها إلى المكتبة الشاملة. وقد يُعالج ذلك خارج بلدك.</p> : null}
          </div>
        </Dialog.Description>
        <a href="https://www.athark.org/privacy.html" target="_blank" rel="noopener noreferrer" className="a2-note inline-flex min-h-11 items-center underline underline-offset-4">سياسة الخصوصية</a>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={onClose} className="min-h-12 flex-1 rounded-2xl border border-(--stroke) a2-btn px-4 font-semibold">ليس الآن</button>
          <button type="button" onClick={onAllow} className="min-h-12 flex-1 rounded-2xl bg-(--accent) a2-btn px-4 font-bold text-(--on-accent)">موافق، تكلّم</button>
        </div>
      </div>
    </Modal>
  );
}

/** Before the first question leaves the phone: where it goes, in plain words. */
export function LeaveSheet({ open, onAllow, onClose }: { open: boolean; onAllow: () => void; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} ariaLabel="قبل أول مرة" portalClassName="z-(--z-cover-sheet)">
      <div className="a2 overflow-y-auto px-5 pb-7 pt-3" dir="rtl">
        <h2 className="a2-lead flex items-center gap-2"><Fingerprint className="h-6 w-6 text-(--a2-gold)" aria-hidden="true" /> قبل أول مرة</h2>
        <Dialog.Description asChild>
          <div className="a2-words mt-2 stack-y-2">
            <p>ليجيبك أثر، يُرسل سؤالك، أو الكلام الذي تريد أن يراجعه، وما سبقه في هذه المحادثة وما طلبت أن يتذكّره عنك إلى OpenAI، وقد يُعالج خارج بلدك.</p>
            <p>وتُرسل كلمات البحث وحدها، لا سؤالك، إلى المكتبة الشاملة. وتُفتح الفتوى التي تناسبه من موقع دار الإفتاء المصرية.</p>
            <p>ولا يرى شيئًا من سجلّك، كصلواتك وختمتك، إلا بعد أن ترى نصّه وتأذن.</p>
            <p>محادثاتك محفوظة على جهازك فقط. فلا تكتب في سؤالك ما لا تحب أن يُرسل.</p>
          </div>
        </Dialog.Description>
        <a href="https://www.athark.org/privacy.html" target="_blank" rel="noopener noreferrer" className="a2-note inline-flex min-h-11 items-center underline underline-offset-4">سياسة الخصوصية</a>
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={onClose} className="min-h-12 flex-1 rounded-2xl border border-(--stroke) a2-btn px-4 font-semibold">ليس الآن</button>
          <button type="button" onClick={onAllow} className="min-h-12 flex-1 rounded-2xl bg-(--accent) a2-btn px-4 font-bold text-(--on-accent)">موافق</button>
        </div>
      </div>
    </Modal>
  );
}
