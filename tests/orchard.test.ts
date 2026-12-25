/**
 * The reader's own trees on the rise beyond the bostan: what plants them, that they stay,
 * where they stand, and what the card says of them.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import shapes from "@/assets/garden/models.json";
import { HIZB, JUZ, NO_ORCHARD, VERSES, orchardKey, orchardOf, orchardPlants, type Planted } from "@/components/ufuq/garden/orchard";
import { AYAH, PALM, ROSE_BUSH, TREE, countAr } from "@/lib/arabicCount";

const { marks } = shapes.hill;
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const of = (verses: number, days = 0) => orchardPlants(orchardOf(verses, days));
const count = (plants: Planted[], kind: Planted["kind"], grown = false) => plants.filter((p) => p.kind === kind && (!grown || p.name.includes("-3"))).length;

describe("what plants the rise", () => {
  it("is nothing before the first verse and the first dhikr", () => {
    expect(orchardOf(0, 0)).toEqual(NO_ORCHARD);
    expect(of(0)).toHaveLength(0);
    for (const odd of [Number.NaN, -5, Number.POSITIVE_INFINITY]) expect(orchardOf(odd, odd)).toEqual(NO_ORCHARD);
  });

  it("begins with the first verse: a young palm and a young tree, that grow as it is read on", () => {
    expect(of(1).map((p) => p.name).sort()).toEqual(["orange-1", "palm-1"]);
    const ages = (verses: number, kind: string) => of(verses).find((p) => p.kind === kind && p.index === 0)!.name.match(/-(\d)/)![1];
    expect([1, 60, 105].map((v) => ages(v, "fruit"))).toEqual(["1", "2", "3"]);
    expect([1, 110, 209].map((v) => ages(v, "palm"))).toEqual(["1", "2", "3"]);
  });

  it("is a palm for every juz' and a tree for every hizb, all grown", () => {
    for (const juz of [1, 2, 7, 15, 29]) {
      const plants = of(Math.ceil(juz * JUZ));
      expect(count(plants, "palm", true)).toBe(juz);
      expect(count(plants, "fruit", true)).toBe(juz * 2);
    }
    const khatma = of(VERSES);
    expect(count(khatma, "palm", true)).toBe(30);
    expect(count(khatma, "fruit", true)).toBe(60);
    expect(Math.round(HIZB * 2)).toBe(Math.round(JUZ));
  });

  it("goes on past one khatma, and past two it is full", () => {
    expect(count(of(VERSES * 2), "palm", true)).toBe(60);
    expect(count(of(VERSES * 2), "fruit", true)).toBe(120);
    expect(orchardKey(orchardOf(VERSES * 9, 9999))).toBe(orchardKey(orchardOf(VERSES * 3, 400)));
  });

  it("is a rose bush for every day with dhikr", () => {
    expect([0, 1, 33].map((days) => count(of(0, days), "rose"))).toEqual([0, 1, 33]);
  });

  it("takes nothing away again: whatever stood there still stands, in its place, at least as grown", () => {
    let before = of(0);
    for (let verses = 1; verses < VERSES * 2; verses += 97) {
      const now = of(verses, Math.floor(verses / 60));
      const same = new Map(now.map((p) => [`${p.kind}/${p.index}`, p]));
      for (const old of before) {
        const p = same.get(`${old.kind}/${old.index}`)!;
        expect(p.at).toEqual(old.at);
        expect(p.size).toBe(old.size);
        if (old.kind !== "rose") expect(Number(p.name.match(/-(\d)/)![1])).toBeGreaterThanOrEqual(Number(old.name.match(/-(\d)/)![1]));
      }
      before = now;
    }
  });

  it("stores nothing of its own: it is told by what the app keeps already", () => {
    const growth = read("src/components/ufuq/garden/useGardenGrowth.ts");
    expect(growth).toContain("s.quranDailyAyahs");
    expect(growth).toContain("s.activity");
    // Both add up over every phone of one person.
    expect(read("src/lib/syncMerge.ts")).toMatch(/activity: "additiveCounter"[\s\S]*quranDailyAyahs: "additiveCounter"/);
  });
});

describe("where they stand", () => {
  const all = of(VERSES * 2, 200);

  it("is a place on the hill for each, and a picture of each", () => {
    expect([marks.palms.length, marks.fruit.length, marks.roses.length]).toEqual([60, 120, 120]);
    const [part] = shapes.hill.parts;
    const names = new Set(shapes.trees.parts.map((p) => p.name));
    const { scale } = shapes.hill;
    for (const { at: [u, v, s], name } of all) {
      expect(names, name).toContain(name);
      expect(u * scale + part!.ax).toBeGreaterThan(0);
      expect(u * scale + part!.ax).toBeLessThan(part!.w);
      expect(v * scale + part!.ay).toBeLessThan(part!.h);
      expect(s).toBeGreaterThan(1);
    }
  });

  it("hides neither the mosque nor much of the way up to it", () => {
    const [, door, metre] = marks.mosque as [number, number, number];
    const crowns = all.filter((p) => p.kind !== "rose").map(({ kind, at: [u, v, s], size }) => ({ u, v: v - (kind === "palm" ? 9.2 : 3.6) * s * size, r: (kind === "palm" ? 3.1 : 2.4) * s * size, foot: v }));
    // Its front, from one minaret to the other: no more than the tip of a frond before its steps.
    for (const c of crowns) expect(Math.abs(c.u) < 23 * metre && c.v - c.r < door - 2 * metre && c.foot > door + 1).toBe(false);
    // The stream stays in sight for the most part.
    const seen = marks.stream.filter(([u, v]) => !crowns.some((c) => c.foot > v! && Math.hypot(c.u - u!, c.v - v!) < c.r * 0.8));
    expect(seen.length).toBeGreaterThan(marks.stream.length * 0.7);
  });

  it("puts most of a first khatma where a phone shows it", () => {
    const shown = of(VERSES).filter((p) => p.at[0] > -108 && p.at[0] < 72);
    expect(shown.length).toBeGreaterThan(55);
  });

  it("is painted from the farthest to the nearest", () => {
    const depths = all.map((p) => p.at[2]);
    expect([...depths].sort((a, b) => a - b)).toEqual(depths);
  });
});

describe("the words on the card", () => {
  it("count as Arabic does", () => {
    expect([1, 2, 7, 30, 60].map((n) => countAr(n, PALM))).toEqual(["نخلة واحدة", "نخلتان", "٧ نخلات", "٣٠ نخلة", "٦٠ نخلة"]);
    expect([1, 2, 5, 14].map((n) => countAr(n, TREE))).toEqual(["شجرة واحدة", "شجرتان", "٥ أشجار", "١٤ شجرة"]);
    expect([1, 2, 10, 11].map((n) => countAr(n, ROSE_BUSH))).toEqual(["شجيرة ورد", "شجيرتا ورد", "١٠ شجيرات ورد", "١١ شجيرة ورد"]);
    expect(countAr(3, AYAH)).toBe("٣ آيات");
  });

  it("say what grows it, and promise no reward in the hereafter", () => {
    const home = read("src/components/ufuq/UfuqHome.tsx");
    const card = home.slice(home.indexOf("function OrchardLines"), home.indexOf("function GardenGrowthCard"));
    expect(card).toContain("نخلة لكل جزء تقرؤه، وشجرة لكل حزب، وشجيرة ورد لكل يوم تذكر الله فيه، وما غُرس يبقى");
    expect(card).not.toMatch(/الجنة|أجر|ثواب|حسنة/);
  });
});
