/**
 * «خمسًا خمسًا»: how a lesson is divided, by the phrases of a teacher, and the way a learner
 * goes through it, by what comes of each turn.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { QuranSounds } from "@/hifz2/ear/quran";
import { Breaths } from "@/hifz2/lesson/breaths";
import { Path, type Outcome, type Task } from "@/hifz2/lesson/path";
import { fivesOf, piecesOf, todays, wordsIn, type Piece } from "@/hifz2/lesson/pieces";
import { stops } from "@/hifz2/silent";
import { parseTanzil, type Q2Text } from "@/quran2/data/text";

let q: QuranSounds;
let breaths: Breaths;
let text: Q2Text;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  breaths = new Breaths(readFileSync("public/data/hifz2/breaths.txt", "utf8"));
  text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
});
const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
const pieces = (s: number, from: number, to = from): Piece[] => piecesOf(q, breaths, [ayah(s, from), ayah(s, to) + 1], stops(q, text));

describe("the teacher's phrases", () => {
  it("cover every ayah, in order, with nothing left out", () => {
    for (let id = 0; id < 6236; id++) {
      const list = breaths.of(q, id);
      expect(list[0]![0], `${id}`).toBe(q.ayahAt[id]);
      expect(list[list.length - 1]![1], `${id}`).toBe(q.ayahAt[id + 1]);
      list.forEach(([a, b], i) => {
        expect(b).toBeGreaterThan(a);
        if (i === 0) return;
        const [c, d] = list[i - 1]!;
        // He may go back some words, but never past where he began, and he always goes further.
        expect(a > c && a <= d && b > d, `${id}: ${list.join(" ")}`).toBe(true);
      });
    }
  });

  it("the ayahs that are cut short in his teaching recitation, or have lost words in its timing, are heard in his other one", () => {
    const lost = Array.from({ length: 6236 }, (_, i) => i).filter((i) => breaths.lost(i));
    expect(lost).toEqual([[2, 145], [3, 127], [3, 177], [4, 9], [4, 10], [4, 11], [4, 23], [5, 64], [9, 36], [11, 116], [23, 80], [43, 32], [46, 33], [58, 8]].map(([s, a]) => ayah(s!, a!)));
    // al-ʿAnkabut 4: «ساء» is timed before his silence as well, and he says it only after it.
    const first = q.first(29, 4);
    expect(breaths.of(q, ayah(29, 4)).map(([a, b]) => [a - first + 1, b - first])).toEqual([[1, 7], [8, 10]]);
  });

  it("are what one says in a breath: Ayat al-Kursi in ten", () => {
    const first = q.first(2, 255);
    expect(breaths.of(q, ayah(2, 255)).map(([a, b]) => [a - first + 1, b - first])).toEqual([[1, 5], [6, 7], [8, 12], [13, 19], [20, 26], [27, 32], [33, 40], [41, 44], [45, 47], [48, 50]]);
    const all = Array.from({ length: 6236 }, (_, i) => breaths.of(q, i)).flat();
    expect(all.length).toBeGreaterThan(12_000);
    expect(all.filter(([a, b]) => b - a > 14).length).toBeLessThan(60);
  });
});

describe("a lesson's pieces", () => {
  it("are its ayahs; a long one is cut where the teacher stops, and never elsewhere", () => {
    expect(pieces(78, 1, 5).map((p) => p.to - p.from)).toEqual([2, 3, 4, 2, 3]);
    const kursi = pieces(2, 255);
    expect(kursi.map((p) => [p.part, p.parts])).toEqual(kursi.map((_, i) => [i + 1, kursi.length]));
    expect(kursi.length).toBeGreaterThanOrEqual(3);
    for (let id = 0; id < 6236; id += 7) {
      const list = piecesOf(q, breaths, [id, id + 1], stops(q, text));
      const ends = new Set(breaths.of(q, id).map((b) => b[1]));
      for (const p of list) {
        expect(ends.has(p.to)).toBe(true);
        if (p.breaths.length > 1) expect(p.to - p.from, `${id}`).toBeLessThanOrEqual(18);
        expect(p.breaths.length).toBeLessThanOrEqual(3);
      }
      expect(list[0]!.from).toBe(q.ayahAt[id]);
      expect(list[list.length - 1]!.to).toBe(q.ayahAt[id + 1]);
    }
  });

  it("make fives, and what is too much for a day is left for the next", () => {
    expect([1, 5, 6, 7, 11, 13].map((n) => fivesOf(0, n).map(([a, b]) => b - a))).toEqual([[1], [5], [3, 3], [4, 3], [4, 4, 3], [5, 4, 4]]);
    const debt = pieces(2, 282);
    const first = todays(debt, 0, 64);
    expect(wordsIn(debt.slice(0, first))).toBeLessThanOrEqual(64);
    expect(first).toBeLessThan(debt.length);
    const second = todays(debt, first, 64);
    expect(second).toBeGreaterThan(first);
    // The last few words are not another day.
    expect(todays(debt, debt.length - 2, 1)).toBe(wordsIn(debt.slice(-1)) <= 9 ? debt.length : debt.length - 1);
  });
});

const RIGHT: Outcome = { clean: true, slips: [], given: false };
/** The way through a lesson when each turn comes out as `how` says. */
function walk(path: Path, how: (t: Task, n: number) => Outcome): Task[] {
  const seen: Task[] = [];
  while (path.now && seen.length < 400) {
    seen.push(path.now);
    path.took(how(path.now, seen.length - 1));
  }
  expect(path.now).toBeNull();
  return seen;
}
const names = (list: Task[]) => list.map((t) => `${t.step}${t.since === t.piece ? t.piece + 1 : `${t.since + 1}-${t.piece + 1}`}${t.left > 1 ? "x2" : ""}`);

describe("the way through a lesson", () => {
  it("each ayah is heard, repeated, said with its beginning, and then from memory twice; and always with those before it", () => {
    const path = new Path(pieces(78, 1, 5), 0, 5);
    expect(names(walk(path, () => RIGHT)).join(" ")).toBe(
      "whole1-5 hear1 echo1 heart1x2 heart1 hear2 echo2 heart2x2 heart2 join1-2 hear3 echo3 fade3 heart3x2 heart3 join1-3 hear4 echo4 heart4x2 heart4 join1-4 hear5 echo5 heart5x2 heart5 all1-5",
    );
    expect(path.learned).toBe(5);
    expect(path.whole).toBe(true);
    expect(path.again.size).toBe(0);
  });

  it("a word that slips from memory: twice in a row begins anew; a word given brings back the teacher, and the beginning", () => {
    const list = pieces(78, 1, 5);
    const third = list[2]!;
    let slips = 0;
    const seen = walk(new Path(list, 0, 5), (t) => {
      if (t.step !== "heart" || t.piece !== 2 || slips >= 2) return RIGHT;
      slips++;
      return slips === 1 ? { clean: false, slips: [third.from + 1], given: false } : { clean: false, slips: [third.from + 2], given: true };
    });
    const at = names(seen);
    const from = at.indexOf("fade3");
    expect(at.slice(from, from + 8)).toEqual(["fade3", "heart3x2", "heart3x2", "echo3", "heart3x2", "heart3", "join1-3", "hear4"]);
    expect(seen[from + 2]!.again).toBe(true);
  });

  it("what slips when it is all together is said alone, and then all together again", () => {
    const list = pieces(78, 1, 5);
    let once = false;
    const seen = walk(new Path(list, 0, 5), (t) => {
      if (t.step !== "join" || t.piece !== 3 || once) return RIGHT;
      once = true;
      return { clean: false, slips: [list[1]!.from, list[2]!.from + 1], given: true };
    });
    const at = names(seen);
    const from = at.indexOf("join1-4");
    expect(at.slice(from, from + 7)).toEqual(["join1-4", "echo2", "heart2", "echo3", "heart3", "join1-4", "hear5"]);
  });

  it("holds nobody: whoever never gets it right still comes to the end, and it is known that it was hard", () => {
    for (const [s, a, b] of [[78, 1, 5], [2, 255, 255], [18, 1, 3], [2, 1, 5]] as const) {
      const list = pieces(s, a, b);
      const path = new Path(list, 0, list.length);
      const seen = walk(path, (t) => ({ clean: false, slips: [t.words[0]], given: true }));
      expect(seen.length, `${s}:${a}`).toBeLessThan(list.length * 26);
      expect(path.whole).toBe(false);
      expect(path.learned).toBe(list.length);
      expect(path.again.size).toBeGreaterThan(0);
    }
  });

  it("a word that was not heard well: that ayah alone is asked for once more, and nobody is asked twice", () => {
    const list = pieces(78, 1, 5);
    const word = list[1]!.from + 1;
    const unsure = { clean: true, slips: [], given: false, unsure: [word] };
    const path = new Path(list, 0, 5);
    const asked: string[] = [];
    let heart = 0;
    const seen = walk(path, (t) => {
      if (t.step === "echo" || (t.step === "heart" && t.piece === 1 && heart++ < 2)) return unsure;
      return t.step === "all" ? { ...unsure, unsure: [word, list[3]!.from] } : RIGHT;
    });
    asked.push(...names(seen));
    // Said after him it is let pass; from memory it is said again, and the second time is let pass as well.
    const from = asked.indexOf("hear2");
    expect(asked.slice(from, from + 5)).toEqual(["hear2", "echo2", "heart2x2", "heart2x2", "heart2"]);
    // At the end: those two ayahs alone, and not all of it again.
    expect(asked.slice(-3)).toEqual(["all1-5", "heart2", "heart4"]);
    expect(path.whole).toBe(true);
    expect(path.again.size).toBe(0);
  });

  it("goes on where it stopped: what was learned before is said once, and then the next", () => {
    const list = pieces(2, 282);
    const path = new Path(list, 4, 8);
    const at = names(walk(path, () => RIGHT));
    expect(at[0]).toMatch(/^join\d-4$/);
    // Four parts of the longest ayah are fifty words: they are not all heard first.
    expect(at[1]).toBe("hear5");
    expect(at[at.length - 1]).toBe("all5-8");
    expect(path.learned).toBe(8);
  });

  it("«أحفظها»: once from memory, and on", () => {
    const list = pieces(78, 1, 5);
    const path = new Path(list, 0, 5);
    path.skip();
    expect(names([path.now!])).toEqual(["heart1"]);
    path.took(RIGHT);
    expect(names([path.now!])).toEqual(["hear2"]);
    path.took(RIGHT);
    path.skip();
    expect(names(walk(path, () => RIGHT)).slice(0, 3)).toEqual(["heart2", "join1-2", "hear3"]);
  });

  it("a long lesson is made of fives, each heard first and joined to the one before", () => {
    const list = pieces(80, 1, 12);
    const at = names(walk(new Path(list, 0, list.length), () => RIGHT));
    expect(at.filter((x) => x.startsWith("whole"))).toEqual(["whole1-4", "whole5-8", "whole9-12"]);
    expect(at).toContain("join4-8");
    expect(at[at.length - 1]).toBe("all1-12");
  });

  it("the five are heard first only when that takes a minute or so: long ayahs begin with the first of them", () => {
    const short = pieces(82, 1, 5);
    const long = pieces(2, 282);
    expect(names([new Path(short, 0, short.length).now!])).toEqual([`whole1-${short.length}`]);
    expect(names([new Path(long, 0, 5).now!])).toEqual(["hear1"]);
  });

  it("one ayah alone: twice from memory, the second time as the whole", () => {
    expect(names(walk(new Path(pieces(110, 3), 0, 1), () => RIGHT))).toEqual(["hear1", ...pieces(110, 3)[0]!.breaths.map(() => "echo1"), "fade1", "heart1", "all1"]);
  });
});
