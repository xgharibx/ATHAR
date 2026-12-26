/**
 * The words of the early teachers that the lesson shows, cut out of their books as al-Maktaba
 * al-Shamela has them (its own service for assistants, https://shamela.ws/mcp-guide/): `node
 * tools/scripts/hifz2/sayings.mjs`. Each is found by its first and last words, so nothing of
 * it is typed.
 */
import fs from "node:fs";

const WANTED = {
  /** Ibn Masʿud to Zirr, whenever he had taken an ayah from him. */
  taken: { book: 10460, page: 492, name: "جمال القراء وكمال الإقراء", printed: 530, from: "خذها إليك", to: "طلعت عليه الشمس" },
  /** Abu Bakr ibn ʿAyyash, of ʿAsim, the imam of our reading. */
  fives: { book: 10460, page: 492, name: "جمال القراء وكمال الإقراء", printed: 530, from: "أتيت عاصماً", to: "خمساً خمساً" },
  /** How much a beginner is given. */
  twice: { book: 9579, page: 69, name: "أبجد العلوم", printed: 79, from: "قدر ما يمكن ضبطه", to: "بالرفق" },
};

async function open(book, page) {
  const res = await fetch("https://mcp.shamela.ws", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "shamela_open", arguments: { book_id: book, page_id: page } } }),
  });
  const text = await res.text();
  const body = JSON.parse(text.startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join(""));
  return body.result.structuredContent.text.replace(/\s+/g, " ");
}

const out = {};
for (const [key, w] of Object.entries(WANTED)) {
  const text = await open(w.book, w.page);
  const a = text.indexOf(w.from);
  const z = a < 0 ? -1 : text.indexOf(w.to, a);
  if (z < 0) throw new Error(`${key} was not found on that page`);
  out[key] = { text: text.slice(a, z + w.to.length), book: w.name, page: w.printed, url: `https://shamela.ws/book/${w.book}/${w.page}` };
  await new Promise((r) => setTimeout(r, 1500));
}
fs.writeFileSync("src/hifz2/lesson/sayings.json", `${JSON.stringify(out, null, 2)}\n`);
for (const [k, v] of Object.entries(out)) console.log(`${k}: ${v.text}`);
