/** «اختبار السمع», in the test app alone: thirty sentences to read aloud, and what this phone made of them (sentences.ts). */
import * as React from "react";
import { ArrowLeft, Check, Copy, Mic, RotateCcw, Square } from "lucide-react";
import { toast } from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import { arNum } from "@/lib/formatNumber";
import { writeClipboard } from "@/lib/nativeUI";
import { dialectHere, earsHere, listen, type Listening } from "./ear";
import { SheetHead } from "./Source";
import type { World } from "./understand";
import { heardOf, type Marked, reportOf, scoreOf, SENTENCES, understood } from "./sentences";

const EAR = { phone: "سمع الهاتف", browser: "سمع المتصفح", server: "سمع الخادم" };
export default function VoiceExam({ open, onClose, world }: { open: boolean; onClose: () => void; world: () => World }) {
  const [at, setAt] = React.useState(0), [marks, setMarks] = React.useState<Record<number, Marked>>({}), [live, setLive] = React.useState<string | null>(null), [ear, setEar] = React.useState("");
  const one = React.useRef<Listening | null>(null), asked = SENTENCES[at], mark = marks[at], list = Object.values(marks), done = at >= SENTENCES.length;
  React.useEffect(() => { if (!open) { one.current?.drop(); one.current = null; } }, [open]);
  const read = async () => {
    if (one.current) { one.current.finish(); return; }
    const kind = (await earsHere())[0];
    if (!kind || !asked) { toast.error("لا أذن في هذا الجهاز"); return; }
    setEar(EAR[kind]); setLive("");
    const l = one.current = listen({ kind, locale: dialectHere(), onWords: setLive, onLevel: () => undefined, onReady: () => undefined }), got = await l.over;
    one.current = null; setLive(null);
    if (got === null) return;
    if (typeof got === "string" && got !== "silence") { toast.error(got === "denied" ? "الميكروفون مغلق عن أثر" : got === "network" ? "يحتاج إلى الإنترنت" : "تعذّر السمع"); return; }
    const heard = typeof got === "string" ? null : got.text, { words, wrong } = heardOf(asked.say, heard ?? "");
    setMarks((m) => ({ ...m, [at]: { asked, heard, words, wrong, ...(asked.kind === "command" ? { understood: typeof got !== "string" && understood(asked.say, got, world()) } : {}) } }));
  };
  const score = scoreOf(list);
  return (
    <Modal open={open} onClose={onClose} ariaLabel="اختبار السمع" portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <SheetHead onClose={onClose}><h2 className="a2-lead">اختبار السمع</h2><p className="a2-note">اقرأ كل جملة بصوتك كما تتكلم. لا يُحفظ صوتك ولا كلامك.</p></SheetHead>
      <div className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl">
        {done ? (
          <>
            <p className="a2-result"><strong>{arNum(score.right)}٪ من الكلمات سُمعت صحيحة</strong><span className="a2-note">وفُهم {arNum(score.understood)} من {arNum(score.commands)} طلبًا</span></p>
            <ul className="mt-3">{list.filter((m) => m.wrong).map((m) => <li key={m.asked.say} className="a2-row"><p className="a2-words">{m.asked.say}</p><p className="a2-note">سُمع: {m.heard ?? "لا شيء"}</p></li>)}</ul>
            <button type="button" className="mt-4 min-h-12 w-full rounded-2xl bg-(--accent) a2-btn px-4 font-bold text-(--on-accent)" onClick={() => void writeClipboard(reportOf(list, ear)).then(() => toast.success("نُسخت النتيجة"), () => toast.error("تعذّر النسخ"))}><Copy className="me-2 inline h-4 w-4" aria-hidden="true" /> انسخ النتيجة</button>
            <button type="button" className="mt-2 min-h-12 w-full rounded-2xl border border-(--stroke) a2-btn px-4 font-semibold" onClick={() => { setMarks({}); setAt(0); }}>أعد الاختبار</button>
          </>
        ) : asked ? (
          <>
            <p className="a2-label" role="status">{arNum(at + 1)} من {arNum(SENTENCES.length)}{list.length ? `، حتى الآن ${arNum(score.right)}٪` : ""}</p>
            <p className="a2-voice-words my-5 text-center font-semibold!">{asked.say}</p>
            <button type="button" onClick={() => void read()} aria-label={live === null ? "اقرأ الآن" : "انتهيت"} className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-(--accent) text-(--on-accent)">{live === null ? <Mic size={30} aria-hidden="true" /> : <Square size={24} fill="currentColor" aria-hidden="true" />}</button>
            <div className="mt-5 min-h-24 text-center" aria-live="polite">
              {live !== null ? <p className="a2-words">{live || "أسمعك…"}</p> : mark ? <><p className="a2-note">سُمع:</p><p className="a2-words">{mark.heard ?? "لا شيء"}</p><p className="a2-steps mt-2 justify-center">{mark.wrong ? <span className="a2-chip">{arNum(mark.wrong)} من {arNum(mark.words)} لم تُسمع كما قيلت</span> : <span className="a2-chip is-ok"><Check aria-hidden="true" /> كلها صحيحة</span>}{mark.understood === undefined ? null : <span className={`a2-chip ${mark.understood ? "is-ok" : "is-no"}`}>{mark.understood ? "فهم الطلب" : "لم يفهم الطلب"}</span>}</p></> : <p className="a2-note">اضغط، ثم اقرأ.</p>}
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={!mark || live !== null} className="min-h-12 flex-1 rounded-2xl border border-(--stroke) a2-btn px-4 font-semibold disabled:opacity-45" onClick={() => void read()}><RotateCcw className="me-2 inline h-4 w-4" aria-hidden="true" /> أعدها</button>
              <button type="button" disabled={live !== null} className="min-h-12 flex-1 rounded-2xl border border-(--stroke) a2-btn px-4 font-semibold disabled:opacity-45" onClick={() => setAt((n) => n + 1)}>{mark ? "التالية" : "تخطَّها"} <ArrowLeft className="ms-2 inline h-4 w-4" aria-hidden="true" /></button>
            </div>
            {list.length > 4 ? <button type="button" className="a2-note mx-auto mt-3 block min-h-11 underline underline-offset-4" onClick={() => setAt(SENTENCES.length)}>أرني النتيجة الآن</button> : null}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
