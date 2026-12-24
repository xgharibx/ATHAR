/** The source behind a sentence: the text as its book has it, with the very words lit. */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { BookOpenText, Check, ExternalLink, Fingerprint } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { placeOf } from "./read";
import { SumTable } from "./Sum";
import type { Item, Mark, Own } from "./types";

/** `lit`: words the phone itself found there, by their place in the text. */
export type Opened = { item: Item | Own; marks: Mark[]; lit?: Array<{ id: string; at: number; end: number }> };

/** A sheet's name and its close button: they stay while the text under them scrolls. */
export function SheetHead({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return <div className="a2 flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-2" dir="rtl"><div className="min-w-0">{children}</div><div className="shrink-0"><ModalCloseButton onClose={onClose} /></div></div>;
}

/** A text with some of its own words lit. */
export function Lit({ text, words }: { text: string; words: string[] }) {
  const out: React.ReactNode[] = [];
  let to = 0;
  for (const [at, w] of words.map((w) => [text.indexOf(w), w] as const).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0])) {
    if (at < to) continue;
    out.push(text.slice(to, at), <mark key={at}>{w}</mark>);
    to = at + w.length;
  }
  return <>{out}{text.slice(to)}</>;
}

/** A text with what stands at these places lit. */
export function LitAt({ text, lit }: { text: string; lit: Array<{ at: number; end: number }> }) {
  const out: React.ReactNode[] = [];
  let to = 0;
  for (const { at, end } of [...lit].sort((a, b) => a.at - b.at)) { if (at < to || end <= at) continue; out.push(text.slice(to, at), <mark key={at}>{text.slice(at, end)}</mark>); to = end; }
  return <>{out}{text.slice(to)}</>;
}

const KIND: Record<(Item | Own)["kind"], string> = { verse: "آية", hadith: "حديث", fatwa: "فتوى منشورة", book: "كتاب", sum: "حساب بالكود", record: "من سجلّك" };
export function SourceSheet({ opened, onClose }: { opened: Opened | null; onClose: () => void }) {
  const navigate = useNavigate();
  // The sheet keeps what it held while it slides away.
  const [kept, setKept] = React.useState(opened);
  if (opened && opened !== kept) setKept(opened);
  const body = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!opened) return;
    const t = setTimeout(() => body.current?.querySelector("mark")?.scrollIntoView({ block: "center" }), 60);
    return () => clearTimeout(t);
  }, [opened]);
  const item = kept?.item, words = (where: Mark["in"]) => (kept?.marks ?? []).filter((m) => m.id === item?.id && m.in === where).map((m) => m.words);
  const at = (kept?.lit ?? []).filter((l) => l.id === item?.id), place = item && item.kind !== "record" ? placeOf(item) : null, weighed = (kept?.marks ?? []).some((m) => m.id === item?.id);
  return (
    <Modal open={opened !== null} onClose={onClose} ariaLabel={item?.name ?? "المصدر"} portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      {item ? (
        <>
          <SheetHead onClose={onClose}>
            <h2 className="a2-lead flex flex-wrap items-center gap-2">{weighed ? <><Fingerprint className="h-6 w-6 text-(--a2-gold)" aria-hidden="true" /> أثر هذه الجملة</> : item.name}<span className="a2-chip is-gold">{KIND[item.kind]}</span></h2>
            <Dialog.Description className={weighed ? "a2-note font-semibold text-(--fg)!" : "sr-only"}>{item.name}</Dialog.Description>
          </SheetHead>
          <div ref={body} className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl">
            <div className="a2-source a2-box px-4!">
              {item.kind === "sum" ? <SumTable sum={item.sum} />
                : item.kind === "verse" ? <p className="a2-verse whitespace-normal">{at.length ? <LitAt text={item.text} lit={at} /> : <Lit text={item.text} words={words("text")} />}</p>
                  : <p className={item.kind === "hadith" ? "a2-hadith" : "a2-words"}>{at.length ? <LitAt text={item.text} lit={at} /> : <Lit text={item.text} words={words("text")} />}</p>}
              {item.kind === "verse" ? <p className="a2-words mt-4"><span className="a2-label">التفسير الميسر </span><Lit text={item.tafsir} words={words("more")} /></p> : null}
            </div>
            {item.kind === "hadith" ? (
              <>
                <div className="a2-foot">{(item.rulings.length ? item.rulings.map((r) => `${r.scholar}: ${r.ruling}`) : [item.grade]).map((g) => <span key={g} className="a2-chip">{g}</span>)}</div>
                {item.also.length ? <p className="a2-note mt-3">ونحوه في: {item.also.map((a) => a.name).join("، ")}</p> : null}
                {item.explanation ? (
                  <details className="mt-3" open={words("more").length > 0}>
                    <summary className="a2-label min-h-11 cursor-pointer py-2">الشرح، من موسوعة الأحاديث النبوية</summary>
                    <p className="a2-source a2-words"><Lit text={item.explanation.text} words={words("more")} /></p>
                    {item.explanation.lessons.length ? <ul className="a2-words mt-2 list-inside list-disc">{item.explanation.lessons.map((l) => <li key={l}>{l}</li>)}</ul> : null}
                  </details>
                ) : null}
              </>
          ) : null}
          {item.kind === "fatwa" ? <p className="a2-note mt-3">{[item.by, item.date].filter(Boolean).join(" · ")}{item.question ? <><br />السؤال: {item.question}</> : null}</p> : null}
          {item.kind === "book" ? <p className="a2-note mt-3">{[item.author, item.school].filter(Boolean).join(" · ")}</p> : null}
          {item.kind === "record" ? <p className="a2-note mt-3">هذا ما أذِنت بإرساله من سجلّك، ولم يُرسل غيره.</p> : null}
            {item.kind === "sum" ? <p className="a2-note mt-3">حسبها الكود، لا الذكاء الاصطناعي.</p> : null}
          {place || weighed ? (
            <div className="a2-steps mt-5 items-center">
              {weighed ? <span className="a2-chip is-ok min-h-11!"><Check aria-hidden="true" /> النص يقول ما تقوله الجملة</span> : null}
              {!place ? null : "app" in place ? (
                <button type="button" className="a2-chip is-gold min-h-11!" onClick={() => { onClose(); navigate(place.app); }}><BookOpenText aria-hidden="true" /> افتحه في {item.kind === "verse" ? "المصحف" : "كتب الحديث"}</button>
              ) : <a className="a2-chip is-gold min-h-11!" href={place.web} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> {place.label}</a>}
            </div>
          ) : null}
        </div>
        </>
      ) : null}
    </Modal>
  );
}
