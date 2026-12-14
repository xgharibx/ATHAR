/**
 * «انتقل إلى صفحة» — the Madina page's number, touched: type a page (in Arabic or
 * Western digits) and see what it holds before going, or jump to a juz'.
 */
import * as React from "react";
import { juzName } from "../data/divisions";
import { juzOf, pageOf, pageRange, refFromIndex, type Q2Meta } from "../data/meta";
import { arDigits } from "../data/arabic";
import { parsePageNumber } from "../data/pageNumber";

export function PagePicker({ meta, page, onGo }: { meta: Q2Meta; page: number; onGo: (page: number) => void }) {
  // Western digits, what the keypad types on every phone (Arabic ones typed still count).
  const [value, setValue] = React.useState(() => String(page));
  const picked = parsePageNumber(value);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const what = React.useMemo(() => {
    if (!picked) return null;
    const [first] = pageRange(meta, picked);
    const [s, a] = refFromIndex(meta, first);
    return `سورة ${meta.surahs[s - 1]!.name}، الآية ${arDigits(a)} — ${juzName(juzOf(meta, s, a))}`;
  }, [meta, picked]);

  const currentJuz = React.useMemo(() => {
    const [first] = pageRange(meta, page);
    const [s, a] = refFromIndex(meta, first);
    return juzOf(meta, s, a);
  }, [meta, page]);

  return (
    <div className="q2-pagepick">
      <h2 className="q2-h2" style={{ marginTop: 0 }}>انتقل إلى صفحة</h2>
      <form
        className="q2-pagepick-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (picked) onGo(picked);
        }}
      >
        <input
          ref={inputRef}
          className="q2-input q2-pagepick-input"
          inputMode="numeric"
          enterKeyHint="go"
          autoComplete="off"
          aria-label="رقم الصفحة، من ١ إلى ٦٠٤"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
        <button type="submit" className="q2-btn q2-press" disabled={!picked}>
          انتقل
        </button>
      </form>
      <p className="q2-small q2-pagepick-what" aria-live="polite">
        {what ?? "اكتب رقمًا من ١ إلى ٦٠٤"}
      </p>
      <p className="q2-eyebrow" style={{ marginTop: 14 }}>أو اختر جزءًا</p>
      <div className="q2-pagepick-juz" role="list">
        {meta.juz.map(([s, a], i) => {
          const p = pageOf(meta, s, a);
          return (
            <button
              key={i}
              type="button"
              role="listitem"
              className={`q2-pagepick-cell q2-press${currentJuz === i + 1 ? " is-on" : ""}`}
              onClick={() => onGo(p)}
              aria-label={`${juzName(i + 1)}، الصفحة ${arDigits(p)}`}
            >
              {arDigits(i + 1)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
