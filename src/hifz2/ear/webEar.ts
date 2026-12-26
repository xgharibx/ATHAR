/** The ear on the website and the iPhone: the web view's microphone, and the listener in a worker. */
import { cacheGet } from "@/quran2/data/cache";
import { ENGINE_FILES } from "@/quran2/tajweed/engine";
import { MemoryTape } from "../mine/tape";
import type { Ear, EarNews, OpenEar, Sitting } from "./ear";
import { loadVoices, loadWords } from "./data";
import { openMicrophone, type Microphone } from "./microphone";
import type { EarIn, EarOut } from "./worker";

let ready: Promise<Worker> | null = null;

/** The listener takes about 150 MB: it is let go of some minutes after the last sitting. */
const KEEP_MS = 3 * 60_000;
let resting: ReturnType<typeof setTimeout> | null = null;
function busy(): void {
  if (resting) clearTimeout(resting);
  resting = null;
}
function rest(): void {
  busy();
  resting = setTimeout(() => {
    void ready?.then((w) => w.terminate());
    ready = null;
  }, KEEP_MS);
}

function startWorker(): Promise<Worker> {
  ready ??= (async () => {
    const [model, wasm, words, voices] = await Promise.all([
      cacheGet<ArrayBuffer>(ENGINE_FILES.model.key),
      cacheGet<ArrayBuffer>(ENGINE_FILES.wasm.key),
      loadWords(),
      loadVoices(),
    ]);
    if (!model || !wasm) throw new Error("the listener is not on this device yet");
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "ear" });
    await new Promise<void>((resolve, reject) => {
      const first = (e: MessageEvent<EarOut>) => {
        w.removeEventListener("message", first);
        if (e.data.type === "ready") resolve();
        else reject(new Error(e.data.type === "failed" ? e.data.message : "the listener did not start"));
      };
      w.addEventListener("message", first);
      w.addEventListener("error", (e) => reject(new Error(e.message || "worker")), { once: true });
      w.postMessage({ type: "init", model, wasm, words, voices } satisfies EarIn);
    });
    return w;
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

/** The level a voice shows on the meter: a quiet voice already moves it. */
export function levelOf(pcm: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 4) sum += pcm[i]! * pcm[i]!;
  return Math.min(1, Math.sqrt(sum / (pcm.length / 4)) * 6);
}

/** So many minutes of a sitting's sound are held (two megabytes each): for whoever keeps their voice, and for whoever may begin to. */
const TAPE = { file: 60, memory: 15 };

/** The sitting before this one, while what was said last in it is being settled: the worker hears one at a time. */
let closing: Promise<unknown> = Promise.resolve();
/** Which one was opened last: one that was left while it was opening must not close the one after it. */
let latest = 0;

async function open(what: OpenEar, news: EarNews): Promise<Sitting> {
  const mine = ++latest;
  await closing;
  busy();
  const w = await startWorker();
  let deaf = false;
  let nextId = 1;
  const waiting = new Map<number, (m: EarOut | null) => void>();
  const onMessage = (e: MessageEvent<EarOut>) => {
    const m = e.data;
    if (m.type === "news") news.onNews(m.events, m.view, m.behind);
    else if (m.type === "failed") news.onTrouble("stopped");
    else if ("id" in m) {
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    }
  };
  /** The worker itself stopped: the next sitting starts another. */
  const onDeath = () => {
    ready = null;
    news.onTrouble("stopped");
    waiting.forEach((f) => f(null));
    waiting.clear();
  };
  const leave = () => {
    w.removeEventListener("message", onMessage);
    w.removeEventListener("error", onDeath);
    if (mine === latest) rest();
  };
  w.addEventListener("message", onMessage);
  w.addEventListener("error", onDeath);
  const send = (m: EarIn, transfer: Transferable[] = []) => w.postMessage(m, transfer);
  const ask = <T extends EarOut>(m: (id: number) => EarIn) =>
    new Promise<T | null>((resolve) => {
      const id = nextId++;
      waiting.set(id, (x) => resolve(x as T | null));
      send(m(id));
    });
  send({ type: "open", ranges: what.ranges, habits: what.habits });
  const tape = what.tape ? new MemoryTape(TAPE[what.tape]) : null;
  /** New sound, for the listener, and for the tape: both count the same frames. */
  const hear = (pcm: Float32Array) => {
    tape?.add(pcm);
    send({ type: "sound", pcm }, [pcm.buffer]);
  };
  const onSound = (pcm: Float32Array) => {
    if (deaf || away) return;
    news.onLevel(levelOf(pcm));
    if (pcm.length) hear(pcm);
  };
  const refused = (error: unknown) => {
    const name = error instanceof DOMException ? error.name : "";
    news.onTrouble(name === "NotReadableError" || name === "AbortError" ? "busy" : "denied");
  };
  // A breath of silence where the sound was cut, so that nothing said before runs into what comes after.
  const breath = () => hear(new Float32Array(4800));
  /** Taken away by a call, and given back. */
  let away = false;
  const onAway = (what: "call" | "back" | "stopped") => {
    if (what === "stopped") return news.onTrouble(what);
    if (away === (what === "call")) return;
    away = !away;
    if (away) news.onLevel(0);
    else breath();
    news.onTrouble(what);
  };
  let mic: Microphone | null;
  try {
    mic = await openMicrophone(onSound, onAway);
  } catch (error) {
    leave();
    refused(error);
    throw error;
  }
  return {
    ...(tape ? { tape } : {}),
    deafen: (on) => {
      if (deaf && !on) breath();
      deaf = on;
      mic?.hold?.(on);
      if (on) news.onLevel(0);
    },
    rest: async (on) => {
      if (mic?.hold) {
        mic.hold(on);
        return true;
      }
      if (on) {
        mic?.stop();
        mic = null;
        away = false;
        news.onLevel(0);
        return true;
      }
      try {
        mic ??= await openMicrophone(onSound, onAway);
        breath();
        return true;
      } catch (error) {
        refused(error);
        return false;
      }
    },
    lookAgain: () => send({ type: "look-again" }),
    hurry: () => send({ type: "hurry" }),
    settle: async () => {
      deaf = true;
      return (await ask<Extract<EarOut, { type: "settled" }>>((id) => ({ type: "settle", id })))?.recited ?? [];
    },
    turn: async (ranges) => send({ type: "turn", ranges }),
    believe: (ways) => send({ type: "believe", ways }),
    clip: async (from, to) => (await ask<Extract<EarOut, { type: "clip" }>>((id) => ({ type: "clip", id, from, to })))?.pcm ?? null,
    close: async () => {
      mic?.stop();
      mic = null;
      if (mine !== latest) {
        leave();
        return { recited: [], frames: 0 };
      }
      const closed = ask<Extract<EarOut, { type: "closed" }>>((id) => ({ type: "close", id }));
      closing = closed;
      const m = await closed;
      leave();
      return m ? { recited: m.recited, frames: m.frames } : { recited: [], frames: 0 };
    },
  };
}

export const webEar: Ear = {
  prepare: async () => {
    // Only looked at: it goes again if no sitting follows.
    if (!resting && !ready) rest();
    await startWorker();
  },
  open,
};
