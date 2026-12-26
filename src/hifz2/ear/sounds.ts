/**
 * The 42 sounds the listener's model tells apart. Class 0 is "nothing new", so a
 * sound's class is its place in NAMES.
 *
 * Everything in this folder is the listener of «الحفظ والتسميع», the twin of the
 * Java one the Android app runs (android/app/src/main/java/org/athark/ear). The two
 * are held to the same recorded inputs and answers (tests/hifz2Ear.test.ts): change
 * a rule in one, and change it in the other.
 */
export const CLASSES = 43;

/** The model's own order, one character each. */
export const NAMES = [
  "", "ء", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ك", "ل", "م", "ن", "ه", "و", "ي",
  "ا", "ۦ", "ۥ", "َ", "ُ", "ِ", "۪", "ـ", "ٲ", "ڇ", "ں", "۾", "ۜ", "ؙ",
] as const;

export const LETTER = 0;
export const VOWEL = 1;
export const LONG = 2;
export const MARK = 3;

export function soundOf(c: string): number {
  const i = (NAMES as readonly string[]).indexOf(c, 1);
  if (i < 1) throw new Error(`not a sound: ${c}`);
  return i;
}

const KIND = new Uint8Array(CLASSES);
for (const c of ["َ", "ُ", "ِ"]) KIND[soundOf(c)] = VOWEL;
for (const c of ["ا", "ۦ", "ۥ"]) KIND[soundOf(c)] = LONG;
for (const c of ["ڇ", "ـ", "ٲ", "ؙ", "۪", "ۜ"]) KIND[soundOf(c)] = MARK;

/** Sounds a hurried reciter may swallow: vowels, lengths, and the marks of tajweed. */
export const SOFT = new Uint8Array(CLASSES);
for (const c of ["َ", "ُ", "ِ", "ا", "ۦ", "ۥ", "ڇ", "ـ", "ٲ", "ؙ", "۪", "ۜ", "ں", "۾"]) SOFT[soundOf(c)] = 1;

/** The two nasal letters that stand for a hidden or turned noon, and the echo of qalqalah. */
export const HIDDEN_NOON = soundOf("ں");
export const TURNED_NOON = soundOf("۾");
export const ECHO = soundOf("ڇ");

export const kind = (c: number): number => KIND[c]!;

/** A letter that carries meaning, not one of the hidden noons. */
export const letter = (c: number): boolean => c > 0 && KIND[c] === LETTER && c !== HIDDEN_NOON && c !== TURNED_NOON;

export function line(s: Uint8Array, from: number, n: number): string {
  let out = "";
  for (let i = 0; i < n; i++) out += NAMES[s[from + i]!];
  return out;
}

/** The likeliest class of the frame that starts at `at`. */
export function top(lp: Float32Array, at: number): number {
  let m = 0;
  for (let c = 1; c < CLASSES; c++) if (lp[at + c]! > lp[at + m]!) m = c;
  return m;
}
