/**
 * The sheikh beside you: the phone is in his hands, the page before him, and a touch marks what needs a word from him,
 * while it is recited or after it. What he marks counts as his word does: over whatever Athar heard.
 */
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-hot-toast";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { endAt } from "@/lib/appHistory";
import { usePageMode } from "@/lib/backStack";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import "@/styles/hifz2.css";
import { getSitting, saveSitting } from "../db";
import { leavePage } from "../leave";
import { overrule, recordBy } from "../letter/letters";
import { marksOf, type Marks } from "../letter/marks";
import type { Noticed, Says } from "../letter/post";
import { End, Slate, type Verdict, type Words } from "../letter/Slate";
import { noticedIn } from "../letter/what";
import { MushafView } from "../parts/MushafView";
import { Top } from "../parts/Top";
import { readRanges } from "../plan";
import { getSettings, setSettings } from "../settings";
import { useQuran } from "../useQuran";
import { pageOfWord, placeName, rangeName, written, type Quran } from "../words";

const HOME = "/quran/hifz";

export default function PersonPage() {
  const quran = useQuran();
  const [params] = useSearchParams();
  const ranges = React.useMemo(() => quran.data && readRanges(quran.data.q, quran.data.pages, params), [quran.data, params]);
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  if (!ranges) return <main className="hz"><Top title="على شيخك" /><div className="hz-none"><p>اختر أولًا ما تعرضه.</p><button type="button" className="hz-btn" onClick={() => endAt(HOME)}>اختر موضعًا</button></div></main>;
  const after = Number(params.get("after")) || null;
  return <PersonView key={ranges.join()} quran={quran.data} from={ranges[0]![0]} to={ranges.at(-1)![1]} after={after} />;
}

function PersonView({ quran, from, to, after }: { quran: Quran; from: number; to: number; /** The record of the recitation he looks at, if Athar has heard it. */ after: number | null }) {
  const { q, meta, pages } = quran;
  const navigate = useNavigate();
  const [marks, setMarks] = React.useState<Marks>(() => new Map());
  const [verdict, setVerdict] = React.useState<Verdict>(() => ({ accepted: null, note: "", sheikh: getSettings().names.sheikh }));
  const [step, setStep] = React.useState<"mark" | "end">("mark");
  const [busy, setBusy] = React.useState(false);
  const [noticed, setNoticed] = React.useState<Map<number, Noticed>>(() => new Map());
  useKeepScreenAwake(step === "mark", { idleMinutes: null });
  usePageMode(true, () => (step === "end" ? setStep("mark") : leavePage()));
  React.useEffect(() => {
    if (after) void getSitting(after).then((r) => r && setNoticed(new Map(noticedIn(r.marks, from, to))), () => undefined);
  }, [after, from, to]);
  const onMark = React.useCallback((w: number, m: { says: Says; note: string } | null) => {
    setMarks((had) => {
      const now = new Map(had);
      if (m) now.set(w, m);
      else now.delete(w);
      return now;
    });
  }, []);
  const words = React.useMemo<Words>(() => ({ page: (w) => pageOfWord(pages, w), text: (w) => written(quran, w), place: (w) => placeName(q, w) }), [quran, q, pages]);
  const name = rangeName(q, meta, from, to);
  const keep = async () => {
    setBusy(true);
    const at = Date.now();
    const said = marksOf(marks);
    try {
      setSettings({ names: { ...getSettings().names, sheikh: verdict.sheikh.trim() } });
      await saveSitting(q, recordBy({ at, from, to, name: verdict.sheikh.trim(), accepted: verdict.accepted === true, note: verdict.note.trim(), marks: said }));
      if (after) await overrule(q, after, said);
      navigate(`${HOME}/record/${at}`, { replace: true });
    } catch {
      setBusy(false);
      toast.error("لم تُحفظ. أعد المحاولة.");
    }
  };
  if (step === "end") {
    return (
      <main className="hz">
        <Top title={name} />
        <End words={words} marks={marks} verdict={verdict} onVerdict={setVerdict} onBack={() => setStep("mark")} busy={busy} action={{ label: "احفظ", onDo: () => void keep() }} note="تعود إليه الكلمات التي علّمت عليها في أيامها، حتى تثبت." />
      </main>
    );
  }
  return (
    <main className="hz is-full">
      <Top title={name} />
      <Slate
        from={from}
        to={to}
        words={words}
        view={(p) => <MushafView quran={quran} page={p.page} look={p.look} onWord={p.onWord} focus={p.focus} label="الصفحة التي يسمعها شيخك" />}
        noticed={noticed}
        marks={marks}
        onMark={onMark}
        live={!after}
        end={{ label: "أنهيت", onEnd: () => setStep("end") }}
        hint={after ? "ما تحته نقاط لاحظه أثر، والحكم لك" : "المس كل كلمة يخطئ فيها"}
      />
    </main>
  );
}
