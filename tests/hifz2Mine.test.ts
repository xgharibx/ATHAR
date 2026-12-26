// @vitest-environment jsdom
/**
 * «مصحفي بصوتي»: what is cut out of a sitting (mine/cut.ts), which recitation of a page stays (best.ts), how it goes into
 * the mushaf (gather.ts), and how the voice is kept small, given away and brought back (pack, ogg, mp4, copy).
 */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { COMING, MISSED, SAID, VAGUE, WAS_MENDED, WRONG, type Recited, type Walk } from "@/hifz2/ear/listener";
import { BASMALA, ISTIADHA, type QuranSounds } from "@/hifz2/ear/quran";
import { arrange, ayahsLeft, framesOf, isWhole, type Take } from "@/hifz2/mine/best";
import { makeCopy, partsOf, PART, takeCopy, unzip } from "@/hifz2/mine/copy";
import { cutOf, join, pieces, Sense } from "@/hifz2/mine/cut";
import { forget, found, gather, gathering, heldOf, hold, isHeld, letGo, letGoOfLast, stay } from "@/hifz2/mine/gather";
import { toMp4 } from "@/hifz2/mine/mp4";
import { fromOgg, toOgg } from "@/hifz2/mine/ogg";
import { hasOpus, pack, packAdpcm, packet, unpack } from "@/hifz2/mine/pack";
import { programme, quietBefore } from "@/hifz2/mine/player";
import { deleteAll, getSound, getTakes, mark } from "@/hifz2/mine/store";
import { appTape, FRAME, levelsOf, MemoryTape, type Tape } from "@/hifz2/mine/tape";
import { mineOf, missingIn, nearest, nextHeld } from "@/hifz2/mine/useMine";
import type { Mark } from "@/hifz2/record";
import { glyphOf, loadPages, loadSounds, ofGlyph } from "@/hifz2/words";
import { setUp } from "./hifz2Stage";

let q: QuranSounds;
let pages: Int32Array;
beforeAll(async () => {
  setUp();
  [q, pages] = [await loadSounds(), await loadPages()];
}, 30_000);
afterEach(() => deleteAll());

const VOICE = -20;
const ROOM = -60;
type Said = number | { silence: number } | { w: number; wrong?: true; frames?: number; early?: number; joined?: true };
/** A recitation laid out: words one after the other, each with a little silence after it unless it is `joined` to the next. `early`: the listener told of it so long before it was said. */
function recitation(list: Said[], marked: Record<number, number> = {}): { recited: Recited[]; loud: Float32Array; walk: Walk } {
  const loud: number[] = Array(40).fill(ROOM);
  const [word, time, verdict]: number[][] = [[], [], []];
  for (const x of list) {
    if (typeof x === "object" && "silence" in x) {
      loud.push(...Array<number>(x.silence).fill(ROOM));
      continue;
    }
    const { w, wrong, frames = 24, early = 0, joined = false } = typeof x === "number" ? { w: x } : x;
    word.push(w);
    time.push(loud.length - early);
    verdict.push(wrong ? 3 : 1);
    loud.push(...Array<number>(frames).fill(VOICE), ...(joined ? [] : Array<number>(20).fill(ROOM)));
  }
  loud.push(...Array<number>(60).fill(ROOM));
  const said = word.filter((w) => w < q.words);
  const words = Int32Array.from({ length: Math.max(...said) + 1 - Math.min(...said) }, (_, i) => Math.min(...said) + i);
  const walk = { word: Int32Array.from(word), time: Int32Array.from(time), verdict: Uint8Array.from(verdict) };
  const state = Uint8Array.from(words, (w) => marked[w] ?? (said.includes(w) ? SAID : COMING));
  return { recited: [{ words, at: words.map(() => 0), state, walk }], loud: Float32Array.from(loud), walk };
}
const run = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
const basmala = () => run(q.words + ISTIADHA, q.words + ISTIADHA + BASMALA);
const slip = (w: number, kind: Mark["kind"] = "alert"): Mark => ({ kind, words: [w], reason: 3, sound: 0, heard: 0, at: 0 });
/** The words of a piece as they are heard in it. */
const heard = (p: ReturnType<typeof pieces>[number]) => p.parts.flatMap(([a, b]) => [...p.walk.word.slice(a, b + 1)]);

describe("what is cut out of a sitting", () => {
  it("a page said in one go is one piece, with the basmala before each surah", () => {
    const [from, to] = [q.first(112, 1), q.after(114, 6)];
    const list = [...basmala(), ...run(from, q.after(112, 4)), ...basmala(), ...run(q.first(113, 1), q.after(113, 5)), ...basmala(), ...run(q.first(114, 1), to)];
    const { recited, loud } = recitation(list);
    const all = pieces(q, pages, recited, [], loud);
    expect(all.map((p) => [p.page, p.from, p.to, p.parts.length, p.helps])).toEqual([[604, from, to, 1, 0]]);
    expect(heard(all[0]!)).toEqual(list);
    expect(all[0]!.dear).toEqual(Array(15).fill(0));
  });

  it("the word that was put right goes, and all it takes with it; what follows is joined where there was a breath", () => {
    const w = q.first(67, 1);
    const end = q.after(67, 1);
    // …the fourth word otherwise, then from the third again.
    const list = [w, w + 1, w + 2, { w: w + 3, wrong: true as const }, w + 2, ...run(w + 3, end)];
    const { recited, loud, walk } = recitation(list, { [w + 3]: WAS_MENDED });
    const [p] = pieces(q, pages, recited, [slip(w + 3)], loud);
    expect(heard(p!)).toEqual(run(w, end));
    expect(p!.parts).toHaveLength(2);
    expect(p!.helps).toBe(1);
    const cut = cutOf(p!, loud);
    // Nothing of the wrong word is left: its own frames are in no part.
    const wrong = walk.time[3]!;
    expect(cut.parts.every(([a, b]) => wrong + 5 < a || wrong + 5 >= b)).toBe(true);
    // And of every word that stays, its whole voice is.
    [...cut.word].forEach((x, i) => expect(x).toBe(run(w, end)[i]));
  });

  it("going back a few words after a breath stays as it was: that belongs to reciting", () => {
    const w = q.first(67, 1);
    const end = q.after(67, 1);
    const list = [...run(w, w + 6), ...run(w + 4, end)];
    const { recited, loud } = recitation(list);
    const [p] = pieces(q, pages, recited, [], loud);
    expect(p!.parts).toHaveLength(1);
    expect(heard(p!)).toEqual(list);
  });

  it("of two whole recitations the one without a cut is taken", () => {
    const [from, to] = [q.first(108, 1), q.after(108, 3)];
    const list = [...run(from, from + 4), { w: from + 4, wrong: true as const }, ...run(from + 4, to), { silence: 50 }, ...run(from, to)];
    const { recited, loud } = recitation(list, { [from + 4]: WAS_MENDED });
    const [p] = pieces(q, pages, recited, [], loud);
    expect(p!.parts).toEqual([[list.filter((x) => typeof x === "number" || "w" in x).length - (to - from), list.length - 2]]);
  });

  it("an ayah with a word that stayed wrong is left out, and those around it stay", () => {
    const [a, z] = [q.first(114, 1), q.after(114, 6)];
    const bad = q.first(114, 3) + 1;
    const { recited, loud } = recitation(run(a, z).map((w) => (w === bad ? { w, wrong: true as const } : w)), { [bad]: WRONG });
    const all = pieces(q, pages, recited, [slip(bad)], loud);
    expect(all.map((p) => [p.from, p.to])).toEqual([[a, q.after(114, 2)], [q.first(114, 4), z]]);
    // They say that they said it rightly: then it is one piece again.
    expect(pieces(q, pages, recited, [], loud, [slip(bad)]).map((p) => [p.from, p.to])).toEqual([[a, z]]);
  });

  it("what nobody heard is not taken for said", () => {
    const [a, z] = [q.first(114, 1), q.after(114, 6)];
    const first = q.after(114, 1);
    const { recited, loud } = recitation(run(first, z));
    // The passage was asked for from its beginning: of the first ayah the listener only says that it did not hear it well.
    const words = Int32Array.from(run(a, z));
    const vague = [{ ...recited[0]!, words, state: Uint8Array.from(words, (w) => (w < first ? VAGUE : SAID)) }];
    expect(pieces(q, pages, vague, [], loud).map((p) => [p.from, p.to])).toEqual([[first, z]]);
    // Nor is a word that was left out, unless they say they said it.
    const missed = [{ ...recited[0]!, words, state: Uint8Array.from(words, (w) => (w === a ? MISSED : SAID)) }];
    expect(pieces(q, pages, missed, [slip(a)], loud, [slip(a)]).map((p) => p.from)).toEqual([first]);
    expect(pieces(q, pages, missed, [], loud, [slip(a)]).map((p) => p.from)).toEqual([a]);
  });

  it("never goes across a page", () => {
    const { recited, loud } = recitation(run(q.first(67, 10), q.after(67, 15)));
    expect(pieces(q, pages, recited, [], loud).map((p) => [p.page, q.key(p.from), q.key(p.to - 1)])).toEqual([
      [562, "67:10:1", q.key(q.after(67, 12) - 1)],
      [563, "67:13:1", q.key(q.after(67, 15) - 1)],
    ]);
  });

  it("the long silence while a word was looked for goes, and the knock that was in it; a breath stays", () => {
    const w = q.first(67, 1);
    const end = q.after(67, 1);
    const { recited, loud, walk } = recitation([w, w + 1, { silence: 60 }, w + 2, { silence: 500 }, ...run(w + 3, end)]);
    const knock = walk.time[2]! + 300;
    for (let f = knock; f < knock + 5; f++) loud[f] = -15;
    const [p] = pieces(q, pages, recited, [], loud);
    const cut = cutOf(p!, loud);
    expect(cut.parts).toHaveLength(2);
    expect(cut.parts.some(([a, b]) => knock >= a && knock < b)).toBe(false);
    // What is left of the silence: a second and a little.
    const [one, two] = cut.parts as [[number, number], [number, number]];
    const silent = one[1] - (walk.time[2]! + 24) + (walk.time[3]! - two[0]);
    expect(silent).toBeGreaterThan(40);
    expect(silent).toBeLessThan(75);
  });

  it("a word that was told while it was still silent is not taken for the silence", () => {
    const w = q.first(67, 1);
    const end = q.after(67, 1);
    const { recited, loud, walk } = recitation([w, w + 1, { silence: 300 }, { w: w + 2, early: 200 }, { silence: 30 }, ...run(w + 3, end)]);
    const [p] = pieces(q, pages, recited, [], loud);
    const cut = cutOf(p!, loud);
    // Its voice comes 200 frames after it was told: all of it is there.
    const voice = walk.time[2]! + 200;
    expect(cut.parts.some(([a, b]) => a <= voice && b >= voice + 24)).toBe(true);
    // And it lights up when it is said, not when it was told.
    const part = cut.parts.findIndex(([a, b]) => a <= voice && b > voice);
    const before = cut.parts.slice(0, part).reduce((n, [a, b]) => n + b - a, 0);
    expect(Math.abs(cut.at[2]! - (before + voice - cut.parts[part]![0]))).toBeLessThan(4);
  });

  it("knows where a voice begins and rests, and where words follow each other without a breath", () => {
    const w = q.first(67, 1);
    const { loud, walk } = recitation([{ w, joined: true }, w + 1, w + 2]);
    const x = new Sense(walk, loud, 0, 2);
    expect([x.pausesBefore(0), x.pausesAfter(0), x.pausesBefore(1), x.pausesAfter(1)]).toEqual([true, false, false, true]);
    expect(Math.abs(x.onset(2) - walk.time[2]!)).toBeLessThan(3);
  });

  it("says of real recitations what it said when they were heard (tests/fixtures/hifz2)", () => {
    const lines = readFileSync("tests/fixtures/hifz2/ear.expected.txt", "utf8").split(/\r?\n/).map((l) => l.split(" "));
    const clips = new Map<string, Float32Array>();
    const b = gunzipSync(readFileSync("tests/fixtures/hifz2/ear.bin.gz"));
    let p = 1;
    for (let n = b[0]!; n > 0; n--) {
      const name = b.subarray(p + 1, (p += 1 + b[p]!)).toString();
      const frames = b.readUInt32LE(p + 8);
      p += 12 + frames * 43;
      clips.set(name, Float32Array.from(b.subarray(p, (p += frames)), (v) => -v / 2));
      const again = b.readUInt32LE(p);
      p += 4;
      for (let i = 0; i < again; i++) {
        const [a, z, there] = [b.readUInt32LE(p), b.readUInt32LE(p + 4), b[p + 9]!];
        p += 10 + (there ? (z - a) * 43 : 0);
      }
    }
    const told = [...clips].map(([name, loud]) => {
      const of = (kind: string) => lines.find((l) => l[0] === name && l[1] === kind)!;
      const said = of("recited");
      const [s, a, n] = said[3]!.split(":").map(Number) as [number, number, number];
      const first = q.first(s, a) + n - 1;
      const words = Int32Array.from({ length: Number(said[2]) }, (_, i) => first + i);
      const walk = of("walk").slice(2).map((x) => x.split(".").map(Number));
      const recited: Recited[] = [{ words, at: words.map(() => 0), state: Uint8Array.from(said[4]!, Number), walk: { word: Int32Array.from(walk, (x) => x[0]!), time: Int32Array.from(walk, (x) => x[1]!), verdict: Uint8Array.from(walk, (x) => x[2]!) } }];
      const got = pieces(q, pages, recited, [], loud);
      return `${name}: ${got.map((x) => `${q.key(x.from)}–${q.key(x.to - 1)} ${JSON.stringify(x.parts)} ${JSON.stringify(cutOf(x, loud).parts)}`).join(" | ")}`;
    });
    expect(told).toMatchInlineSnapshot(`
      [
        "hifz-test-027: 2:58:1–2:59:18 [[0,37]] [[42,2300]]",
        "hifz-train-036: 2:58:1–2:58:20 [[0,7],[26,37]] [[171,487],[1414,2200]]",
        "hifz-train-089: ",
      ]
    `);
  });
});

const take = (from: number, to: number, x: Partial<Take> = {}): Take => ({ id: 1, page: 604, from, to, at: 1000, frames: (to - from) * 40, size: 1000, word: Int32Array.from(run(from, to)), start: Int32Array.from(run(0, to - from), (i) => i * 40), dear: Array(q.ayahOf(to - 1) + 1 - q.ayahOf(from)).fill(0), clear: 30, helps: 0, vague: [], shape: new Uint8Array(48).fill(200), ...x });

describe("which recitation of a page stays", () => {
  const page = (): [number, number] => [pages[603]!, pages[604]!];
  const ids = (list: Take[]) => arrange(q, ...page(), list).map((p) => [p.take.id, q.key(p.from), q.key(p.to - 1)]);
  const all = () => [q.key(page()[0]), q.key(page()[1] - 1)];

  it("the one with the least help; of two alike the clearer; and else the one that was there first", () => {
    const [a, z] = page();
    const good = take(a, z, { id: 1, at: 10 });
    const helped = take(a, z, { id: 2, at: 20, dear: [4, ...Array(14).fill(0)] });
    expect(ids([helped, good])).toEqual([[1, ...all()]]);
    expect(ids([good, take(a, z, { id: 3, at: 30 })])).toEqual([[1, ...all()]]);
    expect(ids([take(a, z, { id: 4, at: 5, clear: 12 }), good])).toEqual([[1, ...all()]]);
    expect(ids([good, take(a, z, { id: 5, at: 30, clear: 70 })])).toEqual([[1, ...all()]]);
  });

  it("what the person chose, or their sheikh accepted, stays whatever comes", () => {
    const [a, z] = page();
    const poor = { id: 1, at: 10, clear: 10, dear: Array(15).fill(6) };
    const better = take(a, z, { id: 2, at: 20 });
    expect(ids([take(a, z, { ...poor, chosen: true }), better])).toEqual([[1, ...all()]]);
    expect(ids([take(a, z, { ...poor, sheikh: { name: "", at: 1 } }), better])).toEqual([[1, ...all()]]);
    // Their own choice goes before what the sheikh accepted: they know why.
    expect(ids([take(a, z, { ...poor, chosen: true }), { ...better, sheikh: { name: "", at: 1 } }])).toEqual([[1, ...all()]]);
  });

  it("is put together from parts, and one in one go is better than a patched one", () => {
    const [a, z] = page();
    const ikhlas = q.after(112, 4);
    const falaq = q.after(113, 5);
    const parts = [take(a, ikhlas, { id: 1 }), take(falaq, z, { id: 2, at: 2000 })];
    expect(ids(parts)).toEqual([[1, "112:1:1", q.key(ikhlas - 1)], [2, "114:1:1", q.key(z - 1)]]);
    const placed = arrange(q, a, z, parts);
    expect(isWhole(a, z, placed)).toBe(false);
    expect(ayahsLeft(q, a, z, placed)).toBe(5);
    expect(missingIn(q, a, z, (id) => placed.some((p) => p.from <= q.ayahAt[id]! && p.to >= q.ayahAt[id + 1]!))).toEqual([[ikhlas, falaq]]);
    // A whole one with a pause in it takes the place of three.
    const three = [...parts, take(ikhlas, falaq, { id: 3, at: 3000 })];
    expect(isWhole(a, z, arrange(q, a, z, three))).toBe(true);
    expect(ids([...three, take(a, z, { id: 4, at: 4000, dear: [1.5, ...Array(14).fill(0)] })])).toEqual([[4, ...all()]]);
    // But only the ayah that was better is taken from another.
    expect(ids([take(a, z, { id: 5, at: 1, dear: [6, 6, 6, 6, ...Array(11).fill(0)] }), take(a, ikhlas, { id: 6, at: 2 })])).toEqual([[6, "112:1:1", q.key(ikhlas - 1)], [5, q.key(ikhlas), q.key(z - 1)]]);
  });

  it("finds a surah inside a take: with its basmala, and from the last time it was begun", () => {
    const [a, z] = page();
    const falaq = q.first(113, 1);
    const b = basmala();
    // …the surah before is ended, the next one begun, then once more its end, and on.
    const word = [...run(a, falaq), falaq, falaq - 1, ...b, ...run(falaq, z)];
    const t = take(a, z, { word: Int32Array.from(word), start: Int32Array.from(word, (_, i) => i * 10), frames: word.length * 10 });
    const begins = (falaq - a + 2) * 10;
    expect(framesOf(t, a, falaq, q.words)).toEqual([0, begins]);
    expect(framesOf(t, falaq, z, q.words)).toEqual([begins, t.frames]);
  });
});

/** Sound for a tape: a tone where the levels say there is a voice. */
function tapeOf(loud: Float32Array): Tape & { dropped: boolean } {
  const t = new MemoryTape(10);
  const out = new Float32Array(loud.length * FRAME);
  loud.forEach((db, f) => {
    const a = 10 ** (db / 20) * Math.SQRT2;
    for (let i = 0; i < FRAME; i++) out[f * FRAME + i] = a * Math.sin((2 * Math.PI * 220 * (f * FRAME + i)) / 16000);
  });
  t.add(out);
  const x = { dropped: false, levels: () => t.levels(), read: (a: number, b: number) => t.read(a, b), drop: () => void (x.dropped = true) };
  return x;
}
/** A sitting that has ended: page 604, or a part of it. */
function ended(at: number, list: Said[], marks: Mark[] = [], states: Record<number, number> = {}) {
  const { recited, loud } = recitation(list, states);
  const tape = tapeOf(loud);
  return { r: { at, marks }, h: { at, recited, tape, marks }, tape };
}
const whole = () => [...basmala(), ...run(pages[603]!, pages[604]!)];

describe("after a sitting", () => {
  it("a new page goes in, and one as good leaves the first where it is", async () => {
    const one = ended(1, whole());
    const g = await gather({ q, pages }, one.r, one.h);
    expect(g).toMatchObject({ working: false, full: false, pages: [{ page: 604, how: "new", left: 0, other: false }] });
    const [t] = await getTakes();
    expect(t).toMatchObject({ page: 604, from: pages[603], to: pages[604], at: 1, helps: 0 });
    const s = (await getSound(t!.id))!;
    expect(s.ends.length).toBe(t!.frames);
    expect(t!.size).toBe(s.bytes.length);
    const two = ended(2, whole());
    expect((await gather({ q, pages }, two.r, two.h))!.pages).toEqual([{ page: 604, how: "had", left: 0, other: true }]);
    expect((await getTakes()).map((x) => x.at)).toEqual([1]);
    // They want this one all the same: it takes the place, and keeps it.
    hold(two.h);
    expect((await gather({ q, pages }, two.r, two.h, 604))!.pages).toEqual([{ page: 604, how: "chosen", left: 0, other: false }]);
    expect((await getTakes()).map((x) => [x.at, x.chosen])).toEqual([[2, true]]);
    // Taken once more (the app was closed in between): nothing is kept twice.
    await gather({ q, pages }, two.r, two.h);
    expect(await getTakes()).toHaveLength(1);
  });

  it("a page grows by its parts, and a better recitation takes the place of a poorer one", async () => {
    const ikhlas = q.after(112, 4);
    const [a, z] = [pages[603]!, pages[604]!];
    const one = ended(1, run(a, ikhlas));
    expect((await gather({ q, pages }, one.r, one.h))!.pages).toEqual([{ page: 604, how: "new", left: 11, other: false }]);
    const bad = q.first(114, 2);
    const two = ended(2, [...run(ikhlas, bad), { w: bad, wrong: true }, ...run(bad, z)], [slip(bad)], { [bad]: WAS_MENDED });
    expect((await gather({ q, pages }, two.r, two.h))!.pages).toEqual([{ page: 604, how: "more", left: 0, other: false }]);
    expect(await getTakes()).toHaveLength(2);
    const three = ended(3, whole());
    expect((await gather({ q, pages }, three.r, three.h))!.pages).toEqual([{ page: 604, how: "better", left: 0, other: false }]);
    expect((await getTakes()).map((x) => x.at)).toEqual([3]);
    expect(await getSound((await getTakes())[0]!.id)).not.toBeNull();
    // What a sheikh accepted is not moved by a better one, but by the person themself; and it is not lost by that.
    await mark((await getTakes())[0]!.id, { sheikh: { name: "أبو بكر", at: 9 } });
    const four = ended(4, whole());
    expect((await gather({ q, pages }, four.r, four.h))!.pages).toEqual([{ page: 604, how: "had", left: 0, other: true }]);
    expect((await gather({ q, pages }, four.r, four.h, 604))!.pages).toEqual([{ page: 604, how: "chosen", left: 0, other: false }]);
    expect((await getTakes()).map((x) => x.at)).toEqual([3, 4]);
    const heard = async () => mineOf({ q, pages }, await getTakes()).by.get(604)!.map((p) => p.take.at);
    expect(await heard()).toEqual([4]);
    // Then a part of it, chosen as well: what was chosen last is heard.
    const five = ended(5, run(a, ikhlas));
    await gather({ q, pages }, five.r, five.h, 604);
    expect(await heard()).toEqual([5, 4]);
  });

  it("a page is made up without a sound that is not there any more, and loses nothing by it", async () => {
    const nas = q.first(114, 1);
    const [a, z] = [pages[603]!, pages[604]!];
    const old = ended(1, run(nas, z), [slip(nas + 2)], { [nas + 2]: WAS_MENDED });
    await gather({ q, pages }, old.r, old.h);
    // Everything of it is better; but in memory there is only its beginning.
    const x = ended(2, [...run(a, q.after(113, 2)), { w: q.first(113, 3), wrong: true }, ...run(q.first(113, 3) + 1, z)], [slip(q.first(113, 3))], { [q.first(113, 3)]: WRONG });
    const half = x.h.recited[0]!.walk!.time[x.h.recited[0]!.walk!.word.indexOf(q.first(113, 3))]!;
    const h = { ...x.h, tape: { ...x.tape, read: async (from: number, to: number) => (to > half ? null : x.tape.read(from, to)) } };
    expect((await gather({ q, pages }, x.r, h))!.pages[0]).toMatchObject({ how: "more", left: 3 });
    expect((await getTakes()).map((t) => [t.at, q.key(t.from), q.key(t.to - 1)]).sort()).toEqual([[1, "114:1:1", q.key(z - 1)], [2, "112:1:1", q.key(q.after(113, 2) - 1)]]);
  });

  it("one sitting after another: the first is kept to its end, with its own sound", async () => {
    const one = ended(1, whole());
    const two = ended(2, run(pages[561]!, pages[562]!));
    hold(one.h);
    const first = gather({ q, pages }, one.r);
    letGoOfLast();
    expect(one.tape.dropped).toBe(false);
    hold(two.h);
    const second = gather({ q, pages }, two.r);
    expect([isHeld(1), isHeld(2), one.tape.dropped]).toEqual([false, true, false]);
    expect((await first)!.pages.map((p) => [p.page, p.how])).toEqual([[604, "new"]]);
    expect((await second)!.pages.map((p) => [p.page, p.how])).toEqual([[562, "new"]]);
    await new Promise((r) => setTimeout(r, 5));
    expect([one.tape.dropped, two.tape.dropped]).toEqual([true, false]);
    letGoOfLast();
    await new Promise((r) => setTimeout(r, 5));
    expect([two.tape.dropped, isHeld(2)]).toEqual([true, false]);
  });

  it("deleted while its pages are being kept: nothing comes after", async () => {
    const x = ended(1, whole());
    let going = () => undefined as void;
    const reached = new Promise<void>((r) => (going = r));
    const slow = { ...x.h, tape: { ...x.tape, read: async (from: number, to: number) => (going(), await new Promise((r) => setTimeout(r, 20)), x.tape.read(from, to)) } };
    const kept = gather({ q, pages }, x.r, slow);
    await reached;
    await forget();
    expect((await kept)!.pages).toEqual([]);
    expect(await getTakes()).toEqual([]);
    // And what comes when it is begun anew is kept as ever.
    expect((await gather({ q, pages }, x.r, x.h))!.pages).toHaveLength(1);
  });

  it("a word they say they said rightly lets its ayah in", async () => {
    const bad = q.first(114, 3) + 1;
    const x = ended(1, whole().map((w) => (w === bad ? { w, wrong: true as const } : w)), [slip(bad)], { [bad]: WRONG });
    expect((await gather({ q, pages }, x.r, x.h))!.pages[0]).toMatchObject({ how: "new", left: 1 });
    expect((await gather({ q, pages }, { at: 1, marks: [] }, x.h))!.pages[0]).toMatchObject({ how: "more", left: 0 });
  });

  it("the sound is there while the record is open, and until its pages are kept", async () => {
    const x = ended(1, whole());
    hold(x.h);
    expect([isHeld(1), isHeld(2), heldOf(1) === x.h]).toEqual([true, false, true]);
    // Drawn twice, as React does while it is being built: it stays.
    letGo(1);
    stay(1);
    await new Promise((r) => setTimeout(r, 5));
    expect(x.tape.dropped).toBe(false);
    const working = gather({ q, pages }, x.r);
    letGo(1);
    expect((await working)!.pages).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 5));
    expect([x.tape.dropped, isHeld(1)]).toEqual([true, false]);
    expect(gathering(1)!.working).toBe(false);
  });

  it("a phone without room says so, and keeps what there was", async () => {
    const x = ended(1, whole());
    const full = { ...x.h, tape: { ...x.tape, read: async () => Promise.reject(Object.assign(new Error("full"), { name: "QuotaExceededError" })) } };
    expect(await gather({ q, pages }, x.r, full)).toMatchObject({ working: false, full: true, pages: [] });
    expect(await getTakes()).toEqual([]);
  });

  it("knows what there is before anything is kept, for the offer", async () => {
    const x = ended(1, whole());
    const got = [...(await found({ q, pages }, x.h, []))];
    expect(got.map(([page, list]) => [page, list.length, list[0]!.take.clear])).toEqual([[604, 1, 40]]);
    expect(await getTakes()).toEqual([]);
  });
});

describe("the mushaf as a whole", () => {
  it("counts whole pages, those a sheikh accepted, and what each surah still lacks", () => {
    const list = [take(pages[603]!, pages[604]!, { id: 1, at: 1, sheikh: { name: "", at: 1 } }), take(q.first(67, 1), q.after(67, 12), { id: 2, page: 562, at: 5 }), take(q.first(67, 13), q.after(67, 20), { id: 3, page: 563, at: 6 })];
    const m = mineOf({ q, pages }, list);
    expect([[...m.by.keys()], [...m.whole], [...m.heard], m.last]).toEqual([[562, 563, 604], [562, 604], [604], 563]);
    expect(m.surahs.map((x) => [x.s, x.left, Math.round(x.share * 100)])).toEqual([[67, 10, 67], [112, 0, 100], [113, 0, 100], [114, 0, 100]]);
    expect(nearest(m.surahs)!.s).toBe(67);
    expect(nearest(m.surahs)!.missing).toEqual([[q.first(67, 21), q.after(67, 30)]]);
    // The next page of what they hold: after the last one that came, and round again from the beginning.
    const held = (from: number, to: number) => new Set(run(q.ayahOf(from), q.ayahOf(to - 1) + 1));
    expect(nextHeld({ q, pages }, m, new Set([...held(pages[563]!, pages[564]!), ...held(pages[561]!, pages[562]!)]))).toBe(564);
    expect(nextHeld({ q, pages }, m, held(pages[0]!, pages[1]!))).toBe(1);
    expect(nextHeld({ q, pages }, m, new Set())).toBeNull();
  });

  it("is heard in the order of the mushaf; a short gap is the reciter's, a long one is passed over", () => {
    const m = mineOf({ q, pages }, [take(q.first(112, 1), q.after(112, 4), { id: 1 }), take(q.first(114, 1), q.after(114, 6), { id: 2 }), take(q.first(67, 1), q.after(67, 12), { id: 3, page: 562 })]);
    const told = (word: number, filled: boolean) => programme(q, m.by, word, filled).map((p) => [p.take?.id ?? "reciter", q.key(p.from), q.key(p.to - 1)]);
    const falaq = [q.key(q.first(113, 1)), q.key(q.after(113, 5) - 1)];
    expect(told(q.first(112, 1), true)).toEqual([[1, "112:1:1", q.key(q.after(112, 4) - 1)], ["reciter", ...falaq], [2, "114:1:1", q.key(q.after(114, 6) - 1)]]);
    expect(told(q.first(112, 1), false).map((x) => x[0])).toEqual([1, 2]);
    // From the middle of a page; and what lies hundreds of pages away follows at once.
    expect(told(q.first(67, 5), true).map((x) => x.slice(0, 2))).toEqual([[3, "67:5:1"], [1, "112:1:1"], ["reciter", falaq[0]], [2, "114:1:1"]]);
  });
});

describe("the voice made small", () => {
  const tone = (n: number, a = 0.4) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(i / 9) * (0.6 + 0.4 * Math.sin(i / 3000)));
  const snr = (x: Float32Array, y: Float32Array) => {
    let [s, n] = [0, 0];
    x.forEach((v, i) => ((s += v * v), (n += (v - y[i]!) ** 2)));
    return 10 * Math.log10(s / n);
  };

  it("where the browser has no coder, in four bits a sample: faithful, and each frame by itself", async () => {
    expect(await hasOpus()).toBe(false);
    const x = tone(16_000);
    const p = await pack(x, 16_000);
    expect([p.coder, p.ends.length, p.bytes.length]).toEqual(["adpcm", 50, 50 * 163]);
    const { sound, rate } = await unpack(p);
    expect([rate, sound.length]).toEqual([16_000, 16_000]);
    expect(snr(x, sound)).toBeGreaterThan(28);
    const { sound: part } = await unpack(p, 20, 30);
    expect([...part]).toEqual([...sound.subarray(20 * 320, 30 * 320)]);
    // The last frame is filled with silence, and loud sound is not turned over.
    expect(packAdpcm(new Float32Array(330), 16_000).ends).toHaveLength(2);
    const loud = await unpack(packAdpcm(Float32Array.from({ length: 640 }, (_, i) => (i % 40 < 20 ? 1 : -1)), 16_000));
    expect(Math.max(...loud.sound)).toBeLessThanOrEqual(1);
  });

  it("is a file that players know, and is read back as it was", () => {
    const list = Array.from({ length: 120 }, (_, i) => Uint8Array.from({ length: i === 7 ? 0 : i === 9 ? 255 : 60 + ((i * 37) % 300) }, (_, k) => (i + k) & 255));
    let end = 0;
    const p = { coder: "opus" as const, rate: 16_000, bytes: Uint8Array.from(list.flatMap((b) => [...b])), ends: Uint32Array.from(list, (b) => (end += b.length)) };
    const file = toOgg(p, "الملك ١–١٢");
    expect(new TextDecoder().decode(file.subarray(0, 4))).toBe("OggS");
    const back = fromOgg(file)!;
    expect([back.rate, back.ends.length]).toEqual([16_000, 120]);
    for (let i = 0; i < 120; i++) expect([...packet(back, i)]).toEqual([...packet(p, i)]);
    expect(fromOgg(file.subarray(0, file.length - 9))).toBeNull();
    expect(fromOgg(new Uint8Array(100))).toBeNull();
  });

  it("a video says of itself what a player must know, before its sound and pictures come", () => {
    const sample = (n: number, length: number, key = false) => ({ bytes: new Uint8Array(n).fill(n), length, key });
    const [head, data] = toMp4(
      { rate: 48_000, config: new Uint8Array([0x11, 0x88]), bits: 96_000, samples: Array.from({ length: 141 }, () => sample(10, 1024)) },
      { clock: 90_000, config: new Uint8Array([1, 2, 3]), width: 720, height: 1280, samples: [sample(50, 90_000, true), sample(20, 45_000), sample(30, 135_000, true)] },
    ) as [Uint8Array, Uint8Array];
    const v = new DataView(head.buffer);
    const boxes: Array<[string, number, number]> = [];
    const walk = (from: number, to: number) => {
      for (let at = from; at + 8 <= to; ) {
        const size = v.getUint32(at);
        const name = new TextDecoder().decode(head.subarray(at + 4, at + 8));
        boxes.push([name, at, size]);
        if (["moov", "trak", "mdia", "minf", "stbl"].includes(name)) walk(at + 8, at + size);
        if (name === "mdat") return;
        at += size;
      }
    };
    walk(0, head.length);
    expect(boxes.filter(([n]) => ["ftyp", "moov", "mdat"].includes(n)).map(([n]) => n)).toEqual(["ftyp", "moov", "mdat"]);
    expect(v.getUint32(boxes.find(([n]) => n === "mdat")![1])).toBe(data.length + 8);
    expect(data.length).toBe(1410 + 100);
    // Every run of samples begins where the file says: the first byte there is the sample's own.
    const stco = boxes.filter(([n]) => n === "stco").map(([, at]) => Array.from({ length: v.getUint32(at + 12) }, (_, i) => v.getUint32(at + 16 + i * 4) - head.length));
    expect(stco[0]!.map((at) => data[at])).toEqual([50, 20]);
    expect(new Set(stco[1]!.map((at) => data[at]))).toEqual(new Set([10]));
    const [stss] = boxes.filter(([n]) => n === "stss").map(([, at]) => [v.getUint32(at + 12), v.getUint32(at + 16), v.getUint32(at + 20)]);
    expect(stss).toEqual([2, 1, 3]);
  });

  it("begins a piece at the quietest moment shortly before its first word", () => {
    const x = new Float32Array(320 * 40).fill(0.3);
    x.fill(0.001, 320 * 22, 320 * 23);
    expect(quietBefore(x, 16_000, 30)).toBe(22);
  });

  it("joins without a click, and as loud as every other page", async () => {
    const cut = { parts: [[0, 2], [10, 12]] as Array<[number, number]>, word: new Int32Array(0), at: new Int32Array(0), voice: -38, room: -70 };
    const part = new Int16Array(640).fill(400);
    const out = await join(cut, [part, part]);
    expect(out).toHaveLength(1280);
    // Twenty decibels louder; and at every edge from nothing, and to nothing.
    expect(out[300]).toBeCloseTo((400 / 32768) * 10, 3);
    expect([out[0]!, out[639]!, out[640]!, out[1279]!].every((v) => Math.abs(v) < 0.002)).toBe(true);
    // Never beyond what a loudspeaker can say.
    const loud = await join({ ...cut, voice: -30 }, [new Int16Array(640).fill(20_000)]);
    expect(Math.max(...loud)).toBeLessThanOrEqual(0.951);
  });
});

describe("the tape", () => {
  it("holds the last minutes, frame for frame, and how loud each was", async () => {
    const t = new MemoryTape(0.5);
    const block = Float32Array.from({ length: 16_000 }, (_, i) => 0.5 * Math.sin(i / 5));
    // In uneven pieces, as a microphone gives them.
    for (let s = 0; s < 40; s++) for (let i = 0; i < 16_000; i += 1700) t.add(block.subarray(i, i + 1700));
    expect((await t.levels()).length).toBe(2000);
    expect((await t.levels())[70]).toBeCloseTo(-9, 0);
    expect(await t.read(0, 10)).toBeNull();
    const x = (await t.read(1990, 2000))!;
    expect(x).toHaveLength(3200);
    expect(x[100]).toBe(Math.round(block[(1990 * 320 + 100) % 16_000]! * 32768));
    expect(await t.read(1995, 2001)).toBeNull();
    t.drop();
    expect([await t.read(0, 1), (await t.levels()).length]).toEqual([null, 0]);
  });

  it("of the Android app is read in parts, and is none when one is missing", async () => {
    const asked: Array<[number, number]> = [];
    const base64 = (n: number) => Buffer.from(new Int16Array(n * 320).fill(7).buffer).toString("base64");
    const t = appTape(async (a, b) => (asked.push([a, b]), b > 1200 ? {} : { pcm: base64(b - a) }), async () => levelsOf(Buffer.from([200, 80]).toString("base64")), () => undefined);
    const x = (await t.read(10, 900))!;
    expect(asked).toEqual([[10, 410], [410, 810], [810, 900]]);
    expect([x.length, x[0], x.at(-1)]).toEqual([890 * 320, 7, 7]);
    expect(await t.read(1100, 1300)).toBeNull();
    expect([...(await t.levels())]).toEqual([0, -60]);
  });
});

describe("a copy of it", () => {
  it("is an ordinary ZIP with a file for each page, and gives back every one of them", async () => {
    const x = ended(1, whole());
    await gather({ q, pages }, x.r, x.h);
    const before = (await getTakes())[0]!;
    await mark(before.id, { chosen: true, sheikh: { name: "أبو بكر", at: 7 } });
    const sound = (await getSound(before.id))!;
    const files: File[] = [];
    for await (const f of makeCopy(q)) files.push(f);
    expect(files.map((f) => f.name)).toEqual([`athar-mushafi-${new Date().toISOString().slice(0, 10)}.zip`]);
    const inside = unzip(new Uint8Array(await files[0]!.arrayBuffer()))!;
    expect([...inside.keys()]).toEqual(["athar.json", "اقرأني.txt", expect.stringMatching(/^604 الإخلاص 1-6 \(\d+\)\.adpcm$/)]);
    await deleteAll();
    expect(await getTakes()).toEqual([]);
    expect(await takeCopy(q, pages, files[0]!)).toBe(1);
    const [after] = await getTakes();
    expect({ ...after, id: 0 }).toEqual({ ...before, id: 0, chosen: true, sheikh: { name: "أبو بكر", at: 7 } });
    expect([...(await getSound(after!.id))!.bytes]).toEqual([...sound.bytes]);
    // Once more: it is all there.
    expect(await takeCopy(q, pages, files[0]!)).toBe(0);
    expect(await getTakes()).toHaveLength(1);
  });

  it("takes in nothing that is not a piece of the mushaf", async () => {
    expect(await takeCopy(q, pages, new Blob([new Uint8Array(500)]))).toBeNull();
    const x = ended(1, whole());
    await gather({ q, pages }, x.r, x.h);
    const files: File[] = [];
    for await (const f of makeCopy(q)) files.push(f);
    const raw = new Uint8Array(await files[0]!.arrayBuffer());
    await deleteAll();
    // One byte of its sound was changed on the way: the file is not whole.
    const cut = raw.slice();
    cut[2000]! ^= 1;
    expect(await takeCopy(q, pages, new Blob([cut]))).toBeNull();
    expect(await getTakes()).toEqual([]);
  });

  it("of a large mushaf is several files", () => {
    expect(partsOf([])).toBe(0);
    expect(partsOf([{ size: PART * 2 }, { size: 5 }])).toBe(2);
    expect(partsOf(Array.from({ length: 604 }, () => ({ size: 480_000 })))).toBe(13);
  });
});

describe("two words in one glyph", () => {
  it("the printed page and the words agree, also in the four ayahs where two are drawn as one", () => {
    const layout = JSON.parse(gunzipSync(readFileSync("public/data/quran2/madina-layout.json.gz")).toString("utf8")) as Array<Array<[string, Array<[number, number, string]>]>>;
    const two: string[] = [];
    for (const page of layout) {
      for (const [key, list] of page) {
        const [s, a] = key.split(":").map(Number) as [number, number];
        let next = q.first(s, a);
        for (const [n] of list.filter(([n]) => n > 0)) {
          const [w, count] = ofGlyph(q, s, a, n);
          if (w !== next) throw new Error(`${key}:${n}`);
          for (let k = 0; k < count; k++) if (glyphOf(q, w + k) !== `${key}:${n}`) throw new Error(`back from ${key}:${n}`);
          next += count;
          if (count === 2) two.push(`${key}:${n}`);
        }
        if (next !== q.after(s, a)) throw new Error(`${key} is not whole`);
      }
    }
    expect(two).toEqual(["2:181:3", "8:6:4", "13:37:8", "37:130:3"]);
  });
});
