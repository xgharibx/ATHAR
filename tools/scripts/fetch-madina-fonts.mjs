#!/usr/bin/env node
/**
 * Puts the 604 page fonts of «مصحف المدينة» (the King Fahd Complex's QCF V2 fonts,
 * one per page, as Quran.com serves them) into the built app, so the iPhone and
 * Android apps open every page at once, with or without a connection.
 *
 *   npm run build && npm run fonts:madina && npx cap sync
 *
 * They go to dist/data/quran2/madina-fonts/ with a manifest.json the app checks
 * (src/quran2/data/madina.ts → madinaFontsBundled). They are kept out of git and
 * out of the website (about 93 MB): downloaded into .cache/madina-fonts once and
 * copied from there on the next build. Fails unless all 604 are in place.
 */
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const OUT = path.resolve(process.argv[2] ?? "dist/data/quran2/madina-fonts");
const CACHE = path.resolve(process.env.MADINA_FONT_CACHE ?? ".cache/madina-fonts");
const PAGES = 604;
const url = (p) => `https://static.qurancdn.com/fonts/quran/hafs/v2/woff2/p${p}.woff2`;

/** A real woff2 file, not an error page. */
const isWoff2 = (buf) => buf.length > 1024 && buf.subarray(0, 4).toString("latin1") === "wOF2";

async function have(file) {
  try {
    return isWoff2(await readFile(file));
  } catch {
    return false;
  }
}

async function download(p, file) {
  let last = "";
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url(p));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!isWoff2(buf)) throw new Error("not a woff2 file");
      await writeFile(file, buf);
      return;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await new Promise((r) => setTimeout(r, 400 * attempt * attempt));
    }
  }
  throw new Error(`page ${p}: ${last}`);
}

async function main() {
  try {
    await stat(path.join(OUT, "..", "..", "..", "index.html"));
  } catch {
    console.error(`No built app next to ${OUT}: run "npm run build" first.`);
    process.exit(1);
  }
  await mkdir(CACHE, { recursive: true });
  await mkdir(OUT, { recursive: true });

  let next = 1;
  let fetched = 0;
  const failed = [];
  const worker = async () => {
    while (next <= PAGES) {
      const p = next++;
      const cached = path.join(CACHE, `p${p}.woff2`);
      try {
        if (!(await have(cached))) {
          await download(p, cached);
          fetched++;
        }
        await copyFile(cached, path.join(OUT, `p${p}.woff2`));
      } catch (error) {
        failed.push(error instanceof Error ? error.message : String(error));
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));

  if (failed.length) {
    console.error(`Madina page fonts: ${failed.length} of ${PAGES} could not be had:\n  ${failed.slice(0, 10).join("\n  ")}`);
    process.exit(1);
  }
  let bytes = 0;
  for (let p = 1; p <= PAGES; p++) {
    const file = path.join(OUT, `p${p}.woff2`);
    if (!(await have(file))) {
      console.error(`Madina page fonts: p${p}.woff2 is missing or damaged.`);
      process.exit(1);
    }
    bytes += (await stat(file)).size;
  }
  await writeFile(
    path.join(OUT, "manifest.json"),
    `${JSON.stringify({ kind: "plain", count: PAGES, source: "King Fahd Complex QCF V2 page fonts (static.qurancdn.com)" }, null, 2)}\n`,
  );
  console.log(`Madina page fonts: ${PAGES} in ${path.relative(process.cwd(), OUT)} (${(bytes / 1048576).toFixed(1)} MB; ${fetched} downloaded, ${PAGES - fetched} from the cache).`);
}

await main();
