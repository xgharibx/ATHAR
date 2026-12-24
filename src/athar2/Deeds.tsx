/** What was done in the app, the person's own day, and the leave to send a line of it. */
import * as React from "react";
import { AlarmClock, AlarmClockOff, BookMarked, BookOpen, BookOpenText, Brain, Check, CircleAlert, CircleDot, ListChecks, type LucideIcon, Pause, Play, Radio, ScrollText, Sun, SunMoon, Timer, Type, Undo2 } from "lucide-react";
import type { ActionName, RecordName } from "../../supabase/functions/athar2/phone";
import { useListenPlayer } from "@/lib/listen/useListen";
import { setSleepTimer, toggleListen } from "@/lib/listen/player";
import { surahSize } from "./understand";
import { getRadioState, subscribeRadio, toggleRadio } from "@/lib/radioPlayer";
import { notifyCustomReminderPermissionChange } from "@/lib/customReminderNotifications";
import { askToRing, type WakeStatus, wakeStatus } from "@/lib/wakeAlarm";
import { Drawing } from "./Cards";
import type { DayCard } from "./day";
import { type Prayer } from "./names";
import type { Order } from "../../supabase/functions/athar2/phone";
import { type Deed, mayTakeBack } from "./hand";

const ICON: Record<ActionName, LucideIcon> = {
  play_surah: Play, play_radio: Radio, pause: Pause, resume: Play, sleep_timer: Timer, open_surah: BookOpenText, open_page: BookOpen, continue_reading: BookOpenText, open_tafsir: ScrollText, bookmark_ayah: BookMarked, log_pages: BookOpen, set_khatma: ListChecks, finish_wird: Check,
  log_prayer: Check, log_qadaa: Check, owe_qadaa: ListChecks, log_wird: Check, open_sebha: CircleDot, open_adhkar: Sun, add_reminder: AlarmClock, pause_reminder: AlarmClockOff, remove_reminder: AlarmClockOff, look: SunMoon, text_size: Type, open_section: BookOpen, remember: Brain,
};
type Go = (to: string) => void;
const Rows = ({ rows }: { rows: Array<[string, string]> }) => <table className="a2-sum mt-1"><tbody>{rows.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody></table>;

type Live = { on: boolean; words: string; turn: () => void } | null;
/** The recitation, or the radio, as it is now, whatever happened to it since. Null when something else is playing, or nothing. */
function useLive(deed: Deed): Live {
  const { current, status, error } = useListenPlayer(), radio = React.useSyncExternalStore(subscribeRadio, () => { const r = getRadioState(); return r.loading ? "loading" : r.playing ? "playing" : "idle"; }, () => "idle");
  if (deed.state !== "done" || !deed.live) return null;
  if (deed.live === "radio") return { on: radio !== "idle", words: radio === "loading" ? "يُحضَّر…" : radio === "playing" ? "يعمل الآن" : "متوقف", turn: toggleRadio };
  if (!current || !deed.says.startsWith(current.title)) return null;
  const on = status === "playing" || status === "loading";
  return { on, words: status === "error" ? error ?? "تعذّر التشغيل. تحقّق من اتصالك." : status === "loading" ? "تُحضَّر…" : on ? "تعمل الآن" : "متوقفة مؤقتًا", turn: toggleListen };
}

/** Taking back what plays is stopping it, unless something was playing before it, which then goes on. */
const stops = ({ undo }: Deed): string | null => (undo?.kind === "resumed" || (undo?.kind === "played" && !undo.was && undo.radio === null) ? "أوقفها" : undo?.kind === "radio" && !undo.was ? "أوقفه" : null);
const HALF_HOUR = 30;
/** What is being recited, as it goes: whose voice, how far, and when it stops. */
function PlayerCard({ deed, live, onUndo, go }: { deed: Deed; live: NonNullable<Live>; onUndo: () => void; go: Go }) {
  const { positionMs, durationMs, sleep } = useListenPlayer(), [name = deed.says, voice = ""] = deed.says.split(" بصوت "), surah = Number(deed.order.args.surah) || 0, letter = name.replace(/^سورة /, "").replace(/^ال(?=.{2,})/, "").charAt(0), stopping = sleep.mode === "time";
  return (
    <section className="a2-deed is-player" aria-label={deed.says}>
      <div className="flex items-center gap-3">
        <span className="a2-art" aria-hidden="true">{letter}</span>
        <p className="min-w-0 flex-1" role="status"><strong className="a2-words block font-bold">{name}</strong><span className="a2-note block">{[voice, live.words].filter(Boolean).join("، ")}</span></p>
        <button type="button" className="a2-play" onClick={live.turn} aria-label={live.on ? "إيقاف مؤقت" : "تشغيل"}>{live.on ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>
      </div>
      <div className="a2-share mt-3" aria-hidden="true"><b style={{ width: `${durationMs ? Math.min(100, (positionMs / durationMs) * 100) : 0}%` }} /></div>
      <div className="a2-steps mt-3">
        {mayTakeBack(deed) ? <button type="button" className="a2-chip is-gold min-h-11!" onClick={onUndo}><Undo2 aria-hidden="true" /> {stops(deed) ?? "تراجع"}</button> : null}
        <button type="button" className={`a2-chip min-h-11!${stopping ? " is-gold" : ""}`} aria-pressed={stopping} onClick={() => setSleepTimer(stopping ? 0 : HALF_HOUR)}><Timer aria-hidden="true" /> {stopping ? "ستتوقف بعد حين" : "أوقفها بعد ٣٠ دقيقة"}</button>
        {surah && surahSize(surah) ? <button type="button" className="a2-chip min-h-11!" onClick={() => go(`/quran/read/${surah}`)}><BookOpen aria-hidden="true" /> اقرأ معها</button> : null}
        {deed.open ? <button type="button" className="a2-chip min-h-11!" onClick={() => go(deed.open!.to)}>كل القرّاء</button> : null}
      </div>
    </section>
  );
}

/** One thing that was done, or why it was not, with its way back. */
export function DeedCard({ deed, onUndo, go }: { deed: Deed; onUndo: () => void; go: Go }) {
  const live = useLive(deed);
  return live && deed.live === "surah" ? <PlayerCard deed={deed} live={live} onUndo={onUndo} go={go} /> : <PlainDeed deed={deed} now={live} onUndo={onUndo} go={go} />;
}
/** Whether it will really ring, said as this phone is now: it changes when the person comes back from the settings. */
function Rings() {
  const [now, setNow] = React.useState<WakeStatus | null>(null), before = React.useRef<boolean | null>(null);
  React.useEffect(() => {
    let gone = false;
    const look = () => void wakeStatus().then((s) => { if (gone) return; setNow(s); if (s.may && before.current === false) notifyCustomReminderPermissionChange(); before.current = s.may; });
    const seen = () => { if (document.visibilityState === "visible") look(); };
    look();
    window.addEventListener("athar-app-resume", look); document.addEventListener("visibilitychange", seen);
    return () => { gone = true; window.removeEventListener("athar-app-resume", look); document.removeEventListener("visibilitychange", seen); };
  }, []);
  if (!now) return null;
  if (now.may) return <p className="a2-note" role="status">يرنّ كالمنبّه حتى تُوقفه، ولو كان الهاتف صامتًا.</p>;
  if (!now.can) return <p className="a2-note" role="status">لا يستطيع أثر أن يرنّ كالمنبّه هنا، فسيصلك تنبيه عادي. اضبط منبّه الهاتف أيضًا.</p>;
  return (
    <>
      <p className="a2-note" role="status">لم تسمح لأثر بعد بأن يرنّ كالمنبّه. وإلى أن تسمح، يصلك تنبيه عادي.</p>
      <button type="button" className="a2-chip is-gold min-h-11! mt-2" onClick={() => void askToRing().then(() => wakeStatus()).then((s) => { setNow(s); if (s.may) notifyCustomReminderPermissionChange(); before.current = s.may; })}><AlarmClock aria-hidden="true" /> اسمح بالمنبّه</button>
    </>
  );
}

function PlainDeed({ deed, now, onUndo, go }: { deed: Deed; now: Live; onUndo: () => void; go: Go }) {
  const { state, says, note, rows, open } = deed, back = mayTakeBack(deed), Icon = state === "failed" ? CircleAlert : ICON[deed.order.action] ?? Check;
  return (
    <section className={`a2-deed${state === "undone" ? " is-undone" : ""}`} aria-label={says || "يعمل"}>
      {now ? <button type="button" className="a2-deed-icon is-live" onClick={now.turn} aria-label={now.on ? "إيقاف مؤقت" : "تشغيل"}>{now.on ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button> : <span className="a2-deed-icon" aria-hidden="true"><Icon /></span>}
      <div className="min-w-0 flex-1">
        <p className="a2-words font-semibold" role="status">{state === "doing" ? "لحظة…" : says}</p>
        {state === "undone" ? <p className="a2-note">أُلغي، وعاد كل شيء كما كان.</p> : (
          <>
            {now ? <p className="a2-note" role="status">{now.words}</p> : null}
            {rows?.length ? <Rows rows={rows} /> : null}
            {note ? <p className="a2-note">{note}</p> : null}
            {deed.live === "wake" && state === "done" ? <Rings /> : null}
            {back || open ? (
              <div className="a2-steps mt-2">
                {open ? <button type="button" className="a2-chip min-h-11!" onClick={() => go(open.to)}>{open.label}</button> : null}
                {back ? <button type="button" className="a2-chip is-gold min-h-11!" onClick={onUndo}><Undo2 aria-hidden="true" /> {stops(deed) ?? "تراجع"}</button> : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

/** Prayers of the week that were not recorded, as a debt to be made up: only when the person says they were not prayed. */
const owed = (missed: DayCard["missed"]): Order[] => (["fajr", "dhuhr", "asr", "maghrib", "isha"] as Prayer[]).flatMap((prayer) => (missed?.[prayer] ? [{ action: "owe_qadaa" as const, args: { prayer, count: missed[prayer] } }] : []));

/** A record of the person's, read on the phone for them alone. */
export function DayCards({ cards, go, choose }: { cards: DayCard[]; go: Go; choose: (question: string, orders: Order[]) => void }) {
  return (
    <div className="a2-pieces">
      {cards.map((c) => {
        const drawn = Boolean(c.week ?? c.parts ?? c.strip), debts = owed(c.missed);
        return (
          <section key={c.record} aria-label={c.title}>
            {c.lead ? <p className="a2-lead mb-2">{c.lead}</p> : null}
            <div className="a2-box">
              <h3 className="a2-label">{c.title}</h3>
              <Drawing week={c.week} share={c.share} parts={c.parts} strip={c.strip} calm={Boolean(c.told)} />
              {drawn || !c.rows.length ? null : <Rows rows={c.rows} />}
            </div>
            <div className="a2-steps mt-2">
              {debts.length ? <button type="button" className="a2-chip is-gold min-h-11!" onClick={() => choose("لم أصلّ ما لم يُسجَّل هذا الأسبوع، أضفه إلى القضاء", debts)}>لم أصلّها، أضفها إلى القضاء</button> : null}
              <button type="button" className="a2-chip min-h-11!" onClick={() => go(c.to)}>{c.more}</button>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Before a record leaves the phone: the very words that would go, and the person's yes or no to each. */
export function LeaveCard({ needs, onAnswer }: { needs: DayCard[]; onAnswer: (granted: RecordName[], always: boolean) => void }) {
  const [out, setOut] = React.useState<ReadonlySet<RecordName>>(new Set()), [always, setAlways] = React.useState(false);
  const granted = needs.map((c) => c.record).filter((r) => !out.has(r)), flip = (r: RecordName) => setOut((s) => { const next = new Set(s); if (!next.delete(r)) next.add(r); return next; });
  return (
    <section className="a2-box" aria-label="إذن بإرسال شيء من سجلّك">
      <h3 className="a2-lead">ليجيبك أثر، يحتاج أن يرى هذا من سجلّك</h3>
      <p className="a2-note mt-1">هذا نصّ ما سيُرسل إلى OpenAI مع سؤالك، بحروفه:</p>
      <ul className="mt-1">
        {needs.map((c) => (
          <li key={c.record} className="a2-row">
            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input type="checkbox" className="a2-check mt-2" checked={!out.has(c.record)} onChange={() => flip(c.record)} />
              <span><span className="a2-label block">{c.title}</span><q className="a2-words">{c.line}</q></span>
            </label>
          </li>
        ))}
      </ul>
      <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" className="a2-check" checked={always} onChange={(e) => setAlways(e.target.checked)} /><span className="a2-note text-(--fg)!">تذكّر اختياري، ولا تسألني عن هذا مرة أخرى</span></label>
      <div className="mt-2 grid gap-2">
        <button type="button" disabled={!granted.length} className="min-h-12 rounded-2xl bg-(--accent) a2-btn px-4 font-bold text-(--on-accent) disabled:opacity-45" onClick={() => onAnswer(granted, always)}>أرسلها وأجبني</button>
        <button type="button" className="min-h-12 rounded-2xl border border-(--stroke) a2-btn px-4 font-semibold" onClick={() => onAnswer([], always)}>أجبني من دونها</button>
      </div>
    </section>
  );
}
