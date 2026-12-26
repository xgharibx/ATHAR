/** What was recited, as the Android app tells it (EarPlugin.recited, PocketStore.record): states and verdicts are a character each. */
import type { Recited } from "./listener";

export type NativeRecited = { words: number[]; at: number[]; state: string; walk?: { word: number[]; time: number[]; verdict: string } };

export const digits = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) - 48);

export const recitedOf = (list: NativeRecited[]): Recited[] =>
  list.map((x) => ({
    words: Int32Array.from(x.words),
    at: Int32Array.from(x.at),
    state: digits(x.state),
    ...(x.walk ? { walk: { word: Int32Array.from(x.walk.word), time: Int32Array.from(x.walk.time), verdict: digits(x.walk.verdict) } } : {}),
  }));
