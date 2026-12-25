/**
 * A talk that goes on by itself. What was asked is answered whether or not its
 * page is on the screen: whoever goes back, or opens the source of a sentence,
 * finds the answer where they left it. One of these stands behind each talk
 * that is open, and the pages only look at it (useTalk.ts).
 *
 * A clear command is done here, on the phone, and never leaves it. Anything
 * else goes to the server, which may ask the phone to do something, or to show
 * a record; a record goes out only when the person has seen the line and let it
 * go. A message that came to them is held against the phone's own books first;
 * what those do not settle, Athar reads.
 */
import { knownOf } from "../../supabase/functions/athar2/check";
import { type Order, readOrder, type RecordName } from "../../supabase/functions/athar2/phone";
import { fold } from "../../supabase/functions/athar2/words";
import { type AccountStorageOwner, getAccountStorageOwner } from "@/lib/accountStorageScope";
import { showsDistress } from "@/lib/companionDistress";
import { type ListenCatalog, loadListenCatalog } from "@/lib/listen/catalog";
import { getListenState } from "@/lib/listen/player";
import { useListenStore } from "@/lib/listen/store";
import type { PrayerTimings } from "@/lib/prayerSchedule";
import { getRadioState } from "@/lib/radioPlayer";
import { isWake } from "@/lib/wakeAlarm";
import { useNoorStore } from "@/store/noorStore";
import { leaveOf, readAbout, setLeave } from "./about";
import { type Answered, ANSWERED } from "./arrived";
import { askAthar, AskError, type AskTrouble, type Beside, askReview } from "./client";
import { mayAsk } from "./consent";
import { readDay } from "./day";
import { type Deed, doIt, leadsTo, nextWishes, takeBack } from "./hand";
import { heldSound } from "./held";
import { dropKeep, getKeep, listKeeps, putKeep } from "./keeps";
import { lookInto, lookUp, sayingIn } from "./librarian";
import { reflect } from "./reflect";
import { TEXT_MOST } from "./outside";
import { forReading, isAsked, worthReading } from "./reading";
import { dueOf, keepOf, KEEPS_MOST, mayKeep, questions, whenBack } from "./revise";
import { asSaid } from "./said";
import { getTalk, newId, rested, saveTalk, type Shown, type Talk, titleOf, type Turn } from "./talks";
import type { Item, Line } from "./types";
import { type Understood, understand, wayToSay, type World } from "./understand";
import { findVoice } from "./voices";

/** What the turn is called where a message was looked into. */
export const CHECKED = "تحقّق من رسالة وصلتني";
const fresh = (): Talk => ({ id: newId(), title: "", turns: [], createdAt: Date.now(), updatedAt: Date.now() });
/** Pieces stand in the order they were meant to be read, whenever they arrive. */
const placed = (list: Shown[], one: Shown): Shown[] => [...list.filter((s) => s.n !== one.n), one].sort((a, b) => a.n - b.n);

/** What one line from the server does to an answer. */
export function grow(turn: Turn, line: Line): Turn {
  switch (line.type) {
    case "step": return { ...turn, steps: [...turn.steps, line.step] };
    case "piece": return { ...turn, shown: placed(turn.shown, { n: line.n, piece: line.piece, marks: line.marks }), items: { ...turn.items, ...Object.fromEntries(line.items.map((i: Item) => [i.id, i])) } };
    case "refused": return { ...turn, turnedBack: (turn.turnedBack ?? 0) + 1 };
    case "done": return line.needs ? turn : { ...turn, state: "done", weighed: line.weighed, turnedBack: line.turnedBack, care: line.care, ...(line.next?.length && !line.care ? { next: line.next } : {}) };
    default: return turn;
  }
}

/** When Athar can't answer: what the phone's own books have, or, for someone in danger, where help is. */
export async function fromTheShelves(turn: Turn, trouble: AskTrouble): Promise<Turn> {
  const base: Turn = { ...turn, by: "librarian", trouble, steps: [], shown: [], items: {}, titles: undefined, check: undefined };
  if (showsDistress(turn.question)) return { ...base, state: "done", care: true, shown: [{ n: 1, marks: [], piece: { type: "say", text: "أنا معك. إن كان الخطر قريبًا فاتصل الآن برقم الطوارئ في بلدك، وتواصل مع شخص تثق به ليبقى معك حتى تمرّ هذه اللحظة. ولا تحمل هذا وحدك." } }] };
  // A request is not a question for the books: it is told how it can be said, so that the phone can do it alone.
  const way = wayToSay(turn.question);
  if (way) return { ...base, state: "done", request: true, shown: [{ n: 1, marks: [], piece: { type: "say", text: `هذا طلب لم أفهمه وحدي على الهاتف. جرّب أن تقوله هكذا: «${way}».` } }] };
  try {
    // «هل يصح …؟» needs no AI to be looked up: the same comparison as for a message.
    const saying = sayingIn(turn.question);
    if (saying) return { ...base, state: "done", check: await lookInto(saying) };
    const shelf = await lookUp(turn.question);
    return { ...base, state: "done", titles: shelf.titles, items: Object.fromEntries(shelf.items.map((i) => [i.id, i])), shown: shelf.pieces.map((piece, i) => ({ n: i + 1, piece, marks: [] })) };
  } catch { return { ...base, state: "failed" }; }
}
/** A message whose words may mean that its writer is in danger is no text to be weighed. */
const FOR_THE_WRITER = "في هذه الرسالة ما قد يعني أن كاتبها في خطر. اطمئن عليه الآن، ولا تتركه وحده، وأبعد عنه ما قد يؤذي به نفسه. وإن كان الخطر قريبًا فاتصل برقم الطوارئ في بلده.";

/** Records that a question speaks of. Those already let go are sent with it at once; the rest wait to be asked for. */
const SPEAKS: Array<[RecordName, RegExp]> = [
  ["prayers", /(?:صلواتي|صلاتي|فاتتني|فاتني|بصلي|اصلي بانتظام|my prayers|prayers did i)/], ["khatma", /(?:ختمتي|الختمه|قرايتي|كم صفحه|my khatma|pages did i)/], ["wird", /(?:وردي|جدول الورد)/],
  ["qadaa", /(?:علي قضا|القضا علي|فوايتي|قضا الصلوات التي)/], ["reminders", /(?:تذكيراتي|my reminders)/], ["times", /(?:متي (?:ال)?(?:فجر|ظهر|عصر|مغرب|عشا)|مواقيت)/],
];
export const speaksOf = (question: string): RecordName[] => { const said = fold(question); return SPEAKS.filter(([, r]) => r.test(said)).map(([name]) => name); };

const sameOrder = (a: Order, b: Order): boolean => a.action === b.action && JSON.stringify(Object.entries(a.args).sort()) === JSON.stringify(Object.entries(b.args).sort());

/** The reciters' names are in the app: known before the first command comes. */
let catalog: ListenCatalog | null = null;
export const readyNames = (): void => { if (!catalog) void loadListenCatalog().then((c) => { catalog = c; }, () => undefined); };

// ---- the phone put away while an answer was on its way
const shut = (): boolean => typeof document !== "undefined" && document.visibilityState === "hidden";
/** Whether the app was put away at some time since: the phone may have cut its connection then, through no fault of the network. */
function whileAway(): { was: () => boolean; end: () => void } {
  let was = shut();
  const look = () => { was ||= shut(); };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", look);
  return { was: () => was, end: () => document?.removeEventListener("visibilitychange", look) };
}
const untilBack = (): Promise<void> => (!shut() ? Promise.resolve() : new Promise((back) => { const look = () => { if (shut()) return; document.removeEventListener("visibilitychange", look); back(); }; document.addEventListener("visibilitychange", look); }));

export type TalkOptions = {
  timings?: PrayerTimings;
  /** Opens a page of the app. */
  go?: (to: string) => void;
  /** The first turn was added: from now on the talk has an address. */
  begun?: (id: string) => void;
};

/** The talks that are open now, or were a moment ago. */
const live = new Map<string, Running>(), watching = new Set<() => void>();
const HELD = 6;
const told = (): void => { snapshot = null; for (const f of watching) f(); };

export class Running {
  talk: Talk;
  readonly owner: AccountStorageOwner;
  here: TalkOptions = {};
  /** How far down its page was read. */
  y = 0;
  private going: AbortController | null = null;
  private hands: Promise<unknown> = Promise.resolve();
  private readonly lookers = new Set<() => void>();
  private readonly retried = new Set<string>();

  constructor(talk: Talk = fresh(), owner: AccountStorageOwner = getAccountStorageOwner()) { this.talk = talk; this.owner = owner; }

  // ---- what a page sees of it
  readonly subscribe = (heard: () => void): (() => void) => { this.lookers.add(heard); return () => { this.lookers.delete(heard); }; };
  readonly snapshot = (): Talk => this.talk;
  get asking(): boolean { return this.talk.turns.some((t) => t.state === "asking"); }
  get watched(): boolean { return this.lookers.size > 0; }

  private put(change: (t: Talk) => Talk): void { this.talk = change(this.talk); for (const f of this.lookers) f(); }
  private change(id: string, how: (t: Turn) => Turn): void { this.put((t) => ({ ...t, updatedAt: Date.now(), turns: t.turns.map((x) => (x.id === id ? how(x) : x)) })); }
  private turnOf(id: string): Turn | undefined { return this.talk.turns.find((t) => t.id === id); }
  private save(): void { if (this.talk.turns.length) void saveTalk(this.talk, this.owner); }
  /** Its turn is over: it is kept, and whoever is elsewhere in the app is told. */
  private end(mine: AbortController): void {
    if (this.going !== mine) return;
    this.going = null; this.save(); told();
    const last = this.talk.turns.at(-1);
    if (!this.watched && last && last.state !== "stopped" && typeof window !== "undefined") window.dispatchEvent(new CustomEvent<Answered>(ANSWERED, { detail: { id: this.talk.id, title: this.talk.title, whole: last.state === "done" } }));
  }

  private add(question: string, by: Turn["by"], more: Pick<Turn, "message" | "heard" | "pictured"> = {}): Turn {
    const turn: Turn = { id: newId(), question, at: Date.now(), by, state: "asking", shown: [], items: {}, steps: [], ...more }, first = !this.talk.turns.length;
    this.put((t) => ({ ...t, title: t.title || titleOf(more.message ? `رسالة: ${more.message}` : question), updatedAt: Date.now(), turns: [...t.turns, turn] }));
    if (first) { hold(this); this.here.begun?.(this.talk.id); }
    return turn;
  }

  /** Does one thing in the app, after whatever is being done before it, and never the same thing twice for one question. */
  private handOver(turnId: string, order: Order, n: number): Promise<Deed | null> {
    const next = this.hands.then(async () => {
      if (this.turnOf(turnId)?.deeds?.some((d) => d.state !== "failed" && sameOrder(d.order, order))) return null;
      const id = newId();
      this.change(turnId, (t) => ({ ...t, deeds: [...(t.deeds ?? []), { id, order, at: Date.now(), state: "doing" as const, says: "", n }] }));
      const deed = await doIt(id, order, { timings: this.here.timings });
      this.change(turnId, (t) => ({ ...t, deeds: (t.deeds ?? []).map((d) => (d.id === id ? { ...deed, n } : d)) }));
      return deed;
    });
    this.hands = next.catch(() => undefined);
    return next;
  }

  private async run(turnId: string, before: Turn[]): Promise<void> {
    this.going?.abort();
    const mine = new AbortController(), away = whileAway();
    this.going = mine; told();
    // Lines that arrive after it was stopped, or asked again, belong to nothing.
    const still = () => this.going === mine;
    const free = (r: RecordName) => leaveOf(r) === "always" || (this.talk.open ?? []).includes(r), read = async (list: RecordName[]) => (list.length ? readDay(list, { timings: this.here.timings }) : []);
    try {
      // Asked for a record that is already free to go, the question goes again with it by itself.
      for (let round = 0; round < 4; round++) {
        const turn = this.turnOf(turnId)!, seen = turn.sent?.day ?? [], more = await read(speaksOf(turn.question).filter((r) => free(r) && !seen.some((d) => d.record === r)));
        // The very lines the person saw are the ones that go, and they are written down with the question.
        const day = [...seen, ...more.map(({ record, title, line }) => ({ record, title, line }))], notes = readAbout().notes.map((x) => x.text);
        const beside: Beside = { day: Object.fromEntries(day.map((d) => [d.record, d.line])), refused: turn.refused ?? [], notes, ...(turn.heard ? { heard: turn.heard } : {}) };
        if (!still()) return;
        this.change(turnId, (t) => ({ ...t, sent: day.length || notes.length ? { day, notes } : undefined }));
        let wanted: RecordName[] = [];
        await askAthar(asSaid(before, turn.question), { beside, signal: mine.signal, on: (line) => {
          if (!still()) return;
          // The phone reads an order again for itself, and does only what it knows.
          if (line.type === "do") { const order = readOrder({ ...line.args, action: line.action }); if (typeof order !== "string") void this.handOver(turnId, order, line.n); }
          else if (line.type === "need") wanted = line.records;
          else this.change(turnId, (t) => grow(t, line));
        } });
        if (!still() || !wanted.length) return;
        const known = wanted.filter(free), never = wanted.filter((r) => !free(r) && leaveOf(r) === "never"), ask = wanted.filter((r) => !known.includes(r) && !never.includes(r)), lines = await read([...known, ...ask]);
        if (!still()) return;
        this.change(turnId, (t) => ({ ...t, shown: [], items: {}, refused: [...new Set([...(t.refused ?? []), ...never])], sent: { notes: t.sent?.notes ?? [], day: [...(t.sent?.day ?? []), ...lines.filter((c) => known.includes(c.record)).map(({ record, title, line }) => ({ record, title, line }))] }, ...(ask.length ? { state: "leave" as const, needs: lines.filter((c) => ask.includes(c.record)) } : {}) }));
        if (ask.length) return;
      }
      throw new AskError("failed");
    } catch (e) {
      if (!still()) return;
      if (mine.signal.aborted) { this.change(turnId, (t) => (t.state === "asking" ? { ...t, state: "stopped" } : t)); return; }
      const code: AskTrouble = e instanceof AskError ? e.code : "failed", now = this.turnOf(turnId);
      // The phone was put away, and cut the line: it is asked once more by itself when they are back.
      if (away.was() && (code === "broken" || code === "unreached") && !now?.deeds?.length && !this.retried.has(turnId)) {
        this.retried.add(turnId); await untilBack();
        if (!still() || mine.signal.aborted) return;
        this.change(turnId, (t) => ({ ...t, shown: [], items: {}, steps: [] }));
        away.end(); await this.run(turnId, before); return;
      }
      // Half an answer stays, and is said to be half; with none, the librarian looks in the phone's books.
      if (now?.shown.length || now?.deeds?.length) this.change(turnId, (t) => ({ ...t, state: "failed", trouble: code }));
      else if (now) { const kept = await fromTheShelves(now, code); if (still()) this.change(turnId, () => kept); }
    } finally { away.end(); if (still()) { await this.hands; this.end(mine); } }
  }

  // ---- a message that came
  /** Holds a message against the phone's own books; what those do not settle, Athar reads. `alone`: on the phone, and no further. */
  private look(id: string, message: string, alone: boolean): void {
    const mine = new AbortController(); this.going = mine; told();
    void (async () => {
      try {
        const danger = showsDistress(message), check = await lookInto(message);
        if (this.going !== mine) return;
        const more = danger || worthReading(check, message);
        // What came is somebody's question: it is asked, and not weighed.
        if (more && !danger && !alone && !mine.signal.aborted && mayAsk() && isAsked(check, message)) { this.asAsked(id, message); return; }
        if (mine.signal.aborted) this.change(id, (t) => ({ ...t, check, state: "done", ...(more ? { review: "stopped" as const } : {}) }));
        else if (danger && (alone || !mayAsk())) this.change(id, (t) => ({ ...t, state: "done", care: true, shown: [{ n: 1, marks: [], piece: { type: "say", text: FOR_THE_WRITER } }] }));
        else if (!more || alone || !mayAsk()) this.change(id, (t) => ({ ...t, check, state: "done", ...(more ? { review: alone ? "alone" as const : "offered" as const } : {}) }));
        else { this.change(id, (t) => ({ ...t, ...(danger ? {} : { check }), review: "going" })); await this.read(id, mine, knownOf(check.findings)); }
      } catch { this.change(id, (t) => ({ ...t, state: "failed" })); } finally { this.end(mine); }
    })();
  }
  /** The question in a message that came, asked in its place. */
  private asAsked(id: string, message: string): void {
    const at = this.talk.turns.findIndex((t) => t.id === id);
    const question = forReading(message).replace(/\s+/g, " ").slice(0, TEXT_MOST);
    this.change(id, (t) => ({ id: t.id, at: t.at, question, by: "athar", state: "asking", shown: [], items: {}, steps: [] }));
    if (!at) this.put((t) => ({ ...t, title: titleOf(question) }));
    void this.run(id, this.talk.turns.slice(0, at));
  }
  /** What sort of text it is, and where each of its statements stands. */
  private async read(id: string, mine: AbortController, known: ReturnType<typeof knownOf>): Promise<void> {
    const still = () => this.going === mine, away = whileAway(), { message = "" } = this.turnOf(id)!;
    const ask = () => askReview(forReading(message), known, { signal: mine.signal, on: (line) => { if (still()) this.change(id, (t) => grow(t, line)); } });
    try {
      try { await ask(); } catch (e) {
        if (!(e instanceof AskError) || !away.was() || (e.code !== "broken" && e.code !== "unreached")) throw e;
        await untilBack();
        if (!still() || mine.signal.aborted) throw e;
        this.change(id, (t) => ({ ...t, shown: [], items: {}, steps: [] })); await ask();
      }
      if (still()) this.change(id, (t) => ({ ...t, review: "done" }));
    } catch (e) {
      if (!still()) return;
      const stopped = mine.signal.aborted, trouble: AskTrouble = e instanceof AskError ? e.code : "failed";
      // What the phone found stands by itself.
      this.change(id, (t) => (!t.check ? { ...t, state: "done", care: true, review: undefined, shown: [{ n: 1, marks: [], piece: { type: "say", text: FOR_THE_WRITER } }] } : { ...t, state: "done", review: stopped ? "stopped" : "failed", ...(stopped ? {} : { trouble }) }));
    } finally { away.end(); }
  }
  check(message: string, pictured = false, alone = false): void {
    const said = message.trim();
    if (!said || this.going) return;
    this.look(this.add(CHECKED, "phone", { message: said, ...(pictured ? { pictured } : {}) }).id, said, alone);
  }
  /** Athar reads the rest of a message that the phone had looked into alone. */
  readOn(id: string): void {
    const turn = this.turnOf(id);
    if (!turn?.message || !turn.check || this.going) return;
    if (isAsked(turn.check, turn.message)) { this.asAsked(id, turn.message); return; }
    const mine = new AbortController(); this.going = mine; told();
    this.change(id, (t) => ({ ...t, state: "asking", review: "going", trouble: undefined, shown: [], items: {}, steps: [], next: undefined }));
    void this.read(id, mine, knownOf(turn.check.findings)).finally(() => this.end(mine));
  }

  // ---- what was done, and taking it back
  undo(turnId: string, deedId: string): string | null {
    const deed = this.turnOf(turnId)?.deeds?.find((d) => d.id === deedId);
    if (!deed) return null;
    const why = takeBack(deed);
    this.change(turnId, (t) => ({ ...t, deeds: t.deeds?.map((d) => (d.id !== deedId ? d : why ? { ...d, undo: undefined, note: why } : { ...d, state: "undone" as const, undo: undefined })) }));
    this.save();
    return why;
  }

  /** What the front door knows of the app at this moment. */
  worldNow(): World {
    const s = useNoorStore.getState(), listen = getListenState(), radio = getRadioState(), last = this.talk.turns.flatMap((t) => t.deeds ?? []).filter((d) => d.state === "done").at(-1);
    return {
      reciter: (said) => catalog !== null && findVoice(catalog, said) !== null, wird: Object.values(s.wirdItems).map((i) => i.title), reminders: s.customReminders.map((r) => r.title), wakes: s.customReminders.filter((r) => r.enabled && isWake(r)).map((r) => r.title),
      playing: listen.status === "playing" || listen.status === "loading" || radio.playing || heldSound() !== null, paused: listen.status === "paused" && listen.current !== null, heard: listen.current !== null || useListenStore.getState().history.length > 0, ...(last ? { last: last.order } : {}),
    };
  }
  /** Whether the phone would take these words by itself. */
  takes(text: string): boolean { return Boolean(text.trim()) && understand(text.trim(), this.worldNow()) !== null; }
  /** The front door: a clear command or a plain question about one's own day is answered here. Gives its turn, or null when it is for Athar. */
  door(text: string, heard?: string[]): string | null {
    const question = text.trim();
    if (!question || this.going) return null;
    const clear: Understood | null = understand(question, this.worldNow());
    if (!clear) return null;
    const turn = this.add(question, "phone", heard ? { heard } : {});
    void (async () => {
      let to: string | null = null;
      const say = (type: "say" | "ask", words: string, more?: { options: string[]; labels: string[] }) => this.change(turn.id, (t) => ({ ...t, shown: [{ n: 1, marks: [], piece: { type, text: words, ...(more ? { options: more.options } : {}) }, ...(more ? { labels: more.labels } : {}) }] }));
      try {
        if ("see" in clear) { const cards = await readDay(clear.see, { timings: this.here.timings }); this.change(turn.id, (t) => ({ ...t, cards })); }
        else if ("ask" in clear) say("ask", clear.ask, clear);
        else if ("undo" in clear) {
          // The last thing that was done, whichever it was: something in the app, or an answer that was kept.
          const at = [...this.talk.turns].reverse().find((t) => t.kept !== undefined || t.deeds?.some((d) => d.state === "done" && d.undo)), deed = at?.deeds?.filter((d) => d.state === "done" && d.undo).at(-1);
          if (at?.kept !== undefined) { const was = await dropKeep(at.kept); this.change(at.id, (t) => ({ ...t, kept: undefined })); say("say", was ? "أُلغي: لن تعود للمراجعة." : "أزلتها من قبل."); }
          else say("say", !at || !deed ? "لا شيء في هذه المحادثة ليُتراجع عنه." : this.undo(at.id, deed.id) ?? `أُلغي: ${deed.says}`);
        } else if ("own" in clear) {
          if (clear.own === "week") { const r = await reflect(this.worldNow(), { timings: this.here.timings }); this.change(turn.id, (t) => ({ ...t, ...(r.card ? { cards: [r.card] } : {}), shown: r.shown, items: r.items })); }
          else if (clear.own === "keep") {
            const answer = [...this.talk.turns].reverse().find(mayKeep), before = answer ? await getKeep(answer.id) : null;
            if (!answer) say("say", "لا جواب في هذه المحادثة لأحفظه. اسأل، ثم قل «احفظ هذا الجواب».");
            else if (before) say("say", `محفوظة من قبل، وتعود ${whenBack(before.due)}.`);
            else if ((await listKeeps()).length >= KEEPS_MOST || !(await putKeep(keepOf(answer)))) say("say", "لم يتسع المكان لحفظها. احذف شيئًا مما حفظته، ثم أعد.");
            else { this.change(turn.id, (t) => ({ ...t, kept: answer.id })); say("say", `حفظتها للمراجعة: «${answer.question}». تعود غدًا إن شاء الله.`); }
          } else {
            const all = await listKeeps(), due = dueOf(all), next = all.map((k) => k.due).sort()[0];
            say("say", due.length ? `${questions(due.length)} للمراجعة الآن.` : next ? `لا شيء حان وقته الآن. أقربها ${whenBack(next)}.` : "لم تحفظ شيئًا للمراجعة بعد. المس «راجعها لاحقًا» تحت أي جواب تحب أن تتذكّره. أما ما تحفظه من القرآن فمراجعته في «الحفظ».");
            if (due.length) to = "review";
          }
        } else {
          let deed: Deed | null = null;
          for (const [i, order] of clear.do.entries()) deed = await this.handOver(turn.id, order, i + 1);
          if (deed && clear.do.length === 1) to = leadsTo(deed);
        }
      } finally { this.change(turn.id, (t) => ({ ...t, state: "done", next: nextWishes(t) })); this.save(); }
      if (to) this.here.go?.(to);
    })();
    return turn.id;
  }

  /** What the person chose on a card, done as if they had said it. */
  choose(question: string, orders: Order[]): void {
    if (this.going || !orders.length) return;
    const turn = this.add(question, "phone");
    void (async () => {
      try { for (const [i, order] of orders.entries()) await this.handOver(turn.id, order, i + 1); }
      finally { this.change(turn.id, (t) => ({ ...t, state: "done" })); this.save(); }
    })();
  }

  ask(text: string, heard?: string[]): string | null {
    const question = text.trim().slice(0, 1_500);
    if (!question || this.going) return null;
    const before = this.talk.turns, turn = this.add(question, "athar", heard ? { heard } : {});
    this.save();
    void this.run(turn.id, before);
    return turn.id;
  }

  again(id: string): void {
    if (this.going) return;
    const at = this.talk.turns.findIndex((t) => t.id === id);
    if (at < 0) return;
    const { message, review } = this.talk.turns[at]!;
    if (message) { this.change(id, (t) => ({ ...t, state: "asking", check: undefined, review: undefined, trouble: undefined, shown: [], items: {}, steps: [], next: undefined })); this.look(id, message, review === "alone"); return; }
    // What was already done in the app stays done: it is not done again.
    this.change(id, (t) => ({ ...t, by: "athar", state: "asking", shown: [], items: {}, steps: [], titles: undefined, trouble: undefined, weighed: undefined, turnedBack: undefined, needs: undefined, refused: undefined, sent: undefined, next: undefined, check: undefined }));
    void this.run(id, this.talk.turns.slice(0, at));
  }

  /** The person's word on the records Athar asked to see: these may go, and the rest may not. */
  letGo(id: string, granted: RecordName[], always: boolean): void {
    const at = this.talk.turns.findIndex((t) => t.id === id), turn = this.talk.turns[at];
    if (!turn || turn.state !== "leave" || this.going) return;
    const needs = turn.needs ?? [], kept = needs.filter((c) => !granted.includes(c.record)).map((c) => c.record);
    if (always) for (const c of needs) setLeave(c.record, granted.includes(c.record) ? "always" : "never");
    this.put((t) => ({ ...t, open: [...new Set([...(t.open ?? []), ...granted])] }));
    this.change(id, (t) => ({ ...t, state: "asking", needs: undefined, shown: [], items: {}, refused: [...new Set([...(t.refused ?? []), ...kept])], sent: { notes: t.sent?.notes ?? [], day: [...(t.sent?.day ?? []), ...needs.filter((c) => granted.includes(c.record)).map(({ record, title, line }) => ({ record, title, line }))] } }));
    void this.run(id, this.talk.turns.slice(0, at));
  }

  stop(): void { this.going?.abort(); }
}

/** Kept at hand while it is open and for a while after: coming back to it is at once. */
function hold(r: Running): void {
  live.delete(r.talk.id); live.set(r.talk.id, r);
  for (const [id, old] of live) { if (live.size <= HELD) break; if (!old.asking && !old.watched) live.delete(id); }
  told();
}
/** Another account's talks are not this one's, and what was being asked for it stops. */
function mine(): void { const owner = getAccountStorageOwner(); for (const [id, r] of live) if (r.owner !== owner) { r.stop(); live.delete(id); } }
export function runningOf(id: string): Running | null { mine(); return live.get(id) ?? null; }
/** A talk from the phone's store, open again as it was. */
export async function openTalk(id: string): Promise<Running | null> {
  const here = runningOf(id);
  if (here) return here;
  const talk = await getTalk(id);
  if (!talk) return null;
  const now = runningOf(id) ?? new Running(rested(talk));
  hold(now);
  return now;
}
/** A talk was deleted: what was being asked in it stops, and it does not come back. */
export function closeTalk(id: string | null): void { for (const [k, r] of live) if (id === null || k === id) { r.talk = { ...r.talk, turns: [] }; r.stop(); live.delete(k); } told(); }
/** What was being written, and not sent yet: it waits here while they look at something else. */
export const draft = { text: "" };
/** Nothing is open: as when the app was just started. */
export function leaveLately(): void { for (const r of live.values()) r.stop(); live.clear(); draft.text = ""; told(); }

/** The talks whose answer is on its way, for a page that shows none of them. */
let snapshot: Array<{ id: string; title: string }> | null = null;
export const onWay = { subscribe: (heard: () => void): (() => void) => { watching.add(heard); return () => { watching.delete(heard); }; }, get: (): Array<{ id: string; title: string }> => { if (!snapshot) { mine(); snapshot = [...live.values()].filter((r) => r.asking).map((r) => ({ id: r.talk.id, title: r.talk.title })); } return snapshot; } };
