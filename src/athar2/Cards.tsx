/**
 * The cards of an answer: what stands behind it, the zakat with its live bar,
 * the map of opinions, who graded a hadith and how, the week in dots. Each one
 * says in words what it draws, so nothing hangs on a colour or a shape.
 */
import * as React from "react";
import { ArrowLeft, Check, MessageCircleHeart, PhoneCall, Siren, X } from "lucide-react";
import toast from "react-hot-toast";
import { NISAB_GRAMS } from "../../supabase/functions/athar2/calc";
import { fold } from "../../supabase/functions/athar2/words";
import { arNum } from "@/lib/formatNumber";
import { SCHOOLS, setSchool, useAbout } from "./about";
import type { Drawn, Week } from "./day";
import type { Sum } from "./read";
import type { Turn } from "./talks";
import { type Grade, gradeOf, stopsOf, tracesOf, some } from "./figures";
import { helplinesHere } from "./helplines";
import { callSomeone } from "./outside";
import type { Hadith, Row } from "./types";

// ---- what stands behind the answer
export function Traces({ turn }: { turn: Turn }) {
  const list = tracesOf(turn);
  return list.length ? <ul className="a2-steps px-1" aria-label="ما وراء الجواب">{list.map((t) => <li key={t} className="a2-step a2-float"><Check className="is-ok" aria-hidden="true" /> {t}</li>)}</ul> : null;
}

/** What may be asked next: questions, or things to ask for. */
export function Next({ list, ask }: { list: string[]; ask: (text: string) => void }) {
  return list.length ? <div className="grid gap-2">{list.map((q) => <button type="button" key={q} className="a2-next a2-float" onClick={() => ask(q)}><ArrowLeft aria-hidden="true" /> {q}</button>)}</div> : null;
}

// ---- the zakat, with the numbers in the person's own hands
const plain = (text: string): number => Number(text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, ".").replace(/[^\d.]/g, "")) || 0;
const said = (n: number): string => arNum(Math.round(n * 100) / 100).replace(/,/g, "٬");
const written = (text: string): string => { const n = plain(text); return n ? said(n) : ""; };
const money = (code: unknown): string => { try { return new Intl.DisplayNames(["ar"], { type: "currency" }).of(String(code)) ?? ""; } catch { return ""; } };
const LEAST: Record<string, number> = { silver: 595, crops: 612 };

export function ZakatCard({ sum }: { sum: Sum }) {
  const kind = String(sum.kind ?? "money"), cash = kind === "money", karat = Number(sum.karat) || 21, unit = cash ? money(sum.currency) : kind === "crops" ? "كيلو" : "جرام", rate = Number(sum.rate_percent ?? 2.5) / 100;
  const had = Number(sum.counted ?? sum.grams ?? sum.amount) || 0, cost = cash ? Number(sum.gram_price) || 0 : 0, id = React.useId();
  const [haveText, setHave] = React.useState(() => said(had)), [gramText, setGram] = React.useState(() => (cost ? said(cost) : ""));
  const have = plain(haveText), gram = plain(gramText), changed = have !== had || gram !== cost;
  // The threshold the server worked out stands until the price is changed. A price from the world's market is only near the one of the person's own town.
  const least = !cash ? (kind === "gold" ? (NISAB_GRAMS * 21) / karat : LEAST[kind] ?? 0) : gram === cost && typeof sum.nisab === "number" ? sum.nisab : gram * NISAB_GRAMS, rough = cash && gram === cost && Boolean(sum.price_note);
  const close = least > 0 && rough && Math.abs(have - least) < least * 0.12, reached = least > 0 && !close && have >= least, due = have * rate, share = least ? Math.min(100, (have / least) * 75) : 0;
  const parts = cash ? `النصاب ${arNum(NISAB_GRAMS)} جرامًا × ${said(gram)}${unit ? ` ${unit}` : ""}` : `النصاب ${said(least)} ${unit}${kind === "gold" ? ` من عيار ${arNum(karat)}` : ""}`;
  const when = kind === "crops" ? "يوم الحصاد" : "إذا مرّ عليه عام هجري";
  const [headline, under] = !least ? ["اكتب سعر الجرام ليُعرف النصاب", `إن بلغ النصاب فزكاته ${said(due)}${unit ? ` ${unit}` : ""}`] : close ? ["قريب جدًّا من النصاب", "سعر الذهب في بلدك اليوم هو الذي يحسم، فاكتبه أعلاه"] : reached ? [`الزكاة ${said(due)} ${unit}`, `${arNum(rate * 100).replace(".", "٫")}٪، ${when}`] : ["لا زكاة الآن", parts];
  const field = (value: string, set: (v: string) => void, name: string, note: string, key: string) => (
    <div className="a2-zrow">
      <label htmlFor={`${id}-${key}`}>{name}<span className="a2-note block">{note}</span></label>
      <input id={`${id}-${key}`} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => set(e.target.value)} onBlur={(e) => set(written(e.target.value))} className="a2-field a2-number" />
    </div>
  );
  return (
    <section className="a2-box" aria-label="حساب الزكاة">
      {field(haveText, setHave, cash ? "المال" : kind === "crops" ? "المحصول" : "الوزن", cash ? (sum.debts ? "بعد طرح الديون" : unit || "بعملتك") : unit, "have")}
      {cash ? field(gramText, setGram, "سعر جرام عيار ٢١", cost && rough ? "تقريبي، فغيّره بسعر اليوم عندك" : "بسعر اليوم عندك", "gram") : null}
      {least ? (
        <div className="a2-gauge" aria-hidden="true">
          <b style={{ width: `${share}%` }} /><i />
          <span className="is-least">النصاب {rough ? "نحو " : ""}{said(least)}</span><span className="is-have">{cash ? "المال" : "الوزن"} {said(have)}</span>
        </div>
      ) : null}
      <p className="a2-result" role="status"><strong>{headline}</strong><span className="a2-note">{under}</span></p>
      {changed ? <p className="a2-note mt-2 flex flex-wrap items-center gap-x-3">غيّرتَ الأرقام: هذا حسابها، والجواب فوقه للأرقام الأولى.<button type="button" className="min-h-9 underline underline-offset-4" onClick={() => { setHave(said(had)); setGram(cost ? said(cost) : ""); }}>أعد الأولى</button></p> : null}
      {sum.price_note ? <a className="a2-note inline-flex min-h-9 items-center underline underline-offset-4" href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a> : null}
    </section>
  );
}

// ---- the map of opinions
const together = (list: string[]): string => list.reduce((a, b, i) => (i ? `${a} و${b}` : b), "");
export function OpinionsMap({ rows }: { rows: Row[] }) {
  const stops = stopsOf(rows), { school } = useAbout(), [choosing, setChoosing] = React.useState(false), of = rows.filter((r) => SCHOOLS.some((s) => fold(r.who).includes(fold(s)))).length;
  if (!stops.length) return null;
  return (
    <div className="a2-map">
      <ol style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))` }}>
        {stops.map((s) => { const mine = school !== null && s.who.some((w) => fold(w).includes(fold(school))); return <li key={s.view} className={mine ? "is-mine" : undefined}><i aria-hidden="true" /><strong>{s.view}</strong><span>{together(s.who)}</span>{mine ? <em>مذهبك</em> : null}</li>; })}
      </ol>
      {of > 1 ? (
        <div className="a2-foot justify-between">
          <span className="a2-note">{school ? `قول ${school} أولًا، كما اخترت` : "اختر مذهبك ليظهر قوله أولًا"}</span>
          <button type="button" className="a2-chip" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)}>{school ? "غيّره" : "اختر"}</button>
          {choosing ? <div className="a2-steps w-full">{SCHOOLS.map((s) => <button type="button" key={s} aria-pressed={school === s} className={`a2-chip min-h-11!${school === s ? " is-gold" : ""}`} onClick={() => { setSchool(school === s ? null : s); setChoosing(false); }}>{s}</button>)}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

// ---- who graded a hadith, and how
const PLAIN = new Set(["صحيح", "ضعيف", "حسن"]);
export function Grades({ hadith }: { hadith: Hadith }) {
  const { rulings, grade } = hadith, by = (g: Grade) => rulings.filter((r) => gradeOf(r.ruling) === g), sound = by("sound"), weak = by("weak"), names = (list: typeof rulings) => list.map((r) => (PLAIN.has(r.ruling.trim()) ? r.scholar : `${r.scholar} (${r.ruling})`)).join("، ");
  if (sound.length && weak.length) return (
    <div className="a2-split">
      <p className="is-ok"><strong>صحّحه أو حسّنه</strong>{names(sound)}</p><p className="is-no"><strong>ضعّفه</strong>{names(weak)}</p>
      {by("other").length ? <p className="is-both"><strong>وقيل</strong>{names(by("other"))}</p> : null}
    </div>
  );
  const first = rulings[0], kind = first ? gradeOf(first.ruling) : gradeOf(grade), Icon = kind === "sound" ? Check : kind === "weak" ? X : null;
  return <span className={`a2-chip${kind === "sound" ? " is-ok" : kind === "weak" ? " is-no" : ""}`}>{Icon ? <Icon aria-hidden="true" /> : null}{first ? `${first.scholar}: ${first.ruling}` : grade}</span>;
}

// ---- the person's own week and day
const CELL = { done: "سُجّلت", open: "لم تُسجَّل", silent: "لم يُسجَّل شيء ذلك اليوم", later: "لم يحن وقتها" };
/** `calm`: the dots alone, without counting what was not recorded. */
export function WeekGrid({ week, calm = false }: { week: Week; calm?: boolean }) {
  const not = week.rows.flatMap((r) => r.cells).filter((c) => c === "open").length;
  return (
    <>
      <table className="a2-week">
        <caption className="sr-only">صلوات آخر ٧ أيام</caption>
        <thead><tr><td />{week.days.map((d, i) => <th scope="col" key={i}>{d}</th>)}</tr></thead>
        <tbody>{week.rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th>{r.cells.map((c, i) => <td key={i}><span className={`a2-dot is-${c}`}><span className="sr-only">{CELL[c]}</span></span></td>)}</tr>)}</tbody>
      </table>
      <div className="a2-foot justify-between"><span className="a2-note flex flex-wrap items-center gap-x-3"><span className="inline-flex items-center gap-1.5"><i className="a2-dot is-done is-small" aria-hidden="true" /> سُجّلت</span><span className="inline-flex items-center gap-1.5"><i className="a2-dot is-open is-small" aria-hidden="true" /> لم تُسجَّل</span></span>{not && !calm ? <span className="a2-chip">{some(not, "صلاة لم تُسجَّل", "صلاتان لم تُسجَّلا", "صلوات لم تُسجَّل", "صلاة لم تُسجَّل")}</span> : null}</div>
    </>
  );
}
const Share = ({ value }: { value: number }) => <div className="a2-share" aria-hidden="true"><b style={{ width: `${Math.max(value > 0 ? 2 : 0, Math.min(100, value * 100))}%` }} /></div>;
/** Whatever a record draws. */
export function Drawing({ week, share, parts, strip, calm }: Drawn & { calm?: boolean }) {
  return (
    <>
      {week ? <WeekGrid week={week} calm={calm} /> : null}
      {share !== undefined ? <div className="my-2 flex items-center gap-3"><div className="flex-1"><Share value={share} /></div><strong className="a2-note text-(--fg)!">{arNum(Math.floor(share * 100))}٪</strong></div> : null}
      {parts?.map((p) => <div key={p.name} className="py-2"><p className="a2-note mb-1.5 flex justify-between gap-3"><span className="font-semibold text-(--fg)">{p.name}</span><span>{arNum(p.have)} من {arNum(p.of)} {p.unit}</span></p><Share value={p.of ? p.have / p.of : 0} /></div>)}
      {strip ? <ul className="a2-strip">{strip.map((t) => <li key={t.name} className={t.next ? "is-next" : undefined} aria-current={t.next || undefined}><span>{t.name}</span><strong>{t.at}</strong></li>)}</ul> : null}
    </>
  );
}

const digits = (n: string): string => n.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
/** For someone in danger: help, and a person they trust, within one touch. No ruling, no question to choose from. */
export function CareButtons({ ask }: { ask: (text: string) => void }) {
  const [lines] = React.useState(helplinesHere), first = lines[0];
  const call = () => void callSomeone().then((opened) => { if (!opened) toast("افتح تطبيق الهاتف الآن، واتصل بشخص تثق به.", { duration: 8_000 }); });
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      <button type="button" className="a2-care is-first" onClick={() => ask("لا خطر الآن، لكني أحتاج أن أتكلم")}><MessageCircleHeart aria-hidden="true" /> لا، لكن أحتاج أن أتكلم</button>
      {first
        ? <a className="a2-care" href={`tel:${first.number}`}><Siren aria-hidden="true" /> نعم، أحتاج مساعدة الآن</a>
        : <button type="button" className="a2-care" onClick={call}><Siren aria-hidden="true" /> نعم، أحتاج مساعدة الآن</button>}
      {lines.map((l, i) => <a key={l.number} className={`a2-care${lines.length % 2 && i === lines.length - 1 ? " col-span-2" : ""}`} href={`tel:${l.number}`}><PhoneCall aria-hidden="true" /> {l.name} <bdi>{digits(l.number)}</bdi></a>)}
      <button type="button" className="a2-care col-span-2" onClick={call}><PhoneCall aria-hidden="true" /> اتصل بشخص تثق به</button>
    </div>
  );
}
