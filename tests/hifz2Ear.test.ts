/**
 * «الحفظ والتسميع»: the listener (src/hifz2/ear) on recorded inputs. Its twin in the Android app is
 * held to the same file by ListenerTest.java, so the two cannot drift apart. Also the
 * Quran's sound file, and the way sound is brought down to 16 kHz.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { Atlas } from "@/hifz2/ear/atlas";
import { Evidence } from "@/hifz2/ear/evidence";
import { Hearing } from "@/hifz2/ear/hearing";
import { Listener, SAID, SLIP, WRONG } from "@/hifz2/ear/listener";
import { ALONE, BASMALA, ENDING, GOING, ISTIADHA, QuranSounds, STARTING } from "@/hifz2/ear/quran";
import { Resampler } from "@/hifz2/ear/resample";
import { CLASSES, soundOf } from "@/hifz2/ear/sounds";
import { written } from "@/hifz2/words";
import { parseTanzil } from "@/quran2/data/text";

let q: QuranSounds;
let atlas: Atlas;
let table: Evidence;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  atlas = new Atlas(q);
  table = Evidence.read(readFileSync("public/data/hifz2/voices.txt", "utf8"), q);
});

type Clip = { name: string; from: number; to: number; frames: number; lp: Float32Array; loud: Uint8Array; again: Map<string, Float32Array | null> };

function clips(): Clip[] {
  const b = gunzipSync(readFileSync("tests/fixtures/hifz2/ear.bin.gz"));
  let p = 0;
  const u8 = () => b[p++]!;
  const u32 = () => ((p += 4), b.readUInt32LE(p - 4));
  const bytes = (n: number) => ((p += n), b.subarray(p - n, p));
  const sounds = (frames: number) => Float32Array.from(bytes(frames * CLASSES), (v) => -v / 16);
  return Array.from({ length: u8() }, () => {
    const name = bytes(u8()).toString();
    const [from, to, frames] = [u32(), u32(), u32()];
    const lp = sounds(frames);
    const loud = Uint8Array.from(bytes(frames));
    const again = new Map<string, Float32Array | null>();
    for (let n = u32(); n > 0; n--) {
      const [a, z, view, there] = [u32(), u32(), u8(), u8()];
      again.set(`${a}-${z}-${view}`, there ? sounds(z - a) : null);
    }
    return { name, from, to, frames, lp, loud, again };
  });
}

describe("the listener gives the recorded answers", () => {
  const expected = readFileSync("tests/fixtures/hifz2/ear.expected.txt", "utf8").trim().split(/\r?\n/);
  const recorded: string[] = [];

  it.each(clips().map((c) => [c.name, c] as const))("%s", async (name, c) => {
    const l = new Listener(q, atlas, table);
    // It must ask to hear the same moments again as it did then.
    const asked: string[] = [];
    l.second = async (from, to, view) => {
      const key = `${from}-${to}-${view}`;
      asked.push(key);
      expect([...c.again.keys()]).toContain(key);
      return c.again.get(key) ?? null;
    };
    l.loud = (t) => -c.loud[t]! / 2;
    if (c.to > c.from) l.listenTo(Int32Array.from({ length: c.to - c.from }, (_, i) => c.from + i));
    else l.listenAnywhere();
    const told: string[] = [];
    /** When each word came back on the page. */
    const shown = new Map<number, number>();
    for (let t = 0; t < c.frames; t += 20) {
      const n = Math.min(20, c.frames - t);
      await l.hear(c.lp, t, n);
      l.peek(c.lp, t + n, Math.min(15, c.frames - t - n));
      l.view.words.forEach((w, i) => l.view.state[i] === SAID && !shown.has(w) && shown.set(w, t + n));
      for (const e of l.drain()) told.push([name, e.kind, q.key(e.word), e.reason, e.at, e.now, e.sound, e.heard, e.as ? e.as.join(".") : "-"].join(" "));
    }
    for (const r of l.recited()) {
      told.push([name, "recited", r.words.length, q.key(r.words[0]!), [...r.state].join(""), [...r.at].join(".")].join(" "));
      told.push([name, "walk", ...[...r.walk!.word].map((w, i) => `${w}.${r.walk!.time[i]}.${r.walk!.verdict[i]}`)].join(" "));
      told.push([name, "shown", [...r.words].map((w) => shown.get(w) ?? -1).join(".")].join(" "));
    }
    recorded.push(...told);
    if (process.env.RECORD_EAR) writeFileSync("tests/fixtures/hifz2/ear.expected.txt", `${recorded.join("\n")}\n`);
    else expect(told).toEqual(expected.filter((x) => x.startsWith(`${name} `)));
    expect(asked).toEqual([...c.again.keys()]);
  });
});

describe("a lesson's turns", () => {
  /** One recitation of an ayah taken as a lesson takes it, phrase by phrase: from which frame each turn begins, and its words. */
  const TURNS: Array<[number, number, number]> = [[0, 1, 7], [440, 8, 13], [700, 14, 18], [1200, 19, 20]];
  async function turns(): Promise<string[]> {
    const c = clips().find((x) => x.name === "hifz-train-036")!;
    const l = new Listener(q, atlas, table);
    l.second = async (from, to, view) => c.again.get(`${from}-${to}-${view}`) ?? null;
    l.loud = (t) => -c.loud[t]! / 2;
    const words = (from: number, to: number) => Int32Array.from({ length: to - from + 1 }, (_, i) => q.first(2, 58) + from - 1 + i);
    const told: string[] = [];
    const over = () => {
      for (const r of l.recited()) told.push(`recited ${r.words.length} ${q.key(r.words[0]!)} ${[...r.state].join("")} ${[...r.at].join(".")}`);
    };
    l.listenTo(words(TURNS[0]![1], TURNS[0]![2]));
    for (let t = 0; t < c.frames; t += 20) {
      const next = TURNS.find((x) => x[0] === t && t > 0);
      if (next) {
        over();
        l.turnTo(words(next[1], next[2]));
        told.push(`turn ${l.view.words.length} ${l.view.last}`);
      }
      await l.hear(c.lp, t, Math.min(20, c.frames - t));
      l.peek(c.lp, t + 20, Math.min(15, Math.max(0, c.frames - t - 20)));
      for (const e of l.drain()) told.push([e.kind, q.key(e.word), e.reason, e.at, e.now, e.sound, e.heard, e.as ? e.as.join(".") : "-"].join(" "));
    }
    over();
    return told;
  }

  it("begin anew with other words, in the same sound", async () => {
    const told = await turns();
    if (process.env.RECORD_TURNS) writeFileSync("tests/fixtures/hifz2/turns.expected.txt", `${told.join("\n")}\n`);
    expect(told).toEqual(readFileSync("tests/fixtures/hifz2/turns.expected.txt", "utf8").trim().split(/\r?\n/));
    // Each turn has its own words, all of them said, and rightly.
    const recited = told.filter((x) => x.startsWith("recited ")).map((x) => x.split(" "));
    expect(recited.map((r) => `${r[2]} ${r[3]}`)).toEqual(TURNS.map(([, from, to]) => `2:58:${from} ${"1".repeat(to - from + 1)}`));
  });
});

/** What the model gives for these words when each sound of them is heard as clearly as can be: its frames, and after them a second and a half of silence. */
function clearly(...parts: Array<[from: number, to: number]>): Float32Array {
  const frames: number[] = [];
  for (const [from, to] of parts) {
    for (let w = from; w < to; w++) {
      const f = w * 4 + (to - from === 1 ? ALONE : w === from ? STARTING : w === to - 1 ? ENDING : GOING);
      for (let i = 0; i < q.formLength[f]!; i++) frames.push(...Array<number>(4).fill(q.sounds[q.formAt[f]! + i]!), 0);
    }
    frames.push(...Array<number>(30).fill(0));
  }
  frames.push(...Array<number>(45).fill(0));
  const lp = new Float32Array(frames.length * CLASSES).fill(-12);
  frames.forEach((c, t) => (lp[t * CLASSES + c] = -0.001));
  return lp;
}
/** «1:1:1 1111»: the first word of what was recited, and how each of its words came out. */
const said = (l: Listener) => l.recited().map((r) => `${q.key(r.words[0]!)} ${[...r.state].join("")}`).join(" | ");
const ayah = (s: number, a: number): [number, number] => [q.first(s, a), q.after(s, a)];
const wordsOf = ([from, to]: [number, number]) => Int32Array.from({ length: to - from }, (_, i) => from + i);

describe("words that are said before reciting, and are Quran as well", () => {
  async function hear(words: [number, number], lp: Float32Array): Promise<string> {
    const l = new Listener(q, atlas, table);
    l.listenTo(wordsOf(words));
    const frames = lp.length / CLASSES;
    for (let t = 0; t < frames; t += 20) await l.hear(lp, t, Math.min(20, frames - t));
    return said(l);
  }
  const basmala = (): [number, number] => [q.words + ISTIADHA, q.words + ISTIADHA + BASMALA];

  it("belong to the passage where it asks for them: the first ayah of al-Fatiha, its third, and «الرحمن»", async () => {
    expect(await hear(ayah(1, 1), clearly(ayah(1, 1)))).toBe("1:1:1 1111");
    expect(await hear(ayah(1, 3), clearly(ayah(1, 3)))).toBe("1:3:1 11");
    expect(await hear(ayah(55, 1), clearly(ayah(55, 1)))).toBe("55:1:1 1");
    expect(await hear([q.first(1, 1), q.after(1, 2)], clearly(ayah(1, 1), ayah(1, 2)))).toBe("1:1:1 11111111");
  });

  it("and are set aside before any other", async () => {
    expect(await hear(ayah(112, 1), clearly(basmala(), ayah(112, 1)))).toBe("112:1:1 1111");
    expect(await hear(ayah(1, 2), clearly([q.words, q.words + ISTIADHA], basmala(), ayah(1, 2)))).toBe("1:2:1 1111");
  });
});

describe("«قلتُها صحيحة»", () => {
  it("what someone's tongue does with a sound is believed from then on, and nothing else is", async () => {
    // «ومن يرد ثواب الدنيا نؤته منها», by someone who says «تواب»: a word of the Quran as well, so it is told.
    const [THAA, TAA] = [soundOf("ث"), soundOf("ت")];
    const words: [number, number] = [q.first(3, 145) + 10, q.first(3, 145) + 16];
    const lp = clearly(words);
    const frames = lp.length / CLASSES;
    let turned = 0;
    for (let t = 0; t < frames; t++) {
      if (lp[t * CLASSES + THAA]! < -1) continue;
      lp[t * CLASSES + THAA] = -12;
      lp[t * CLASSES + TAA] = -0.001;
      turned++;
    }
    expect(turned).toBe(4);
    const listen = async (...believed: Array<[number, number]>) => {
      const l = new Listener(q, atlas, table);
      l.second = async (from, to) => lp.slice(from * CLASSES, to * CLASSES);
      l.listenTo(wordsOf(words));
      for (const [sound, heard] of believed) l.believe(sound, heard);
      // It stays from one turn of a lesson to the next.
      l.turnTo(wordsOf(words));
      for (let t = 0; t < frames; t += 20) await l.hear(lp, t, Math.min(20, frames - t));
      const slips = l.drain().filter((e) => e.kind === SLIP).map((e) => `${q.key(e.word)} ${e.sound}>${e.heard}`);
      return `${said(l)}, ${slips.join(", ") || "no slip"}`;
    };
    const slip = `3:145:11 11${WRONG}111, 3:145:13 ${THAA}>${TAA}`;
    expect(await listen()).toBe(slip);
    // Another sound of theirs says nothing of this one.
    expect(await listen([soundOf("ر"), soundOf("غ")], [THAA, soundOf("ف")])).toBe(slip);
    expect(await listen([THAA, TAA])).toBe("3:145:11 111111, no slip");
  });
});

describe("the page", () => {
  const lines = readFileSync("tests/fixtures/hifz2/ear.expected.txt", "utf8").trim().split(/\r?\n/).map((l) => l.split(" "));
  const of = (name: string, what: string, field: number) => lines.find((l) => l[0] === name && l[1] === what)![field]!;

  it("shows a word as it has been said, and never one that is about to be asked for", () => {
    for (const name of new Set(lines.map((l) => l[0]!))) {
      const said = of(name, "recited", 5).split(".").map(Number);
      const shown = of(name, "shown", 2).split(".").map(Number);
      const state = of(name, "recited", 4);
      // The words said rightly, once the place is known: not as soon as they begin, and not long after the next one has
      // begun. (What is shown rests on fifteen frames more than the ones settled so far.)
      const right = [...state].map((_, i) => i).filter((i) => i > 8 && state[i] === "1" && said[i + 1]! > 0);
      expect(right.length, name).toBeGreaterThan(8);
      expect(Math.min(...right.map((i) => shown[i]! + 15 - said[i]!)), name).toBeGreaterThanOrEqual(5);
      expect(Math.max(...right.map((i) => shown[i]! - said[i + 1]!)), name).toBeLessThanOrEqual(90);
    }
    // «وكلوا» for «فكلوا» in al-Baqarah 58, told of at frame 360: the word was not on the page before.
    expect(of("hifz-test-027", "shown", 2).split(".")[5]).toBe("-1");
  });
});

describe("the Quran's sound file", () => {
  it("numbers every word of the mushaf as the app's own text does", () => {
    expect(q.words).toBe(77_433);
    const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
    let w = 0;
    let apart = 0;
    for (const s of text.surahs) {
      for (const a of s.ayahs) {
        // Tanzil writes four of the mushaf's words together with the one before: each is shown alone, and none is lost.
        const words = a.words.flatMap((x) => x.text.split(" "));
        apart += words.length - a.words.length;
        expect(q.first(s.id, a.a)).toBe(w);
        for (const x of words) expect(written({ q, text }, w++)).toBe(x);
      }
    }
    expect(w).toBe(q.words);
    expect(apart).toBe(4);
  });

  it("is what the script makes from that text and the app's tajweed data", () => {
    expect(execFileSync(process.execPath, ["tools/scripts/hifz2/words.mjs", "--check"], { encoding: "utf8" })).toBe("77433 words, as the data gives them.\n");
  }, 60_000);

  it("knows how a word sounds going on, starting and alone", () => {
    const first = q.first(112, 1);
    expect(q.key(first)).toBe("112:1:1");
    expect(q.form(first, GOING)).toMatch(/^قُل/);
    // «ٱللَّهُ» begins with a hamza only when the breath begins with it.
    const allah = q.first(112, 2);
    expect(q.form(allah, STARTING).startsWith("ء")).toBe(true);
    expect(q.form(allah, ALONE).startsWith("ء")).toBe(true);
    expect(q.form(allah, GOING).startsWith("ء")).toBe(false);
  });
});

describe("a device that cannot keep up", () => {
  /** Listens to half a minute of silence on a device that needs so much time for each second it is given. */
  const heardOn = async (cost: number) => {
    let clock = 0;
    const longest: number[] = [];
    const model = async (_: Float32Array, moments: number) => {
      longest.push(moments);
      clock += cost * 400;
      const out = new Float32Array((moments / 2) * CLASSES).fill(-12);
      for (let t = 0; t < moments / 2; t++) out[t * CLASSES] = 0;
      return out;
    };
    const l = new Listener(q, atlas, table);
    l.listenAnywhere();
    const h = new Hearing(model, l, {}, () => clock);
    for (let i = 0; i < 75; i++) {
      h.feed(new Float32Array(6400));
      await h.step(false);
    }
    // The last window, without what is around it: frames.
    return longest.at(-1)! / 2 - 40;
  };

  it("listens less far back, and only then", async () => {
    expect(await heardOn(0.4)).toBeGreaterThanOrEqual(300 + 20 + 30);
    expect(await heardOn(0.95)).toBeLessThan(150 + 20 + 45);
  });
});

describe("a listener that is asked to hurry", () => {
  /** Listens to so much sound (ms), hurried at these moments, and says how far it was settled after each tenth of a second. */
  const listens = async (ms: number, hurried: number[]) => {
    const model = async (_: Float32Array, moments: number) => {
      const out = new Float32Array((moments / 2) * CLASSES).fill(-12);
      for (let t = 0; t < moments / 2; t++) out[t * CLASSES] = 0;
      return out;
    };
    const l = new Listener(q, atlas, table);
    l.listenAnywhere();
    const h = new Hearing(model, l);
    const settled: number[] = [];
    for (let t = 100, k = 0; t <= ms; t += 100) {
      h.feed(Float32Array.from({ length: 1600 }, () => Math.sin(k++ / 7) / 4));
      if (hurried.includes(t)) h.hurry();
      while (await h.step(false));
      settled.push(h.settled);
    }
    return { h, settled };
  };

  it("settles what was said without waiting for more, and adds nothing to the sound", async () => {
    const calm = await listens(6000, []);
    const { h, settled } = await listens(6000, [2000, 2100, 5000]);
    const at = (x: number[], ms: number) => x[ms / 100 - 1];
    // It is 0.6 s behind by itself, and more until the next step; asked to hurry, a tenth of a second.
    expect(at(calm.settled, 2000)).toBeLessThanOrEqual(70);
    expect(at(settled, 2000)).toBe(95);
    expect(at(settled, 2100)).toBe(100);
    // Then it goes on at its own pace.
    expect(at(settled, 2700)).toBe(100);
    expect(at(settled, 3000)).toBe(120);
    expect(at(settled, 5000)).toBe(245);
    // Whoever goes on speaking in that moment is heard as they are: the same sound, at the same place.
    expect(h.heard).toBe(300);
    expect(h.clip(0, 300)).toEqual(calm.h.clip(0, 300));
  });
});

describe("down to 16 kHz", () => {
  const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
  const power = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

  it.each([48_000, 44_100])("from %i Hz: the same whichever way the sound is cut into blocks", (rate) => {
    const x = tone(440, rate, 1);
    const whole = new Resampler(rate).push(x);
    const r = new Resampler(rate);
    const parts: number[] = [];
    for (let p = 0, n = 1; p < x.length; p += n, n = (n * 7) % 1013) parts.push(...r.push(x.slice(p, p + n)));
    expect(Math.abs(whole.length - 16_000)).toBeLessThan(4);
    expect(parts.length).toBeGreaterThan(whole.length - 4);
    for (let i = 0; i < parts.length; i++) expect(parts[i]!).toBeCloseTo(whole[i]!, 4);
    expect(power(whole)).toBeCloseTo(Math.SQRT1_2, 2);
  });

  it("does not fold a whistle back into the voice", () => {
    expect(power(new Resampler(48_000).push(tone(15_000, 48_000, 1)))).toBeLessThan(0.2);
  });

  it("leaves 16 kHz as it is", () => {
    const x = tone(440, 16_000, 1);
    expect(new Resampler(16_000).push(x)).toBe(x);
  });
});
