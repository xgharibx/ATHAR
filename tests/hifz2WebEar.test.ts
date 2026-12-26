/** The website's ear from the outside: one sitting after another in one worker, a call that takes the microphone, and a worker that dies. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EarNews } from "@/hifz2/ear/ear";
import type { EarIn, EarOut } from "@/hifz2/ear/worker";

const mic = vi.hoisted(() => ({ sound: null as null | ((pcm: Float32Array) => void), away: null as null | ((what: "call" | "back" | "stopped") => void), open: 0, refuse: null as unknown }));
vi.mock("@/hifz2/ear/microphone", () => ({
  openMicrophone: async (onSound: (pcm: Float32Array) => void, onAway: (what: "call" | "back" | "stopped") => void) => {
    if (mic.refuse) throw mic.refuse;
    mic.sound = onSound;
    mic.away = onAway;
    mic.open++;
    return { stop: () => void mic.open-- };
  },
}));
vi.mock("@/quran2/data/cache", () => ({ cacheGet: async () => new ArrayBuffer(8), cachePut: async () => undefined }));
vi.mock("@/hifz2/ear/data", () => ({ loadWords: async () => new Uint8Array(1), loadVoices: async () => "" }));

/** A worker that answers as the real one does, one message at a time, and writes down what it was asked. */
class FakeWorker extends EventTarget {
  static all: FakeWorker[] = [];
  asked: EarIn[] = [];
  gone = false;
  /** Closing waits until the test lets it. */
  settle: (() => void) | null = null;
  slow = false;
  constructor() {
    super();
    FakeWorker.all.push(this);
  }
  tell(m: EarOut) {
    this.dispatchEvent(new MessageEvent("message", { data: m }));
  }
  postMessage(m: EarIn) {
    this.asked.push(m);
    if (m.type === "init") setTimeout(() => this.tell({ type: "ready" }), 0);
    if (m.type === "clip") setTimeout(() => this.tell({ type: "clip", id: m.id, pcm: new Float32Array(4) }), 0);
    if (m.type === "settle") setTimeout(() => this.tell({ type: "settled", id: m.id, recited: [{ words: Int32Array.of(5), at: Int32Array.of(9), state: Uint8Array.of(1) }] }), 0);
    if (m.type === "close") {
      const done = () => this.tell({ type: "closed", id: m.id, recited: [], frames: 7 });
      if (this.slow) this.settle = done;
      else setTimeout(done, 0);
    }
  }
  terminate() {
    this.gone = true;
  }
  kinds = () => this.asked.map((m) => m.type).filter((t) => t !== "sound");
}

const news = () => {
  const log: string[] = [];
  const n: EarNews = { onNews: () => undefined, onLevel: (l) => log.push(`level ${l.toFixed(1)}`), onTrouble: (w) => log.push(w) };
  return { n, log };
};
const everywhere = { ranges: null, habits: null };

describe("the website's ear", () => {
  beforeEach(() => {
    vi.resetModules();
    FakeWorker.all = [];
    Object.assign(mic, { sound: null, away: null, open: 0, refuse: null });
    vi.stubGlobal("Worker", FakeWorker);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const ear = async () => (await import("@/hifz2/ear/webEar")).webEar;

  it("does not begin a sitting before the last one is settled", async () => {
    const e = await ear();
    const a = await e.open(everywhere, news().n);
    const [w] = FakeWorker.all;
    w!.slow = true;
    const over = a.close();
    const next = e.open(everywhere, news().n);
    await new Promise((r) => setTimeout(r, 20));
    expect(w!.kinds()).toEqual(["init", "open", "close"]);
    w!.settle!();
    expect((await over).frames).toBe(7);
    await next;
    expect(w!.kinds()).toEqual(["init", "open", "close", "open"]);
    expect(FakeWorker.all.length).toBe(1);
  });

  it("one that was left while it was opening does not close the one after it, nor take its listener away", async () => {
    vi.useFakeTimers();
    const e = await ear();
    const [a, b] = [e.open(everywhere, news().n), e.open({ ranges: [[0, 4]], habits: null }, news().n)];
    await vi.advanceTimersByTimeAsync(10);
    const w = FakeWorker.all[0]!;
    expect(mic.open).toBe(2);
    await (await a).close();
    expect(mic.open).toBe(1);
    expect(w.kinds()).toEqual(["init", "open", "open"]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(w.gone).toBe(false);
    const over = (await b).close();
    await vi.advanceTimersByTimeAsync(10);
    expect((await over).frames).toBe(7);
    expect(mic.open).toBe(0);
  });

  it("lets go of the listener some minutes after the last sitting, and never during one", async () => {
    vi.useFakeTimers();
    const e = await ear();
    const wait = async <T,>(p: Promise<T>) => {
      await vi.advanceTimersByTimeAsync(10);
      return p;
    };
    await wait(e.prepare());
    const a = await wait(e.open(everywhere, news().n));
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(FakeWorker.all[0]!.gone).toBe(false);
    await wait(a.close());
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(FakeWorker.all[0]!.gone).toBe(false);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(FakeWorker.all[0]!.gone).toBe(true);
    // The next sitting has a worker of its own.
    await wait(e.open(everywhere, news().n));
    expect(FakeWorker.all.length).toBe(2);
  });

  it("one open microphone for all the turns of a lesson: what was said last is told at once, and the next turn has its own words", async () => {
    const s = await (await ear()).open({ ranges: [[0, 4]], habits: null }, news().n);
    const w = FakeWorker.all[0]!;
    const sounds = () => w.asked.flatMap((m) => (m.type === "sound" ? [m.pcm.length] : []));
    // It is only asked: no silence is put into the voice, which may go on in that very moment.
    s.hurry();
    expect(sounds()).toEqual([]);
    expect((await s.settle())[0]!.words[0]).toBe(5);
    // Between two turns nothing is heard.
    mic.sound!(new Float32Array(1600).fill(0.1));
    expect(sounds()).toEqual([]);
    await s.turn([[4, 7]]);
    s.believe([[4, 3]]);
    s.deafen(false);
    mic.sound!(new Float32Array(1600).fill(0.1));
    expect(sounds()).toEqual([4800, 1600]);
    expect(w.kinds()).toEqual(["init", "open", "hurry", "settle", "turn", "believe"]);
    expect(w.asked.find((m) => m.type === "turn")).toEqual({ type: "turn", ranges: [[4, 7]] });
    expect(mic.open).toBe(1);
    await s.close();
  });

  it("hears nothing during a call, and tells when it is over", async () => {
    const { n, log } = news();
    const s = await (await ear()).open(everywhere, n);
    const w = FakeWorker.all[0]!;
    const sounds = () => w.asked.filter((m) => m.type === "sound").length;
    mic.sound!(new Float32Array(1600).fill(0.1));
    expect(sounds()).toBe(1);
    mic.away!("call");
    mic.away!("call");
    mic.sound!(new Float32Array(1600));
    expect(sounds()).toBe(1);
    mic.away!("back");
    // A breath of silence between what was said before the call and after it.
    expect(sounds()).toBe(2);
    mic.sound!(new Float32Array(1600).fill(0.1));
    expect(sounds()).toBe(3);
    expect(log.filter((x) => !x.startsWith("level"))).toEqual(["call", "back"]);
    await s.close();
    expect(mic.open).toBe(0);
  });

  it("gives an answer even when the worker dies, and starts another", async () => {
    const e = await ear();
    const { n, log } = news();
    const s = await e.open(everywhere, n);
    const w = FakeWorker.all[0]!;
    w.slow = true;
    const over = s.close();
    w.dispatchEvent(new Event("error"));
    expect(await over).toEqual({ recited: [], frames: 0 });
    expect(log).toContain("stopped");
    await e.open(everywhere, news().n);
    expect(FakeWorker.all.length).toBe(2);
  });

  it("says when the microphone is refused, or held by another app", async () => {
    for (const [name, what] of [["NotAllowedError", "denied"], ["NotReadableError", "busy"]] as const) {
      mic.refuse = new DOMException("no", name);
      const { n, log } = news();
      await expect((await ear()).open(everywhere, n)).rejects.toThrow();
      expect(log).toEqual([what]);
    }
  });
});
