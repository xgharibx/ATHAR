/**
 * The verdict on a message someone received: each saying in it held against
 * the Quran and the books of hadith, with the words that match lit, the words
 * that don't marked, and a card to send back. Every head says in words what
 * its sign and its colour say.
 */
import * as React from "react";
import { BookOpenText, Check, Copy, Fingerprint, type LucideIcon, MessageCircle, Search, Send, TriangleAlert, X } from "lucide-react";
import toast from "react-hot-toast";
import type { Finding } from "../../supabase/functions/athar2/check";
import { arNum } from "@/lib/formatNumber";
import { writeClipboard } from "@/lib/nativeUI";
import { Grades } from "./Cards";
import { gradeOf } from "./figures";
import { sendReply } from "./share";
import { LitAt, type Opened } from "./Source";
import { adviceOf, askForeign, askWhence, type Check as Checked, cutAround, furtherOf, judge, REPLY_OPENS, type ReplyLine, replyTo, replyWords, type Tone } from "./judge";

type Open = (o: Opened) => void;
const SIGN: Record<Tone, LucideIcon> = { ok: Check, no: X, mind: TriangleAlert, unknown: Search, said: MessageCircle };
export function Sign({ tone }: { tone: Tone }) { const Icon = SIGN[tone]; return <span className={`a2-sign is-${tone}`} aria-hidden="true"><Icon /></span>; }

/** The message's own words, with those that are not in the book marked. */
function Said({ words }: { words: Finding["words"] }) {
  const runs: Array<{ odd: boolean; text: string }> = [];
  for (const w of words) { const last = runs.at(-1); if (last && last.odd === w.odd) last.text += ` ${w.text}`; else runs.push({ ...w }); }
  return <>{runs.map((r, i) => <React.Fragment key={i}>{i ? " " : null}{r.odd ? <mark className="a2-odd">{r.text}<span className="sr-only"> (ليست في النص)</span></mark> : r.text}</React.Fragment>)}</>;
}

/** One saying: what it comes to, the words as they came, and the text as its book has it. */
export function Found({ finding: f, at, of, open, ask }: { finding: Finding; at: number; of: number; open: Open; ask: (question: string) => void }) {
  const { tone, head, notes } = judge(f), further = furtherOf(f), odd = f.words.some((w) => w.odd), first = f.items[0], hadith = first?.kind === "hadith" ? first : null, kinds = new Set(hadith?.rulings.map((r) => gradeOf(r.ruling))), differ = kinds.has("sound") && kinds.has("weak");
  // The words as they came are shown where they differ from the book, or where there is no book to show.
  const came = !first || odd || Boolean(f.lost?.length) || f.found === "misquoted";
  return (
    <section className="a2-box a2-found" aria-label={of > 1 ? `النص ${arNum(at)} من ${arNum(of)}` : "النص"}>
      <h3 className="a2-found-head"><Sign tone={tone} /><span className="flex-1">{head}</span>{of > 1 ? <span className="a2-note shrink-0" aria-hidden="true">{arNum(at)} من {arNum(of)}</span> : null}</h3>
      {came ? <div className="mt-2"><p className="a2-label">في الرسالة</p><p className="a2-words"><Said words={f.words} /></p></div> : null}
      {notes.map((n) => <p key={n} className="a2-note mt-2">{n}</p>)}
      {f.items.length ? (
        <figure className="mt-2">
          {came ? <figcaption className="a2-label">{hadith ? "في الكتاب" : "في المصحف"}</figcaption> : null}
          <blockquote className={hadith ? "a2-source a2-hadith" : "a2-source a2-verse whitespace-normal"}>
            {f.items.map((item, i) => { const cut = cutAround(item, f.lit, 520); return <React.Fragment key={item.id}>{i ? " ۝ " : null}{cut.before ? "… " : null}<LitAt text={cut.text} lit={cut.lit} />{cut.after ? " …" : null}</React.Fragment>; })}
          </blockquote>
          <div className="a2-foot">
            <span className="a2-note me-auto">{f.items.length > 1 ? `${first!.name} وما بعدها` : first!.name}</span>
            {hadith && !differ ? <Grades hadith={hadith} /> : null}
            <button type="button" className="a2-chip is-gold" onClick={() => open({ item: f.items.find((i) => f.lit.some((l) => l.id === i.id)) ?? first!, marks: [], lit: f.lit })}>{hadith ? <Fingerprint aria-hidden="true" /> : <BookOpenText aria-hidden="true" />} {hadith ? "النص كاملًا" : "التفسير"}</button>
          </div>
          {hadith && differ ? <Grades hadith={hadith} /> : null}
        </figure>
      ) : null}
      {further ? <button type="button" className="a2-chip is-gold mt-3 min-h-11!" onClick={() => ask(further.ask)}><Search aria-hidden="true" /> {further.name}</button> : null}
    </section>
  );
}

/** The one line for the whole message, with the hadith it rests on when it rests on one. */
export function Advice({ advice, check, open }: { advice: { tone: Tone; text: string; cited: boolean }; check: Checked; open: Open }) {
  const source = check.source;
  return (
    <p className={`a2-verdict is-${advice.tone}`}>
      <Sign tone={advice.tone} />
      <span className="flex-1">{advice.text}{advice.cited && source ? <button type="button" className="a2-mark" onClick={() => open({ item: source, marks: [], lit: check.sourceLit ?? [] })} aria-label={`لماذا؟ ${source.name}`}><Fingerprint aria-hidden="true" /></button> : null}</span>
    </p>
  );
}
/** A model that reads a picture may write the right word of an ayah over a wrong one. */
export const FromPicture = () => <p className="a2-unknown">قرأ الذكاء الاصطناعي هذه الكلمات من صورة، وقد يكتب الصواب مكان خطأ فيها. فقارن الصورة بالنص هنا كلمةً كلمة.</p>;

export function Verdict({ check, message = "", pictured, open, ask }: { check: Checked; message?: string; pictured?: boolean; open: Open; ask: (question: string) => void }) {
  const of = check.findings.length, lines = replyTo(check);
  return (
    <div className="a2-pieces">
      <Advice advice={adviceOf(check)} check={check} open={open} />
      {pictured && check.findings.some((f) => f.items.length) ? <FromPicture /> : null}
      {check.findings.map((f, i) => <Found key={`${i}-${f.said.slice(0, 20)}`} finding={f} at={i + 1} of={of} open={open} ask={ask} />)}
      {!of && message.length > 30 ? <button type="button" className="a2-chip is-gold min-h-11!" onClick={() => ask((check.foreign ? askForeign : askWhence)(message))}><Search aria-hidden="true" /> اسأل أثر عنها</button> : null}
      {check.rest && of ? <p className="a2-unknown">وفي الرسالة كلام آخر لم أنظر فيه: «{check.rest.length > 110 ? `${check.rest.slice(0, 110).replace(/\s+\S*$/, "")} …` : check.rest}»</p> : null}
      {lines.length ? <Reply lines={lines} /> : null}
    </div>
  );
}

/** «رد جاهز ترسله»: what goes back to whoever sent the message, as a picture with its words beside it. */
export function Reply({ lines }: { lines: ReplyLine[] }) {
  const card = React.useRef<HTMLDivElement>(null), [making, setMaking] = React.useState(false), words = replyWords(lines);
  const send = async () => { if (making || !card.current) return; setMaking(true); try { await sendReply(card.current, words); } finally { setMaking(false); } };
  return (
    <section aria-label="رد جاهز ترسله">
      <h3 className="a2-label mb-2">رد جاهز ترسله</h3>
      <div ref={card} className="a2-reply">
        <Fingerprint className="a2-reply-print" aria-hidden="true" />
        <p className="a2-reply-open">{REPLY_OPENS}</p>
        {lines.map((l, i) => (
          <div key={i} className="a2-reply-line">
            {l.said ? <p className="a2-reply-said">«{l.said}»</p> : null}
            <p className="a2-reply-says">{l.says}</p>
            {l.text ? <p className={l.verse ? "a2-verse" : "a2-hadith"}>{l.verse ? l.text : `«${l.text}»`}</p> : null}
            {l.name ? <p className="a2-reply-name">{l.name}</p> : null}
          </div>
        ))}
        <p className="a2-reply-foot">أثر · athark.org</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void send()} disabled={making} aria-busy={making} className="a2-btn flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-(--accent) px-3 font-bold text-(--on-accent) disabled:opacity-60"><Send size={17} aria-hidden="true" /> {making ? "تُجهَّز البطاقة" : "أرسل الرد"}</button>
        <button type="button" onClick={() => void writeClipboard(words).then(() => toast.success("نُسخ الرد"), () => toast.error("تعذّر النسخ"))} className="a2-btn flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-(--stroke) px-3 font-semibold"><Copy size={16} aria-hidden="true" /> انسخ النص</button>
      </div>
    </section>
  );
}

/** While the message is held against the books: the first time, they are opened too. */
export function Looking() { return <p className="a2-words flex items-center gap-2" role="status"><Fingerprint className="a2-looking h-5 w-5 text-(--a2-gold)" aria-hidden="true" /> يقارنها بالقرآن وكتب الحديث، على هاتفك…</p>; }

const LONG = 240;
/** The message itself, folded when it is long. */
export function Message({ text }: { text: string }) {
  const [whole, setWhole] = React.useState(false), long = text.length > LONG;
  return (
    <div className="mt-1">
      <p className="a2-words whitespace-pre-line">{long && !whole ? `${text.slice(0, LONG).replace(/\s+\S*$/, "")} …` : text}</p>
      {long ? <button type="button" className="a2-sent" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "اطوِ الرسالة" : "اعرض الرسالة كاملة"}</button> : null}
    </div>
  );
}
