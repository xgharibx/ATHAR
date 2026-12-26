/**
 * Android's own ear (EarPlugin, EarService): the same listener in a service of its
 * own, which goes on with the screen off, through a call, and when the page is away.
 */
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { appTape, levelsOf, soundOf } from "../mine/tape";
import type { Habits } from "./evidence";
import type { Ear, EarNews, OpenEar, Sitting, Trouble } from "./ear";
import type { EarEvent, View } from "./listener";
import { makeEarModel } from "./model";
import { digits, recitedOf, type NativeRecited } from "./told";

type NativeView = Omit<View, "words" | "state"> & { words: number[]; state: string };
type News = { seq: number; events: EarEvent[]; view: NativeView; behind: number };

type EarPlugin = {
  status(): Promise<{ model: boolean }>;
  /** A piece of the model; with the last one the whole file is checked against its hash. */
  putModel(o: { data: string; offset: number; total: number }): Promise<{ done: boolean }>;
  removeModel(): Promise<void>;
  prepare(): Promise<void>;
  /** Gives back the number of its tape. */
  open(o: { ranges: Array<[number, number]> | null; habits: Habits | null; tape?: "memory" | "file" }): Promise<{ tape: number }>;
  /** What happened since the piece of news numbered `seq` (the page was asleep), as one. */
  since(o: { seq: number }): Promise<News>;
  deafen(o: { on: boolean }): Promise<void>;
  rest(o: { on: boolean }): Promise<void>;
  lookAgain(): Promise<void>;
  clip(o: { from: number; to: number }): Promise<{ pcm?: string }>;
  hurry(): Promise<void>;
  settle(): Promise<{ recited: NativeRecited[] }>;
  turn(o: { ranges: Array<[number, number]> }): Promise<void>;
  believe(o: { ways: Array<[number, number]> }): Promise<void>;
  close(): Promise<{ recited: NativeRecited[]; frames: number }>;
  tape(o: { tape: number; from: number; to: number }): Promise<{ pcm?: string }>;
  levels(o: { tape: number }): Promise<{ levels: string }>;
  dropTape(o: { tape: number }): Promise<void>;
  addListener(name: "news", f: (n: News) => void): Promise<PluginListenerHandle>;
  addListener(name: "level", f: (n: { level: number }) => void): Promise<PluginListenerHandle>;
  addListener(name: "trouble", f: (n: { what: Trouble }) => void): Promise<PluginListenerHandle>;
};

// The plugin answers any property, «then» too: it is never returned from an async function.
const plugin = registerPlugin<EarPlugin>("AtharEar");

const viewOf = (v: NativeView): View => ({ ...v, words: Int32Array.from(v.words), state: digits(v.state) });

export async function nativeModelReady(): Promise<boolean> {
  try {
    return (await plugin.status()).model;
  } catch {
    return false;
  }
}

/** The engine's model, made the listener's own and handed to Android in pieces. */
export async function putNativeModel(engineModel: ArrayBuffer): Promise<void> {
  const bytes = new Uint8Array(await makeEarModel(engineModel));
  const PIECE = 768 * 1024;
  for (let offset = 0; offset < bytes.length; offset += PIECE) {
    const part = bytes.subarray(offset, offset + PIECE);
    let text = "";
    for (let i = 0; i < part.length; i += 0x8000) text += String.fromCharCode(...part.subarray(i, i + 0x8000));
    const { done } = await plugin.putModel({ data: btoa(text), offset, total: bytes.length });
    if (offset + PIECE >= bytes.length && !done) throw new Error("the listener's file did not arrive whole");
  }
}

export async function removeNativeModel(): Promise<void> {
  await plugin.removeModel();
}

/** The phone has one microphone, and opening it anew ends what was there: a sitting that was left while it was opening must not close the one after it. */
let latest = 0;

async function open(what: OpenEar, news: EarNews): Promise<Sitting> {
  const mine = ++latest;
  let seq = 0;
  const take = (n: News) => {
    if (n.seq <= seq) return;
    seq = n.seq;
    news.onNews(n.events, viewOf(n.view), n.behind);
  };
  // While the page sleeps its news may be lost: it asks again for what it missed.
  const catchUp = () => {
    if (document.visibilityState !== "visible") return;
    void plugin.since({ seq }).then(take, () => undefined);
  };
  const handles = await Promise.all([
    plugin.addListener("news", take),
    plugin.addListener("level", (n) => news.onLevel(n.level)),
    plugin.addListener("trouble", (n) => news.onTrouble(n.what)),
  ]);
  document.addEventListener("visibilitychange", catchUp);
  const leave = () => {
    document.removeEventListener("visibilitychange", catchUp);
    handles.forEach((h) => void h.remove());
  };
  let tape = 0;
  try {
    ({ tape } = await plugin.open({ ranges: what.ranges, habits: what.habits, ...(what.tape ? { tape: what.tape } : {}) }));
  } catch (error) {
    leave();
    const why = String(error);
    news.onTrouble(why.includes("denied") ? "denied" : why.includes("busy") ? "busy" : "stopped");
    throw error;
  }
  return {
    ...(what.tape ? { tape: appTape((from, to) => plugin.tape({ tape, from, to }), async () => levelsOf((await plugin.levels({ tape })).levels), () => void plugin.dropTape({ tape }).catch(() => undefined)) } : {}),
    deafen: (on) => void plugin.deafen({ on }),
    rest: async (on) => {
      try {
        await plugin.rest({ on });
        return true;
      } catch {
        news.onTrouble("busy");
        return false;
      }
    },
    lookAgain: () => void plugin.lookAgain(),
    hurry: () => void plugin.hurry(),
    settle: async () => {
      const { recited } = await plugin.settle();
      await plugin.since({ seq }).then(take, () => undefined);
      return recitedOf(recited);
    },
    turn: (ranges) => plugin.turn({ ranges }),
    believe: (ways) => void plugin.believe({ ways }),
    clip: async (from, to) => {
      const { pcm } = await plugin.clip({ from, to });
      return pcm ? Float32Array.from(soundOf(pcm), (v) => v / 32768) : null;
    },
    close: async () => {
      if (mine !== latest) {
        leave();
        return { recited: [], frames: 0 };
      }
      const r = await plugin.close();
      await plugin.since({ seq }).then(take, () => undefined);
      leave();
      return { recited: recitedOf(r.recited), frames: r.frames };
    },
  };
}

export const nativeEar: Ear = { prepare: () => plugin.prepare(), open };
