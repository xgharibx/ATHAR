import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTanzil } from "@/quran2/data/text";
import { buildSimilarIndex, similarTo } from "@/quran2/data/similar";
import { exportQuran2, adoptQuran2 } from "@/quran2/store";
import { useQ2Store } from "@/quran2/store";
import { tafsirParagraphs } from "@/quran2/data/tafsir";

const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));

describe("Similar ayahs (computed from the text)", () => {
  const index = buildSimilarIndex(text);

  it("finds ayahs that are word for word the same", () => {
    const m = similarTo(index, 2, 5);
    expect(m[0]).toMatchObject({ s: 31, a: 5, identical: true });
    const shuara = similarTo(index, 26, 109).filter((x) => x.identical).map((x) => `${x.s}:${x.a}`);
    expect(shuara).toEqual(expect.arrayContaining(["26:127", "26:145", "26:164", "26:180"]));
  });

  it("finds ayahs that share a run of words and part ways after it", () => {
    const m = similarTo(index, 2, 255);
    expect(m.some((x) => x.s === 20 && x.a === 110 && x.length >= 7)).toBe(true);
    expect(m.every((x) => x.length >= 3)).toBe(true);
    expect(similarTo(index, 1, 1).some((x) => x.s === 27 && x.a === 30)).toBe(true); // the basmala in an-Naml
  });

  it("never lists an ayah as similar to itself", () => {
    for (const [s, a] of [[2, 5], [55, 13], [77, 15]] as const) {
      expect(similarTo(index, s, a).some((x) => x.s === s && x.a === a)).toBe(false);
    }
  });
});

describe("Backup of the section's progress", () => {
  it("exports and adopts the memorisation, validated", () => {
    const now = Date.now();
    useQ2Store.setState({ hifz: { 604: { s: 5, d: 5, last: now, due: now + 5e8, reps: 2, lapses: 0, learnedAt: now } }, lastRead: { s: 18, a: 10, at: now } });
    const blob = exportQuran2();
    useQ2Store.setState({ hifz: {}, lastRead: null });
    expect(adoptQuran2(blob)).toBe(true);
    expect(useQ2Store.getState().hifz[604]?.reps).toBe(2);
    expect(useQ2Store.getState().lastRead?.s).toBe(18);
    expect(adoptQuran2({ hifz: { 9999: {}, 3: { s: "x" } } })).toBe(false);
    expect(adoptQuran2(null)).toBe(false);
  });
});

describe("Translation text", () => {
  it("keeps the meaning and drops footnote numbers", () => {
    expect(tafsirParagraphs("Lord<sup foot_note=195933>1</sup> of the worlds -")).toEqual(["Lord of the worlds -"]);
  });
});
