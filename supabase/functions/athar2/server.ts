/**
 * Athar's door to the app: who may ask, how much, and the answer sent line by
 * line as it is made. Everything a caller sends is read again here: only plain
 * words and the ids of texts pass, never a text that claims to be a source.
 */
import { answer, type Event, type Message } from "./engine.ts";
import { cost, type Model } from "./models.ts";
import { costOfHearing, type Ears, likelyHearing, readSound, secondsOf, SOUND_MOST } from "./hear.ts";
import { type Phone, readPhone } from "./phone.ts";
import { PICTURE_MOST, readPicture, readSent } from "./picture.ts";
import { Refused, type Speaker } from "./providers.ts";
import type { Desk } from "./tools.ts";
import { PIECES, type Piece, STANDS } from "./weigh.ts";

export type Room = "ok" | "minute" | "person" | "guests" | "everyone";
export type Env = {
  /** The switch: Athar is off for everyone while this is true. */
  off?: boolean;
  speak: Speaker | null; model: Model; reader: Model;
  /** Writes a spoken question down, for the phones that can't. */
  hear?: Ears | null;
  /** The library, opened once and kept for the next question. */
  desk: () => Promise<Desk>;
  /** Who is asking: a signed-in person's id, null for a guest, undefined when the sign-in is not valid. */
  who: (bearer: string) => Promise<string | null | undefined>;
  /** Whether this person may ask: everyone, unless it was narrowed to some (ATHAR2_ONLY). */
  welcome: (id: string | null) => boolean;
  /** `counts`: false for what is only a part of asking, such as hearing the question. It takes from the money, not from the day's questions. */
  reserve: (id: string | null, microUsd: number, counts: boolean) => Promise<Room>;
  settle: (id: string | null, reserved: number, spent: number) => Promise<void>;
  /** Guests by the address they come from, so that one of them can't use up what is for all. */
  addresses?: Addresses;
  origins: ReadonlySet<string>;
};
/**
 * A guest has no name: one who asks without end is slowed by their address. It
 * is held in the memory of the running server for a day at most, and is written
 * nowhere. Many phones may share one address, so there is room for them.
 */
export class Addresses {
  private readonly asked = new Map<string, number[]>();
  constructor(private readonly now: () => number = Date.now, private readonly most = { minute: 12, day: 120, addresses: 5_000 }) {}
  room(address: string): Room {
    const now = this.now(), times = (this.asked.get(address) ?? []).filter((t) => now - t < 86_400_000);
    if (times.filter((t) => now - t < 60_000).length >= this.most.minute) return "minute";
    if (times.length >= this.most.day) return "guests";
    this.asked.delete(address);
    this.asked.set(address, [...times, now]);
    if (this.asked.size > this.most.addresses) this.asked.delete(this.asked.keys().next().value!);
    return "ok";
  }
}
export type Line =
  | Event
  | { type: "still" }
  /** The words of a picture, as they are written in it. */
  | { type: "written"; text: string; unsure: boolean }
  /** What was said, as it was said. */
  | { type: "heard"; text: string }
  | { type: "done"; first: number | null; ms: number; weighed: number; turnedBack: number; care: boolean; needs: boolean; next?: string[] }
  | { type: "error"; code: ErrorCode };
export type ErrorCode = "off" | "trial" | "sign-in" | "minute" | "person" | "guests" | "everyone" | "too-long" | "not-understood" | "failed";

const STATUS: Record<ErrorCode, number> = { off: 503, trial: 403, "sign-in": 401, minute: 429, person: 429, guests: 429, everyone: 429, "too-long": 413, "not-understood": 400, failed: 503 };
export const MOST = { body: 60_000, messages: 16, words: 1_500, pieces: 14, text: 900, ids: 10, did: 6 };

export function corsHeaders(req: Request, origins: ReadonlySet<string>): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  return { "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST,OPTIONS", Vary: "Origin", ...(origins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}) };
}

const words = (v: unknown, most: number): string | null => (typeof v === "string" && v.trim() ? v.replace(/[^\P{C}\n\t]/gu, " ").trim().slice(0, most) : null);
const ID = /^(?:\d{1,3}(?::\d{1,3}(?:-\d{1,3})?)?|[a-z]{2,10}:[\w/]{1,16}|sh:\d{1,7}\/\d{1,7})$/;
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, MOST.ids) : []);

/** An earlier piece as the app sends it back: its words, and the ids of its texts. The texts are opened again here. */
function readPiece(v: unknown): Piece | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  if (!(PIECES as readonly unknown[]).includes(p.type)) return null;
  const piece: Piece = { type: String(p.type) }, text = words(p.text, MOST.text), title = words(p.title, 160);
  if (text) piece.text = text;
  if (title) piece.title = title;
  if (typeof p.id === "string" && ID.test(p.id)) piece.id = p.id;
  if (piece.type === "verdict") { const said = words(p.said, 600); if (said) piece.said = said; if (typeof p.stands === "string" && Object.hasOwn(STANDS, p.stands)) piece.stands = p.stands; if (typeof p.alt === "string" && ID.test(p.alt)) piece.alt = p.alt; }
  if (p.from !== undefined) piece.from = ids(p.from);
  if (Array.isArray(p.rows)) piece.rows = p.rows.slice(0, 8).flatMap((r) => { const row = (r ?? {}) as Record<string, unknown>, who = words(row.who, 80), said = words(row.text, MOST.text); return who && said ? [{ who, text: said, from: ids(row.from) }] : []; });
  return piece.text || piece.id || piece.rows?.length ? piece : null;
}

export type Asked = { messages: Message[]; country?: string; phone: Phone };
export function readAsk(value: unknown): Asked | "not-understood" | "too-long" {
  const v = (value ?? {}) as Record<string, unknown>;
  if (typeof value !== "object" || !Array.isArray(v.messages) || !v.messages.length) return "not-understood";
  const messages: Message[] = [];
  for (const m of v.messages.slice(-MOST.messages) as Array<Record<string, unknown> | null>) {
    if (m?.role === "user") {
      if (typeof m.text === "string" && m.text.length > MOST.words * 2) return "too-long";
      const text = words(m.text, MOST.words);
      if (text) messages.push({ role: "user", text });
    } else if (m?.role === "athar" && Array.isArray(m.pieces)) {
      const pieces = m.pieces.slice(0, MOST.pieces).map(readPiece).filter((p): p is Piece => p !== null);
      const did = (Array.isArray(m.did) ? m.did : []).flatMap((d) => words(d, 200) ?? []).slice(0, MOST.did);
      if ((pieces.length || did.length) && messages.length) messages.push({ role: "athar", pieces, ...(did.length ? { did } : {}) });
    }
  }
  if (messages.at(-1)?.role !== "user") return "not-understood";
  return { messages, phone: readPhone(v.phone), ...(typeof v.country === "string" && /^[A-Z]{2}$/.test(v.country) ? { country: v.country } : {}) };
}

/** What reading one picture may cost at most. */
export const likelyPicture = (model: Model): number => Math.ceil(cost(model, { fresh: 6_000, cached: 0, written: 0, out: 3_000 }) * 1e6);
/** What an answer may cost at most in the usual case: taken before it begins, and put right after it ends. */
export const likely = (model: Model, reader: Model): number => Math.ceil((cost(model, { fresh: 24_000, cached: 60_000, written: 0, out: 5_000 }) + cost(reader, { fresh: 14_000, cached: 6_000, written: 0, out: 2_500 })) * 1e6);

const country = (code: string | undefined): string | undefined => { try { return code ? new Intl.DisplayNames(["ar"], { type: "region" }).of(code) : undefined; } catch { return undefined; } };

export async function handle(req: Request, env: Env): Promise<Response> {
  const headers = corsHeaders(req, env.origins);
  const no = (code: ErrorCode) => new Response(JSON.stringify({ type: "error", code }), { status: STATUS[code], headers: { ...headers, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return no("not-understood");
  if (env.off || !env.speak) return no("off");
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!bearer) return no("sign-in");

  // A picture, or a sound, is heavier than any talk, and comes alone.
  if (Number(req.headers.get("content-length") ?? 0) > PICTURE_MOST + 500) return no("too-long");
  let asked: ReturnType<typeof readAsk> = "not-understood", picture: ReturnType<typeof readSent> = null, sound: ReturnType<typeof readSound> = null;
  try {
    const raw = await req.text();
    if (raw.length > PICTURE_MOST + 500) return no("too-long");
    if (raw.startsWith('{"picture":')) picture = readSent((JSON.parse(raw) as { picture?: unknown }).picture);
    else if (raw.startsWith('{"sound":')) { if (raw.length > SOUND_MOST + 500) return no("too-long"); if (!env.hear) return no("off"); sound = readSound((JSON.parse(raw) as { sound?: unknown }).sound); }
    else { if (raw.length > MOST.body) return no("too-long"); asked = readAsk(JSON.parse(raw)); }
  } catch { return no("not-understood"); }
  if (!picture && !sound && typeof asked === "string") return no(asked);

  let person: string | null | undefined;
  try { person = await env.who(bearer); } catch { return no("failed"); }
  if (person === undefined) return no("sign-in");
  const id = person;
  if (!env.welcome(id)) return no("trial");
  const address = id === null ? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() : undefined, pace = address ? env.addresses?.room(address) ?? "ok" : "ok";
  if (pace !== "ok") return no(pace);
  const taken = sound ? likelyHearing(sound) : picture ? likelyPicture(env.model) : likely(env.model, env.reader);
  let room: Room;
  try { room = await env.reserve(id, taken, !sound); } catch { return no("failed"); }
  if (room !== "ok") return no(room);

  const speak = env.speak, gone = new AbortController();
  const encoder = new TextEncoder();
  let spent = 0;
  // Counted as it goes: an answer that breaks off has still cost something.
  const counted: Speaker = async (model, ask, heard) => { const out = await speak(model, ask, heard); spent += cost(model, out.usage); return out; };
  const stream = new ReadableStream<Uint8Array>({
    async start(out) {
      const send = (line: Line) => { try { out.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)); } catch { /* the person has left */ } };
      const pulse = setInterval(() => send({ type: "still" }), 10_000);
      try {
        if (sound) {
          spent += costOfHearing(secondsOf(sound));
          const said = await env.hear!(sound, gone.signal);
          if (said.seconds) spent = costOfHearing(said.seconds);
          send({ type: "heard", text: said.text }); send({ type: "done", first: null, ms: 0, weighed: 0, turnedBack: 0, care: false, needs: false });
          return;
        }
        if (picture || typeof asked === "string") {
          const read = picture ? await readPicture(picture, { model: env.model, speak: counted, signal: gone.signal }) : null;
          if (!read) send({ type: "error", code: "failed" });
          else { send({ type: "written", ...read }); send({ type: "done", first: null, ms: 0, weighed: 0, turnedBack: 0, care: false, needs: false }); }
          return;
        }
        const { messages } = asked, where = country(asked.country), desk = await env.desk();
        const made = await answer(messages, { model: env.model, reader: env.reader, speak: counted, desk: { ...desk, today: new Date() }, country: where, phone: asked.phone, signal: gone.signal, on: send });
        send({ type: "done", first: made.first, ms: made.ms, weighed: made.pieces.reduce((n, p) => n + p.marks.length, 0), turnedBack: made.refused.length, care: made.care, needs: made.needs.length > 0, ...(made.next.length ? { next: made.next } : {}) });
      } catch (e) {
        // What went wrong is for the server's own log, without the question.
        if (!gone.signal.aborted) console.error("athar2:", e instanceof Refused ? `the model's company answered ${e.status}` : (e as Error)?.name ?? "error");
        send({ type: "error", code: "failed" });
      } finally {
        clearInterval(pulse);
        await env.settle(id, taken, Math.round(spent * 1e6)).catch(() => undefined);
        try { out.close(); } catch { /* closed already */ }
      }
    },
    cancel() { gone.abort(); },
  });
  return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
