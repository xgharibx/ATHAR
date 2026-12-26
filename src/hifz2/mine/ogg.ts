/**
 * Opus packets as a file that players know (Ogg, RFC 3533 and RFC 7845), and back: for a copy of one's voice, and for
 * whoever it is sent to when their phone's own kind of file cannot be made here.
 */
import { packet, type Packed } from "./pack";

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    t[i] = r >>> 0;
  }
  return t;
})();
function crcOf(b: Uint8Array): number {
  let c = 0;
  for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 255]!) >>> 0;
  return c;
}

/** The decoder's way in, at 48 kHz: what the coder adds before the first sample. */
const SKIP = 312;
/** Packets in one page of the file: a second. */
const EACH = 50;
/** One packet at 48 kHz, as the format counts whatever the sound's own rate. */
const TICKS = 960;
const SERIAL = 0x41544852;

function page(kind: number, position: number, number: number, packets: Uint8Array[]): Uint8Array {
  const lacing = packets.flatMap((p) => [...Array<number>(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  const out = new Uint8Array(27 + lacing.length + packets.reduce((n, p) => n + p.length, 0));
  const v = new DataView(out.buffer);
  out.set([0x4f, 0x67, 0x67, 0x53, 0, kind]);
  v.setBigInt64(6, BigInt(position), true);
  v.setUint32(14, SERIAL, true);
  v.setUint32(18, number, true);
  out[26] = lacing.length;
  out.set(lacing, 27);
  let at = 27 + lacing.length;
  for (const p of packets) {
    out.set(p, at);
    at += p.length;
  }
  v.setUint32(22, crcOf(out), true);
  return out;
}

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
function joined(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function toOgg(p: Packed, title = ""): Uint8Array<ArrayBuffer> {
  const head = new Uint8Array(19);
  head.set(ascii("OpusHead"));
  head[8] = 1;
  head[9] = 1;
  const h = new DataView(head.buffer);
  h.setUint16(10, SKIP, true);
  h.setUint32(12, p.rate, true);
  const words = (s: string) => {
    const b = new TextEncoder().encode(s);
    const n = new Uint8Array(4);
    new DataView(n.buffer).setUint32(0, b.length, true);
    return joined([n, b]);
  };
  const tags = title ? [`TITLE=${title}`] : [];
  const count = new Uint8Array(4);
  count[0] = tags.length;
  const pages = [page(2, 0, 0, [head]), page(0, 0, 1, [joined([ascii("OpusTags"), words("Athar"), count, ...tags.map(words)])])];
  const n = p.ends.length;
  for (let i = 0; i < n; i += EACH) {
    const list = Array.from({ length: Math.min(EACH, n - i) }, (_, k) => packet(p, i + k));
    pages.push(page(i + EACH >= n ? 4 : 0, SKIP + (i + list.length) * TICKS, pages.length, list));
  }
  return joined(pages);
}

/** Such a file, read again; null when it is none. */
export function fromOgg(file: Uint8Array): Packed | null {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const packets: Uint8Array[] = [];
  let part: Uint8Array[] = [];
  for (let at = 0; at + 27 <= file.length; ) {
    if (v.getUint32(at, false) !== 0x4f676753) return null;
    const n = file[at + 26]!;
    let data = at + 27 + n;
    for (let i = 0; i < n; i++) {
      const size = file[at + 27 + i]!;
      if (data + size > file.length) return null;
      part.push(file.subarray(data, data + size));
      data += size;
      if (size < 255) {
        packets.push(joined(part));
        part = [];
      }
    }
    at = data;
  }
  const [head, , ...sound] = packets;
  if (!head || new TextDecoder().decode(head.subarray(0, 8)) !== "OpusHead" || !sound.length) return null;
  let end = 0;
  return { coder: "opus", rate: new DataView(head.buffer, head.byteOffset).getUint32(12, true), bytes: joined(sound), ends: Uint32Array.from(sound, (p) => (end += p.length)) };
}
