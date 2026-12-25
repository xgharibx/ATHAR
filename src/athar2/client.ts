/** Asks Athar's server, and hands on each line of the answer as it comes. */
import { getSession } from "@/lib/authClient";
import { ACTIONS, type Phone, RECORDS } from "../../supabase/functions/athar2/phone";
import type { Known } from "../../supabase/functions/athar2/rules";
import type { ErrorCode, Line, Piece } from "./types";

const DEFAULT_URL = "https://ojstudhmcypoqfnwugbf.functions.supabase.co/athar2";
const URL_ = ((import.meta.env.VITE_ATHAR2_URL as string | undefined) ?? "").trim() || DEFAULT_URL;
const ANON = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? (import.meta.env.VITE_LEADERBOARD_ANON_KEY as string | undefined) ?? "").trim();

export type Said = { role: "user"; text: string } | { role: "athar"; pieces: Piece[]; did?: string[] };
/** What goes out beside the words: only what the person let go. */
export type Beside = Pick<Phone, "day" | "refused" | "notes" | "heard">;
const HERE = { can: Object.keys(ACTIONS), has: Object.keys(RECORDS) };
export type AskTrouble = ErrorCode | "offline" | "unreached" | "broken";
export class AskError extends Error {
  readonly code: AskTrouble;
  constructor(code: AskTrouble) { super(code); this.code = code; }
}

/** What to tell the person. In each case the librarian still finds texts on the phone. */
export const TROUBLE: Record<AskTrouble, { title: string; text: string; again: boolean }> = {
  offline: { title: "لا يوجد اتصال بالإنترنت", text: "لا أستطيع كتابة جواب من دون اتصال، لكن كتب التطبيق معك.", again: true },
  unreached: { title: "لم يصل سؤالك", text: "تعذّر الوصول إلى خادم أثر الآن. تحقّق من اتصالك، ثم أعد السؤال.", again: true },
  broken: { title: "انقطع الجواب", text: "توقّف الاتصال قبل أن يكتمل الجواب.", again: true },
  failed: { title: "تعذّر الجواب الآن", text: "حدث خلل عندنا، وليس في سؤالك.", again: true },
  off: { title: "«اسأل أثر» متوقف الآن", text: "أوقفناه مؤقتًا، وسيعود إن شاء الله.", again: true },
  minute: { title: "مهلًا قليلًا", text: "سألت عدة أسئلة في دقيقة واحدة. انتظر لحظات ثم أعد المحاولة.", again: true },
  guests: { title: "بلغت حدّ اليوم", text: "سجّل الدخول لتكون لك أسئلتك الخاصة، أو عد غدًا إن شاء الله.", again: false },
  full: { title: "بلغت الأسئلة حدّها الآن", text: "انتظر دقيقة ثم أعد السؤال. فإن بقي الحدّ، تتجدد الأسئلة غدًا إن شاء الله.", again: true },
  trial: { title: "«اسأل أثر» غير متاح الآن", text: "سيعود قريبًا إن شاء الله.", again: false },
  "sign-in": { title: "سجّل الدخول من جديد", text: "انتهت صلاحية دخولك. سجّل الدخول من الإعدادات ثم اسأل.", again: true },
  "too-long": { title: "السؤال طويل", text: "اختصر سؤالك قليلًا ثم أرسله.", again: false },
  "not-understood": { title: "لم يصل السؤال", text: "أعد كتابة سؤالك ثم أرسله.", again: true },
};

/** The server says something every 10 seconds, even while it only thinks: a longer silence is a connection that died. */
const SILENCE = 35_000;

type Heard = { signal?: AbortSignal; on: (line: Line) => void; fetcher?: typeof fetch };
export const askAthar = (messages: Said[], { beside, ...heard }: Heard & { beside?: Beside }): Promise<void> => send({ messages, phone: { ...HERE, ...beside } }, heard);
/** A message that came to them, to be read whole: what sort of text it is, and where each of its statements stands. It goes alone, with what the phone found in it. */
export const askReview = (text: string, known: Known[], heard: Heard): Promise<void> => send({ review: { text, known } }, heard);
/** The words in a picture (a JPEG, in base 64), as they are written in it. The picture goes alone: no talk goes with it. */
export async function askToRead(data: string, options: Omit<Heard, "on"> = {}): Promise<{ text: string; unsure: boolean }> {
  let read: { text: string; unsure: boolean } | null = null;
  await send({ picture: { type: "image/jpeg", data } }, { ...options, on: (line) => { if (line.type === "written") read = { text: line.text, unsure: line.unsure }; } });
  if (!read) throw new AskError("failed");
  return read;
}

/** The words that were said, written down. The sound goes alone, and is not kept. */
export async function askToHear(sound: { type: string; data: string }, options: Omit<Heard, "on"> = {}): Promise<string> {
  let said: string | null = null;
  await send({ sound }, { ...options, on: (line) => { if (line.type === "heard") said = line.text; } });
  if (said === null) throw new AskError("failed");
  return said;
}

async function send(body: unknown, options: Heard): Promise<void> {
  const { signal, on, fetcher = fetch } = options;
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new AskError("offline");
  const session = await getSession().catch(() => null), line = new AbortController();
  const hang = () => line.abort();
  if (signal?.aborted) hang();
  signal?.addEventListener("abort", hang, { once: true });
  const heard = <T,>(next: Promise<T>): Promise<T> => new Promise((ok, no) => {
    const dead = setTimeout(() => { no(new AskError("broken")); hang(); }, SILENCE);
    next.then(ok, no).finally(() => clearTimeout(dead));
  });
  let res: Response;
  try {
    res = await heard(fetcher(URL_, {
      method: "POST", cache: "no-store", signal: line.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ANON}`, ...(ANON ? { apikey: ANON } : {}) },
      body: JSON.stringify(body),
    }));
  } catch (e) {
    if (signal?.aborted || e instanceof AskError) throw e;
    // The phone says it is connected, and still nothing answered: that is not the same as no internet.
    throw new AskError("unreached");
  }
  if (!res.ok || !res.body) {
    const code = await res.json().then((j: { code?: string }) => j?.code, () => undefined);
    // No such door on the server: Athar is not open yet.
    throw new AskError(code && code in TROUBLE ? code as AskTrouble : res.status === 404 ? "trial" : "failed");
  }
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let rest = "", ended = false;
  const take = (line: string) => {
    if (!line.trim()) return;
    let said: Line;
    try { said = JSON.parse(line) as Line; } catch { return; }
    if (said.type === "error") throw new AskError(said.code);
    if (said.type === "done") ended = true;
    on(said);
  };
  for (;;) {
    let step: ReadableStreamReadResult<Uint8Array>;
    try { step = await heard(reader.read()); } catch (e) { if (signal?.aborted) throw e; throw new AskError("broken"); }
    if (step.value) rest += decoder.decode(step.value, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const l of lines) take(l);
    if (step.done) break;
  }
  take(rest);
  if (!ended) throw new AskError("broken");
}
