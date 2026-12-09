/**
 * Quran round 2: strict «التسميع» (no moving past a wrong word), «مواضع تعثّرك»
 * (slips gathered, cleared by a clean recitation, memorised pages brought back).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTanzil } from "@/quran2/data/text";
import { createReciteTracker, STRICT_TRIES } from "@/quran2/hifz/recite";
import { coveredAyahs, pagesToBringForward, parseAyahList, weakSessionTarget, weakSpots } from "@/quran2/hifz/weakSpots";
import { plainKey } from "@/quran2/data/arabic";
import type { Q2Meta } from "@/quran2/data/meta";
import type { Q2TasmeeEntry } from "@/quran2/store";

const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
const raw = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta;
const meta: Q2Meta = raw;
const words = (s: number, a: number) => text.surahs[s - 1]!.ayahs[a - 1]!.words.map((w) => w.text);
const range = (s: number, from: number, to: number) => {
  const out: string[] = [];
  for (let a = from; a <= to; a++) out.push(...words(s, a));
  return out;
};
const spoken = (ws: string[]) => ws.map((w) => plainKey(w).replace(/ٱ/g, "ا"));
const fatiha = range(1, 1, 7);

describe("strict «التسميع»", () => {
  it("stops at a wrong word, sets aside what came after, and goes on once it is said right", () => {
    const t = createReciteTracker(fatiha, undefined, { strict: true });
    const said = spoken(fatiha);
    const wrong = [...said.slice(0, 5), "بلا", ...said.slice(6, 9)];
    t.hear("a", wrong.join(" "), true);
    expect(t.position).toBe(5);
    expect(t.stuck).toEqual({ at: 5, tries: 1 });
    expect(t.marks.slice(0, 5).every((m) => m === "ok")).toBe(true);
    // Nothing after the slip is counted yet.
    expect(t.marks.slice(5).every((m) => m === undefined)).toBe(true);
    // Said again from the word: it is taken, and the rest follows.
    t.hear("b", said.slice(5).join(" "), true);
    expect(t.stuck.at).toBe(-1);
    expect(t.summary()).toMatchObject({ said: fatiha.length, done: true });
    expect([...t.slips]).toEqual([5]);
  });

  it("gives a word after three tries, as missed, and goes on", () => {
    const t = createReciteTracker(fatiha, undefined, { strict: true });
    const said = spoken(fatiha);
    t.hear("a", [...said.slice(0, 2), "بلا", said[3]].join(" "), true);
    expect(t.stuck).toEqual({ at: 2, tries: 1 });
    for (let k = 2; k <= STRICT_TRIES; k++) t.hear(`try${k}`, ["بلا", said[3]].join(" "), true);
    expect(t.marks[2]).toBe("missed");
    expect(t.stuck.at).toBe(-1);
    t.hear("rest", said.slice(3).join(" "), true);
    expect(t.summary()).toMatchObject({ said: fatiha.length - 1, done: true });
  });

  it("is not strict unless asked: a wrong word is missed and the rest still count", () => {
    const t = createReciteTracker(fatiha);
    const said = spoken(fatiha);
    said[5] = "بلا";
    t.hear("a", said.join(" "), true);
    expect(t.stuck.at).toBe(-1);
    expect(t.marks[5]).toBe("missed");
    expect(t.summary().done).toBe(true);
  });
});

const entry = (target: string, missed: string[], at: number, slips?: string[]): Q2TasmeeEntry => ({ at, label: "x", target, said: 1, total: 1, missed, ...(slips ? { slips } : {}) });

describe("«مواضع تعثّرك»", () => {
  it("reads what a recitation covered from its address", () => {
    expect(coveredAyahs("/quran/tasmee/session?s=18&from=1&to=3&mode=hidden", meta)).toEqual(["18:1", "18:2", "18:3"]);
    expect(coveredAyahs("/quran/tasmee/session?page=1", meta)).toEqual(["1:1", "1:2", "1:3", "1:4", "1:5", "1:6", "1:7"]);
    expect(coveredAyahs(weakSessionTarget([{ s: 2, a: 255 }, { s: 3, a: 8 }]), meta)).toEqual(["2:255", "3:8"]);
    expect(parseAyahList("2:255,2:999,0:1,2:255,3:8", meta)).toEqual([{ s: 2, a: 255 }, { s: 3, a: 8 }]);
  });

  it("gathers slips across recitations, most first, and a clean recitation clears an ayah", () => {
    const log = [
      // Newest first, as the store keeps them.
      entry("/quran/tasmee/session?s=18&from=1&to=2", ["18:1:3"], 300),
      entry("/quran/tasmee/session?s=18&from=1&to=5", ["18:1:3", "18:2:1", "18:5:4"], 200, ["18:5:2"]),
      entry("/quran/tasmee/session?s=2&from=255&to=255", ["2:255:7"], 100),
    ];
    const spots = weakSpots(log, meta);
    // 18:2 was recited cleanly last (at 300): it is cleared. 18:1 slipped twice on the same word.
    expect(spots.map((x) => `${x.s}:${x.a}`)).toEqual(["18:1", "18:5", "2:255"]);
    expect(spots[0]!.words.get(3)).toBe(2);
    expect(spots[1]!.misses).toBe(2);
    expect(spots[0]!.last).toBe(300);
  });

  it("does not count the ayahs a recitation stopped before", () => {
    const count = (s: number, a: number) => words(s, a).length;
    const all = (s: number, a: number) => words(s, a).map((_, i) => `${s}:${a}:${i + 1}`);
    // Al-Fatiha: a word missed in ayah 2, then stopped after ayah 4 (5–7 never reached).
    const stopped = entry("/quran/tasmee/session?s=1&from=1&to=7", ["1:2:3", ...all(1, 5), ...all(1, 6), ...all(1, 7)], 100);
    // Ayah 6 slipped on earlier: stopping before it does not clear it.
    const earlier = entry("/quran/tasmee/session?s=1&from=6&to=6", ["1:6:2"], 50);
    const spots = weakSpots([stopped, earlier], meta, count);
    expect(spots.map((x) => `${x.s}:${x.a}`).sort()).toEqual(["1:2", "1:6"]);
    // A whole ayah skipped in the middle is still a slip.
    const skipped = entry("/quran/tasmee/session?s=1&from=1&to=7", all(1, 3), 200);
    expect(weakSpots([skipped], meta, count).map((x) => `${x.s}:${x.a}`)).toEqual(["1:3"]);
  });

  it("brings back the memorised pages slipped on, not the others", () => {
    const hifz = { 293: { last: 50 }, 2: { last: 500 } };
    // 18:1 is on page 293; 2:255 on page 42 (not memorised).
    expect(pagesToBringForward(["18:1:3", "2:255:7"], meta, hifz, 400)).toEqual([293]);
  });
});
