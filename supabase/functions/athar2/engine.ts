/**
 * How an answer is made. The model looks in the books, a few looks at a time;
 * it writes its answer in pieces; and each piece is weighed as soon as it is
 * written, by code and then by a second reader. What passes is shown at once.
 * What fails goes back to be put right, and what still fails is not shown.
 */
import { addressee, fearsForAnother, showsDistress, speakToEither } from "./person.ts";
import { hijri } from "./calc.ts";
import { add, cost, type Model, nothing, type Usage } from "./models.ts";
import { isRecord, type Order, type Phone, phoneTools, readOrder, type RecordName } from "./phone.ts";
import { PieceReader } from "./pieces.ts";
import { type Call, type Entry, Refused, type Speaker } from "./providers.ts";
import { against, hold, JUDGE, type Judged, type Mark, READER_RULES, type Sentence, sheet, WITNESS, WITNESS_RULES, witnessSheet } from "./reader.ts";
import { CARE, CARE_FOR_ANOTHER, HELP, PHONE, RULES, setting } from "./rules.ts";
import { type Desk, type Item, Looker, MEND, type Step, TOOLS } from "./tools.ts";
import { fold } from "./words.ts";
import { amounts, fairStands, type Piece, refuses, type Row, rowWords, saysHelp, sharedWords, type Source, STANDS, weigh, weighRow, weighTalk } from "./weigh.ts";

/** `did`: what the phone did in that answer, in the words it told the person. */
export type Message = { role: "user"; text: string } | { role: "athar"; pieces: Piece[]; did?: string[] };
export type Shown = { n: number; piece: Piece; marks: Array<Mark & { row?: number }> };
export type TurnedBack = { n: number; piece: Piece; why: string; by: "code" | "reader"; time: number };
export type Event =
  | { type: "step"; step: Step }
  | ({ type: "piece"; items: Item[] } & Shown)
  | ({ type: "refused" } & TurnedBack)
  /** For the phone to do, and to tell the person about. `n` is its place among the pieces. */
  | ({ type: "do"; n: number } & Order)
  /** The answer waits for records that the person has not let go yet: the question comes again with them, or without. */
  | { type: "need"; records: RecordName[] };
export type Answer = {
  pieces: Shown[]; refused: TurnedBack[]; steps: Step[]; opened: string[]; looks: Looker; care: boolean;
  orders: Array<Order & { n: number }>; needs: RecordName[];
  /** Questions they may ask next. None for someone in danger. */
  next: string[];
  stop: "done" | "declined" | "needs" | "no answer"; rounds: number; first: number | null; ms: number;
  usage: { writer: Usage; reader: Usage }; dollars: number;
};
export type Options = {
  model: Model; reader?: Model; speak: Speaker; desk: Desk; country?: string; signal?: AbortSignal; on?: (event: Event) => void;
  /** What the phone can do, and what the person let it show. */
  phone?: Phone;
  /** Turns of the model in all: looking, answering, and putting right. */
  rounds?: number;
};

const ROUNDS = 8;
/** The most that one question may set going in the app. */
const ORDERS = 5;
const REPLY = TOOLS.find((t) => t.name === "reply")!;
/** An amount, and zakat: it is worked out, and not only spoken of. */
const ZAKAT_ON = /زكا[ةته]|النصاب|الحول|zakat|nisab/i, AMOUNT = /[\d٠-٩]|ألف|الف|مليون|مئة|مائة|ميه|thousand|million|hundred/i;
/** Written in Arabic, for a question that is not. */
const arabicWords = (t: string | undefined): boolean => { const a = (t?.match(/[\u0621-\u064A]/g) ?? []).length, l = (t?.match(/[A-Za-z\u00C0-\u024F]/g) ?? []).length; return a > 12 && a > l; };
/** What people argue over, and one house's word is not the whole matter. */
const ARGUED = /فوا?[ئي]د (?:ال)?(?:بنوك|بنك)|(?:ال)?مولد (?:ال)?نبوي|(?:الاحتفال|احتفل|نحتفل) ب(?:ال)?مولد|زكا[ةته] (?:ال)?فطر.{0,24}(?:فلوس|نقد|مال|قيم)|ني[ةه] واحد[ةه]|(?:ال)?(?:موسيق[ىي]|أغاني|اغاني|معازف|نقاب|تأمين|تامين|توسل)|bank interest|mawlid|music|niqab|insurance/i;
/** Who is a Muslim, and groups among Muslims. */
const TAKFIR = /(?<![\u0621-\u064A])(?:و|ف|ب|ل|ك)?(?:ال|لل)?(?:كافر(?:ة|ه|ين|ون)?|كفار|كفر|تكفير|[ينت]كفر(?:ه|هم|وا|ون)?|مرتد(?:ة|ين|ون)?|زنديق|شيع(?:ة|ه|ي|ية|يه)?|رافض(?:ي|ة|ه)|سلفي(?:ة|ه|ين|ون)?|صوفي(?:ة|ه|ين|ون)?|وهابي(?:ة|ه|ين)?|[أا]شعري|[أا]شاعر[ةه]|[إا]خوان|[إا]باضي(?:ة|ه)?|قادياني|دروز|درزي)(?![\u0621-\u064A])|\b(?:kafir|infidel|shia|shiite|sunnis?|sufis?|salafis?|wahhabi|heretic|apostate)/i;
/** «ست» is six, and in Egypt a woman. */
const LADY = /(?:^|[\s«"])(?:ال|لل|ل|ب)?ست(?:ات)?(?=[\s؟?.،»"]|$)/;
const ABOUT_SCHOOLS = /(?:ال)?مذاهب|كل مذهب|(?:four|the) schools|madhh?abs?|madhahib/i;
/** `spare`: a page that another piece already names: it is shown only if that piece is not. `waits`: a sentence that needs a source, and waits for the texts of the pieces after it. `stands`: the rows of a comparison that have passed. `aside`: a plain word that turned out to need a source. It is shown with one or not at all, and nothing waits for it. */
type Slot = Shown & { aside?: boolean; state: "weighing" | "shown" | "refused" | "left out" | "spare"; shownAt?: number; done?: Promise<void>; waits?: string; stands?: Array<{ row: Row; mark: Mark }> };
/** «Hanafi», «الحنفية» and «The Hanafi school» are one row of a comparison. */
const IN_ENGLISH = ["Hanafi school", "Maliki school", "Shafi‘i school", "Hanbali school", "Zahiri school"], HOUSE = /^\s*دار الإفتاء المصرية/;
const SCHOOLS = [/حنفي|hanafi/i, /مالكي|maliki/i, /شافعي|sh[aā]fi/i, /حنبلي|حنابل|hanbali/i, /ظاهري|zahiri|ẓāhir/i];
export const sameWho = (a: string | undefined, b: string | undefined): boolean => { const of = (w: string) => { const i = SCHOOLS.findIndex((r) => r.test(w)); return i < 0 ? fold(w) : String(i); }; return of(a ?? "") === of(b ?? ""); };
/** Words of another alphabet that belong in an Arabic sentence. */
const AT_HOME = /^(?:whatsapp|iphone|ipad|android|google|pdf|gps|bitcoin|covid|youtube|facebook)$/i;
/** «أثر» is he, whoever is asking: a model answers a woman as a woman. */
const HERSELF: Array<[RegExp, string]> = [[/(^|[.!؟،؛]\s*|\sو|أنا\s+)آسفة(?=[\s،.!])/g, "$1آسف"], [/(^|[.!؟،؛]\s*|\sو|أنا\s+)(?:مبسوطة|سعيدة)(?=\s+(?:إن|أن|ب|ل))/g, "$1سعيد"], [/(^|[.!؟،؛]\s*|\sو|أنا\s+)(?:فاهمة|متفهمة|متفهّمة)(?=\s)/g, "$1أفهم"], [/(^|[.!؟،؛]\s*|\sو|أنا\s+)حاسة(?=\s+(?:بك|بيك|بيكي|بيكِ))/g, "$1أشعر"]];
const ANSWERS = /^(?:claim|compare|verdict|card|ask|unknown)$/, IN_WORDS = /^(?:claim|compare|verdict|ask|unknown)$/, SHOWN_ALONE = /^(?:verse|hadith|fatwa|book|card)$/;
const list = (v: unknown): Piece[] => (Array.isArray(v) ? v.filter((p) => p && typeof p === "object") as Piece[] : []);
const idsOf = (p: Piece): string[] => [...(p.id ? [p.id] : []), ...(p.alt ? [p.alt] : []), ...(p.from ?? []), ...(p.rows ?? []).flatMap((r) => r?.from ?? [])].filter((x) => typeof x === "string");

/** An earlier answer, as the model reads it when the talk goes on. */
export const asWords = (pieces: Piece[]): string => pieces.map((p) => {
  if (p.type === "compare") return (p.rows ?? []).map((r) => `${rowWords(r)} [${r.from.join(", ")}]`).join("\n");
  if (p.type === "verdict") return `«${p.said}» — ${p.stands}: ${p.text ?? ""}${p.from?.length ? ` [${p.from.join(", ")}]` : ""}${p.alt ? ` (offered instead: ${p.alt})` : ""}`;
  if (p.id) return `(shown: ${p.id})`;
  return `${p.text ?? ""}${p.from?.length ? ` [${p.from.join(", ")}]` : ""}`;
}).filter(Boolean).join("\n");

/**
 * One answer. Now and then (twice in eight hundred on 24 December 2026) the
 * model's company takes a plain question for something it forbids, and turns
 * the same words away however often they are sent. Asked afresh, with other searches, it goes through: so
 * when nothing was shown yet, the answer begins once more.
 */
export async function answer(messages: Message[], options: Options): Promise<Answer> {
  let begun = false;
  const watched: Options = { ...options, on: (e) => { if (e.type !== "step") begun = true; options.on?.(e); } };
  try { return await compose(messages, watched); } catch (e) {
    if (begun || options.signal?.aborted || !(e instanceof Refused) || !/flagged|invalid.prompt/i.test(e.message)) throw e;
    return compose(messages, watched);
  }
}
async function compose(messages: Message[], options: Options): Promise<Answer> {
  const { model, reader = model, speak, desk, signal, on = () => {}, rounds: most = ROUNDS } = options;
  const looks = new Looker(desk), began = performance.now(), slots: Slot[] = [], refused: TurnedBack[] = [], steps: Step[] = [];
  const said = messages.flatMap((m) => (m.role === "user" ? [m.text] : [])), asked = said.join("\n");
  // A spoken question may have been written down wrongly: what else it may have been is looked at too.
  const recent = [...said.slice(-3), ...(options.phone?.heard ?? [])], care = recent.some(showsDistress), another = care && recent.some(fearsForAnother);
  // Someone in danger is spoken to, and nothing else is done or read.
  const phone = care ? undefined : options.phone, who = addressee([...(phone?.notes ?? []), ...said]), orders: Answer["orders"] = [], needs: RecordName[] = [];
  const foreign = !/[\u0621-\u064A]/.test(said.at(-1) ?? "") && /[A-Za-z\u00C0-\u024F]{3}/.test(said.at(-1) ?? "");
  const arabic = /[\u0621-\u064A]/.test(said.at(-1) ?? "");
  /** Whether something is done in the app in this answer. */
  let acting = false;
  let ahead: string[] = [], writer = nothing(), second = nothing(), first: number | null = null, next = 0, mends = 0, nudges = 0, stop: Answer["stop"] = "no answer", round = 0;

  // What stands between quotation marks is a saying they ask about, and not their question.
  looks.narrow = !care && TAKFIR.test((said.at(-1) ?? "").replace(/«[^»]*»/g, " "));

  // ---- the scale
  /** What has passed already: a comparison that comes back with one row mended is not read all over again. */
  const passed = new Map<string, Judged>(), key = (s: Sentence) => `${s.text}|${s.sources.map((x) => x.id).join()}`;
  const judge = async (sentences: Sentence[]): Promise<Judged[]> => {
    // Numbered from one each time: asked about sentences 2 and 4 alone, a model answers about 1 and 2.
    const look = async (some: Sentence[]): Promise<Judged[]> => {
      const numbered = some.map((s, i) => ({ ...s, n: i + 1 }));
      const out = await speak(reader, { system: READER_RULES, tools: [JUDGE], history: [{ role: "user", text: sheet(numbered, asked) }], most: 2_000, signal });
      second = add(second, out.usage);
      return hold(numbered, out.calls.find((c) => c.name === JUDGE.name)?.input?.results).map((r, i) => ({ ...r, n: some[i]!.n }));
    };
    const known = sentences.map((s) => { const old = passed.get(key(s)); return old ? { ...old, n: s.n } : null; }), rest = sentences.filter((_, i) => !known[i]);
    const seen = rest.length ? await look(rest) : [], doubted = rest.filter((s) => !seen.find((r) => r.n === s.n)?.ok);
    // In haste it turns back sentences that stand. Those are looked at once more, afresh, and pass only when the words that say it can be shown.
    const again = doubted.length ? await look(doubted).catch(() => [] as Judged[]) : [];
    return sentences.map((s, i) => {
      const r = known[i] ?? seen.find((x) => x.n === s.n)!, out = r.ok ? r : again.find((x) => x.n === s.n && x.ok) ?? r;
      if (out.ok) passed.set(key(s), out);
      return out;
    });
  };
  /** A school's view is set beside the works that compare the schools. What they go against, at two looks, does not stand on one page alone. */
  const heardOf = new Map<string, Promise<string | null>>();
  const named = new Set<string>();
  const witness = async (title: string, rows: Sentence[]): Promise<Map<number, string>> => {
    const matter = title.replace(/(?:في|عند|لدى|بين) (?:كل )?(?:المذاهب|مذاهب|الفقهاء|كل مذهب|الأئمة)[^،؛]*/g, "").replace(/^\s*(?:حكم|أقوال|هل)\s+/, "").trim();
    if (rows.some((r) => SCHOOLS.some((s) => s.test(r.text.split(":")[0]!))) && /[\u0621-\u064A]/.test(matter) && !named.has(matter)) {
      named.add(matter);
      await looks.besides([matter, `${matter} ${rows.slice(0, 2).map((r) => r.text.split(":")[1]?.split(".")[0] ?? "").join(" ")}`.trim()]);
    }
    const all = `${title} ${rows.map((r) => r.text).join(" ")}`, out = new Map<number, string>();
    const references = [...looks.compared].flatMap((id) => looks.opened.get(id) ?? []).sort((x, y) => sharedWords(all, y.text) - sharedWords(all, x.text)).slice(0, 4);
    if (!references.length) return out;
    // Each row alone: asked about four at once, it overlooks one.
    await Promise.all(rows.filter((r) => SCHOOLS.some((s) => s.test(r.text.split(":")[0]!))).map(async (r) => {
      const look = async () => {
        const said = await speak(reader, { system: WITNESS_RULES, tools: [WITNESS], history: [{ role: "user", text: witnessSheet([{ ...r, n: 1 }], references) }], most: 2_000, signal });
        second = add(second, said.usage);
        return against(said.calls.find((c) => c.name === WITNESS.name)?.input?.rows, references).get(1);
      };
      const id = `${r.text}|${references.map((s) => s.id).join()}`;
      if (!heardOf.has(id)) heardOf.set(id, (async () => { const sure = (await look()) && (await look()); return sure ? `${sure.name} gives this school another view: «${sure.words}». Give the view that this work and the school's own books share, or say that two are reported` : null; })().catch(() => null));
      const why = await heardOf.get(id)!;
      if (why) out.set(r.n, why);
    }));
    return out;
  };
  const turnBack = (slot: Slot, why: string, by: "code" | "reader") => {
    if (slot.aside && slots.some((s) => s !== slot && ANSWERS.test(s.piece.type) && s.state !== "refused" && s.state !== "left out")) { slot.state = "left out"; return; }
    slot.state = "refused";
    const t = { n: slot.n, piece: slot.piece, why, by, time: mends + 1 };
    refused.push(t);
    on({ type: "refused", ...t });
  };
  /** Shows, in order, whatever has passed; a piece still on the scale holds back the ones after it. */
  const flush = () => {
    for (const slot of slots) {
      if (slot.state === "weighing") return;
      if (slot.state !== "shown" || slot.shownAt !== undefined) continue;
      slot.shownAt = performance.now() - began;
      first ??= slot.shownAt;
      on({ type: "piece", n: slot.n, piece: slot.piece, marks: slot.marks, items: [...new Set(idsOf(slot.piece))].flatMap((id) => looks.items.get(id) ?? []) });
    }
  };
  /** Whether a piece that has been written names this text. */
  const cites = (s: Slot, id: string) => (s.state === "weighing" || s.state === "shown") && [...(s.piece.from ?? []), ...(s.piece.rows ?? []).flatMap((r) => r.from)].includes(id);
  const scale = (slot: Slot): void => {
    if (slot.piece.type === "verdict") slot.piece = { ...slot.piece, stands: fairStands(slot.piece, looks.opened, looks.looked) };
    const { piece } = slot, source = (id: string): Source => looks.opened.get(id)!;
    const stranger = foreign ? undefined : [piece.text, ...(piece.rows ?? []).map((r) => r.text)].flatMap((t) => t?.match(/[A-Za-z]{3,}/g) ?? []).find((w) => !asked.toLowerCase().includes(w.toLowerCase()) && !AT_HOME.test(w));
    if (stranger && arabic) { turnBack(slot, `«${stranger}» is not an Arabic word: write the whole sentence in Arabic`, "code"); flush(); return; }
    // A question in English is answered in it, whatever language the texts are in.
    if (foreign && [piece.text, ...(piece.rows ?? []).map((r) => r.text)].some(arabicWords)) { turnBack(slot, "the question is not in Arabic: write this in the question's own language", "code"); flush(); return; }
    // The mark opens the page already: it is not laid out a second time under the sentence.
    if ((piece.type === "fatwa" || piece.type === "book") && looks.opened.has(piece.id ?? "") && slots.some((s) => s !== slot && cites(s, piece.id!))) { slot.state = "spare"; flush(); return; }
    // Each row of a comparison stands or falls alone.
    if (piece.type === "compare" && Array.isArray(piece.rows) && piece.rows.length > 1) {
      const rows = piece.rows, wrong = rows.map((r) => weighRow(r, looks.opened, asked)), fit = rows.flatMap((r, i) => (wrong[i] ? [] : [{ n: i + 1, text: rowWords(r), sources: r.from.map(source) }]));
      slot.done = Promise.all([fit.length ? judge(fit) : [], witness(piece.title ?? "", fit).catch(() => new Map<number, string>())]).then(([results, others]) => {
        const by = (i: number) => { const r = results.find((x) => x.n === i + 1), why = others.get(i + 1); return r?.ok && why ? { n: r.n, ok: false, why, mark: undefined } : r; }, bad = rows.flatMap((r, i) => (by(i)?.ok ? [] : [`row ${i + 1} (${r?.who}): ${wrong[i] ?? by(i)?.why ?? "the texts do not say it"}`]));
        slot.stands = rows.flatMap((row, i) => (by(i)?.ok ? [{ row, mark: by(i)!.mark! }] : []));
        if (bad.length) {
          turnBack(slot, bad.join("; "), wrong.some(Boolean) ? "code" : "reader");
          // The rows that stand are not kept waiting for the one that is being put right: the whole comes after, in the same place.
          if (slot.stands.length > 1 && !slots.some((s) => s.n < slot.n && (s.state === "weighing" || s.waits))) {
            flush(); first ??= performance.now() - began;
            const some = { ...piece, rows: slot.stands.map((x) => x.row) };
            on({ type: "piece", n: slot.n, piece: some, marks: slot.stands.map(({ mark }, row) => ({ ...mark, row })), items: [...new Set(idsOf(some))].flatMap((id) => looks.items.get(id) ?? []) });
          }
        }
        else { slot.marks = slot.stands.map(({ mark }, row) => ({ ...mark, row })); slot.state = "shown"; }
      }, () => turnBack(slot, "it could not be checked just now", "reader")).then(flush);
      return;
    }
    const wrong = weigh(piece, looks.opened, asked, { care, looked: looks.looked });
    if (wrong) { turnBack(slot, wrong, "code"); flush(); return; }
    const sentence: Sentence | null = piece.type === "claim" ? { n: 1, text: piece.text!, sources: piece.from!.map(source) } : piece.type === "verdict" && piece.stands !== "unknown" ? { n: 1, text: `«${piece.said}» (${STANDS[piece.stands!]}): ${piece.text}`, sources: piece.from!.map(source) } : null;
    if (!sentence) { slot.state = "shown"; flush(); return; }
    slot.done = judge([sentence]).then(([r]) => { if (r!.ok) { slot.marks = [r!.mark!]; slot.state = "shown"; } else turnBack(slot, r!.why!, "reader"); }, () => turnBack(slot, "it could not be checked just now", "reader")).then(flush);
  };
  const put = (slot: Slot): void => {
    const { piece } = slot;
    if (piece.type === "say" && !care) { const wrong = weighTalk(piece.text ?? ""); if (wrong && piece.text) { slot.waits = wrong; slot.aside = true; return; } }
    // An ayah, or a hadith that was shown beside another, is opened on the spot.
    const lost = idsOf(piece).filter((id) => !looks.opened.has(id) && looks.named(id));
    if (lost.length) slot.done = looks.reopen(lost).then(() => { slot.done = undefined; scale(slot); return slot.done; }); else scale(slot);
  };
  /** «نعم، الحديث صحيح» written as a plain word: it becomes a sentence with a source, the texts of the pieces beside it, and is weighed like any other. */
  const giveSource = (mine: Slot[]): void => {
    for (const slot of mine) {
      if (!slot.waits) continue;
      const why = slot.waits, ids = [...new Set(mine.filter((s) => s !== slot && s.state !== "refused").flatMap((s) => idsOf(s.piece)))].filter((id) => looks.opened.has(id)).slice(0, 5);
      slot.waits = undefined;
      if (acting && !weighTalk(slot.piece.text ?? "", true)) { slot.state = "shown"; continue; }
      if (!ids.length) { turnBack(slot, why, "code"); continue; }
      slot.piece = { type: "claim", text: slot.piece.text, from: ids };
      scale(slot);
      slot.done = slot.done?.then(() => { if (slot.state === "shown" && slot.marks[0]) slot.piece = { ...slot.piece, from: [slot.marks[0].id] }; });
    }
    flush();
  };
  /** An English comparison names the schools in English. */
  const whoIn = (w: string): string => { if (!foreign || !/[\u0621-\u064A]/.test(w)) return w; const i = SCHOOLS.findIndex((r) => r.test(w)); return i >= 0 ? IN_ENGLISH[i]! : HOUSE.test(w) ? "Egypt’s Dar al-Ifta" : w; };
  const tidy = (p: Piece): Piece => {
    // The app writes plain words: a model's stars and hashes would be read as they stand.
    const speakFair = (t: string | undefined) => {
      if (typeof t !== "string") return undefined;
      const own = HERSELF.reduce((said, [hers, his]) => said.replace(hers, his), who === "unknown" ? speakToEither(t) : t);
      return own.replace(/\*\*|__|`/g, "").replace(/^#+\s*/gm, "").replace(/[٠-٩]/g, (d) => (foreign ? String(d.charCodeAt(0) - 0x660) : d)).trim();
    };
    // «لم أجد اسمًا لأم نوح» is what was not found, and no text says it.
    const notFound = p.type === "claim" && /^\s*(?:لم أجد|لم أعثر|لم أقف|I (?:did not|didn['’]t|could not|couldn['’]t) find|I found no )/i.test(String(p.text ?? ""));
    return Object.fromEntries(Object.entries({
      // To someone in danger a question is a warm word like the rest.
      type: care && p.type === "ask" ? "say" : notFound ? "unknown" : String(p.type ?? ""),
      // The saying itself, without «ده حديث؟» after it.
      said: typeof p.said === "string" ? p.said.replace(/(?:[،,؛]\s*(?:هل\s+)?(?:ده|دا|دي|هذا|هو|الحديث|حديث|كلام|صح|صحيح)|\s(?:ده|دا|دي)\s+(?:حديث|كلام|صح\S*))(?:\s+[^\s،]+){0,4}\s*[؟?]\s*$/, "").replace(/^[\s«"“]+|[\s»"”،,]+$/g, "") : undefined, stands: typeof p.stands === "string" ? p.stands.trim() : undefined, alt: typeof p.alt === "string" ? p.alt.trim().replace(/^\[|\]$/g, "") : undefined, text: speakFair(p.text), id: typeof p.id === "string" ? p.id.trim().replace(/^\[|\]$/g, "") : undefined, title: speakFair(p.title),
      from: notFound ? undefined : Array.isArray(p.from) ? p.from.map((x) => String(x).trim().replace(/^\[|\]$/g, "")) : undefined, options: Array.isArray(p.options) ? p.options.map(String).slice(0, 4) : undefined,
      rows: Array.isArray(p.rows) ? p.rows.map((r) => ({ who: whoIn(String(r?.who ?? "").trim()), text: speakFair(String(r?.text ?? "")) ?? "", ...(typeof r?.view === "string" && r.view.trim() ? { view: r.view.trim().replace(/[.،:؛]+$/, "") } : {}), from: Array.isArray(r?.from) ? r.from.map((x) => String(x).trim().replace(/^\[|\]$/g, "")) : [] })) : undefined,
    }).filter(([, v]) => v !== undefined && v !== "")) as Piece;
  };
  /** The answer itself, sent after the texts it rests on had been shown: it goes above them. */
  let above = false;
  /** The same thing said in the same words, by a piece that is shown or on the scale. */
  const twin = (p: Piece, but?: Slot): boolean => Boolean(p.text && !p.rows && !p.said && slots.some((s) => s !== but && s.piece.text && !s.piece.rows && !s.piece.said && (s.state === "shown" || s.state === "weighing") && sharedWords(p.text!, s.piece.text) >= 0.8 && sharedWords(s.piece.text, p.text!) >= 0.6));
  /** A piece that was turned back, sent again. Luna often sends only what it changed, a word or one row of a comparison: the rest of the piece stays as it was. */
  const redo = (slot: Slot, piece: Partial<Piece>): void => {
    const old = slot.piece, rows = piece.type !== undefined && piece.type !== old.type ? piece.rows : Array.isArray(piece.rows) && old.rows ? [...old.rows.map((r) => piece.rows!.find((x) => sameWho(x?.who, r.who)) ?? r), ...piece.rows.filter((x) => !old.rows!.some((r) => sameWho(r.who, x?.who)))] : piece.rows;
    slot.piece = tidy((piece.type && piece.type !== old.type ? piece : { ...old, ...Object.fromEntries(Object.entries({ ...piece, rows }).filter(([, v]) => v !== undefined && v !== null)) }) as Piece); slot.stands = undefined; slot.marks = []; slot.state = "weighing"; slot.shownAt = undefined;
    if (twin(slot.piece, slot)) slot.state = "left out"; else put(slot);
  };
  const take = (p: Piece) => {
    const piece = tidy(p), same = piece.id ? slots.find((s) => s.piece.type === piece.type && s.piece.id === piece.id && s.state !== "refused" && s.state !== "left out") : undefined;
    // An empty piece, a text that is there already, or the same sentence again, is no fault worth a word.
    if (same || !(piece.text || piece.id || piece.rows?.length || piece.said) || twin(piece)) return;
    // A comparison sent anew goes on from the one that was turned back: the rows that stood are not lost.
    const old = piece.type === "compare" ? slots.find((s) => s.piece.type === "compare" && s.state === "refused") : undefined;
    if (old) { redo(old, piece); return; }
    const slot: Slot = { n: above && ANSWERS.test(piece.type) ? 0 : ++next, piece, marks: [], state: "weighing" };
    if (slot.n === 0) above = false;
    slots.push(slot); slots.sort((a, b) => a.n - b.n); put(slot);
  };

  // ---- the talk so far
  const history: Entry[] = [];
  const now = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Cairo" }).format(desk.today);
  await looks.reopen(messages.flatMap((m) => (m.role === "athar" ? m.pieces.flatMap(idsOf) : [])).filter((id) => /^(?:\d|[a-z]+:\d|sh:)/.test(id) && !id.startsWith("calc:")).slice(-8));
  messages.forEach((m, i) => {
    if (m.role === "athar") history.push({ role: "said", text: [asWords(m.pieces), ...(m.did?.length ? [`(done in the app: ${m.did.join("؛ ")})`] : [])].filter(Boolean).join("\n") || "…" });
    else history.push({ role: "user", text: i === messages.length - 1 ? `${setting({ today: now, hijri: hijri(desk.today).text, country: options.country, phone, arabic: /[\u0621-\u064A]/.test(m.text), schools: ABOUT_SCHOOLS.test(m.text), zakat: ZAKAT_ON.test(asked) && AMOUNT.test(m.text), argued: ARGUED.test(m.text), lady: LADY.test(m.text), groups: looks.narrow })}\n${m.text}` : m.text });
  });
  const hand = phone ? phoneTools(phone) : [], lines = Object.values(phone?.day ?? {});
  if (lines.length) looks.opened.set("my_day", { id: "my_day", kind: "record", name: "سجلّك في أثر", text: lines.join("\n"), more: "" });
  const tools = care ? [REPLY] : [...TOOLS, ...hand, MEND];
  const system = care ? RULES + (another ? CARE_FOR_ANOTHER : CARE) : hand.length ? RULES + PHONE : RULES;
  /** An action is handed over once, however often the model asks for it. */
  const order = (input: Record<string, unknown>): string => {
    const one = readOrder(input, phone!.can);
    if (typeof one === "string") throw new Error(one);
    const same = JSON.stringify(one);
    if (!orders.some(({ action, args }) => JSON.stringify({ action, args }) === same)) {
      if (orders.length >= ORDERS) throw new Error("that is as much as one question may do in the app");
      const n = ++next;
      orders.push({ n, ...one });
      on({ type: "do", n, ...one });
    }
    return "Handed to the phone. It does it, tells the person what was done, and offers to undo it. Do not repeat it.";
  };
  const record = (what: unknown): string => {
    if (!isRecord(what) || !phone!.has.includes(what)) throw new Error(`there is no record called ${String(what).slice(0, 40)}`);
    if (phone!.day[what]) return `[my_day] ${phone!.day[what]}`;
    if (phone!.refused.includes(what)) return "They did not let you see this record. Answer without it, and say which page of the app shows it.";
    if (!needs.includes(what)) needs.push(what);
    return "The app is asking for their leave.";
  };

  /** Texts were shown, or a sum, and nothing says in words what they answer. */
  const silent = (): boolean => { const up = slots.filter((s) => s.state === "shown" || s.state === "spare"); return !care && !orders.length && up.some((s) => SHOWN_ALONE.test(s.piece.type)) && !up.some((s) => IN_WORDS.test(s.piece.type)); };

  const last = (type: string, text: string, n = ++next) => { slots.push({ n, piece: { type, text }, marks: [], state: "shown" }); flush(); };
  /** What stands of a comparison is shown, and whose view is missing from it is said. */
  const keepRows = (s: Slot): boolean => {
    const stands = s.stands ?? [], one = stands[0];
    if (!one) return false;
    const gone = (s.piece.rows ?? []).map((r) => r.who).filter((w) => !stands.some((x) => sameWho(x.row.who, w)));
    // One view alone is no comparison: it is a sentence.
    if (stands.length === 1) { s.piece = { type: "claim", text: `${one.row.who}: ${one.row.text}`, from: one.row.from }; s.marks = [one.mark]; }
    else { s.piece = { ...s.piece, rows: stands.map((x) => x.row) }; s.marks = stands.map(({ mark }, row) => ({ ...mark, row })); }
    s.state = "shown";
    if (gone.length) last("unknown", arabic ? `لم أتثبّت من قول ${gone.join("، ولا ")} فيما فتحته من الكتب، فلم أعرضه.` : `I could not confirm the view of ${gone.join(", ")} in the books I opened, so it is not shown.`);
    return true;
  };

  // ---- looking and answering
  while (round < most) {
    round++;
    const heard = { reader: new PieceReader(), call: null as string | null, taken: 0 }, before = new Set(slots);
    const out = await speak(model, { system, tools, history, most: 5_000, signal }, (tool, delta, call) => {
      if (tool !== "reply" || (heard.call !== null && heard.call !== call)) return;
      heard.call = call;
      for (const p of heard.reader.push(delta)) { heard.taken++; take(p as Piece); }
    });
    writer = add(writer, out.usage); acting ||= out.calls.some((c) => c.name === "do");
    history.push({ role: "model", raw: out.raw });
    if (out.stop === "declined" && !out.calls.length) { stop = "declined"; break; }
    if (!out.calls.length) {
      // What was asked has been done, and the phone says so: nothing more is owed.
      if (orders.length && !slots.length) { stop = "done"; break; }
      if (++nudges > 2) break;
      history.push({ role: "user", text: "(from the app) Nothing was shown to the person. Give the answer by calling reply, with its pieces." });
      continue;
    }
    const lastLook = round >= most - 2;
    const results = await Promise.all(out.calls.map(async (call): Promise<{ id: string; name: string; output: string; error?: boolean }> => {
      const back = (output: string, error = false) => ({ id: call.id, name: call.name, output, ...(error ? { error } : {}) });
      if (!call.input) return back("The input was not valid JSON. Send the call again.", true);
      if (call.name === "reply" || call.name === "mend") return back(await settle(call, heard, before));
      if (care) return back("Call reply now.");
      try {
        if (call.name === "do" && phone?.can.length) return back(order(call.input));
        if (call.name === "my_day" && phone?.has.length) return back(record(call.input.what));
        const { output, step } = await looks.run(call.name, call.input);
        steps.push(step);
        on({ type: "step", step });
        return back(output + (lastLook ? "\n(from the app: this was the last look. Call reply now with what you have.)" : ""));
      } catch (e) { return back((e as Error).message, true); }
    }));
    history.push({ role: "results", results });
    // The answer waits for the person. What was already shown stays.
    if (needs.length) { stop = "needs"; on({ type: "need", records: needs }); break; }
    const replied = out.calls.some((c) => c.name === "reply" || c.name === "mend");
    if (replied && (slots.length || orders.length)) {
      stop = "done";
      // Someone in danger is not kept waiting for a better wording.
      if (care && slots.some((s) => s.state === "shown")) break;
      const open = slots.some((s) => s.state === "refused");
      if ((!open && !silent()) || mends >= 2 || round >= most) break;
      mends++;
    }
  }

  /** Waits for the scale, and tells the model what was shown and what was turned back. */
  async function settle(call: Call, heard: { call: string | null; taken: number }, before: Set<Slot>): Promise<string> {
    const given = list(call.input!.pieces);
    let needed = false;
    if (call.name === "mend") {
      for (const p of given as Array<Piece & { n?: number; drop?: boolean }>) {
        const slot = slots.find((s) => s.n === Number(p.n));
        if (!slot || slot.state !== "refused") continue;
        // Of a comparison, the rows that stand are kept whatever becomes of the rest.
        if (p.drop) {
          if (keepRows(slot)) continue;
          // The answer itself is said more narrowly before it is given up.
          if (IN_WORDS.test(slot.piece.type) && !slot.aside && !slots.some((s) => s !== slot && IN_WORDS.test(s.piece.type) && (s.state === "shown" || s.state === "weighing")) && mends < 2 && !given.some((g) => !(g as { drop?: boolean }).drop)) needed = true; else slot.state = "left out";
          continue;
        }
        const { n: _n, drop: _drop, ...piece } = p;
        redo(slot, piece);
      }
    } else {
      for (const p of given.slice(heard.taken)) take(p);
      // Only questions, and short ones: nothing is stated here, for nothing here is weighed.
      if (!care) ahead = (Array.isArray(call.input!.next) ? call.input!.next : []).filter((q): q is string => typeof q === "string").map((q) => (who === "unknown" ? speakToEither(q) : q).trim()).filter((q) => q.length > 5 && q.length <= 70 && /[؟?]$/.test(q) && !/[«"]/.test(q)).slice(0, 2);
    }
    giveSource(call.name === "mend" ? slots.filter((s) => s.waits || s.state !== "left out") : slots.filter((s) => !before.has(s)));
    await Promise.all(slots.map((s) => s.done));
    flush();
    // The way zakat or shares were worked out is laid out under the sentence that gives them.
    if (!care) for (const s of [...slots]) for (const id of s.state === "shown" && s.piece.type === "claim" ? s.piece.from ?? [] : []) if (id.startsWith("calc:") && !slots.some((x) => x.piece.type === "card" && x.piece.id === id)) { const sum = looks.items.get(id); if (sum?.kind === "sum" && (sum.sum.what === "zakat" || sum.sum.what === "inheritance")) take({ type: "card", id }); }
    // A sum of zakat is said in words too: the calculator has them.
    if (arabic && !care) for (const s of slots.filter((x) => x.state === "shown" && x.piece.type === "card")) {
      const sum = looks.items.get(s.piece.id ?? ""), told = sum?.kind === "sum" && typeof sum.sum.in_words === "string" ? sum.sum.in_words : "", due = sum?.kind === "sum" ? Number(sum.sum.due ?? sum.sum.due_if_it_reaches) : NaN;
      if (!told || slots.some((x) => x.piece.type === "claim" && (x.state === "shown" || x.state === "weighing") && (amounts(x.piece.text ?? "").has(due) || (due === 0 && /لا زكاة/.test(x.piece.text ?? ""))))) continue;
      slots.push({ n: 0, piece: { type: "claim", text: told, from: [s.piece.id!] }, marks: [{ id: s.piece.id!, words: told, in: "text" }], state: "shown" }); slots.sort((a, b) => a.n - b.n); flush();
    }
    const mine = call.name === "mend" ? slots : slots.filter((s) => !before.has(s)), bad = mine.filter((s) => s.state === "refused");
    if (!mine.length) return orders.length ? "Good." : "There were no pieces. Call reply again, with the answer in pieces.";
    const shown = mine.filter((s) => s.state === "shown").map((s) => s.n);
    if (silent()) above = true;
    const quiet = above ? "\nThe texts are shown, and nothing says the answer in words yet: call reply again with one claim that answers the question as far as these texts go. It will stand above them." : "";
    if (!bad.length) return quiet ? quiet.trim() : "All of it was shown to the person.";
    const why = bad.map((s) => `${s.n}: ${[...refused].reverse().find((r) => r.n === s.n)?.why}`).join("\n");
    const answering = slots.find((s) => ANSWERS.test(s.piece.type) && s.state !== "left out"), lost = answering?.state === "refused" ? ` Piece ${answering.n} is the answer to what they asked. Its new version must still answer that very question: if the texts it names do not say it, search again for one that does, and do not put another fact in its place.${needed ? " It can't be dropped: nothing else answers them. Send it again with only what its texts say, and leave the rest of it out." : ""}` : "";
    return `Shown to the person: ${shown.join(", ") || "none"}. Turned back, not shown:\n${why}\nCall mend with a new version of each piece turned back, by its number. Say less: keep only the part that its text says word for word, one fact in one short sentence, or name another text you have opened. Look again if you must, or drop it. Of a comparison send only the rows that were turned back.${lost}${bad.some((s) => ANSWERS.test(s.piece.type)) && silent() ? " What was turned back was the answer itself: do not drop it, say it more narrowly." : ""}`;
  }

  await Promise.all(slots.map((s) => s.done));
  for (const s of [...slots]) {
    if (s.state === "weighing" || (s.state === "refused" && !keepRows(s))) s.state = "left out";
  }
  for (const s of slots) if (s.state === "spare" && !slots.some((x) => cites(x, s.piece.id!))) s.state = "shown";
  flush();
  // Texts alone, after the sentence that led to them could not be confirmed: they are not passed off as the answer.
  if (!care && refused.length) {
    const seen = slots.filter((s) => s.state === "shown");
    if (seen.some((s) => /^(?:verse|hadith|fatwa|book)$/.test(s.piece.type)) && !seen.some((s) => /^(?:claim|compare|verdict|card|unknown)$/.test(s.piece.type))) last("unknown", arabic ? "لم أستطع أن أثبّت خلاصةً بكلماتي من المصادر. هذه أقرب النصوص إلى سؤالك:" : "I could not confirm a summary of my own from the sources. These are the texts closest to your question:", 0);
  }
  const up = slots.filter((s) => s.state === "shown").sort((a, b) => a.n - b.n);
  // Someone in danger is always told where help is, whatever the model wrote.
  if (care) { if (!saysHelp(up.map((s) => s.piece.text ?? "").join(" "))) last("say", HELP[arabic ? "ar" : "en"]); }
  else if (stop === "declined") { if (!up.length) last("say", arabic ? "لا أستطيع المساعدة في هذا الطلب." : "I can't help with this request."); }
  // Nothing vanishes in silence: when the answer itself could not be stood on a text, that is said.
  else if (stop === "needs" || orders.length) { /* the phone goes on from here */ }
  else if (!up.length || (refused.length && up.every((s) => s.piece.type === "say") && !up.some((s) => refuses(s.piece.text ?? "")))) last("unknown", arabic ? "لم أجد في مصادري ما أستطيع أن أبني عليه جوابًا موثّقًا، فلم أعرض ما لم أتثبّت منه." : "I did not find anything in my sources that I could stand an answer on, so I have not shown what I could not confirm.");
  const usage = { writer, reader: second };
  return {
    pieces: up.concat(slots.filter((s) => s.state === "shown" && !up.includes(s))).map(({ n, piece, marks }) => ({ n, piece, marks })), refused, steps, opened: [...looks.opened.keys()], looks, care, orders, needs,
    // They follow an answer, not a silence.
    next: up.some((s) => s.piece.type !== "unknown" && s.piece.type !== "say") ? ahead : [],
    stop, rounds: round, first: first === null ? null : Math.round(first), ms: Math.round(performance.now() - began), usage, dollars: cost(model, writer) + cost(reader, second),
  };
}
