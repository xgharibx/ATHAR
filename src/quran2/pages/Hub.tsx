/**
 * «القرآن الكريم», its home. Someone who comes to read finds their own mushaf open where they stopped,
 * one touch away; then «الحفظ والتسميع», the largest thing here after it, whose name is seen before
 * anyone scrolls (on a small phone too), with a door to each of its places; then their khatma; and then
 * what one listens to, what one ponders, and one's own things.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, AudioLines, BookMarked, BookOpenText, CloudDownload, Feather, Hash, Headphones, ListOrdered, ScrollText, Share2, Sprout, type LucideIcon } from "lucide-react";
import { timesOf } from "@/hifz2/pray/times";
import { useReread } from "@/hooks/useOnReturn";
import "@/styles/hifz2.css";
import "../home/home.css";
import { useQ2Meta, useQ2Text } from "../hooks";
import { useQ2Store } from "../store";
import { arCount, arDigits } from "../data/arabic";
import { pageOf, type Q2Meta } from "../data/meta";
import { ayahText, type Q2Text } from "../data/text";
import { Rosette } from "../components/Mishkat";
import { Q2Error, Q2Loading } from "../components/ui";
import { ShareAyahSheet } from "../share/ShareAyahSheet";
import { HifzPanel } from "../home/HifzPanel";
import { OpenMushaf } from "../home/OpenMushaf";
import { ReadingCard } from "../home/ReadingCard";
import { isFriday } from "../home/when";

/** An ayah a day, in turn (references only; the words are Tanzil's). */
const DAILY: Array<[number, number]> = [
  [24, 35], [2, 255], [13, 28], [39, 53], [2, 186], [94, 5], [65, 3], [3, 190], [20, 114], [21, 87],
  [33, 41], [2, 152], [57, 4], [50, 16], [29, 69], [18, 10], [25, 74], [14, 7], [16, 97], [40, 60],
  [3, 139], [12, 87], [93, 5], [59, 22], [2, 286], [3, 173], [9, 51], [17, 82], [55, 13], [112, 1],
];

type Row = { to: string; Icon: LucideIcon; title: string; line: string };
const LISTEN: Row[] = [
  { to: "/listen", Icon: Headphones, title: "السماع", line: "القرآن كاملًا بأصوات قرّاء العالم" },
  { to: "/quran/index", Icon: BookOpenText, title: "المصحف المرتّل", line: "كل كلمة تضيء مع القارئ" },
];
const PONDER: Row[] = [
  { to: "/quran/tafsir", Icon: ScrollText, title: "التفسير", line: "سبعة تفاسير للآية، جنبًا إلى جنب" },
  { to: "/quran-vocab", Icon: Feather, title: "مفردات القرآن", line: "كلمة كل يوم ومعناها" },
  { to: "/quran/roots", Icon: Sprout, title: "معجم الجذور", line: "كل جذر ومشتقاته وأين يرد" },
  { to: "/quran/index?order=revelation", Icon: ListOrdered, title: "ترتيب النزول", line: "من «اقرأ» إلى آخر ما نزل" },
  { to: "/quran/numbers", Icon: Hash, title: "القرآن بالأرقام", line: "إحصاءات محسوبة من النص" },
];

const Title = ({ children }: { children: React.ReactNode }) => <h2 className="q2-section-title"><Rosette size={14} /> <span>{children}</span></h2>;

function Rows({ rows }: { rows: Row[] }) {
  const navigate = useNavigate();
  return (
    <div className="q2-card qh-rows">
      {rows.map(({ to, Icon, title, line }) => (
        <button key={to} type="button" className="q2-press" onClick={() => navigate(to)}>
          <Icon size={21} aria-hidden="true" />
          <span><b>{title}</b><small>{line}</small></span>
          <ArrowLeft size={17} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function AyahOfDay({ meta, text }: { meta: Q2Meta; text: Q2Text | undefined }) {
  const navigate = useNavigate();
  const [[s, a]] = useReread(() => DAILY[Math.floor(Date.now() / 86_400_000) % DAILY.length]!);
  const [sharing, setSharing] = React.useState(false);
  const ayah = text?.surahs[s - 1]?.ayahs[a - 1];
  const words = ayah?.words.length ?? 0;
  const { name } = meta.surahs[s - 1]!;
  return (
    <div className="q2-card qh-ayah">
      <span className="q2-eyebrow">آية اليوم</span>
      <p style={{ fontSize: words > 30 ? 20 : words > 14 ? 23 : 27 }}>{ayah ? ayahText(ayah) : " "}</p>
      <button type="button" className="q2-link" onClick={() => navigate(`/quran/read/${s}?a=${a}`)}>سورة {name}، {arDigits(a)}</button>
      <div>
        <button type="button" className="q2-chip q2-press" onClick={() => navigate(`/quran/tafsir/${s}/${a}`)}><ScrollText size={16} aria-hidden="true" /> تفسيرها</button>
        <button type="button" className="q2-chip q2-press" onClick={() => setSharing(true)}><Share2 size={16} aria-hidden="true" /> شاركها</button>
      </div>
      {ayah ? <ShareAyahSheet open={sharing} onClose={() => setSharing(false)} s={s} a={a} text={ayahText(ayah)} surahName={name} /> : null}
    </div>
  );
}

export default function Q2Hub() {
  const text = useQ2Text();
  const meta = useQ2Meta();
  const lastRead = useQ2Store((s) => s.lastRead);
  const marks = useQ2Store((s) => Object.keys(s.marks).length);
  const [friday] = useReread(() => isFriday(new Date(), timesOf(new Date()).Maghrib));
  if (meta.isError) return <Q2Error label="تعذّر تحميل المصحف." onRetry={() => void meta.refetch()} />;
  if (!meta.data) return <Q2Loading of="cards" />;
  const m = meta.data;
  const mine: Row[] = [
    { to: "/quran/marks", Icon: BookMarked, title: "علاماتي", line: marks ? arCount(marks, "آية واحدة", "آيتان", "آيات", "آية") : "إشاراتك وألوانك وملاحظاتك" },
    { to: "/quran/tajweed", Icon: AudioLines, title: "ميزان التجويد", line: "اقرأ، ويزن أثر نطقك كلمةً كلمة" },
    { to: "/quran/downloads", Icon: CloudDownload, title: "التنزيلات", line: "المصحف والتفاسير والتلاوات على جهازك" },
  ];

  return (
    <main className="q2-main qh">
      <OpenMushaf meta={m} text={text.data} place={lastRead} friday={friday} />
      <HifzPanel meta={m} text={text.data} open={lastRead ? pageOf(m, lastRead.s, lastRead.a) : 1} />
      <ReadingCard meta={m} />
      <section>
        <Title>استمع</Title>
        <Rows rows={LISTEN} />
      </section>
      <section>
        <Title>تدبّر</Title>
        <AyahOfDay meta={m} text={text.data} />
        <Rows rows={PONDER} />
      </section>
      <section>
        <Title>أدواتك</Title>
        <Rows rows={mine} />
      </section>
    </main>
  );
}
