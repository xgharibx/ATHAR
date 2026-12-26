/**
 * A recitation to be seen and heard in any messenger: the printed page, and each word lit as the person says it. Drawn
 * and coded on their own phone (H.264 and AAC by the device's coders, put together in mine/mp4.ts); it goes nowhere until
 * they send it.
 */
import { arDigits } from "@/quran2/data/arabic";
import { juzName } from "@/quran2/data/divisions";
import { loadMadinaPage, madinaFont, madinaLines, type MadinaPage } from "@/quran2/data/madina";
import { juzOf } from "@/quran2/data/meta";
import { toMp4, type PictureTrack, type Sample } from "../mine/mp4";
import { aac, type Speech } from "../mine/speak";
import { ofGlyph, pageOfWord, surahName, type Quran } from "../words";

const WIDTH = 720;
const HEIGHT = 1280;
const CODEC: VideoEncoderConfig = { codec: "avc1.42001f", width: WIDTH, height: HEIGHT, bitrate: 900_000, framerate: 12, avc: { format: "avc" } };
/** The colours of the page by day, as the section has them (quran2.css, hifz2.css). */
const PAPER = "#f8f3e8";
const INK = "#100f0c";
const RULE = "#3c624b";
const GOLD = "#a8843f";
const SOFT = "#425a47";
const LAMP = "rgba(204, 150, 58, 0.42)";
/** The page's lines: between which edges, from where, and how high each is. */
const LEFT = 44;
const RIGHT = WIDTH - 44;
const TOP = 158;
const LINE = 66;
const SIZE = 45;
/** A picture at least this often (seconds), and one that stands by itself. */
const OFTEN = 1;
const KEY = 6;

export const canFilm = async (): Promise<boolean> => {
  try {
    return typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined" && (await VideoEncoder.isConfigSupported(CODEC)).supported === true;
  } catch {
    return false;
  }
};

type Box = { x: number; y: number; w: number; h: number };
type Drawn = { paper: HTMLCanvasElement; ink: HTMLCanvasElement; at: Map<number, Box> };

function sheet(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = WIDTH;
  c.height = HEIGHT;
  const g = c.getContext("2d");
  if (!g) throw new Error("no canvas");
  return [c, g];
}

/** The page as it is printed, on two sheets: what lies under the light, and the letters over it. */
async function draw(quran: Quran, page: number, from: number, to: number, who: string): Promise<Drawn> {
  const { q, meta, text } = quran;
  const count = (s: number, a: number) => text.surahs[s - 1]?.ayahs[a - 1]?.words.length;
  const [data, after, family] = await Promise.all([loadMadinaPage(page, count), page < 604 ? loadMadinaPage(page + 1, count) : Promise.resolve<MadinaPage | null>(null), madinaFont(page, "plain")]);
  await Promise.all([document.fonts.load(`${SIZE}px "${family}"`), document.fonts.load('700 34px "Amiri"', "سورة"), document.fonts.load('34px "Amiri Quran"', "بسم"), document.fonts.load('600 26px "IBM Plex Sans Arabic"', "أثر")]);
  const [paper, p] = sheet();
  const [ink, g] = sheet();
  p.fillStyle = PAPER;
  p.fillRect(0, 0, WIDTH, HEIGHT);
  p.strokeStyle = RULE;
  p.lineWidth = 3;
  p.strokeRect(22, 118, WIDTH - 44, TOP + 15 * LINE - 118 + 14);
  p.lineWidth = 1;
  p.strokeRect(29, 125, WIDTH - 58, TOP + 15 * LINE - 118);
  g.direction = "rtl";
  g.textBaseline = "middle";

  const [s0, a0] = q.ref(quran.pages[page - 1]!);
  g.fillStyle = INK;
  g.font = '700 30px "Amiri"';
  g.textAlign = "right";
  g.fillText(`سورة ${surahName(s0)}`, WIDTH - 34, 84);
  g.textAlign = "left";
  g.fillText(juzName(juzOf(meta, s0, a0)), 34, 84);

  const first = after?.glyphs[0];
  const head = first?.a === 1 ? after!.glyphs.find((x) => x.s === first.s && x.n === 1) : undefined;
  const at: Drawn["at"] = new Map();
  const lines = madinaLines(data, head ? { s: head.s, line: head.line } : null);
  // The first two pages stand in the middle, eight lines each.
  const down = page <= 2 ? 3 : 0;
  lines.slice(0, 15 - down).forEach((line, i) => {
    const y = TOP + (i + down) * LINE + LINE / 2;
    if (line.kind === "surah") {
      g.strokeStyle = GOLD;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(LEFT + 8, y - 25, RIGHT - LEFT - 16, 50, 14);
      g.stroke();
      g.fillStyle = INK;
      g.textAlign = "center";
      g.font = '700 32px "Amiri"';
      g.fillText(`سورة ${surahName(line.s)}`, WIDTH / 2, y + 2);
    } else if (line.kind === "basmala") {
      g.fillStyle = INK;
      g.textAlign = "center";
      g.font = '33px "Amiri Quran"';
      g.fillText(text.surahs[line.s - 1]?.basmala ?? "", WIDTH / 2, y);
    } else if (line.kind === "glyphs") {
      g.font = `${SIZE}px "${family}"`;
      const widths = line.glyphs.map((x) => g.measureText(x.code).width);
      const all = widths.reduce((n, w) => n + w, 0);
      const fit = Math.min(1, (RIGHT - LEFT) / all);
      g.font = `${(SIZE * fit).toFixed(2)}px "${family}"`;
      const centred = page <= 2;
      const gap = centred ? 8 : line.glyphs.length > 1 ? Math.max(0, RIGHT - LEFT - all * fit) / (line.glyphs.length - 1) : 0;
      let x = centred ? WIDTH / 2 + (all * fit + gap * (line.glyphs.length - 1)) / 2 : RIGHT;
      g.textAlign = "right";
      line.glyphs.forEach((glyph, k) => {
        const w = widths[k]! * fit;
        const [word, n] = glyph.n ? ofGlyph(q, glyph.s, glyph.a, glyph.n) : [q.after(glyph.s, glyph.a) - 1, 0];
        const mine = word >= from && word < to;
        g.globalAlpha = mine ? 1 : 0.28;
        g.fillStyle = INK;
        g.fillText(glyph.code, x, y);
        g.globalAlpha = 1;
        for (let j = 0; j < n; j++) at.set(word + j, { x: x - w, y: y - LINE / 2 + 5, w, h: LINE - 10 });
        x -= w + gap;
      });
    }
  });
  g.fillStyle = SOFT;
  g.textAlign = "center";
  g.font = '600 26px "IBM Plex Sans Arabic"';
  g.fillText(arDigits(page), WIDTH / 2, TOP + 15 * LINE + 38);
  g.font = '600 25px "IBM Plex Sans Arabic"';
  g.fillText(who, WIDTH / 2, 34);
  return { paper, ink, at };
}

/**
 * `who`: what stands over the page, whose recitation it is. Null where this device cannot make it. `onPart`: how much of
 * it is done, 0 to 1.
 */
export async function film(quran: Quran, s: Speech, range: [number, number], who: string, name: string, onPart: (share: number) => void = () => undefined): Promise<File | null> {
  if (!s.words.length || !(await canFilm())) return null;
  const track = await aac(s);
  if (!track) return null;
  onPart(0.2);
  const length = s.sound.length / s.rate;
  /** Every moment at which something changes. */
  const moments: Array<{ at: number; word: number }> = [{ at: 0, word: -1 }];
  for (const [word, at] of s.words) {
    const last = moments[moments.length - 1]!;
    if (at - last.at < 0.06) last.word = word;
    else {
      for (let t = last.at + OFTEN; t < at - 0.2; t += OFTEN) moments.push({ at: t, word: last.word });
      moments.push({ at, word });
    }
  }
  for (let t = moments[moments.length - 1]!.at + OFTEN; t < length - 0.2; t += OFTEN) moments.push({ at: t, word: moments[moments.length - 1]!.word });

  const pages = new Map<number, Drawn>();
  const samples: Sample[] = [];
  const CLOCK = 90_000;
  let config: Uint8Array | null = null;
  let failed: unknown = null;
  const coder = new VideoEncoder({
    output: (chunk, meta) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      samples.push({ bytes, length: 0, key: chunk.type === "key" });
      const d = meta?.decoderConfig?.description;
      if (d) config = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice();
    },
    error: (e) => (failed = e),
  });
  const [canvas, g] = sheet();
  try {
    coder.configure(CODEC);
    let page = pageOfWord(quran.pages, s.words[0]![0]);
    let key = -KEY;
    for (const [i, m] of moments.entries()) {
      if (failed) break;
      const now = m.word >= 0 ? pageOfWord(quran.pages, m.word) : page;
      const turned = now !== page;
      page = now;
      let d = pages.get(page);
      if (!d) {
        d = await draw(quran, page, range[0], range[1], who);
        pages.set(page, d);
      }
      g.drawImage(d.paper, 0, 0);
      const box = d.at.get(m.word);
      if (box) {
        g.fillStyle = LAMP;
        g.beginPath();
        g.roundRect(box.x - 3, box.y, box.w + 6, box.h, 14);
        g.fill();
      }
      g.drawImage(d.ink, 0, 0);
      g.fillStyle = "rgba(60, 98, 75, 0.2)";
      g.fillRect(34, HEIGHT - 30, WIDTH - 68, 6);
      g.fillStyle = GOLD;
      const done = (WIDTH - 68) * Math.min(1, m.at / length);
      g.fillRect(WIDTH - 34 - done, HEIGHT - 30, done, 6);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(m.at * 1e6), duration: Math.round(((moments[i + 1]?.at ?? length) - m.at) * 1e6) });
      const alone = turned || m.at - key >= KEY;
      if (alone) key = m.at;
      coder.encode(frame, { keyFrame: alone });
      frame.close();
      while (coder.encodeQueueSize > 6 && !failed) await new Promise((r) => setTimeout(r, 4));
      if (i % 12 === 0) onPart(0.2 + (0.75 * i) / moments.length);
    }
    await coder.flush();
  } catch (error) {
    failed = error;
  } finally {
    if (coder.state !== "closed") coder.close();
  }
  if (failed || !config || samples.length !== moments.length) return null;
  samples.forEach((x, i) => (x.length = Math.round((moments[i + 1]?.at ?? length) * CLOCK) - Math.round(moments[i]!.at * CLOCK)));
  const picture: PictureTrack = { clock: CLOCK, config, samples, width: WIDTH, height: HEIGHT };
  onPart(1);
  return new File(toMp4(track, picture), `${name}.mp4`, { type: "video/mp4" });
}
