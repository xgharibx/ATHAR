#!/usr/bin/env node
/**
 * One compact file for the listener of «الحفظ والتسميع»: every word of the Quran
 * with its sounds in four forms (going on, starting a breath, ending one, alone).
 *
 *   node tools/scripts/hifz2/words.mjs            writes public/data/hifz2/words.bin.gz
 *   node tools/scripts/hifz2/words.mjs --check    fails when the file is not what the data gives
 *
 * Nothing is typed here: words and sounds are cut by code from the app's own data
 * (public/data/quran2/tajweed, computed from the Uthmani text). Only the joining of
 * one ayah to the next without a stop is worked out below; tried inside the ayahs,
 * where the answer is known, the rule gives the same sounds in 97 of 100 word ends,
 * and the rest are the same letters written otherwise.
 *
 * The file: "ATH2"; how many words, and how many of the opening after them; ayahs in
 * each surah; words in each ayah; then each word: which forms repeat an earlier one, and
 * its own forms (length, sounds by class). It holds sounds only: what is shown on the
 * screen is always the app's one text, Tanzil's (src/hifz2/words.ts).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { constants, gunzipSync, gzipSync } from "node:zlib";

const root = new URL("../../../", import.meta.url);
export const OUT = new URL("public/data/hifz2/words.bin.gz", root);

/** The model's own order of sounds; a sound's class is its place here, from 1 (src/hifz2/ear/sounds.ts). */
const SOUNDS = [
  "ء", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ك", "ل", "م", "ن", "ه", "و", "ي",
  "ا", "ۦ", "ۥ", "َ", "ُ", "ِ", "۪", "ـ", "ٲ", "ڇ", "ں", "۾", "ۜ", "ؙ",
];
const CLASS = new Map(SOUNDS.map((c, i) => [c, i + 1]));
const LONG = new Set(["ا", "ۦ", "ۥ"]);
const VOWEL_OF = { "\u064E": "َ", "\u064F": "ُ", "\u0650": "ِ" };
const TANWEEN_OF = { "\u064B": "َ", "\u064C": "ُ", "\u064D": "ِ" };

const surah = (s) => JSON.parse(gunzipSync(readFileSync(new URL(`public/data/quran2/tajweed/${String(s).padStart(3, "0")}.json.gz`, root))));
const text = (v) => (typeof v === "string" ? v : v[0]);
/** The sounds of a form, each once however long it is held. */
const runs = (p) => {
  const out = [];
  for (const c of p) if (c !== " " && out.at(-1) !== c) out.push(c);
  return out;
};
/** [going on, starting, ending, alone]. */
const formsOf = (w) => [w.p, text(w.i ?? w.p), text(w.w ?? w.p), text(w.o ?? w.p)].map(runs);

/** The end of a word joined to the next: its last vowel comes back, and its noon is said as the next letter asks. */
export function joinedEnd(word, ending, next, nextText = "") {
  const t = [...word].filter((c) => !/[\u06D6-\u06ED\u0640\u0653]/.test(c));
  let i = t.length - 1;
  while (i >= 0 && ["ا", "ى", "\u0670", "\u0651"].includes(t[i])) i--;
  const mark = t[i];
  const tanween = TANWEEN_OF[mark];
  const vowel = t.slice(i + 1).every((c) => c === "\u0651") ? VOWEL_OF[mark] : null;
  const after = next?.[0];
  const o = [...ending];
  const wasl = nextText[0] === "ٱ";
  if ((tanween || vowel) && o.at(-1) === "ڇ") o.pop();
  const noon = () => {
    if (wasl) o.push("ن", "ِ");
    else if ("ءهعحغخ".includes(after)) o.push("ن");
    else if (after === "ب") o.push("۾");
    else if (after === "ي") o.push("ي");
    else if (after === "و") o.push("و");
    else if (!"لرمن".includes(after ?? "ل")) o.push("ں");
  };
  let j = i - 1;
  while (t[j] === "\u0651") j--;
  const base = t[j];
  if (tanween) {
    if (base === "ة") {
      if (o.at(-1) === "ه") o[o.length - 1] = "ت";
      o.push(tanween);
    } else if (tanween === "َ") {
      if (o.at(-1) === "ا") o.pop();
      if (o.at(-1) !== "َ") o.push("َ");
    } else o.push(tanween);
    noon();
    return o;
  }
  if (vowel) {
    if (base === "ة" && o.at(-1) === "ه") o[o.length - 1] = "ت";
    if (base === "و" && o.at(-1) === "ۥ") o[o.length - 1] = "و";
    if ((base === "ي" || base === "ى") && o.at(-1) === "ۦ") o[o.length - 1] = "ي";
    o.push(vowel);
    if (base === "ه" && !wasl && o.length > 2) {
      const p = o[o.length - 3];
      if ((p === "َ" || p === "ُ") && vowel === "ُ") o.push("ۥ");
      else if (p === "ِ" && vowel === "ِ") o.push("ۦ");
    }
    return o;
  }
  if (wasl && LONG.has(o.at(-1))) o.pop();
  else if (o.at(-1) === "ن") {
    o.pop();
    if (wasl) o.push("ن");
    else noon();
  }
  return o;
}
/** The start of a word joined to the one before: a joining hamza is not said. */
export const joinedStart = (word, starting) => (word[0] === "ٱ" && starting[0] === "ء" ? starting.slice(2) : starting);

export function build() {
  const quran = Array.from({ length: 114 }, (_, i) => surah(i + 1));
  const words = [];
  for (const ayahs of quran) {
    ayahs.forEach((ayah, a) => {
      ayah.w.forEach((w, k) => {
        const forms = formsOf(w);
        const next = ayahs[a + 1];
        if (k === ayah.w.length - 1 && next) forms[0] = joinedEnd(ayah.t[k], forms[2], joinedStart(next.t[0], formsOf(next.w[0])[1]), next.t[0]);
        if (k === 0 && a > 0) forms[0] = joinedStart(ayah.t[0], forms[1]);
        words.push({ text: ayah.t[k], forms });
      });
    });
  }
  // The opening: «أعوذ» from al-Falaq 1, «بالله من الشيطان الرجيم» from an-Nahl 98, and the basmala from al-Fatiha 1.
  const at = (s, a) => quran[s - 1][a - 1];
  const pick = (s, a, k) => ({ text: at(s, a).t[k], forms: formsOf(at(s, a).w[k]) });
  const find = (s, a, bare) => at(s, a).t.findIndex((t) => t.normalize("NFC").replace(/[^\u0621-\u064A\u0671]/g, "") === bare);
  const seek = find(16, 98, "بٱلله");
  const opening = [pick(113, 1, find(113, 1, "أعوذ")), ...[0, 1, 2, 3].map((i) => pick(16, 98, seek + i)), ...[0, 1, 2, 3].map((i) => pick(1, 1, i))];
  opening[0].forms[1] = opening[0].forms[0];

  const out = [];
  const u8 = (n) => out.push(n & 255);
  const u16 = (n) => (u8(n), u8(n >> 8));
  out.push(0x41, 0x54, 0x48, 0x32);
  u16(words.length & 65535);
  u16(words.length >>> 16);
  u16(opening.length);
  for (const ayahs of quran) u16(ayahs.length);
  for (const ayahs of quran) for (const ayah of ayahs) u16(ayah.w.length);
  for (const { forms } of [...words, ...opening]) {
    const keys = forms.map((f) => f.join(""));
    // Which earlier form each one repeats (1 to 3), or 0 when it is its own.
    const same = keys.map((k, v) => (keys.indexOf(k) < v ? keys.indexOf(k) + 1 : 0));
    u8(same[1] | (same[2] << 2) | (same[3] << 4));
    forms.forEach((f, v) => {
      if (same[v]) return;
      u8(f.length);
      for (const c of f) u8(CLASS.get(c));
    });
  }
  return { bytes: Buffer.from(out), words: words.length, opening: opening.map((w) => w.text).join(" ") };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { bytes, words, opening } = build();
  if (process.argv.includes("--check")) {
    const kept = gunzipSync(readFileSync(OUT));
    if (!kept.equals(bytes)) {
      console.error("public/data/hifz2/words.bin.gz is not what the Quran's data gives: run tools/scripts/hifz2/words.mjs");
      process.exit(1);
    }
    console.log(`${words} words, as the data gives them.`);
  } else {
    writeFileSync(OUT, gzipSync(bytes, { level: constants.Z_BEST_COMPRESSION }));
    console.log(`${words} words, ${(bytes.length / 1e6).toFixed(2)} MB (the opening: ${opening}).`);
  }
}
