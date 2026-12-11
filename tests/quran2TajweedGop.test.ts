// @vitest-environment node
/**
 * «التسميع»: the confirmation of each remark by the model's own probabilities
 * (src/quran2/tajweed/gop.ts, confirmWithSounds in analyse.ts). A remark stands
 * only where the right pronunciation does not fit what was heard.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { classesOf, framesBetween, scoreSounds, type Frames } from "@/quran2/tajweed/gop";
import { confirmWithSounds, GOP_LP, judgeRecitation, SAID_MATCH, type AyahVerdict } from "@/quran2/tajweed/analyse";
import { expected, type AyahPieces } from "@/quran2/tajweed/imam";
import { PHONEMES } from "@/quran2/tajweed/ctc";

const C = PHONEMES.length + 1;
const LOW = Math.log(1e-6);

/** Frames for a script: each sound peaks for 2 frames, then 2 frames of blank; `swap` puts another sound in a place. */
function framesFor(labels: number[], swap: Record<number, number> = {}, t0 = 0, step = 0.02): Frames {
  const T = labels.length * 4 + 4;
  const lp = new Float32Array(T * C).fill(LOW);
  const put = (t: number, c: number) => {
    for (let k = 0; k < C; k++) lp[t * C + k] = LOW;
    lp[t * C + c] = Math.log(0.98);
  };
  for (let t = 0; t < T; t++) put(t, 0);
  labels.forEach((l, i) => {
    const c = swap[i] ?? l;
    put(2 + i * 4, c);
    put(3 + i * 4, c);
  });
  return { lp, frames: T, classes: C, t0, step };
}

const surah112 = JSON.parse(gunzipSync(readFileSync("public/data/quran2/tajweed/112.json.gz")).toString("utf8")) as AyahPieces[];

describe("gop: how well the right pronunciation fits", () => {
  it("scores every expected sound near 0 when the model heard just those sounds", () => {
    const labels = classesOf("قُل");
    const scores = scoreSounds(framesFor(labels), labels)!;
    expect(scores).toHaveLength(3);
    for (const s of scores) {
      expect(s.lp).toBeGreaterThan(-0.1);
      expect(s.margin).toBeGreaterThan(5);
    }
  });

  it("scores a sound far down when another was heard in its place", () => {
    const labels = classesOf("قُل");
    const other = classesOf("ر")[0]!;
    const scores = scoreSounds(framesFor(labels, { 2: other }), labels)!;
    expect(scores[0]!.lp).toBeGreaterThan(-0.1);
    expect(scores[2]!.lp).toBeLessThan(GOP_LP);
    expect(scores[2]!.margin).toBeLessThan(0);
  });

  it("needs a blank between two equal sounds (a long vowel's beats), and enough frames", () => {
    const labels = classesOf("اا");
    expect(scoreSounds(framesFor(labels), labels)).not.toBeNull();
    expect(scoreSounds({ ...framesFor(labels), frames: 1 }, labels)).toBeNull();
    expect(classesOf("ق x")).toContain(-1);
    expect(scoreSounds(framesFor(classesOf("ق")), classesOf("ق x"))).toBeNull();
  });

  it("joins the frames of the pieces within a stretch of time", () => {
    const a = framesFor(classesOf("قُل"), {}, 0);
    const b = framesFor(classesOf("هُوَ"), {}, a.frames * 0.02);
    const both = framesBetween([a, b], 0, 100)!;
    expect(both.frames).toBe(a.frames + b.frames);
    expect(framesBetween([a, b], 1000, 2000)).toBeNull();
  });
});

describe("a remark stands only where the word does not fit", () => {
  const ayah = surah112[0]!;
  const ref = expected(ayah, 0, ayah.t.length);
  const labels = classesOf(ref.phonemes);

  /** The ayah judged as heard perfectly, with the model's frames, then a remark put on word `k`. */
  function judged(frames: Frames, k: number): AyahVerdict {
    const times = labels.map((_, i) => 0.02 * (2 + i * 4 + 0.5));
    const v = judgeRecitation([{ s: 112, a: 1, pieces: ayah }], [{ heard: ref.phonemes, probs: labels.map(() => 0.98), times: [...times, times.at(-1)! + 0.1], ends: times.map((t) => t + 0.04) }])[0]!;
    v.words[k]!.notes = [{ rule: "letter", severity: "jali", expected: "x", heard: "y", pos: 0, msg: "test" }];
    v.words[k]!.match = 0.4;
    confirmWithSounds(v, ayah, [frames]);
    return v;
  }

  it("drops a remark on a word whose right sounds the model heard, and counts the word as said", () => {
    const v = judged(framesFor(labels), 1);
    expect(v.words[1]!.notes).toEqual([]);
    expect(v.words[1]!.match).toBeGreaterThanOrEqual(SAID_MATCH);
  });

  it("keeps it where another sound was heard in the word", () => {
    const [x] = ref.spans[1]!;
    const v = judged(framesFor(labels, { [x]: classesOf("ر")[0]! }), 1);
    expect(v.words[1]!.notes.map((n) => n.rule)).toEqual(["letter"]);
  });

  it("is used whenever the worker passes the frames (and not otherwise)", () => {
    const analyse = readFileSync("src/quran2/tajweed/analyse.ts", "utf8");
    expect(analyse).toContain("if (frames.length) verdicts.forEach((v, k) => confirmWithSounds(v, ayahs[k]!.pieces, frames));");
    const worker = readFileSync("src/quran2/tajweed/worker.ts", "utf8");
    expect(worker).toContain("frames: { lp: piece.lp, frames: piece.frames, classes: piece.classes, t0: offset - LEAD_SECONDS, step: piece.step },");
  });
});
