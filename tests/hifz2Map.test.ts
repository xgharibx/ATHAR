/** «المفترقات»: two places laid beside each other, what tells them apart, and the map of a person's own forks (src/hifz2/fork). */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import type { ForkRow } from "@/hifz2/db";
import { QuranSounds } from "@/hifz2/ear/quran";
import { Alike } from "@/hifz2/fork/alike";
import { forkKey, forksOf, waysThrough } from "@/hifz2/fork/map";
import { roadsOf, type Roads } from "@/hifz2/fork/roads";
import { byAlphabet, byName, partings, standing, thirds, withThird } from "@/hifz2/fork/signs";
import { readTwins, ROUND, round, twinsOf, untried, type Twin } from "@/hifz2/fork/twins";
import { Forks } from "@/hifz2/forks";
import type { Mark, SittingRecord } from "@/hifz2/record";
import { stops } from "@/hifz2/silent";
import { placesDue, spotsAfter, type Spot } from "@/hifz2/tend/spots";
import { parseTanzil, type Q2Text } from "@/quran2/data/text";

let q: QuranSounds;
let text: Q2Text;
let alike: Alike;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
  alike = new Alike({ q, text }, new Forks(q));
});

const word = (key: string) => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number];
  return q.first(s, a) + w - 1;
};
const roads = (a: string, b: string): Roads => {
  const r = roadsOf(alike, word(a), word(b));
  expect(r, `${a} ${b}`).not.toBeNull();
  return r!;
};
const span = ([a, b]: [number, number]) => (a === b ? "" : `${q.key(a)}-${q.key(b - 1)}`);
const ayah = (w: number) => q.key(w).replace(/:\d+$/, "");

describe("the same word beside other neighbours", () => {
  it.each([
    ["82:13:4", "83:22:4", "«نعيم» before «و» and before «على»"],
    ["2:57:3", "7:160:28", "two spellings of one word"],
    ["2:58:1", "7:161:1", "the same in both"],
    ["2:124:3", "3:33:7", "«إبراهيم» with a small yeh and with a whole one"],
    ["23:24:2", "11:27:2", "«الملأ» with its hamza on a waw"],
    ["2:218:12", "39:9:11", "«رحمة» with an open ta"],
    ["2:253:28", "2:5:4", "a nun before a ba"],
  ])("%s is %s: %s", (a, b) => expect(alike.one(word(a), word(b))).toBe(true));
  it("a letter that rests gets a vowel before an alif that is not said, and is the same word", () => {
    // «عليكمُ الغمام» in al-Baqarah 57, «عليكمْ» in 40.
    expect(alike.written(word("2:57:2"))).not.toBe(alike.written(word("2:40:7")));
    expect(alike.one(word("2:57:2"), word("2:40:7"))).toBe(true);
  });
  it("another ending is another word", () => {
    // «والصابئين» in al-Baqarah 62, «والصابئون» in al-Ma'idah 69; «المؤمنون» and «المؤمنين».
    expect(alike.one(word("2:62:7"), word("5:69:6"))).toBe(false);
    expect(alike.one(word("2:285:7"), word("2:223:18"))).toBe(false);
  });
  it.each([
    ["2:94:2", "2:6:1", "«إن» that rests and «إنّ»"],
    ["2:176:4", "26:193:1", "«نزّل» and «نزل»"],
    ["10:1:3", "3:7:7", "«آيات» with a tanween and without"],
  ])("%s is not %s: %s; the ear's sounds alone would not tell", (a, b) => expect(alike.one(word(a), word(b))).toBe(false));
  it("where a wording stands is counted by the letters: «قل إن» is not «قل إنّ»", () => {
    const second = (k: string) => alike.standing([word(k), word(k) + 1]).map((w) => alike.written(w + 1));
    const [rests, doubled] = [second("2:94:1"), second("2:120:10")];
    expect(rests.length).toBeGreaterThan(5);
    expect(doubled.length).toBeGreaterThan(10);
    expect([rests.some((x) => x.includes("\u0651")), doubled.every((x) => x.includes("\u0651"))]).toEqual([false, true]);
  });
});

describe("two places as two roads", () => {
  it("al-Baqarah 58 and al-A'raf 161: one road where they say the same, two where they part", () => {
    const r = roads("2:58:6", "7:161:7");
    const parted = (x: Roads) => partings(x).map((p) => [span(p.a), span(p.b)]);
    expect([span(r.a), span(r.b)]).toEqual(["2:58:1-2:58:20", "7:161:1-7:161:20"]);
    expect(parted(r)).toEqual([
      ["2:58:2-2:58:3", "7:161:2-7:161:4"],
      ["2:58:6-2:58:6", "7:161:7-7:161:7"],
      ["2:58:10-2:58:10", "7:161:11-7:161:12"],
      ["2:58:14-2:58:15", ""],
      ["2:58:18-2:58:19", "7:161:18-7:161:19"],
    ]);
    // The ayahs around them are alike too, and can be asked for.
    expect(r.wider).not.toBeNull();
    const all = roadsOf(alike, word("2:58:6"), word("7:161:7"), true)!;
    expect(all.a[0]).toBeLessThan(r.a[0]);
    expect(parted(all)).toEqual(expect.arrayContaining([...parted(r), ["", "7:162:4-7:162:4"]]));
  });

  it("nothing is lost and nothing is said twice: the pieces are the two places, word after word", () => {
    for (const [a, b] of [["2:58:6", "7:161:7"], ["2:48:12", "2:123:12"], ["23:83:2", "27:68:2"], ["55:46:1", "55:62:1"], ["26:69:1", "26:105:1"], ["6:151:18", "17:31:3"]] as const) {
      const r = roads(a, b);
      for (const side of ["a", "b"] as const) {
        expect(r.pieces[0]![side][0]).toBe(r[side][0]);
        expect(r.pieces[r.pieces.length - 1]![side][1]).toBe(r[side][1]);
        r.pieces.forEach((p, i) => i && expect(p[side][0]).toBe(r.pieces[i - 1]![side][1]));
      }
      // Shown once is only what is written the same in both.
      for (const p of r.pieces) if (p.kind === "one") for (let i = 0; i < p.a[1] - p.a[0]; i++) expect(alike.written(p.a[0] + i)).toBe(alike.written(p.b[0] + i));
    }
  });

  it("what comes after the same words is the parting itself", () => {
    const [p] = partings(roads("82:14:1", "83:23:1"));
    expect([span(p!.a), span(p!.b), p!.before]).toEqual(["82:14:1-82:14:1", "83:23:1-83:23:1", 4]);
  });

  it("a point at the beginning of an ayah: the end of the ayah before is where they part", () => {
    // «وإن ربك لهو العزيز الرحيم», and then another people each time.
    const r = roads("26:69:1", "26:105:1");
    expect(partings(r)[0]).toMatchObject({ a: [word("26:69:1"), word("26:69:1") + 1], b: [word("26:105:1"), word("26:105:1") + 1] });
    expect(r.pieces[1]!.kind).toBe("one");
  });

  it("two words are enough, though something else near by is more alike", () => {
    // «… الناس من» in al-Baqarah 207 and 200.
    const r = roads("2:207:4", "2:200:14");
    expect(r.pieces.filter((p) => p.kind === "one").map((p) => [span(p.a), span(p.b)])).toEqual([["2:207:2-2:207:3", "2:200:12-2:200:13"]]);
    expect([r.own.has(word("2:207:4")), r.own.has(word("2:200:14"))]).toEqual([true, true]);
  });

  it("two places of one passage are laid the right way round, with all that they share", () => {
    // Al-Khidr to Musa, al-Kahf 72 and 75: «ألم أقل إنك», «ألم أقل لك إنك».
    const r = roads("18:72:4", "18:75:4");
    expect(partings(r).map((p) => [span(p.a), span(p.b)]).slice(0, 2)).toEqual([["18:71:15-18:71:15", "18:74:16-18:74:16"], ["", "18:75:4-18:75:4"]]);
    expect(r.pieces.some((p) => p.kind === "one" && span(p.a) === "18:72:4-18:73:1" && span(p.b) === "18:75:5-18:76:1")).toBe(true);
  });

  it("a slip right before the words that both share is where they part, and what is before it only leads there", () => {
    // «وللدار الآخرة خير» in al-An'am 32, «والدار الآخرة خير» in al-A'raf 169.
    const r = roads("6:32:7", "7:169:34");
    expect(r.lead).toBe(true);
    expect(partings(r)[0]).toMatchObject({ a: [word("6:32:7"), word("6:32:7") + 1], b: [word("7:169:34"), word("7:169:34") + 1], before: 0 });
    const s = standing(alike, partings(r)[0]!)!;
    expect([s.inA.map(ayah), s.inB.map(ayah)]).toEqual([["6:32"], ["7:169"]]);
    // It is not in the way of a slip among the words themselves.
    expect(partings(roads("2:58:6", "7:161:7"))[0]).toMatchObject({ before: 1 });
  });

  it("the same words with one small sign more are a meeting of the two, and each keeps its own writing", () => {
    // «وما كانوا مهتدين» in al-Baqarah 16, «وما كانوآ أولياءه» in al-Anfal 34.
    const r = roads("2:16:11", "8:34:13");
    expect(r.pieces.map((p) => p.kind)).toEqual(["part", "one", "alike", "part"]);
    const same = r.pieces[2]!;
    expect(alike.written(same.a[0])).not.toBe(alike.written(same.b[0]));
    expect([r.own.has(same.a[0]), r.own.has(same.b[0])]).toEqual([false, false]);
    expect(partings(r)).toMatchObject([{ a: [word("2:16:11"), word("2:16:11") + 1], b: [word("8:34:13"), word("8:34:13") + 1], before: 2 }]);
  });

  it("a passage that is the same for longer than what is looked at parts where it really does", () => {
    // Iblis in al-Hijr and in Sad: the same words from «إلى يوم الدين» to «الوقت المعلوم», 25 of them.
    const r = roadsOf(alike, word("15:30:3"), word("38:74:4"), true)!;
    const at = partings(r).map((p) => [q.key(p.a[0]), q.key(p.b[0])]);
    expect(at).toContainEqual(["15:39:2", "38:82:2"]);
    expect(at).not.toContainEqual(["15:37:2", "38:80:2"]);
    for (const p of partings(r)) if (p.a[0] < p.a[1] && p.b[0] < p.b[1]) expect(alike.one(p.a[0], p.b[0]), `${q.key(p.a[0])} ${q.key(p.b[0])}`).toBe(false);
  });

  it("what is only written otherwise is no parting", () => {
    // «لكي لا يعلم» in an-Nahl 70, «لكيلا يعلم» in al-Hajj 5.
    const r = roads("16:70:14", "22:5:52");
    expect(r.pieces.some((p) => p.kind === "alike" && span(p.a) === "16:70:11-16:70:12" && span(p.b) === "22:5:50-22:5:50")).toBe(true);
    expect(partings(r).some((p) => p.a[0] === word("16:70:11"))).toBe(false);
  });

  it("places with nothing in common are no fork", () => {
    expect(roadsOf(alike, word("67:5:1"), word("112:2:1"))).toBeNull();
    expect(roadsOf(alike, word("2:255:9"), word("73:1:1"))).toBeNull();
  });

  it("any two words of the Quran are answered, at its two ends as well", () => {
    for (const [a, b] of [["1:1:1", "114:6:3"], ["1:2:1", "6:1:1"], ["114:1:1", "113:1:1"], ["2:282:1", "2:282:60"]] as const) expect(() => roadsOf(alike, word(a), word(b))).not.toThrow();
  });
});

describe("the signs, from the text alone", () => {
  const sign = (a: string, b: string, n: number) => {
    const s = standing(alike, partings(roads(a, b))[n]!)!;
    return [s.inA.map(ayah), s.inB.map(ayah)];
  };
  it("«وذلك الفوز العظيم» stands in an-Nisa 13 only, and without the waw in five places", () => {
    expect(sign("4:13:15", "9:89:9", 0)).toEqual([["4:13"], ["5:119", "9:89", "9:100", "61:12", "64:9"]]);
  });
  it("after «إني عامل»: «سوف» in Hud only, «فسوف» in al-An'am and az-Zumar; and that is a third road", () => {
    expect(sign("11:93:9", "39:39:9", 0)).toEqual([["11:93"], ["6:135", "39:39"]]);
    const r = roads("11:93:9", "39:39:9");
    expect(thirds(alike, r).map(ayah)).toEqual(["6:135"]);
    // From there one goes on to the third road.
    const [a, b] = withThird(r, thirds(alike, r)[0]!);
    expect([ayah(a), ayah(b)]).toEqual(["11:93", "6:135"]);
    expect(roadsOf(alike, Math.min(a, b), Math.max(a, b))).not.toBeNull();
  });
  it("«إليهم من» in Yusuf 109 only, «إليهم فاسألوا» in an-Nahl 43 and al-Anbiya 7", () => {
    expect(sign("12:109:9", "16:43:9", 0)).toEqual([["12:109"], ["16:43", "21:7"]]);
  });
  it("counts as a search of the whole text does", () => {
    // Every place of «الفوز العظيم», found by the letters alone.
    const bare = (t: string) => t.replace(/[^\u0621-\u064A\u0671]/g, "");
    const [x, y] = [bare(alike.written(word("4:13:17"))), bare(alike.written(word("4:13:18")))];
    const byLetters: number[] = [];
    for (let w = 0; w + 1 < q.words; w++) if (bare(alike.written(w)) === x && bare(alike.written(w + 1)) === y) byLetters.push(w);
    expect(byLetters.length).toBeGreaterThan(9);
    expect(alike.standing([word("4:13:17"), word("4:13:18")])).toEqual(byLetters);
  });
  it("the order of the letters is told only when it goes as the mushaf does", () => {
    expect(byAlphabet("فَكُلُوا۟", "وَكُلُوا۟")).toEqual(["ف", "و"]);
    expect(byAlphabet("وَكُلَا", "فَكُلَا")).toBeNull();
    // They part at their second letter; and a word that is the beginning of the other parts nowhere.
    expect(byAlphabet("يَعْمَلُونَ", "يَفْعَلُونَ")).toEqual(["ع", "ف"]);
    expect(byAlphabet("مِن", "مِنْهُمْ")).toBeNull();
  });
  it("a letter of the surah's name, and never one that points to the other surah", () => {
    expect(byName("وَكُلَا", "فَكُلَا", "البقرة", "الأعراف")).toEqual({ a: null, b: "ف" });
    expect(byName("فَكُلُوا۟", "وَكُلُوا۟", "البقرة", "الأعراف")).toBeNull();
  });
});

describe("the map of one's own forks", () => {
  const DAY = 86_400_000;
  const dayOf = (ms: number) => Math.floor(ms / DAY);
  const row = (here: string, there: string, count: number, last: number): ForkRow => ({ key: `${here}|${there}`, here, there, count, last });
  const spot = (key: string, last: number, more: Partial<Spot> = {}): Spot => ({ key, kind: "alert", reason: 3, count: 1, last, ...more });
  const none = new Set<number>();
  const map = (rows: ForkRow[], spots: Spot[], today: number, held = none) => forksOf(q, rows, spots, held, today, dayOf);

  it("slips between the same two ayahs are one fork, whichever way they went", () => {
    const [f, ...others] = map([row("2:58:6", "7:161:7", 2, 1), row("7:161:18", "2:58:18", 1, 2)], [], 9);
    expect(others).toEqual([]);
    expect(f).toMatchObject({ key: "2:58|7:161", a: word("2:58:18"), b: word("7:161:18"), from: 1, count: 3, last: 2, well: 0, back: 0 });
    expect(f!.at).toEqual([[word("2:58:6"), word("2:58:18")], [word("7:161:7"), word("7:161:18")]]);
    expect(forkKey(q, word("7:161:1"), word("2:58:19"))).toBe("2:58|7:161");
  });

  it("is crossed only when both ways were recited rightly, and settled on the second day", () => {
    const rows = [row("2:58:6", "7:161:7", 1, 10 * DAY)];
    const at = (here: number, there: number, today: number) => {
      const seen = (n: number) => (n ? { well: n, seen: (10 + (n === 1 ? 1 : 4)) * DAY } : {});
      const [f] = map(rows, [spot("2:58:6", 10 * DAY, seen(here)), spot("7:161:7", 10 * DAY, { count: 0, ...seen(there) })], today);
      return [f!.well, f!.back];
    };
    expect(at(0, 0, 10)).toEqual([0, 1]);
    expect(at(0, 0, 11)).toEqual([0, 0]);
    // One way alone is no crossing.
    expect(at(1, 0, 12)).toEqual([0, 0]);
    expect(at(1, 1, 12)).toEqual([1, 2]);
    expect(at(2, 1, 15)).toEqual([1, 0]);
    expect(at(2, 2, 15)).toEqual([2, null]);
  });

  it("a way through what is not held yet is not waited for", () => {
    const rows = [row("2:58:6", "7:161:7", 1, 0)];
    const spots = [spot("2:58:6", 0, { well: 2, seen: 5 * DAY }), spot("7:161:7", 0, { count: 0 })];
    expect(map(rows, spots, 9, new Set([q.ayahOf(word("2:58:6"))]))[0]).toMatchObject({ well: 2, back: null });
    expect(map(rows, spots, 9, new Set([q.ayahOf(word("2:58:6")), q.ayahOf(word("7:161:7"))]))[0]).toMatchObject({ well: 0, back: 0 });
  });

  it("those of today come first, then the ones that come later, and the settled last", () => {
    const rows = [row("2:58:6", "7:161:7", 1, 0), row("4:13:15", "9:89:9", 1, 5 * DAY), row("11:93:9", "39:39:9", 4, 0), row("2:48:12", "2:123:12", 1, 0)];
    const spots = [spot("2:58:6", 0), spot("4:13:15", 5 * DAY), spot("11:93:9", 0, { count: 4 }), spot("2:48:12", 0, { well: 2, seen: 4 * DAY })];
    expect(map(rows, spots, 5).map((f) => f.key)).toEqual(["11:93|39:39", "2:58|7:161", "4:13|9:89", "2:48|2:123"]);
  });

  it("both ways are recited, first the one that was slipped, from where one can be led into them; and no word twice", () => {
    const mayStop = stops(q, text);
    const f = map([row("7:161:7", "2:58:6", 1, 0)], [], 1);
    // To the stop after the point; and when it is known what is alike around it, through all of that.
    expect(waysThrough(q, f, mayStop).map(span)).toEqual(["7:161:1-7:161:18", "2:58:1-2:58:18"]);
    expect(waysThrough(q, f, mayStop, (a, b) => roadsOf(alike, a, b)).map(span)).toEqual(["7:161:1-7:161:20", "2:58:1-2:58:20"]);
    // Two forks that share a place: it is asked for once.
    const two = map([row("2:58:6", "7:161:7", 1, 0), row("2:58:18", "7:161:18", 1, 0), row("11:93:9", "39:39:9", 1, 0), row("6:135:7", "39:39:9", 1, 0)], [], 1);
    const ways = waysThrough(q, two, mayStop);
    expect(ways).toHaveLength(5);
    ways.forEach(([a, b], i) => ways.forEach(([c, d], j) => i !== j && expect(a < d && b > c).toBe(false)));
  });

  const sitting = (at: number, marks: Mark[], ...keys: Array<[string, string]>): SittingRecord => ({ at, ms: 1, way: "front", level: "sheikh", stretches: keys.map(([a, b]) => [word(a), word(b) + 1]), words: 40, marks, caught: [] });
  const slip = (here: string, there: string): Mark => ({ kind: "alert", words: [word(here)], reason: 3, sound: 0, heard: 0, there: word(there), fork: true, at: 0 });

  it("the other place comes back with the one that slipped, right after it, and both rest once both were right on two days", () => {
    const known = new Map<string, Spot>();
    const take = (r: SittingRecord) => spotsAfter(q, r, known, dayOf).forEach((x) => known.set(x.key, x));
    take(sitting(10 * DAY, [slip("2:58:6", "7:161:7")], ["2:58:1", "2:58:20"]));
    expect(known.get("7:161:7")).toMatchObject({ count: 0, with: "2:58:6", last: 10 * DAY });
    known.set("67:3:5", spot("67:3:5", 10 * DAY));
    const due = (day: number) => placesDue(q, [...known.values()], () => true, stops(q, text), day, dayOf).map((p) => span(p.words).split("-")[0]);
    expect(due(10)).toEqual([]);
    expect(due(11)).toEqual(["2:58:1", "7:161:1", "67:3:1"]);
    take(sitting(11 * DAY, [], ["2:58:1", "2:58:20"], ["7:161:1", "7:161:20"]));
    expect([known.get("2:58:6")!.well, known.get("7:161:7")!.well]).toEqual([1, 1]);
    expect(due(13)).toEqual(["67:3:1"]);
    take(sitting(14 * DAY, [], ["2:58:1", "2:58:20"], ["7:161:1", "7:161:20"]));
    expect(due(30)).toEqual(["67:3:1"]);
    // Slipped once more, both come back; and what slips there itself is counted there.
    take(sitting(31 * DAY, [slip("7:161:7", "2:58:6")], ["7:161:1", "7:161:20"]));
    expect(due(32).slice(0, 2)).toEqual(["7:161:1", "2:58:1"]);
    expect([known.get("7:161:7")!.count, known.get("2:58:6")!.count, known.get("2:58:6")!.well]).toEqual([1, 1, 0]);
  });
});

describe("before they are mixed up", () => {
  let all: Twin[];
  beforeAll(() => void (all = readTwins(readFileSync("public/data/hifz2/twins.txt", "utf8"))));

  it("the list: two places each, the first before the second, every two ayahs once, and all of them forks", () => {
    expect(all.length).toBeGreaterThan(3500);
    expect(all.every(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a < b && b < q.words)).toBe(true);
    expect(new Set(all.map(([a, b]) => forkKey(q, a, b))).size).toBe(all.length);
    expect(all.some(([a, b]) => q.ayahOf(a) === q.ayahOf(b))).toBe(false);
    for (let i = 0; i < all.length; i += 9) {
      const [a, b] = all[i]!;
      const at = `${q.key(a)} ${q.key(b)}`;
      const r = roadsOf(alike, a, b);
      expect(r, at).not.toBeNull();
      expect(partings(r!).some((p) => p.a[0] === a || p.b[0] === b), at).toBe(true);
    }
  });

  it("only what is held, and is not on the map already; five at a time, no ayah twice", () => {
    const juz30 = new Set(Array.from({ length: 6236 - q.surahAt[77]! }, (_, i) => q.surahAt[77]! + i));
    const mine = twinsOf(q, all, juz30, new Set());
    expect(mine.length).toBeGreaterThan(80);
    expect(mine.flat().every((w) => q.ref(w)[0] >= 78)).toBe(true);
    expect(twinsOf(q, all, juz30, new Set([forkKey(q, ...mine[0]!)]))).toEqual(mine.slice(1));
    const five = round(q, mine);
    expect(five).toHaveLength(ROUND);
    expect(five[0]).toEqual(mine[0]);
    expect(new Set(five.flat().map((w) => q.ayahOf(w))).size).toBe(ROUND * 2);
  });

  it("leaves the list once both were recited rightly in one sitting, and not before", () => {
    const pair: Twin = [word("2:58:6"), word("7:161:7")];
    const [one, two]: Array<[number, number]> = [[word("2:58:1"), word("2:58:20") + 1], [word("7:161:1"), word("7:161:20") + 1]];
    const left = (...sittings: Array<Partial<SittingRecord>>) => untried(q, [pair], sittings.map((x) => ({ way: "front" as const, stretches: [one, two], marks: [], ...x }))).length;
    expect(left()).toBe(1);
    expect(left({})).toBe(0);
    expect(left({ way: "silent" })).toBe(0);
    // One of them today and the other tomorrow shows nothing; nor does what was only told.
    expect(left({ stretches: [one] }, { stretches: [two] })).toBe(1);
    expect(left({ way: "prayed" }, { way: "person" })).toBe(1);
    // A slip in one of the two: it stays. A pause is no slip.
    const mark = (kind: Mark["kind"]): Mark => ({ kind, words: [word("7:161:12")], reason: 3, sound: 0, heard: 0, at: 0 });
    expect(left({ marks: [mark("alert")] })).toBe(1);
    expect(left({ marks: [mark("pause")] })).toBe(0);
  });
});
