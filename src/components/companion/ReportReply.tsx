/**
 * «بلّغ عن خطأ» under an answer from «اسأل أثر»: a small button, and the sheet
 * it opens (what is wrong, an optional note, and exactly what will be sent).
 */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Flag } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { replyToPlainText } from "@/lib/companionEvidence";
import { REPORT_REASONS, REPORT_RESULT_MESSAGE, sendReport, type ReportPlace, type ReportReason, type ReportResult } from "@/lib/companionReport";

export function ReportReply({ answer, question, place, about, className = "" }: {
  answer: string;
  question?: string;
  place: ReportPlace;
  about?: string;
  /** Text colour and spacing that suit the surface the button stands on. */
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState<ReportReason | null>(null);
  const [note, setNote] = React.useState("");
  const [withQuestion, setWithQuestion] = React.useState(true);
  const [sending, setSending] = React.useState(false);
  const [result, setResult] = React.useState<ReportResult | null>(null);
  const group = React.useId();
  const sent = result === "sent";
  const asked = question?.trim() ?? "";

  const submit = async () => {
    if (!reason || sending || sent) return;
    setSending(true);
    setResult(null);
    setResult(await sendReport({ reason, answer, note, place, about, question: withQuestion ? asked : undefined }));
    setSending(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={sent ? "بُلِّغ عن هذا الجواب" : "بلّغ عن خطأ في هذا الجواب"}
        className={["flex items-center gap-1 transition hover:text-(--fg)", className].join(" ")}
      >
        {sent ? <Check className="h-3 w-3 text-(--ok)" aria-hidden="true" /> : <Flag className="h-3 w-3" aria-hidden="true" />}
        {sent ? "وصل بلاغك" : "بلّغ عن خطأ"}
      </button>

      <Modal open={open} onClose={() => setOpen(false)} ariaLabel="بلّغ عن خطأ في الجواب" portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
        <div className="stack-y-4 overflow-y-auto px-5 pb-6 pt-2" dir="rtl">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-(--fg)">
              <Flag className="h-4 w-4 text-(--accent)" aria-hidden="true" /> بلّغ عن خطأ
            </h2>
            <ModalCloseButton onClose={() => setOpen(false)} />
          </div>

          {sent ? (
            <>
              <Dialog.Description role="status" className="rounded-2xl border border-(--stroke) bg-(--card) p-4 text-sm leading-7 text-(--fg)">
                {REPORT_RESULT_MESSAGE.sent}
              </Dialog.Description>
              <button type="button" onClick={() => setOpen(false)} className="min-h-11 w-full rounded-xl border border-(--stroke) bg-(--card) px-4 text-sm font-semibold text-(--fg)">
                تم
              </button>
            </>
          ) : (
            <>
              <Dialog.Description className="text-sm leading-7 text-(--fg) opacity-80">ما الخطأ في هذا الجواب؟ بلاغك يصل إلى فريق أثر ليراجعه.</Dialog.Description>
              <fieldset className="grid grid-cols-1 gap-2 min-[340px]:grid-cols-2">
                <legend className="sr-only">سبب البلاغ</legend>
                {REPORT_REASONS.map((item) => {
                  const chosen = reason === item.value;
                  return (
                    <label
                      key={item.value}
                      className={[
                        "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-[13px] leading-5 font-semibold text-(--fg) has-focus-visible:outline-2 has-focus-visible:outline-(--accent)",
                        chosen ? "border-(--accent) bg-accent-15" : "border-(--stroke) bg-(--card)",
                      ].join(" ")}
                    >
                      <input type="radio" name={group} value={item.value} checked={chosen} onChange={() => setReason(item.value)} className="h-4 w-4 shrink-0 accent-(--accent)" />
                      {item.label}
                    </label>
                  );
                })}
              </fieldset>

              <label className="block text-[13px] font-semibold text-(--fg)">
                ما الصواب؟ أو أين الخطأ؟ <span className="font-normal text-(--muted)">(اختياري)</span>
                <textarea
                  value={note}
                  maxLength={500}
                  rows={2}
                  onChange={(event) => setNote(event.target.value)}
                  style={{ fontSize: "max(16px, 1rem)" }}
                  className="form-field-readable mt-1.5 w-full resize-none rounded-xl border border-(--stroke) bg-(--card) px-3 py-2.5 font-normal leading-7 text-(--fg) focus:border-(--accent) focus:outline-hidden"
                />
              </label>

              <div className="rounded-2xl border border-(--stroke) bg-(--card) p-3.5 text-[12.5px] leading-6 text-(--fg)">
                <p className="font-bold">ما الذي يُرسل؟</p>
                <p className="mt-1 line-clamp-2 opacity-80">الجواب: {replyToPlainText(answer)}</p>
                {asked ? (
                  <label className="mt-1.5 flex min-h-9 cursor-pointer items-start gap-2.5">
                    <input type="checkbox" checked={withQuestion} onChange={(event) => setWithQuestion(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-(--accent)" />
                    <span className={withQuestion ? "line-clamp-2" : "line-clamp-2 opacity-60"}>سؤالك: {asked}</span>
                  </label>
                ) : null}
                <p className="mt-1.5 opacity-80">ومعه ملاحظتك ورقم نسخة التطبيق. لا يُرسل اسمك ولا حسابك ولا بقية المحادثة.</p>
              </div>

              {result ? <p role="alert" className="text-[13px] leading-6 text-(--danger)">{REPORT_RESULT_MESSAGE[result]}</p> : null}
              <button
                type="button"
                onClick={() => void submit()}
                disabled={!reason || sending}
                className="min-h-11 w-full rounded-xl bg-(--accent) px-4 text-sm font-bold text-(--on-accent) disabled:opacity-45"
              >
                {sending ? "يُرسل البلاغ…" : "أرسل البلاغ"}
              </button>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
