/** An answer of Athar's, piece by piece, each sentence with the mark that opens its source. */
import * as React from "react";
import { BookOpenText, ExternalLink, Fingerprint } from "lucide-react";
import { useAbout } from "./about";
import { Grades, OpinionsMap, ZakatCard } from "./Cards";
import { STANDS } from "../../supabase/functions/athar2/weigh";
import { gradeOf, mineFirst } from "./figures";
import { cutAround, replyFor, TONE_OF, touching } from "./judge";
import { VerseFigure } from "./Recited";
import type { Opened } from "./Source";
import { SumTable } from "./Sum";
import type { Shown, Turn } from "./talks";
import type { Hadith, Item, Mark, Own } from "./types";
import { Reply, Sign } from "./Verdict";

type Open = (o: Opened) => void;
const LONG = 460;
const short = (t: string) => (t.length > LONG ? `${t.slice(0, LONG).replace(/\s+\S*$/, "")} …` : t);

/** The gold fingerprint. It keeps to the last word of its sentence, so it never begins a line alone. */
export function Words({ text, sources, marks, open, className = "" }: { text: string; sources: Array<Item | Own>; marks: Mark[]; open: Open; className?: string }) {
  const at = text.trimEnd().lastIndexOf(" "), item = sources.find((s) => s.id === marks[0]?.id) ?? sources[0];
  if (!item) return <p className={className}>{text}</p>;
  return (
    <p className={className}>
      {at > 0 ? text.slice(0, at + 1) : null}
      <span className="a2-nb">
        {at > 0 ? text.trimEnd().slice(at + 1) : text}
        <button type="button" className="a2-mark" onClick={() => open({ item, marks })} aria-label={`أثر هذه الجملة: ${sources.map((s) => s.name).join("؛ ")}`}><Fingerprint aria-hidden="true" /></button>
      </span>
    </p>
  );
}

/** Views side by side: the map of them first, then each one's own words with their source. */
function Compare({ shown: { piece: p, marks }, of, open }: { shown: Shown; of: (ids: string[] | undefined) => Array<Item | Own>; open: Open }) {
  const { school } = useAbout(), rows = p.rows ?? [];
  return (
    <section className="a2-box" aria-label={p.title ?? "الأقوال"}>
      {p.title ? <h3 className="a2-words font-bold">{p.title}</h3> : null}
      <OpinionsMap rows={rows} />
      {mineFirst(rows, school).map((i) => { const r = rows[i]!; return (
        <div className="a2-row" key={`${r.who}-${i}`}>
          <h4 className="a2-label">{r.who}</h4>
          <Words text={r.text} sources={of(r.from)} marks={marks.filter((m) => m.row === i)} open={open} className="a2-words" />
          <p className="a2-note">{of(r.from).map((s) => s.name).join("؛ ")}</p>
        </div>
      ); })}
      {p.gone?.length ? <p className="a2-note mt-2">لم أجد فيما فتحته قولًا في هذا لـ: {p.gone.join("، ")}.</p> : null}
    </section>
  );
}

/** `about`: a long hadith is shown where it touches this saying, and the rest of it one touch away. */
function HadithFigure({ item, open, about }: { item: Hadith; open: Open; about?: string }) {
  const part = about && item.text.length > 700 ? cutAround(item, touching(item, about), 420) : null, words = item.text.split(" "), chain = words.slice(0, item.begin).join(" "), kinds = new Set(item.rulings.map((r) => gradeOf(r.ruling))), differ = kinds.has("sound") && kinds.has("weak");
  return (
    <figure className="a2-box">
      {chain && !part ? <details><summary className="a2-note min-h-9 cursor-pointer">الإسناد</summary><p className="a2-note mb-2">{chain}</p></details> : null}
      <blockquote className="a2-hadith">{part ? `${part.before ? "… " : ""}${part.text}${part.after ? " …" : ""}` : words.slice(item.begin).join(" ")}</blockquote>
      <figcaption className="a2-foot">
        <span className="a2-note me-auto">{item.name}</span>
        {differ ? null : <Grades hadith={item} />}
        <button type="button" className="a2-chip is-gold" onClick={() => open({ item, marks: [] })}><BookOpenText aria-hidden="true" /> التفاصيل</button>
      </figcaption>
      {differ ? <Grades hadith={item} /> : null}
    </figure>
  );
}

/** Where a saying stands: the head from the app, the sentence with its source, and what is sound in its place. */
function VerdictPiece({ shown: { piece: p, marks }, items, of, open }: { shown: Shown; items: Record<string, Item>; of: (ids: string[] | undefined) => Array<Item | Own>; open: Open }) {
  const stands = p.stands ?? "unknown", alt = p.alt ? items[p.alt] : undefined;
  return (
    <section className="a2-pieces" aria-label={STANDS[stands]}>
      <h3 className="a2-verdict"><Sign tone={TONE_OF[stands] ?? "unknown"} /><span className="flex-1">{STANDS[stands]}</span></h3>
      <blockquote className="a2-hadith">«{p.said}»</blockquote>
      <Words text={p.text ?? ""} sources={of(p.from)} marks={marks} open={open} className="a2-words" />
      {p.from?.length ? <p className="a2-note">{of(p.from).map((s) => s.name).join("؛ ")}</p> : null}
      {stands === "unknown" ? <p className="a2-unknown">وهذا وحده لا يعني أنه لا يصح: قد يكون في كتاب لم يُفتح.</p> : null}
      {alt?.kind === "hadith" ? <div><p className="a2-label mb-2">والثابت في هذا المعنى</p><HadithFigure item={alt} open={open} about={p.said} /></div> : null}
    </section>
  );
}

function Piece({ shown, items, own, lead, differs, open, ask }: { shown: Shown; items: Record<string, Item>; own: Own | null; lead: boolean; /** The views laid under the answer are not one. */ differs: boolean; open: Open; ask: (text: string) => void }) {
  const { piece: p, marks } = shown, of = (ids: string[] | undefined) => (ids ?? []).map((id) => (id === "my_day" ? own : items[id])).filter((i): i is Item | Own => Boolean(i)), item = p.id ? items[p.id] : undefined;
  switch (p.type) {
    case "claim": {
      // The sentence that leads is somebody's: whose fatwa or book it is stands under it, and not only behind its mark.
      const from = lead ? [...new Set(of(p.from).filter((i) => i.kind === "fatwa" || i.kind === "book").map((i) => i.name))].slice(0, 2).join("؛ ") : "";
      return <><Words text={p.text ?? ""} sources={of(p.from)} marks={marks} open={open} className={lead ? "a2-lead" : "a2-words"} />{from ? <p className="a2-note mt-1">{from}{differs && !/خلاف|اختلف/.test(p.text ?? "") ? <>. <b>وفي المسألة خلاف، وأقوال العلماء هنا:</b></> : null}</p> : null}</>;
    }
    case "say": return <p className="a2-words whitespace-pre-line">{p.text}</p>;
    case "unknown": return <p className="a2-unknown">{p.text}</p>;
    case "verse": return item?.kind === "verse" ? <VerseFigure verse={item} open={open} /> : null;
    case "hadith": return item?.kind === "hadith" ? <HadithFigure item={item} open={open} /> : null;
    case "verdict": return <VerdictPiece shown={shown} items={items} of={of} open={open} />;
    case "fatwa":
    case "book": return item?.kind === "fatwa" || item?.kind === "book" ? (
      <figure className="a2-box">
        <figcaption className="a2-label">{item.name}</figcaption>
        <blockquote className="a2-words mt-1">{short(item.kind === "book" ? item.part ?? item.text : item.text)}</blockquote>
        <div className="a2-foot"><button type="button" className="a2-chip" onClick={() => open({ item, marks: [] })}>النص كاملًا</button><a className="a2-chip is-gold ms-auto" href={item.url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> المصدر</a></div>
      </figure>
    ) : null;
    case "compare": return <Compare shown={shown} of={of} open={open} />;
    case "card": return item?.kind !== "sum" ? null : item.sum.what === "zakat" ? <ZakatCard sum={item.sum} /> : <div className="a2-box"><SumTable sum={item.sum} /></div>;
    case "ask": return (
      <div>
        <p className="a2-words font-semibold">{p.text}</p>
        {p.options?.length ? <div className="a2-steps mt-2">{p.options.map((o, i) => <button type="button" key={o} className="a2-chip is-gold min-h-11!" onClick={() => ask(o)}>{shown.labels?.[i] ?? o}</button>)}</div> : null}
      </div>
    );
    default: return null;
  }
}

/** `bare`: only the answer, without the card to send back. `plain`: no sentence leads the others. */
export function Pieces({ turn, open, ask, bare = false, plain = false }: { turn: Turn; open: Open; ask: (text: string) => void; bare?: boolean; plain?: boolean }) {
  // A verdict leads by itself: a sentence leads only where there is none.
  const verdicts = turn.shown.filter((s) => s.piece.type === "verdict"), first = verdicts.length || plain ? undefined : turn.shown.find((s) => s.piece.type === "claim")?.n, own: Own | null = turn.sent?.day.length ? { kind: "record", id: "my_day", name: "من سجلّك في أثر، كما أُرسل", text: turn.sent.day.map((d) => d.line).join("\n") } : null;
  // The house's own answer leads, and is not left to stand for everyone's where the schools or the scholars hold another.
  const differs = turn.shown.some(({ piece: p }) => p.type === "compare" && new Set((p.rows ?? []).flatMap((r) => r.view ?? [])).size > 1);
  // Said by the app, whatever the answer says: a fatwa carried is not a fatwa given.
  const carried = (turn.by === "athar" || turn.review === "done") && turn.state === "done" && turn.shown.some(({ piece: p }) => [p.id, ...(p.from ?? []), ...(p.rows ?? []).flatMap((r) => r.from)].some((id) => id && turn.items[id]?.kind === "fatwa"));
  return (
    <div className="a2-pieces">
      {turn.shown.map((s) => <div className="a2-piece" key={s.n}><Piece shown={s} items={turn.items} own={own} lead={s.n === first} differs={differs} open={open} ask={ask} /></div>)}
      {verdicts.length && turn.state === "done" && !bare ? <Reply lines={verdicts.slice(0, 4).flatMap((s) => replyFor(s.piece, turn.items))} /> : null}
      {carried ? <p className="a2-unknown">هذا نقل عن فتوى منشورة، وليس فتوى في حالتك. ولحالتك الخاصة اسأل دار الإفتاء.</p> : null}
    </div>
  );
}
