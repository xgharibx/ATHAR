#!/usr/bin/env node
/**
 * Makes the search index of «اسأل أثر» from the app's own data: the Quran,
 * al-Muyassar, the nine hadith books with the scholars' rulings, and the
 * hadith explanations. No text is changed or copied out: the index holds only
 * word numbers, and the texts are read from the app's files when needed.
 *
 * It goes with the app, for the librarian that works without internet, and is
 * served by the website, where Athar's server reads it. The same data always make
 * the same file; a test tells when it must be made again.
 *
 *   node tools/scripts/build-athar2-library.mjs [folder to write to]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const load = (file) => import(pathToFileURL(path.join(root, "supabase/functions/athar2", file)).href);
const { chainEnd, chainOf, fold, stems } = await load("words.ts");
const { shelve, writePack } = await load("pack.ts");
const { BOOKS, plainAyah } = await load("texts.ts");
const data = path.join(root, "public/data");
const json = (file) => JSON.parse(fs.readFileSync(path.join(data, file), "utf8"));

// ---- the hadith
const hadith = [];
for (const [b, book] of Object.keys(BOOKS).entries()) {
  const parts = fs.readdirSync(path.join(data, "hadith/books", book)).map((f) => parseInt(f)).sort((x, y) => x - y);
  for (const part of parts) for (const h of json(`hadith/books/${book}/${part}.json`).hadiths) {
    const words = fold(h.t).split(" ");
    const from = chainOf(String(h.t));
    // What stands around the quoted words, and how many telling words are quoted.
    const quotes = [...String(h.t).matchAll(/["«]\s*([^"»]+?)\s*["»]/g)].map((m) => stems(m[1]).length), around = fold(String(h.t).replace(/["«][^"»]*["»]/g, " ")).split(" ");
    hadith.push({ b, book, part, n: h.n, ref: String(h.r ?? h.a ?? h.n), rulings: (h.gr ?? []).map((r) => r[1]), said: words.slice(from), stems: stems(words.slice(from).join(" ")), quoted: Math.max(0, ...quotes), around: around.slice(chainEnd(around)).join(" ") });
  }
}

// How strong each one is, for the order results come in. What people are shown is always the scholars' own words.
const strengthOf = (h) => {
  if (h.book === "bukhari" || h.book === "muslim") return h.ref.startsWith("i") ? 3 : 5;
  const marks = h.rulings.map((r) => (/موضوع|باطل/.test(r) ? 0 : /منكر|شاذ|ضعيف جد/.test(r) ? 1 : /ضعيف|مرسل/.test(r) ? 2 : /صحيح|حسن|البخاري|مسلم/.test(r) ? 4 : null)).filter((m) => m !== null);
  if (!marks.length) return 3;
  return Math.round(marks.reduce((a, m) => a + m, 0) / marks.length);
};

// «بهذا الإسناد مثله»: a chain that points to the hadith before it. With no words of its own it can be opened by its number, and is not searched.
// One that adds words, «غير أنه قال: …», is kept, so that they can be found: a search puts it after the hadith that has them in full.
const points = (h) => h.stems.length < 16 && / (?:بهذا الاسناد|بمثله|مثله|بنحوه|نحوه|بمعناه|معناه|باسناده|بهذا الحديث|بهذا)(?= )/.test(` ${h.around} `) && !/ (?:قال رسول الله|كان رسول الله|يقول) .{60,}/.test(h.said.join(" "));
const echo = (h) => points(h) && h.stems.length < 6 && h.quoted < 2;

// ---- the same hadith in several books: the same companion, and mostly the same words
const ENDS_NAME = /^(?:[وف]?(?:قال|قالت|قالا|قالوا|يقول|تقول)|ان|انه|انها|انهم|انهما|كان|كانت|كنا|كنت|رضي|في|مع|وكان|وكانت|رفعه|يرفعه|يبلغ|لما|اذا|من|ما|لا|يحدث|حدثه|حدثهم|حدثته|اخبره|اخبرته|سمع|سمعت|سال|سالت|سيل|نحوه|بمثله|بهذا)$/;
const VAGUE = new Set("ابيه جده ابي امه عمه رجل امراه جدته خاله اخيه ابن ابو ابا بنت ام عبد الله بن رسول النبي بعض اصحاب زوج ثم قوله رضي يعني مولي اهل صلي عليه وسلم عن".split(" "));
const LONE = new Set("عمر محمد سعيد سعد زيد علي جابر قيس عمرو مالك".split(" "));
const companion = (said) => { const out = []; for (const w of said.slice(1, 10)) { if (ENDS_NAME.test(w)) break; if (w.length > 1 && !VAGUE.has(w)) out.push(w.replace(/^ال/, "")); } return out; };
const names = hadith.map((h) => companion(h.said));
const whose = (a, b) => { const x = names[a], y = names[b]; if (!x.length || !y.length) return "unknown"; const both = x.filter((w) => y.includes(w)); return both.length && (both.length >= Math.min(x.length, y.length, 2) || both.some((w) => !LONE.has(w))) ? "same" : "other"; };
const holds = new Map();
const bags = hadith.map((h) => { const bag = new Set(h.stems); for (const w of bag) holds.set(w, (holds.get(w) ?? 0) + 1); return bag; });
const idf = (w) => Math.log(1 + hadith.length / holds.get(w));
const weight = bags.map((bag) => [...bag].reduce((n, w) => n + idf(w), 0));
const pairs = hadith.map(({ stems: s }) => { const set = new Set(); for (let i = 0; i + 1 < s.length; i++) set.add(`${s[i]} ${s[i + 1]}`); return set; });
/** How much of the shorter text's meaning-bearing words the longer one has. */
const like = (a, b) => { const [s, l] = bags[a].size < bags[b].size ? [a, b] : [b, a]; let sum = 0; for (const w of bags[s]) if (bags[l].has(w)) sum += idf(w); return sum / Math.min(weight[a], weight[b]); };
const enough = (a, b) => { const n = Math.min(bags[a].size, bags[b].size); const base = n >= 14 ? 0.65 : n <= 7 ? 0.8 : 0.8 - (n - 7) * 0.0214; const w = whose(a, b); return w === "same" ? base : w === "unknown" ? Math.min(0.92, base + 0.1) : 0.92; };
const group = new Int32Array(hadith.length).fill(-1), leaders = [], having = new Map();
hadith.forEach((h, d) => {
  const mine = pairs[d];
  if (mine.size >= 2 && weight[d] > 9 && !points(h)) {
    const met = new Map();
    for (const x of mine) { const list = having.get(x); if (list && list.length < 150) for (const e of list) met.set(e, (met.get(e) ?? 0) + 1); }
    let best = -1, score = 0;
    for (const [e, n] of met) {
      if (n < 2 || Math.min(weight[d], weight[e]) / Math.max(weight[d], weight[e]) < 0.25 || n / Math.min(mine.size, pairs[e].size) < 0.25) continue;
      const s = like(d, e);
      if (s <= score || s < enough(d, e)) continue;
      const lead = leaders[group[e]];
      if (lead !== e && like(d, lead) < 0.45) continue;
      best = e; score = s;
    }
    if (best >= 0) group[d] = group[best];
    for (const x of mine) { let list = having.get(x); if (!list) having.set(x, (list = [])); list.push(d); }
  }
  if (group[d] < 0) { group[d] = leaders.length; leaders.push(d); }
});
// A scholar's own reference, «رواه البخاري (١٠٢٣) ومسلم (٨٩٤)», joins two groups when their words agree.
const latin = (s) => s.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
const at = new Map(); hadith.forEach((h, i) => { const k = `${h.book}:${h.ref.split("/")[0]}`; (at.get(k) ?? at.set(k, []).get(k)).push(i); });
const head = leaders.map((_, i) => i); const top = (g) => { while (head[g] !== g) g = head[g] = head[head[g]]; return g; };
let named = 0, agreed = 0, joined = 0;
hadith.forEach((h, d) => { for (const r of h.rulings) for (const [, name, number] of latin(r).matchAll(/(البخاري|مسلم) \((\d+)\)/g)) {
  const there = (at.get(`${name === "مسلم" ? "muslim" : "bukhari"}:${number}`) ?? []).filter((i) => !points(hadith[i])); if (!there.length) continue; named++;
  const nearest = there.reduce((a, i) => (like(d, i) > like(d, a) ? i : a)); if (there.some((i) => top(group[i]) === top(group[d]))) { agreed++; continue; }
  if (whose(d, nearest) !== "other" && like(d, nearest) >= 0.5) { head[top(group[d])] = top(group[nearest]); joined++; }
} });
const renumber = new Map(); const groups = Uint16Array.from(group, (g) => { const t = top(g); if (!renumber.has(t)) renumber.set(t, renumber.size); return renumber.get(t); });

// ---- the Quran, al-Muyassar and the explanations
const muyassar = json("tafseer-muyassar.json"), ayahs = [];
for (const line of fs.readFileSync(path.join(data, "quran2/tanzil-uthmani.txt"), "utf8").split(/\r?\n/)) { const m = /^(\d+)\|(\d+)\|(.+)$/.exec(line); if (m) ayahs.push({ s: Number(m[1]), a: Number(m[2]), text: m[3] }); }
const links = json("hadith/sharh-links.json"), number = new Map(hadith.map((h, i) => [`${h.book}:${h.n}`, i]));
const explained = fs.readdirSync(path.join(data, "hadith/sharh")).sort().flatMap((f) => Object.values(json(`hadith/sharh/${f}`)));
const place = new Map(explained.map((e, i) => [String(e.id), i])), ties = Object.entries(links).flatMap(([k, id]) => (number.has(k) && place.has(id) ? [[place.get(id), number.get(k)]] : [])).sort((x, y) => x[0] - y[0] || x[1] - y[1]);

// ---- the published fatwas of Dar al-Ifta al-Misriyya: numbers and titles
const fatwas = fs.readFileSync(path.join(root, "data/ask/fatwas-eg.txt"), "utf8").split("\n").flatMap((l) => { const m = /^(\d+)\t(.+)$/.exec(l); return m ? [{ n: Number(m[1]), title: m[2] }] : []; });

const made = shelve({
  hadith: hadith.map((h) => (echo(h) ? [] : h.stems)),
  quran: ayahs.map((v) => stems(plainAyah(v.text))),
  muyassar: ayahs.map((v) => stems(muyassar[v.s]?.[v.a] ?? "")),
  sharh: explained.map((e) => stems([e.title, e.title, e.explanation, ...(e.hints ?? [])].join(" "))),
  fatwas: fatwas.map((x) => stems(x.title)),
});
const bytes = writePack({
  ...made,
  tables: {
    book: Uint8Array.from(hadith, (h) => h.b), part: Uint8Array.from(hadith, (h) => h.part), n: Uint16Array.from(hadith, (h) => (/^\d+$/.test(String(h.n)) ? Number(h.n) : 0)),
    group: groups, strength: Uint8Array.from(hadith, strengthOf), points: Uint8Array.from(hadith, (h) => (points(h) ? 1 : 0)), surah: Uint8Array.from(ayahs, (v) => v.s), ayah: Uint16Array.from(ayahs, (v) => v.a),
    sharh: Uint32Array.from(explained, (e) => Number(e.id)), tieSharh: Uint16Array.from(ties, (t) => t[0]), tieHadith: Uint16Array.from(ties, (t) => t[1]),
    fatwa: Uint16Array.from(fatwas, (x) => x.n), fatwaTitles: new TextEncoder().encode(fatwas.map((x) => x.title).join("\n")),
    refs: new TextEncoder().encode(hadith.map((h) => (h.ref === String(h.n) ? "" : h.ref)).join("\n")),
  },
  notes: { hadith: hadith.length, ayahs: ayahs.length, explanations: explained.length, fatwas: fatwas.length },
});
const out = path.resolve(process.argv[2] ?? path.join(root, "public/data/ask")); fs.mkdirSync(out, { recursive: true });
const zip = gzipSync(bytes, { level: 9 }); fs.writeFileSync(path.join(out, "library.bin"), zip);
const sizes = new Map(); for (const g of groups) sizes.set(g, (sizes.get(g) ?? 0) + 1);
console.log(`${hadith.length} hadith in ${sizes.size} groups (${[...sizes.values()].filter((n) => n > 1).length} found in more than one place), ${hadith.filter(echo).length} chains without words of their own, ${hadith.filter((h) => points(h) && !echo(h)).length} that add some`);
console.log(`the scholars name ${named} numbers in al-Bukhari and Muslim: ${agreed} already joined, ${joined} joined by their word`);
console.log(`${ayahs.length} ayahs, ${explained.length} explanations tied to ${ties.length} hadith, ${fatwas.length} titles of fatwas; ${made.dictionary.length} words`);
console.log(`${(bytes.length / 1e6).toFixed(2)} MB, ${(zip.length / 1e6).toFixed(2)} MB to download: ${path.join(out, "library.bin")}`);
