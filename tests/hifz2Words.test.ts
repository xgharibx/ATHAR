/**
 * «الحفظ والتسميع»: which word stands on which printed page, what an address asks for, what
 * was saved of the reciter's choices, and what is said of a mark. What was said by
 * the reciter is only ever shown in the Quran's own words.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Capacitor } from "@capacitor/core";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ANOTHER, LETTER_CHANGED, SKIPPED, VOWEL_CHANGED } from "@/hifz2/ear/evidence";
import { soundOf } from "@/hifz2/ear/sounds";
import { bringLetters, pagesToday } from "@/hifz2/letters";
import { againAddress, readTarget } from "@/hifz2/plan";
import { SELF } from "@/hifz2/record";
import { countPlaces, countWords, explain, howLong } from "@/hifz2/say";
import { DEFAULTS, readSettings } from "@/hifz2/settings";
import { stops } from "@/hifz2/silent";
import type { Row } from "@/hifz2/tend/useTend";
import { byPrint, loadPages, loadSounds, pageOfWord, signAfter, timedAs, written, type Quran } from "@/hifz2/words";
import type { Q2Meta } from "@/quran2/data/meta";
import { ayahText, parseTanzil } from "@/quran2/data/text";
import { useQ2Store } from "@/quran2/store";

let quran: Quran;
beforeAll(async () => {
  // The app's own files, from the disk.
  vi.stubGlobal("fetch", async (url: string) => new Response(new Uint8Array(readFileSync(`public${url}`))));
  const q = await loadSounds();
  quran = {
    q,
    meta: JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta,
    text: parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8")),
    pages: await loadPages(),
  };
});
const word = (key: string) => {
  const [s, a, w] = key.split(":").map(Number) as [number, number, number];
  return quran.q.first(s, a) + w - 1;
};

describe("the printed pages", () => {
  it("begin where the Madina mushaf's do, word by word", () => {
    const { q, pages } = quran;
    expect([1, 2, 3, 9, 562, 582, 604].map((p) => q.key(pages[p - 1]!))).toEqual(["1:1:1", "2:1:1", "2:6:1", "2:58:1", "67:1:1", "78:1:1", "112:1:1"]);
    for (let p = 1; p <= 604; p++) {
      expect(pages[p]!).toBeGreaterThan(pages[p - 1]!);
      expect(pageOfWord(pages, pages[p - 1]!)).toBe(p);
      expect(pageOfWord(pages, pages[p]! - 1)).toBe(p);
    }
  });

  it("hold every word the layout prints", () => {
    const layout = JSON.parse(gunzipSync(readFileSync("public/data/quran2/madina-layout.json.gz")).toString()) as Array<Array<[string, Array<[number, number, string]>]>>;
    layout.forEach((page, i) => {
      for (const [key, words] of page) for (const [n] of words) if (n) expect(pageOfWord(quran.pages, word(`${key}:${n}`))).toBe(i + 1);
    });
  });
});

describe("the letters of today's pages", () => {
  const ayah = (s: number, a: number) => quran.q.surahAt[s - 1]! + a - 1;
  const row = (part: Row["part"], left: Row["left"]): Row => ({ part, all: left, left, seconds: 60, done: 0 });

  it("are those of what is still to be recited: the night's first, then the day's, each once", () => {
    const w = word("2:255:1");
    const rows = [row("near", [[ayah(114, 1), ayah(114, 6) + 1]]), row("cycle", [[ayah(67, 1), ayah(68, 16)]]), row("weak", [[w, w + 1]]), row("cycle", [])];
    expect(pagesToday(quran, { rows, night: { left: [[ayah(78, 1), ayah(78, 40) + 1]], until: 0, seconds: 0 } })).toEqual([582, 583, 604, 562, 563, 564, 42]);
    expect(pagesToday(quran, { rows: [], night: null })).toEqual([]);
  });

  it("are fetched on phones only, and not for those who switched it off", async () => {
    const asked: string[] = [];
    const files = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string) => (/^https:/.test(url) ? (asked.push(url.split("/").at(-1)!), new Response(new Uint8Array(4))) : files(url)));
    const day = { rows: [row("cycle", [[ayah(67, 1), ayah(68, 16)]])], night: null };
    const phone = vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(false);
    try {
      await bringLetters(quran, day);
      phone.mockReturnValue(true);
      useQ2Store.getState().setPrefs({ autoMadinaFonts: false });
      await bringLetters(quran, day);
      expect(asked).toEqual([]);
      useQ2Store.getState().setPrefs({ autoMadinaFonts: true });
      await bringLetters(quran, day);
      expect(asked.sort()).toEqual(["p562.woff2", "p563.woff2", "p564.woff2"]);
    } finally {
      phone.mockRestore();
      vi.stubGlobal("fetch", files);
    }
  });
});

describe("an ayah word by word", () => {
  it("is the text as it stands, with its signs of stopping, in every ayah", () => {
    const { q, text } = quran;
    for (const s of text.surahs) {
      for (const x of s.ayahs) {
        const from = q.first(s.id, x.a);
        const words = Array.from({ length: q.after(s.id, x.a) - from }, (_, i) => from + i);
        const all = words.map((w) => [written(quran, w), signAfter(quran, w)].filter(Boolean).join(" ")).join(" ");
        if (all !== ayahText({ ...x, before: undefined })) expect(`${s.id}:${x.a} ${all}`).toBe(ayahText({ ...x, before: undefined }));
      }
    }
  });
});

describe("the words of a recitation as they are timed", () => {
  const times = (n: number) => Array.from({ length: n }, (_, i): [number, number, number] => [i + 1, i, i + 1]);
  it("have the mushaf's own numbers, also where two of its words are timed as one", () => {
    // «فَمَنۢ بَدَّلَهُۥ بَعْدَ مَا سَمِعَهُۥ»: fourteen words in the mushaf, thirteen in the timings.
    expect(byPrint(quran.q, 2, 181, times(13)).map((x) => x[0])).toEqual([1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect([1, 3, 4, 5, 14].map((n) => timedAs(quran.q, [2, 181, n], times(13)))).toEqual([1, 3, 3, 4, 13]);
    // Timed by the mushaf's numbers already, or an ayah like any other.
    expect(byPrint(quran.q, 37, 130, times(4)).map((x) => x[0])).toEqual([1, 2, 3, 4]);
    expect(timedAs(quran.q, [2, 180, 9], times(5))).toBe(9);
  });
});

describe("the four words Tanzil writes together with the one before", () => {
  it.each([
    ["2:181:3", "2:181:4"],
    ["37:130:3", "37:130:4"],
  ])("%s and %s are shown each by itself", (a, b) => {
    const [s, y] = a.split(":").map(Number) as [number, number];
    const joined = quran.text.surahs[s - 1]!.ayahs[y - 1]!.words.find((w) => w.text.includes(" "))!.text;
    expect(`${written(quran, word(a))} ${written(quran, word(b))}`).toBe(joined);
  });
});

describe("what an address asks for", () => {
  const read = (search: string) => readTarget(quran.q, quran.pages, new URLSearchParams(search));

  it("a surah, some of its ayahs, a page, words, or nothing", () => {
    const { q, pages } = quran;
    expect(read("")).toEqual({ way: "front", ranges: null, again: false });
    expect(read("s=67")).toEqual({ way: "front", ranges: [[q.first(67, 1), q.after(67, 30)]], again: false });
    expect(read("s=67&from=3&to=5&way=silent")).toEqual({ way: "silent", ranges: [[q.first(67, 3), q.after(67, 5)]], again: false });
    expect(read("page=562").ranges).toEqual([[pages[561]!, pages[562]!]]);
    const again: Array<[number, number]> = [[100, 120], [300, 306]];
    expect(read(againAddress(again, "silent").split("?")[1]!)).toEqual({ way: "silent", ranges: again, again: true });
  });

  it("nothing that is not there", () => {
    const { q } = quran;
    expect(read("s=67&from=0&to=99").ranges).toEqual([[q.first(67, 1), q.after(67, 30)]]);
    for (const bad of ["s=115", "s=x", "page=605", "r=9-3", "r=1-99999", "r=5-9.7-12", "r=a-b"]) expect(read(bad).ranges, bad).toBeNull();
    // A wird may go on from the end of the mushaf to its beginning.
    expect(read("r=77000-77433.0-40").ranges).toEqual([[77_000, 77_433], [0, 40]]);
    // In the mind there is no voice to be found by: without a passage it is said aloud.
    expect(read("way=silent").way).toBe("front");
  });
});

describe("the reciter's choices", () => {
  it("are read back, and only when they make sense", () => {
    expect(readSettings(null)).toEqual(DEFAULTS);
    expect(readSettings("not json")).toEqual(DEFAULTS);
    expect(readSettings(JSON.stringify({ way: "silent", level: "contest", voice: false, reciter: 9, noticed: true, passage: [2, 1, 5], away: true, plan: { minutes: 25, cycle: 14, fresh: "half", order: "front" } }))).toEqual({ ...DEFAULTS, way: "silent", level: "contest", voice: false, reciter: 9, noticed: true, passage: [2, 1, 5], away: true, plan: { minutes: 25, cycle: 14, fresh: "half", order: "front" } });
    expect(readSettings(JSON.stringify({ way: "loud", level: 7, voice: "yes", reciter: "x", noticed: 1, passage: [200, 5, 1], away: "no", plan: { cycle: 3 } }))).toEqual(DEFAULTS);
    // The prayers, Ramadan and the daily word: each only as it can be.
    expect(readSettings(JSON.stringify({ praying: { prayers: ["witr", "duha", "noon"], length: "long" }, arda: { year: 1448, times: 2 }, ring: { after: "Maghrib" } }))).toMatchObject({ praying: { prayers: ["duha", "witr"], length: "long" }, arda: { year: 1448, times: 2 }, ring: { after: "Maghrib" } });
    expect(readSettings(JSON.stringify({ praying: { prayers: [], length: "huge" }, arda: { year: "x" }, ring: { at: "25:00" } }))).toMatchObject({ praying: { prayers: [], length: "usual" }, arda: null, ring: null });
    expect(readSettings(JSON.stringify({ ring: { at: "21:30" } })).ring).toEqual({ at: "21:30" });
    expect(readSettings(JSON.stringify({ plan: { minutes: 900, cycle: 3, fresh: "ten", order: 1 } })).plan).toEqual({ minutes: 180, cycle: null, fresh: "none", order: "back" });
  });
});

describe("a step of the silent way", () => {
  it("ends at a place to stop, or with the ayah, and not at «لا»", () => {
    const ends = stops(quran.q, quran.text);
    const steps = (s: number, a: number) => {
      const out: number[] = [];
      for (let w = quran.q.first(s, a); w < quran.q.after(s, a); w++) if (ends(w)) out.push(w - quran.q.first(s, a) + 1);
      return out;
    };
    expect(steps(112, 1)).toEqual([4]);
    // Ayat al-Kursi: its pause marks, and its end.
    const kursi = quran.text.surahs[1]!.ayahs[254]!.words;
    expect(steps(2, 255)).toEqual(kursi.filter((w, i) => i === kursi.length - 1 || /[\u06D6-\u06D8\u06DA\u06DB]/.test(w.after ?? "")).map((w) => w.n));
    expect(steps(2, 255).length).toBeGreaterThan(6);
  });
});

describe("a mark in words", () => {
  const say = (m: Partial<Parameters<typeof explain>[1]>) => explain(quran, { words: [word("2:58:6")], reason: LETTER_CHANGED, sound: soundOf("ف"), heard: soundOf("و"), ...m });

  it("shows what was said from the place it came from", () => {
    const x = say({ there: word("7:161:7") });
    expect(x).toMatchObject({ said: written(quran, word("7:161:7")), here: written(quran, word("2:58:6")), fromName: "الأعراف ١٦١" });
  });

  it("names the sound when what was said is no word of the Quran, and never writes such a word", () => {
    expect(say({})).toMatchObject({ said: null, line: "سمعتُ الواو مكان الفاء في " });
    expect(say({ reason: VOWEL_CHANGED, sound: soundOf("ِ"), heard: soundOf("َ") })).toMatchObject({ said: null, line: "سمعتُ الفتح مكان الكسر في " });
    expect(say({ reason: ANOTHER })).toMatchObject({ said: null, line: "سمعتُ كلمة أخرى مكان " });
    // Several words at once: no letter is named.
    expect(say({ words: [6, 7, 8].map((n) => word(`2:58:${n}`)) })).toMatchObject({ said: null, line: "سمعتُ كلمات أخرى مكان " });
  });

  it("counts words left out as Arabic does", () => {
    const words = (n: number) => Array.from({ length: n }, (_, i) => word("2:58:2") + i);
    expect(say({ reason: SKIPPED, words: words(1) }).line).toBe("فاتتك كلمة: ");
    expect(say({ reason: SKIPPED, words: words(2) }).line).toBe("فاتتك كلمتان: ");
    expect(say({ reason: SKIPPED, words: words(6) })).toMatchObject({ line: "فاتتك ٦ كلمات: " });
    expect(say({ reason: SKIPPED, words: words(6) }).here.split(" ")).toHaveLength(4);
    expect([1, 2, 3, 10, 11].map((n) => countWords(n))).toEqual(["كلمة", "كلمتان", "٣ كلمات", "١٠ كلمات", "١١ كلمة"]);
    expect([1, 2, 3, 10, 12].map(countPlaces)).toEqual(["الموضع وحده", "الموضعين وحدهما", "المواضع الثلاثة وحدها", "المواضع العشرة وحدها", "المواضع الـ١٢ وحدها"]);
    expect([1, 2, 7, 40, 60, 130, 700].map((s) => howLong(s * 1000))).toEqual(["ثانية", "ثانيتين", "٧ ثوانٍ", "٤٠ ثانية", "دقيقة", "دقيقتين", "١٢ دقيقة"]);
  });

  it("never says that anyone forgot or failed", () => {
    const all = [say({}), say({ reason: SELF }), say({ reason: ANOTHER }), say({ reason: SKIPPED })].map((x) => x.line).join(" ");
    const pages = ["pages/Home", "pages/Recite", "pages/Record", "parts/MomentCard", "parts/LadderSheet", "parts/PassageSheet", "parts/EarCard", "pages/Forks", "pages/Fork", "parts/Road", "parts/ForkRing", "say"].map((f) => readFileSync(`src/hifz2/${f}.ts${f === "say" ? "" : "x"}`, "utf8")).join(" ");
    expect(all + pages).not.toMatch(/نسيت|نسيان|فشل|خطأ فادح|غلط/);
  });
});
