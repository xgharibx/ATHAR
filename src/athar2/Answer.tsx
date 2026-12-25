/**
 * One question's answer, as it comes: what is being opened, the sentences with
 * their marks, what was done in the app, and what can be done with it after.
 * The page of «اسأل أثر» and the readers' own panels (AskHere.tsx) draw it alike.
 */
import { Check, Copy, ExternalLink, Fingerprint, Image as ImageIcon, LibraryBig, MessagesSquare, RotateCcw, Share2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { ReportReply } from "@/components/companion/ReportReply";
import type { ReportPlace } from "@/lib/companionReport";
import { arNum } from "@/lib/formatNumber";
import { writeClipboard } from "@/lib/nativeUI";
import { CareButtons, Next, Traces } from "./Cards";
import { TROUBLE } from "./client";
import { DayCards, DeedCard, LeaveCard } from "./Deeds";
import type { Keep } from "./keeps";
import { Pieces } from "./Pieces";
import { stepName } from "./read";
import { KeepChip } from "./Review";
import { mayKeep } from "./revise";
import { sharePicture, shareWords } from "./share";
import type { Opened } from "./Source";
import type { Turn } from "./talks";
import { asText } from "./tell";
import { Reviewed } from "./Reviewed";
import type { useTalk } from "./useTalk";
import { Looking, Verdict } from "./Verdict";

/** What it is doing while the answer is on its way. */
function Going({ turn }: { turn: Turn }) {
  const last = turn.steps.slice(-3);
  return (
    <div className="a2-steps px-1" role="status" aria-label={turn.shown.length ? "يكمل الجواب" : "يبحث في المصادر"}>
      {last.map((s, i) => <span className="a2-step a2-float" key={`${turn.steps.length}-${i}`}><Check className="is-ok" aria-hidden="true" /><span>{stepName(s)}{s.found.length ? `: ${arNum(s.found.length)}` : ""}</span></span>)}
      <span className="a2-step a2-float is-going"><Fingerprint aria-hidden="true" /><span>{turn.shown.length ? "يزن ما بقي" : turn.steps.length ? "يقرأ ويزن" : "يبحث في المصادر"}</span></span>
    </div>
  );
}

/** «وزنها الميزان: ٤»: how the answer was weighed, and the way to see it. */
const scaleLine = (t: Turn): string => {
  const n = t.weighed ?? 0, back = t.turnedBack ?? 0;
  const weighed = n === 1 ? "جملة واحدة بمصدرها" : n === 2 ? "جملتان بمصدريهما" : n <= 10 ? `${arNum(n)} جمل بمصادرها` : `${arNum(n)} جملة بمصادرها`;
  return `وزنها الميزان: ${weighed}${back ? `، وردّ ${back === 1 ? "واحدة" : arNum(back)}` : ""}`;
};

export type AnswerProps = {
  turn: Turn;
  /** The last of its talk: what may be asked next stands under it. */
  last: boolean;
  hands: Pick<ReturnType<typeof useTalk>, "undo" | "choose" | "letGo" | "again"> & { /** Athar reads the rest of a message; the page asks for leave first where it was not given. */ readOn?: (turn: string) => void };
  /** `straight`: past the phone's own front door. */
  send: (text: string, straight?: boolean) => void;
  open: (o: Opened) => void;
  behind: (turn: Turn) => void;
  go: (to: string) => void;
  keeps?: Keep[] | null;
  place: ReportPlace; about?: string;
};
export function Answer({ turn, last, hands: { undo, choose, letGo, again, readOn }, send, open, behind, go, keeps, place, about }: AnswerProps) {
  const trouble = turn.trouble ? TROUBLE[turn.trouble] : null, ended = turn.state !== "asking" && turn.state !== "leave", said = turn.shown.length > 0, phone = turn.by === "phone", read = turn.review === "done", going = turn.state === "asking" && (!phone || turn.review === "going");
  // While nothing has come, the steps alone say what is being done: no empty card stands under them.
  const something = !going || said || Boolean(turn.deeds?.length) || Boolean(turn.check);
  return (
    <>
      {going ? <Going turn={turn} /> : (turn.by === "athar" || read) && !turn.care ? <Traces turn={turn} /> : null}
      <div className={something ? "a2-card u-card p-4" : "sr-only"} aria-live="polite" aria-busy={turn.state === "asking"}>
        {turn.by === "librarian" ? (
          <div className="mb-4">
            {trouble ? <><h3 className="a2-lead">{trouble.title}</h3><p className="a2-words">{trouble.text}</p></> : null}
            {turn.care || turn.request ? null : <p className="a2-unknown mt-3"><LibraryBig className="me-1 inline h-4 w-4 text-(--a2-gold)" aria-hidden="true" /> {turn.check ? "أمين المكتبة: قارنتُه بالقرآن وكتب الحديث على جهازك. لم يشارك فيه ذكاء اصطناعي." : said || turn.titles?.length ? "أمين المكتبة: هذه أقرب النصوص إلى كلماتك في كتب التطبيق على جهازك. لم يشارك فيها ذكاء اصطناعي، وقد لا تكون جوابًا لسؤالك." : "أمين المكتبة: لم أجد في كتب التطبيق نصًّا قريبًا من كلماتك."}</p>}
          </div>
        ) : null}
        {turn.deeds?.length ? <div className={`a2-pieces${said ? " mb-4" : ""}`}>{turn.deeds.map((d) => <DeedCard key={d.id} deed={d} onUndo={() => undo(turn.id, d.id)} go={go} />)}</div> : null}
        {turn.cards ? <DayCards cards={turn.cards} go={go} choose={choose} /> : null}
        {turn.message && turn.state === "asking" && !turn.check ? <Looking /> : null}
        {turn.check && turn.message && !turn.care ? <Reviewed turn={turn} open={open} ask={(q) => send(q, true)} read={() => readOn?.(turn.id)} />
          : turn.check && !turn.care ? <Verdict check={turn.check} pictured={turn.pictured} open={open} ask={(q) => send(q, true)} /> : null}
        {turn.message && !turn.care ? null : <Pieces turn={turn} open={open} ask={send} />}
        {turn.state === "leave" && turn.needs ? <LeaveCard needs={turn.needs} onAnswer={(granted, always) => letGo(turn.id, granted, always)} /> : null}
        {phone && ended && (turn.deeds?.length || turn.cards || turn.check) ? <p className="a2-note mt-3">{read ? "قارن هاتفك آياتها وأحاديثها بكتبه، وقرأ الذكاء الاصطناعي بقية كلامها، ووُزن كل حكم فيه بمصدره." : turn.check ? `قارنها أثر بكتب التطبيق على هاتفك.${turn.review === "failed" || turn.review === "stopped" ? "" : " لم يُرسل شيء، ولم يشارك ذكاء اصطناعي."}` : turn.cards ? "قرأه أثر من سجلّك على هاتفك. لم يُرسل شيء، ولم يشارك ذكاء اصطناعي." : "على هاتفك وحده: لم يُرسل شيء، ولم يشارك ذكاء اصطناعي."}</p> : null}
        {turn.titles?.length ? (
          <section className="mt-4">
            <h3 className="a2-label">فتاوى رسمية قريبة، تُقرأ في موقع دار الإفتاء</h3>
            <ul>{turn.titles.map((t) => <li key={t.id} className="a2-row"><a href={t.url} target="_blank" rel="noopener noreferrer" className="a2-words flex min-h-9 items-center justify-between gap-3">{t.title}<ExternalLink size={15} className="shrink-0 text-(--a2-gold)" aria-hidden="true" /></a></li>)}</ul>
          </section>
        ) : null}
        {turn.care && ended ? <CareButtons ask={(text) => send(text, true)} /> : null}
        {turn.state === "stopped" ? <p className="a2-unknown mt-4">{said ? "أوقفت الجواب قبل أن يكتمل." : "أوقفت السؤال قبل أن يبدأ الجواب."}</p> : null}
        {turn.state === "failed" && turn.by === "athar" && trouble ? <p className="a2-unknown mt-4">{trouble.text} ما فوق هذا السطر وُزن قبل أن ينقطع.</p> : null}
        {turn.state === "failed" && turn.message ? <p className="a2-unknown">لم تُفتح كتب التطبيق الآن. أعد المحاولة بعد لحظات.</p> : null}
        {turn.state === "failed" && turn.by === "librarian" ? <p className="a2-unknown">ولم تُفتح كتب التطبيق الآن أيضًا.</p> : null}
        {ended && (turn.by === "athar" || read) && !turn.care && turn.weighed ? <button type="button" className="a2-scale mt-5" onClick={() => behind(turn)}><Fingerprint aria-hidden="true" /><span className="flex-1">{scaleLine(turn)}</span><span className="a2-note">كيف؟</span></button> : null}
        {ended && (!(phone && turn.shown.some((s) => s.piece.type === "ask")) || turn.cards) ? (
          <div className="a2-steps mt-4">
            {phone && !turn.message && !turn.shown.some((s) => s.piece.type === "ask") ? <button type="button" className="a2-chip" onClick={() => send(turn.question, true)}><MessagesSquare aria-hidden="true" /> لم أقصد هذا، اسأل أثر</button> : null}
            {keeps && mayKeep(turn) ? <KeepChip turn={turn} keeps={keeps} /> : null}
            {said && !turn.care && !turn.request && !phone ? (
              <>
                <button type="button" className="a2-chip" onClick={() => void writeClipboard(`${turn.question}\n\n${asText(turn)}`).then(() => toast.success("نُسخ الجواب"), () => toast.error("تعذّر النسخ"))}><Copy aria-hidden="true" /> نسخ</button>
                <button type="button" className="a2-chip" onClick={() => void shareWords(turn)}><Share2 aria-hidden="true" /> مشاركة</button>
                {turn.by === "athar" ? <button type="button" className="a2-chip" onClick={() => void sharePicture(turn).then((ok) => { if (!ok) toast.error("تعذّر صنع الصورة"); })}><ImageIcon aria-hidden="true" /> صورة</button> : null}
              </>
            ) : null}
            {read && !turn.care ? <button type="button" className="a2-chip" onClick={() => void writeClipboard(asText(turn)).then(() => toast.success("نُسخ ما قاله أثر"), () => toast.error("تعذّر النسخ"))}><Copy aria-hidden="true" /> نسخ</button> : null}
            {turn.state !== "done" || (turn.by === "librarian" && trouble?.again) ? <button type="button" className="a2-chip is-gold" onClick={() => again(turn.id)}><RotateCcw aria-hidden="true" /> أعد السؤال</button> : null}
            {(said && !phone) || turn.check ? <ReportReply answer={asText(turn, { links: true })} question={turn.question} place={place} about={about} className="a2-chip" /> : null}
          </div>
        ) : null}
      </div>
      {ended && !turn.care && last ? <Next list={turn.next ?? []} ask={send} /> : null}
    </>
  );
}
