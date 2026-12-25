/** The page before the first question: what there is for this person now, read on their phone alone, and things to ask. */
import * as React from "react";
import { CalendarClock, CalendarHeart, ChevronLeft, Fingerprint, LayoutGrid, type LucideIcon, MessagesSquare, Mic, Undo2, Watch } from "lucide-react";
import { getLocalDateKey } from "@/lib/dayBoundaries";
import { arCount } from "@/lib/formatNumber";
import { useListenStore } from "@/lib/listen/store";
import { PRAYER_LABELS, type PrayerTimings } from "@/lib/prayerSchedule";
import { type OutsidePrayer, undoOutside, useOutsidePrayers } from "@/lib/outsidePrayers";
import { useNoorStore } from "@/store/noorStore";
import { FRIDAY, fridayDue } from "./fridays";
import type { Keep } from "./keeps";
import { offersFor } from "./offers";
import { dueOf, questions } from "./revise";
import { onWay } from "./running";
import { listTalks } from "./talks";

const TRY = ["ينفع أطلع زكاة الفطر فلوس؟", "القنوت في الفجر، ماذا تقول المذاهب الأربعة؟", "«حب الوطن من الإيمان»، هل هو حديث؟", "كم زكاة ٢٠٠ ألف جنيه مرّ عليها عام؟", "ذكّرني بالضحى كل يوم الساعة ٩ صباحًا"];

const PLACES: Record<OutsidePrayer["from"], { icon: LucideIcon; where: string }> = { widget: { icon: LayoutGrid, where: "من الشاشة الرئيسية" }, watch: { icon: Watch, where: "من الساعة" }, siri: { icon: Mic, where: "بصوتك، مع سيري" } };

const AGO = (ms: number): string => { const m = Math.round(ms / 60_000); return m < 2 ? "قبل لحظات" : m < 60 ? `قبل ${arCount(m, { one: "دقيقة", two: "دقيقتين", few: "دقائق" })}` : m < 90 ? "قبل ساعة" : `قبل ${arCount(Math.round(m / 60), { one: "ساعة", two: "ساعتين", few: "ساعات" })}`; };
/** The last talk is one touch away, and an answer that is still being written says so. The page itself always opens empty. */
function GoOn({ open }: { open: (id: string) => void }) {
  const going = React.useSyncExternalStore(onWay.subscribe, onWay.get, onWay.get), [last, setLast] = React.useState<{ id: string; title: string; at: number } | null>(null), writing = going.map((g) => g.id).join();
  React.useEffect(() => { let here = true; void listTalks().then((all) => { const t = all.filter((x) => x.turns.length).sort((a, b) => b.updatedAt - a.updatedAt)[0]; if (here) setLast(t && Date.now() - t.updatedAt < 24 * 3_600_000 ? { id: t.id, title: t.title, at: t.updatedAt } : null); }); return () => { here = false; }; }, [writing]);
  const rows = [...going.map((g) => ({ ...g, note: "يكتب أثر جوابه الآن…", now: true })), ...(last && !going.some((g) => g.id === last.id) ? [{ ...last, note: `${/^رسالة: /.test(last.title) ? "آخر ما تحقّقت منه" : "آخر محادثة"}، ${AGO(Date.now() - last.at)}`, now: false }] : [])].slice(0, 2);
  return rows.length ? (
    <div className="a2-card u-card p-2">
      {rows.map((r) => (
        <button type="button" key={r.id} onClick={() => open(r.id)} className="a2-offer" aria-label={`${r.now ? "" : "أكمل: "}${r.title.replace(/^رسالة: /, "")}`}>
          <span className="a2-tile" aria-hidden="true">{r.now ? <Fingerprint className="a2-looking" /> : <MessagesSquare />}</span>
          <span className="min-w-0 flex-1"><strong className="a2-words line-clamp-1 font-semibold">{r.title.replace(/^رسالة: /, "")}</strong><span className="a2-note block">{r.note}</span></span>
          <ChevronLeft className="h-4 w-4 shrink-0 text-(--muted)" aria-hidden="true" />
        </button>
      ))}
    </div>
  ) : null;
}

/** What waits for them today, above the rest: the week, on its Friday, and what they asked to be asked about again. */
function Waiting({ keeps, send, review }: { keeps: Keep[]; send: (text: string) => void; review: () => void }) {
  const due = dueOf(keeps), friday = fridayDue();
  const row = (Icon: LucideIcon, name: string, note: string, act: () => void) => (
    <button type="button" key={name} onClick={act} className="a2-offer is-today">
      <span className="a2-tile" aria-hidden="true"><Icon /></span>
      <span className="min-w-0 flex-1"><strong className="a2-words block font-semibold">{name}</strong><span className="a2-note line-clamp-1">{note}</span></span>
      <ChevronLeft className="h-4 w-4 shrink-0 text-(--muted)" aria-hidden="true" />
    </button>
  );
  return friday || due.length ? (
    <div className="a2-card u-card p-2">
      {friday ? row(CalendarHeart, FRIDAY, "أسبوعك كما سجّلته، ونصّ يناسبه، وخطوة صغيرة", () => send(FRIDAY)) : null}
      {due.length ? row(CalendarClock, `${questions(due.length)} للمراجعة`, due[0]!.question, review) : null}
    </div>
  ) : null;
}

export function Welcome({ timings, send, keeps, review, open }: { timings?: PrayerTimings; send: (text: string) => void; keeps: Keep[]; review: () => void; /** Opens a talk by its id. */ open: (id: string) => void }) {
  const prayed = useNoorStore((s) => s.prayerLog[getLocalDateKey(new Date())]) ?? {}, heard = useListenStore((s) => s.history[0]?.track.title ?? null), outside = useOutsidePrayers();
  return (
    <>
      <GoOn open={open} />
      <Waiting keeps={keeps} send={send} review={review} />
      <div className="a2-card u-card p-2">
        <h2 className="a2-note px-3 pt-1.5">لك الآن، من هاتفك وحده</h2>
        {offersFor({ timings, prayed, heard, told: fridayDue() }).map(({ icon: Icon, name, note, say }) => (
          <button type="button" key={say} onClick={() => send(say)} className="a2-offer">
            <span className="a2-tile" aria-hidden="true"><Icon /></span>
            <span className="min-w-0 flex-1"><strong className="a2-words block font-semibold">{name}</strong><span className="a2-note block">{note}</span></span>
            <ChevronLeft className="h-4 w-4 shrink-0 text-(--muted)" aria-hidden="true" />
          </button>
        ))}
      </div>
      {outside.length ? (
        <div className="a2-card u-card p-2">
          <h2 className="a2-note px-3 pt-1.5">سُجّل من خارج أثر</h2>
          {outside.slice(0, 5).map((one) => {
            const { icon: Icon, where } = PLACES[one.from], name = `صلاة ${PRAYER_LABELS[one.prayer]} ${one.day === getLocalDateKey(new Date()) ? "اليوم" : "أمس"}`;
            return (
              <div key={`${one.day}${one.prayer}`} className="a2-offer">
                <span className="a2-tile" aria-hidden="true"><Icon /></span>
                <span className="min-w-0 flex-1"><strong className="a2-words block font-semibold">{name}</strong><span className="a2-note block">{where}</span></span>
                <button type="button" className="a2-chip is-gold min-h-11! shrink-0" onClick={() => undoOutside(one)} aria-label={`تراجع عن ${name}`}><Undo2 aria-hidden="true" /> تراجع</button>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="a2-card u-card p-2">
        <h2 className="a2-note px-3 pt-1.5">أو جرّب أن تسأل</h2>
        {TRY.map((q) => <button type="button" key={q} onClick={() => send(q)} className="a2-words flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 py-1.5 text-start active:bg-(--a2-soft)"><Fingerprint className="h-4 w-4 shrink-0 text-(--a2-gold)" aria-hidden="true" /> {q}</button>)}
      </div>
    </>
  );
}
