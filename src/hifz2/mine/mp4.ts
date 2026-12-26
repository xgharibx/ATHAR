/**
 * Sound, and a picture with it, as the one kind of file that every phone and every messenger plays (MP4: H.264 and AAC,
 * coded by the device itself). What the file says of itself comes first, so that it begins to play before it has come
 * whole.
 */

/** A coded part: its bytes, how long it lasts (in the track's own clock), and whether it stands by itself. */
export type Sample = { bytes: Uint8Array; length: number; key?: boolean };
export type SoundTrack = { rate: number; config: Uint8Array; samples: Sample[]; bits: number };
export type PictureTrack = { clock: number; config: Uint8Array; samples: Sample[]; width: number; height: number };

type Piece = Uint8Array | number[];
const u8 = (...x: number[]) => x;
const u16 = (x: number) => [(x >> 8) & 255, x & 255];
const u32 = (x: number) => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255];
const text = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const zeros = (n: number) => Array<number>(n).fill(0);

function joined(parts: Piece[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
function box(name: string, ...parts: Piece[]): Uint8Array<ArrayBuffer> {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0);
  return joined([u32(size), text(name), ...parts]);
}
const full = (name: string, version: number, flags: number, ...parts: Piece[]) => box(name, u32((version << 24) | flags), ...parts);

/** The file's own clock: a thousandth of a second. */
const CLOCK = 1000;
const MATRIX = [...u32(0x10000), ...zeros(12), ...u32(0x10000), ...zeros(12), ...u32(0x40000000)];

function esds(config: Uint8Array, bits: number): Uint8Array {
  const tag = (kind: number, ...parts: Piece[]) => {
    const body = joined(parts);
    return joined([u8(kind, 0x80, 0x80, 0x80, body.length), body]);
  };
  const special = tag(5, config);
  const decoder = tag(4, u8(0x40, 0x15), zeros(3), u32(bits), u32(bits), special);
  return full("esds", 0, 0, tag(3, u16(1), u8(0), decoder, tag(6, u8(2))));
}

type Track = { id: number; clock: number; samples: Sample[]; kind: "soun" | "vide"; entry: Uint8Array; head: Uint8Array; width: number; height: number };

/** Runs of samples that last as long as each other. */
function lengths(samples: Sample[]): Piece[] {
  const runs: Array<[number, number]> = [];
  for (const s of samples) {
    const last = runs[runs.length - 1];
    if (last?.[1] === s.length) last[0]++;
    else runs.push([1, s.length]);
  }
  return [u32(runs.length), ...runs.flatMap(([n, l]) => [u32(n), u32(l)])];
}

/** `chunks`: how many samples each run of the track in the file holds, and where it begins. */
function trak(t: Track, chunks: Array<{ count: number; at: number }>): Uint8Array {
  const length = t.samples.reduce((n, s) => n + s.length, 0);
  const runs: Array<[number, number]> = [];
  chunks.forEach((c, i) => {
    if (runs[runs.length - 1]?.[1] !== c.count) runs.push([i + 1, c.count]);
  });
  const keys = t.kind === "vide" ? t.samples.flatMap((s, i) => (s.key ? [i + 1] : [])) : [];
  const stbl = box(
    "stbl",
    full("stsd", 0, 0, u32(1), t.entry),
    full("stts", 0, 0, ...lengths(t.samples)),
    ...(keys.length ? [full("stss", 0, 0, u32(keys.length), ...keys.map(u32))] : []),
    full("stsc", 0, 0, u32(runs.length), ...runs.flatMap(([from, n]) => [u32(from), u32(n), u32(1)])),
    full("stsz", 0, 0, u32(0), u32(t.samples.length), ...t.samples.map((s) => u32(s.bytes.length))),
    full("stco", 0, 0, u32(chunks.length), ...chunks.map((c) => u32(c.at))),
  );
  return box(
    "trak",
    full("tkhd", 0, 3, u32(0), u32(0), u32(t.id), u32(0), u32(Math.round((length / t.clock) * CLOCK)), zeros(8), u16(0), u16(0), u16(t.kind === "soun" ? 0x100 : 0), u16(0), MATRIX, u32(t.width << 16), u32(t.height << 16)),
    box(
      "mdia",
      full("mdhd", 0, 0, u32(0), u32(0), u32(t.clock), u32(length), u16(0x55c4), u16(0)),
      full("hdlr", 0, 0, u32(0), text(t.kind), zeros(12), text("Athar"), u8(0)),
      box("minf", t.head, box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))), stbl),
    ),
  );
}

/** So much of each track lies together in the file (seconds). */
const CHUNK = 1;
function chunked(t: Track): Array<{ from: number; to: number; time: number; size: number }> {
  const out: Array<{ from: number; to: number; time: number; size: number }> = [];
  let time = 0;
  for (let i = 0; i < t.samples.length; ) {
    const begins = time;
    let k = i;
    let size = 0;
    while (k < t.samples.length && (k === i || (time - begins) / t.clock < CHUNK)) {
      time += t.samples[k]!.length;
      size += t.samples[k]!.bytes.length;
      k++;
    }
    out.push({ from: i, to: k, time: begins / t.clock, size });
    i = k;
  }
  return out;
}

export function toMp4(sound: SoundTrack, picture?: PictureTrack): Uint8Array<ArrayBuffer>[] {
  const tracks: Track[] = [];
  if (picture) {
    const entry = box("avc1", zeros(6), u16(1), zeros(16), u16(picture.width), u16(picture.height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box("avcC", picture.config));
    tracks.push({ id: 1, clock: picture.clock, samples: picture.samples, kind: "vide", entry, head: full("vmhd", 0, 1, zeros(8)), width: picture.width, height: picture.height });
  }
  const entry = box("mp4a", zeros(6), u16(1), zeros(8), u16(1), u16(16), u32(0), u32(sound.rate << 16), esds(sound.config, sound.bits));
  tracks.push({ id: tracks.length + 1, clock: sound.rate, samples: sound.samples, kind: "soun", entry, head: full("smhd", 0, 0, u32(0)), width: 0, height: 0 });

  const runs = tracks.flatMap((t) => chunked(t).map((c) => ({ ...c, t }))).sort((a, b) => a.time - b.time || a.t.id - b.t.id);
  const ftyp = picture ? box("ftyp", text("isom"), u32(0x200), text("isomiso2avc1mp41")) : box("ftyp", text("M4A "), u32(0x200), text("M4A mp42isom"));
  const long = Math.max(...tracks.map((t) => t.samples.reduce((n, s) => n + s.length, 0) / t.clock));
  const moov = (base: number) => {
    let at = base;
    const where = new Map<Track, Array<{ count: number; at: number }>>(tracks.map((t) => [t, []]));
    for (const r of runs) {
      where.get(r.t)!.push({ count: r.to - r.from, at });
      at += r.size;
    }
    return box(
      "moov",
      full("mvhd", 0, 0, u32(0), u32(0), u32(CLOCK), u32(Math.round(long * CLOCK)), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
      ...tracks.map((t) => trak(t, where.get(t)!)),
    );
  };
  // Its own size does not depend on where the rest lies.
  const size = moov(0).length;
  const base = ftyp.length + size + 8;
  const data = runs.flatMap((r) => r.t.samples.slice(r.from, r.to).map((s) => s.bytes));
  return [joined([ftyp, moov(base), u32(8 + data.reduce((n, d) => n + d.length, 0)), text("mdat")]), joined(data)];
}
