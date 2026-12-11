// @vitest-environment node
/**
 * «التسميع»: real recitations through the app's own engine (features, model, judging,
 * confirmation), for measuring it. Skipped unless TAJ_DIR is set:
 *   TAJ_DIR      a folder with engine/model-int8.onnx (the app's pinned model)
 *   TAJ_CASES    JSON: [{ name, files: [16 kHz mono float32 PCM…], ayahs: [[s, a]…], gap?, rate? }]
 *   TAJ_GOP=1    pass the model's frames, as the app does (the confirmation runs)
 * It writes TAJ_DIR/report.json: per recitation, its words, remarks and each word's sound scores.
 * How it was used (docs/QURAN_V2.md, «Phase 8»): RetaSy's Quranic Audio Dataset (people's
 * recitations judged correct or not), al-Minshawi and al-Husary from everyayah, and the same
 * with words cut out or swapped in.
 */
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, it, vi } from "vitest";
import { modelInput } from "@/quran2/tajweed/mel";
import { decode, withLead } from "@/quran2/tajweed/ctc";
import { cutPoints, judgeRecitation, RATE } from "@/quran2/tajweed/analyse";
import { resampleTo16k } from "@/quran2/tajweed/capture";
import { classesOf, framesBetween, scoreSounds, type Frames } from "@/quran2/tajweed/gop";
import { recited } from "@/quran2/tajweed/imam";
import { LEAD_SECONDS } from "@/quran2/tajweed/ctc";

const T = process.env.TAJ_DIR!;
const CASES = JSON.parse(process.env.TAJ_CASES ?? "[]") as Array<{ name: string; files: string[]; ayahs: Array<[number, number]>; gap?: number; rate?: number }>;

describe.skipIf(!T)("the engine on real recitations", () => {
  it("judges", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      const m = String(url).match(/tajweed\/(\d{3})\.json\.gz/);
      if (!m) throw new Error("fetch " + url);
      const body = readFileSync(`public/data/quran2/tajweed/${m[1]}.json.gz`);
      return new Response(body);
    });
    const { loadSurahPieces } = await import("@/quran2/tajweed/pieces");
    const ort = await import("onnxruntime-web");
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(new Uint8Array(readFileSync(`${T}/engine/model-int8.onnx`)));
    const hear = async (audio: Float32Array) => {
      const padded = withLead(audio);
      const { data, frames } = modelInput(padded);
      const out = await session.run({ mel: new ort.Tensor("float32", data, [1, 80, frames]), riwaya: new ort.Tensor("int64", BigInt64Array.from([0n]), [1]) });
      const lp = out.logprobs!;
      const nf = lp.dims[1]!;
      return { ...decode(lp.data as Float32Array, nf, padded.length), lp: lp.data as Float32Array, frames: nf, step: padded.length / 16000 / nf };
    };
    const report: unknown[] = [];
    for (const c of CASES) {
      const parts = c.files.map((f) => { const b = readFileSync(f); const x = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); return c.rate && c.rate !== 16000 ? resampleTo16k(x, c.rate) : x; });
      const gap = new Float32Array(Math.round((c.gap ?? 0.6) * RATE));
      const total = parts.reduce((n, p) => n + p.length + gap.length, 0);
      const audio = new Float32Array(total);
      let o = 0;
      for (const p of parts) { audio.set(p, o); o += p.length + gap.length; }
      const cuts = cutPoints(audio);
      const heard = [];
      const fr: Frames[] = [];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const piece = await hear(audio.subarray(cuts[i], cuts[i + 1]));
        const off = cuts[i]! / RATE;
        const fm = { lp: piece.lp, frames: piece.frames, classes: 43, t0: off - LEAD_SECONDS, step: piece.step };
        heard.push({ heard: piece.heard, probs: piece.probs, times: piece.times.map((t) => t + off), ends: piece.ends.map((t) => t + off), ...(process.env.TAJ_GOP ? { frames: fm } : {}) });
        fr.push(fm);
      }
      const ayahs = [];
      for (const [s, a] of c.ayahs) ayahs.push({ s, a, pieces: (await loadSurahPieces(s))[a - 1]! });
      const verdicts = judgeRecitation(ayahs, heard);
      const wordScores: unknown[] = [];
      verdicts.forEach((v, k) => {
        const times = v.words.flatMap((w) => (w.at ? [w.at[0], w.at[1]] : []));
        const ref = v.heard ? recited(ayahs[k]!.pieces, v.heard) : null;
        let scores: ReturnType<typeof scoreSounds> = null;
        if (ref && times.length) {
          const win = framesBetween(fr, Math.min(...times) - 0.5, Math.max(...times) + 0.5);
          if (win) scores = scoreSounds(win, classesOf(ref.phonemes));
        }
        // map char index -> label index (spaces dropped)
        const map: number[] = [];
        let li = 0;
        if (ref) for (const ch of ref.phonemes) { map.push(ch === " " ? -1 : li); if (ch !== " ") li++; }
        v.words.forEach((w, wi) => {
          let minLp = null as number | null, minMargin = null as number | null;
          const ph: Array<[string, number, number]> = [];
          if (scores && ref) {
            const [x, y] = ref.spans[wi]!;
            for (let c = x; c < y; c++) { const l = map[c]!; if (l < 0) continue; const sc = scores[l]!; ph.push([ref.phonemes[c]!, +sc.lp.toFixed(2), +sc.margin.toFixed(2)]); minLp = minLp === null ? sc.lp : Math.min(minLp, sc.lp); minMargin = minMargin === null ? sc.margin : Math.min(minMargin, sc.margin); }
          }
          wordScores.push({ ayah: `${v.s}:${v.a}`, w: wi, at: w.at, jali: w.notes.some((n) => (n as { severity?: string }).severity === "jali"), notes: w.notes.length, rules: w.notes.map((n) => n.rule), match: w.match, minLp, minMargin, aligned: Boolean(scores), ph, word: ref ? ref.phonemes.slice(ref.spans[wi]![0], ref.spans[wi]![1]) : "" });
        });
      });
      let words = 0, flagged = 0, skipped = 0, jali = 0, khafi = 0, unsaid = 0;
      const notes: string[] = [];
      const rules: string[] = [];
      for (const v of verdicts) for (const w of v.words) {
        words++;
        const sk = w.notes.some((n) => n.rule === "word");
        if (sk) skipped++;
        if (sk || w.match < 0.6) unsaid++;
        if (w.notes.some((n) => (n as { severity?: string }).severity === "jali")) jali++;
        else if (w.notes.length) khafi++;
        for (const n of w.notes) rules.push(`${(n as { severity?: string }).severity}:${n.rule}`);
        if (w.notes.length) { flagged++; notes.push(`${v.s}:${v.a}#${w.index} m=${w.match.toFixed(2)} [${w.notes.map((n) => n.rule).join(",")}] ${w.notes.map((n) => n.msg).join(" | ").slice(0, 140)}`); }
      }
      report.push({ name: c.name, seconds: +(audio.length / RATE).toFixed(1), pieces: cuts.length - 1, words, flagged, skipped, jali, khafi, unsaid, rules, notes, heard: verdicts.map((v) => v.heard).join(" | "), wordScores });
    }
    writeFileSync(`${T}/report.json`, JSON.stringify(report, null, 1));
  }, 600_000);
});
