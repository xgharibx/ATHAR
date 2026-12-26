/**
 * «راجعها لاحقًا»: a kept answer comes back as its question. The person tries
 * to remember, opens the answer with its sources, and says how well they knew
 * it; that sets the day it returns. One at a time, over the page's own living
 * scene, with a way back from the last choice.
 */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { BellRing, CalendarClock, Check, ChevronLeft, Eye, Trash2, Undo2, X } from "lucide-react";
import { toast } from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import { TimeField } from "@/components/ui/Pickers";
import { useOnBody } from "@/hooks/useOnBody";
import { useBackClose } from "@/lib/backStack";
import { arNum } from "@/lib/formatNumber";
import { format12h } from "@/lib/prayerSchedule";
import { useScrollLock } from "@/lib/scrollLock";
import { Capacitor } from "@capacitor/core";
import type { Grade } from "@/quran2/hifz/fsrs";
import { dropKeep, type Keep, putKeep } from "./keeps";
import { Pieces } from "./Pieces";
import { hushRecital } from "./recital";
import { dueOf, graded, GRADES, keepOf, KEEPS_MOST, listOf, questions, whenBack, wouldReturn } from "./revise";
import { readWish, saveWish, syncReviseReminder } from "./reviseReminder";
import { type Opened, SheetHead } from "./Source";
import type { Turn } from "./talks";

/** The answer as the page draws it, without what was asked back then. */
const asTurn = (k: Keep): Turn => ({ id: k.id, question: k.question, at: k.at, by: k.by, state: "done", steps: [], items: k.items, shown: k.shown.filter((s) => s.piece.type !== "ask") });
const dayOf = (at: number): string => new Date(at).toLocaleDateString("ar-EG-u-nu-arab", { day: "numeric", month: "long" });

function Session({ list, open, onClose }: { list: Keep[]; open: (source: Opened) => void; onClose: () => void }) {
  const [queue, setQueue] = React.useState(() => dueOf(list)), [at, setAt] = React.useState(0), [shown, setShown] = React.useState(false), [last, setLast] = React.useState<Keep | null>(null), ref = React.useRef<HTMLDivElement>(null), first = React.useRef<HTMLButtonElement>(null);
  const one = queue[at], over = !one, all = queue.length;
  useBackClose(true, onClose, { ref }); useScrollLock(true); useOnBody("sheet", "open");
  React.useEffect(() => { document.body.classList.add("a2-voice-on"); return () => { document.body.classList.remove("a2-voice-on"); hushRecital(); }; }, []);
  React.useLayoutEffect(() => { const s = ref.current; s?.toggleAttribute("data-full", s.scrollHeight > s.clientHeight + 4); });
  React.useEffect(() => { ref.current?.scrollTo?.({ top: 0 }); first.current?.focus({ preventScroll: true }); }, [at, shown]);
  const grade = async (g: Grade) => {
    if (!one) return;
    hushRecital();
    const next = graded(one, g);
    if (!(await putKeep(next))) { toast.error("تعذّر حفظ مراجعتك. أعد المحاولة."); return; }
    // Touched twice in haste, it is still one choice: the next question is not passed over.
    setQueue((q) => q.map((k) => (k.id === one.id ? next : k))); setLast(one); setShown(false); setAt(at + 1);
  };
  const back = async () => { if (!last) return; hushRecital(); await putKeep(last); setQueue((q) => q.map((k) => (k.id === last.id ? last : k))); setAt(at - 1); setShown(true); setLast(null); };
  // Of those just gone through, the first to return; and where none was due, the first of all.
  const would = one ? wouldReturn(one) : null, soonest = over ? (all ? queue : list).map((k) => k.due).sort()[0] : undefined;
  return (
    <Dialog.Root open onOpenChange={(now) => { if (!now) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Content ref={ref} dir="rtl" className="a2 a2-voice a2-review" aria-describedby={undefined} onOpenAutoFocus={(e) => { e.preventDefault(); first.current?.focus({ preventScroll: true }); }} onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()} data-no-swipe>
          <Dialog.Title className="sr-only">راجعها لاحقًا</Dialog.Title>
          <div className="a2-review-top">
            <p className="a2-voice-doing a2-float" role="status">{over ? (all ? "تمّت مراجعة اليوم" : "لا شيء اليوم") : `${arNum(at + 1)} من ${arNum(all)}`}</p>
            <div className="a2-share" aria-hidden="true"><b style={{ width: `${all ? (Math.min(at, all) / all) * 100 : 100}%` }} /></div>
          </div>
          <div className="a2-voice-mid">
            {one ? (
              <>
                <section className="a2-card u-card a2-voice-card" aria-label="السؤال">
                  <p className="a2-label">{shown ? "السؤال" : "تذكّر الجواب، ثم افتحه"}</p>
                  <h2 className="a2-review-asked">{one.question}</h2>
                  <p className="a2-note">حفظته في {dayOf(one.at)}</p>
                </section>
                {shown ? (
                  <section className="a2-card u-card w-full p-4" aria-label="الجواب">
                    <Pieces turn={asTurn(one)} open={open} ask={() => undefined} bare />
                    {one.by === "librarian" ? <p className="a2-note mt-3">أقرب ما وجده أمين المكتبة في كتب التطبيق، دون ذكاء اصطناعي، وقد لا يكون جوابًا لسؤالك.</p> : null}
                  </section>
                ) : <button ref={first} type="button" className="a2-review-show" onClick={() => setShown(true)}><Eye aria-hidden="true" /> أرني الجواب</button>}
              </>
            ) : (
              <section className="a2-card u-card a2-voice-card">
                <span className="a2-sign is-ok" aria-hidden="true"><Check /></span>
                <h2 className="a2-review-asked">{all ? `راجعت ${questions(all).replace("سؤال واحد", "سؤالًا واحدًا").replace("سؤالان", "سؤالين")}` : list.length ? "لا شيء حان وقته الآن" : "لم تحفظ شيئًا للمراجعة بعد"}</h2>
                {soonest ? <p className="a2-words">أقرب ما يعود {all ? "منها " : ""}{whenBack(soonest)}.</p> : null}
              </section>
            )}
          </div>
          <div className="a2-voice-end a2-review-end">
            {one && shown && would ? (
              <div className="a2-grades" role="group" aria-label="كيف كان تذكّرك؟">
                <p className="a2-review-how a2-float">كيف كان تذكّرك؟</p>
                {GRADES.map(([g, name]) => <button key={g} type="button" className={`a2-grade${g === 3 ? " is-good" : ""}`} onClick={() => void grade(g)}><strong>{name}</strong><span>{would[g]}</span></button>)}
              </div>
            ) : null}
            <div className="flex justify-center gap-3">
              {last ? <button type="button" className="a2-voice-btn a2-float" onClick={() => void back()}><Undo2 aria-hidden="true" /> تراجع</button> : null}
              <button ref={over ? first : undefined} type="button" className="a2-voice-btn a2-float is-end" onClick={onClose}>{over ? <Check aria-hidden="true" /> : <X aria-hidden="true" />} {over ? "حسنًا" : "إنهاء"}</button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
/** `keeps`: as they were when it was opened; those that are due then are gone through. */
export function ReviewStage({ open: shown, keeps, ...rest }: { open: boolean; keeps: Keep[]; onClose: () => void; source: (s: Opened) => void }) {
  return shown ? <Session list={keeps} open={rest.source} onClose={rest.onClose} /> : null;
}

/** Under an answer: keeps it, or lets it go. The first time, it asks whether to be reminded. */
export function KeepChip({ turn, keeps }: { turn: Turn; keeps: Keep[] }) {
  const kept = keeps.find((k) => k.id === turn.id), [asks, setAsks] = React.useState(false), gone = React.useRef<Keep | null>(null);
  // Asked again, and answered by another: what was kept follows.
  React.useEffect(() => { if (kept && kept.by !== turn.by) void putKeep({ ...kept, by: turn.by, shown: turn.shown, items: turn.items }); }, [kept, turn]);
  const press = async () => {
    if (kept) { setAsks(false); gone.current = await dropKeep(turn.id); toast("لن تعود للمراجعة."); return; }
    // Let go by mistake and kept again: it returns when it would have.
    const again = gone.current ?? keepOf(turn);
    if (keeps.length >= KEEPS_MOST || !(await putKeep(again))) { toast.error("لم يتسع المكان لحفظها. احذف شيئًا مما حفظته."); return; }
    toast.success(`حُفظت. تعود ${whenBack(again.due)} إن شاء الله.`); setAsks(Capacitor.isNativePlatform() && !readWish().on && !keeps.length);
  };
  const remind = async () => { saveWish({ ...readWish(), on: true }); setAsks(false); if (!(await syncReviseReminder([...keeps.filter((k) => k.id !== turn.id), keepOf(turn)], { ask: true }))) { saveWish({ ...readWish(), on: false }); toast.error("لم يسمح الهاتف لأثر بالتذكير."); } else toast.success("سأذكّرك يوم تعود."); };
  return (
    <>
      <button type="button" className={`a2-chip${kept ? " is-gold" : ""}`} aria-pressed={Boolean(kept)} onClick={() => void press()}><CalendarClock aria-hidden="true" /> {kept ? `تعود ${whenBack(kept.due)}` : "راجعها لاحقًا"}</button>
      {asks ? <span className="a2-asks"><span className="a2-note">أذكّرك يوم تعود؟</span><button type="button" className="a2-chip is-gold min-h-11!" onClick={() => void remind()}>نعم، {format12h(readWish().time)}</button><button type="button" className="a2-chip min-h-11!" onClick={() => setAsks(false)}>لا</button></span> : null}
    </>
  );
}

/** What is inside the sheet. It begins anew each time the sheet opens: the reminder may have been turned on elsewhere meanwhile. */
function KeptList({ keeps, onReview }: { keeps: Keep[]; onReview: () => void }) {
  const [wish, setWish] = React.useState(readWish), [gone, setGone] = React.useState<Keep | null>(null), due = dueOf(keeps).length, phone = Capacitor.isNativePlatform();
  const change = async (next: typeof wish) => { saveWish(next); setWish(next); if (!(await syncReviseReminder(keeps, { ask: next.on && !wish.on })) && next.on) { const off = { ...next, on: false }; saveWish(off); setWish(off); toast.error("لم يسمح الهاتف لأثر بالتذكير."); } };
  return (
    <div className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl">
      <Dialog.Description className="a2-words">{keeps.length ? "أجوبة اخترت أن تتذكّرها، على جهازك وحده. ما تتقنه يبتعد موعده، وما تنساه يعود غدًا." : "لم تحفظ شيئًا بعد. المس «راجعها لاحقًا» تحت أي جواب تحب أن تتذكّره، فيعود إليك سؤاله غدًا، ثم بعد أيام."}</Dialog.Description>
      {due ? <button type="button" className="mt-4 min-h-12 w-full rounded-2xl bg-(--accent) a2-btn px-4 font-bold text-(--on-accent)" onClick={onReview}>راجع الآن: {questions(due)}</button> : null}
      {phone && keeps.length ? (
        <div className="a2-row mt-3 flex flex-wrap items-center gap-3">
          <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3"><input type="checkbox" className="a2-check" checked={wish.on} onChange={(e) => void change({ ...wish, on: e.target.checked })} /><span className="a2-words"><BellRing className="me-1 inline h-4 w-4 text-(--a2-gold)" aria-hidden="true" /> ذكّرني يوم يعود شيء</span></label>
          {wish.on ? <TimeField value={wish.time} onChange={(e) => { if (/^\d{2}:\d{2}$/.test(e.target.value)) void change({ ...wish, time: e.target.value }); }} aria-label="وقت التذكير" className="a2-chip is-gold min-h-11!" /> : null}
        </div>
      ) : null}
      {gone ? <p className="a2-unknown mt-4 flex items-center gap-3" role="status"><span className="min-w-0 flex-1">حُذف «{gone.question}».</span><button type="button" className="a2-chip is-gold min-h-11!" onClick={() => { void putKeep(gone); setGone(null); }}><Undo2 aria-hidden="true" /> تراجع</button></p> : null}
      <ul className="mt-2">
        {listOf(keeps).map((k) => (
          <li key={k.id} className="a2-row flex items-center gap-2">
            <span className="min-w-0 flex-1"><span className="a2-words block font-semibold">{k.question}</span><span className="a2-note block">{whenBack(k.due) === "اليوم" ? "حان وقتها" : `تعود ${whenBack(k.due)}`}</span></span>
            <button type="button" onClick={() => void dropKeep(k.id).then(setGone)} aria-label={`احذف «${k.question}»`} className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-(--muted)"><Trash2 size={17} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
/** «ما حفظته للمراجعة»: all of them, when each returns, and the reminder. */
export function KeptSheet({ open, keeps, onClose, onReview }: { open: boolean; keeps: Keep[]; onClose: () => void; onReview: () => void }) {
  return (
    <Modal open={open} onClose={onClose} ariaLabel="ما حفظته للمراجعة" portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <SheetHead onClose={onClose}><h2 className="a2-lead">ما حفظته للمراجعة</h2></SheetHead>
      <KeptList keeps={keeps} onReview={onReview} />
    </Modal>
  );
}
/** A row that leads to them, in the list of past talks. */
export function KeptRow({ count, onOpen }: { count: number; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-2xl border border-(--stroke) px-4 text-start"><CalendarClock size={18} className="shrink-0 text-(--a2-gold)" aria-hidden="true" /><span className="a2-words flex-1 font-semibold">ما حفظته للمراجعة{count ? <span className="a2-note ms-2">{questions(count)}</span> : null}</span><ChevronLeft size={16} className="shrink-0 opacity-45" aria-hidden="true" /></button>;
}
