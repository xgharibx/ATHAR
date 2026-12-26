/** What the sheikh is doing now, in a few words over the page: the knock, the last words again, the word given, and at the end what was said beside what is here. */
import * as React from "react";
import { Check } from "lucide-react";
import { SKIPPED } from "../ear/evidence";
import type { Mark } from "../record";
import { countWords, explain } from "../say";
import type { Moment } from "../sheikh";
import { line, placeName, type Quran } from "../words";
import { GivenSign, KnockSign } from "./icons";

const Q = ({ children }: { children: string }) => <span className="hz-q">{children}</span>;

/** «قلتَ … وهي هنا …»، and where the first of them stands. */
export function Beside({ quran, mark }: { quran: Quran; mark: Pick<Mark, "words" | "reason" | "sound" | "heard" | "there" | "like"> }) {
  const x = explain(quran, mark);
  return (
    <>
      {x.said ? (
        <dl className="hz-pair">
          <dt>قلتَ</dt>
          <dd className="hz-q is-no">{x.said}</dd>
          <dt>وهي هنا</dt>
          <dd className="hz-q">{x.here}</dd>
        </dl>
      ) : (
        <p>
          {x.line}
          <Q>{x.here}</Q>
        </p>
      )}
      {x.fromName ? <p className="hz-dim">{x.said ? `التي قلتَها في ${x.fromName}.` : `وتأتي من دونها في ${x.fromName}.`}</p> : null}
    </>
  );
}

export function MomentCard({ quran, moment, traced, voice, onShow, onForgive }: {
  quran: Quran;
  moment: Moment;
  traced: Pick<Mark, "there" | "like">;
  /** Does the reciter's voice help? */
  voice: boolean;
  onShow: () => void;
  onForgive: () => void;
}) {
  const { q } = quran;
  const { cause, rung, ending, words } = moment;
  // It stands where the word being recited is not: over the top of the page when that word is near its foot.
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const stage = ref.current?.closest(".hz-stage");
    const word = stage?.querySelector(".hz-asked, .hz-next, .hz-wrong");
    if (!stage || !word) return;
    const s = stage.getBoundingClientRect();
    ref.current!.classList.toggle("is-top", word.getBoundingClientRect().top - s.top > s.height * 0.55);
  }, [moment.id, rung, ending]);
  const shell = (kind: string, sign: React.ReactNode, title: string, body: React.ReactNode, actions?: React.ReactNode) => (
    <div className={`hz-moment is-${kind}`} role="status" ref={ref}>
      <div className="hz-moment-head">
        {sign}
        <b>{title}</b>
        {rung < 3 && !ending ? (
          <span className="hz-rungs" aria-hidden="true">
            {[1, 2, 3].map((r) => <i key={r} className={r <= rung ? "is-on" : ""} />)}
          </span>
        ) : null}
      </div>
      <div className="hz-moment-body">{body}</div>
      {actions ? <div className="hz-moment-actions">{actions}</div> : null}
    </div>
  );
  if (ending === "mended") return shell("ok", <Check size={18} aria-hidden="true" />, cause === "slip" ? "صحّحتها، أحسنت" : "أحسنت، امضِ", null);

  const show = <button type="button" className="hz-chip" onClick={onShow}>أظهرها</button>;
  const right = <button type="button" className="hz-chip" onClick={onForgive}>قلتُها صحيحة</button>;
  if (cause === "elsewhere") {
    return shell("no", <KnockSign />, "تنبيه", (
      <>
        <p>انتقلتَ إلى <b>{moment.there === undefined ? "موضع آخر" : placeName(q, moment.there)}</b>.</p>
        <p className="hz-dim">كنتَ في {placeName(q, words[0]!)}{rung === 3 ? <>، وبعدها <Q>{line(quran, words)}</Q></> : ""}.</p>
      </>
    ));
  }
  if (cause === "slip") {
    if (rung === 3 || ending) return shell("no", <KnockSign />, rung === 3 ? "فتح" : "تنبيه", <Beside quran={quran} mark={{ ...moment, ...traced }} />, right);
    const what = moment.reason === SKIPPED ? `فاتتك ${countWords(words.length)}، ومكانها معلَّم.` : "كلمة ليست كما هي هنا، ومكانها معلَّم.";
    return shell("no", <KnockSign />, rung === 2 ? "تنبيه ثانٍ" : "تنبيه", <p>{rung === 2 && voice ? "يعيد القارئ ما قبلها، فأكمل بعده." : what}</p>, <>{show}{right}</>);
  }
  if (rung === 3) return shell("given", <GivenSign />, "فتح", <p className="hz-q is-large">{line(quran, words)}</p>);
  return shell("wait", <KnockSign />, rung === 2 ? "تنبيه ثانٍ" : "تنبيه", <p>{rung === 2 && voice ? "يعيد القارئ آخر ما قلت، فأكمل بعده." : "امضِ من حيث وقفت، وإن شئت أعنتك."}</p>, show);
}
