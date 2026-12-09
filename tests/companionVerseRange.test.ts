// @vitest-environment jsdom
import { expect, it } from "vitest";
import fs from "node:fs";

/**
 * The server writes a verified passage of several verses as one block
 * ("﴿…﴾ — سورة البقرة: ١٨٣-١٨٤"). The app's own check used to compare it with
 * the first verse only and warn that the Quran text did not match.
 */
it("accepts a verified passage of several verses, and still catches an altered one", async () => {
  // The server quotes from the text it reads (data/website/data/quran.json); the
  // app checks against the one it ships (Tanzil's): the two spell the same words
  // with slightly different marks, and a true quote must still pass.
  const quran = JSON.parse(fs.readFileSync("data/website/data/quran.json", "utf8")) as { surahs: Array<{ ayahs: string[] }> };
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("tanzil-uthmani.txt")) return new Response(fs.readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
    if (url.endsWith("tanzil-meta.json")) return new Response(fs.readFileSync("public/data/quran2/tanzil-meta.json", "utf8"));
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  const { verifyAnswerAsync } = await import("@/lib/companionKnowledge");
  const verse = (n: number) => quran.surahs[1]!.ayahs[n - 1]!;

  const single = await verifyAnswerAsync(`كلام\n\n:::verse\n﴿${verse(183)}﴾ — سورة البقرة: ١٨٣\n:::`);
  const range = await verifyAnswerAsync(`كلام\n\n:::verse\n﴿${verse(183)} ${verse(184)}﴾ — سورة البقرة: ١٨٣-١٨٤\n:::`);
  const altered = await verifyAnswerAsync(`كلام\n\n:::verse\n﴿${verse(183)} نص مختلق لا وجود له في المصحف﴾ — سورة البقرة: ١٨٣-١٨٤\n:::`);

  expect(single.flagged).toBe(false);
  expect(range.flagged).toBe(false);
  expect(altered.flagged).toBe(true);

  // The words the two texts spell differently: «ءَا»/«ـَٔا» (الآخرة, سوءًا), «صَىٰ»/«صَـٰ»
  // (يا صاحبي), «بعدما»/«بعد ما». A true quote of each still passes.
  const at = (s: number, a: number) => quran.surahs[s - 1]!.ayahs[a - 1]!;
  for (const [s, a, name] of [[2, 4, "البقرة"], [4, 123, "النساء"], [12, 39, "يوسف"], [12, 41, "يوسف"], [2, 181, "البقرة"], [28, 34, "القصص"]] as const) {
    const quoted = await verifyAnswerAsync(`كلام\n\n:::verse\n﴿${at(s, a)}﴾ — سورة ${name}: ${a}\n:::`);
    expect(quoted.flagged, `${s}:${a}`).toBe(false);
  }
});
