/** Choosing what to recite, or what to learn: a surah, some of its ayahs, or a printed page. */
import * as React from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Pickers";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { arDigits } from "@/quran2/data/arabic";
import { useQ2Store } from "@/quran2/store";
import { lessonAddress, reciteAddress } from "../plan";
import { howLong } from "../say";
import { setSettings, useSettings } from "../settings";
import { pageOfWord, rangeName, type Quran } from "../words";
import { Sheet } from "./Sheet";

export function PassageSheet({ quran, open, onClose, onGo, learn = false, person = false }: {
  quran: Quran;
  open: boolean;
  onClose: () => void;
  onGo: (address: string) => void;
  /** It is chosen to be learned, and not to be recited. */
  learn?: boolean;
  /** Or to be recited to somebody who is there, the phone in their hands. */
  person?: boolean;
}) {
  const { q, meta, pages } = quran;
  const settings = useSettings();
  const lastRead = useQ2Store((s) => s.lastRead);
  const [by, setBy] = React.useState<"ayahs" | "page">("ayahs");
  const [[s, from, to], choose] = React.useState<[number, number, number]>(() => settings.passage ?? (lastRead ? [lastRead.s, 1, meta.surahs[lastRead.s - 1]!.ayahs] : [67, 1, 30]));
  const count = meta.surahs[s - 1]!.ayahs;
  const a = Math.min(count, Math.max(1, from));
  const b = Math.min(count, Math.max(a, to));
  const [page, setPage] = React.useState(() => pageOfWord(pages, q.first(s, a)));
  const p = Math.min(604, Math.max(1, page));
  const words = by === "page" ? pages[p]! - pages[p - 1]! : q.after(s, b) - q.first(s, a);
  const name = by === "page" ? rangeName(q, meta, pages[p - 1]!, pages[p]!) : rangeName(q, meta, q.first(s, a), q.after(s, b));
  const go = () => {
    if (by === "ayahs") setSettings({ passage: [s, a, b] });
    if (learn) return onGo(lessonAddress(by === "page" ? [q.ayahOf(pages[p - 1]!), q.ayahOf(pages[p]! - 1) + 1] : [q.surahAt[s - 1]! + a - 1, q.surahAt[s - 1]! + b]));
    const what = by === "page" ? `page=${p}` : `s=${s}&from=${a}&to=${b}`;
    onGo(person ? `/quran/hifz/person?${what}` : reciteAddress(settings.way, what));
  };
  return (
    <Sheet open={open} onClose={onClose} label={learn ? "ما الذي تحفظه؟" : person ? "ما الذي تعرضه؟" : "اختر موضعًا"}>
      <div className="hz-passage">
        <h2>{learn ? "ما الذي تحفظه الآن؟" : person ? "ما الذي تعرضه عليه؟" : "اختر موضعًا"}</h2>
        <SegmentedControl label="بماذا تختار؟" value={by} options={[{ value: "ayahs", label: "سورة وآيات" }, { value: "page", label: "صفحة" }]} onChange={setBy} />
        {by === "ayahs" ? (
          <>
            <Select className="q2-input" title="اختر السورة" aria-label="السورة" value={s} onChange={(e) => { const n = Number(e.target.value); choose([n, 1, meta.surahs[n - 1]!.ayahs]); }}>
              {meta.surahs.map((x, i) => <option key={x.start} value={i + 1}>{arDigits(i + 1)}. {x.name} ({arDigits(x.ayahs)} آية)</option>)}
            </Select>
            <div className="hz-two">
              <label>من الآية<NumberField className="q2-input" min={1} max={count} value={a} onChange={(e) => choose([s, Number(e.target.value) || 1, to])} /></label>
              <label>إلى الآية<NumberField className="q2-input" min={a} max={count} value={b} onChange={(e) => choose([s, from, Number(e.target.value) || a])} /></label>
            </div>
            {a !== 1 || b !== count ? <button type="button" className="hz-chip" onClick={() => choose([s, 1, count])}>السورة كاملة</button> : null}
          </>
        ) : (
          <label>رقم الصفحة، من ١ إلى ٦٠٤<NumberField className="q2-input" min={1} max={604} value={p} onChange={(e) => setPage(Number(e.target.value) || 1)} /></label>
        )}
        <button type="button" className="hz-btn is-wide" onClick={go}>ابدأ: {name}</button>
        <p className="hz-dim">{learn ? "آية آية مع المعلّم، وما زاد عن صفحة يُقسم على أيام." : person ? "ثم أعطِ الهاتف لشيخك أو أخيك، واتلُ من حفظك." : `نحو ${howLong(words * 600)} من التلاوة.`}</p>
      </div>
    </Sheet>
  );
}
