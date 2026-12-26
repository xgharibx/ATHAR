/** What was sent to the sheikh: what still waits for him, and what he said. */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { useReread } from "@/hooks/useOnReturn";
import { getLetters } from "../db";
import { fromPhone } from "../fromPhone";
import type { Sent } from "../letter/letters";
import { answerIn, writeAnswer } from "../letter/post";
import { ago, countNotes } from "../say";
import { dayOf } from "../tend/day";
import { rangeName, type Quran } from "../words";
import { Sheet } from "./Sheet";

/** So many are shown. */
const MANY = 4;

export function LettersCard({ quran }: { quran: Quran }) {
  const navigate = useNavigate();
  const letters = useQuery({ queryKey: ["hifz2", "letters"], queryFn: getLetters, ...fromPhone });
  const [paste, setPaste] = React.useState(false);
  const [today] = useReread(() => dayOf(Date.now()));
  const list = letters.data?.slice(0, MANY) ?? [];
  if (!list.length) return null;
  const said = (x: Sent) => {
    // A name stands where nothing changes it: «أبو بكر», and never «عند أبو بكر».
    const who = x.sheikh || "شيخك";
    if (!x.answer) return `${x.sheikh ? `${x.sheikh}: ` : ""}لم يصل ردّه بعد، أُرسلت ${ago(today - dayOf(x.id))}`;
    return `${x.answer.accepted ? `قبلها ${who}` : `طلب ${who} إعادتها`}${x.answer.marks ? `، وعليها ${countNotes(x.answer.marks)}` : ""}`;
  };
  return (
    <section aria-labelledby="hz-letters">
      <h2 id="hz-letters" className="hz-title">عند شيخك</h2>
      <div className="hz-card hz-rows">
        {list.map((x) => {
          const told = <span><b>{rangeName(quran.q, quran.meta, x.from, x.to)}</b><small>{said(x)}</small></span>;
          return x.answer ? (
            <button key={x.id} type="button" className="hz-row" onClick={() => navigate(`/quran/hifz/record/${x.answer!.record}`)}>{told}<ChevronLeft size={18} aria-hidden="true" /></button>
          ) : <div key={x.id} className="hz-row">{told}</div>;
        })}
        {list.some((x) => !x.answer) ? <button type="button" className="hz-more" onClick={() => setPaste(true)}>وصلني ردّه</button> : null}
      </div>
      <PasteSheet open={paste} onClose={() => setPaste(false)} />
    </section>
  );
}

/** The answer's link opens Athar by itself; where it does not, the message is put here as it came. */
export function PasteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [text, setText] = React.useState("");
  const [wrong, setWrong] = React.useState(false);
  const put = (value: string) => {
    setText(value);
    const a = answerIn(value);
    setWrong(value.trim().length > 0 && !a);
    if (!a) return;
    onClose();
    setText("");
    navigate(`/quran/hifz/radd#${writeAnswer(a)}`);
  };
  return (
    <Sheet open={open} onClose={onClose} label="ردّ شيخك">
      <div className="hz-send">
        <h2>ردّ شيخك</h2>
        <p className="hz-line">افتح الرابط الذي في ردّه، وتوضع ملاحظاته هنا وحدها. فإن لم يفتح أثر، فانسخ رسالته كلها، والصقها هنا.</p>
        <textarea className="hz-input" rows={4} value={text} aria-label="رسالة شيخك" placeholder="الصق الرسالة هنا" onChange={(e) => put(e.target.value)} />
        {wrong ? <p className="hz-dim" role="alert">لا أجد في هذا ردًّا. انسخ الرسالة كاملة، بالرابط الذي في آخرها.</p> : null}
      </div>
    </Sheet>
  );
}
