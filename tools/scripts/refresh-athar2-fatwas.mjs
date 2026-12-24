#!/usr/bin/env node
/**
 * Refreshes the list of Dar al-Ifta al-Misriyya's published fatwas (number and
 * title only) from the page list the house publishes for search engines. Athar
 * searches these titles and then reads the chosen fatwa on the house's own page.
 *
 *   node tools/scripts/refresh-athar2-fatwas.mjs [a saved sitemap.xml]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/ask/fatwas-eg.txt");
const SITEMAP = "https://www.dar-alifta.org/ar/sitemap.xml";
const xml = process.argv[2] ? fs.readFileSync(process.argv[2], "utf8") : await fetch(SITEMAP, { signal: AbortSignal.timeout(60_000) }).then((r) => { if (!r.ok) throw new Error(`the house answered ${r.status}`); return r.text(); });
const plain = (u) => { try { return decodeURI(u); } catch { return u; } };
const rows = new Map();
for (const [, loc] of xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)) {
  const m = /\/ar\/fatwa\/details\/(\d+)\/(.+)$/i.exec(plain(loc.replace(/&amp;/g, "&")));
  if (m) rows.set(Number(m[1]), m[2].replace(/[-_\s]+/g, " ").trim());
}
// A list that suddenly shrinks is a fault on the way, not thousands of fatwas withdrawn.
const had = (() => { try { return fs.readFileSync(out, "utf8"); } catch { return ""; } })();
const before = had.split("\n").filter((l) => /^\d/.test(l)).length;
if (rows.size < 1000 || rows.size < before * 0.9) throw new Error(`only ${rows.size} fatwas found (${before} before): nothing was changed`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `# دار الإفتاء المصرية: number and title of each published fatwa, from ${SITEMAP}\n${[...rows].sort((a, b) => a[0] - b[0]).map(([n, t]) => `${n}\t${t}`).join("\n")}\n`);
console.log(`${rows.size} fatwas (${before} before): ${path.relative(process.cwd(), out)}`);
