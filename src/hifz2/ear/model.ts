/**
 * The listener's model, made on the device from the tajweed engine's own (HisnLabs
 * Tajweed v2, int8, Apache-2.0; src/quran2/tajweed/engine.ts): whoever has the engine
 * downloads nothing more, and whoever downloads this has the engine's model too.
 *
 * Its two opening layers are stored in a form that ONNX Runtime runs slowly
 * (ConvInteger). Here the same weights are run as ordinary convolutions, which takes
 * half the time. The file is an ONNX graph (protobuf); it is rewritten field by field
 * and must come out with a known SHA-256, or it is not used.
 */

/** What the rewritten model must be. */
export const EAR_MODEL_SHA256 = "fdfb4b30a40dd036f5cdfc671288c098285322986eca60d38b73b5384dea36fb";

type Field = { f: number; w: number; v: number | Uint8Array };

const text = new TextDecoder();
const encode = (s: string) => new TextEncoder().encode(s);

function fields(b: Uint8Array): Field[] {
  const out: Field[] = [];
  let i = 0;
  const varint = () => {
    let r = 0;
    let scale = 1;
    for (;;) {
      const c = b[i++]!;
      r += (c & 127) * scale;
      scale *= 128;
      if (c < 128) return r;
    }
  };
  while (i < b.length) {
    const start = i;
    const k = varint();
    const f = Math.floor(k / 8);
    const w = k & 7;
    if (w === 0) {
      const at = i;
      const v = varint();
      // A negative number takes ten bytes, more than a double holds: such a field is carried as it is.
      out.push(i - at > 7 ? { f: -1, w: -1, v: b.subarray(start, i) } : { f, w, v });
    } else {
      const n = w === 2 ? varint() : w === 5 ? 4 : w === 1 ? 8 : -1;
      if (n < 0) throw new Error("model: not a protobuf file");
      out.push({ f, w, v: b.subarray(i, i + n) });
      i += n;
    }
  }
  return out;
}

function varintOf(n: number): number[] {
  const o: number[] = [];
  for (;;) {
    const c = n % 128;
    n = Math.floor(n / 128);
    if (n) o.push(c + 128);
    else {
      o.push(c);
      return o;
    }
  }
}

function write(fs: Field[]): Uint8Array {
  const parts: Array<Uint8Array | number[]> = [];
  for (const { f, w, v } of fs) {
    if (w === -1) {
      parts.push(v as Uint8Array);
      continue;
    }
    parts.push(varintOf(f * 8 + w));
    if (typeof v === "number") parts.push(varintOf(v));
    else {
      if (w === 2) parts.push(varintOf(v.length));
      parts.push(v);
    }
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const bytesOf = (x: Field) => x.v as Uint8Array;
const strings = (fs: Field[], f: number) => fs.filter((x) => x.f === f).map((x) => text.decode(bytesOf(x)));

type Node = { inputs: string[]; outputs: string[]; type: string; fields: Field[] };
function nodeOf(raw: Uint8Array): Node {
  const fs = fields(raw);
  return { inputs: strings(fs, 1), outputs: strings(fs, 2), type: strings(fs, 4).join(""), fields: fs };
}
function node(type: string, inputs: string[], outputs: string[], name: string, attributes: Field[] = []): Field {
  const s = (f: number) => (x: string): Field => ({ f, w: 2, v: encode(x) });
  return { f: 1, w: 2, v: write([...inputs.map(s(1)), ...outputs.map(s(2)), s(3)(name), s(4)(type), ...attributes]) };
}

/** The model with its two opening layers as ordinary convolutions. */
export function faster(model: Uint8Array): Uint8Array {
  const file = fields(model);
  const at = file.findIndex((x) => x.f === 7);
  const graph = fields(bytesOf(file[at]!));
  const nodes = graph.map((x) => (x.f === 1 ? nodeOf(bytesOf(x)) : null));
  const drop = new Set<number>();
  const made: Field[][] = [];
  const LAYERS: Array<[number, string]> = [[1, "mel"], [2, "/Mul_1_output_0"]];
  for (const [k, x] of LAYERS) {
    const w = `m.enc.conv${k}.weight`;
    const out = `/conv${k}/Conv_output_0`;
    let conv: Node | null = null;
    nodes.forEach((n, i) => {
      if (!n) return;
      const first = n.outputs[0]!;
      if (n.type === "ConvInteger" && n.inputs[1] === `${w}_quantized`) conv = n;
      if ((first.startsWith(out) && n.type !== "Div") || (n.type === "DynamicQuantizeLinear" && n.inputs.length === 1 && n.inputs[0] === x) || first.startsWith(`/conv${k}/Conv_quant_scales`)) drop.add(i);
    });
    if (!conv) throw new Error("model: an opening layer is missing");
    const toFloat: Field = { f: 5, w: 2, v: write([{ f: 1, w: 2, v: encode("to") }, { f: 3, w: 0, v: 1 }, { f: 20, w: 0, v: 2 }]) };
    made.push([
      node("Cast", [`${w}_quantized`], [`${w}_f`], `ear_cast${k}`, [toFloat]),
      node("Mul", [`${w}_f`, `${w}_scale`], [`${w}_r`], `ear_scale${k}`),
      node("Conv", [x, `${w}_r`, `m.enc.conv${k}.bias`], [out], `ear_conv${k}`, (conv as Node).fields.filter((a) => a.f === 5)),
    ]);
  }
  const gone = new Set<string>();
  for (const i of drop) for (const o of nodes[i]!.outputs) gone.add(o);
  gone.delete("/conv1/Conv_output_0");
  gone.delete("/conv2/Conv_output_0");
  // Nodes must stand in the order of their use.
  const out: Field[] = [];
  const put = [false, false];
  graph.forEach((x, i) => {
    if (drop.has(i)) return;
    if (x.f === 13 && gone.has(strings(fields(bytesOf(x)), 1).join(""))) return;
    const n = nodes[i];
    if (n) {
      [1, 2].forEach((k, j) => {
        if (put[j] || !n.inputs.includes(`/conv${k}/Conv_output_0`)) return;
        out.push(...made[j]!);
        put[j] = true;
      });
    }
    out.push(x);
  });
  if (!put[0] || !put[1]) throw new Error("model: the opening layers lead nowhere");
  file[at] = { f: 7, w: 2, v: write(out) };
  return write(file);
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The listener's model from the engine's, checked. */
export async function makeEarModel(engineModel: ArrayBuffer): Promise<ArrayBuffer> {
  const out = faster(new Uint8Array(engineModel));
  if ((await sha256(out)) !== EAR_MODEL_SHA256) throw new Error("model: it did not come out as expected");
  return out.buffer as ArrayBuffer;
}
