/**
 * The hadiths that «الحفظ والتسميع» shows, cut out of the app's own books: `node tools/scripts/hifz2/hadith.mjs`.
 * Each is found by its first and last words, so nothing of it is ever typed. tests/hifz2Pray.test.ts
 * holds the result to the books.
 */
import fs from "node:fs";

const PLAIN = /[\u064B-\u0652\u0670\u0640]/g;
const WANTED = {
  /** «ما تصلي به» */
  qiyam: ["muslim/6.json", "صحيح مسلم", "وإذا قام صاحب القرآن", "نسيه"],
  /** What was missed of the night's portion. */
  night: ["muslim/6.json", "صحيح مسلم", "من نام عن حزبه أو عن شىء منه", "من الليل"],
  /** «عَرْضة رمضان» */
  arda: ["bukhari/61.json", "صحيح البخاري", "إن جبريل كان يعارضني القرآن", "العام مرتين"],
};

const out = {};
for (const [name, [file, book, from, to]] of Object.entries(WANTED)) {
  for (const h of JSON.parse(fs.readFileSync(`public/data/hadith/books/${file}`, "utf8")).hadiths) {
    const text = h.t.replace(/[\u200e\u200f]/g, "");
    // The place of each letter of the plain text in the written one.
    const at = [];
    let plain = "";
    for (let i = 0; i < text.length; i++) if (!text[i].match(PLAIN)) (at.push(i), (plain += text[i]));
    const a = plain.indexOf(from);
    const z = a < 0 ? -1 : plain.indexOf(to, a);
    if (z < 0) continue;
    let end = at[z + to.length - 1] + 1;
    while (text[end]?.match(PLAIN)) end++;
    out[name] = { text: text.slice(at[a], end), book, file, n: h.n };
    break;
  }
  if (!out[name]) throw new Error(`${name} was not found in ${file}`);
}
fs.writeFileSync("src/hifz2/hadith.json", `${JSON.stringify(out, null, 2)}\n`);
console.log(Object.keys(out).join(", "));
