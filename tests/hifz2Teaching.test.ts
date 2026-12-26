/**
 * «خمسًا خمسًا»: a whole lesson led by itself (src/hifz2/lesson/lesson.ts). The teacher and
 * the drops are written down, and the learner is played: they say the words of each turn,
 * slip, stop, or say nothing, and the lesson must do what a teacher would.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ear, EarEvent, EarNews, Sitting as OpenEar, Trouble, View } from "@/hifz2/ear/ear";
import { ANOTHER } from "@/hifz2/ear/evidence";
import { COMING, DONE, ELSEWHERE, MISSED, SAID, SLIP, VAGUE, WRONG } from "@/hifz2/ear/listener";
import { QuranSounds } from "@/hifz2/ear/quran";
import { Breaths } from "@/hifz2/lesson/breaths";
import { Lesson } from "@/hifz2/lesson/lesson";
import { Path } from "@/hifz2/lesson/path";
import { piecesOf } from "@/hifz2/lesson/pieces";
import type { Teacher } from "@/hifz2/lesson/teacher";
import { stops } from "@/hifz2/silent";
import { parseTanzil, type Q2Text } from "@/quran2/data/text";

let q: QuranSounds;
let breaths: Breaths;
let text: Q2Text;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  breaths = new Breaths(readFileSync("public/data/hifz2/breaths.txt", "utf8"));
  text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
});
beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] }));
afterEach(() => void vi.useRealTimers());

const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
/** «78:1:1–78:2:3», by the first and the last word. */
const name = (from: number, to: number) => (to - from === 1 ? q.key(from) : `${q.key(from)}–${q.key(to - 1)}`);

/** What the learner does in a turn: how many of its words they say before they stop for good (all, if not told), and which come out otherwise (`as`: this sound of it as that one), or are not heard well; or the first word of another place that they say instead. */
type Says = { upTo?: number; wrong?: number[]; as?: [sound: number, heard: number]; faint?: number[]; elsewhere?: number; stopAfter?: [word: number, ms: number] };

/** A lesson with a learner who does as they are told, and a diary of all that sounds. `opening`, `back`: how long the microphone takes to be there, and to come back (ms). */
function lesson(s: number, a: number, b: number, how: (turn: { words: [number, number]; n: number }) => Says = () => ({}), { mute = false, from = 0, opening = 0, back = 0 } = {}) {
  const diary: string[] = [];
  const kept: number[] = [];
  const learned: Array<Array<[number, number]>> = [];
  let news!: EarNews;
  let n = -1;
  let deaf = true;
  let words: [number, number] = [0, 0];
  let states = new Map<number, number>();
  let last = -1;
  let quietSince = 0;
  let told: EarEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const WORD = 400;
  const event = (kind: number, word: number): EarEvent => ({ kind, word, reason: ANOTHER, at: 0, now: 0, sound: 0, heard: 0 });
  const tell = (events: EarEvent[] = []) => {
    const list = Int32Array.from({ length: words[1] - words[0] }, (_, i) => words[0] + i);
    const view: View = { words: list, state: Uint8Array.from(list, (w) => states.get(w) ?? COMING), now: Math.round(performance.now() / 20), last: last < 0 ? -1 : last - words[0], from: last < 0 ? -1 : words[0], placed: true, maybe: [], off: false, noisy: false, quiet: last < 0 ? 0 : Math.round((performance.now() - quietSince) / 20), talk: 0 };
    news.onNews(events, view, 0);
  };
  /** Where the learner was when the teacher began to speak: they go on after him. */
  let goOn: (() => void) | null = null;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  /** The learner says one word after the other, as long as they are listened to. */
  const speak = (says: Says, w: number) => {
    const end = words[0] + (says.upTo ?? words[1] - words[0]);
    if (w >= end || deaf) return;
    timer = setTimeout(() => {
      if (deaf) return;
      const wrong = says.wrong?.includes(w);
      states.set(w, wrong ? WRONG : says.faint?.includes(w) ? VAGUE : SAID);
      last = w;
      quietSince = performance.now();
      // A slip is told once two more words were said, or when the turn is settled.
      if (wrong) told.push({ ...event(SLIP, w), ...(says.as ? { sound: says.as[0], heard: says.as[1] } : {}) });
      const now = told.filter((e) => e.word <= w - 2);
      told = told.filter((e) => e.word > w - 2);
      tell(now);
      const rest = says.stopAfter?.[0] === w ? says.stopAfter[1] : 0;
      goOn = () => speak(says, w + 1);
      if (rest) timer = setTimeout(goOn, rest);
      else goOn();
    }, WORD);
  };
  // The microphone: a level ten times a second, loud while a word is being said, and lower between two sounds.
  let sample = 0;
  const level = setInterval(() => {
    if (!news || deaf) return;
    news.onLevel(timer && last < words[1] - 1 && performance.now() - quietSince < WORD + 60 ? (sample++ % 4 ? 0.5 : 0.06) : 0.02);
    if (last < 0 || performance.now() - quietSince > 300) tell();
  }, 100);
  const open: OpenEar = {
    deafen: (on) => {
      if (deaf && !on && n >= 0 && last < 0 && !timer) {
        deaf = on;
        quietSince = performance.now();
        const says = how({ words, n });
        if (says.elsewhere !== undefined) timer = setTimeout(() => tell([event(ELSEWHERE, says.elsewhere!)]), 1500);
        else if (says.upTo !== 0) speak(says, words[0]);
      } else if (deaf && !on && goOn) {
        deaf = on;
        quietSince = performance.now();
        goOn();
      }
      deaf = on;
      if (on) stop();
    },
    rest: async (on) => {
      if (!on && back) await new Promise((r) => setTimeout(r, back));
      diary.push(on ? "the microphone rests" : "the microphone is back");
      return true;
    },
    lookAgain: () => undefined,
    clip: async () => null,
    hurry: () => undefined,
    settle: async () => {
      deaf = true;
      stop();
      const list = Int32Array.from({ length: words[1] - words[0] }, (_, i) => words[0] + i);
      const events = told.concat(last === words[1] - 1 ? [event(DONE, last)] : []);
      told = [];
      if (last >= 0) tell(events);
      return last < 0 ? [] : [{ words: list, at: list.map((_, i) => i * 20), state: Uint8Array.from(list, (w) => states.get(w) ?? COMING) }];
    },
    turn: async (ranges) => {
      words = ranges[0]!;
      states = new Map();
      told = [];
      last = -1;
      goOn = null;
      n++;
    },
    believe: (ways) => void diary.push(`believes ${ways.map((w) => w.join(">")).join(", ")}`),
    close: async () => {
      clearInterval(level);
      stop();
      diary.push("the microphone is closed");
      return { recited: [], frames: 0 };
    },
  };
  const ear: Ear = { prepare: async () => undefined, open: async (_, x) => {
    if (opening) await new Promise((r) => setTimeout(r, opening));
    news = x;
    return open;
  } };
  let hushed: (() => void) | null = null;
  const voice: Teacher = {
    prepare: async () => !mute,
    play: async (x, y, onWord) => {
      if (mute) return false;
      diary.push(`teacher ${name(x, y)}`);
      return new Promise<boolean>((ok) => {
        const all = Array.from({ length: y - x }, (_, i) => setTimeout(() => onWord?.(x + i), i * 500));
        const end = setTimeout(() => ok(true), (y - x) * 500);
        hushed = () => {
          [...all, end].forEach(clearTimeout);
          ok(false);
        };
      });
    },
    say: (list) => voice.play(list[0]!, list[list.length - 1]! + 1),
    near: () => undefined,
    tap: () => void diary.push("knock"),
    hush: () => hushed?.(),
  };
  const sign = (what: string) => () => (diary.push(what), 140);
  const pieces = piecesOf(q, breaths, [ayah(s, a), ayah(s, b) + 1], stops(q, text));
  const l = new Lesson(new Path(pieces, from, pieces.length), "sheikh", { q, ear, voice, tones: { yours: sign("yours"), right: sign("right"), taken: sign("taken") }, habits: null, keep: (x) => void kept.push(x), learns: (x) => void learned.push(x) });
  const began = performance.now();
  void l.start();
  const until = async (is: () => unknown, most = 900_000) => {
    for (let t = 0; t < most && !is(); t += 100) await vi.advanceTimersByTimeAsync(100);
    if (!is()) throw new Error(`it never came | ${l.shown.phase} | ${diary.slice(-12).join(", ")}`);
  };
  return { l, diary, kept, learned, until, pieces, took: () => performance.now() - began, trouble: (w: Trouble) => news.onTrouble(w), noise: (x: number) => news.onLevel(x) };
}

describe("a lesson from beginning to end without a touch", () => {
  it("the teacher, the drop, the learner; every ayah twice from memory, and all of it at the end", async () => {
    const { l, diary, kept, until, took } = lesson(78, 1, 5);
    await until(() => l.shown.phase === "done");
    const end = await l.finish();
    // First all five, then the first ayah: heard, and said right after him; he does not say it twice.
    expect(diary.slice(0, 9)).toEqual(["teacher 78:1:1–78:5:3", "teacher 78:1:1–78:1:2", "yours", "right", "yours", "right", "yours", "taken", "teacher 78:2:1–78:2:3"]);
    // Then together with the one before it: he gives the first word, and it goes on from there.
    const third = diary.indexOf("teacher 78:1:1");
    expect(diary.slice(third - 1, third + 3)).toEqual(["taken", "teacher 78:1:1", "yours", "right"]);
    expect(diary.filter((x) => x === "taken")).toHaveLength(5);
    expect(diary.filter((x) => x === "knock")).toEqual([]);
    expect(kept).toEqual([1, 2, 3, 4, 5]);
    expect(end).toMatchObject({ whole: true, learned: 5 });
    expect(end.again.size).toBe(0);
    expect(end.record).toMatchObject({ way: "front", stretches: [[q.first(78, 1), q.after(78, 5)]], marks: [] });
    // This learner says a word in less than half a second, and never hesitates.
    expect(took() / 60_000).toBeGreaterThan(1);
    expect(took() / 60_000).toBeLessThan(2);
    expect(diary[diary.length - 1]).toBe("the microphone is closed");
  });

  it("what the page shows goes with it: his word as he says it, whose turn it is, and the ayah that was learned", async () => {
    const { l, until } = lesson(78, 1, 5);
    await until(() => l.shown.saying === q.first(78, 3));
    expect(l.shown.phase).toBe("teacher");
    await until(() => l.shown.phase === "yours");
    expect(l.shown.task).toMatchObject({ step: "echo", piece: 0 });
    await until(() => l.shown.sitting?.look(q.first(78, 1)) === "said");
    await until(() => l.shown.taken);
    expect(l.shown.learned).toBe(1);
    await l.finish();
  });
});

describe("what comes of a turn", () => {
  it("a word otherwise than it is: a knock, the teacher says that phrase, and twice in a row begins anew", async () => {
    let once = true;
    const { l, diary, until } = lesson(78, 1, 5, ({ words }) => {
      // The third ayah from memory: its second word comes out otherwise, once.
      const mine = words[0] === q.first(78, 3) && words[1] === q.after(78, 3) && l.shown.task?.step === "heart";
      if (!mine || !once) return {};
      once = false;
      return { wrong: [words[0] + 1] };
    });
    await until(() => l.shown.phase === "done");
    const at = diary.indexOf("knock");
    expect(diary.slice(at - 1, at + 6)).toEqual(["yours", "knock", "teacher 78:3:1–78:3:4", "yours", "right", "yours", "taken"]);
    const end = await l.finish();
    expect([...end.again]).toEqual([[2, 1]]);
    expect(end.whole).toBe(true);
  });

  it("another ayah in its place: a knock, the ayah after him again, and the text comes back once", async () => {
    let once = true;
    const { l, diary, until } = lesson(79, 9, 12, () => {
      if (!once || l.shown.task?.step !== "heart" || l.shown.task.piece !== 2) return {};
      once = false;
      return { elsewhere: q.first(79, 12) };
    });
    await until(() => l.shown.came === "again");
    expect(l.shown.task).toMatchObject({ step: "heart", piece: 2 });
    // He knocked and said the words before it; the learner found the place then, but it is said once more.
    expect(l.shown.slips).toEqual([q.first(79, 11)]);
    expect(diary).toContain("knock");
    await until(() => l.shown.phase === "teacher");
    expect(l.shown.says).toEqual([q.first(79, 11), q.after(79, 11)]);
    await until(() => l.shown.phase === "done");
    expect((await l.finish()).whole).toBe(true);
  });

  it("«قلتُها صحيحة»: it counts as right, and goes on from there", async () => {
    let once = true;
    const { l, diary, learned, until } = lesson(78, 1, 5, ({ words }) => {
      if (!once || l.shown.task?.step !== "heart" || l.shown.task.piece !== 1) return {};
      once = false;
      return { wrong: [words[0]], as: [4, 3] };
    });
    await until(() => l.shown.came === "again");
    expect(l.shown.slips).toEqual([q.first(78, 2)]);
    expect(l.shown.open).toBe(true);
    void l.forgive();
    await until(() => l.shown.came === "right");
    // How they say that sound is believed for the rest of the lesson, and kept for the next.
    expect(diary).toContain("believes 4>3");
    expect(learned).toEqual([[[4, 3]]]);
    await until(() => l.shown.phase === "yours");
    expect(l.shown.task).toMatchObject({ step: "heart", piece: 1, left: 1 });
    await until(() => l.shown.phase === "done");
    expect((await l.finish()).again.size).toBe(0);
  });

  it("whoever stops is helped as in a sitting: a knock, his last words, and then the word; then the teacher once more", async () => {
    let once = true;
    const { l, diary, until, pieces } = lesson(2, 255, 255, () => {
      if (!once || l.shown.task?.step !== "heart") return {};
      once = false;
      return { upTo: 5 };
    });
    const first = pieces[0]!;
    await until(() => diary.includes("knock"));
    await until(() => l.shown.came === "again");
    const at = diary.indexOf("knock");
    // The last three words again; the next one given; nothing more, since the teacher says it all anyway.
    expect(diary.slice(at, at + 3)).toEqual(["knock", `teacher ${name(first.from + 2, first.from + 5)}`, `teacher ${name(first.from + 5, first.from + 6)}`]);
    await until(() => l.shown.phase === "teacher");
    await until(() => l.shown.phase === "done");
    expect((await l.finish()).whole).toBe(true);
  });

  it("«النص يخفّ»: at the end of a phrase he gives the first word of the next, and it is no slip", async () => {
    const { l, diary, until, pieces } = lesson(2, 255, 255, ({ words }) => (l.shown.task?.step === "fade" && l.shown.task.piece === 0 ? { stopAfter: [words[0] + 4, 4000] } : {}));
    await until(() => l.shown.task?.step === "fade" && l.shown.phase === "yours");
    const from = diary.length;
    await until(() => l.shown.came !== null);
    expect(l.shown.came).toBe("right");
    expect(diary.slice(from)).toEqual([`teacher ${q.key(pieces[0]!.from + 5)}`, "right"]);
    await l.finish();
  });
});

describe("what was not heard well", () => {
  it("is asked for once more, without a knock and without being counted; and in a noisy place not for ever", async () => {
    // A word of the third ayah, and at the end one of the second: never heard well.
    const { l, diary, until } = lesson(78, 1, 5, ({ words }) => {
      const step = l.shown.task?.step;
      return step === "heart" ? { faint: [q.first(78, 3)] } : step === "all" ? { faint: [q.first(78, 2) + 1] } : { faint: [words[0]] };
    });
    let asked = 0;
    l.subscribe(() => void (asked += l.shown.came === "unheard" && l.shown.phase === "between" && l.shown.slips.length ? 1 : 0));
    await until(() => l.shown.phase === "done");
    const end = await l.finish();
    expect(diary).not.toContain("knock");
    expect(end.again.size).toBe(0);
    expect(end.whole).toBe(true);
    // Three times in all: after that it lets it pass.
    expect(asked).toBe(3);
    expect(end.record!.marks.map((m) => m.kind)).toEqual(["vague"]);
  });

  it("with the words before one's eyes a stop is no slip", async () => {
    const { l, diary, until } = lesson(78, 5, 5, ({ words }) => (l.shown.task?.step === "echo" ? { stopAfter: [words[0], 6500] } : {}));
    await until(() => l.shown.came !== null);
    expect(l.shown.task?.step).toBe("echo");
    // He knocked, and the learner went on by themselves.
    expect(diary).toContain("knock");
    expect(l.shown.came).toBe("right");
    await l.finish();
  });
});

describe("whoever does not answer", () => {
  it("hears it once more, and then it waits for their voice", async () => {
    let quiet = true;
    const { l, diary, until, noise } = lesson(112, 1, 4, () => (quiet ? { upTo: 0 } : {}));
    await until(() => l.shown.phase === "waiting");
    const model = "teacher 112:1:1–112:1:4";
    expect(diary).toEqual(["teacher 112:1:1–112:4:5", model, "yours", "knock", model, "yours", "knock"]);
    // Someone speaks: he begins again.
    quiet = false;
    for (let i = 0; i < 8; i++) {
      noise(0.5);
      await vi.advanceTimersByTimeAsync(100);
    }
    await until(() => l.shown.phase === "done");
    expect((await l.finish()).whole).toBe(true);
  });

  it("and when nobody comes the microphone is let go of", async () => {
    const { l, diary, until } = lesson(112, 1, 4, () => ({ upTo: 0 }));
    await until(() => l.shown.phase === "paused");
    expect(diary[diary.length - 1]).toBe("the microphone rests");
    void l.resume();
    await until(() => l.shown.phase === "yours");
    expect(diary).toContain("the microphone is back");
    await l.finish();
  });
});

describe("a lesson that is broken off", () => {
  it("paused and taken up again, it begins with the teacher; left in the middle, what was learned is kept", async () => {
    const { l, diary, kept, until } = lesson(78, 1, 5);
    await until(() => l.shown.learned === 2 && l.shown.phase === "yours");
    void l.pause();
    await until(() => l.shown.phase === "paused");
    const at = diary.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(diary.length).toBeLessThanOrEqual(at + 1);
    void l.resume();
    await until(() => l.shown.phase === "yours");
    expect(diary.slice(-2)[0]).toMatch(/^teacher /);
    const end = await l.finish();
    expect(end).toMatchObject({ record: null, whole: false, learned: 2 });
    expect(end.ms).toBeLessThan(150_000);
    expect(kept).toEqual([1, 2]);
    // Nothing goes on after the end.
    const last = diary.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(diary.length).toBe(last);
  });

  it("a call stops the turn and the teacher, and it goes on by itself", async () => {
    const { l, until, trouble } = lesson(78, 1, 5);
    await until(() => l.shown.phase === "yours");
    trouble("call");
    await until(() => l.shown.phase === "paused");
    expect(l.shown.trouble).toBe("call");
    trouble("back");
    await until(() => l.shown.phase === "yours" || l.shown.phase === "teacher");
    await until(() => l.shown.phase === "teacher");
    trouble("call");
    await until(() => l.shown.phase === "paused");
    trouble("back");
    await until(() => l.shown.phase === "done");
    expect((await l.finish()).learned).toBe(5);
  });

  it("left while the microphone was still being opened: it is closed as soon as it has come", async () => {
    const { l, diary } = lesson(78, 1, 5, () => ({}), { opening: 1500 });
    await vi.advanceTimersByTimeAsync(500);
    expect(await l.finish()).toMatchObject({ record: null, learned: 0, ms: 0 });
    expect(diary).toEqual([]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(diary).toEqual(["the microphone is closed"]);
  });

  it("paused while it was still being opened: it rests from its first moment, and begins with a touch", async () => {
    const { l, diary, until, took } = lesson(112, 1, 4, () => ({}), { opening: 1500 });
    await vi.advanceTimersByTimeAsync(500);
    void l.pause();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(l.shown.phase).toBe("paused");
    expect(diary).toEqual(["the microphone rests"]);
    void l.resume();
    await until(() => l.shown.phase === "done");
    const end = await l.finish();
    expect(end.whole).toBe(true);
    // The time before it began is not counted.
    expect(end.ms).toBeGreaterThan(30_000);
    expect(end.ms).toBeLessThan(took() - 19_000);
  });

  it("paused again before the microphone has come back: it stays where it is", async () => {
    const { l, diary, until } = lesson(112, 1, 4, () => ({}), { back: 800 });
    await until(() => l.shown.phase === "yours");
    void l.pause();
    await until(() => l.shown.phase === "paused");
    void l.resume();
    await vi.advanceTimersByTimeAsync(300);
    void l.pause();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(l.shown.phase).toBe("paused");
    expect(diary.slice(-3)).toEqual(["the microphone rests", "the microphone is back", "the microphone rests"]);
    void l.resume();
    await until(() => l.shown.phase === "done");
    expect((await l.finish()).whole).toBe(true);
  });

  it("«قلتُها صحيحة», and a pause in the same breath: it waits", async () => {
    const { l, diary, until } = lesson(112, 1, 4, ({ words, n }) => (n === 0 ? { wrong: [words[0] + 1] } : {}));
    await until(() => l.shown.open);
    void l.forgive();
    await vi.advanceTimersByTimeAsync(200);
    void l.pause();
    await vi.advanceTimersByTimeAsync(200);
    const at = diary.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(l.shown.phase).toBe("paused");
    expect(diary.length).toBe(at);
    void l.resume();
    await until(() => l.shown.phase === "done");
    expect((await l.finish()).whole).toBe(true);
  });

  it("the listener itself stops in the middle of a turn: the page says so, and nothing goes on", async () => {
    const { l, diary, until, trouble } = lesson(112, 1, 4);
    await until(() => l.shown.phase === "yours");
    trouble("stopped");
    await vi.advanceTimersByTimeAsync(1000);
    const at = diary.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(l.shown).toMatchObject({ phase: "broken", trouble: "stopped" });
    expect(diary.length).toBe(at);
    await l.finish();
    expect(diary[diary.length - 1]).toBe("the microphone is closed");
  });

  it("goes on where it stopped yesterday: what was learned then is said first", async () => {
    const { l, diary, until, pieces } = lesson(2, 255, 255, () => ({}), { from: 2 });
    await until(() => l.shown.phase === "yours");
    expect(l.shown.task).toMatchObject({ step: "join", since: 0, piece: 1 });
    expect(diary[0]).toBe(`teacher ${name(pieces[0]!.from, pieces[0]!.from + 2)}`);
    await until(() => l.shown.phase === "done");
    expect(await l.finish()).toMatchObject({ whole: true, learned: pieces.length });
  });
});

it("where the teacher cannot be heard the lesson goes on by the page", async () => {
  const { l, diary, until } = lesson(112, 1, 4, () => ({}), { mute: true });
  await until(() => l.shown.phase === "yours");
  expect(l.shown.mute).toBe(true);
  await until(() => l.shown.phase === "done");
  expect(diary.filter((x) => x.startsWith("teacher"))).toEqual([]);
  expect((await l.finish()).whole).toBe(true);
});

void MISSED;
