/**
 * What a message that came is worth: what the phone found in it by itself, and,
 * when Athar read it too, what sort of text it is and where each of its
 * statements stands. An opinion is said to be one; what no book has is not
 * called false; and every judgement opens its source.
 */
import { Fingerprint, RotateCcw, ScanSearch } from "lucide-react";
import { KINDS, POINTS } from "../../supabase/functions/athar2/weigh";
import { arNum } from "@/lib/formatNumber";
import { type AskTrouble, TROUBLE } from "./client";
import { adviceAfter, POINT_TONE, replyAfter, speaksOfCures, stillFound } from "./judge";
import { Pieces, Words } from "./Pieces";
import type { Opened } from "./Source";
import type { Shown, Turn } from "./talks";
import type { Item } from "./types";
import { Advice, Found, FromPicture, Reply, Sign, Verdict } from "./Verdict";

type Open = (o: Opened) => void;

/** One statement: where it stands, the words as they came, and what the books say of them. */
function Point({ shown: { piece: p, marks }, items, open }: { shown: Shown; items: Record<string, Item>; open: Open }) {
  const sources = (p.from ?? []).flatMap((id) => items[id] ?? []), stands = p.stands ?? "unsure";
  return (
    <li className="a2-point">
      <h4 className="a2-found-head"><Sign tone={POINT_TONE[stands] ?? "unknown"} /><span className="flex-1">{POINTS[stands]}</span></h4>
      <blockquote className="a2-words a2-point-said" dir="auto">«{p.said}»</blockquote>
      <Words text={p.text ?? ""} sources={sources} marks={marks} open={open} className="a2-words" />
      {sources.length ? <p className="a2-note">{[...new Set(sources.map((s) => s.name))].join("؛ ")}</p> : null}
    </li>
  );
}

/** Why it was not read, where the words for a question would not do. */
const UNREAD: Partial<Record<AskTrouble, string>> = { unreached: "لم تصل إلى خادم أثر", broken: "انقطعت القراءة قبل أن تتم", failed: "تعذّرت القراءة الآن" };
/** The rest of the message waits for their word, or for another try. */
function ReadOn({ turn, read }: { turn: Turn; read: () => void }) {
  const code = turn.trouble ?? "failed", ended = turn.review === "failed" && !TROUBLE[code].again;
  const why = turn.review === "failed" ? `${UNREAD[code] ?? TROUBLE[code].title}. ما فوق هذا السطر من هاتفك، ولم يقرأ أثر بقية الكلام.${ended ? ` ${TROUBLE[code].text}` : ""}` : turn.review === "stopped" ? "أوقفت القراءة قبل أن تتم." : turn.review === "alone" ? "نظرت فيها على هاتفك وحده، كما اخترت." : "نظر هاتفك في آياتها وأحاديثها وحدها.";
  const again = turn.review === "failed" || turn.review === "stopped";
  return (
    <section className="a2-box" aria-label="بقية الكلام">
      <p className="a2-words">{why}{again ? "" : " وليزن أثر بقية كلامها بالمصادر، يُرسل نصها إلى خادم أثر، ثم إلى OpenAI، من غير أرقام الهواتف."}</p>
      {ended ? null : <button type="button" className="a2-btn mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-(--accent) px-4 font-bold text-(--on-accent)" onClick={read}>{again ? <RotateCcw size={17} aria-hidden="true" /> : <ScanSearch size={18} aria-hidden="true" />} {again ? "أكمل القراءة" : "ليقرأها أثر"}</button>}
    </section>
  );
}

export function Reviewed({ turn, open, ask, read }: { turn: Turn; open: Open; ask: (question: string) => void; read: () => void }) {
  const check = turn.check!, { message = "", pictured, review, shown, items } = turn, going = review === "going", whole = review === "done";
  // Nothing in it was left for Athar, or Athar has read nothing of it yet: what the phone found is all there is.
  if (!going && !shown.length) { const waits = review !== undefined && !whole; return <div className="a2-pieces"><Verdict check={check} message={waits ? "" : message} pictured={pictured} open={open} ask={ask} />{waits ? <ReadOn turn={turn} read={read} /> : null}</div>; }
  const found = stillFound(check.findings, shown), gist = shown.find((s) => s.piece.type === "gist")?.piece, points = shown.filter((s) => s.piece.type === "point"), rest = shown.filter((s) => s.piece.type !== "gist" && s.piece.type !== "point"), cures = whole && speaksOfCures(message, shown), lines = whole ? replyAfter(check, shown, items, cures) : [];
  /** A text that no statement of it called for: it was brought for its subject. */
  const beside = ({ piece: p }: Shown): boolean => (p.type === "verse" || p.type === "hadith") && !points.some((s) => s.piece.from?.includes(p.id ?? ""));
  return (
    <div className="a2-pieces">
      {whole ? <Advice advice={adviceAfter(check, shown)} check={check} open={open} />
        : going ? <p className="a2-verdict" role="status"><span className="a2-sign" aria-hidden="true"><Fingerprint className="a2-looking" /></span><span className="flex-1">يقرأ أثر كلامها ويزنه…</span></p> : null}
      {gist ? <div className="a2-gist"><span className="a2-chip is-gold">{KINDS[gist.kind ?? "other"] ?? KINDS.other}</span><p className="a2-words">{gist.text}</p></div> : null}
      {cures ? <p className="a2-unknown">فيها كلام عن العلاج: لا تترك دواءً ولا تبدأ غيره بسبب رسالة، واسأل طبيبك أولًا.</p> : null}
      {pictured && found.some((f) => f.items.length) ? <FromPicture /> : null}
      {found.length ? <h3 className="a2-label">{found.some((f) => f.items.length) ? "ما فيها من القرآن والحديث" : "ما نُسب فيها إلى القرآن والحديث"}</h3> : null}
      {found.map((f, i) => <Found key={`${i}-${f.said.slice(0, 20)}`} finding={f} at={i + 1} of={found.length} open={open} ask={ask} />)}
      {points.length ? <h3 className="a2-label">{found.length ? "وبقية كلامها" : "ما فيها"}{points.length > 2 ? `: ${arNum(points.length)} جمل` : ""}</h3> : null}
      {points.length ? <ol className="a2-points">{points.map((s) => <Point key={s.n} shown={s} items={items} open={open} />)}</ol> : null}
      {rest.some(beside) ? <h3 className="a2-label">ومما ورد في موضوعها</h3> : null}
      {rest.length ? <Pieces turn={{ ...turn, shown: [...rest.filter(beside), ...rest.filter((s) => !beside(s))] }} open={open} ask={ask} bare plain={gist?.kind !== "question"} /> : null}
      {!going && !whole ? <ReadOn turn={turn} read={read} /> : null}
      {lines.length ? <Reply lines={lines} /> : null}
    </div>
  );
}
