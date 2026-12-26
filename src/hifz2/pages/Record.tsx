/**
 * «محضر العرض»: the page as it was recited, with every mark where it fell; four numbers;
 * what was said beside what is here; and one button, to recite those places alone.
 */
import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { ArrowRight, ChevronLeft, ChevronRight, Ear, Mic, Send, Trash2, Volume2 } from "lucide-react";
import { askConfirm } from "@/lib/appDialogs";
import { endAt } from "@/lib/appHistory";
import { goBack } from "@/lib/backStack";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import "@/styles/hifz2.css";
import { getNotes, getSitting, holdRecited, removeSitting, saidRight } from "../db";
import { forkKey } from "../fork/map";
import { forkAddress } from "../fork/useForks";
import { fromPhone } from "../fromPhone";
import { ofSitting } from "../letter/what";
import { clipsOf, dropClips } from "../memory";
import { gather, heldOf, isHeld, letGo, stay } from "../mine/gather";
import { AskSign, ForkSign, GivenSign, KnockSign, PenSign, WaitSign } from "../parts/icons";
import { MineCard } from "../parts/MineCard";
import { Beside } from "../parts/MomentCard";
import { MushafView } from "../parts/MushafView";
import { SendSheet } from "../parts/SendSheet";
import { againAddress } from "../plan";
import { bringClips, takeRecords } from "../pocket";
import { aloud, numbersOf, placesAgain, SHEIKH, SHEIKH_TAJWEED, type Mark, type SittingRecord } from "../record";
import { countAside, countMarks, countPlaces, countWords, howLong, minutes } from "../say";
import { getSettings, useSettings, type Way } from "../settings";
import { stops } from "../silent";
import { dayOf } from "../tend/day";
import { hear } from "../tend/held";
import { addressOf, nameOf, partName } from "../tend/names";
import { useTend } from "../tend/useTend";
import { spans } from "../tend/wird";
import { useQuran } from "../useQuran";
import { allowSound, playBack, ReciterVoice } from "../voice";
import { line, pageOfWord, placeName, rangeName, type Quran } from "../words";

const HOME = "/quran/hifz";
/** So many marks are shown at first. */
const MANY = 10;

export default function RecordPage() {
  const at = Number(useParams().at);
  const quran = useQuran();
  const record = useQuery({ queryKey: ["hifz2", "sitting", at], queryFn: async () => (await getSitting(at)) ?? (await late(at)), ...fromPhone, placeholderData: (was) => (was?.at === at ? was : undefined) });
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (record.isError || record.data === null) {
    return (
      <main className="hz">
        <div className="hz-none">
          <p>هذا المحضر ليس على هذا الجهاز.</p>
          <button type="button" className="hz-btn" onClick={() => endAt(HOME)}>إلى عروضك</button>
        </div>
      </main>
    );
  }
  if (!quran.data || !record.data) return <main className="hz"><Q2Loading /></main>;
  return <RecordView key={at} quran={quran.data} first={record.data} />;
}

/** Recited with the phone locked, and opened from its notice: the phone still has it. */
async function late(at: number): Promise<SittingRecord | null> {
  await takeRecords().catch(() => undefined);
  return (await getSitting(at)) ?? null;
}

const when = (at: number) => new Date(at).toLocaleDateString("ar-u-nu-arab", { weekday: "long", day: "numeric", month: "long" });

function RecordView({ quran, first }: { quran: Quran; first: SittingRecord }) {
  const { q, meta, pages } = quran;
  const navigate = useNavigate();
  const [r, setRecord] = React.useState(first);
  const way: Way = r.way === "silent" ? "silent" : getSettings().way === "pocket" ? "pocket" : "front";
  const notes = useQuery({ queryKey: ["hifz2", "notes"], queryFn: getNotes, ...fromPhone });
  const [playing, setPlaying] = React.useState<number | null>(null);
  const [reciter] = React.useState(() => new ReciterVoice(q, getSettings().reciter));
  const stop = React.useRef<(() => void) | null>(null);
  const [clips, setClips] = React.useState(() => clipsOf(first.at));
  React.useEffect(() => {
    let here = true;
    if (first.way === "pocket") void bringClips(first.at).then((c) => here && c && setClips(c), () => undefined);
    return () => void (here = false);
  }, [first]);

  // The sound goes with the page.
  React.useEffect(() => {
    stay(first.at);
    return () => {
      stop.current?.();
      dropClips(first.at);
      letGo(first.at);
    };
  }, [first.at]);

  // What was not as it is here comes first; then the stops and the pauses, each in its order.
  const shownMarks = React.useMemo(() => {
    const counted = r.marks.filter((m) => m.kind !== "aside" || m.reason === SHEIKH_TAJWEED);
    const slip = (m: Mark) => m.reason > 0 || m.kind === "opened" || m.kind === "moved";
    return [...counted.filter(slip), ...counted.filter((m) => !slip(m))];
  }, [r.marks]);
  /** A long recitation has many: the first ones, and the rest when asked for. */
  const [all, setAll] = React.useState(false);
  const rows = all || shownMarks.length <= MANY + 2 ? shownMarks : shownMarks.slice(0, MANY);
  const aside = r.marks.filter((m) => m.kind === "aside" && m.reason !== SHEIKH_TAJWEED);
  const { sheikh } = r;
  /** The recitation itself can go to their sheikh, as long as its sound is there. */
  const [sending, setSending] = React.useState(false);
  const what = React.useMemo(() => {
    const h = heldOf(r.at);
    return h && ofSitting(quran, h, r.marks);
  }, [quran, r]);
  const longest = r.stretches.reduce<[number, number] | null>((a, b) => (!a || b[1] - b[0] > a[1] - a[0] ? b : a), null);
  const numbers = numbersOf(r);
  const again = React.useMemo(() => placesAgain(q, r.marks, stops(q, quran.text)), [q, quran.text, r.marks]);
  const pace = r.words ? r.ms / r.words : 0;
  const againMs = again.reduce((n, [a, b]) => n + b - a, 0) * Math.min(900, Math.max(350, pace || 600));

  // The day's wird goes on from here; and what was recited from memory and is not held can be added.
  const settings = useSettings();
  const tend = useTend(quran);
  const today = settings.plan !== null && !settings.away && tend.data !== undefined && dayOf(first.at) >= tend.data.today ? tend.data : null;
  const more = today?.rows.find((x) => x.left.length > 0 && x.part !== "fresh") ?? null;
  const fresh = React.useMemo(() => {
    if (!today) return [];
    const held = new Set(today.held.map((h) => h.id));
    return hear(q, r).filter((x) => x.whole && !held.has(x.id)).map((x) => x.id);
  }, [today, q, r]);
  const addFresh = async () => {
    await holdRecited(q, r, fresh).catch(() => undefined);
    void tend.refetch();
  };

  const start = r.stretches[0]?.[0] ?? r.marks[0]?.words[0] ?? 0;
  const name = r.stretches.length ? r.stretches.slice(0, 2).map(([a, b]) => rangeName(q, meta, a, b)).join("، ") + (r.stretches.length > 2 ? "، …" : "") : placeName(q, start);

  // The printed pages of this recitation; it opens on the first that has a mark.
  const leaves = React.useMemo(() => {
    const out = new Set<number>();
    for (const [a, b] of r.stretches) for (let p = pageOfWord(pages, a); p <= pageOfWord(pages, b - 1); p++) out.add(p);
    for (const m of r.marks) out.add(pageOfWord(pages, Math.min(q.words - 1, m.words[0]!)));
    return [...out].sort((x, y) => x - y);
  }, [r.stretches, r.marks, pages, q]);
  const [leaf, setLeaf] = React.useState(() => Math.max(0, leaves.indexOf(shownMarks.length ? pageOfWord(pages, shownMarks[0]!.words[0]!) : leaves[0] ?? 1)));
  const page = leaves[Math.min(leaf, leaves.length - 1)] ?? 1;

  const marked = React.useMemo(() => {
    const out = new Map<number, string>();
    const paint: Record<Mark["kind"], string> = { alert: "hz-wrong", opened: "hz-given", pause: "hz-pause", vague: "hz-vague", moved: "", aside: "" };
    // A stop that a knock was enough for is a pause on the page; only a word that was not as it is here is red.
    const of = (m: Mark) => (m.reason === SHEIKH_TAJWEED ? "hz-tajweed" : m.kind !== "alert" ? paint[m.kind] : !m.reason ? "hz-pause" : m.ending === "mended" ? "hz-mended" : "hz-wrong");
    for (const m of [...r.marks].reverse()) if (paint[m.kind] || m.reason === SHEIKH_TAJWEED) for (const w of m.words) out.set(w, of(m));
    return out;
  }, [r.marks]);
  const [lit, setLit] = React.useState(-1);
  const look = React.useCallback((w: number) => {
    const m = marked.get(w) ?? "";
    const on = r.stretches.some(([a, b]) => w >= a && w < b);
    return `${m || (on ? "" : "hz-out")}${w === lit ? " hz-lit" : ""}`;
  }, [marked, r.stretches, lit]);

  const goTo = (m: Mark) => {
    const w = m.words[0]!;
    setLeaf(Math.max(0, leaves.indexOf(pageOfWord(pages, w))));
    setLit(w);
  };
  /** One sound at a time; touched again, it stops. */
  const play = async (id: number, run: () => { done: Promise<unknown>; stop: () => void }) => {
    stop.current?.();
    stop.current = null;
    if (playing === id) return setPlaying(null);
    allowSound();
    const p = run();
    stop.current = p.stop;
    setPlaying(id);
    const said = await p.done;
    if (stop.current !== p.stop) return;
    stop.current = null;
    setPlaying(null);
    if (said === false) toast.error("لم يصل صوت القارئ. تأكد من الاتصال.");
  };
  const right = async (m: Mark) => {
    const i = r.marks.indexOf(m);
    const after = i < 0 ? r : await saidRight(q, r, i).catch(() => r);
    setRecord(after);
    void tend.refetch();
    // An ayah that was kept out for this word may be in their mushaf after all.
    if (getSettings().mine.on && isHeld(r.at)) void gather(quran, after);
  };
  const remove = async () => {
    if (!(await askConfirm({ title: "حذف هذا المحضر؟", body: "يُحذف من جهازك، ولا يعود.", confirmLabel: "احذفه", danger: true }))) return;
    try {
      await removeSitting(q, r);
    } catch {
      return void toast.error("لم يُحذف. أعد المحاولة.");
    }
    goBack();
  };

  return (
    <main className="hz">
      <header className="hz-top">
        <button type="button" className="hz-icon" aria-label="رجوع" onClick={goBack}><ArrowRight size={20} aria-hidden="true" /></button>
        <h1>محضر العرض</h1>
        <button type="button" className="hz-icon" aria-label="احذف هذا المحضر" onClick={() => void remove()}><Trash2 size={18} aria-hidden="true" /></button>
      </header>
      <div className="hz-scroll">
        <p className="hz-sub">
          <b>{name}</b>
          <span>{when(r.at)}، {sheikh ? `سمعها ${sheikh.name || "شيخك"}` : `${countWords(r.words)} في ${howLong(r.ms)}`}{r.way === "silent" ? "، صامتًا" : r.way === "pocket" ? "، في جيبك" : ""}</span>
        </p>
        {sheikh ? (
          <section className={`hz-card hz-clean${sheikh.accepted ? "" : " is-again"}`}>
            <b>{sheikh.accepted ? "مقبولة" : "تعيدها بعد المراجعة"}</b>
            {sheikh.note ? <p>{sheikh.note}</p> : null}
          </section>
        ) : null}

        <section className="hz-page">
          <MushafView quran={quran} page={page} look={look} focus={lit} flow label={`الصفحة ${arDigits(page)} كما تلوتها`} />
          {leaves.length > 1 ? (
            <div className="hz-pager">
              <button type="button" className="hz-icon" disabled={leaf === 0} aria-label="الصفحة السابقة" onClick={() => setLeaf(leaf - 1)}><ChevronRight size={20} aria-hidden="true" /></button>
              <span>الصفحة {arDigits(page)}، {arDigits(leaf + 1)} من {arDigits(leaves.length)}</span>
              <button type="button" className="hz-icon" disabled={leaf >= leaves.length - 1} aria-label="الصفحة التالية" onClick={() => setLeaf(leaf + 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
            </div>
          ) : null}
        </section>

        {sheikh ? null : <section className="hz-card hz-nums" aria-label="ملخص العرض">
          <span className="is-no"><b>{arDigits(numbers.alerts)}</b><small>تنبيه</small></span>
          <span className="is-given"><b>{arDigits(numbers.opened)}</b><small>فتح</small></span>
          <span className="is-pause"><b>{arDigits(numbers.pauses)}</b><small>تردّد</small></span>
          <span className="is-vague"><b>{arDigits(numbers.vague)}</b><small>لم أسمعه جيدًا</small></span>
        </section>}

        {r.level === "contest" && aloud(r) ? (
          <p className="hz-card hz-line">
            في مسابقة الأزهر ينبَّه القارئ مرتين بلا خصم، ثم يُفتح عليه بخصم درجة. فلو كان هذا سؤالًا من عشرين درجة لكان لك <b>{arDigits(Math.max(0, 20 - numbers.opened))}</b>.
          </p>
        ) : null}

        {shownMarks.length ? (
          <section className="hz-card hz-marks">
            {rows.map((m, i) => (
              <MarkRow
                key={`${m.kind}:${m.at}:${m.words[0]}`}
                quran={quran}
                mark={m}
                onGo={() => goTo(m)}
                onFork={m.fork && m.kind !== "moved" ? () => navigate(forkAddress(q, m.words[0]!, m.there!)) : undefined}
                rule={m.fork ? notes.data?.get(forkKey(q, m.words[0]!, m.there!)) : undefined}
                onRight={m.reason !== SHEIKH && m.reason !== SHEIKH_TAJWEED && (m.kind === "vague" || (m.reason > 0 && m.kind !== "moved")) ? () => void right(m) : undefined}
                onSelf={m.words.some((w) => clips?.has(w)) ? () => void play(i * 2, () => playBack(clips!.get(m.words.find((w) => clips!.has(w))!)!)) : undefined}
                onReciter={m.kind === "moved" ? undefined : () => void play(i * 2 + 1, () => ({ done: reciter.say(around(quran, m)), stop: () => reciter.hush() }))}
                playing={playing === i * 2 ? "self" : playing === i * 2 + 1 ? "reciter" : null}
              />
            ))}
            {rows.length < shownMarks.length ? (
              <button type="button" className="hz-more" onClick={() => setAll(true)}>أظهر {countMarks(shownMarks.length - rows.length)} أخرى</button>
            ) : null}
          </section>
        ) : sheikh ? null : (
          <section className="hz-card hz-clean">
            <b>عرضٌ بلا تنبيه</b>
            <p>ما شاء الله. ثبّت الله ما حفظت.</p>
          </section>
        )}

        <MineCard quran={quran} record={r} />

        {r.caught.length ? <p className="hz-card hz-line">صحّحتَ بنفسك {countWords(r.caught.length, "كلمتين")} قبل أن أنبّهك، ولا شيء عليك فيها.</p> : null}

        {aside.length ? (
          <details className="hz-card hz-aside">
            <summary>{countAside(aside.length)}</summary>
            <p className="hz-dim">سمعتُ هذه الحروف على غير ما هي، وقد يكون ذلك من اللسان أو من سمعي، لا من الحفظ.</p>
            {aside.map((m) => <div key={`${m.at}:${m.words[0]}`} className="hz-aside-row"><Beside quran={quran} mark={m} /></div>)}
          </details>
        ) : null}

        {aloud(r) && longest ? (
          <section className="hz-card hz-rows">
            {what ? <button type="button" className="hz-row" onClick={() => { stop.current?.(); setSending(true); }}><Send size={19} aria-hidden="true" /><span><b>أرسلها إلى شيخك</b><small>يسمعها ويعلّم عليها، بلا تطبيق ولا حساب</small></span></button> : null}
            <button type="button" className="hz-row" onClick={() => navigate(`${HOME}/person?r=${longest.join("-")}&after=${r.at}`)}><PenSign size={20} /><span><b>راجعها مع من بجانبك</b><small>أعطِه الهاتف، وعلامته فوق علامتي</small></span></button>
          </section>
        ) : null}
        {again.length ? (
          <button type="button" className="hz-btn is-wide" onClick={() => { allowSound(); navigate(againAddress(again, way), { replace: true }); }}>
            {r.way === "silent" ? null : <Mic size={19} aria-hidden="true" />} أعد {countPlaces(again.length)}، في {howLong(againMs)}
          </button>
        ) : (
          <button type="button" className="hz-btn is-wide" onClick={goBack}>تمّ</button>
        )}
        {fresh.length >= 3 ? (
          <section className="hz-card hz-line">
            <p>تلوتَ {spans(fresh).slice(0, 2).map(([a, b]) => rangeName(q, meta, q.ayahAt[a]!, q.ayahAt[b]!)).join("، ")} من حفظك، وليست في محفوظك.</p>
            <div className="hz-mark-actions"><button type="button" className="hz-chip" onClick={() => void addFresh()}>أضِفها إلى محفوظي</button></div>
          </section>
        ) : null}
        {more ? (
          <button type="button" className="hz-card hz-row is-alone" onClick={() => { allowSound(); navigate(addressOf(quran, more, way), { replace: true }); }}>
            <i className="hz-dot" data-part={more.part} aria-hidden="true" />
            <span><b>التالي في يومك: {nameOf(quran, more)}</b><small>{partName(more.part, today?.wird ?? null)}، {minutes(more.seconds * (1 - more.done))}</small></span>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
        ) : today?.rows.length && today.rows.every((x) => !x.left.length) ? <p className="hz-card hz-line" role="status">تمّ وردك اليوم. تقبّل الله منك.</p> : null}
        {sheikh ? null : <p className="hz-foot">أثر يعينك ولا يجيزك، وقد يخطئ. ما شككتَ فيه فارجع فيه إلى شيخك.</p>}
      </div>
      <SendSheet open={sending} onClose={() => setSending(false)} quran={quran} what={what} />
    </main>
  );
}

/** The marked words with a little before them, inside their ayah: what the reciter says when asked. */
function around({ q }: Quran, m: Mark): number[] {
  const first = m.words[0]!;
  const last = Math.min(m.words[m.words.length - 1]!, first + 5);
  const from = Math.max(q.ayahAt[q.ayahOf(first)]!, first - 2);
  const to = Math.min(q.ayahAt[q.ayahOf(last) + 1]! - 1, last + 1);
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

const SIGNS: Record<Mark["kind"], (p: { size?: number }) => React.ReactNode> = { alert: KnockSign, opened: GivenSign, pause: WaitSign, vague: AskSign, moved: ForkSign, aside: AskSign };

function MarkRow({ quran, mark, rule, onGo, onFork, onRight, onSelf, onReciter, playing }: {
  quran: Quran;
  mark: Mark;
  /** «ضابطك»: what they once wrote beside this fork. */
  rule?: string;
  onGo: () => void;
  onFork?: () => void;
  onRight?: () => void;
  onSelf?: () => void;
  onReciter?: () => void;
  playing: "self" | "reciter" | null;
}) {
  const { q } = quran;
  const Sign = mark.reason === SHEIKH || mark.reason === SHEIKH_TAJWEED ? PenSign : mark.kind !== "moved" && mark.there !== undefined && mark.reason ? ForkSign : SIGNS[mark.kind];
  const words = <span className="hz-q">{line(quran, mark.words.slice(0, 5))}</span>;
  const what =
    mark.kind === "pause" ? <p>توقفتَ قبل {words} أطول من عادتك.</p>
    : mark.kind === "vague" ? <p>لم أسمع {words} جيدًا، فلم أحسبها.</p>
    : mark.kind === "moved" ? <p>انتقلتَ إلى {mark.there === undefined ? "موضع آخر" : placeName(q, mark.there)}، ومضيتَ فيه.</p>
    : mark.reason ? <Beside quran={quran} mark={mark} />
    : mark.there !== undefined ? <p>انتقلتَ إلى {placeName(q, mark.there)}، وكان بعدها هنا {words}.</p>
    : mark.kind === "opened" ? <p>فُتح عليك: {words}</p>
    : mark.ending ? <p>وقفتَ قبل {words} فنبّهتُك، فمضيت.</p>
    : <p>وقفتَ قبل {words}، وانتهى العرض هنا.</p>;
  return (
    <article className={`hz-mark is-${mark.kind}${mark.reason || mark.kind !== "alert" ? "" : " is-soft"}`}>
      <button type="button" className="hz-mark-sign" aria-label={`أرني موضعها: ${placeName(q, mark.words[0]!)}`} onClick={onGo}><Sign size={18} /></button>
      <div className="hz-mark-body">
        {what}
        <small className="hz-dim">{placeName(q, mark.words[0]!)}{mark.ending === "mended" && mark.reason ? "، وصحّحتها" : mark.kind === "opened" && mark.reason ? "، وفُتح عليك" : ""}</small>
        {mark.note ? <p>«{mark.note}»</p> : null}
        {rule ? <p className="hz-dim">ضابطك هنا: {rule}</p> : null}
        <div className="hz-mark-actions">
          {onFork ? <button type="button" className="hz-chip" onClick={onFork}>انظر المفترق</button> : null}
          {onSelf ? <button type="button" className={`hz-chip${playing === "self" ? " is-on" : ""}`} onClick={onSelf}><Ear size={14} aria-hidden="true" /> اسمع نفسك</button> : null}
          {onReciter ? <button type="button" className={`hz-chip${playing === "reciter" ? " is-on" : ""}`} onClick={onReciter}><Volume2 size={14} aria-hidden="true" /> القارئ</button> : null}
          {onRight ? <button type="button" className="hz-chip" onClick={onRight}>قلتُها صحيحة</button> : null}
        </div>
      </div>
    </article>
  );
}
