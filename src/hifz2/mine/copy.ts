/**
 * A copy of one's voice, to be kept wherever the person likes, and given back to Athar on another phone. It is an
 * ordinary ZIP file: each page in it is a sound file that opens by itself, on any computer and long after Athar.
 */
import type { QuranSounds } from "../ear/quran";
import { pageOfWord, surahName } from "../words";
import { arrange, stays, type Take } from "./best";
import { fromOgg, toOgg } from "./ogg";
import type { Packed } from "./pack";
import { change, getSound, getTakes } from "./store";

/** So much sound goes into one file (bytes): a phone hands no more than this over in one go. */
export const PART = 24_000_000;
const LIST = "athar.json";

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = TABLE[(c ^ x) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

type Entry = { name: string; bytes: Uint8Array };

/** Files side by side in one, as they are. */
export function zip(files: Entry[]): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const list: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  for (const { name, bytes } of files) {
    const n = new TextEncoder().encode(name);
    const sum = crc(bytes);
    const head = new Uint8Array(30 + n.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    // The name is in UTF-8.
    h.setUint16(6, 0x800, true);
    h.setUint16(12, 0x21, true);
    h.setUint32(14, sum, true);
    h.setUint32(18, bytes.length, true);
    h.setUint32(22, bytes.length, true);
    h.setUint16(26, n.length, true);
    head.set(n, 30);
    const row = new Uint8Array(46 + n.length);
    const r = new DataView(row.buffer);
    r.setUint32(0, 0x02014b50, true);
    r.setUint16(4, 20, true);
    r.setUint16(6, 20, true);
    r.setUint16(8, 0x800, true);
    r.setUint16(14, 0x21, true);
    r.setUint32(16, sum, true);
    r.setUint32(20, bytes.length, true);
    r.setUint32(24, bytes.length, true);
    r.setUint16(28, n.length, true);
    r.setUint32(42, at, true);
    row.set(n, 46);
    parts.push(head, bytes as Uint8Array<ArrayBuffer>);
    list.push(row);
    at += head.length + bytes.length;
  }
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, list.reduce((n, x) => n + x.length, 0), true);
  e.setUint32(16, at, true);
  return new Blob([...parts, ...list, end], { type: "application/zip" });
}

/** The files of a ZIP that holds them as they are; null when it is none, or another kind. */
export function unzip(b: Uint8Array): Map<string, Uint8Array> | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return null;
  const out = new Map<string, Uint8Array>();
  let at = v.getUint32(end + 16, true);
  for (let i = 0; i < v.getUint16(end + 10, true); i++) {
    if (at + 46 > b.length || v.getUint32(at, true) !== 0x02014b50 || v.getUint16(at + 10, true) !== 0) return null;
    const [size, name, extra, note, from] = [v.getUint32(at + 20, true), v.getUint16(at + 28, true), v.getUint16(at + 30, true), v.getUint16(at + 32, true), v.getUint32(at + 42, true)];
    if (from + 30 > b.length || v.getUint32(from, true) !== 0x04034b50) return null;
    const data = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
    if (data + size > b.length) return null;
    const bytes = b.subarray(data, data + size);
    if (crc(bytes) !== v.getUint32(at + 16, true)) return null;
    out.set(new TextDecoder().decode(b.subarray(at + 46, at + 46 + name)), bytes);
    at += 46 + name + extra + note;
  }
  return out;
}

type Written = Omit<Take, "id" | "word" | "start" | "shape"> & { word: number[]; start: number[]; shape: number[]; file: string; rate: number; coder: Packed["coder"] };

/** How many files a copy will be. */
export const partsOf = (takes: Array<Pick<Take, "size">>): number => {
  let n = 0;
  let size = PART;
  for (const t of takes) {
    if (size + t.size > PART && size > 0) {
      n++;
      size = 0;
    }
    size += t.size;
  }
  return n;
};

const README = "هذه نسخة من «مصحفي بصوتي» في تطبيق أثر.\r\nكل ملف منها صفحة من المصحف أو جزء منها، يفتح وحده في أي مشغّل للصوت.\r\nولتعود إلى أثر في هاتف آخر: افتح «مصحفي بصوتي»، ثم «استعد نسخة»، واختر هذا الملف كما هو.\r\n";

/** The copy's files, one after the other, so that only one is in memory at a time. */
export async function* makeCopy(q: QuranSounds): AsyncGenerator<File> {
  const takes = (await getTakes()).sort((a, b) => a.page - b.page || a.from - b.from);
  const of = partsOf(takes);
  const day = new Date().toISOString().slice(0, 10);
  let files: Entry[] = [];
  let list: Written[] = [];
  let size = 0;
  let n = 0;
  const close = () => {
    n++;
    const all: Entry[] = [{ name: LIST, bytes: new TextEncoder().encode(JSON.stringify({ kind: "athar-voice", version: 1, takes: list })) }, { name: "اقرأني.txt", bytes: new TextEncoder().encode(README) }, ...files];
    files = [];
    list = [];
    size = 0;
    return new File([zip(all)], `athar-mushafi-${day}${of > 1 ? `-${n}-${of}` : ""}.zip`, { type: "application/zip" });
  };
  for (const t of takes) {
    if (size > 0 && size + t.size > PART) yield close();
    const sound = await getSound(t.id);
    if (!sound) continue;
    const { id, word, start, shape, ...rest } = t;
    const [s, a] = q.ref(t.from);
    const [, z] = q.ref(t.to - 1);
    const file = `${String(t.page).padStart(3, "0")} ${surahName(s)} ${a}-${z} (${id}).${sound.coder === "opus" ? "ogg" : "adpcm"}`;
    files.push({ name: file, bytes: sound.coder === "opus" ? toOgg(sound, `${surahName(s)} ${a}-${z}`) : sound.bytes });
    list.push({ ...rest, word: [...word], start: [...start], shape: [...shape], file, rate: sound.rate, coder: sound.coder });
    size += t.size;
  }
  if (files.length) yield close();
}

const whole = (x: unknown, least: number, most: number): x is number => Number.isInteger(x) && (x as number) >= least && (x as number) <= most;

/** A piece as a copy tells of it, looked at closely: whoever made the file, nothing that is not a piece of the mushaf comes in. */
function readTake(q: QuranSounds, pages: Int32Array, x: Partial<Written>, frames: number, size: number): Omit<Take, "id"> | null {
  const { page, from, to, at, word, start, dear, clear, helps, vague, shape, sheikh } = x;
  if (!whole(page, 1, 604) || !whole(from, 0, q.words - 1) || !whole(to, from + 1, q.words)) return null;
  if (!q.opensAyah(from) || !q.endsAyah(to - 1) || pageOfWord(pages, from) !== page || pageOfWord(pages, to - 1) !== page) return null;
  if (!Array.isArray(word) || !Array.isArray(start) || word.length !== start.length || !word.length || word.length > 20_000) return null;
  // The basmala stands after the Quran's own words.
  if (!word.every((w) => whole(w, from, to - 1) || whole(w, q.words, q.words + 8)) || !start.every((f, i) => whole(f, i ? start[i - 1]! : 0, frames))) return null;
  const ayahs = q.ayahOf(to - 1) + 1 - q.ayahOf(from);
  return {
    page,
    from,
    to,
    at: whole(at, 1, 9e12) ? at : 1,
    frames,
    size,
    word: Int32Array.from(word),
    start: Int32Array.from(start),
    dear: Array.from({ length: ayahs }, (_, i) => (typeof dear?.[i] === "number" && dear[i]! >= 0 ? dear[i]! : 0)),
    clear: whole(clear, 0, 120) ? clear : 20,
    helps: whole(helps, 0, 999) ? helps : 0,
    vague: Array.isArray(vague) ? vague.filter((w) => whole(w, from, to - 1)).slice(0, 500) : [],
    shape: Uint8Array.from((Array.isArray(shape) ? shape : []).slice(0, 48)),
    ...(x.chosen === true ? { chosen: true as const } : {}),
    ...(sheikh && typeof sheikh.name === "string" && whole(sheikh.at, 1, 9e12) ? { sheikh: { name: sheikh.name.slice(0, 60), at: sheikh.at } } : {}),
  };
}

/** A copy comes back: what is better than what is here, or missing, is taken in. How many pages it brought; null when it is no copy of Athar's. */
export async function takeCopy(q: QuranSounds, pages: Int32Array, file: Blob): Promise<number | null> {
  const files = unzip(new Uint8Array(await file.arrayBuffer()));
  const raw = files?.get(LIST);
  if (!files || !raw) return null;
  let list: Array<Partial<Written>>;
  try {
    const told = JSON.parse(new TextDecoder().decode(raw)) as { kind?: unknown; takes?: unknown };
    if (told.kind !== "athar-voice" || !Array.isArray(told.takes)) return null;
    list = told.takes as Array<Partial<Written>>;
  } catch {
    return null;
  }
  const had = await getTakes();
  const came = new Map<number, Array<{ take: Omit<Take, "id">; sound: Packed }>>();
  for (const x of list) {
    const bytes = typeof x.file === "string" ? files.get(x.file) : undefined;
    if (!bytes) continue;
    const size = 3 + Math.round((x.rate === 48_000 ? 48_000 : 16_000) / 100);
    const sound: Packed | null = x.coder === "adpcm" ? { coder: "adpcm", rate: x.rate === 48_000 ? 48_000 : 16_000, bytes: bytes.slice(), ends: Uint32Array.from({ length: Math.floor(bytes.length / size) }, (_, i) => (i + 1) * size) } : fromOgg(bytes);
    const take = sound && readTake(q, pages, x, sound.ends.length, sound.bytes.length);
    if (!take || had.some((t) => t.at === take.at && t.from === take.from && t.to === take.to)) continue;
    came.set(take.page, [...(came.get(take.page) ?? []), { take, sound }]);
  }
  let brought = 0;
  for (const [page, some] of came) {
    const mine = had.filter((t) => t.page === page);
    const all = [...mine, ...some.map(({ take }, i): Take => ({ ...take, id: -1 - i }))];
    const used = new Set(arrange(q, pages[page - 1]!, pages[page]!, all).map((p) => p.take.id));
    const come = some.filter((_, i) => used.has(-1 - i));
    if (!come.length) continue;
    await change(come, mine.filter((t) => !used.has(t.id) && !stays(t)).map((t) => t.id));
    brought++;
  }
  return brought;
}
