/**
 * The ear of «الحفظ والتسميع», the same to the page wherever it runs: in the Android
 * app a service of its own (nativeEar.ts), on the website and the iPhone a worker (webEar.ts).
 */
import { Capacitor } from "@capacitor/core";
import type { Tape } from "../mine/tape";
import type { Habits } from "./evidence";
import type { EarEvent, Recited, View } from "./listener";

export type { EarEvent, Recited, View } from "./listener";

/** What went wrong with the ear itself. */
export type Trouble =
  /** The microphone was refused, or another app holds it. */
  | "denied"
  | "busy"
  /** A phone call, or another app, has taken the microphone for a while, and given it back. */
  | "call"
  | "back"
  /** The listener stopped. */
  | "stopped";

export type EarNews = {
  /** What happened, and how the words stand. `behind` is how much sound was heard but not understood yet (ms). */
  onNews: (events: EarEvent[], view: View, behind: number) => void;
  /** The voice's level, 0 to 1, about ten times a second. */
  onLevel: (level: number) => void;
  onTrouble: (what: Trouble) => void;
};

export type Sitting = {
  /** Hear nothing for a while: the reciter's voice is playing. */
  deafen: (on: boolean) => void;
  /** Let go of the microphone, or take it back; false when it cannot be had. */
  rest: (on: boolean) => Promise<boolean>;
  /** «لستُ هنا»: look for the place again. */
  lookAgain: () => void;
  /** The sound of frames [from, to), 16 kHz, as long as it is kept (the last minute). */
  clip: (from: number, to: number) => Promise<Float32Array | null>;
  /** The voice has stopped near the end of a turn: what was said last is understood now, and not a second later. */
  hurry: () => void;
  /** A lesson's turn is over: what was said last is judged at once, told, and given back. Nothing is heard until `deafen(false)`. */
  settle: () => Promise<Recited[]>;
  /** The same reciter's next turn: these words now. What was learned of the voice stays. */
  turn: (ranges: Array<[number, number]>) => Promise<void>;
  /** «قلتُها صحيحة»: this is how they say these sounds, [the sound, what is heard], from now on. */
  believe: (ways: Array<[number, number]>) => void;
  /** The sitting's own sound, for whoever keeps it (mine/tape.ts), when it was asked for. It stays after the end, until it is dropped. */
  tape?: Tape;
  /** The end: what was said last is settled, and everything recited is given back. */
  close: () => Promise<{ recited: Recited[]; frames: number }>;
};

export type OpenEar = {
  /** Stretches of words to listen to in order, [from, to), by their place in the Quran; null to listen from wherever the reciter begins. */
  ranges: Array<[number, number]> | null;
  habits: Habits | null;
  /** Hold the sound of the sitting: in memory, or for whoever chose to keep their voice in a file of the app's own, where there is one. */
  tape?: "memory" | "file";
};

export interface Ear {
  /** Load what takes time ahead, so that listening begins at once. */
  prepare: () => Promise<void>;
  open: (what: OpenEar, news: EarNews) => Promise<Sitting>;
}

let chosen: Promise<Ear> | null = null;

/** Android's own ear when the app has it, else the worker's. */
export function theEar(): Promise<Ear> {
  chosen ??= (async () => {
    if (Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("AtharEar")) return (await import("./nativeEar")).nativeEar;
    return (await import("./webEar")).webEar;
  })().catch((error) => {
    // Its code did not arrive: the next one who asks tries again.
    chosen = null;
    throw error;
  });
  return chosen;
}
