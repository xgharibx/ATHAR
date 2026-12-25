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
import { standingOf } from "./check.ts";
import { type Call, type Entry, Refused, type Speaker } from "./providers.ts";
import { against, hold, JUDGE, type Judged, type Mark, READER_RULES, type Sentence, sheet, WITNESS, WITNESS_RULES, witnessSheet } from "./reader.ts";
import { brought, CARE, CARE_FOR_ANOTHER, HELP, type Known, PHONE, REVIEW, RULES, setting } from "./rules.ts";
import { type Desk, type Item, Looker, MEND, REVIEW_MEND, REVIEW_TOOLS, type Shelf, type Step, TOOLS } from "./tools.ts";
import { CLERK_RULES, clerkSheet, LAY_OUT, readAgain, readRows } from "./views.ts";
import { fold } from "./words.ts";
import { amounts, fairStands, locate, type Piece, POINTS, refuses, type Row, rowWords, saysHelp, sharedWords, type Source, STANDS, weigh, weighRow, weighTalk } from "./weigh.ts";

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
  /** The one message is no question: it is a text that came to the person, to be looked into. With what the phone found in it. */
  review?: Known[];
};

const ROUNDS = 8;
/** How long the views of the schools and the muftis are waited for, once the answer itself is on the screen. */
const VIEWS_WAIT = 16_000;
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
/** A text that came may well speak of «الكافرون» or of «كفر النعمة»: only where it speaks of groups, or of calling people unbelievers, is it one of these. */
const OF_GROUPS = /(?<![\u0621-\u064A])(?:و|ف|ب|ل|ك)?(?:ال|لل)?(?:تكفير|شيع(?:ة|ه|ي|ية|يه)|رافض(?:ي|ة|ه)|سلفي(?:ة|ه|ين|ون)?|صوفي(?:ة|ه|ين|ون)?|وهابي(?:ة|ه|ين)?|[أا]شعري|[أا]شاعر[ةه]|[إا]خوان(?= المسلم)|[إا]باضي(?:ة|ه)?|قادياني(?:ة|ه)?|دروز|درزي)(?![\u0621-\u064A])/;
/** «ست» is six, and in Egypt a woman. */
const LADY = /(?:^|[\s«"])(?:ال|لل|ل|ب)?ست(?:ات)?(?=[\s؟?.،»"]|$)/;
const ABOUT_SCHOOLS = /(?:ال)?مذاهب|كل مذهب|(?:four|the) schools|madhh?abs?|madhahib/i;
/** `spare`: a page that another piece already names: it is shown only if that piece is not. `waits`: a sentence that needs a source, and waits for the texts of the pieces after it. `stands`: the rows of a comparison that have passed. `aside`: a plain word that turned out to need a source. It is shown with one or not at all, and nothing waits for it. */
type Slot = Shown & { aside?: boolean; /** A text of the same subject, laid beside an opinion: shown when it does speak of it, and otherwise passed over. */ beside?: true; state: "weighing" | "shown" | "refused" | "left out" | "spare"; shownAt?: number; done?: Promise<void>; waits?: string; stands?: Array<{ row: Row; mark: Mark }> };
/** «Hanafi», «الحنفية» and «The Hanafi school» are one row of a comparison. */
const FOUR = ["الحنفية", "المالكية", "الشافعية", "الحنابلة"], HOUSE_NAME = "دار الإفتاء المصرية", MUFTI_NAMES = ["ابن باز", "ابن عثيمين"];
const IN_ENGLISH = ["Hanafi school", "Maliki school", "Shafi‘i school", "Hanbali school", "Zahiri school"], HOUSE = /^\s*دار الإفتاء المصرية/;
const SCHOOLS = [/حنفي|hanafi/i, /مالكي|maliki/i, /شافعي|sh[aā]fi/i, /حنبلي|حنابل|hanbali/i, /ظاهري|zahiri|ẓāhir/i];
export const sameWho = (a: string | undefined, b: string | undefined): boolean => { const of = (w: string) => { const i = SCHOOLS.findIndex((r) => r.test(w)); return i < 0 ? fold(w) : String(i); }; return of(a ?? "") === of(b ?? ""); };
/** Words of another alphabet that belong in an Arabic sentence. */
const AT_HOME = /^(?:whatsapp|iphone|ipad|android|google|pdf|gps|bitcoin|covid|youtube|facebook)$/i;
/** «أثر» is he, whoever is asking: a model answers a woman as a woman. */
const HERSELF: Array<[RegExp, string]> = [[/(^|[.!؟،؛]\s*|\sو|أنا\s+)آسفة(?=[\s،.!])/g, "$1آسف"], [/(^|[.!؟،؛]\s*|\sو|أنا\s+)(?:مبسوطة|سعيدة)(?=\s+(?:إن|أن|ب|ل))/g, "$1سعيد"], [/(^|[.!؟،؛]\s*|\sو|أنا\s+)(?:فاهمة|متفهمة|متفهّمة)(?=\s)/g, "$1أفهم"], [/(^|[.!؟،؛]\s*|\sو|أنا\s+)حاسة(?=\s+(?:بك|بيك|بيكي|بيكِ))/g, "$1أشعر"]];
/** «واللي مايصدقش يبقى كافر», «ومن لم ينشرها فهو كافر»: of whoever does not believe this very message, or does not pass it on. */
const THREATENS = / (?:و|ف)?(?:اللي|من|الذي|كل من|اي حد)(?: \S+)? ?(?:ما|لا|لم|مش) ?\S*(?:صدق|نشر|رسل|بعت|شير|مرر)\S*(?: (?:ده|دا|دي|بده|هذا|هذه|بهذا|بهذه|الكلام|الرساله|المنشور|كده|بكده|ذلك|بذلك|كلامي|لغيره|لعشره))*(?: (?:و|ف)?(?:هو|يبقي|يكون|يعتبر|ده|قد))* (?:ف|و)?(?:كافر|كافره|كفر|مرتد|مش مسلم|ليس مسلما|ليس بمسلم|خارج (?:من|عن) المله) /, NO_KUFR = "bukhari:6104";
/** That the house has no fatwa on it is said once. */
const NO_FATWA = /لم (?:أجد|أعثر|أقف)[^.]*فتو/;
const ANSWERS = /^(?:claim|compare|verdict|card|ask|unknown|point)$/, IN_WORDS = /^(?:claim|compare|verdict|ask|unknown|point)$/, SHOWN_ALONE = /^(?:verse|hadith|fatwa|book|card)$/;
/** How the second reader is told what a point says of its statement. */
const JUDGED_AS: Record<string, string> = { right: "right", wrong: "wrong", detail: "right only in part, or under a condition, or a matter of difference", opinion: "its writer's own opinion", outside: "no matter of religion" };
const list = (v: unknown): Piece[] => (Array.isArray(v) ? v.filter((p) => p && typeof p === "object") as Piece[] : []);
const idsOf = (p: Piece): string[] => [...(p.id ? [p.id] : []), ...(p.alt ? [p.alt] : []), ...(p.from ?? []), ...(p.rows ?? []).flatMap((r) => r?.from ?? [])].filter((x) => typeof x === "string");

/** An earlier answer, as the model reads it when the talk goes on. */
export const asWords = (pieces: Piece[]): string => pieces.map((p) => {
  if (p.type === "compare") return (p.rows ?? []).map((r) => `${rowWords(r)} [${r.from.join(", ")}]`).join("\n");
  if (p.type === "verdict") return `«${p.said}» — ${p.stands}: ${p.text ?? ""}${p.from?.length ? ` [${p.from.join(", ")}]` : ""}${p.alt ? ` (offered instead: ${p.alt})` : ""}`;
  if (p.type === "point") return `«${p.said}» — ${POINTS[p.stands ?? ""] ?? p.stands}: ${p.text ?? ""}${p.from?.length ? ` [${p.from.join(", ")}]` : ""}`;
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
  const reviewing = options.review !== undefined, recent = [...said.slice(-3), ...(options.phone?.heard ?? [])], care = recent.some(showsDistress), another = care && (reviewing || recent.some(fearsForAnother));
  // Someone in danger is spoken to, and nothing else is done or read.
  const phone = care ? undefined : options.phone, who = addressee([...(phone?.notes ?? []), ...said]), orders: Answer["orders"] = [], needs: RecordName[] = [];
  // A review is written in Arabic, whatever language the text came in.
  const foreign = !reviewing && !/[\u0621-\u064A]/.test(said.at(-1) ?? "") && /[A-Za-z\u00C0-\u024F]{3}/.test(said.at(-1) ?? "");
  const arabic = reviewing || /[\u0621-\u064A]/.test(said.at(-1) ?? "");
  /** Whether something is done in the app in this answer. */
  let acting = false;
  let ahead: string[] = [], writer = nothing(), second = nothing(), first: number | null = null, next = 0, mends = 0, nudges = 0, stop: Answer["stop"] = "no answer", round = 0;

  // What stands between quotation marks is a saying they ask about, and not their question.
  looks.narrow = !care && (reviewing ? OF_GROUPS : TAKFIR).test((said.at(-1) ?? "").replace(/«[^»]*»/g, " "));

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
  const witness = async (title: string, rows: Sentence[], room?: number): Promise<Map<number, string>> => {
    const matter = title.replace(/(?:في|عند|لدى|بين) (?:كل )?(?:المذاهب|مذاهب|الفقهاء|كل مذهب|الأئمة)[^،؛]*/g, "").replace(/^\s*(?:حكم|أقوال|هل)\s+/, "").trim();
    if (!room && rows.some((r) => SCHOOLS.some((s) => s.test(r.text.split(":")[0]!))) && /[\u0621-\u064A]/.test(matter) && !named.has(matter)) {
      named.add(matter);
      await looks.besides([matter, `${matter} ${rows.slice(0, 2).map((r) => r.text.split(":")[1]?.split(".")[0] ?? "").join(" ")}`.trim()]);
    }
    const all = `${title} ${rows.map((r) => r.text).join(" ")}`, out = new Map<number, string>();
    const references = [...looks.compared].flatMap((id) => looks.opened.get(id) ?? []).sort((x, y) => sharedWords(all, y.text) - sharedWords(all, x.text)).slice(0, room ? 3 : 4);
    if (!references.length) return out;
    // Each row alone: asked about four at once, it overlooks one.
    await Promise.all(rows.filter((r) => SCHOOLS.some((s) => s.test(r.text.split(":")[0]!))).map(async (r) => {
      const look = async () => {
        const said = await speak(reader, { system: WITNESS_RULES, tools: [WITNESS], history: [{ role: "user", text: witnessSheet([{ ...r, n: 1 }], references, room) }], most: 2_000, signal });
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
  // ---- what the schools and the muftis say, laid under the answer
  type Laid = { piece: Piece; marks: Shown["marks"]; schools: boolean };
  const laid: Array<Promise<Laid | null>> = [], rowsBack: TurnedBack[] = [];
  let spare: [string[], string[]] | null = null, matter = said.at(-1) ?? "";
  /** A row for each name that its passages give a view for. What is turned back is written once more, and what still fails is left out. */
  const layOut = async (title: string, names: string[], shelves: Shelf[], schools: boolean, look: (phrases: string[]) => Promise<Shelf[]>): Promise<Laid | null> => {
    const shown = new Set(shelves.flatMap((s) => s.ids)), stands: Array<{ row: Row; mark: Mark }> = [], history: Entry[] = [{ role: "user", text: clerkSheet(matter, names, shelves) }];
    if (!shown.size) return null;
    for (let turn = 0; turn < 2; turn++) {
      const out = await speak(model, { system: CLERK_RULES, tools: [LAY_OUT], history, most: 3_000, signal });
      writer = add(writer, out.usage);
      const call = out.calls.find((c) => c.name === LAY_OUT.name);
      if (!call?.input) break;
      const rows = (tidy({ type: "compare", rows: readRows(call.input, names, shown, sameWho) }).rows ?? []).filter((r) => !stands.some((x) => sameWho(x.row.who, r.who)));
      const wrong = rows.map((r) => (foreign && arabicWords(r.text) ? "the question is not in Arabic: write this in the question's own language" : weighRow(r, looks.opened, asked))), fit = rows.flatMap((r, i) => (wrong[i] ? [] : [{ n: i + 1, text: rowWords(r), sources: r.from.map((id) => looks.opened.get(id)!), answers: matter }]));
      // A work that compares the schools gives one of them more than one view: a lesser one passes the reader, and not the witness.
      const [results, others] = await Promise.all([fit.length ? judge(fit) : [], schools ? witness(title, fit, 2_200).catch(() => new Map<number, string>()) : new Map<number, string>()]);
      const back: string[] = [];
      rows.forEach((row, i) => { const r = results.find((x) => x.n === i + 1), why = wrong[i] ?? others.get(i + 1) ?? (r?.ok ? null : r?.why ?? "the passages do not say it"); if (why) { back.push(`${row.who}: ${why}`); rowsBack.push({ n: 0, piece: { type: "compare", title, rows: [row] }, why, by: wrong[i] ? "code" : "reader", time: turn + 1 }); } else stands.push({ row, mark: r!.mark! }); });
      if (turn) break;
      // A name that is missing is looked for once more, in the words the books themselves use.
      const missing = names.filter((n) => !stands.some((x) => sameWho(x.row.who, n))), other = missing.length ? readAgain(call.input) : [];
      const more = other.length ? (await look(other).catch(() => [])).map((s) => ({ ...s, ids: s.ids.filter((id) => !shown.has(id)) })).filter((s) => s.ids.length && (missing.some((n) => sameWho(n, s.who)) || !names.some((n) => sameWho(n, s.who)))) : [];
      if (!back.length && !more.length) break;
      for (const s of more) for (const id of s.ids) shown.add(id);
      history.push({ role: "model", raw: out.raw }, { role: "results", results: [{ id: call.id, name: call.name, output: `${back.length ? `These rows were turned back:\n${back.join("\n")}\n` : ""}${more.length ? `More passages, for the names that are missing:\n\n${more.map((s) => `## ${s.who}\n${s.text}`).join("\n\n")}\n\n` : ""}Call lay_out once more, with rows for ${missing.join("، ")} alone, and the same names for the positions. Say only what the passages themselves say of this very matter. A name whose view they do not give is left out.` }] });
    }
    if (!stands.length) return null;
    const order = (w: string) => names.findIndex((n) => sameWho(n, w)), gone = names.filter((n) => !stands.some((x) => sameWho(x.row.who, n))).map(whoIn);
    // One school alone, of a matter that the old books hardly know, tells nothing. One mufti alone is no comparison: it is a sentence.
    if (stands.length === 1 && schools) return null;
    if (stands.length === 1) { const { row, mark } = stands[0]!; return { piece: { type: "claim", text: `${row.who}: ${row.text}`, from: row.from }, marks: [mark], schools }; }
    // Those who hold the same stand together, the views as the clerk ordered them, and in each the names as they are always named.
    const holds = (x: { row: Row }) => fold(x.row.view ?? ""), rank = [...new Set(stands.map(holds))];
    stands.sort((x, y) => rank.indexOf(holds(x)) - rank.indexOf(holds(y)) || order(x.row.who) - order(y.row.who));
    return { piece: { type: "compare", title, rows: stands.map((x) => x.row), ...(gone.length ? { gone } : {}) }, marks: stands.map(({ mark }, row) => ({ ...mark, row })), schools };
  };
  /** Looked for once in an answer, while it is being written. `titles`: the matter as people say it today, as the muftis were asked. `house`: the house's own fatwas are being opened. */
  const gather = (phrases: string[], titles: string[], house: Promise<unknown>): void => {
    const fair = (list: string[]) => [...new Set(list.map((p) => p.trim()).filter(Boolean))].slice(0, 3), old = fair(phrases), today = fair([...titles.slice(0, 2), ...old]);
    // Who is a Muslim is no matter for the schools to be laid side by side on.
    if (care || looks.narrow || !old.length || TAKFIR.test([...old, ...titles].join(" "))) return;
    if (laid.length) { spare = [old, today]; return; }
    // A text that came is no question: the ruling in it is named as it was looked for.
    if (reviewing) matter = titles[0] || old[0]!;
    const bring = async (tool: string, words: string[], find: Promise<Shelf[]>): Promise<Shelf[]> => {
      const t = performance.now(), list = await find, ids = [...new Set(list.flatMap((s) => s.ids))], step: Step = { tool, about: words.join("؛ "), found: ids.map((id) => ({ id, name: looks.opened.get(id)!.name })), ms: Math.round(performance.now() - t) };
      if (ids.length) { steps.push(step); on({ type: "step", step }); }
      return list;
    };
    laid.push(bring("four_schools", old, looks.schoolsOn(old)).then((s) => layOut(foreign ? "The four schools" : "المذاهب الأربعة", FOUR, s, true, (p) => looks.schoolsOn(p))));
    laid.push(bring("muftis", today, looks.muftisOn(today)).then(async (s) => { await house.catch(() => undefined); return layOut(foreign ? "Published fatwas" : "من فتاوى العلماء", [HOUSE_NAME, ...MUFTI_NAMES], [looks.houseOn(), ...s], false, (p) => looks.muftisOn(p)); }));
    for (const l of laid) l.catch(() => undefined);
  };
  /** Under the answer, once it is whole: what the schools say, and then the muftis. */
  const lay = async (): Promise<void> => {
    const ready = async () => { let late: ReturnType<typeof setTimeout> | undefined; try { return await Promise.race([Promise.all(laid.map((l) => l.catch(() => null))), new Promise<null>((done) => { late = setTimeout(() => done(null), VIEWS_WAIT); })]); } finally { clearTimeout(late); } };
    let got = await ready();
    // The first words brought nothing, and Athar looked again in others.
    if (spare && got?.every((l) => l === null)) { const [old, today] = spare; laid.length = 0; gather(old, today, Promise.resolve()); got = await ready(); }
    const own = slots.some((s) => s.state === "shown" && (s.piece.rows ?? []).filter((r) => SCHOOLS.some((x) => x.test(r.who))).length > 1);
    const mine = (got ?? []).filter((l): l is Laid => l !== null && !(l.schools && own));
    for (const l of mine) slots.push({ n: ++next, piece: l.piece, marks: l.marks, state: "shown" });
    // They asked for the views themselves, or the house has no fatwa on this very matter: what comes first is told by code, from the rows.
    if (!reviewing && !slots.some((s) => s.state === "shown" && /^(?:claim|compare|verdict)$/.test(s.piece.type) && !mine.some((l) => l.piece === s.piece))) {
      const rows = mine.flatMap((l) => (l.piece.rows ?? []).map((r, i) => ({ r, mark: l.marks[i]! }))), by = new Map<string, { view: string; who: string[] }>();
      for (const { r } of rows) if (r.view) { const k = fold(r.view), g = by.get(k); if (g) g.who.push(r.who); else by.set(k, { view: r.view, who: [r.who] }); }
      const views = [...by.values()], told = arabic ? views.map((g, i) => `${i ? "و" : ""}«${g.view}» عند ${g.who.map((w, j) => (j ? `و${w}` : w)).join(" ")}`).join("، ") : views.map((g) => `“${g.view}” (${g.who.join(", ")})`).join("; ");
      const text = views.length > 1 ? (arabic ? `اختلفت الأقوال فيها: ${told}.` : `Views differ: ${told}.`) : views.length && rows.length > 1 ? (arabic ? `هو قول واحد عند كل من وجدت قوله هنا: «${views[0]!.view}».` : `All of those below hold one view: “${views[0]!.view}”.`) : "";
      if (text && text.length < 330) { slots.push({ n: 0, piece: { type: "claim", text, from: [...new Set(rows.flatMap((x) => x.r.from.slice(0, 1)))] }, marks: rows.map(({ mark: { row: _row, ...mark } }) => mark), state: "shown" }); slots.sort((x, y) => x.n - y.n); }
    }
    flush();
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
    const wrong = weigh(piece, looks.opened, asked, { care, looked: looks.looked, ...(reviewing ? { review: looks.searched } : {}) });
    if (wrong) { turnBack(slot, wrong, "code"); flush(); return; }
    if (slot.beside) {
      const item = looks.items.get(piece.id!), pass = () => { slot.state = "left out"; };
      if (item?.kind === "hadith" && standingOf(item) !== "sound") { pass(); flush(); return; }
      slot.done = judge([{ n: 1, text: piece.text!, sources: [source(piece.id!)], beside: slots.find((s) => s.piece.type === "gist")?.piece.text ?? asked }]).then(([r]) => { if (r!.ok) slot.state = "shown"; else pass(); }, pass).then(flush);
      return;
    }
    const sentence: Sentence | null = piece.type === "point" && piece.from?.length ? { n: 1, text: piece.text!, sources: piece.from.map(source), judges: { said: piece.said!, as: JUDGED_AS[piece.stands!]! } } : piece.type === "claim" ? { n: 1, text: piece.text!, sources: piece.from!.map(source) } : piece.type === "verdict" && piece.stands !== "unknown" ? { n: 1, text: `«${piece.said}» (${STANDS[piece.stands!]}): ${piece.text}`, sources: piece.from!.map(source) } : null;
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
      return own.replace(/\*\*|__|`/g, "").replace(/المصادر المفتوحة/g, "المصادر التي بين يديّ")
        // The number of a text belongs in from, and not in the sentence: «يجوز [dar:20491]».
        .replace(/\s*[[(]\s*(?:(?:[a-z_]{2,14}|\d{1,3}):\d[\w./-]*\s*[،,؛;]?\s*)+[\])]/g, "").replace(/\s*\b(?:dar|sh|calc):\d[\w./-]*/g, "")
        // Nor does its name in brackets: the app writes it underneath. «… [صحيح مسلم ١٨٩٣]».
        .replace(/\s*\[(?:صحيح|سنن|جامع|مسند|موطأ|دار الإفتاء|مجموع|فتاوى|سورة)[^\]]{0,70}\]/g, "").replace(/^#+\s*/gm, "").replace(/[٠-٩]/g, (d) => (foreign ? String(d.charCodeAt(0) - 0x660) : d)).trim();
    };
    // «لم أجد اسمًا لأم نوح» is what was not found, and no text says it.
    // The views stand under the answer: a line that points at them says nothing.
    if (p.type === "unknown" && typeof p.text === "string") p = { ...p, text: p.text.replace(/\s*[؛،.]\s*(?=[^؛.]*(?:المذاهب|الآراء|آراء|الأقوال|أقوال|المقارنة))[^؛.]*(?:أسفل|تحت|أدناه|يلي)[^؛.]*\.?\s*$/, ".") };
    const notFound = p.type === "claim" && /^\s*(?:لم أجد|لم أعثر|لم أقف|I (?:did not|didn['’]t|could not|couldn['’]t) find|I found no )/i.test(String(p.text ?? ""));
    return Object.fromEntries(Object.entries({
      // To someone in danger a question is a warm word like the rest.
      type: care && p.type === "ask" ? "say" : notFound ? "unknown" : String(p.type ?? ""),
      // The saying itself, without «ده حديث؟» after it.
      said: typeof p.said === "string" ? p.said.replace(/(?:[،,؛]\s*(?:هل\s+)?(?:ده|دا|دي|هذا|هو|الحديث|حديث|كلام|صح|صحيح)|\s(?:ده|دا|دي)\s+(?:حديث|كلام|صح\S*))(?:\s+[^\s،]+){0,4}\s*[؟?]\s*$/, "").replace(/^[\s«"“]+|[\s»"”،,]+$/g, "") : undefined, stands: typeof p.stands === "string" ? p.stands.trim() : undefined, alt: typeof p.alt === "string" ? p.alt.trim().replace(/^\[|\]$/g, "") : undefined, text: p.type === "gist" ? speakFair(p.text)?.replace(/\s+(?:ال)?مزعوم(?:ة|ه|ًا|ين|ات)?(?=[\s،؛.]|$)/g, "") : speakFair(p.text), kind: typeof p.kind === "string" ? p.kind.trim() : undefined, id: typeof p.id === "string" ? p.id.trim().replace(/^\[|\]$/g, "") : undefined, title: speakFair(p.title),
      // An opinion, or what was not found, rests on no text.
      from: notFound || (p.type === "point" && /^(?:opinion|outside|unfounded)$/.test(String(p.stands ?? ""))) ? undefined : Array.isArray(p.from) ? p.from.map((x) => String(x).trim().replace(/^\[|\]$/g, "")) : undefined, options: Array.isArray(p.options) ? p.options.map(String).slice(0, 4) : undefined,
      rows: Array.isArray(p.rows) ? p.rows.map((r) => ({ who: whoIn(String(r?.who ?? "").trim()), text: speakFair(String(r?.text ?? "")) ?? "", ...(typeof r?.view === "string" && r.view.trim() ? { view: r.view.trim().replace(/[.،:؛]+$/, "") } : {}), from: Array.isArray(r?.from) ? r.from.map((x) => String(x).trim().replace(/^\[|\]$/g, "")) : [] })) : undefined,
    }).filter(([, v]) => v !== undefined && v !== "")) as Piece;
  };
  /** The answer itself, sent after the texts it rests on had been shown: it goes above them. */
  let above = false;
  /** The same thing said in the same words, or the same statement judged again, by a piece that is shown or on the scale. */
  const twin = (p: Piece, but?: Slot): boolean => Boolean(p.type === "point" && p.said && slots.some((s) => s !== but && s.piece.type === "point" && s.piece.said && (s.state === "shown" || s.state === "weighing") && sharedWords(p.said!, s.piece.said) >= 0.8 && sharedWords(s.piece.said, p.said!) >= 0.8)) || Boolean(p.type === "unknown" && NO_FATWA.test(p.text ?? "") && slots.some((s) => s !== but && s.piece.type === "unknown" && s.state === "shown" && NO_FATWA.test(s.piece.text ?? ""))) || Boolean(p.text && !p.rows && !p.said && slots.some((s) => s !== but && s.piece.text && !s.piece.rows && !s.piece.said && (s.state === "shown" || s.state === "weighing") && sharedWords(p.text!, s.piece.text) >= 0.8 && sharedWords(s.piece.text, p.text!) >= 0.6));
  /** A piece that was turned back, sent again. Luna often sends only what it changed, a word or one row of a comparison: the rest of the piece stays as it was. */
  const redo = (slot: Slot, piece: Partial<Piece>): void => {
    const old = slot.piece, rows = piece.type !== undefined && piece.type !== old.type ? piece.rows : Array.isArray(piece.rows) && old.rows ? [...old.rows.map((r) => piece.rows!.find((x) => sameWho(x?.who, r.who)) ?? r), ...piece.rows.filter((x) => !old.rows!.some((r) => sameWho(r.who, x?.who)))] : piece.rows;
    slot.piece = tidy((piece.type && piece.type !== old.type ? piece : { ...old, ...Object.fromEntries(Object.entries({ ...piece, rows }).filter(([, v]) => v !== undefined && v !== null)) }) as Piece); slot.stands = undefined; slot.marks = []; slot.state = "weighing"; slot.shownAt = undefined;
    if (twin(slot.piece, slot)) slot.state = "left out"; else put(slot);
  };
  const take = (p: Piece) => {
    let beside = false; const piece = tidy(p), same = piece.id ? slots.find((s) => s.piece.type === piece.type && s.piece.id === piece.id && s.state !== "refused" && s.state !== "left out") : undefined;
    // An empty piece, a text that is there already, or the same sentence again, is no fault worth a word.
    if (reviewing) {
      const settled = options.review!.filter((k) => k.found === "verse" || k.found === "hadith"), about = (k: Known) => sharedWords(k.said, piece.said ?? "") >= 0.7 && sharedWords(piece.said ?? "", k.said) >= 0.5;
      // What the phone found in it is on the screen already, and is not judged a second time.
      if (SHOWN_ALONE.test(piece.type) ? options.review!.some((k) => k.id === piece.id) : piece.said && settled.some(about)) return;
      // A text is laid out to set a statement right, or beside an opinion that rests on none: what the Quran or the Prophet ﷺ says of its subject. A sentence of its own only answers a question: the rest is said of the statements themselves.
      if (SHOWN_ALONE.test(piece.type) && !slots.some((s) => s.piece.type === "point" && /^(?:wrong|detail)$/.test(s.piece.stands ?? "") && s.piece.from?.includes(piece.id ?? ""))) {
        if (!/^(?:verse|hadith)$/.test(piece.type) || !piece.text || settled.length || slots.some((s) => s.piece.type === "point" && s.piece.from?.length) || slots.filter((s) => s.beside).length >= 2) return;
        beside = true;
      }
      if (piece.type === "claim" && slots.find((s) => s.piece.type === "gist")?.piece.kind !== "question") return;
    }
    if (same || !(piece.text || piece.id || piece.rows?.length || piece.said) || twin(piece) || (piece.type === "gist" && slots.some((s) => s.piece.type === "gist" && s.state !== "refused"))) return;
    // A comparison sent anew goes on from the one that was turned back: the rows that stood are not lost.
    const old = piece.type === "compare" ? slots.find((s) => s.piece.type === "compare" && s.state === "refused") : undefined;
    if (old) { redo(old, piece); return; }
    const slot: Slot = { n: above && ANSWERS.test(piece.type) ? 0 : ++next, piece, marks: [], state: "weighing", ...(beside ? { beside: true as const } : {}) };
    if (slot.n === 0) above = false;
    slots.push(slot); slots.sort((a, b) => a.n - b.n); put(slot);
  };

  // ---- the talk so far
  const history: Entry[] = [];
  const now = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Cairo" }).format(desk.today);
  await looks.reopen(messages.flatMap((m) => (m.role === "athar" ? m.pieces.flatMap(idsOf) : [])).filter((id) => /^(?:\d|[a-z]+:\d|sh:)/.test(id) && !id.startsWith("calc:")).slice(-8));
  if (reviewing) {
    await looks.reopen(options.review!.flatMap((k) => k.id ?? []));
    history.push({ role: "user", text: brought(said.at(-1) ?? "", options.review!, { today: now, hijri: hijri(desk.today).text, country: options.country }) });
  } else messages.forEach((m, i) => {
    if (m.role === "athar") history.push({ role: "said", text: [asWords(m.pieces), ...(m.did?.length ? [`(done in the app: ${m.did.join("؛ ")})`] : [])].filter(Boolean).join("\n") || "…" });
    else history.push({ role: "user", text: i === messages.length - 1 ? `${setting({ today: now, hijri: hijri(desk.today).text, country: options.country, phone, arabic: /[\u0621-\u064A]/.test(m.text), schools: ABOUT_SCHOOLS.test(m.text), zakat: ZAKAT_ON.test(asked) && AMOUNT.test(m.text), argued: ARGUED.test(m.text), lady: LADY.test(m.text), groups: looks.narrow })}\n${m.text}` : m.text });
  });
  const hand = phone && !reviewing ? phoneTools(phone) : [], lines = Object.values(phone?.day ?? {});
  if (lines.length) looks.opened.set("my_day", { id: "my_day", kind: "record", name: "سجلّك في أثر", text: lines.join("\n"), more: "" });
  const tools = care ? [REPLY] : reviewing ? [...REVIEW_TOOLS, REVIEW_MEND] : [...TOOLS, ...hand, MEND];
  const system = reviewing && !care ? REVIEW : care ? RULES + (another ? CARE_FOR_ANOTHER : CARE) : hand.length ? RULES + PHONE : RULES;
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
      if ((orders.length || laid.length) && !slots.length) { stop = "done"; break; }
      if (++nudges > 2) break;
      history.push({ role: "user", text: "(from the app) Nothing was shown to the person. Give the answer by calling reply, with its pieces." });
      continue;
    }
    const lastLook = round >= most - 2;
    const words = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
    const results = await Promise.all(out.calls.map(async (call): Promise<{ id: string; name: string; output: string; error?: boolean }> => {
      const back = (output: string, error = false) => ({ id: call.id, name: call.name, output, ...(error ? { error } : {}) });
      if (!call.input) return back("The input was not valid JSON. Send the call again.", true);
      if (call.name === "reply" || call.name === "mend") return back(await settle(call, heard, before));
      if (care) return back("Call reply now.");
      try {
        if (call.name === "do" && phone?.can.length) return back(order(call.input));
        if (call.name === "my_day" && phone?.has.length) return back(record(call.input.what));
        // The schools are laid out by the app itself, once, whoever asked for them.
        if (call.name === "search_books" && call.input.shelf === "four_schools" && !looks.narrow && words(call.input.phrases).length) {
          if (!laid.length && !out.calls.some((c) => c.name === "search_fatwas" && words(c.input?.in_books).length)) gather(words(call.input.phrases), [], Promise.resolve());
          return back("(from the app: what each of the four schools says is being laid out for the person by the app, with its source. Do not search for it, and write nothing of it. If there is an ayah or a hadith that the matter rests on, look for its own words now and show it. Then call reply with what is left to say, or with no pieces when that is all they asked.)");
        }
        const looking = looks.run(call.name, call.input);
        if (call.name === "search_fatwas") gather(words(call.input.in_books), [String(call.input.query ?? ""), ...words(call.input.other)], looking);
        const { output: found, step } = await looking;
        const output = laid.length && call.name === "search_fatwas" ? reviewing ? `${found}\n\n(from the app: what the four schools, Ibn Baz and Ibn Uthaymeen say of this ruling is being laid under your review by the app. Do not search for it, and write nothing of it.)` : `${found}\n\n(from the app: what the four schools, Ibn Baz and Ibn Uthaymeen say is being laid under your answer by the app. Do not search for it, and write nothing of it. If one of these fatwas rules on this very question, give its ruling and evidence. If none does, look once more here with other titles; and if there is still none, say with one unknown piece that you found no fatwa of the house on this very matter, and no more: the views under it answer.)` : found;
        steps.push(step);
        on({ type: "step", step });
        return back(output + (lastLook ? "\n(from the app: this was the last look. Call reply now with what you have.)" : ""));
      } catch (e) { return back((e as Error).message, true); }
    }));
    history.push({ role: "results", results });
    // The answer waits for the person. What was already shown stays.
    if (needs.length) { stop = "needs"; on({ type: "need", records: needs }); break; }
    const replied = out.calls.some((c) => c.name === "reply" || c.name === "mend");
    if (replied && (slots.length || orders.length || laid.length)) {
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
    if (!mine.length) return orders.length || laid.length ? "Good." : "There were no pieces. Call reply again, with the answer in pieces.";
    const shown = mine.filter((s) => s.state === "shown").map((s) => s.n);
    if (silent()) above = true;
    const quiet = above ? "\nThe texts are shown, and nothing says the answer in words yet: call reply again with one claim that answers the question as far as these texts go. It will stand above them." : "";
    if (!bad.length) return quiet ? quiet.trim() : "All of it was shown to the person.";
    const why = bad.map((s) => `${s.n}: ${[...refused].reverse().find((r) => r.n === s.n)?.why}`).join("\n");
    const answering = slots.find((s) => ANSWERS.test(s.piece.type) && s.state !== "left out"), lost = answering?.state === "refused" ? ` Piece ${answering.n} is the answer to what they asked. Its new version must still answer that very question: if the texts it names do not say it, search again for one that does, and do not put another fact in its place.${needed ? " It can't be dropped: nothing else answers them. Send it again with only what its texts say, and leave the rest of it out." : ""}` : "";
    return `Shown to the person: ${shown.join(", ") || "none"}. Turned back, not shown:\n${why}\nCall mend with a new version of each piece turned back, by its number. Say less: keep only the part that its text says word for word, one fact in one short sentence, or name another text you have opened. ${reviewing ? "When none of them settles the statement, look for one that does before you give it up. When nothing is left in a point that limits its statement, its stands is right, and not detail." : "Look again if you must, or drop it."} Of a comparison send only the rows that were turned back.${lost}${bad.some((s) => ANSWERS.test(s.piece.type)) && silent() ? " What was turned back was the answer itself: do not drop it, say it more narrowly." : ""}`;
  }

  await Promise.all(slots.map((s) => s.done));
  for (const s of [...slots]) {
    if (s.state === "weighing" || (s.state === "refused" && !keepRows(s))) s.state = "left out";
  }
  // A statement that was looked into, and that no text could be shown for, does not vanish: it is said not to be confirmed.
  if (reviewing && !care) {
    // The trick of many a message that is passed on, answered by the app itself where Athar did not answer it.
    const trick = asked.split(/[.،؛!؟?\n]+/).map((c) => c.trim()).find((c) => THREATENS.test(` ${fold(c)} `));
    if (trick && !slots.some((s) => s.state === "shown" && s.piece.type === "point" && sharedWords(trick, s.piece.said ?? "") >= 0.6)) {
      await looks.reopen([NO_KUFR]).catch(() => undefined);
      const words = locate(looks.opened.get(NO_KUFR)?.text ?? "", "أيما رجل قال لأخيه يا كافر فقد باء بها أحدهما")?.words;
      if (words) slots.push({ n: ++next, piece: { type: "point", said: trick, stands: "wrong", text: "لا يُرمى مسلم بالكفر لمثل هذا: حذّر النبي ﷺ من أن يقول المسلم لأخيه «يا كافر».", from: [NO_KUFR] }, marks: [{ id: NO_KUFR, words, in: "text" }], state: "shown" });
    }
  }
  if (reviewing && !care) for (const s of slots) if (s.state === "left out" && !s.aside && s.piece.said && /^(?:point|verdict)$/.test(s.piece.type) && sharedWords(s.piece.said, asked) >= 0.8 && !slots.some((x) => x.state === "shown" && x.piece.said && sharedWords(s.piece.said!, x.piece.said) >= 0.8)) { s.piece = { type: "point", said: s.piece.said, stands: "unsure", text: "بحثت عنه في مصادري، ولم أستطع أن أثبّت فيه شيئًا بكلماتها." }; s.marks = []; s.state = "shown"; }
  for (const s of slots) if (s.state === "spare" && !slots.some((x) => cites(x, s.piece.id!))) s.state = "shown";
  flush();
  // A question that was only asked back has no views yet: they come with its answer.
  if (laid.length && stop === "done" && !signal?.aborted && !(slots.some((s) => s.state === "shown" && s.piece.type === "ask") && !slots.some((s) => s.state === "shown" && s.piece.type === "claim"))) await lay();
  // Texts alone, after the sentence that led to them could not be confirmed: they are not passed off as the answer.
  if (!care && refused.length) {
    const seen = slots.filter((s) => s.state === "shown");
    if (seen.some((s) => /^(?:verse|hadith|fatwa|book)$/.test(s.piece.type)) && !seen.some((s) => /^(?:claim|compare|verdict|card|unknown|point)$/.test(s.piece.type))) last("unknown", arabic ? "لم أستطع أن أثبّت خلاصةً بكلماتي من المصادر. هذه أقرب النصوص إلى سؤالك:" : "I could not confirm a summary of my own from the sources. These are the texts closest to your question:", 0);
  }
  const up = slots.filter((s) => s.state === "shown").sort((a, b) => a.n - b.n);
  // Someone in danger is always told where help is, whatever the model wrote.
  if (care) { if (!saysHelp(up.map((s) => s.piece.text ?? "").join(" "))) last("say", HELP[arabic ? "ar" : "en"]); }
  else if (stop === "declined") { if (!up.length) last("say", arabic ? "لا أستطيع المساعدة في هذا الطلب." : "I can't help with this request."); }
  // Nothing vanishes in silence: when the answer itself could not be stood on a text, that is said.
  else if (stop === "needs" || orders.length) { /* the phone goes on from here */ }
  else if (!up.length || (refused.length && up.every((s) => s.piece.type === "say") && !up.some((s) => refuses(s.piece.text ?? "")))) last("unknown", reviewing ? "لم أستطع أن أزن هذا الكلام بمصادري الآن، فلم أعرض ما لم أتثبّت منه." : arabic ? "لم أجد في مصادري ما أستطيع أن أبني عليه جوابًا موثّقًا، فلم أعرض ما لم أتثبّت منه." : "I did not find anything in my sources that I could stand an answer on, so I have not shown what I could not confirm.");
  const usage = { writer, reader: second };
  return {
    pieces: up.concat(slots.filter((s) => s.state === "shown" && !up.includes(s))).map(({ n, piece, marks }) => ({ n, piece, marks })), refused: [...refused, ...rowsBack], steps, opened: [...looks.opened.keys()], looks, care, orders, needs,
    // They follow an answer, not a silence.
    next: up.some((s) => s.piece.type !== "unknown" && s.piece.type !== "say") ? ahead : [],
    stop, rounds: round, first: first === null ? null : Math.round(first), ms: Math.round(performance.now() - began), usage, dollars: cost(model, writer) + cost(reader, second),
  };
}
