/**
 * The sheikh's page (src/ard), built beside the app and apart from it: whoever is sent a recitation marks it there, in
 * any browser, with nothing to install. It weighs a small part of the app, and each page of the mushaf comes to it by
 * itself, in a few kilobytes made from the app's own files (Tanzil's text, Quran.com's layout).
 *
 *   npm run build && node tools/scripts/hifz2/ard.mjs [dist]
 *
 * writes <dist>/ard (the page, and pages/1.json to 604.json) and <dist>/radd (the same page, where answers are opened).
 * Only the website serves them: the apps carry none of it.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import react from "@vitejs/plugin-react";
import { build, createServer } from "vite";

const root = resolve(import.meta.dirname, "../../..");
const dist = resolve(process.argv[2] ?? join(root, "dist"));
const out = join(dist, "ard");
const alias = { "@": join(root, "src") };
// The app's own code, as it stands in src.
const vite = await createServer({ root, configFile: false, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", optimizeDeps: { noDiscovery: true }, resolve: { alias } });
const load = async (...names) => Object.assign({}, ...(await Promise.all(names.map((m) => vite.ssrLoadModule(`/${m}.ts`)))));
const { hardenHtmlPlugin } = await load("tools/build/hardenHtml");

rmSync(out, { recursive: true, force: true });
// The server above has called this development, and React would come with all its warnings.
process.env.NODE_ENV = "production";
await build({
  mode: "production",
  root: join(root, "src/ard"),
  base: "/ard/",
  configFile: false,
  envDir: false,
  publicDir: false,
  logLevel: "warn",
  plugins: [react(), hardenHtmlPlugin()],
  resolve: { alias },
  build: {
    outDir: out,
    emptyOutDir: true,
    sourcemap: false,
    target: ["es2022", "chrome111", "edge111", "firefox128", "safari16.4"],
    assetsInlineLimit: 0,
    // The app's own store of pages and fonts is not needed for one page, and would be a third of its weight.
    rolldownOptions: { treeshake: { moduleSideEffects: (id) => !/dexie|quran2[\\/]data[\\/](cache|layout|gzJson)/.test(id) } },
  },
});

const { QuranSounds, parseTanzil, written, signAfter, ofGlyph } = await load("src/hifz2/ear/quran", "src/quran2/data/text", "src/hifz2/words");
const read = (f) => readFileSync(join(root, "public/data", f));
const q = new QuranSounds(new Uint8Array(gunzipSync(read("hifz2/words.bin.gz"))));
const text = parseTanzil(read("quran2/tanzil-uthmani.txt").toString("utf8"));
const layout = JSON.parse(gunzipSync(read("quran2/madina-layout.json.gz")).toString("utf8"));
const meta = JSON.parse(read("quran2/tanzil-meta.json").toString("utf8"));
const NOTICE = "Quran text: Tanzil Project (tanzil.net), CC BY 3.0, unchanged. Page layout: Quran.com.";

mkdirSync(join(out, "pages"), { recursive: true });
const starts = [];
layout.forEach((page, i) => {
  let first = -1;
  const ayahs = page.map(([key, words]) => {
    const [s, a] = key.split(":").map(Number);
    const own = words.filter(([n]) => n > 0);
    const end = words.find(([n]) => n === 0);
    if (first < 0) first = q.first(s, a);
    let said = 0;
    const glyphs = own.map(([n, line, code]) => {
      // In four ayahs one glyph shows two words.
      const [w, count] = ofGlyph(q, s, a, n);
      said += count;
      const after = signAfter({ q, text }, w + count - 1)?.replace(/\s+/g, "");
      return [line, code, Array.from({ length: count }, (_, k) => written({ q, text }, w + k)).join(" "), ...(after ? [after] : [])];
    });
    if (said !== q.after(s, a) - q.first(s, a)) throw new Error(`page ${i + 1}: ${key} is not whole`);
    return [s, a, glyphs, ...(end ? [[end[1], end[2]]] : [])];
  });
  starts.push(first);
  // A surah that begins on the page after may have its title at this page's foot.
  const head = layout[i + 1]?.[0];
  const [ns, na] = (head?.[0] ?? "0:0").split(":").map(Number);
  const begins = na === 1 ? head[1].find(([n]) => n === 1) : null;
  writeFileSync(join(out, "pages", `${i + 1}.json`), JSON.stringify({ notice: NOTICE, first, ayahs, next: begins ? [ns, begins[1]] : null }));
});
if (starts.length !== 604) throw new Error(`${starts.length} pages`);
writeFileSync(join(out, "pages", "index.json"), JSON.stringify({ pages: [...starts, q.words], meta }));
await vite.close();

rmSync(join(dist, "radd"), { recursive: true, force: true });
mkdirSync(join(dist, "radd"), { recursive: true });
cpSync(join(out, "index.html"), join(dist, "radd", "index.html"));
console.log(`the sheikh's page is in ${out}`);
