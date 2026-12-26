/**
 * The places of the Quran that are most like each other and yet part: public/data/hifz2/twins.txt. «المفترقات» asks for a
 * few of them each day out of what a person holds, before they are mixed up (src/hifz2/fork/twins.ts).
 *
 * Made from the app's own text and sounds alone, by the rules the page uses (src/hifz2/fork/roads.ts): no list of similar
 * ayahs that somebody else has drawn up is used.   node tools/scripts/hifz2/twins.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { createServer } from "vite";

/** So many of them are kept, the most alike first; and of each ayah so many pairs at most. */
const MOST = 3600;
const EACH = 6;
/** From here on, the last three juz, the ayahs are short: two words in a row are enough there. Whoever holds only these has forks too. */
const SHORT = 58;
const root = resolve(import.meta.dirname, "../../..");
// The app's own rules, as they stand in src.
const vite = await createServer({ root, configFile: false, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", optimizeDeps: { noDiscovery: true }, resolve: { alias: { "@": join(root, "src") } } });
const T = Object.assign({}, ...(await Promise.all(["hifz2/ear/quran", "hifz2/forks", "hifz2/fork/alike", "hifz2/fork/roads", "hifz2/fork/signs", "quran2/data/text"].map((m) => vite.ssrLoadModule(`/src/${m}.ts`)))));
const q = new T.QuranSounds(new Uint8Array(gunzipSync(readFileSync(join(root, "public/data/hifz2/words.bin.gz")))));
const text = T.parseTanzil(readFileSync(join(root, "public/data/quran2/tanzil-uthmani.txt"), "utf8"));
const forks = new T.Forks(q);
const alike = new T.Alike({ q, text }, forks);

/** How easily one goes the other way at a parting: they have come a long way together, and they meet again after it. */
function misleads(p, least) {
  // The step out of an ayah that both have, whole.
  if (q.opensAyah(p.a[0]) && q.opensAyah(p.b[0])) return p.before >= Math.min(4, least + 1) && p.before >= p.a[0] - q.ayahAt[q.ayahOf(p.a[0]) - 1] ? 1 : 0;
  if (p.before >= 2 && p.after >= 1) return 2 + Math.min(4, p.before) + Math.min(4, p.after);
  return p.before >= least ? 1 + Math.min(4, p.before) : 0;
}

/** «بِهَـٰدِى ٱلْعُمْىِ» and «بِهَـٰدِ ٱلْعُمْىِ» are told apart by the writing alone: before such an alif the long end is not said. */
const toTheEar = (w) => (w + 1 < q.words && alike.written(w + 1).startsWith("ٱ") ? T.saidAs(alike.written(w)).join("").replace(/\u0650ي$/u, "\u0650") : w);

/**
 * Every two places where `run` words in a row are the same and the next is not: what is alike around them is laid out,
 * and each two ayahs in it are a pair, by the parting where one goes astray most easily.
 */
const { alone } = forks;
function pairs(run, from, least) {
  const by = new Map();
  for (let w = Math.max(run, from); w < q.words; w++) {
    const key = Array.from({ length: run }, (_, i) => alone[w - run + i]).join();
    const list = by.get(key);
    if (list) list.push(w);
    else by.set(key, [w]);
  }
  const best = new Map();
  for (const list of by.values()) {
    // An expression that stands in very many places tells of no two of them.
    if (list.length < 2 || list.length > 40) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (alike.one(list[i], list[j])) continue;
        const roads = T.roadsOf(alike, list[i], list[j], true);
        if (!roads) continue;
        const { score } = T.laid(alike, list[i], list[j]);
        for (const p of T.partings(roads)) {
          const [a, b] = [p.a[0], p.b[0]];
          if (a < from || b < from || a >= q.words || b >= q.words || toTheEar(a) === toTheEar(b)) continue;
          // Two places of one ayah are recited with the ayah.
          if (q.ayahOf(a) === q.ayahOf(b)) continue;
          const worth = misleads(p, least);
          if (!worth) continue;
          const key = `${q.ayahOf(a)}|${q.ayahOf(b)}`;
          const had = best.get(key);
          if (!had || worth > had.worth || (worth === had.worth && score > had.score)) best.set(key, { key, a, b, worth, score });
        }
      }
    }
  }
  return [...best.values()];
}
// The most alike first; and of the many ayahs that are like one another, each a few times only.
const strongest = (list) => list.sort((x, y) => y.score + y.worth - x.score - x.worth || x.a - y.a);
const often = new Map();
const some = (list, most) => {
  const out = [];
  for (const x of strongest(list)) {
    const ayahs = [q.ayahOf(x.a), q.ayahOf(x.b)];
    if (ayahs.some((y) => (often.get(y) ?? 0) >= EACH)) continue;
    ayahs.forEach((y) => often.set(y, (often.get(y) ?? 0) + 1));
    out.push(x);
    if (out.length === most) break;
  }
  return out;
};
const all = pairs(3, 0, 4);
const main = some(all, MOST);
const known = new Set(main.map((x) => x.key));
const short = some(pairs(2, q.first(SHORT, 1), 2).filter((x) => !known.has(x.key)), Infinity);
const kept = strongest([...main, ...short]);
writeFileSync(join(root, "public/data/hifz2/twins.txt"), kept.map((x) => `${x.a} ${x.b}`).join("\n") + "\n");
await vite.close();
console.log(`${all.length} pairs of ayahs, ${main.length} kept and ${short.length} more of the short surahs: from ${kept[0].score.toFixed(1)} down to ${kept.at(-1).score.toFixed(1)}`);
for (const i of [0, 25, 60, 120, 200, 300, 420, 560, 700, 850, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800, kept.length - 1]) {
  const x = kept[i];
  if (x) console.log(i, q.key(x.a), q.key(x.b), x.score.toFixed(1), "|", [x.a - 3, x.a - 2, x.a - 1].map((w) => alike.written(w)).join(" "), "→", alike.written(x.a), "/", alike.written(x.b));
}
