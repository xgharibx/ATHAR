/**
 * The first thing on the Quran's home: the person's own mushaf, open at the lines where they
 * stopped, as they are printed. It is true to the book: an odd page lies on the right of the
 * fold and an even one on its left, and the leaves seen at its edge are as many as were passed,
 * or as are left. A touch anywhere on it goes on reading.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, Hash, Headphones, Layers, List, Search } from "lucide-react";
import { arDigits } from "../data/arabic";
import { juzName } from "../data/divisions";
import { juzOf, pageOf, type Q2Meta } from "../data/meta";
import type { Q2Text } from "../data/text";
import { Q2Sheet } from "../components/ui";
import { MadinaPageView } from "../reader/MadinaPageView";
import { PagePicker } from "../reader/PagePicker";
import { usePrinted } from "../reader/usePrinted";
import { linesAround } from "./when";

export function OpenMushaf({ meta, text, place, friday }: { meta: Q2Meta; text: Q2Text | undefined; place: { s: number; a: number } | null; /** Its day: al-Kahf is one touch away. */ friday: boolean }) {
  const navigate = useNavigate();
  const [picking, setPicking] = React.useState(false);
  const page = place ? pageOf(meta, place.s, place.a) : 1;
  const [s, a] = place ? [place.s, place.a] : [1, 1];
  const name = meta.surahs[s - 1]!.name;
  const printed = usePrinted(page, text);
  const { data } = printed;
  const only = React.useMemo<[number, number]>(() => (page <= 2 ? [0, 8] : linesAround(data?.glyphs.find((g) => g.s === s && g.a === a)?.line ?? 1)), [page, data, s, a]);
  const side = page % 2 ? "right" : "left";
  const read = () => navigate(`/quran/page/${page}`);

  return (
    <section className="qh-mushaf q2-rise" aria-label="مصحفك">
      <div className={`qh-book is-${side}`} style={{ "--leaves": side === "right" ? page / 604 : 1 - page / 604 } as React.CSSProperties}>
        <span className="qh-leaves" aria-hidden="true" />
        <div className="qh-leaf" aria-hidden="true">
          <div className="qh-leaf-head"><span>{juzName(juzOf(meta, s, a))}</span><span>سورة {name}</span></div>
          <div className={`qh-window${page <= 2 ? " is-opening" : ""}`}>
            {printed.ready && data ? (
              <MadinaPageView page={page} meta={meta} data={data} family={printed.family} words={printed.words} next={printed.next} current={null} selected={place ? `${s}:${a}` : null} onAyah={read} only={only} />
            ) : (
              <span className={`qh-wait${printed.failed ? " is-off" : ""}`} />
            )}
          </div>
          <div className="qh-leaf-foot">{arDigits(page)}</div>
        </div>
        <button type="button" className="qh-touch" onClick={read} aria-label={place ? `افتح المصحف حيث وقفت: سورة ${name}، الآية ${arDigits(a)}، الصفحة ${arDigits(page)}` : "افتح المصحف من الفاتحة"} />
      </div>
      <div className="qh-go">
        <button type="button" className="q2-btn q2-press" onClick={read}>
          <BookOpen size={20} aria-hidden="true" /> {place ? <span>تابع القراءة<small>من الآية {arDigits(a)}</small></span> : "ابدأ من الفاتحة"}
        </button>
        <button type="button" className="q2-btn is-ghost q2-press" onClick={() => navigate(`/quran/read/${s}${a > 1 ? `?a=${a}` : ""}`)}>
          <Headphones size={18} aria-hidden="true" /> مع القارئ
        </button>
      </div>
      <nav className="qh-ways" aria-label="إلى موضع آخر">
        <button type="button" className="q2-press" onClick={() => navigate("/quran/index")}><List size={20} aria-hidden="true" /> السور</button>
        <button type="button" className="q2-press" onClick={() => navigate("/quran/index?by=juz")}><Layers size={20} aria-hidden="true" /> الأجزاء</button>
        <button type="button" className="q2-press" onClick={() => setPicking(true)}><Hash size={20} aria-hidden="true" /> الصفحات</button>
        <button type="button" className="q2-press" onClick={() => navigate("/quran/search")}><Search size={20} aria-hidden="true" /> البحث</button>
      </nav>
      {friday ? (
        <button type="button" className="qh-friday q2-press" onClick={() => navigate(`/quran/page/${pageOf(meta, 18, 1)}`)}>
          <BookOpen size={18} aria-hidden="true" /> <span>سورة الكهف، ليوم الجمعة</span>
        </button>
      ) : null}
      <Q2Sheet open={picking} onClose={() => setPicking(false)} label="انتقل إلى صفحة">
        <PagePicker meta={meta} page={page} onGo={(p) => { setPicking(false); navigate(`/quran/page/${p}`); }} />
      </Q2Sheet>
    </section>
  );
}
