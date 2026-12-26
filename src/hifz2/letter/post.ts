/**
 * What goes to the sheikh and what comes back, inside a link: nothing of it is ever on a server. What stands after the
 * «#» of an address is not even sent to the website that opens it; it is read by the page itself, on the reader's phone.
 *
 * A letter: which words were recited, by whom and to whom, what Athar noticed, and when each word is heard in the
 * recording. An answer: what the sheikh marked, his words, and whether the recitation is accepted.
 */

/** What Athar noticed at a word, for the sheikh to look at: an alert, a word that was given, a pause, one not heard well. */
export const NOTICED = { alert: 1, opened: 2, pause: 3, vague: 4 } as const;
export type Noticed = (typeof NOTICED)[keyof typeof NOTICED];

/** What the sheikh says of a word: a slip of memory, one of tajweed, or that it is right, whatever Athar heard. */
export const SLIP = 1;
export const TAJWEED = 2;
export const RIGHT = 3;
export type Says = typeof SLIP | typeof TAJWEED | typeof RIGHT;

export type Letter = {
  /** Its number: when it was sent (ms). */
  id: number;
  /** Words [from, to), by their place in the Quran. */
  from: number;
  to: number;
  /** Who recited, and the sheikh. */
  name: string;
  sheikh: string;
  /** The recording is as it was recited; or, as it stands in their mushaf, without what was put right. */
  raw: boolean;
  noticed: Array<[word: number, what: Noticed]>;
  /** When each word is heard (seconds), or none when the letter would have been too long. */
  times: number[] | null;
};

export type SheikhMark = { word: number; says: Says; note?: string };
export type Answer = {
  id: number;
  from: number;
  to: number;
  sheikh: string;
  /** «مقبولة», or «يعيدها». */
  accepted: boolean;
  marks: SheikhMark[];
  note: string;
};

const VERSION = 1;
const WORDS = 77_433;
/** A name, a note on a word, the word at the end: so many letters at most. */
export const LONGEST = { name: 24, note: 80, last: 400 } as const;
/** Times are kept in steps of 40 ms. */
const STEP = 25;

class Writer {
  private readonly out: number[] = [];
  byte(x: number): void {
    this.out.push(x & 255);
  }
  /** Seven bits at a time: a small number is one byte. */
  number(x: number): void {
    let v = Math.max(0, Math.round(x));
    while (v > 127) {
      this.out.push((v % 128) | 128);
      v = Math.floor(v / 128);
    }
    this.out.push(v);
  }
  text(s: string, most: number): void {
    const b = new TextEncoder().encode([...s.trim()].slice(0, most).join(""));
    this.number(b.length);
    this.out.push(...b);
  }
  done(): string {
    const sum = check(this.out);
    this.out.push(sum & 255, sum >> 8);
    return btoa(String.fromCharCode(...this.out)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  }
}

/** A link that was cut on its way is known by it (CRC-16). */
function check(b: ArrayLike<number>): number {
  let c = 0xffff;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i]! << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

class Reader {
  private at = 0;
  private readonly b: Uint8Array;
  constructor(b: Uint8Array) {
    this.b = b;
  }
  byte(): number {
    if (this.at >= this.b.length) throw new Error("cut");
    return this.b[this.at++]!;
  }
  number(): number {
    let v = 0;
    let by = 1;
    for (let i = 0; i < 8; i++) {
      const x = this.byte();
      v += (x & 127) * by;
      if (x < 128) return v;
      by *= 128;
    }
    throw new Error("no number");
  }
  text(most: number): string {
    const n = this.number();
    if (n > most * 4 || this.at + n > this.b.length) throw new Error("no text");
    const s = new TextDecoder("utf-8", { fatal: true }).decode(this.b.subarray(this.at, this.at + n));
    this.at += n;
    // It is shown as it is: nothing that would turn or hide what stands around it.
    return s.replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, " ").trim().slice(0, most);
  }
  get left(): number {
    return this.b.length - this.at;
  }
}

const LETTER = 1;
const ANSWER = 2;

export function writeLetter(x: Letter): string {
  const w = new Writer();
  w.byte((VERSION << 4) | LETTER);
  w.number(x.id);
  w.number(x.from);
  w.number(x.to - x.from);
  w.text(x.name, LONGEST.name);
  w.text(x.sheikh, LONGEST.name);
  w.byte((x.raw ? 1 : 0) | (x.times ? 2 : 0));
  const noticed = x.noticed.filter(([word]) => word >= x.from && word < x.to).sort((a, b) => a[0] - b[0]);
  w.number(noticed.length);
  let before = x.from;
  for (const [word, what] of noticed) {
    w.number((word - before) * 4 + what - 1);
    before = word;
  }
  if (x.times) {
    let had = 0;
    for (const t of x.times) {
      const now = Math.max(had, Math.round(t * STEP));
      w.number(now - had);
      had = now;
    }
  }
  return w.done();
}

export function writeAnswer(x: Answer): string {
  const w = new Writer();
  w.byte((VERSION << 4) | ANSWER);
  w.number(x.id);
  w.number(x.from);
  w.number(x.to - x.from);
  w.text(x.sheikh, LONGEST.name);
  w.byte(x.accepted ? 1 : 0);
  const marks = [...x.marks].sort((a, b) => a.word - b.word);
  w.number(marks.length);
  let before = x.from;
  for (const m of marks) {
    w.number((m.word - before) * 8 + (m.note?.trim() ? 4 : 0) + m.says);
    if (m.note?.trim()) w.text(m.note, LONGEST.note);
    before = m.word;
  }
  w.text(x.note, LONGEST.last);
  return w.done();
}

/** What a link carries; null when it is not whole, or not ours. */
export function read(text: string): { letter: Letter } | { answer: Answer } | null {
  try {
    if (!/^[\w-]{8,20000}$/.test(text)) return null;
    const raw = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    const b = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    if (check(b.subarray(0, -2)) !== (b.at(-2)! | (b.at(-1)! << 8))) return null;
    const r = new Reader(b.subarray(0, -2));
    const kind = r.byte();
    if (kind >> 4 !== VERSION) return null;
    const id = r.number();
    const from = r.number();
    const to = from + r.number();
    if (to <= from || to > WORDS) return null;
    if ((kind & 15) === LETTER) {
      const name = r.text(LONGEST.name);
      const sheikh = r.text(LONGEST.name);
      const flags = r.byte();
      const noticed: Letter["noticed"] = [];
      let word = from;
      for (let n = r.number(); n > 0; n--) {
        const x = r.number();
        word += Math.floor(x / 4);
        if (word >= to) return null;
        noticed.push([word, ((x % 4) + 1) as Noticed]);
      }
      let times: number[] | null = null;
      if (flags & 2) {
        let had = 0;
        times = Array.from({ length: to - from }, () => (had += r.number()) / STEP);
      }
      return r.left ? null : { letter: { id, from, to, name, sheikh, raw: (flags & 1) === 1, noticed, times } };
    }
    if ((kind & 15) !== ANSWER) return null;
    const sheikh = r.text(LONGEST.name);
    const accepted = (r.byte() & 1) === 1;
    const marks: SheikhMark[] = [];
    let word = from;
    for (let n = r.number(); n > 0; n--) {
      const x = r.number();
      word += Math.floor(x / 8);
      const says = (x % 4) as Says;
      if (word >= to || !says) return null;
      const note = x % 8 >= 4 ? r.text(LONGEST.note) : "";
      marks.push({ word, says, ...(note ? { note } : {}) });
    }
    const note = r.text(LONGEST.last);
    return r.left ? null : { answer: { id, from, to, sheikh, accepted, marks, note } };
  } catch {
    return null;
  }
}

/** Where the sheikh's page is, and where an answer opens: the installed app takes the second for itself. */
export const SITE = "https://www.athark.org";
export const letterLink = (x: Letter): string => `${SITE}/ard/#${writeLetter(x)}`;
export const answerLink = (x: Answer): string => `${SITE}/radd/#${writeAnswer(x)}`;

/** The answer in what somebody pasted: the link alone, or the whole message around it. */
export function answerIn(text: string): Answer | null {
  for (const m of text.matchAll(/radd\/?(?:\?d=|#)([\w-]+)/g)) {
    const got = read(m[1]!);
    if (got && "answer" in got) return got.answer;
  }
  return null;
}

/** A message with a picture carries so many letters at most in the messengers; what is said around the link needs some. */
const ROOM = 760;
/** The letter's link, short enough to go under a recording: without the words' moments if need be. */
export function shortLink(x: Letter): string {
  const whole = letterLink(x);
  return whole.length <= ROOM ? whole : letterLink({ ...x, times: null });
}
