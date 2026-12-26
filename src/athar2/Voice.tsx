/**
 * «تكلّم مع أثر»: one mark that hears, over the page's own living scene. What it
 * makes of the words stands on a clear card, and once they are taken it closes:
 * the answer is written on the page, like the answer to a question that was
 * typed. It stays only where the phone needs one word more.
 */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Keyboard, Mic, X } from "lucide-react";
import { AtharLogo } from "@/components/brand/AtharLogo";
import { useOnBody } from "@/hooks/useOnBody";
import { useBackClose } from "@/lib/backStack";
import { useScrollLock } from "@/lib/scrollLock";
import type { Unheard } from "./ear";
import type { Turn } from "./talks";
import type { Voice, VoiceStage } from "./useVoice";

/** Why it hears nothing, and what may be done. */
const WHY: Record<Unheard, string> = {
  silence: "لم أسمع شيئًا. المس البصمة وتكلّم.",
  denied: "الميكروفون مغلق عن أثر. افتحه من إعدادات جهازك، ثم المس البصمة.",
  language: "هذا الجهاز لا يكتب العربية المنطوقة. اكتب سؤالك.",
  network: "كتابة ما تقوله تحتاج إلى الإنترنت على هذا الجهاز. اكتب طلبك الآن.",
  none: "لا يوجد في هذا الجهاز ما يكتب الكلام المنطوق. اكتب سؤالك.",
  broken: "لم أستطع كتابة ما قلته. المس البصمة وأعد.",
};
const TRY = ["شغّل سورة الكهف بصوت المنشاوي", "سجّل إني صليت العصر", "كيف يومي؟"];

/** What it is doing, in two or three words. */
function doing(stage: VoiceStage): string {
  switch (stage.at) {
    case "hearing": return stage.sure ? "هل هذا ما قلته؟" : stage.which ? "أيّها؟" : stage.ready ? "أسمعك" : "لحظة…";
    case "writing": return "أكتب ما قلته";
    case "waiting": return "لحظة…";
    case "rest": return "المس البصمة لتتكلم";
    default: return "";
  }
}

type Props = {
  voice: Voice; turn: Turn | undefined; ask: (text: string) => void;
  /** Closes the voice and opens the box to write in, with these words. */
  write: (text: string) => void;
};
export function VoiceStageView({ voice, turn, ask, write }: Props) {
  const { stage, follow, tap, answer, end } = voice, shown = stage.at !== "off", ref = React.useRef<HTMLDivElement>(null), mark = React.useRef<HTMLButtonElement>(null);
  useBackClose(shown, end, { ref });
  useScrollLock(shown);
  useOnBody("sheet", shown && "open");
  // The loudness moves the rings without drawing the page again.
  React.useEffect(() => follow((n) => mark.current?.style.setProperty("--a2-loud", n.toFixed(2))), [follow, shown]);
  // Only the living scene stays: the page and the app's bars step aside.
  React.useEffect(() => { if (!shown) return; document.body.classList.add("a2-voice-on"); return () => document.body.classList.remove("a2-voice-on"); }, [shown]);
  // On a small phone with large letters the words reach the buttons under them (.a2-voice[data-full]).
  React.useLayoutEffect(() => { const s = ref.current; s?.toggleAttribute("data-full", s.scrollHeight > s.clientHeight + 4); });
  if (!shown) return null;

  const sure = stage.at === "hearing" ? stage.sure : undefined, heard = stage.at === "hearing" ? stage.words : "";
  // What the phone asked, with its choices: they stay in sight while it listens, for whoever would rather touch one.
  const asks = turn?.by === "phone" && turn.state === "done" ? turn.shown.find((s) => s.piece.type === "ask") : undefined;
  return (
    <Dialog.Root open onOpenChange={(now) => { if (!now) end(); }}>
      <Dialog.Portal>
        <Dialog.Content ref={ref} dir="rtl" className="a2 a2-voice" aria-describedby={undefined} onOpenAutoFocus={(e) => { e.preventDefault(); mark.current?.focus({ preventScroll: true }); }} onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()} data-no-swipe>
          <Dialog.Title className="sr-only">تكلّم مع أثر</Dialog.Title>
          <div className="a2-voice-mid">
            <button ref={mark} type="button" className={`a2-orb is-${stage.at}`} onClick={tap} aria-label={stage.at === "hearing" ? (heard ? "انتهيت من الكلام" : "أوقف السماع") : stage.at === "rest" ? "تكلّم" : "أعد الكلام"}>
              <AtharLogo label="" className="a2-orb-print" />
              {stage.at === "rest" ? <Mic className="a2-orb-mic" aria-hidden="true" /> : null}
            </button>
            <p className="a2-voice-doing a2-float" role="status">{doing(stage)}</p>
            <div className="a2-card u-card a2-voice-card">
              {sure ? <><p className="a2-voice-words">«{sure}»</p>{heard ? <p className="a2-note mt-1">{heard}</p> : null}</>
                : heard ? <p className="a2-voice-words">{heard}</p>
                : asks && (stage.at === "hearing" || (stage.at === "rest" && !stage.why)) ? <><p className="a2-voice-words">{asks.piece.text}</p><div className="a2-steps mt-3 justify-center">{(asks.piece.options ?? []).map((o, i) => <button key={o} type="button" className="a2-chip is-gold min-h-11!" onClick={() => ask(o)}>{asks.labels?.[i] ?? o}</button>)}</div></>
                : stage.at === "hearing" ? <><p className="a2-voice-words">تكلّم بلهجتك</p><p className="a2-note mt-1">مثل: «{TRY.join("»، أو «")}»</p></>
                : <p className="a2-voice-words">{stage.at === "rest" ? (stage.why ? WHY[stage.why] : "المس البصمة، ثم اسأل أو اطلب.") : "…"}</p>}
              {sure ? <div className="a2-voice-pair"><button type="button" className="a2-btn is-yes" onClick={() => answer(true)}><Check aria-hidden="true" /> نعم</button><button type="button" className="a2-btn" onClick={() => answer(false)}><X aria-hidden="true" /> لا</button></div> : null}
            </div>
          </div>
          <div className="a2-voice-end">
            <button type="button" className="a2-voice-btn a2-float" onClick={() => write(heard)}><Keyboard aria-hidden="true" /> اكتب</button>
            <button type="button" className="a2-voice-btn a2-float is-end" onClick={end}><X aria-hidden="true" /> إنهاء</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
