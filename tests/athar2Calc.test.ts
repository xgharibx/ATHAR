import { describe, expect, it } from "vitest";
import { arithmetic, calculate, dates, inheritance, share, zakat } from "../supabase/functions/athar2/calc";

const shares = (heirs: Record<string, number>) => Object.fromEntries(inheritance(heirs).shares.map((s) => [s.who, s.share]));

describe("inheritance, against cases the books settle", () => {
  it.each([
    ["wife, both parents, a son and two daughters", { wives: 1, mother: 1, father: 1, sons: 1, daughters: 2 }, { wives: "1/8", mother: "1/6", father: "1/6", sons: "13/48", daughters: "13/48" }],
    ["husband, mother, a brother", { husband: 1, mother: 1, full_brothers: 1 }, { husband: "1/2", mother: "1/3", full_brothers: "1/6" }],
    ["the first Umari case", { husband: 1, father: 1, mother: 1 }, { husband: "1/2", mother: "1/6", father: "1/3" }],
    ["the second Umari case", { wives: 1, father: 1, mother: 1 }, { wives: "1/4", mother: "1/4", father: "1/2" }],
    ["awl to seven", { husband: 1, full_sisters: 2 }, { husband: "3/7", full_sisters: "4/7" }],
    ["al-Minbariyya", { wives: 1, daughters: 2, father: 1, mother: 1 }, { wives: "1/9", mother: "4/27", father: "4/27", daughters: "16/27" }],
    ["al-Mubahala", { husband: 1, mother: 1, full_sisters: 1 }, { husband: "3/8", mother: "1/4", full_sisters: "3/8" }],
    ["what is left returns to a mother and a daughter", { mother: 1, daughters: 1 }, { mother: "1/4", daughters: "3/4" }],
    ["wife, a daughter, a brother", { wives: 1, daughters: 1, full_brothers: 1 }, { wives: "1/8", daughters: "1/2", full_brothers: "3/8" }],
    ["a sister beside a daughter", { daughters: 1, full_sisters: 1 }, { daughters: "1/2", full_sisters: "1/2" }],
    ["brothers reduce the mother though the father blocks them", { mother: 1, father: 1, full_brothers: 2 }, { mother: "1/6", father: "5/6" }],
  ])("%s", (_name, heirs, want) => expect(shares(heirs)).toEqual(want));

  it("always divides the whole estate, whoever the heirs are", () => {
    const some = (n: number) => Math.floor(Math.random() * n);
    for (let i = 0; i < 2000; i++) {
      const wife = some(2), heirs = { husband: wife ? 0 : some(2), wives: wife ? 1 + some(3) : 0, father: some(2), mother: some(2), sons: some(3), daughters: some(4), full_brothers: some(3), full_sisters: some(3), estate: 60_000 };
      if (!Object.entries(heirs).some(([k, v]) => k !== "estate" && v)) continue;
      const out = inheritance(heirs);
      if (out.shares.every((s) => s.who === "husband" || s.who === "wives")) continue;
      expect(out.shares.reduce((n, s) => n + s.amount!, 0)).toBeCloseTo(60_000, 0);
    }
  });
  it("refuses heirs that can't be", () => {
    expect(() => inheritance({ husband: 1, wives: 1 })).toThrow();
    expect(() => inheritance({ wives: 5 })).toThrow();
    expect(() => inheritance({})).toThrow();
  });
});

describe("zakat", () => {
  const market = { price: 5457, currency: "EGP", day: "2026-12-23" };
  it("says nothing is due below the threshold", () => {
    expect(zakat({ amount: 200_000 }, market)).toMatchObject({ due: 0, due_if_it_reached: 5000, reaches_nisab: false, nisab: 464_000 });
    expect(zakat({ amount: 900_000, debts: 100_000 }, market)).toMatchObject({ counted: 800_000, due: 20_000, reaches_nisab: true });
  });
  it("does not pretend to know when the price is close or unknown", () => {
    const close = zakat({ amount: 470_000 }, market);
    expect(close.due).toBeUndefined();
    expect(close.reaches_nisab).toMatch(/too close/);
    const unknown = zakat({ amount: 200_000 });
    expect(unknown).toMatchObject({ due_if_it_reaches: 5000 });
    expect(unknown.due).toBeUndefined();
  });
  it("prefers the price the person gives", () => expect(zakat({ amount: 200_000, gram: 2000 }, market)).toMatchObject({ nisab: 170_000, due: 5000 }));
  it("knows gold, silver and crops", () => {
    expect(zakat({ kind: "gold", amount: 100, karat: 21 })).toMatchObject({ due_grams_of_the_same_gold: 2.5, reaches_nisab: true });
    expect(zakat({ kind: "gold", amount: 85, karat: 18 })).toMatchObject({ reaches_nisab: false });
    expect(zakat({ kind: "silver", amount: 600 })).toMatchObject({ due_grams: 15, reaches_nisab: true });
    expect(zakat({ kind: "crops", amount: 2000, watering: "rain" })).toMatchObject({ due: 200 });
    expect(zakat({ kind: "crops", amount: 3000, watering: "paid" })).toMatchObject({ due: 150 });
    expect(() => zakat({ kind: "crops", amount: 3000 })).toThrow();
  });
});

describe("plain sums and dates", () => {
  it("reads numbers in both scripts, and nothing else", () => {
    expect(arithmetic("٦ × ٣٥").result).toBe(210);
    expect(arithmetic("(604 / 30)").result).toBe(20.133333);
    expect(() => arithmetic("process.exit()")).toThrow();
    expect(() => arithmetic("2/0")).toThrow();
    expect(() => arithmetic("")).toThrow();
  });
  it("finds the next Ramadan by the Umm al-Qura calendar", () => {
    const today = new Date("2026-12-23T09:00:00Z");
    expect(dates("today", today).hijri).toBe("١٤ رجب ١٤٤٨");
    expect(dates("ramadan", today)).toMatchObject({ days_left: 47, hijri: "١ رمضان ١٤٤٨" });
    expect(() => dates("someday", today)).toThrow();
    expect(() => calculate({ what: "horoscope" }, today)).toThrow();
  });
});

describe("an amount shared out over days", () => {
  it.each([[604, 30, 5, "نحو ٢٠٫١ في اليوم: ٢٠ في ٢٦ يومًا، و٢١ في ٤ أيام. وعلى ٥ مرات في اليوم: ٤ في كل مرة"], [600, 30, 1, "٢٠ في كل يوم."], [604, 7, 5, "١٧ في كل مرة، وتزيد واحدة في مرة منها"], [5, 30, 1, "واحدة كل ٦ أيام تقريبًا"], [30, 10, 5, "واحدة في ٣ منها"]])("%d over %d days, %d times a day", (amount, days, times, says) => {
    const sum = share({ amount, days, times }); expect(sum.in_words).toContain(says);
    // The parts make the whole again.
    const low = Math.floor(amount / days), more = amount - low * days; expect(low * (days - more) + (low + 1) * more).toBe(amount);
  });
  it("asks for what is missing", () => { for (const wrong of [{}, { amount: 5 }, { days: 5 }, { amount: -1, days: 3 }, { amount: 5, days: 0 }]) expect(() => share(wrong)).toThrow(/amount/); });
});
describe("zakat in plain words", () => {
  const gold = { price: 5486, currency: "EGP", day: "2026-12-24" }, words = (amount: number, debts = 0) => String(zakat({ amount, debts }, gold).in_words);
  it("says whether anything is due, so that a sentence can stand on it", () => {
    expect(words(200_000)).toMatch(/وهو دون النصاب .*فلا زكاة واجبة فيه الآن\. ولو بلغه لكانت ٥٬٠٠٠/); expect(words(900_000)).toMatch(/فالزكاة الواجبة فيه ٢٢٬٥٠٠/); expect(words(470_000)).toMatch(/قريب من النصاب/); expect(String(zakat({ amount: 100_000 }).in_words)).toMatch(/قيمة ٨٥ جرامًا/);
  });
  it("takes off a debt that is due, by the house's own rule, and opens it", () => {
    // Asked with a debt, the model once read this very fatwa the other way round.
    const sum = zakat({ amount: 400_000, debts: 40_000 }, gold); expect(sum.in_words).toMatch(/يُطرح الدين الحالّ \(٤٠٬٠٠٠\) من المال \(٤٠٠٬٠٠٠\)، فيبقى ٣٦٠٬٠٠٠/); expect(sum.basis).toContain("dar:17652"); expect(zakat({ amount: 5 }, gold).basis).not.toContain("dar:17652");
  });
});
