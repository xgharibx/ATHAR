/** «المفترق»: a slip is traced to the place it comes from, in the Quran's own words (src/hifz2/forks.ts). */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { GOING, QuranSounds } from "@/hifz2/ear/quran";
import { soundOf } from "@/hifz2/ear/sounds";
import { Forks } from "@/hifz2/forks";

let q: QuranSounds;
let forks: Forks;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  forks = new Forks(q);
});

const word = (key: string) => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number];
  return q.first(s, a) + w - 1;
};
/** The word's sounds with one of them said as another. */
function saidWith(key: string, from: string, to: string): number[] {
  const w = word(key);
  const at = q.formAt[w * 4 + GOING]!;
  const s = [...q.sounds.subarray(at, at + q.formLength[w * 4 + GOING]!)];
  const i = s.indexOf(soundOf(from));
  expect(i).toBeGreaterThanOrEqual(0);
  s[i] = soundOf(to);
  return s;
}

describe("a changed word", () => {
  it("«وكلوا» in al-Baqarah 58 comes from al-A'raf 161", () => {
    const f = forks.ofChange(word("2:58:6"), saidWith("2:58:6", "ف", "و"));
    expect(f && q.key(f.word)).toBe("7:161:7");
  });

  it("«واقتلوهم» has no twin among the words of 2:193", () => {
    expect(forks.ofChange(word("2:193:1"), saidWith("2:193:1", "ق", "ف"))).toBeNull();
  });

  it("the word itself, said as it is, is no slip at all", () => {
    const w = word("2:58:6");
    const at = q.formAt[w * 4 + GOING]!;
    expect(forks.ofChange(w, [...q.sounds.subarray(at, at + q.formLength[w * 4 + GOING]!)])).toBeNull();
  });
});

describe("words left out", () => {
  const gap = (from: string, n: number) => {
    const f = forks.ofGap(word(from), word(from) + n - 1);
    return f && q.key(f.word);
  };

  it("finds where the two sides stand together", () => {
    // «لا يقدرون على شيء مما كسبوا» in al-Baqarah 264; in Ibrahim 18 «لا يقدرون مما كسبوا على شيء».
    expect(gap("2:264:30", 2)).toBe("14:18:15");
    // «طوعًا وكرهًا» in Al Imran 83 stands between words that follow each other in Hud 123.
    expect(gap("3:83:11", 2)).toBe("11:123:5");
  });

  it("never names the place it stands in", () => {
    // «الصراط المستقيم» left out, and «صراط» after it sounds like the word left out.
    expect(gap("1:6:2", 2)).toBeNull();
    for (let w = 1; w < q.words - 4; w += 7) {
      const f = forks.ofGap(w, w + 1);
      if (f) expect(f.word < w || f.word > w + 2, q.key(w)).toBe(true);
    }
  });

  it("never claims a place that hangs on common words", () => {
    // «… السماوات والأرض، [والله على كل شيء شهيد]، إن …»: «والأرض إن» is in Luqman 26 too, and says nothing.
    expect(gap("85:9:7", 5)).toBeNull();
  });
});

describe("a slide into another surah", () => {
  it("is told exactly where the other way goes on, and only when the words before it are the same", () => {
    // «إن الأبرار لفي نعيم» in al-Infitar 13 and in al-Mutaffifin 22: the listener names a word near by.
    for (const near of ["83:22:4", "83:23:1", "83:23:3"]) {
      const f = forks.ofSlide(word("82:14:1"), word(near));
      expect(f && [q.key(f.word), f.same]).toEqual(["83:23:1", 4]);
    }
    expect(forks.ofSlide(word("82:14:1"), word("67:5:1"))).toBeNull();
  });
});
