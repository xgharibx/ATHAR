/**
 * «القرآن الكريم» — «اسأل عن الآية»: a question about this ayah, answered by
 * «اسأل أثر» in its place (athar2/AskHere.tsx): each sentence with the mark that
 * opens its source, and the same leave asked before the first question goes out.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Columns3 } from "lucide-react";
import { Q2Loading } from "../components/ui";
import { arDigits } from "../data/arabic";
import { useQ2Meta } from "../hooks";

const AskHere = React.lazy(() => import("@/athar2/AskHere"));

const OFFERS = ["ما المعنى الإجمالي لهذه الآية؟", "ما سبب نزولها؟", "ماذا تعلّمني هذه الآية؟", "هل اختلف المفسرون فيها؟"];

export function AskPanel({ s, a }: { s: number; a: number }) {
  const navigate = useNavigate(), name = useQ2Meta().data?.surahs[s - 1]?.name ?? arDigits(s);
  return (
    <div>
      <p className="q2-small" style={{ lineHeight: 1.9, marginBottom: 8 }}>
        اسأل «أثر» عن هذه الآية، فيجيبك من التفاسير والكتب، وتحت كل جملة بصمة تفتح مصدرها. وإن لم يجد قال ذلك.
      </p>
      <React.Suspense fallback={<Q2Loading of="text" count={4} />}>
        <AskHere key={`${s}:${a}`} subject={`عن الآية ${arDigits(a)} من سورة ${name}`} offers={OFFERS} label="سؤالك عن الآية" place="ayah" about={`${s}:${a}`} />
      </React.Suspense>
      <button type="button" className="q2-link" style={{ marginTop: 8 }} onClick={() => navigate(`/quran/tafsir/${s}/${a}`)}>
        <Columns3 size={14} aria-hidden="true" /> اقرأ التفاسير السبعة بنفسك
      </button>
    </div>
  );
}
