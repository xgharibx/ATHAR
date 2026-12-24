/**
 * One talk with Athar: what was asked, what was done in the app, and each answer
 * as it comes. A clear command is done here, on the phone, and never leaves
 * it. Anything else goes to the server, which may ask the phone to do
 * something, or to show a record; a record goes out only when the person has
 * seen the line and let it go.
 */
import * as React from "react";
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
import { askAthar, AskError, type AskTrouble, type Beside } from "./client";
import { readDay } from "./day";
import { type Deed, doIt, leadsTo, nextWishes, takeBack } from "./hand";
import { heldSound } from "./held";
import { dropKeep, getKeep, listKeeps, putKeep } from "./keeps";
import { lookInto, lookUp, sayingIn } from "./librarian";
import { reflect } from "./reflect";
import { dueOf, keepOf, KEEPS_MOST, mayKeep, questions, whenBack } from "./revise";
import { asSaid, getTalk, newId, rested, saveTalk, type Shown, type Talk, titleOf, type Turn } from "./talks";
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

/** Records that a question speaks of. Those already let go are sent with it at once; the rest wait to be asked for. */
const SPEAKS: Array<[RecordName, RegExp]> = [
  ["prayers", /(?:صلواتي|صلاتي|فاتتني|فاتني|بصلي|اصلي بانتظام|my prayers|prayers did i)/], ["khatma", /(?:ختمتي|الختمه|قرايتي|كم صفحه|my khatma|pages did i)/], ["wird", /(?:وردي|جدول الورد)/],
  ["qadaa", /(?:علي قضا|القضا علي|فوايتي|قضا الصلوات التي)/], ["reminders", /(?:تذكيراتي|my reminders)/], ["times", /(?:متي (?:ال)?(?:فجر|ظهر|عصر|مغرب|عشا)|مواقيت)/],
];
export const speaksOf = (question: string): RecordName[] => { const said = fold(question); return SPEAKS.filter(([, r]) => r.test(said)).map(([name]) => name); };

const sameOrder = (a: Order, b: Order): boolean => a.action === b.action && JSON.stringify(Object.entries(a.args).sort()) === JSON.stringify(Object.entries(b.args).sort());
const lastDone = (talk: Talk): Deed | undefined => talk.turns.flatMap((t) => t.deeds ?? []).filter((d) => d.state === "done").at(-1);

/** Coming back from a page that was opened from here, the talk is where it was left. */
const BACK_WITHIN = 30 * 60_000;
let lately: { talk: Talk; at: number; owner: AccountStorageOwner } | null = null;
export function leaveLately(): void { lately = null; }
const begin = (): Talk => (lately && Date.now() - lately.at < BACK_WITHIN && lately.owner === getAccountStorageOwner() ? rested(lately.talk) : fresh());

export type TalkOptions = { timings?: PrayerTimings; /** Opens a page of the app. */ go?: (to: string) => void };
export function useTalk(options: TalkOptions = {}) {
  const [talk, setTalk] = React.useState<Talk>(begin);
  const talkRef = React.useRef(talk), here = React.useRef(options), catalog = React.useRef<ListenCatalog | null>(null);
  React.useLayoutEffect(() => { here.current = options; });
  // The reciters' names are in the app: known before the first command comes.
  React.useEffect(() => { void loadListenCatalog().then((c) => { catalog.current = c; }, () => undefined); }, []);
  const going = React.useRef<AbortController | null>(null), hands = React.useRef<Promise<unknown>>(Promise.resolve());
  const put = React.useCallback((change: (t: Talk) => Talk) => { talkRef.current = change(talkRef.current); lately = { talk: talkRef.current, at: Date.now(), owner: getAccountStorageOwner() }; setTalk(talkRef.current); return talkRef.current; }, []);
  const change = React.useCallback((id: string, how: (t: Turn) => Turn) => put((t) => ({ ...t, updatedAt: Date.now(), turns: t.turns.map((x) => (x.id === id ? how(x) : x)) })), [put]);
  const turnOf = (id: string) => talkRef.current.turns.find((t) => t.id === id);

  /** Does one thing in the app, after whatever is being done before it, and never the same thing twice for one question. */
  const handOver = React.useCallback((turnId: string, order: Order, n: number): Promise<Deed | null> => {
    const talkId = talkRef.current.id, next = hands.current.then(async () => {
      if (talkRef.current.id !== talkId || turnOf(turnId)?.deeds?.some((d) => d.state !== "failed" && sameOrder(d.order, order))) return null;
      const id = newId();
      change(turnId, (t) => ({ ...t, deeds: [...(t.deeds ?? []), { id, order, at: Date.now(), state: "doing" as const, says: "", n }] }));
      const deed = await doIt(id, order, { timings: here.current.timings });
      change(turnId, (t) => ({ ...t, deeds: (t.deeds ?? []).map((d) => (d.id === id ? { ...deed, n } : d)) }));
      return deed;
    });
    hands.current = next.catch(() => undefined);
    return next;
  }, [change]);

  const run = React.useCallback(async (turnId: string, before: Turn[]) => {
    going.current?.abort();
    const mine = new AbortController(), talkId = talkRef.current.id;
    going.current = mine;
    // Lines that arrive after the person moved on belong to a talk that is no longer on the screen.
    const stillHere = () => talkRef.current.id === talkId && going.current === mine;
    const free = (r: RecordName) => leaveOf(r) === "always" || (talkRef.current.open ?? []).includes(r), read = async (list: RecordName[]) => (list.length ? readDay(list, { timings: here.current.timings }) : []);
    try {
      // Asked for a record that is already free to go, the question goes again with it by itself.
      for (let round = 0; round < 4; round++) {
        const turn = turnOf(turnId)!, seen = turn.sent?.day ?? [], more = await read(speaksOf(turn.question).filter((r) => free(r) && !seen.some((d) => d.record === r)));
        // The very lines the person saw are the ones that go, and they are written down with the question.
        const day = [...seen, ...more.map(({ record, title, line }) => ({ record, title, line }))], notes = readAbout().notes.map((x) => x.text);
        const beside: Beside = { day: Object.fromEntries(day.map((d) => [d.record, d.line])), refused: turn.refused ?? [], notes, ...(turn.heard ? { heard: turn.heard } : {}) };
        if (!stillHere()) return;
        change(turnId, (t) => ({ ...t, sent: day.length || notes.length ? { day, notes } : undefined }));
        let wanted: RecordName[] = [];
        await askAthar(asSaid(before, turn.question), { beside, signal: mine.signal, on: (line) => {
          if (!stillHere()) return;
          // The phone reads an order again for itself, and does only what it knows.
          if (line.type === "do") { const order = readOrder({ ...line.args, action: line.action }); if (typeof order !== "string") void handOver(turnId, order, line.n); }
          else if (line.type === "need") wanted = line.records;
          else change(turnId, (t) => grow(t, line));
        } });
        if (!stillHere() || !wanted.length) return;
        const known = wanted.filter(free), never = wanted.filter((r) => !free(r) && leaveOf(r) === "never"), ask = wanted.filter((r) => !known.includes(r) && !never.includes(r)), lines = await read([...known, ...ask]);
        if (!stillHere()) return;
        change(turnId, (t) => ({ ...t, shown: [], items: {}, refused: [...new Set([...(t.refused ?? []), ...never])], sent: { notes: t.sent?.notes ?? [], day: [...(t.sent?.day ?? []), ...lines.filter((c) => known.includes(c.record)).map(({ record, title, line }) => ({ record, title, line }))] }, ...(ask.length ? { state: "leave" as const, needs: lines.filter((c) => ask.includes(c.record)) } : {}) }));
        if (ask.length) return;
      }
      throw new AskError("failed");
    } catch (e) {
      if (!stillHere()) return;
      if (mine.signal.aborted) change(turnId, (t) => (t.state === "asking" ? { ...t, state: "stopped" } : t));
      else {
        const code: AskTrouble = e instanceof AskError ? e.code : "failed", now = turnOf(turnId);
        // Half an answer stays, and is said to be half; with none, the librarian looks in the phone's books.
        if (now?.shown.length || now?.deeds?.length) change(turnId, (t) => ({ ...t, state: "failed", trouble: code }));
        else if (now) { const kept = await fromTheShelves(now, code); if (stillHere()) change(turnId, () => kept); }
      }
    } finally {
      if (stillHere()) { going.current = null; await hands.current; if (talkRef.current.id === talkId && talkRef.current.turns.length) void saveTalk(talkRef.current); }
    }
  }, [change, handOver]);

  const add = React.useCallback((question: string, by: Turn["by"], more: Pick<Turn, "message" | "heard"> = {}): Turn => {
    const turn: Turn = { id: newId(), question, at: Date.now(), by, state: "asking", shown: [], items: {}, steps: [], ...more };
    put((t) => ({ ...t, title: t.title || titleOf(more.message ? `رسالة: ${more.message}` : question), updatedAt: Date.now(), turns: [...t.turns, turn] }));
    return turn;
  }, [put]);

  /** Holds a message against the phone's own books. */
  const look = React.useCallback((id: string, message: string) => {
    void (async () => {
      try { const check = await lookInto(message); change(id, (t) => ({ ...t, state: "done", check })); }
      catch { change(id, (t) => ({ ...t, state: "failed" })); }
      finally { void saveTalk(talkRef.current); }
    })();
  }, [change]);
  const check = React.useCallback((message: string, pictured = false) => {
    const said = message.trim();
    if (!said || going.current) return;
    const turn = add(CHECKED, "phone", { message: said, ...(pictured ? { pictured } : {}) });
    look(turn.id, said);
  }, [add, look]);

  const undo = React.useCallback((turnId: string, deedId: string): string | null => {
    const deed = turnOf(turnId)?.deeds?.find((d) => d.id === deedId);
    if (!deed) return null;
    const why = takeBack(deed);
    change(turnId, (t) => ({ ...t, deeds: t.deeds?.map((d) => (d.id !== deedId ? d : why ? { ...d, undo: undefined, note: why } : { ...d, state: "undone" as const, undo: undefined })) }));
    void saveTalk(talkRef.current);
    return why;
  }, [change]);

  /** What the front door knows of the app at this moment. */
  const worldNow = React.useCallback((): World => {
    const s = useNoorStore.getState(), listen = getListenState(), radio = getRadioState(), last = lastDone(talkRef.current);
    return {
      reciter: (said) => catalog.current !== null && findVoice(catalog.current, said) !== null, wird: Object.values(s.wirdItems).map((i) => i.title), reminders: s.customReminders.map((r) => r.title), wakes: s.customReminders.filter((r) => r.enabled && isWake(r)).map((r) => r.title),
      playing: listen.status === "playing" || listen.status === "loading" || radio.playing || heldSound() !== null, paused: listen.status === "paused" && listen.current !== null, heard: listen.current !== null || useListenStore.getState().history.length > 0, ...(last ? { last: last.order } : {}),
    };
  }, []);
  /** The front door: a clear command or a plain question about one's own day is answered here. Gives its turn, or null when it is for Athar. */
  const door = React.useCallback((text: string, heard?: string[]): string | null => {
    const question = text.trim();
    if (!question || going.current) return null;
    const clear: Understood | null = understand(question, worldNow());
    if (!clear) return null;
    const turn = add(question, "phone", heard ? { heard } : {});
    void (async () => {
      let to: string | null = null;
      const say = (type: "say" | "ask", words: string, more?: { options: string[]; labels: string[] }) => change(turn.id, (t) => ({ ...t, shown: [{ n: 1, marks: [], piece: { type, text: words, ...(more ? { options: more.options } : {}) }, ...(more ? { labels: more.labels } : {}) }] }));
      try {
        if ("see" in clear) { const cards = await readDay(clear.see, { timings: here.current.timings }); change(turn.id, (t) => ({ ...t, cards })); }
        else if ("ask" in clear) say("ask", clear.ask, clear);
        else if ("undo" in clear) {
          // The last thing that was done, whichever it was: something in the app, or an answer that was kept.
          const at = [...talkRef.current.turns].reverse().find((t) => t.kept !== undefined || t.deeds?.some((d) => d.state === "done" && d.undo)), deed = at?.deeds?.filter((d) => d.state === "done" && d.undo).at(-1);
          if (at?.kept !== undefined) { const was = await dropKeep(at.kept); change(at.id, (t) => ({ ...t, kept: undefined })); say("say", was ? "أُلغي: لن تعود للمراجعة." : "أزلتها من قبل."); }
          else say("say", !at || !deed ? "لا شيء في هذه المحادثة ليُتراجع عنه." : undo(at.id, deed.id) ?? `أُلغي: ${deed.says}`);
        } else if ("own" in clear) {
          if (clear.own === "week") { const r = await reflect(worldNow(), { timings: here.current.timings }); change(turn.id, (t) => ({ ...t, ...(r.card ? { cards: [r.card] } : {}), shown: r.shown, items: r.items })); }
          else if (clear.own === "keep") {
            const answer = [...talkRef.current.turns].reverse().find(mayKeep), before = answer ? await getKeep(answer.id) : null;
            if (!answer) say("say", "لا جواب في هذه المحادثة لأحفظه. اسأل، ثم قل «احفظ هذا الجواب».");
            else if (before) say("say", `محفوظة من قبل، وتعود ${whenBack(before.due)}.`);
            else if ((await listKeeps()).length >= KEEPS_MOST || !(await putKeep(keepOf(answer)))) say("say", "لم يتسع المكان لحفظها. احذف شيئًا مما حفظته، ثم أعد.");
            else { change(turn.id, (t) => ({ ...t, kept: answer.id })); say("say", `حفظتها للمراجعة: «${answer.question}». تعود غدًا إن شاء الله.`); }
          } else {
            const all = await listKeeps(), due = dueOf(all), next = all.map((k) => k.due).sort()[0];
            say("say", due.length ? `${questions(due.length)} للمراجعة الآن.` : next ? `لا شيء حان وقته الآن. أقربها ${whenBack(next)}.` : "لم تحفظ شيئًا للمراجعة بعد. المس «راجعها لاحقًا» تحت أي جواب تحب أن تتذكّره. أما ما تحفظه من القرآن فمراجعته في «الحفظ».");
            if (due.length) to = "review";
          }
        } else {
          let deed: Deed | null = null;
          for (const [i, order] of clear.do.entries()) deed = await handOver(turn.id, order, i + 1);
          if (deed && clear.do.length === 1) to = leadsTo(deed);
        }
      } finally { change(turn.id, (t) => ({ ...t, state: "done", next: nextWishes(t) })); void saveTalk(talkRef.current); }
      if (to) here.current.go?.(to);
    })();
    return turn.id;
  }, [add, change, handOver, undo, worldNow]);

  /** What the person chose on a card, done as if they had said it. */
  const choose = React.useCallback((question: string, orders: Order[]) => {
    if (going.current || !orders.length) return;
    const turn = add(question, "phone");
    void (async () => {
      try { for (const [i, order] of orders.entries()) await handOver(turn.id, order, i + 1); }
      finally { change(turn.id, (t) => ({ ...t, state: "done" })); void saveTalk(talkRef.current); }
    })();
  }, [add, change, handOver]);

  const ask = React.useCallback((text: string, heard?: string[]): string | null => {
    const question = text.trim().slice(0, 1_500);
    if (!question || going.current) return null;
    const before = talkRef.current.turns, turn = add(question, "athar", heard ? { heard } : {});
    void saveTalk(talkRef.current);
    void run(turn.id, before);
    return turn.id;
  }, [add, run]);

  const again = React.useCallback((id: string) => {
    if (going.current) return;
    const at = talkRef.current.turns.findIndex((t) => t.id === id);
    if (at < 0) return;
    const { message } = talkRef.current.turns[at]!;
    if (message) { change(id, (t) => ({ ...t, state: "asking", check: undefined })); look(id, message); return; }
    // What was already done in the app stays done: it is not done again.
    change(id, (t) => ({ ...t, by: "athar", state: "asking", shown: [], items: {}, steps: [], titles: undefined, trouble: undefined, weighed: undefined, turnedBack: undefined, needs: undefined, refused: undefined, sent: undefined, next: undefined, check: undefined }));
    void run(id, talkRef.current.turns.slice(0, at));
  }, [change, look, run]);

  /** The person's word on the records Athar asked to see: these may go, and the rest may not. */
  const letGo = React.useCallback((id: string, granted: RecordName[], always: boolean) => {
    const at = talkRef.current.turns.findIndex((t) => t.id === id), turn = talkRef.current.turns[at];
    if (!turn || turn.state !== "leave" || going.current) return;
    const needs = turn.needs ?? [], kept = needs.filter((c) => !granted.includes(c.record)).map((c) => c.record);
    if (always) for (const c of needs) setLeave(c.record, granted.includes(c.record) ? "always" : "never");
    put((t) => ({ ...t, open: [...new Set([...(t.open ?? []), ...granted])] }));
    change(id, (t) => ({ ...t, state: "asking", needs: undefined, shown: [], items: {}, refused: [...new Set([...(t.refused ?? []), ...kept])], sent: { notes: t.sent?.notes ?? [], day: [...(t.sent?.day ?? []), ...needs.filter((c) => granted.includes(c.record)).map(({ record, title, line }) => ({ record, title, line }))] } }));
    void run(id, talkRef.current.turns.slice(0, at));
  }, [change, put, run]);

  const stop = React.useCallback(() => going.current?.abort(), []);
  const start = React.useCallback(() => { going.current?.abort(); going.current = null; put(fresh); }, [put]);
  const open = React.useCallback(async (id: string) => { const t = await getTalk(id); if (!t) return; going.current?.abort(); going.current = null; put(() => t); }, [put]);

  // Leaving the page leaves the question too; what came so far is kept.
  React.useEffect(() => () => { const t = talkRef.current; going.current?.abort(); going.current = null; if (t.turns.length) void saveTalk(rested(t)); }, []);

  return { talk, asking: talk.turns.some((t) => t.state === "asking"), worldNow, door, ask, check, again, choose, letGo, undo, stop, start, open };
}
