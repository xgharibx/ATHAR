/**
 * What «الحفظ والتسميع» is, seen in ten seconds: some printed lines are blank, and their words come
 * back one after the other, as someone recites them. At one word he stops: a knock; and he puts it
 * right. It plays once, when it comes into sight, and rests on what it has shown.
 */
import * as React from "react";
import type { Q2Meta } from "../data/meta";
import type { MadinaGlyph } from "../data/madina";
import type { Q2Text } from "../data/text";
import { MadinaPageView } from "../reader/MadinaPageView";
import { usePrinted } from "../reader/usePrinted";

/** The beginning of Ya-Sin, and of al-Mulk for whoever is reading Ya-Sin: many know them by heart. Their page, and the lines after the title. */
const PASSAGES: Array<{ page: number; only: [number, number] }> = [
  { page: 562, only: [2, 5] },
  { page: 440, only: [2, 5] },
];
/** So long for a word, and for what happens at the one where he stops (ms). */
const WORD = 300;
const PAUSE = 700;
const KNOCK = 1500;
const MENDED = 1300;

type Moment = "still" | "going" | "waits" | "knock" | "mended" | "over";
const SAYS: Record<Moment, string> = { still: "اتلُ من أي موضع", going: "أسمعك…", waits: "أسمعك…", knock: "نقرة: راجع الكلمة", mended: "صحّحتَها بنفسك", over: "وبعدها محضر تلاوتك" };

export function LivingPage({ meta, text, not }: { meta: Q2Meta; text: Q2Text | undefined; /** The page that is open above. */ not: number }) {
  const { page, only } = PASSAGES.find((p) => p.page !== not)!;
  const printed = usePrinted(page, text);
  const { data } = printed;
  const words = React.useMemo(() => (data?.glyphs ?? []).filter((g) => g.n && g.line > only[0] && g.line <= only[1]).map((g) => `${g.s}:${g.a}:${g.n}`), [data, only]);
  const place = React.useMemo(() => new Map(words.map((w, i) => [w, i])), [words]);
  /** Where he stops: past the middle, and not at an ayah's end. */
  const stop = Math.floor(words.length * 0.62);
  const [said, setSaid] = React.useState(0);
  const [moment, setMoment] = React.useState<Moment>("still");
  const box = React.useRef<HTMLDivElement>(null);
  const played = React.useRef(false);

  React.useEffect(() => {
    const el = box.current;
    if (!el || !words.length || !printed.ready) return;
    if (played.current || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSaid(words.length);
      setMoment("over");
      return;
    }
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const at = (ms: number, f: () => void) => void timers.push(setTimeout(f, ms));
    const play = () => {
      played.current = true;
      setMoment("going");
      let t = 500;
      words.forEach((_, i) => {
        if (i === stop) {
          at((t += PAUSE), () => setMoment("waits"));
          at((t += 100), () => setMoment("knock"));
          t += KNOCK;
          at(t, () => { setSaid(i + 1); setMoment("mended"); });
          at((t += MENDED), () => setMoment("going"));
          return;
        }
        at((t += WORD), () => setSaid(i + 1));
      });
      at(t + 1200, () => setMoment("over"));
    };
    const seen = new IntersectionObserver((list) => {
      if (!list.some((x) => x.isIntersecting)) return;
      seen.disconnect();
      play();
      // What lies behind the bar at the bottom is not seen yet: it would be over before anyone got to it.
    }, { threshold: 0.7, rootMargin: "0px 0px -15% 0px" });
    seen.observe(el);
    return () => {
      seen.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [words, stop, printed.ready]);

  const look = React.useCallback((g: MadinaGlyph) => {
    if (!g.n) return "";
    const i = place.get(`${g.s}:${g.a}:${g.n}`);
    if (i === undefined) return "";
    if (i === stop && said <= stop) return moment === "knock" ? "hz-asked" : "hz-blank";
    if (i === stop) return "hz-mended hz-said";
    if (i < said) return i === said - 1 && moment === "going" ? "hz-said hz-now" : "hz-said";
    return "hz-blank";
  }, [place, stop, said, moment]);

  return (
    <div className="qh-living" ref={box} aria-hidden="true">
      <div className="hz-sheet">
        {printed.ready && data ? (
          <MadinaPageView page={page} meta={meta} data={data} family={printed.family} words={printed.words} next={null} current={null} selected={null} onAyah={() => undefined} glyphClass={look} only={only} />
        ) : <span className={`qh-wait${printed.failed ? " is-off" : ""}`} />}
      </div>
      <p className={`qh-says is-${moment}`}>
        <span className="qh-ear"><i /><i /><i /><i /><i /></span>
        {SAYS[moment]}
      </p>
    </div>
  );
}
