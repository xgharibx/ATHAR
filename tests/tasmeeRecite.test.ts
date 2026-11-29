/**
 * The recitation check (Tasmee'): words follow the recitation live, a misheard
 * word never stops the rest, a wrong recitation is not counted as right, and
 * the engine counts a word only when its sounds are close to it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTanzil } from "@/quran2/data/text";
import { createReciteTracker, lettersByName } from "@/quran2/hifz/recite";
import { engineHeardWord, soundMatch, SAID_MATCH } from "@/quran2/tajweed/analyse";
import { plainKey } from "@/quran2/data/arabic";

const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
const words = (s: number, a: number) => text.surahs[s - 1]!.ayahs[a - 1]!.words.map((w) => w.text);
const range = (s: number, from: number, to: number) => {
  const out: string[] = [];
  for (let a = from; a <= to; a++) out.push(...words(s, a));
  return out;
};
/** How a recogniser writes Quran words: everyday spelling, no harakat. */
const spoken = (ws: string[]) => ws.map((w) => plainKey(w).replace(/ٱ/g, "ا")).join(" ");

const fatiha = range(1, 1, 7);

describe("Tasmee': following the recitation live", () => {
  it("marks words as they are said, in a growing transcript, before the recitation ends", () => {
    let changes = 0;
    const t = createReciteTracker(fatiha, () => changes++);
    const said = spoken(fatiha).split(" ");
    for (let k = 1; k <= 12; k++) t.hear("a:1", said.slice(0, k).join(" "), false);
    // The last word of an unfinished stretch waits; everything before it is already marked.
    expect(t.position).toBe(11);
    expect(t.marks.slice(0, 11).every((m) => m === "ok")).toBe(true);
    expect(changes).toBeGreaterThan(5);
    expect(t.lastHeard).toContain(said[11]);
  });

  it("keeps going after a misheard word (it is missed, the rest still count)", () => {
    const t = createReciteTracker(fatiha);
    const said = spoken(fatiha).split(" ");
    said[5] = "بلا"; // the recogniser wrote something else for one word
    t.hear("a:1", said.join(" "), true);
    expect(t.marks[5]).toBe("missed");
    expect(t.marks.filter((m) => m === "ok")).toHaveLength(fatiha.length - 1);
    expect(t.summary()).toMatchObject({ said: fatiha.length - 1, done: true });
  });

  it("does not count a different passage as this one", () => {
    const t = createReciteTracker(fatiha);
    t.hear("a:1", spoken(range(112, 1, 4)), true); // al-Ikhlas instead of al-Fatiha
    t.finalize();
    // A shared word or two («الله») may match by chance; the passage is not counted as said.
    expect(t.summary().said).toBeLessThanOrEqual(3);
    expect(t.summary().grade).toBe(1);
  });

  it("counts a left-out ayah as missed and the ayahs after it as said", () => {
    const t = createReciteTracker(fatiha);
    const withoutThird = [...range(1, 1, 2), ...range(1, 4, 7)];
    t.hear("a:1", spoken(withoutThird), true);
    const third = words(1, 3).length;
    const start = words(1, 1).length + words(1, 2).length;
    expect(t.marks.slice(start, start + third)).toEqual(new Array(third).fill("missed"));
    expect(t.summary().said).toBe(fatiha.length - third);
  });

  it("passes over noise and a repeated phrase", () => {
    const t = createReciteTracker(words(1, 2));
    t.hear("a:1", "اعوذ بالله الحمد لله الحمد لله رب العالمين", true);
    expect(t.marks).toEqual(["ok", "ok", "ok", "ok"]);
  });

  it("takes two heard words for one word of the mushaf («يا أيها»)", () => {
    const ayah = words(2, 21);
    const t = createReciteTracker(ayah);
    t.hear("a:1", "يا ايها الناس اعبدوا ربكم", true);
    expect(t.marks.slice(0, 4)).toEqual(["ok", "ok", "ok", "ok"]);
  });

  it("counts the last word heard when the recitation is stopped", () => {
    const t = createReciteTracker(words(1, 2));
    t.hear("a:1", "الحمد لله رب العالمين", false);
    expect(t.position).toBe(3);
    t.finalize();
    expect(t.position).toBe(4);
    expect(t.summary().done).toBe(true);
  });

  it("does not stall after a whole ayah heard wrongly", () => {
    const t = createReciteTracker(fatiha);
    const said = spoken(fatiha).split(" ");
    const start = words(1, 1).length + words(1, 2).length + words(1, 3).length;
    const fourth = words(1, 4).length;
    for (let k = start; k < start + fourth; k++) said[k] = ["كلام", "اخر", "غير", "مفهوم"][k - start] ?? "شيء";
    t.hear("a:1", said.join(" "), true);
    expect(t.summary().said).toBe(fatiha.length - fourth);
    expect(t.marks.slice(start + fourth).every((m) => m === "ok")).toBe(true);
  });

  it("counts three words left out in a row as missed and goes on", () => {
    const t = createReciteTracker(fatiha);
    const said = spoken(fatiha).split(" ");
    said.splice(8, 3);
    t.hear("a:1", said.join(" "), true);
    expect(t.marks.slice(8, 11)).toEqual(["missed", "missed", "missed"]);
    expect(t.summary().said).toBe(fatiha.length - 3);
  });

  it("reads opening letters said by their names («ألف لام ميم»)", () => {
    expect(lettersByName("الف لام ميم ذلك".split(" "))).toEqual(["الم", "ذلك"]);
    expect(lettersByName("حا ميم عين سين قاف".split(" "))).toEqual(["حم", "عسق"]);
    expect(lettersByName("يا ايها الناس".split(" "))).toEqual(["يا", "ايها", "الناس"]);
    expect(lettersByName("ها انتم".split(" "))).toEqual(["ها", "انتم"]);
    const cases: Array<[string[], string]> = [
      [range(2, 1, 2), "الف لام ميم ذلك الكتاب لا ريب فيه هدى للمتقين"],
      [range(19, 1, 2), "كاف ها يا عين صاد ذكر رحمة ربك عبده زكريا"],
      [range(36, 1, 2), "ياسين والقران الحكيم"],
      [range(36, 1, 2), "يا سين والقران الحكيم"],
      [[...range(42, 1, 2), ...words(42, 3).slice(0, 3)], "حا ميم عين سين قاف كذلك يوحي اليك"],
      [range(38, 1, 1), "صاد والقران ذي الذكر"],
      [range(20, 1, 2), "طاها ما انزلنا عليك القران لتشقى"],
    ];
    for (const [passage, heard] of cases) {
      const t = createReciteTracker(passage);
      t.hear("a:1", heard, true);
      expect(t.marks[0], heard).toBe("ok");
      expect(t.summary().said, heard).toBeGreaterThanOrEqual(passage.length - 1);
    }
  });

  it("stays quick on a long passage (al-Baqarah 1–100, fed a few words at a time)", () => {
    const passage = range(2, 1, 100);
    const said = spoken(passage).split(" ");
    const t = createReciteTracker(passage);
    const started = performance.now();
    let segment = 0;
    for (let k = 0; k < said.length; k += 8) t.hear(`a:${segment++}`, said.slice(k, k + 8).join(" "), true);
    const ms = performance.now() - started;
    expect(t.summary().said).toBeGreaterThan(passage.length * 0.97);
    expect(ms).toBeLessThan(4000);
  });
});

describe("Tasmee' with the tajweed engine: a word counts only when it was really said", () => {
  it("scores how alike the heard sounds are", () => {
    expect(soundMatch("bismi", "bismi")).toBe(1);
    expect(soundMatch("bismi", "")).toBe(0);
    expect(soundMatch("alhamdu", "qulhuwa")).toBeLessThan(SAID_MATCH);
    expect(soundMatch("alhamdu", "alhamda")).toBeGreaterThanOrEqual(SAID_MATCH);
  });

  it("does not count a word with sounds laid on it but not alike", () => {
    expect(engineHeardWord({ skipped: false, match: 0.95 })).toBe(true);
    expect(engineHeardWord({ skipped: false, match: 0.2 })).toBe(false);
    expect(engineHeardWord({ skipped: true, match: 1 })).toBe(false);
    expect(engineHeardWord(undefined)).toBe(false);
  });
});
