/**
 * A teacher's phrase, begun and ended where his voice begins and ends. The recording is timed
 * word by word, but a word after a silence is given that silence too, and in his teaching
 * recitation there are four or five seconds of it. So the sound itself is looked at.
 */

/** How loud each hundredth of a second is (decibels), and from where on it is a voice. */
export type Loud = { db: Float32Array; voice: number };
const STEP = 0.01;

export function loudOf(sound: Float32Array, rate: number): Loud {
  const w = Math.round(rate * STEP);
  const db = new Float32Array(Math.floor(sound.length / w));
  for (let i = 0; i < db.length; i++) {
    let e = 0;
    for (let k = 0; k < w; k++) e += sound[i * w + k]! ** 2;
    db[i] = 10 * Math.log10(e / w + 1e-10);
  }
  const sorted = Float32Array.from(db).sort();
  const at = (p: number) => sorted[Math.floor(p * (sorted.length - 1))] ?? -100;
  return { db, voice: Math.max(at(0.92) - 26, Math.min(at(0.05) + 9, at(0.92) - 12)) };
}

/** How loud a phrase is brought (decibels, on the whole), and how loud its loudest moment may become: above 1 a phone cuts it off, and it crackles. */
const LEVEL = -17;
const TOP = 0.95;

/** By how much the sound is multiplied, so that every teacher and every ayah is about as loud. */
export function gainOf(sound: Float32Array, { db, voice }: Loud): number {
  let sum = 0;
  let n = 0;
  for (const v of db) {
    if (v < voice) continue;
    sum += 10 ** (v / 10);
    n++;
  }
  let peak = 0;
  for (let i = 0; i < sound.length; i++) peak = Math.max(peak, Math.abs(sound[i]!));
  const mean = 10 * Math.log10(sum / Math.max(1, n) + 1e-10);
  return Math.min(2.5, TOP / Math.max(peak, 0.01), Math.max(0.5, 10 ** ((LEVEL - mean) / 20)));
}

/** Seconds [from, to) of the recording to be played one after the other. */
export type Cut = Array<[number, number]>;

/** A letter begins softly, and a voice dies away: so much is left around it (seconds). */
const BEFORE = 0.05;
const AFTER = 0.12;
/** A silence longer than this inside a phrase is made this long. */
const BREATH = 0.45;

/** A silence as long as this is the one he left for the student (seconds). */
const HIS_SILENCE = 0.8;
/** Between two sounds of one word there may be so little voice, for so long (hundredths). */
const DIP = 8;

/** The first silence of at least `least` hundredths in [a, b), or null. */
function silence({ db, voice }: Loud, a: number, b: number, least: number): [number, number] | null {
  for (let i = a; i < b; i++) {
    if (db[i]! >= voice) continue;
    let j = i;
    while (j < b && db[j]! < voice) j++;
    if (j - i >= least) return [i, j];
    i = j;
  }
  return null;
}

/** When the first silence that he left for the student begins, between these moments (seconds); null when there is none. */
export function hisSilence(loud: Loud, from: number, to: number): number | null {
  const frame = (t: number) => Math.min(loud.db.length, Math.max(0, Math.round(t / STEP)));
  const x = silence(loud, frame(from), frame(to), HIS_SILENCE / STEP);
  return x && x[0] * STEP;
}

/**
 * What is said between these moments (seconds), without the silences before, after and within.
 * `first` is when its first word ends, and `last` when its last one begins: his silence is in
 * the time of one of them, sometimes with the end of the phrase before it, or a breath after.
 * `most`: the timing of some reciters ends a word before their voice does. It is followed to
 * its end, up to where the next word begins. Null when there is no voice in it.
 */
export function cut(loud: Loud, from: number, to: number, first = to, last = from, most = to): Cut | null {
  const { db, voice } = loud;
  const frame = (t: number) => Math.min(db.length, Math.max(0, Math.round(t / STEP)));
  const long = HIS_SILENCE / STEP;
  const begins = frame(from);
  let a = begins;
  let b = frame(to);
  for (let i = b, dip = 0; i < frame(most) && dip < DIP; i++) {
    if (db[i]! < voice) dip++;
    else [b, dip] = [i + 1, 0];
  }
  // The voice that comes after his last silence before the first word…
  for (let x = silence(loud, a, frame(first), long); x && db.subarray(x[1], b).some((v) => v >= voice); x = silence(loud, a, frame(first), long)) a = x[1];
  while (a < b && db[a]! < voice) a++;
  if (a >= b) return null;
  // …up to the first one in the last.
  let word = Math.max(a, frame(last));
  while (word < b && db[word]! < voice) word++;
  b = silence(loud, word, b, long)?.[0] ?? b;
  while (b > a + 1 && db[b - 1]! < voice) b--;
  const out: Cut = [];
  // A phrase that begins in the middle of his flow begins at its word; after a silence, a moment before his voice.
  let start = a - begins > 4 ? Math.max(begins * STEP, a * STEP - BEFORE) : begins * STEP;
  for (let x = silence(loud, a, b, (BREATH + BEFORE + AFTER) / STEP); x; x = silence(loud, x[1], b, (BREATH + BEFORE + AFTER) / STEP)) {
    out.push([start, x[0] * STEP + AFTER]);
    start = x[1] * STEP - (BREATH - AFTER);
  }
  out.push([start, Math.min(db.length * STEP, b * STEP + AFTER)]);
  return out;
}

/**
 * The timing gives some long words as two, one after the other («انتقام», in al-Afasy's voice): one word again
 * when his voice goes on from the first to the second. With a silence between them he has said it twice.
 * And some words begin after they end: those begin where the one before them ended, or with the ayah (`began`, ms).
 * `at` is where a moment of the timing (ms) stands in the sound (seconds).
 */
export function wholeWords(words: Array<[number, number, number]>, loud: Loud, at: (ms: number) => number, began = 0): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (const [n, start, to] of words) {
    const before = out[out.length - 1];
    const from = start < to ? start : (before?.[2] ?? began);
    const here = Math.round(at(from) / STEP);
    if (before?.[0] === n && from - before[2] < 60 && !silence(loud, Math.max(0, here - 15), Math.min(loud.db.length, here + 15), DIP)) before[2] = to;
    else out.push([n, from, to]);
  }
  return out;
}

/** Of the words as they were said, with the times he went back: the run that says words `from` to `to`, by its first and last entry. The latest one is the one he was content with. */
export function runOf(words: Array<[number, number, number]>, from: number, to: number): [number, number] | null {
  for (let j = words.length - 1; j >= 0; j--) {
    if (words[j]![0] !== to) continue;
    let i = j;
    while (words[i]![0] > from && i > 0 && words[i - 1]![0] === words[i]![0] - 1) i--;
    if (words[i]![0] === from) return [i, j];
  }
  // He went back within it, or the timing has lost some of its words, and their time is in the next one's: all that lies between.
  let j = words.length - 1;
  while (j >= 0 && (words[j]![0] < from || words[j]![0] > to)) j--;
  let i = j;
  while (i > 0 && words[i - 1]![0] >= from && words[i - 1]![0] <= to) i--;
  return j < 0 ? null : [i, j];
}
