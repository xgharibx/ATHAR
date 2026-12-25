/** The frame over a picture: what stays inside is read, and what is outside goes nowhere. */
import * as React from "react";
import { Fingerprint } from "lucide-react";
import { AskError, TROUBLE } from "./client";
import { readsOnPhone } from "./outside";
import { cutPicture, type Edges, LEAST, moved, type Picture, readWords, WHOLE } from "./pictures";

const SIDES: Array<{ side: keyof Edges; name: string; upright: boolean }> = [{ side: "top", name: "الحد الأعلى", upright: true }, { side: "bottom", name: "الحد الأسفل", upright: true }, { side: "right", name: "الحد الأيمن", upright: false }, { side: "left", name: "الحد الأيسر", upright: false }];
const pc = (n: number) => `${n * 100}%`;

export function PictureCut({ picture, onRead, onType }: { picture: Picture; /** `guessed`: a model read it, and not the phone. */ /** `look`: they want to look over the words before anything is done with them. */ onRead: (text: string, shown: Picture, unsure: boolean, guessed: boolean, look: boolean) => void; onType: () => void }) {
  const [e, setE] = React.useState<Edges>(WHOLE), [reading, setReading] = React.useState<"" | "check" | "look">(""), [trouble, setTrouble] = React.useState(""), [here, setHere] = React.useState(false);
  const frame = React.useRef<HTMLDivElement>(null), going = React.useRef<AbortController | null>(null);
  React.useEffect(() => { let gone = false; void readsOnPhone().then((yes) => { if (!gone) setHere(yes); }); return () => { gone = true; going.current?.abort(); }; }, []);
  const drag = (side: keyof Edges) => (p: React.PointerEvent<HTMLButtonElement>) => {
    if (p.type === "pointerdown") p.currentTarget.setPointerCapture(p.pointerId);
    else if (!p.currentTarget.hasPointerCapture(p.pointerId)) return;
    p.stopPropagation(); p.preventDefault();
    const r = frame.current!.getBoundingClientRect(), x = (p.clientX - r.left) / r.width, y = (p.clientY - r.top) / r.height;
    if (p.type !== "pointerdown") setE((was) => moved(was, side, side === "top" ? y : side === "bottom" ? 1 - y : side === "left" ? x : 1 - x));
  };
  const step = (side: keyof Edges) => (k: React.KeyboardEvent) => {
    const by = ({ ArrowDown: ["top", "bottom"], ArrowUp: ["bottom", "top"], ArrowRight: ["left", "right"], ArrowLeft: ["right", "left"] } as Record<string, [string, string]>)[k.key];
    if (!by || !by.includes(side)) return;
    k.preventDefault(); setE((was) => moved(was, side, was[side] + (by[0] === side ? 0.02 : -0.02)));
  };
  const read = async (how: "check" | "look") => {
    if (reading) return;
    const mine = new AbortController(); going.current = mine; setReading(how); setTrouble("");
    try {
      const cut = await cutPicture(picture, e), { text, unsure } = await readWords(cut, mine.signal);
      if (mine.signal.aborted) return;
      if (text) onRead(text, cut, unsure, !here, how === "look"); else setTrouble("لم أجد في هذا الجزء كلامًا يُقرأ. وسّع الإطار، أو اكتبه بنفسك.");
    } catch (error) { if (!mine.signal.aborted) { const t = error instanceof AskError ? TROUBLE[error.code] : TROUBLE.failed; setTrouble(`${t === TROUBLE.failed || t === TROUBLE.broken ? "تعذّرت قراءة الصورة الآن" : t.title}. يمكنك أن تكتب الكلام بنفسك، والتحقّق منه يعمل على هاتفك.`); } }
    finally { if (!mine.signal.aborted) setReading(""); }
  };
  return (
    <>
      <p className="a2-words">حرّك الإطار حتى لا يبقى إلا الكلام.</p>
      <div className="a2-cut" ref={frame} dir="ltr" data-sheet-no-drag="" style={{ aspectRatio: `${picture.width} / ${picture.height}`, width: `min(100%, calc(46vh * ${(picture.width / picture.height).toFixed(4)}))` }}>
        <div className="a2-cut-view">
          <img src={picture.url} alt="الصورة التي وصلتك" draggable={false} />
          <div className="a2-cut-in" style={{ top: pc(e.top), bottom: pc(e.bottom), left: pc(e.left), right: pc(e.right) }} aria-hidden="true" />
        </div>
        {SIDES.map(({ side, name, upright }) => (
          <button key={side} type="button" role="slider" aria-label={name} aria-orientation={upright ? "vertical" : "horizontal"} aria-valuemin={0} aria-valuemax={Math.round((1 - LEAST) * 100)} aria-valuenow={Math.round(e[side] * 100)} className={`a2-cut-side is-${side}`}
            style={upright ? { [side]: pc(e[side]), left: pc((e.left + 1 - e.right) / 2) } : { [side]: pc(e[side]), top: pc((e.top + 1 - e.bottom) / 2) }}
            onPointerDown={drag(side)} onPointerMove={drag(side)} onKeyDown={step(side)} />
        ))}
      </div>
      <p className="a2-note mt-3">{here ? "تُقرأ الصورة على هاتفك وحده ولا تُرسل. أما كلامها المكتوب فيُرسل عند التحقّق إلى خادم أثر، ثم إلى OpenAI، ليُوزن." : "ما خارج الإطار لا يُرسل: كالأسماء والأرقام والوجوه. أما ما داخله فيُرسل إلى خادم أثر، ثم إلى OpenAI، ليُقرأ كلامه ويُوزن."}</p>
      {trouble ? <p className="a2-unknown mt-3" role="alert">{trouble}</p> : null}
      <div className="mt-4 grid gap-2">
        <button type="button" disabled={Boolean(reading)} aria-busy={reading === "check"} onClick={() => void read("check")} className="a2-btn flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-(--accent) px-4 font-bold text-(--on-accent) disabled:opacity-70">{reading === "check" ? <><Fingerprint className="a2-looking h-5 w-5" aria-hidden="true" /> يقرأ الكلام…</> : "اقرأها وتحقّق منها"}</button>
        <button type="button" disabled={Boolean(reading)} aria-busy={reading === "look"} onClick={() => void read("look")} className="a2-btn flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-(--stroke) px-4 font-semibold disabled:opacity-70">{reading === "look" ? <><Fingerprint className="a2-looking h-5 w-5" aria-hidden="true" /> يقرأ الكلام…</> : "أراجع كلامها أولًا"}</button>
        <button type="button" onClick={onType} className="a2-btn min-h-12 rounded-2xl border border-(--stroke) px-4 font-semibold">أكتبه بنفسي</button>
      </div>
    </>
  );
}
