// @vitest-environment jsdom
/** What goes to the sheikh and what comes back (src/hifz2/letter): whole inside a link, and his word over the listener's. */
import "fake-indexeddb/auto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getLetters, getSitting, getSpots, hold, keepLetter, lastSittings, saveSitting, getHeld } from "@/hifz2/db";
import type { QuranSounds } from "@/hifz2/ear/quran";
import { overrule, recordBy, takeIn } from "@/hifz2/letter/letters";
import { answerIn, answerLink, letterLink, NOTICED, read, RIGHT, shortLink, SITE, SLIP, TAJWEED, writeAnswer, writeLetter, type Answer, type Letter } from "@/hifz2/letter/post";
import { answerText, clock, letterText } from "@/hifz2/letter/tell";
import { noticedIn, ofPage, ofSitting, timesOf } from "@/hifz2/letter/what";
import { change, deleteAll, getTakes } from "@/hifz2/mine/store";
import type { Take } from "@/hifz2/mine/best";
import { MemoryTape } from "@/hifz2/mine/tape";
import { measured, SHEIKH, SHEIKH_TAJWEED, type Mark, type SittingRecord } from "@/hifz2/record";
import { hear } from "@/hifz2/tend/held";
import { loadSounds } from "@/hifz2/words";
import { clear, setUp } from "./hifz2Stage";

let q: QuranSounds;
beforeAll(async () => {
  setUp();
  q = await loadSounds();
}, 30_000);
beforeEach(async () => {
  await clear(q);
  await deleteAll();
});

const at = Date.UTC(2026, 11, 26, 9);
const w = (s: number, a: number, n: number) => q.first(s, a) + n - 1;
const page = (): Letter => {
  const [from, to] = [q.first(67, 1), q.after(67, 12)];
  return { id: at, from, to, name: "يوسف", sheikh: "أبو بكر", raw: true, noticed: [[w(67, 3, 4), NOTICED.alert], [w(67, 3, 5), NOTICED.alert], [w(67, 9, 1), NOTICED.pause]], times: Array.from({ length: to - from }, (_, i) => Math.round(i * 0.61 * 25) / 25) };
};
const answer = (x: Partial<Answer> = {}): Answer => ({ id: at, from: q.first(67, 1), to: q.after(67, 12), sheikh: "أبو بكر", accepted: true, marks: [{ word: w(67, 2, 5), says: SLIP, note: "بلا «ما»" }, { word: w(67, 3, 4), says: RIGHT }, { word: w(67, 8, 2), says: TAJWEED, note: "الغنة، المد" }], note: "أحسنت.\nراجع الغنة", ...x });

describe("a letter in a link", () => {
  it("comes back as it was written, and is short enough to go under a video", () => {
    const l = page();
    const link = letterLink(l);
    expect(link.startsWith(`${SITE}/ard/#`)).toBe(true);
    expect(read(link.split("#")[1]!)).toEqual({ letter: l });
    expect(letterText(l, "الملك ١–١٢").length).toBeLessThan(700);
    // The longest page of the mushaf, everything noticed in it: still under what a messenger lets stand under a video.
    const from = q.first(2, 1);
    const long: Letter = { ...l, from, to: from + 700, noticed: Array.from({ length: 60 }, (_, i) => [from + i * 11, NOTICED.vague]), times: Array.from({ length: 700 }, (_, i) => i * 0.7) };
    expect(letterText(long, "البقرة ١–٥٠").length).toBeLessThan(1000);
    expect(read(shortLink(long).split("#")[1]!)).toEqual({ letter: { ...long, times: null } });
  });

  it("an answer comes back as it was written, from the link or from the whole message", () => {
    const a = answer();
    expect(read(writeAnswer(a))).toEqual({ answer: { ...a, note: "أحسنت. راجع الغنة" } });
    const text = answerText(a, "الملك ١–١٢", (x) => q.key(x), (x) => q.key(x).split(":").slice(0, 2).join(":"));
    expect(answerIn(`[٢٦/١٢، ٩:٤١ م] أبو بكر: ${text}\n`)).toEqual({ ...a, note: "أحسنت. راجع الغنة" });
    expect(answerIn(answerLink(a).replace("/radd/#", "/quran/hifz/radd?d="))).not.toBeNull();
    expect(answerIn("السلام عليكم")).toBeNull();
    expect(answerIn(letterLink(page()))).toBeNull();
  });

  it("one that was cut or changed on its way is not read", () => {
    const data = writeLetter(page());
    for (let n = 1; n < data.length; n += 7) expect(read(data.slice(0, -n))).toBeNull();
    let read1 = 0;
    for (let i = 0; i < data.length; i++) if (read(data.slice(0, i) + (data[i] === "A" ? "B" : "A") + data.slice(i + 1))) read1++;
    expect(read1).toBe(0);
    for (const x of ["", "#", "abc", "a".repeat(30_000), "<script>", "../../x"]) expect(read(x)).toBeNull();
  });

  it("names and notes are only words: nothing in them turns or hides what stands around", () => {
    const l = { ...page(), name: "‮ي\u0000وسف‏", sheikh: "x".repeat(90) };
    const got = read(writeLetter(l)) as { letter: Letter };
    expect(got.letter.name).toBe("ي وسف");
    expect(got.letter.sheikh).toHaveLength(24);
  });

  it("the messages say it in words too, for whoever cannot open the link", () => {
    const text = answerText(answer(), "الملك ١–١٢", (x) => q.key(x), () => "الملك ٢");
    expect(text).toContain("مقبولة، وهذه ملاحظات:");
    expect(text).toContain("• الملك ٢: «67:2:5»، خطأ في الحفظ: بلا «ما»");
    expect(text).toContain("ملاحظة في التجويد: الغنة، المد");
    expect(text).toContain("صحيح: «67:3:4»");
    expect(answerText(answer({ accepted: false, marks: [], note: "" }), "الملك ١–١٢", String, String)).toContain("أعدها عليّ.");
    expect(answerText(answer({ marks: [], note: "" }), "الملك ١–١٢", String, String)).toContain("مقبولة، بارك الله فيك.");
    expect([clock(0), clock(62.9), clock(600)]).toEqual(["٠:٠٠", "١:٠٢", "١٠:٠٠"]);
  });
});

const slip = (words: number[], x: Partial<Mark> = {}): Mark => ({ kind: "alert", words, reason: 2, sound: 0, heard: 0, at: 0, ...x });
const recited = (marks: Mark[] = []): SittingRecord => ({ at: at - 3_600_000, ms: 90_000, way: "front", level: "sheikh", stretches: [[q.first(67, 1), q.after(67, 12)]], words: q.after(67, 12) - q.first(67, 1), marks, caught: [] });
const take = (from: number, to: number, x: Partial<Take> = {}): Omit<Take, "id"> => ({ page: 562, from, to, at: 1, frames: (to - from) * 10, size: 9, word: Int32Array.from({ length: to - from }, (_, i) => from + i), start: Int32Array.from({ length: to - from }, (_, i) => i * 10), dear: Array(q.ayahOf(to - 1) + 1 - q.ayahOf(from)).fill(0), clear: 30, helps: 0, vague: [], shape: new Uint8Array(48), ...x });
const sound = { coder: "adpcm" as const, rate: 16_000, bytes: new Uint8Array(3), ends: new Uint32Array([3]) };

describe("the sheikh's word", () => {
  it("becomes a record: his marks are slips that come back, and what he found right is taken back from the app's", async () => {
    await hold(Array.from({ length: 12 }, (_, i) => q.ayahOf(q.first(67, 1)) + i), "told", at - 90 * 86_400_000);
    const r = recited([slip([w(67, 3, 4)]), slip([w(67, 5, 6)])]);
    await saveSitting(q, r);
    expect((await getSpots()).map((x) => x.key).sort()).toEqual(["67:3:4", "67:5:6"]);
    const [id] = await change([{ take: take(q.first(67, 1), q.after(67, 12)), sound }], []);
    await keepLetter({ id: at, from: r.stretches[0]![0], to: r.stretches[0]![1], sheikh: "أبو بكر", record: r.at, takes: [id!] });
    const data = writeAnswer(answer());
    const got = await takeIn(q, answer(), data, false, at + 1000);
    expect(got).toBe(at + 1000);
    const his = (await getSitting(got!))!;
    expect(his).toMatchObject({ way: "person", sheikh: { name: "أبو بكر", accepted: true, note: "أحسنت.\nراجع الغنة", letter: at } });
    expect(his.marks.map((m) => [m.kind, m.words[0], m.reason, m.note])).toEqual([["alert", w(67, 2, 5), SHEIKH, "بلا «ما»"], ["aside", w(67, 8, 2), SHEIKH_TAJWEED, "الغنة، المد"]]);
    // The app's own mark goes where he said that it was right; the other stays.
    expect((await getSitting(r.at))!.marks.map((m) => m.words)).toEqual([[w(67, 5, 6)]]);
    expect((await getSpots()).map((x) => [x.key, x.reason]).sort()).toEqual([["67:2:5", SHEIKH], ["67:5:6", 2]]);
    // He accepted it: it stays in the mushaf as it is, and says so.
    expect((await getTakes())[0]!.sheikh).toEqual({ name: "أبو بكر", at: at + 1000 });
    expect((await getLetters())[0]).toMatchObject({ id: at, answer: { accepted: true, marks: 2, record: got } });
    // It is one of their recitations.
    expect(measured(his)).toBe(true);
    expect((await lastSittings(5)).map((x) => x.at)).toContain(got);
    // Opened once more: the same record. And another answer takes the place of the first.
    expect(await takeIn(q, answer(), data, false, at + 2000)).toBe(got);
    const other = answer({ accepted: false, marks: [] });
    const second = await takeIn(q, other, writeAnswer(other), false, at + 3000);
    expect(second).toBe(at + 3000);
    expect(await getSitting(got!)).toBeUndefined();
    expect((await getSpots()).map((x) => x.key)).toEqual(["67:5:6"]);
    // He wants it again after all: then it is not one he has accepted.
    expect((await getTakes())[0]!.sheikh).toBeUndefined();
  });

  it("is for what he heard: not for what came later by the same number, after everything was deleted", async () => {
    const [id] = await change([{ take: take(q.first(67, 1), q.after(67, 12), { at: at + 500 }), sound }], []);
    await keepLetter({ id: at, from: q.first(67, 1), to: q.after(67, 12), sheikh: "أبو بكر", takes: [id!] });
    await takeIn(q, answer(), writeAnswer(answer()), false, at + 1000);
    expect((await getTakes())[0]!.sheikh).toBeUndefined();
  });

  it("to a letter that was not sent from here is asked about first", async () => {
    const other = answer({ id: at + 99 });
    expect(await takeIn(q, other, writeAnswer(other))).toBeNull();
    expect(await lastSittings(5)).toEqual([]);
    const got = await takeIn(q, other, writeAnswer(other), true, at + 5);
    expect((await getSitting(got!))!.sheikh!.name).toBe("أبو بكر");
  });

  it("says of what he did not mark that it was right, and of what he wants again that it is not firm yet", () => {
    const r = recordBy({ at, from: q.first(67, 1), to: q.after(67, 3), name: "", accepted: true, note: "", marks: [{ word: w(67, 2, 5), says: SLIP }] });
    expect(hear(q, r).map((x) => x.grade)).toEqual([4, 2, 4]);
    expect(hear(q, { ...r, sheikh: { name: "", accepted: false } }).map((x) => x.grade)).toEqual([2, 2, 2]);
    // Recited to somebody who marked nothing down: that says nothing.
    expect(hear(q, { ...r, sheikh: undefined, marks: [] }).map((x) => x.grade)).toEqual([0, 0, 0]);
  });

  it("holds beside the phone as well", async () => {
    const r = recited([slip([w(67, 3, 4)]), { ...slip([w(67, 4, 2)]), kind: "vague", reason: 0 }]);
    await saveSitting(q, r);
    await overrule(q, r.at, [{ word: w(67, 3, 4), says: RIGHT }, { word: w(67, 4, 2), says: RIGHT }]);
    expect((await getSitting(r.at))!.marks).toEqual([]);
    expect(await getHeld()).toEqual([]);
  });
});

describe("what is sent", () => {
  it("of a page of the mushaf: its first unbroken part, and the words that were not heard well", () => {
    const [a, z] = [q.first(67, 1), q.after(67, 12)];
    const t = (x: Omit<Take, "id">, id: number) => ({ take: { ...x, id }, from: x.from, to: x.to });
    const what = ofPage({ q }, [t(take(a, q.after(67, 5), { vague: [a + 2] }), 1), t(take(q.first(67, 6), q.after(67, 8)), 2), t(take(q.first(67, 11), z), 3)])!;
    expect([what.from, what.to, what.takes, what.raw]).toEqual([a, q.after(67, 8), [1, 2], false]);
    expect(what.noticed).toEqual([[a + 2, NOTICED.vague]]);
    expect(ofPage({ q }, [])).toBeNull();
  });

  it("of a recitation: all of it, with its slips, and what Athar noticed", async () => {
    const from = q.first(112, 1);
    const said = [0, 1, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => from + i);
    const loud = [...Array(20).fill(-60), ...said.flatMap(() => [...Array(20).fill(-20), ...Array(12).fill(-60)]), ...Array(40).fill(-60)] as number[];
    const tape = new MemoryTape(5);
    loud.forEach((db) => tape.add(Float32Array.from({ length: 320 }, (_, i) => 10 ** (db / 20) * Math.SQRT2 * Math.sin(i / 3))));
    const words = Int32Array.from({ length: 15 }, (_, i) => from + i);
    const h = { at, tape, marks: [], recited: [{ words, at: words.map(() => 0), state: Uint8Array.from(words, (_, i) => (i < 11 ? 1 : 0)), walk: { word: Int32Array.from(said), time: Int32Array.from(said, (_, i) => 20 + i * 32), verdict: Uint8Array.from(said, (_, i) => (i === 3 ? 3 : 1)) } }] };
    const marks = [slip([from + 3]), slip([from + 9], { kind: "pause", reason: 0 }), slip([from + 3], { kind: "aside" })];
    const what = ofSitting({ q }, h, marks)!;
    // As far as the ayah in which they stopped.
    expect([what.from, what.to, what.raw, what.record]).toEqual([from, q.after(112, 4), true, at]);
    expect(what.noticed).toEqual([[from + 3, NOTICED.alert], [from + 9, NOTICED.pause]]);
    const s = (await what.sound())!;
    expect(s.words.map(([x]) => x)).toEqual(said);
    expect(s.sound.length / s.rate).toBeGreaterThan(7);
    const times = timesOf(s, what.from, what.to);
    expect(times).toHaveLength(what.to - what.from);
    // The word that was said twice is found where it was said first; and none goes back.
    expect(times[4]! - times[3]!).toBeCloseTo(1.28, 1);
    expect(times.every((t, i) => i === 0 || t >= times[i - 1]!)).toBe(true);
    expect(ofSitting({ q }, { ...h, recited: [] }, [])).toBeNull();
  });

  it("notices each word once, by what weighs most", () => {
    expect(noticedIn([slip([5, 6], { kind: "vague" }), slip([6], { kind: "alert" }), slip([90])], 0, 50)).toEqual([[5, 4], [6, 1]]);
  });
});
