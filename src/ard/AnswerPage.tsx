/** The sheikh's answer, opened in a browser: what he marked, and the way into Athar, which puts it where it belongs. */
import * as React from "react";
import type { Marks } from "@/hifz2/letter/marks";
import { Slate } from "@/hifz2/letter/Slate";
import { RIGHT, writeAnswer, type Answer } from "@/hifz2/letter/post";
import { SAYS } from "@/hifz2/letter/tell";
import { Leaf } from "./Leaf";
import { Brand, Sources } from "./Letter";
import type { Passage } from "./passage";
import { onPhone } from "./phone";

export function AnswerPage({ answer, passage }: { answer: Answer; passage: Passage }) {
  const { words } = passage;
  const marks = React.useMemo<Marks>(() => new Map(answer.marks.map((m) => [m.word, { says: m.says, note: m.note ?? "" }])), [answer]);
  const told = answer.marks.filter((m) => m.says !== RIGHT);
  const data = writeAnswer(answer);
  const phone = onPhone();
  const [open, setOpen] = React.useState(false);
  if (open) {
    return (
      <main className="hz is-full">
        <Slate from={answer.from} to={answer.to} words={words} view={(p) => <Leaf {...p} onWord={() => undefined} index={passage.index} leaves={passage.leaves} />} noticed={new Map()} marks={marks} onMark={() => undefined} end={{ label: "رجوع", onEnd: () => setOpen(false) }} hint={passage.name} />
      </main>
    );
  }
  return (
    <main className="hz">
      <Brand />
      <div className="ard-begin">
        <h1><small>ردّ شيخك{answer.sheikh ? `: ${answer.sheikh}` : ""}</small>{passage.name}</h1>
        <section className="hz-card hz-set">
          <div className="hz-head"><b>{answer.accepted ? "مقبولة" : "تعيدها بعد المراجعة"}</b></div>
          {answer.note ? <p className="hz-line">{answer.note}</p> : null}
          {told.length ? <ul className="hz-says">{told.map((m) => <li key={m.word}><b className="hz-q">{words.text(m.word)}</b><span>{words.place(m.word)}، {SAYS[m.says]}{m.note ? `: ${m.note}` : ""}</span></li>)}</ul> : <p className="hz-dim">بلا ملاحظات على كلمة.</p>}
          <button type="button" className="hz-btn is-wide is-quiet" onClick={() => setOpen(true)}>أرني إياها في الصفحة</button>
        </section>
        {phone ? <a className="hz-btn is-wide" href={`app.athar://open/quran/hifz/radd?d=${data}`}>ضعها في تطبيق أثر</a> : null}
        <a className={`hz-btn is-wide${phone ? " is-quiet" : ""}`} href={`/quran/hifz/radd#${data}`}>{phone ? "أستعمل أثر في المتصفح" : "ضعها في أثر"}</a>
        <p className="hz-dim">فتعود إليك مواضعها في أيامها، حتى تثبت.</p>
        <Sources />
      </div>
    </main>
  );
}
