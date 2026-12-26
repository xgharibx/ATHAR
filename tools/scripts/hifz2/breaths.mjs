/**
 * Where a teacher stops: `node tools/scripts/hifz2/breaths.mjs [folder of timings]`.
 *
 * In his teaching recitation Sheikh al-Husary says a phrase and is silent for four or five
 * seconds, for the student to say it. So every place where a long ayah may be cut for a
 * learner has been chosen already, by him. Quran.com times each of his words, but not his
 * silences: a word that comes after one is given all of it as its own time. What a word
 * itself takes is known from three other recitations, each at its own pace; what is over is
 * silence. Between 1.2 and 3.3 seconds that is not certain, so there his sound itself was
 * measured (breaths-heard.json: 1,419 words, and whether he was silent before each); and so it was
 * beside every phrase of one word.
 *
 * Where the timing has a word before his silence and once more after it, he has most often said it
 * twice. All 778 were listened to by the app's own model: in some he had not, and the word belongs
 * to the next phrase only (breaths-not-twice.json).
 *
 * In six ayahs the timing of his teaching recitation has lost words altogether, and in eight the recording
 * itself is cut short (their last words are timed after the next ayah has begun). Those are heard in his
 * other recitation. Their phrases end where he stops all the same, or where the mushaf has a sign for it.
 *
 * public/data/hifz2/breaths.txt: a line for each ayah, a phrase after the other. «7» is a
 * phrase that ends with the seventh word and begins after the one before it; «5-14» begins
 * with the fifth, since he went back to it. «!» before the first: one of those fourteen.
 */
import fs from "node:fs";
import { gunzipSync } from "node:zlib";

const TEACHING = 12;
const OTHERS = [6, 7, 9];
const LOST = {
  "2:145": "10 14 19 22 32", "9:36": "11 18 21 25 31 36", "11:116": "9 18 26", "23:80": "8 10", "46:33": "11 16 22", "58:8": "12 19 26 33 38",
  "3:127": "9", "3:177": "12", "4:9": "10 15", "4:10": "11 13", "4:11": "4 8 17 22 33 42 48 55 63 66 71", "4:23": "7 12 19 25 36 43 49 54", "5:64": "5 10 16 26 33 39 43 47", "43:32": "4 20 25",
};
/** Two of the mushaf's words that the timings count as one: the number of the first (src/quran2/data/text.ts, JOINED). */
const JOINED = { "2:181": 3, "8:6": 4, "13:37": 8, "37:130": 3 };
const folder = process.argv[2];
const API = "https://api.qurancdn.com/api/qdc/audio/reciters";

async function timings(reciter, surah) {
  const file = folder && `${folder}/${reciter}-${surah}.json`;
  const body = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : await (await fetch(`${API}/${reciter}/audio_files?chapter=${surah}&segments=true`)).json();
  return body.audio_files[0].verse_timings.map((v) => ({ key: v.verse_key, to: v.timestamp_to, words: v.segments.filter((g) => g.length === 3) }));
}
const all = new Map();
for (const r of [TEACHING, ...OTHERS]) {
  const list = [];
  for (let s = 1; s <= 114; s += 6) list.push(...(await Promise.all(Array.from({ length: Math.min(6, 115 - s) }, (_, i) => timings(r, s + i)))));
  all.set(r, list.flat());
}

/** The shortest time a recitation gives a word (ms). */
const least = new Map([...all].map(([r, verses]) => {
  const m = new Map();
  for (const v of verses) for (const [n, a, b] of v.words) if (b - a > 60) m.set(`${v.key}:${n}`, Math.min(m.get(`${v.key}:${n}`) ?? Infinity, b - a));
  return [r, m];
}));
const middle = (l) => l.sort((a, b) => a - b)[l.length >> 1];
const mine = least.get(TEACHING);
const pace = new Map(OTHERS.map((r) => [r, middle([...least.get(r)].flatMap(([w, d]) => (mine.get(w) < 2500 && d < 2500 ? [mine.get(w) / d] : [])))]));

const heard = new Map(JSON.parse(fs.readFileSync("tools/scripts/hifz2/breaths-heard.json", "utf8")).map(([key, time, silent]) => [`${key}|${time}`, silent]));
const notTwice = new Set(JSON.parse(fs.readFileSync("tools/scripts/hifz2/breaths-not-twice.json", "utf8")));
const b = gunzipSync(fs.readFileSync("public/data/hifz2/words.bin.gz"));
const surahs = Array.from({ length: 114 }, (_, i) => b.readUInt16LE(10 + i * 2));
const counts = Array.from({ length: 6236 }, (_, i) => b.readUInt16LE(10 + 228 + i * 2));
const keys = surahs.flatMap((n, s) => Array.from({ length: n }, (_, a) => `${s + 1}:${a + 1}`));

let doubtful = 0;
const verses = new Map(all.get(TEACHING).map((v) => [v.key, v]));
const lines = keys.map((key, id) => {
  if (LOST[key]) return `!${LOST[key]}`;
  const { words: timed, to } = verses.get(key);
  const joined = JOINED[key] && Math.max(...timed.map((w) => w[0])) < counts[id] ? JOINED[key] : Infinity;
  const words = timed.map(([n, a, z]) => [n > joined ? n + 1 : n, a, z]);
  const phrases = [];
  let from = 1;
  words.forEach(([n, a, z], i) => {
    if (i === 0) return;
    const before = words[i - 1][0];
    const took = z - a;
    // The silence after the ayah is mostly outside of its last word. Where nothing is left there, the word was given that one.
    if (i === words.length - 1 && to - z < 600 && n > before) return;
    const timedAs = `${key}:${n > joined ? n - 1 : n}`;
    const usual = OTHERS.flatMap((r) => (least.get(r).has(timedAs) ? [least.get(r).get(timedAs) * pace.get(r)] : []));
    const silent = took - (usual.length ? Math.min(...usual) : 1200);
    const known = heard.get(`${timedAs}|${took}`);
    if (known === undefined && silent >= 1200 && silent < 3300) doubtful++;
    if (n > before && !(known ?? silent >= 1900)) return;
    // The word itself was not said yet.
    phrases.push([from, n === before && notTwice.has(`${key}:${n}`) ? before - 1 : before]);
    from = n;
  });
  phrases.push([from, counts[id]]);
  // A beginning that he left and began again; a word that has no time of its own.
  const kept = [];
  phrases.forEach(([a, z], i) => {
    const next = phrases[i + 1];
    if (z < a || (next && next[0] <= a && next[1] >= z)) return;
    const last = kept.at(-1);
    if (last && z <= last[1]) return;
    kept.push([last ? Math.min(a, last[1] + 1) : 1, z]);
  });
  kept.at(-1)[1] = counts[id];
  return kept.map(([a, z], i) => (a === (i ? kept[i - 1][1] + 1 : 1) ? `${z}` : `${a}-${z}`)).join(" ");
});
fs.writeFileSync("public/data/hifz2/breaths.txt", `${lines.join("\n")}\n`);
const phrases = lines.reduce((n, l) => n + l.split(" ").length, 0);
console.log(`${lines.length} ayahs, ${phrases} phrases, ${(77433 / phrases).toFixed(1)} words each; doubtful places not measured: ${doubtful}`);
