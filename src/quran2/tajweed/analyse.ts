/**
 * From a whole recitation to remarks on every word of every ayah.
 *
 * The audio is cut into pieces of at most 28 s at its quietest moments (the
 * model hears 30 s at a time); each piece is heard by the model; what was
 * heard is laid over the passage's expected script, piece after piece; each
 * ayah then gets the sounds that fell on it, and imam.ts judges it — where the
 * reciter stopped and started again, every rule, every word.
 */
import { boundaries, expected, listen, recited, soundGroups, TAFKHEEM, type AyahPieces, type Ref, type Tafkheem, type WordResult } from "./imam";
import type { Heard } from "./ctc";
import { distance } from "./levenshtein";
import { classesOf, framesBetween, scoreSounds, type Frames, type SoundScore } from "./gop";

export const RATE = 16000;
const MAX_PIECE = 28;
const MIN_PIECE = 10;

/** Where to cut the audio: the quietest 300 ms between 10 and 28 s after the last cut. */
export function cutPoints(audio: Float32Array): number[] {
  const frame = RATE / 50;
  const n = Math.floor(audio.length / frame);
  const energy = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) sum += audio[i]! * audio[i]!;
    energy[f] = sum / frame;
  }
  const cuts = [0];
  let start = 0;
  while ((audio.length - start) / RATE > MAX_PIECE) {
    const lo = start / frame + MIN_PIECE * 50;
    const hi = Math.min(n - 15, start / frame + MAX_PIECE * 50);
    let best = hi;
    let bestE = Infinity;
    for (let f = lo; f + 15 <= hi; f++) {
      let e = 0;
      for (let k = 0; k < 15; k++) e += energy[f + k]!;
      if (e < bestE) {
        bestE = e;
        best = f + 7;
      }
    }
    start = best * frame;
    cuts.push(start);
  }
  cuts.push(audio.length);
  return cuts;
}

/** Heard symbols with absolute times (s from the start of the recitation). */
/** A piece heard: its script and times, and (for the confirmation, gop.ts) the model's frames. */
export type TimedHeard = Heard & { frames?: Frames };

/**
 * Lay the heard script over the expected one, the heard part used up in full
 * and the expected part only as far as it goes (the rest is for the next
 * piece): b[i] is the heard position at expected position i, from `from`.
 *
 * Gaps cost little once open (Gotoh's affine gaps), and leaving out whole
 * ayahs (from one ayah start to another, `starts`) costs least of all: an
 * ayah forgotten is taken for what it is, not forced onto the next one's
 * sounds when they share words.
 */
export function alignPiece(expectedAll: string, from: number, heard: string, starts: number[] = []): { to: number; b: number[] } {
  const room = Math.min(expectedAll.length - from, Math.round(heard.length * 1.6) + 120);
  const exp = expectedAll.slice(from, from + room);
  const n = exp.length;
  const m = heard.length;
  // Costs in tenths, kept whole so the path can be traced back exactly.
  const SUB = 10;
  const DEL_OPEN = 15;
  const DEL_EXT = 2;
  const INS_OPEN = 15;
  const INS_EXT = 5;
  const SKIP_OPEN = 20;
  const SKIP_EXT = 1;
  const edge = new Uint8Array(n + 1);
  for (const st of starts) if (st - from >= 0 && st - from <= n) edge[st - from] = 1;
  edge[0] = 1;
  edge[n] = 1;
  const w = m + 1;
  const INF = 1e9;
  // M: ends with a pair; X: an expected sound left out; Y: a heard sound extra; Z: whole ayahs left out.
  const M = new Int32Array((n + 1) * w).fill(INF);
  const X = new Int32Array((n + 1) * w).fill(INF);
  const Y = new Int32Array((n + 1) * w).fill(INF);
  const Z = new Int32Array((n + 1) * w).fill(INF);
  M[0] = 0;
  // Leaving Z is allowed only at an ayah's edge.
  const best = (k: number, i: number) => Math.min(M[k]!, X[k]!, Y[k]!, edge[i] ? Z[k]! : INF);
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (!i && !j) continue;
      const k = i * w + j;
      if (i && j) {
        const d = (i - 1) * w + j - 1;
        M[k] = best(d, i - 1) + (exp.charCodeAt(i - 1) === heard.charCodeAt(j - 1) ? 0 : SUB);
      }
      if (i) {
        const up = (i - 1) * w + j;
        X[k] = Math.min(M[up]! + DEL_OPEN, X[up]! + DEL_EXT, Y[up]! + DEL_OPEN, edge[i - 1] ? Z[up]! + DEL_OPEN : INF);
        Z[k] = Math.min(Z[up]! + SKIP_EXT, edge[i - 1] ? Math.min(M[up]!, X[up]!, Y[up]!, i - 1 === 0 && j === 0 ? 0 : INF) + SKIP_OPEN : INF);
      }
      if (j) {
        const left = i * w + j - 1;
        Y[k] = Math.min(M[left]! + INS_OPEN, Y[left]! + INS_EXT, X[left]! + INS_OPEN, edge[i] ? Z[left]! + INS_OPEN : INF);
      }
    }
  }
  // The expected text read: wherever it ends best (what follows is not reached yet).
  let end = 0;
  for (let i = 1; i <= n; i++) if (best(i * w + m, i) < best(end * w + m, end)) end = i;
  const b = new Array<number>(end + 1).fill(Number.MAX_SAFE_INTEGER);
  let i = end;
  let j = m;
  const stateOf = (k: number, ii: number, v: number): 0 | 1 | 2 | 3 => (v === M[k] ? 0 : v === X[k] ? 1 : v === Y[k] ? 2 : edge[ii] && v === Z[k] ? 3 : 0);
  let state = stateOf(i * w + j, i, best(i * w + j, i));
  b[i] = j;
  while (i > 0 || j > 0) {
    const k = i * w + j;
    if (state === 0 && i && j) {
      const d = (i - 1) * w + j - 1;
      const prev = M[k]! - (exp.charCodeAt(i - 1) === heard.charCodeAt(j - 1) ? 0 : SUB);
      state = stateOf(d, i - 1, prev);
      i--;
      j--;
    } else if ((state === 1 || state === 3 || state === 0) && i && (state !== 0 || !j)) {
      const up = (i - 1) * w + j;
      if (state === 3) {
        if (Z[k] === Z[up]! + SKIP_EXT) state = 3;
        else state = stateOf(up, i - 1, Z[k]! - SKIP_OPEN) === 3 ? 0 : stateOf(up, i - 1, Z[k]! - SKIP_OPEN);
      } else {
        const v = X[k]!;
        state = v === X[up]! + DEL_EXT ? 1 : v === M[up]! + DEL_OPEN ? 0 : v === Y[up]! + DEL_OPEN ? 2 : 3;
      }
      i--;
    } else {
      const left = i * w + j - 1;
      const v = Y[k]!;
      state = v === Y[left]! + INS_EXT ? 2 : v === M[left]! + INS_OPEN ? 0 : v === X[left]! + INS_OPEN ? 1 : 3;
      j--;
    }
    b[i] = Math.min(b[i]!, j);
  }
  b[0] = 0;
  for (let k = 1; k <= end; k++) b[k] = Math.min(m, Math.max(b[k] === Number.MAX_SAFE_INTEGER ? b[k - 1]! : b[k]!, b[k - 1]!));
  return { to: from + end, b };
}

export type AyahHeard = { heard: string; probs: number[]; times: number[]; sifat: number[] };

/** Each ayah's share of what was heard, across the pieces of the recitation. */
export function splitByAyah(scripts: string[], pieces: TimedHeard[]): AyahHeard[] {
  const starts: number[] = [];
  let all = "";
  for (const s of scripts) {
    starts.push(all.length);
    all += s;
  }
  starts.push(all.length);
  const parts: AyahHeard[] = scripts.map(() => ({ heard: "", probs: [], times: [], sifat: [] }));
  const lastEnd: number[] = scripts.map(() => 0);
  let at = 0;
  for (const piece of pieces) {
    if (!piece.heard.length) continue;
    const { to, b } = alignPiece(all, at, piece.heard, starts);
    for (let k = 0; k < scripts.length; k++) {
      const s = Math.max(starts[k]!, at);
      const e = Math.min(starts[k + 1]!, to);
      if (e <= s) continue;
      const hs = b[s - at]!;
      const he = e === to ? piece.heard.length : b[e - at]!;
      if (he <= hs) continue;
      const part = parts[k]!;
      part.heard += piece.heard.slice(hs, he);
      part.probs.push(...piece.probs.slice(hs, he));
      part.times.push(...piece.times.slice(hs, he));
      part.sifat.push(...(piece.sifat ? piece.sifat.slice(hs, he) : new Array<number>(he - hs).fill(-1)));
      lastEnd[k] = piece.ends[he - 1]!;
    }
    at = to;
  }
  parts.forEach((p, k) => p.times.push(lastEnd[k]!));
  return parts;
}

/**
 * A word judged, with when it was said (s, from the start of the recitation), to hear it back,
 * and how alike the sounds heard for it are to the word (0 to 1): a word recited wrongly
 * still has sounds laid on it, so being "not skipped" does not mean it was said.
 */
export type JudgedWord = WordResult & { at: [number, number] | null; match: number };

/** A word counts as said from this likeness of its sounds on. */
export const SAID_MATCH = 0.6;

/** Whether the engine heard a word said: sounds were there for it, and close enough to the word. */
export function engineHeardWord(v: { skipped: boolean; match: number } | undefined): boolean {
  return Boolean(v && !v.skipped && v.match >= SAID_MATCH);
}

/** How alike the heard sounds are to the expected ones: 1 − edits / the longer length. */
export function soundMatch(want: string, got: string): number {
  if (!want.length) return 1;
  if (!got.length) return 0;
  return Math.max(0, 1 - distance(want, got) / Math.max(want.length, got.length));
}
export type AyahVerdict = { s: number; a: number; words: JudgedWord[]; heard: string };

function timed(ref: Ref, heard: string, times: number[], words: WordResult[]): JudgedWord[] {
  if (!heard.length) return words.map((w) => ({ ...w, at: null, match: 0 }));
  const b = boundaries(ref.phonemes, heard);
  return words.map((w, k) => {
    const [x, y] = ref.spans[k]!;
    const hs = b[x]!;
    const he = b[y]!;
    const match = soundMatch(ref.phonemes.slice(x, y), heard.slice(hs, Math.max(hs, he)).replace(/ /g, ""));
    if (he <= hs) return { ...w, at: null, match };
    return { ...w, at: [Math.max(0, times[hs]! - 0.08), times[Math.min(he, times.length - 1)]! + 0.12], match };
  });
}

/** Judge one ayah from what was heard of it. */
export function judgeAyah(s: number, a: number, pieces: AyahPieces, part: AyahHeard, tempo: number[]): AyahVerdict {
  if (!part.heard.length) {
    const ref = expected(pieces, 0, pieces.t.length);
    return { s, a, heard: "", words: timed(ref, "", [], listen(ref, "")) };
  }
  const ref = recited(pieces, part.heard);
  // The tafkhim heard on each heard sound group (where the model said it, and was sure).
  const sifat = part.sifat.some((x) => x >= 0)
    ? soundGroups(part.heard).map(([at, g]): [string, Tafkheem | null] => [g, (part.sifat[at] ?? -1) >= 0 ? TAFKHEEM[part.sifat[at]!]! : null])
    : null;
  const words = listen(ref, part.heard, { probs: part.probs, minProb: 0.3, minProbJali: 0.7, times: part.times, tempo, sifat });
  return { s, a, words: timed(ref, part.heard, part.times, words), heard: part.heard };
}

/** The whole recitation: pieces heard by the model → verdicts per ayah. */
export function judgeRecitation(ayahs: Array<{ s: number; a: number; pieces: AyahPieces }>, heardPieces: TimedHeard[]): AyahVerdict[] {
  const scripts = ayahs.map((x) => expected(x.pieces, 0, x.pieces.t.length).phonemes);
  const parts = splitByAyah(scripts, heardPieces);
  const tempo: number[] = [];
  const verdicts = ayahs.map((x, k) => judgeAyah(x.s, x.a, x.pieces, parts[k]!, tempo));
  const frames = heardPieces.flatMap((p) => (p.frames ? [p.frames] : []));
  if (frames.length) verdicts.forEach((v, k) => confirmWithSounds(v, ayahs[k]!.pieces, frames));
  return verdicts;
}

/*
 * The confirmation: a remark stands only if the right pronunciation does not fit what the
 * model heard (gop.ts). Measured on 257 recitations by non-Arabic speakers that people
 * judged (RetaSy's Quranic Audio Dataset: 110 correct, 147 not) and on professional
 * recitations (al-Minshawi, al-Husary), with words cut out and swapped in:
 *   - words of correct recitations taken for clear mistakes: 35% before, 11% after;
 *   - recitations judged correct with any clear mistake: 70% before, 28% after;
 *   - recitations judged wrong with a clear mistake found: 85% before, 65% after;
 *   - professional recitations: 1.8% of words before, none after;
 *   - every word cut out or swapped in is still caught (16 of 16).
 * (People's own labels there agree 77% of the time, so part of what remains is real.)
 */
/** A sound fits when the model gave it this much (log-probability at its best frame)… */
export const GOP_LP = -8;
/** …or it stood no more than this far below the likeliest other sound there. */
export const GOP_MARGIN = -2;

const LONG = "اۦۥ";
const NASAL = "ںنم۾";
const MARKS = "ڇؙ۪ۜ";
/** The sounds that make the word (letters, vowels, a long vowel's first beat), and the beats and marks of tajweed. */
function soundKinds(script: string): boolean[] {
  const out: boolean[] = [];
  let prev = "";
  for (const c of script) {
    if (c === " ") continue;
    const beat = c === prev && (LONG.includes(c) || NASAL.includes(c) || c === "ي" || c === "و");
    out.push(!(beat || MARKS.includes(c)));
    prev = c;
  }
  return out;
}

/** Remarks on letters and vowels need the word's sounds not to fit; on madd and ghunnah, their beats. */
const MADD_RULES = new Set(["NormalMaddRule", "MonfaselMaddRule", "MottaselMaddRule", "MottaselMaddPauseRule", "LazemMaddRule", "AaredMaddRule", "LeenMaddRule", "madd_added"]);
const BEAT_RULES = new Set([...MADD_RULES, "ghunnah", "idgham_ghunnah", "ikhfa", "iqlab", "idgham", "shadda", "qalqalah"]);
/** Rules that join a word to the next (they do not apply where the reciter stopped). */
const ACROSS_RULES = new Set(["idgham_ghunnah", "idgham"]);
/** A gap this long (s) between two words is a stop. */
const PAUSE = 0.25;

/** The longest run of frames in [from, to] where the model heard silence (the blank, all but sure). */
function silenceRun(f: Frames, from: number, to: number): number {
  const sure = Math.log(0.95);
  let run = 0;
  let best = 0;
  for (let t = Math.max(0, from); t <= Math.min(f.frames - 1, to); t++) {
    if (f.lp[t * f.classes]! > sure) best = Math.max(best, ++run);
    else run = 0;
  }
  return best;
}

export function confirmWithSounds(v: AyahVerdict, pieces: AyahPieces, frames: Frames[]): void {
  if (!v.heard) return;
  const times = v.words.flatMap((w) => (w.at ? [w.at[0], w.at[1]] : []));
  if (!times.length) return;
  const ref = recited(pieces, v.heard);
  const win = framesBetween(frames, Math.min(...times) - 0.5, Math.max(...times) + 0.5);
  if (!win) return;
  const scores = scoreSounds(win, classesOf(ref.phonemes));
  if (!scores) return;
  const kinds = soundKinds(ref.phonemes);
  // Character → sound (spaces are not sounds).
  const soundAt: number[] = [];
  let k = 0;
  for (const c of ref.phonemes) soundAt.push(c === " " ? -1 : k++);
  v.words.forEach((w, wi) => {
    const span = ref.spans[wi];
    if (!span) return;
    const core: SoundScore[] = [];
    const beats: SoundScore[] = [];
    for (let c = span[0]; c < span[1]; c++) {
      const i = soundAt[c]!;
      if (i < 0 || !scores[i]) continue;
      (kinds[i] ? core : beats).push(scores[i]!);
    }
    if (!core.length) return;
    const fails = (xs: SoundScore[]) => xs.some((x) => x.lp < GOP_LP && x.margin < GOP_MARGIN);
    const wordFails = fails(core);
    const beatsFail = fails(beats);
    // A stop at the word (silence before the next word's sounds): no merging into the next word applies.
    if (w.notes.some((n) => ACROSS_RULES.has(n.rule))) {
      const nextSpan = ref.spans[wi + 1];
      const from = Math.min(...[...core, ...beats].map((x) => x.frame));
      let to = Math.max(...[...core, ...beats].map((x) => x.frame));
      if (nextSpan) {
        const first = soundAt.slice(nextSpan[0], nextSpan[1]).find((i) => i >= 0 && scores[i]);
        if (first !== undefined) to = Math.max(to, scores[first]!.frame);
      }
      if (silenceRun(win, from, to) * win.step >= PAUSE) w.notes = w.notes.filter((n) => !ACROSS_RULES.has(n.rule));
    }
    if (!wordFails) {
      // The word was said as written: what the best guess made of it was noise.
      w.notes = w.notes.filter((n) => {
        if (n.rule === "tafkheem_or_taqeeq") return true;
        if (BEAT_RULES.has(n.rule)) return beatsFail;
        return false;
      });
      // A madd or ghunnah too short, when the word itself was right, is a point of tajweed.
      for (const n of w.notes) if (MADD_RULES.has(n.rule) && n.severity === "jali") n.severity = "khafi";
      w.match = Math.max(w.match, SAID_MATCH);
      return;
    }
    // The word does not fit: its remarks stand. With none, and its sounds not those of the word
    // either, it was not said as written; heard as itself, it is left without a remark (unsure).
    if (!w.notes.some((n) => n.severity === "jali") && w.match < SAID_MATCH) {
      w.notes.push({ rule: "unclear", severity: "jali", expected: ref.phonemes.slice(span[0], span[1]), heard: null, pos: span[0], msg: "لم تُنطق الكلمة كما هي في المصحف" });
    }
  });
}
