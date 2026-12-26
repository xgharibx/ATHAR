/// <reference lib="webworker" />
/**
 * The listener off the page, for the website and the iPhone: the model in ONNX
 * Runtime Web (MIT, WebAssembly, one thread) and the listener's own rules. Sound is
 * heard here and dropped; nothing leaves the device.
 */
import * as ort from "onnxruntime-web/wasm-extern";
import glueUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import { Atlas } from "./atlas";
import { Evidence, type Habits } from "./evidence";
import { Hearing } from "./hearing";
import { Listener, type EarEvent, type Recited, type View } from "./listener";
import { makeEarModel } from "./model";
import { QuranSounds } from "./quran";

export type EarIn =
  | { type: "init"; model: ArrayBuffer; wasm: ArrayBuffer; words: Uint8Array; voices: string }
  /** Listen to these stretches of words, [from, to), or from wherever the reciter begins. */
  | { type: "open"; ranges: Array<[number, number]> | null; habits: Habits | null }
  | { type: "sound"; pcm: Float32Array }
  | { type: "hurry" }
  | { type: "look-again" }
  | { type: "clip"; id: number; from: number; to: number }
  | { type: "settle"; id: number }
  | { type: "turn"; ranges: Array<[number, number]> }
  | { type: "believe"; ways: Array<[number, number]> }
  | { type: "close"; id: number };
export type EarOut =
  | { type: "ready" }
  | { type: "failed"; message: string }
  | { type: "news"; events: EarEvent[]; view: View; behind: number }
  | { type: "clip"; id: number; pcm: Float32Array | null }
  | { type: "settled"; id: number; recited: Recited[] }
  | { type: "closed"; id: number; recited: Recited[]; frames: number };

const post = (m: EarOut, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);

let session: ort.InferenceSession | null = null;
let parts: { quran: QuranSounds; atlas: Atlas; table: Evidence } | null = null;
let listener: Listener | null = null;
let hearing: Hearing | null = null;
/** One thing at a time: a message waits for the one before it. */
let queue: Promise<void> = Promise.resolve();
let stepping = false;

const riwaya = () => new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
async function model(mel: Float32Array, moments: number): Promise<Float32Array> {
  const out = await session!.run({ mel: new ort.Tensor("float32", mel, [1, 80, moments]), riwaya: riwaya() });
  return out.logprobs!.data as Float32Array;
}

function news(): void {
  if (!listener || !hearing) return;
  post({ type: "news", events: listener.drain(), view: listener.view, behind: (hearing.heard - hearing.settled) * 20 });
}

async function steps(): Promise<void> {
  if (stepping || !hearing) return;
  stepping = true;
  try {
    // New sound comes in between two steps, so the queue is not held while there is more to hear.
    while (hearing && (await hearing.step(false))) {
      news();
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    stepping = false;
  }
}

const wordsOf = (ranges: Array<[number, number]>) => Int32Array.from(ranges.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i)));
/** Two seconds of silence: with them after it, the last word is judged at once. */
const AFTER = 32_000;
const still = async () => {
  while (stepping) await new Promise((r) => setTimeout(r, 10));
};

async function handle(msg: EarIn): Promise<void> {
  if (msg.type === "init") {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = { mjs: glueUrl };
    ort.env.wasm.wasmBinary = msg.wasm;
    session = await ort.InferenceSession.create(new Uint8Array(await makeEarModel(msg.model)), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    const quran = new QuranSounds(msg.words);
    parts = { quran, atlas: new Atlas(quran), table: Evidence.read(msg.voices, quran) };
    post({ type: "ready" });
  } else if (msg.type === "open") {
    if (!parts) throw new Error("the listener is not ready");
    listener = new Listener(parts.quran, parts.atlas, parts.table);
    listener.habits = msg.habits;
    hearing = new Hearing(model, listener);
    if (msg.ranges) listener.listenTo(wordsOf(msg.ranges));
    else listener.listenAnywhere();
    news();
  } else if (msg.type === "look-again") {
    listener?.lookAgain();
  } else if (msg.type === "clip") {
    const pcm = hearing?.clip(msg.from, msg.to) ?? null;
    post({ type: "clip", id: msg.id, pcm }, pcm ? [pcm.buffer] : []);
  } else if (msg.type === "settle") {
    await still();
    stepping = true;
    try {
      hearing?.feed(new Float32Array(AFTER));
      while (hearing && (await hearing.step(false))) news();
    } finally {
      stepping = false;
      post({ type: "settled", id: msg.id, recited: listener?.recited() ?? [] });
    }
  } else if (msg.type === "turn") {
    await still();
    listener?.turnTo(wordsOf(msg.ranges));
    news();
  } else if (msg.type === "believe") {
    for (const [sound, heard] of msg.ways) listener?.believe(sound, heard);
  } else if (msg.type === "close") {
    await still();
    try {
      // What was said last is still to be settled.
      while (hearing && (await hearing.step(true))) news();
    } finally {
      // Whatever happens, the page gets what was recited, and its record.
      post({ type: "closed", id: msg.id, recited: listener?.recited() ?? [], frames: hearing?.settled ?? 0 });
      listener = null;
      hearing = null;
    }
  }
}

self.onmessage = (e: MessageEvent<EarIn>) => {
  // Messages come only from the page that started this worker (they carry no
  // origin); anything that names another origin is not ours.
  if (e.origin && e.origin !== self.location.origin) return;
  const msg = e.data;
  if (msg.type === "sound" || msg.type === "hurry") {
    if (msg.type === "sound") hearing?.feed(msg.pcm);
    else hearing?.hurry();
    void steps().catch((error) => post({ type: "failed", message: String(error) }));
    return;
  }
  queue = queue.then(() => handle(msg)).catch((error) => post({ type: "failed", message: error instanceof Error ? error.message : String(error) }));
};
