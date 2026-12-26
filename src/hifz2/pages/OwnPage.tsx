/**
 * One page of «مصحفي بصوتي»: the printed page, and the person's own voice on it. Each word lights up as they said it, the
 * reciter says what they have not said yet, and one page follows the other.
 */
import * as React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "react-hot-toast";
import { AudioLines, ChevronLeft, ChevronRight, Ellipsis, Film, Mic, Pause, Play, Send, Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/Switch";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { useAsItOpens } from "@/hooks/useOnReturn";
import { askConfirm } from "@/lib/appDialogs";
import { claimAudioFocus } from "@/lib/audioFocus";
import { goBack } from "@/lib/backStack";
import { shareFileBlob } from "@/lib/shareTargets";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import "@/styles/hifz2.css";
import { film } from "../letter/film";
import { ofPage } from "../letter/what";
import { isWhole, type Placed } from "../mine/best";
import { OwnVoice, programme } from "../mine/player";
import { soundFile, speech } from "../mine/speak";
import { change, mark } from "../mine/store";
import { missingIn, useMine, type Mine } from "../mine/useMine";
import { MushafView } from "../parts/MushafView";
import { SendSheet } from "../parts/SendSheet";
import { Sheet } from "../parts/Sheet";
import { Top } from "../parts/Top";
import { againAddress, reciteAddress } from "../plan";
import { countAlerts, countAyahs, countTakes } from "../say";
import { getSettings, setSettings, useSettings } from "../settings";
import { useQuran } from "../useQuran";
import { allowSound, ReciterVoice } from "../voice";
import { pageOfWord, rangeName, surahName, type Quran } from "../words";

export default function OwnPage() {
  const page = Number(useParams().page);
  const quran = useQuran();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} first={Number.isInteger(page) && page >= 1 && page <= 604 ? page : 1} />;
}

function Loaded({ quran, first }: { quran: Quran; first: number }) {
  const mine = useMine(quran);
  if (mine.isError) return <main className="hz"><Q2Error label="تعذّر فتح مصحفك." onRetry={() => void mine.refetch()} /></main>;
  if (!mine.data) return <main className="hz"><Q2Loading /></main>;
  return <PageView key={first} quran={quran} mine={mine.data} first={first} />;
}

const day = (at: number) => new Date(at).toLocaleDateString("ar-u-nu-arab", { day: "numeric", month: "long" });

/** Whose voice it is and when: «تلاوتك، ١٢ يوليو، بلا تنبيه». */
function toldOf(placed: Placed[]): string {
  const takes = [...new Set(placed.map((p) => p.take))];
  if (!takes.length) return "";
  const heard = takes.every((t) => t.sheikh) ? takes[0]!.sheikh! : null;
  if (heard) return `سمعها ${heard.name || "شيخك"} وقبلها، ${day(heard.at)}`;
  const helps = takes.reduce((n, t) => n + t.helps, 0);
  const how = helps ? `وفيها ${countAlerts(helps)}` : "بلا تنبيه";
  return takes.length === 1 ? `تلاوتك، ${day(takes[0]!.at)}، ${how}` : `من ${countTakes(takes.length)} لك، ${how}`;
}

function PageView({ quran, mine, first }: { quran: Quran; mine: Mine; first: number }) {
  const { q, pages } = quran;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const settings = useSettings();
  const { filled } = settings.mine;
  const put = (patch: Partial<typeof settings.mine>) => setSettings({ mine: { ...getSettings().mine, ...patch } });
  const [page, setPage] = React.useState(first);
  const [now, setNow] = React.useState(-1);
  const [playing, setPlaying] = React.useState(false);
  const [sheet, setSheet] = React.useState<"more" | "send" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [voice] = React.useState(() => new OwnVoice(q, new ReciterVoice(q, getSettings().reciter)));
  useKeepScreenAwake(playing, { idleMinutes: null });

  const [from, to] = [pages[page - 1]!, pages[page]!];
  const placed = React.useMemo(() => mine.by.get(page) ?? [], [mine, page]);
  const missing = React.useMemo(() => missingIn(q, from, to, (id) => placed.some((p) => p.from <= q.ayahAt[id]! && p.to >= q.ayahAt[id + 1]!)), [q, from, to, placed]);
  const left = missing.reduce((n, [a, z]) => n + q.ayahOf(z - 1) + 1 - q.ayahOf(a), 0);
  const whole = isWhole(from, to, placed);
  const vague = React.useMemo(() => new Set(placed.flatMap((p) => p.take.vague.filter((w) => w >= p.from && w < p.to))), [placed]);

  /** Goes up with every touch: what was asked for before is over. */
  const turns = React.useRef(0);
  const hush = React.useCallback(() => {
    turns.current += 1;
    voice.hush();
    setPlaying(false);
    setNow(-1);
  }, [voice]);
  // The voice goes with the page.
  React.useEffect(() => hush, [hush]);
  const play = async (word: number) => {
    allowSound();
    hush();
    const turn = turns.current;
    claimAudioFocus("hifz", hush);
    setPlaying(true);
    let on = page;
    const said = await voice.play(programme(q, mine.by, word, filled), (w) => {
      setNow(w);
      const p = pageOfWord(pages, w);
      if (p === on) return;
      on = p;
      setPage(p);
      put({ at: p });
    });
    if (turn !== turns.current) return;
    setPlaying(false);
    setNow(-1);
    if (!said) toast.error("لم يخرج الصوت. أعد المحاولة.");
  };
  const toggle = () => (playing ? hush() : void play(from));
  // Opened to be heard.
  useAsItOpens(() => {
    if (params.get("play") !== "1") return;
    setParams({}, { replace: true });
    void play(from);
  }, []);

  const go = (to: number) => {
    hush();
    setPage(to);
  };
  const all = React.useMemo(() => [...mine.by.keys()], [mine]);
  const before = [...all].reverse().find((p) => p < page);
  const after = all.find((p) => p > page);

  const look = React.useCallback((w: number) => {
    const mineToo = placed.some((p) => w >= p.from && w < p.to);
    return `${mineToo ? (vague.has(w) ? "hz-vague" : "") : "hz-out"}${w === now ? " hz-now hz-voiced" : ""}`;
  }, [placed, vague, now]);
  /** What is heard now is the reciter's: nobody has said it yet. */
  const his = now >= 0 && !placed.some((p) => now >= p.from && now < p.to);
  const names = React.useMemo(() => {
    const out: string[] = [];
    for (let id = q.ayahOf(from); id <= q.ayahOf(to - 1); id++) {
      const name = surahName(q.ref(q.ayahAt[id]!)[0]);
      if (!out.includes(name)) out.push(name);
    }
    return out.slice(0, 3).join("، ");
  }, [q, from, to]);

  const recite = (ranges?: Array<[number, number]>) => {
    hush();
    allowSound();
    const way = getSettings().way === "pocket" ? "pocket" : "front";
    navigate(ranges ? againAddress(ranges, way) : reciteAddress(way, `page=${page}`));
  };
  /** The page as a file to give away: to be heard, or seen and heard, each word lit as it is said. */
  const share = async (seen: boolean) => {
    setBusy(true);
    const title = `${names.replaceAll("، ", " ")} ${arDigits(page)}`;
    const s = await speech(q, placed.map((p) => ({ take: p.take, from: p.from, to: p.to }))).catch(() => null);
    const picture = s && seen ? await film(quran, s, [from, to], rangeName(q, quran.meta, placed[0]!.from, placed.at(-1)!.to), title).catch(() => null) : null;
    const file = picture ?? (s && (await soundFile(s, title).catch(() => null)));
    setBusy(false);
    setSheet(null);
    if (!file || (await shareFileBlob(file, { filename: file.name, title: `الصفحة ${arDigits(page)} بصوتي` })) === "failed") toast.error("تعذّرت المشاركة. أعد المحاولة.");
  };
  const remove = async () => {
    setSheet(null);
    if (!(await askConfirm({ title: `حذف الصفحة ${arDigits(page)} من مصحفك؟`, body: "يُحذف صوتك فيها من هذا الهاتف.", confirmLabel: "احذفها", danger: true }))) return;
    hush();
    try {
      await change([], [...new Set(placed.map((p) => p.take.id))]);
      if (all.length === 1) goBack();
    } catch {
      toast.error("لم تُحذف. أعد المحاولة.");
    }
  };
  const what = React.useMemo(() => ofPage(quran, placed), [quran, placed]);
  const fixed = placed.length > 0 && placed.every((p) => p.take.chosen || p.take.sheikh);
  const accepted = placed.length > 0 && placed.every((p) => p.take.sheikh);

  return (
    <main className="hz is-full">
      <Top title={names}>
        {placed.length ? <button type="button" className="hz-icon" aria-label="المزيد" onClick={() => setSheet("more")}><Ellipsis size={20} aria-hidden="true" /></button> : null}
      </Top>
      <MushafView quran={quran} page={page} look={look} focus={now} label={`الصفحة ${arDigits(page)} بصوتك`} onWord={(w) => void play(w)} />
      <div className="hz-pager">
        <button type="button" className="hz-icon" disabled={before === undefined} aria-label="الصفحة التي قبلها في مصحفك" onClick={() => go(before!)}><ChevronRight size={20} aria-hidden="true" /></button>
        <span>{placed.length ? toldOf(placed) : "لم تتلُها بعد"}</span>
        <button type="button" className="hz-icon" disabled={after === undefined} aria-label="الصفحة التي بعدها في مصحفك" onClick={() => go(after!)}><ChevronLeft size={20} aria-hidden="true" /></button>
      </div>
      {placed.length && !whole ? (
        <button type="button" className="hz-card hz-row is-alone" onClick={() => recite(missing)}>
          <Mic size={20} aria-hidden="true" />
          <span><b>{left === 1 ? "بقيت آية واحدة" : `بقيت ${countAyahs(left)}`} من الصفحة</b><small>{filled ? "يقرؤها القارئ حتى تتلوَها" : "اتلُها الآن"}</small></span>
        </button>
      ) : null}
      <div className="hz-dock">
        {placed.length || playing ? (
          <button type="button" className="hz-round" aria-label={playing ? "أوقف الصوت" : "استمع إلى تلاوتك"} onClick={toggle}>{playing ? <Pause size={24} aria-hidden="true" /> : <Play size={24} aria-hidden="true" />}</button>
        ) : null}
        <div className="hz-dock-text">
          <b>{playing ? (his ? "القارئ" : "صوتك") : placed.length ? "استمع" : "اتلُها، وتبقى هنا بصوتك"}</b>
          <small className="hz-dim">{playing ? (his ? "حتى تتلوَ أنت هذه الآيات" : `الصفحة ${arDigits(page)}`) : placed.length ? "أو المس كلمة تبدأ منها" : `الصفحة ${arDigits(page)}`}</small>
        </div>
        <button type="button" className="hz-act" onClick={() => recite()}><Mic size={19} aria-hidden="true" />{placed.length ? "أعدها" : "اتلُها"}</button>
        {placed.length ? <button type="button" className="hz-act" onClick={() => { hush(); setSheet("send"); }}><Send size={19} aria-hidden="true" />لشيخي</button> : null}
      </div>

      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} label={`الصفحة ${arDigits(page)}`}>
        <div className="hz-rows hz-more-rows">
          <button type="button" className="hz-row" disabled={busy} onClick={() => void share(true)}><Film size={19} aria-hidden="true" /><span><b>{busy ? "أجهّز الملف…" : "شاركها مقطعًا"}</b><small>الصفحة، وكل كلمة تضيء مع صوتك</small></span></button>
          <button type="button" className="hz-row" disabled={busy} onClick={() => void share(false)}><AudioLines size={19} aria-hidden="true" /><span><b>شارك صوتها</b><small>ملف صوتي يفتح في كل هاتف</small></span></button>
          <div className="hz-setting"><span><b>ثبّت هذه التلاوة</b><small>{accepted ? "قبلها شيخك، فلا تأخذ مكانها إلا تلاوة تختارها أنت." : "فلا تأخذ مكانها تلاوة بعدها."}</small></span><Switch aria-label="ثبّت هذه التلاوة" checked={fixed} disabled={accepted} onCheckedChange={(on) => void Promise.all(placed.map((p) => mark(p.take.id, { chosen: on })))} /></div>
          <div className="hz-setting"><span><b>القارئ يقرأ ما لم أتلُه</b><small>حين أستمع إلى مصحفي.</small></span><Switch aria-label="القارئ يقرأ ما لم أتلُه" checked={filled} onCheckedChange={(on) => { hush(); put({ filled: on }); }} /></div>
          <button type="button" className="hz-row is-danger" onClick={() => void remove()}><Trash2 size={19} aria-hidden="true" /><span><b>احذفها من مصحفي</b></span></button>
        </div>
      </Sheet>
      <SendSheet open={sheet === "send"} onClose={() => setSheet(null)} quran={quran} what={what} />
    </main>
  );
}
