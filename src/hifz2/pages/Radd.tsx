/** The sheikh's answer has been opened: it is put where it belongs, and shown as a record of its own. */
import * as React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { endAt } from "@/lib/appHistory";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import "@/styles/hifz2.css";
import { takeIn } from "../letter/letters";
import { read, type Answer } from "../letter/post";
import { Top } from "../parts/Top";
import { useQuran } from "../useQuran";
import { rangeName, type Quran } from "../words";

const MINE = "/quran/hifz/mine";

export default function RaddPage() {
  const quran = useQuran();
  // From a browser it stands after the «#», where no server sees it; the phone hands it to the app as a question.
  const { hash, search } = useLocation();
  const text = new URLSearchParams(search).get("d") ?? hash.slice(1);
  const answer = React.useMemo(() => {
    const got = read(text);
    return got && "answer" in got ? got.answer : null;
  }, [text]);
  if (!answer) {
    return (
      <main className="hz">
        <Top title="ردّ شيخك" />
        <div className="hz-none">
          <p>هذا الرابط ناقص. افتحه من رسالة شيخك نفسها، أو انسخها كلها وألصقها في «مصحفي بصوتي».</p>
          <button type="button" className="hz-btn" onClick={() => endAt(MINE)}>إلى مصحفي بصوتي</button>
        </div>
      </main>
    );
  }
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Taking key={text} quran={quran.data} answer={answer} text={text} />;
}

function Taking({ quran, answer, text }: { quran: Quran; answer: Answer; text: string }) {
  const navigate = useNavigate();
  const [state, setState] = React.useState<"taking" | "unknown" | "failed">("taking");
  /** Asked again: after it could not be done, or because it is theirs all the same. */
  const [turn, setTurn] = React.useState<{ n: number; anyway: boolean }>({ n: 0, anyway: false });
  const under = React.useRef<Promise<number | null> | null>(null);
  const again = (anyway: boolean) => {
    under.current = null;
    setState("taking");
    setTurn((t) => ({ n: t.n + 1, anyway }));
  };
  React.useEffect(() => {
    let here = true;
    // Once, however often the page is drawn.
    under.current ??= takeIn(quran.q, answer, text, turn.anyway);
    void under.current.then(
      (at) => {
        if (!here) return;
        if (at === null) setState("unknown");
        else navigate(`/quran/hifz/record/${at}`, { replace: true });
      },
      () => here && setState("failed"),
    );
    return () => void (here = false);
  }, [quran, answer, text, turn, navigate]);
  if (state === "taking") return <main className="hz"><Q2Loading /></main>;
  if (state === "failed") return <main className="hz"><Q2Error label="تعذّر وضع الملاحظات." onRetry={() => again(turn.anyway)} /></main>;
  return (
    <main className="hz">
      <Top title="ردّ شيخك" />
      <div className="hz-none">
        <b>{rangeName(quran.q, quran.meta, answer.from, answer.to)}</b>
        <p>هذا ردّ على تلاوة لم تُرسل من هذا الهاتف. فإن كانت تلاوتك، وضعتُ ملاحظاته في مواضعك.</p>
        <button type="button" className="hz-btn" onClick={() => again(true)}>هي تلاوتي</button>
        <button type="button" className="hz-btn is-quiet" onClick={() => endAt(MINE)}>ليست لي</button>
      </div>
    </main>
  );
}
