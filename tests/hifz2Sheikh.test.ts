/**
 * «الحفظ والتسميع»: when to speak (src/hifz2/sheikh.ts). A reciter is played second by
 * second: what they say, where they stop, what the listener tells; and the sheikh
 * must wait, tap, say again, give, in that order and never sooner.
 */
import { describe, expect, it } from "vitest";
import { LETTER_CHANGED, SKIPPED, VOWEL_CHANGED } from "@/hifz2/ear/evidence";
import { ELSEWHERE, HIMSELF, MENDED, PLACE, SLIP, type EarEvent, type View } from "@/hifz2/ear/listener";
import { Sheikh, type Act, type Level } from "@/hifz2/sheikh";

/** Ayahs of ten words, a surah of a hundred. */
const words = {
  passage: true,
  next: (w: number) => (w < 199 ? w + 1 : -1),
  endsAyah: (w: number) => w % 10 === 9,
  endsSurah: (w: number) => w % 100 === 99,
  sameSurah: (a: number, b: number) => Math.floor(a / 100) === Math.floor(b / 100),
};

function reciter(level: Level = "sheikh", passage = true, mayStop?: (w: number) => boolean) {
  const sheikh = new Sheikh(level, { ...words, passage, mayStop });
  const acts: Array<Act & { at: number }> = [];
  let clock = 0;
  let quietSince = 0;
  let last = -1;
  /** The sound since the last three words that are known, and how many have been known since the last chat. */
  let talk = 0;
  let known = 0;
  const view = (off = false): View => ({
    words: Int32Array.from({ length: 200 }, (_, i) => i), state: new Uint8Array(200), now: clock / 20, last, from: 0, placed: true, off, noisy: false, quiet: Math.round((clock - quietSince) / 20), talk,
  });
  const take = (list: Act[]) => {
    for (const a of list) {
      acts.push({ ...a, at: clock });
      if (a.do === "recall" || a.do === "give") {
        // The voice takes a second.
        sheikh.speaks(true, clock);
        clock += 1000;
        sheikh.speaks(false, clock);
        quietSince = clock;
      }
    }
  };
  const pass = (ms: number, events: EarEvent[] = []) => {
    const end = clock + ms;
    take(sheikh.news(events, view(), clock));
    while (clock < end) {
      clock += 200;
      if ((clock / 200) % 2 === 0) take(sheikh.news([], view(), clock));
      take(sheikh.tick(clock));
    }
  };
  const event = (kind: number, word: number, reason = 0, sound = 0, heard = 0): EarEvent => ({ kind, word, reason, at: clock / 20, now: clock / 20, sound, heard });
  return {
    sheikh,
    acts,
    did: () => acts.map((a) => a.do),
    now: () => clock,
    /** Talk with someone, none of it a word of the Quran; and then a break in the talk. */
    chat(ms: number, then: number) {
      known = 0;
      for (let t = 0; t < ms; t += 400) {
        clock += 400;
        talk += 20;
        quietSince = clock;
        take(sheikh.news([], view(), clock));
        take(sheikh.tick(clock, true));
      }
      pass(then);
    },
    /** Say words `from`…`to`, two a second, with an ordinary breath now and then. */
    say(from: number, to: number) {
      for (let w = from; w <= to; w++) {
        clock += 500;
        last = w;
        if (++known > 2) talk = 20;
        quietSince = clock;
        take(sheikh.news([], view(), clock));
        take(sheikh.tick(clock));
        if (w % 4 === 3) pass(600);
      }
    },
    silence: (ms: number) => pass(ms),
    /** The voice sinks: words are still told, slowly, and between them the listener hears nobody. */
    murmur(from: number, to: number, each: number) {
      for (let w = from; w <= to; w++) {
        last = w;
        pass(each);
      }
    },
    told: (kind: number, word: number, reason = 0, sound = 0, heard = 0) => take(sheikh.news([event(kind, word, reason, sound, heard)], view(), clock)),
    begin: () => take(sheikh.news([event(PLACE, 0)], view(), clock)),
  };
}

describe("where one may stop", () => {
  it("he is as patient at a sign of the mushaf as at an ayah's end", () => {
    const stop = (mayStop?: (w: number) => boolean) => {
      const r = reciter("sheikh", true, mayStop);
      r.begin();
      r.say(0, 14);
      r.silence(3600);
      return r.did();
    };
    expect(stop()).toEqual(["tap"]);
    expect(stop((w) => w === 14)).toEqual([]);
  });
});

describe("a reciter who goes on is left alone", () => {
  it("also when their voice sinks so low that the listener takes it for silence: the words still come", () => {
    const r = reciter();
    r.begin();
    r.say(0, 12);
    r.murmur(13, 17, 1200);
    expect(r.did()).toEqual([]);
    // And when they do stop, it is noticed.
    r.silence(2500);
    expect(r.did()).toEqual(["tap"]);
  });

  it("says nothing through two ayahs with ordinary breaths", () => {
    const r = reciter();
    r.begin();
    r.say(0, 19);
    expect(r.acts).toEqual([]);
    expect(r.sheikh.moments).toEqual([]);
  });

  it("a listener that falls behind on a busy phone is no silence: the level of the sound has the last word", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    const now = r.now();
    // For six seconds nothing is told of; and there was a voice half a second ago, each time.
    for (let t = 200; t <= 6000; t += 200) expect(r.sheikh.tick(now + t, false, 350 + (t % 600))).toEqual([]);
    // Now it is quiet indeed.
    expect(r.sheikh.tick(now + 9000, false, 3000)).toEqual([{ do: "tap", second: false }]);
  });

  it("waits longer at the end of an ayah than inside it", () => {
    const { sheikh } = reciter();
    expect(sheikh.patience(false)).toBeGreaterThanOrEqual(1600);
    expect(sheikh.patience(true)).toBeGreaterThanOrEqual(4000);
  });

  it("does not disturb whoever stops at the end of a surah", () => {
    const r = reciter();
    r.begin();
    r.say(90, 99);
    r.silence(30_000);
    expect(r.acts).toEqual([]);
  });
});

describe("the ladder: wait, tap, the last words again, then the word", () => {
  it("climbs one rung at a time, each after three seconds more of silence", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    const stopped = r.now();
    r.silence(16_000);
    expect(r.did().slice(0, 3)).toEqual(["tap", "recall", "give"]);
    const [tap, recall, give] = r.acts as [Act & { at: number }, Act & { at: number }, Act & { at: number }];
    expect(tap.at - stopped).toBeGreaterThanOrEqual(1600);
    expect(recall.at - tap.at).toBeGreaterThanOrEqual(3000);
    expect(give.at - recall.at).toBeGreaterThanOrEqual(3000);
    expect(recall).toMatchObject({ words: [12, 13, 14] });
    expect(give).toMatchObject({ words: [15] });
  });

  it("stops at the rung where the reciter goes on, and remembers how far help went", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.silence(3000);
    r.say(15, 18);
    expect(r.did()).toEqual(["tap"]);
    expect(r.sheikh.moments).toMatchObject([{ cause: "silence", words: [15], rung: 1, ending: "mended" }]);
    expect(r.sheikh.open).toBeNull();
  });

  it("rests after a few words given to someone who says nothing", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.silence(60_000);
    expect(r.did().filter((d) => d === "give").length).toBe(3);
    expect(r.did().at(-1)).toBe("rest");
  });

  it("helps at once when asked, and skips the tap", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    const first = r.sheikh.help(r.now());
    expect(first).toEqual([{ do: "recall", words: [12, 13, 14] }]);
    r.sheikh.speaks(true, r.now());
    r.sheikh.speaks(false, r.now());
    expect(r.sheikh.help(r.now())).toEqual([{ do: "give", words: [15] }]);
  });
});

describe("whoever stops after an ayah may have finished", () => {
  it("is helped once when no passage was asked for, and then left alone", () => {
    const r = reciter("sheikh", false);
    r.begin();
    r.say(0, 19);
    r.silence(60_000);
    expect(r.did()).toEqual(["tap", "recall", "give", "rest"]);
    // Nothing was said after it: it is no stop.
    expect(r.sheikh.over()).toEqual([]);
  });

  it("but a stop in the middle of an ayah, or one they came out of, stays in the record", () => {
    const r = reciter("sheikh", false);
    r.begin();
    r.say(0, 9);
    r.silence(5200);
    r.say(10, 14);
    r.silence(3000);
    expect(r.sheikh.over()).toMatchObject([{ words: [10], ending: "mended" }, { words: [15] }]);
  });
});

describe("a slip", () => {
  it("is tapped at once, and nothing more is said when the reciter mends it", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(SLIP, 12, LETTER_CHANGED, 21, 27);
    expect(r.did()).toEqual(["tap"]);
    r.say(11, 13);
    r.told(MENDED, 12);
    r.say(14, 17);
    r.silence(1200);
    expect(r.did()).toEqual(["tap"]);
    expect(r.sheikh.moments).toMatchObject([{ cause: "slip", words: [12], ending: "mended", rung: 1 }]);
  });

  it("never brings a voice over the reciter: the last right words come when they stop", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(SLIP, 13, SKIPPED);
    r.say(15, 16);
    expect(r.did()).toEqual(["tap"]);
    r.silence(4000);
    expect(r.acts[1]).toMatchObject({ do: "recall", words: [10, 11, 12] });
  });

  it("is one alert for a whole leap, and for everything within two seconds", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(SLIP, 11, SKIPPED);
    r.told(SLIP, 12, SKIPPED);
    r.told(SLIP, 13, SKIPPED);
    expect(r.did()).toEqual(["tap"]);
    expect(r.sheikh.moments).toMatchObject([{ words: [11, 12, 13] }]);
  });

  it("is left for the record when the reciter went far past it", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(SLIP, 13, SKIPPED);
    r.say(15, 30);
    expect(r.sheikh.moments).toMatchObject([{ ending: "passed" }]);
    expect(r.did().filter((d) => d !== "tap" && d !== "recall")).toEqual([]);
  });

  it("put right by the reciter alone counts for nothing", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(HIMSELF, 12, LETTER_CHANGED);
    expect(r.acts).toEqual([]);
    expect(r.sheikh.moments).toEqual([]);
    expect(r.sheikh.caught).toEqual([12]);
  });

  it("said rightly after all is taken back", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(SLIP, 12, LETTER_CHANGED);
    r.sheikh.forgive(12);
    expect(r.sheikh.moments).toEqual([]);
    expect(r.sheikh.open).toBeNull();
  });
});

describe("a friend stops the reciter for a chat", () => {
  it("then nothing is said, however long the breaks in it; and once he recites again a stop is a stop", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.chat(20_000, 12_000);
    r.chat(4000, 30_000);
    expect(r.acts).toEqual([]);
    // He goes on: with the third word he is known to recite.
    r.say(15, 16);
    r.silence(8000);
    expect(r.acts).toEqual([]);
    r.say(17, 18);
    r.silence(8000);
    expect(r.did().slice(0, 2)).toEqual(["tap", "recall"]);
  });

  it("a few words to someone are no chat yet: he is waited for as always", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.chat(3000, 8000);
    expect(r.did()[0]).toBe("tap");
  });

  it("«ذكّرني» helps in any case", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.chat(20_000, 1000);
    expect(r.sheikh.help(r.now()).map((a) => a.do)).toEqual(["recall"]);
  });

  it("whoever slid to another surah is told, though nothing of it is known here", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(ELSEWHERE, 160);
    r.chat(9000, 8000);
    expect(r.did().slice(0, 2)).toEqual(["tap", "recall"]);
  });
});

describe("how strict", () => {
  it.each([
    ["gentle", 1],
    ["sheikh", 2],
    ["contest", 3],
  ] as Array<[Level, number]>)("%s speaks of %i of: a word left out, a letter, a vowel", (level, spoken) => {
    const r = reciter(level);
    r.begin();
    r.say(0, 14);
    r.told(SLIP, 2, SKIPPED);
    r.silence(200);
    r.say(15, 24);
    r.told(SLIP, 12, LETTER_CHANGED);
    r.say(25, 34);
    r.told(SLIP, 22, VOWEL_CHANGED);
    expect(r.sheikh.moments.filter((m) => m.cause === "slip").length).toBe(spoken);
    expect(r.sheikh.quietly.length).toBe(3 - spoken);
  });
});

describe("a slide into another place", () => {
  it("is told by its name, and is over when the reciter comes back", () => {
    const r = reciter();
    r.begin();
    r.say(0, 14);
    r.told(ELSEWHERE, 160);
    expect(r.did()).toEqual(["tap"]);
    expect(r.sheikh.open).toMatchObject({ cause: "elsewhere", there: 160, words: [15] });
    r.say(15, 16);
    expect(r.sheikh.moments).toMatchObject([{ ending: "mended" }]);
  });
});
