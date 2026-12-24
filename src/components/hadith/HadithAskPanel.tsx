/**
 * «اسأل عن الحديث»: a question about this hadith, answered by «اسأل أثر» in its
 * place (athar2/AskHere.tsx): each sentence with the mark that opens its source,
 * and the same leave asked before the first question goes out.
 */
import * as React from "react";
import { Sparkles } from "lucide-react";
import { splitHadithText } from "@/lib/hadithText";

// It loads only when the panel is opened.
const AskHere = React.lazy(() => import("@/athar2/AskHere"));

const OFFERS = ["ما المعنى الإجمالي لهذا الحديث؟", "ما فوائده؟", "ما معنى كلماته الغريبة؟", "ما حكمه عند العلماء؟"];
/** As many of its own words as tell it from any other. */
const WORDS = 18;

/** `name`: the hadith as the page names it, with its book and number. */
export function HadithAskPanel({ bookKey, n, name, text }: { bookKey: string; n: number; name: string; text: string }) {
  const words = splitHadithText(text).matn.split(/\s+/), begins = words.slice(0, WORDS).join(" ");
  return (
    <div dir="rtl" className="stack-y-3">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <Sparkles size={18} aria-hidden="true" className="text-(--accent)" /> اسأل عن الحديث
      </h2>
      <p className="text-xs leading-6 text-(--muted)">
        يجيبك «أثر» من هذا الحديث وشروحه وأحكام العلماء عليه، وتحت كل جملة بصمة تفتح مصدرها. وإن لم يجد قال ذلك.
      </p>
      <React.Suspense fallback={<p className="text-xs text-(--muted)">لحظات…</p>}>
        <AskHere key={`${bookKey}:${n}`} subject={`عن ${name}، «${begins}${words.length > WORDS ? "…" : ""}»`} offers={OFFERS} label="سؤالك عن الحديث" place="hadith" about={`${bookKey} ${n}`} />
      </React.Suspense>
    </div>
  );
}
