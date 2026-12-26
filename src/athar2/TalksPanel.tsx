/** Past talks, kept on this device: open one, keep it on top, or remove it. Those of the first «أثر» stand under them, to be read. */
import * as React from "react";
import { Brain, ChevronLeft, Fingerprint, MessagesSquare, Pin, ShieldCheck, Trash2, X as XIcon } from "lucide-react";
import { SidePanel } from "@/components/ui/SidePanel";
import { askConfirm } from "@/lib/appDialogs";
import { arabicizeNumber } from "@/lib/formatNumber";
import { fold } from "../../supabase/functions/athar2/words";
import { clearOldTalks, listOldTalks, type OldTalk, OldTalksList, OldTalkSheet } from "./OldTalks";
import { KeptRow } from "./Review";
import { onWay } from "./running";
import { clearTalks, deleteTalk, getTalk, listTalks, saveTalk, type Talk } from "./talks";

const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
/** Under which day a talk stands, and what is still to be said of its time there. */
function when(at: number, now: number): { under: string; note: string } {
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000), d = new Date(at);
  if (days <= 1) return { under: days < 1 ? "اليوم" : "أمس", note: arabicizeNumber(d.toLocaleTimeString("ar-EG", { hour: "numeric", minute: "2-digit" })) };
  return days < 7 ? { under: "آخر سبعة أيام", note: d.toLocaleDateString("ar-EG", { weekday: "long" }) } : { under: "قبل ذلك", note: arabicizeNumber(d.toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" })) };
}
const CHECK = "رسالة: ", isCheck = (t: Talk): boolean => t.title.startsWith(CHECK) || t.turns[0]?.message !== undefined;

export function TalksPanel({ open, onClose, current, onOpen, onGone, onAbout, kept, onKept }: { open: boolean; onClose: () => void; current: string; onOpen: (id: string) => void; onGone: (id: string | null) => void; onAbout: () => void; kept: number; onKept: () => void }) {
  const [talks, setTalks] = React.useState<Talk[] | null>(null), [find, setFind] = React.useState("");
  const [older, setOlder] = React.useState<OldTalk[]>([]), [reading, setReading] = React.useState<OldTalk | null>(null);
  const read = React.useCallback(() => { void listTalks().then(setTalks); void listOldTalks().then(setOlder); }, []);
  React.useEffect(() => { if (open) read(); }, [open, read]);
  const going = React.useSyncExternalStore(onWay.subscribe, onWay.get, onWay.get), [now] = React.useState(() => Date.now());
  const wanted = find.trim(), like = fold(wanted), old = older.filter((t) => !wanted || t.title.includes(wanted) || t.said.some((m) => m.content.includes(wanted))), list = (talks ?? []).filter((t) => t.turns.length && (!wanted || [t.title, ...t.turns.flatMap((x) => [x.question, x.message ?? ""])].some((x) => (like ? fold(x).includes(like) : x.includes(wanted)))));
  const groups = new Map<string, Array<{ talk: Talk; note: string }>>();
  for (const talk of list) { const { under, note } = when(talk.updatedAt, Math.max(now, talk.updatedAt)), g = talk.pinned ? "المثبّتة" : under; groups.set(g, [...(groups.get(g) ?? []), { talk, note: talk.pinned && under !== "اليوم" ? `${under === "أمس" ? "أمس، " : ""}${note}` : note }]); }
  const remove = async (t: Talk) => { if (await askConfirm({ title: "حذف المحادثة؟", body: `«${t.title.replace(CHECK, "")}» ستُحذف من هذا الجهاز نهائيًا.`, confirmLabel: "احذف", danger: true })) { await deleteTalk(t.id); onGone(t.id); read(); } };
  const removeAll = async () => { if (await askConfirm({ title: "حذف كل المحادثات؟", body: `ستُحذف كل محادثاتك مع أثر من هذا الجهاز نهائيًا${older.length ? "، القديمة منها والجديدة" : ""}.${kept ? " أما ما حفظته للمراجعة فيبقى، وتحذفه من قائمته." : ""}`, confirmLabel: "احذفها كلها", danger: true })) { await clearTalks(); await clearOldTalks(); onGone(null); read(); } };
  const keep = async (t: Talk) => { const whole = await getTalk(t.id); if (whole) { await saveTalk({ ...whole, pinned: !t.pinned }); read(); } };
  return (
    <SidePanel open={open} onClose={onClose} label="محادثاتك مع أثر" className="a2 bg-(--bg)">
      <div className="flex h-full flex-col px-4 pb-6" dir="rtl" style={{ paddingTop: "calc(var(--sat, 0px) + 14px)" }}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="a2-lead">محادثاتك</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="grid h-11 w-11 place-items-center rounded-2xl border border-(--stroke)"><XIcon size={18} aria-hidden="true" /></button>
        </div>
        <button type="button" onClick={onAbout} className="mt-3 flex min-h-12 w-full items-center gap-3 rounded-2xl border border-(--a2-line) px-4 text-start"><Brain size={18} className="shrink-0 text-(--a2-gold)" aria-hidden="true" /><span className="a2-words flex-1 font-semibold">ما يعرفه أثر عنك</span><ChevronLeft size={16} className="shrink-0 opacity-45" aria-hidden="true" /></button>
        <KeptRow count={kept} onOpen={onKept} />
        <input enterKeyHint="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="ابحث في أسئلتك" aria-label="ابحث في أسئلتك" style={{ fontSize: "max(16px, 1rem)" }} className="form-field-readable mt-3 min-h-11 w-full rounded-2xl border border-(--stroke) bg-transparent px-4 text-(--fg) focus:outline-hidden" />
        <div className="mt-3 flex-1 overflow-y-auto">
          {[...groups].map(([name, rows]) => (
          <section key={name} aria-label={name} className="mb-4">
          <h3 className="a2-label">{name}</h3>
          <ul>
          {rows.map(({ talk: t, note }) => (
            <li key={t.id} className="a2-row flex items-center gap-1">
              <button type="button" onClick={() => { onOpen(t.id); onClose(); }} aria-current={t.id === current ? "true" : undefined} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-start">
                <span className="shrink-0 text-(--a2-gold)" aria-hidden="true">{going.some((g) => g.id === t.id) ? <Fingerprint size={19} className="a2-looking" /> : isCheck(t) ? <ShieldCheck size={19} /> : <MessagesSquare size={19} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="a2-words line-clamp-2 font-semibold leading-7!">{t.title.replace(CHECK, "") || "محادثة"}</span>
                  <span className="a2-note block">{going.some((g) => g.id === t.id) ? "يكتب أثر جوابه الآن…" : `${isCheck(t) ? "تحقّق، " : ""}${note}`}</span>
                </span>
              </button>
              <button type="button" onClick={() => void keep(t)} aria-pressed={!!t.pinned} aria-label={t.pinned ? "أزلها من الأعلى" : "ثبّتها في الأعلى"} className={`grid h-11 w-11 place-items-center rounded-2xl ${t.pinned ? "text-(--a2-gold)" : "text-(--muted)"}`}><Pin size={17} aria-hidden="true" /></button>
              <button type="button" onClick={() => void remove(t)} aria-label={`احذف «${t.title.replace(CHECK, "")}»`} className="grid h-11 w-11 place-items-center rounded-2xl text-(--muted)"><Trash2 size={17} aria-hidden="true" /></button>
            </li>
          ))}
          </ul>
          </section>
          ))}
          {talks && !list.length && !(wanted && old.length) ? <p className="a2-words py-6 text-center">{wanted ? "لا سؤال فيه هذه الكلمات." : "لم تسأل أثر بعد. أول سؤال لك سيبقى هنا."}</p> : null}
          {old.length ? <OldTalksList list={old} onOpen={setReading} onGone={read} /> : null}
        </div>
        {talks?.length || older.length ? <button type="button" onClick={() => void removeAll()} className="a2-note mt-2 min-h-11 underline underline-offset-4">احذف كل المحادثات</button> : null}
      </div>
      <OldTalkSheet talk={reading} onClose={() => setReading(null)} />
    </SidePanel>
  );
}
