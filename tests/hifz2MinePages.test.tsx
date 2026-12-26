// @vitest-environment jsdom
/**
 * «مصحفي بصوتي» and the sheikh on their pages: begun by a touch, or by the page that was just recited well; heard word by
 * word; sent, answered, and marked by whoever is beside the reciter.
 */
import "fake-indexeddb/auto";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getLetters, getSitting, getSpots, hold as holdAyahs, keepLetter, lastSittings, saveSitting } from "@/hifz2/db";
import { SAID } from "@/hifz2/ear/listener";
import type { QuranSounds } from "@/hifz2/ear/quran";
import { read, SLIP, TAJWEED, writeAnswer, type Answer, type Letter } from "@/hifz2/letter/post";
import type { Take } from "@/hifz2/mine/best";
import { hold } from "@/hifz2/mine/gather";
import { change, deleteAll, getTakes } from "@/hifz2/mine/store";
import { MemoryTape } from "@/hifz2/mine/tape";
import type { SittingRecord } from "@/hifz2/record";
import { DEFAULTS, getSettings, setSettings } from "@/hifz2/settings";
import { loadPages, loadSounds } from "@/hifz2/words";
import { clear, setUp, Stage } from "./hifz2Stage";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("@/hifz2/ear/ear", () => ({ theEar: async () => ({ prepare: async () => undefined }) }));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => true, earInstalled: async () => true, earMegabytes: () => 23, installEar: async () => undefined }));
const sounds = vi.hoisted(() => ({ played: [] as number[], stopped: 0 }));
vi.mock("@/hifz2/voice", () => ({ allowSound: () => undefined, knocking: () => 0, sounding: () => null, playBack: (pcm: Float32Array) => (sounds.played.push(pcm.length), { done: new Promise(() => undefined), stop: () => void sounds.stopped++ }), ReciterVoice: class { near() {} hush() {} tap() {} async say() { return true; } } }));
/** The person's own voice, that waits at each word until the test lets it go on. */
const own = vi.hoisted(() => ({ asked: [] as Array<Array<[number | null, number, number]>>, at: null as null | ((w: number) => void), end: null as null | ((said: boolean) => void) }));
vi.mock("@/hifz2/mine/player", async (real) => ({
  ...(await real<typeof import("@/hifz2/mine/player")>()),
  OwnVoice: class {
    play(parts: Array<{ take: { id: number } | null; from: number; to: number }>, onWord: (w: number) => void) {
      own.asked.push(parts.map((p) => [p.take?.id ?? null, p.from, p.to]));
      own.at = onWord;
      return new Promise<boolean>((done) => (own.end = done));
    }
    hush() {
      own.end?.(false);
      own.end = null;
    }
  },
}));
const shared = vi.hoisted(() => ({ files: [] as Array<[string, string | undefined]>, texts: [] as string[], how: "shared" }));
vi.mock("@/lib/shareTargets", async (real) => ({ ...(await real<typeof import("@/lib/shareTargets")>()), shareFileBlob: async (_: Blob, o: { filename: string; text?: string }) => (shared.files.push([o.filename, o.text]), shared.how), shareText: async (t: string) => (shared.texts.push(t), "shared") }));
const told = vi.hoisted(() => ({ errors: [] as string[], said: [] as string[] }));
vi.mock("react-hot-toast", async (real) => ({ ...(await real<typeof import("react-hot-toast")>()), toast: { error: (x: string) => void told.errors.push(x), success: (x: string) => void told.said.push(x) } }));
vi.mock("@/lib/appDialogs", () => ({ askConfirm: async () => true }));
/** The phone's own database has a bad moment, once. */
const bad = vi.hoisted(() => ({ next: false }));
vi.mock("@/hifz2/letter/letters", async (real) => {
  const letters = await real<typeof import("@/hifz2/letter/letters")>();
  return {
    ...letters,
    takeIn: async (...x: Parameters<typeof letters.takeIn>) => {
      if (bad.next) {
        bad.next = false;
        throw new Error("not now");
      }
      return letters.takeIn(...x);
    },
  };
});

let q: QuranSounds;
let pages: Int32Array;
let stage: Stage;
beforeAll(async () => {
  setUp();
  [q, pages] = [await loadSounds(), await loadPages()];
}, 30_000);
beforeEach(async () => {
  await clear(q);
  await deleteAll();
  setSettings({ ...DEFAULTS, noticed: true });
  Object.assign(own, { asked: [], at: null, end: null });
  Object.assign(shared, { files: [], texts: [], how: "shared" });
  Object.assign(told, { errors: [], said: [] });
  Object.assign(sounds, { played: [], stopped: 0 });
  stage = new Stage();
});
afterEach(() => stage.close());

const run = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
const take = (from: number, to: number, page: number, x: Partial<Take> = {}) => ({
  take: { page, from, to, at: new Date(2026, 11, 20).getTime(), frames: (to - from) * 10, size: 480_000, word: Int32Array.from(run(from, to)), start: Int32Array.from(run(0, to - from), (i) => i * 10), dear: Array<number>(q.ayahOf(to - 1) + 1 - q.ayahOf(from)).fill(0), clear: 30, helps: 0, vague: [], shape: new Uint8Array(48).fill(180), ...x },
  sound: { coder: "adpcm" as const, rate: 16_000, bytes: new Uint8Array((to - from) * 10 * 163), ends: Uint32Array.from(run(0, (to - from) * 10), (i) => (i + 1) * 163) },
});
const page = (p: number, x: Partial<Take> = {}) => take(pages[p - 1]!, pages[p]!, p, x);
const lit = () => document.querySelector<HTMLElement>(".hz-voiced")?.dataset.word;
const say = (w: number) => act(async () => own.at!(w));
const type = async (label: string, text: string) => {
  const box = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`) ?? [...document.querySelectorAll("label")].find((l) => l.textContent!.startsWith(label))!.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const touch = async (key: string) => {
  await stage.until(() => document.querySelector(`[data-word="${key}"]`), key);
  await act(async () => document.querySelector<HTMLElement>(`[data-word="${key}"]`)!.click());
};

/** A sitting that has just ended, its sound still there: these words, all of them right. */
async function sitting(at: number, from: number, to: number, x: Partial<SittingRecord> = {}): Promise<SittingRecord> {
  const words = run(from, to);
  const tape = new MemoryTape(5);
  const loud = [...Array(20).fill(0.001), ...words.flatMap(() => [...Array(12).fill(0.2), ...Array(8).fill(0.001)]), ...Array(40).fill(0.001)] as number[];
  for (const a of loud) tape.add(Float32Array.from({ length: 320 }, (_, i) => a * Math.sin(i / 4)));
  const r: SittingRecord = { at, ms: 60_000, way: "front", level: "sheikh", stretches: [[from, to]], words: words.length, marks: [], caught: [], ...x };
  await saveSitting(q, r);
  hold({ at, tape, marks: r.marks, recited: [{ words: Int32Array.from(words), at: Int32Array.from(words, () => 0), state: Uint8Array.from(words, () => SAID), walk: { word: Int32Array.from(words), time: Int32Array.from(words, (_, i) => 20 + i * 20), verdict: Uint8Array.from(words, () => 1) } }] });
  return r;
}

describe("«مصحفي بصوتي»", () => {
  it("nothing is kept until it is begun, by a touch; and it says where the voice is", async () => {
    await stage.open("/quran/hifz/mine");
    await stage.until(() => stage.button("ابدأ مصحفي"));
    expect(stage.text(".hz-voice-mid")).toBe("٦٠٤صفحات تنتظر صوتك");
    expect(stage.text(".hz-mine-begin")).toContain("على هاتفك وحده. أثر لا يرفعها إلى مكان");
    expect(getSettings().mine.on).toBe(false);
    await stage.press("ابدأ مصحفي");
    expect(getSettings().mine.on).toBe(true);
    await stage.press("سمّع الآن");
    expect(stage.where).toBe("/quran/hifz/recite?way=front");
  });

  it("shows the pages that are there, what is nearest to its end, and what there is to do with it all", async () => {
    setSettings({ mine: { ...DEFAULTS.mine, on: true } });
    await change([page(604, { sheikh: { name: "أبو بكر", at: 5 } }), page(562, { at: 9_000 }), take(q.first(67, 13), q.after(67, 20), 563)], []);
    await stage.open("/quran/hifz/mine");
    await stage.until(() => stage.text(".hz-voice-mid") === "٢من ٦٠٤وصفحة لم تكتمل");
    expect(document.querySelector(".hz-voice-heard")!.getAttribute("d")).toMatch(/^M[\d. ]+L[\d. ]+$/);
    expect(stage.all(".hz-row b")).toEqual(expect.arrayContaining(["بقيت ١٠ آيات، وتتم سورة الملك", "الملك", "الإخلاص", "الفلق", "الناس"]));
    expect(stage.text(".hz-mine-size")).toBe("١٫٤ م.ب، دقيقة من صوتك.");
    await stage.press("وتتم سورة الملك");
    expect(stage.where).toBe(`/quran/hifz/recite?way=front&r=${q.first(67, 21)}-${q.after(67, 30)}`);
    await stage.go("/quran/hifz/mine");
    await stage.press("توقف عن حفظ الجديد");
    expect(getSettings().mine.on).toBe(false);
    expect(stage.button("أكمل مصحفي")).toBeDefined();
    await stage.press("احذف صوتي كله");
    await stage.until(() => stage.text(".hz-voice-mid").startsWith("٦٠٤"));
    expect(await getTakes()).toEqual([]);
  });

  it("offers the next page of what they hold, when no surah is near its end", async () => {
    setSettings({ mine: { ...DEFAULTS.mine, on: true } });
    await change([page(604)], []);
    await holdAyahs(run(q.ayahOf(pages[561]!), q.ayahOf(pages[562]! - 1) + 1), "told");
    await stage.open("/quran/hifz/mine");
    await stage.press("الصفحة ٥٦٢ من محفوظك");
    expect(stage.where).toBe("/quran/hifz/recite?way=front&page=562");
  });

  it("is heard word by word, from page to page, and from any word that is touched", async () => {
    await change([page(603), page(604)], []);
    const [first, second] = (await getTakes()).map((t) => t.id);
    await stage.open("/quran/hifz/mine/603?play=1");
    await stage.until(() => own.asked.length === 1);
    expect(own.asked[0]).toEqual([[first, pages[602], pages[603]], [second, pages[603], pages[604]]]);
    await say(pages[602]! + 4);
    await stage.until(() => lit() === q.key(pages[602]! + 4));
    expect(stage.button("أوقف الصوت")).toBeDefined();
    // The page turns with the voice, and is remembered.
    await say(pages[603]!);
    await stage.until(() => lit() === "112:1:1");
    expect(getSettings().mine.at).toBe(604);
    await touch("113:2:1");
    expect(own.asked.at(-1)).toEqual([[second, q.first(113, 2), pages[604]]]);
    await stage.press("أوقف الصوت");
    expect(lit()).toBeUndefined();
    expect(told.errors).toEqual([]);
    await stage.press("الصفحة التي قبلها");
    await stage.until(() => document.querySelector('[data-word="109:1:1"]'));
    expect(stage.text(".hz-pager span")).toBe("تلاوتك، ٢٠ ديسمبر، بلا تنبيه");
  });

  it("says what is missing on a page, and the reciter fills it if he is asked to", async () => {
    await change([take(pages[603]!, q.after(112, 4), 604), take(q.first(114, 1), pages[604]!, 604, { at: 5, helps: 1 })], []);
    await stage.open("/quran/hifz/mine/604");
    await stage.until(() => stage.button("بقيت ٥ آيات من الصفحة") && document.querySelector('[data-word="113:1:1"]'));
    expect(document.querySelector('[data-word="113:1:1"]')!.className).toContain("hz-out");
    expect(document.querySelector('[data-word="112:1:1"]')!.className).not.toContain("hz-out");
    expect(stage.text(".hz-pager span")).toBe("من تلاوتين لك، وفيها تنبيه واحد");
    await stage.press("استمع إلى تلاوتك");
    expect(own.asked.at(-1)!.map((p) => p[0] === null)).toEqual([false, true, false]);
    await stage.press("المزيد");
    await act(async () => document.querySelector<HTMLElement>('[aria-label="القارئ يقرأ ما لم أتلُه"]')!.click());
    expect(getSettings().mine.filled).toBe(false);
    await act(async () => document.querySelector<HTMLElement>('[aria-label="ثبّت هذه التلاوة"]')!.click());
    await stage.until(() => document.querySelector('[aria-label="ثبّت هذه التلاوة"]')!.getAttribute("data-state") === "checked");
    expect((await getTakes()).every((t) => t.chosen)).toBe(true);
    await stage.press("شارك صوتها");
    await stage.until(() => shared.files.length === 1);
    expect(shared.files[0]![0]).toBe("الإخلاص الفلق الناس ٦٠٤.wav");
    await stage.press("بقيت ٥ آيات من الصفحة");
    expect(stage.where).toBe(`/quran/hifz/recite?way=front&r=${q.first(113, 1)}-${q.after(113, 5)}`);
  });

  it("a page their sheikh accepted is firm by itself; any other when they say so", async () => {
    await change([page(604, { sheikh: { name: "أبو بكر", at: 5 } }), page(562)], []);
    const firm = () => document.querySelector<HTMLButtonElement>('[aria-label="ثبّت هذه التلاوة"]')!;
    await stage.open("/quran/hifz/mine/604");
    await stage.press("المزيد");
    await stage.until(firm);
    expect([firm().disabled, firm().getAttribute("aria-checked")]).toEqual([true, "true"]);
    expect(document.body.textContent).toContain("قبلها شيخك، فلا تأخذ مكانها إلا تلاوة تختارها أنت.");
    await stage.go("/quran/hifz/mine/562");
    await stage.press("المزيد");
    await stage.until(() => firm() && !firm().disabled);
    await act(async () => firm().click());
    await stage.until(() => firm().getAttribute("aria-checked") === "true");
    expect((await getTakes()).map((t) => [t.page, t.chosen])).toEqual([[604, undefined], [562, true]]);
  });

  it("a copy that was not taken is offered again, and then the next file", async () => {
    // Two files: each page says it is almost as large as one may be.
    await change([page(562, { size: 20_000_000 }), page(604, { size: 20_000_000 })], []);
    shared.how = "cancelled";
    await stage.open("/quran/hifz/mine");
    await stage.press("خذ نسخة");
    await stage.until(() => stage.button("الملف التالي: ١ من ٢"));
    shared.how = "shared";
    await stage.press("الملف التالي: ١ من ٢");
    await stage.until(() => stage.button("الملف التالي: ٢ من ٢"));
    await stage.press("الملف التالي: ٢ من ٢");
    await stage.until(() => stage.button("خذ نسخة"));
    expect(shared.files.map(([name]) => name.slice(-8))).toEqual(["-1-2.zip", "-1-2.zip", "-2-2.zip"]);
    expect(told.errors).toEqual([]);
  });

  it("a page can be taken out of it", async () => {
    await change([page(603), page(604)], []);
    await stage.open("/quran/hifz/mine/604");
    await stage.until(() => stage.button("المزيد"));
    await stage.press("المزيد");
    await stage.press("احذفها من مصحفي");
    await stage.until(() => stage.text(".hz-pager span") === "لم تتلُها بعد");
    expect((await getTakes()).map((t) => t.page)).toEqual([603]);
  });
});

describe("the record of a recitation", () => {
  const now = Date.now();
  it("offers to begin a mushaf with what was just recited well: heard first, then kept by a touch", async () => {
    await sitting(now, pages[603]!, pages[604]!);
    await stage.open(`/quran/hifz/record/${now}`);
    await stage.until(() => stage.button("ابدأ بها مصحفي"));
    expect(stage.text(".hz-mine-card")).toContain("الإخلاص ١ إلى الناس ٦، كما تلوتَها الآن");
    await stage.press("اسمعها");
    expect(sounds.played).toHaveLength(1);
    expect(await getTakes()).toEqual([]);
    await stage.press("ابدأ بها مصحفي");
    await stage.until(() => stage.text(".hz-mine-card").includes("الصفحة ٦٠٤ صارت بصوتك."));
    expect(getSettings().mine.on).toBe(true);
    expect((await getTakes()).map((t) => [t.page, t.at])).toEqual([[604, now]]);
    await stage.press("اسمعها");
    // It is heard at once.
    await stage.until(() => own.asked.length === 1);
    expect(stage.where).toBe("/quran/hifz/mine/604");
  });

  it("put off, it does not ask again for a week, and three times in all", async () => {
    await sitting(now, pages[603]!, pages[604]!);
    await stage.open(`/quran/hifz/record/${now}`);
    await stage.press("ليس الآن");
    await stage.until(() => !document.querySelector(".hz-mine-card"));
    expect(getSettings().mine).toMatchObject({ on: false, asked: 1 });
    setSettings({ mine: { ...getSettings().mine, last: now - 8 * 86_400_000 } });
    await stage.until(() => stage.button("ابدأ بها مصحفي"));
    setSettings({ mine: { ...getSettings().mine, asked: 3 } });
    await stage.until(() => !document.querySelector(".hz-mine-card"));
    // A few words are no page to begin with.
    setSettings({ mine: { ...DEFAULTS.mine } });
    await sitting(now + 1, q.first(2, 5), q.after(2, 5));
    await stage.go(`/quran/hifz/record/${now + 1}`);
    await stage.wait(200);
    expect(document.querySelector(".hz-mine-card")).toBeNull();
  });

  it("goes to the sheikh as it was recited, with the link on which he marks", async () => {
    const [a, z] = [pages[603]!, pages[604]!];
    await sitting(now + 2, a, z, { marks: [{ kind: "alert", words: [a + 5], reason: 2, sound: 0, heard: 0, at: 0 }] });
    await stage.open(`/quran/hifz/record/${now + 2}`);
    await stage.press("أرسلها إلى شيخك");
    await type("اسمك", "يوسف");
    await type("اسم شيخك", "أبو بكر");
    await stage.until(() => stage.button("أرسلها") && !stage.all(".hz-send .hz-btn")[0]!.includes("أجهّزها"));
    await act(async () => document.querySelector<HTMLElement>(".hz-send .hz-btn")!.click());
    await stage.until(() => shared.files.length === 1);
    const [name, text] = shared.files[0]!;
    expect(name).toBe("الإخلاص ١ إلى الناس ٦.wav");
    const { letter } = read(text!.match(/\/ard\/#([\w-]+)/)![1]!) as { letter: Letter };
    expect(letter).toMatchObject({ from: a, to: z, name: "يوسف", sheikh: "أبو بكر", raw: true, noticed: [[a + 5, 1]] });
    expect(letter.times).toHaveLength(z - a);
    await stage.until(() => stage.button("أرسل الرابط"));
    expect((await getLetters())[0]).toMatchObject({ id: letter.id, sheikh: "أبو بكر", record: now + 2, takes: [] });
    await stage.press("أرسل الرابط");
    expect(shared.texts[0]).toContain(`/ard/#`);
    expect(getSettings().names).toEqual({ me: "يوسف", sheikh: "أبو بكر" });
  });
});

describe("the sheikh", () => {
  const answer = (id: number, x: Partial<Answer> = {}): Answer => ({ id, from: pages[603]!, to: pages[604]!, sheikh: "أبو بكر", accepted: true, marks: [{ word: q.first(113, 3) + 1, says: SLIP, note: "بالسين" }, { word: q.first(114, 1) + 2, says: TAJWEED, note: "الغنة" }], note: "أحسنت", ...x });

  it("answers: his marks have a record of their own, that nobody can wave away", async () => {
    await keepLetter({ id: 77, from: pages[603]!, to: pages[604]!, sheikh: "أبو بكر", takes: [] });
    await stage.open("/quran/hifz/mine");
    await stage.until(() => stage.text("[aria-labelledby=hz-letters]").includes("أبو بكر: لم يصل ردّه بعد"));
    // The message as it came, put in by hand.
    await stage.press("وصلني ردّه");
    await type("رسالة شيخك", "السلام عليكم");
    expect(document.body.textContent).toContain("لا أجد في هذا ردًّا");
    await type("رسالة شيخك", `سمعتها.\nhttps://www.athark.org/radd/#${writeAnswer(answer(77))}`);
    await stage.until(() => stage.where.startsWith("/quran/hifz/record/"));
    await stage.until(() => stage.text(".hz-clean") === "مقبولةأحسنت");
    expect(stage.text(".hz-sub")).toContain("سمعها أبو بكر");
    expect(stage.all(".hz-mark-body").map((x) => x.replace(/ القارئ.*/, ""))).toEqual([expect.stringMatching(/صحّحها لك شيخك.*«بالسين»/), expect.stringMatching(/في تجويدها ملاحظة.*«الغنة»/)]);
    expect(stage.button("قلتُها صحيحة")).toBeUndefined();
    expect(document.querySelector(".hz-nums")).toBeNull();
    expect((await getSpots()).map((x) => x.key)).toEqual([q.key(q.first(113, 3) + 1)]);
    await stage.go("/quran/hifz");
    await stage.until(() => stage.all(".hz-past .hz-row small").some((x) => x.includes("قبلها أبو بكر، وعليها ملاحظتان")));
  });

  it("a link that came cut says so; one that answers nothing sent from here is asked about", async () => {
    await stage.open("/quran/hifz/radd?d=EZDRh5qrNM");
    await stage.until(() => document.body.textContent!.includes("هذا الرابط ناقص"));
    await stage.go(`/quran/hifz/radd?d=${writeAnswer(answer(123_456))}`);
    await stage.press("هي تلاوتي");
    await stage.until(() => stage.where.startsWith("/quran/hifz/record/"));
    expect((await lastSittings(1))[0]!.sheikh).toMatchObject({ name: "أبو بكر", letter: 123_456 });
  });

  it("an answer that could not be put away is put away when it is asked for again", async () => {
    await keepLetter({ id: 78, from: pages[603]!, to: pages[604]!, sheikh: "أبو بكر", takes: [] });
    bad.next = true;
    await stage.open(`/quran/hifz/radd?d=${writeAnswer(answer(78))}`);
    await stage.until(() => document.body.textContent!.includes("تعذّر وضع الملاحظات"));
    await stage.press("حاول مرة أخرى");
    await stage.until(() => stage.where.startsWith("/quran/hifz/record/"));
    expect((await lastSittings(1))[0]!.sheikh).toMatchObject({ letter: 78 });
  });

  it("beside the reciter: a touch marks a word at once, and his word is over the app's", async () => {
    const r: SittingRecord = { at: Date.now() - 1000, ms: 1, way: "front", level: "sheikh", stretches: [[pages[603]!, pages[604]!]], words: 58, marks: [{ kind: "alert", words: [q.first(112, 1) + 3], reason: 2, sound: 0, heard: 0, at: 0 }], caught: [] };
    await saveSitting(q, r);
    await stage.open(`/quran/hifz/person?page=604&after=${r.at}`);
    await touch("113:2:3");
    expect(document.querySelector('[data-word="113:2:3"]')!.className).toContain("hz-wrong");
    expect(stage.button("خطأ في الحفظ")!.getAttribute("aria-pressed")).toBe("true");
    await stage.press("في التجويد");
    await stage.press("القلقلة");
    expect(document.querySelector('[data-word="113:2:3"]')!.className).toContain("hz-tajweed");
    // What the app noticed he looks at first: nothing is said for him.
    await touch("112:1:4");
    expect(document.querySelector('[data-word="112:1:4"]')!.className).toContain("hz-noticed");
    await stage.press("صحيحة");
    await touch("114:1:1");
    await stage.press("لا شيء فيها");
    await stage.press("أنهيت");
    expect(stage.all(".hz-says li")).toEqual([expect.stringContaining("صحيحة"), expect.stringContaining("ملاحظة في التجويد: القلقلة")]);
    const keep = () => document.querySelector<HTMLButtonElement>(".hz-slate-end > .hz-btn")!;
    expect(keep().disabled).toBe(true);
    await stage.press("مقبولة");
    await type("اسمك", "والدي");
    await act(async () => keep().click());
    await stage.until(() => stage.where.startsWith("/quran/hifz/record/"));
    const at = Number(stage.where.split("/").pop());
    expect((await getSitting(at))!).toMatchObject({ way: "person", sheikh: { name: "والدي", accepted: true } });
    expect((await getSitting(r.at))!.marks).toEqual([]);
    expect(getSettings().names.sheikh).toBe("والدي");
  });

  it("is chosen for from the first page: what to recite, and then the phone changes hands", async () => {
    setSettings({ passage: [112, 1, 4] });
    await stage.open("/quran/hifz");
    await stage.press("اعرض على شيخك");
    // He may be far away too: then one recites first, and sends it from its record.
    expect(stage.text(".hz-part")).toContain("هو بعيد: اتلُ الآن");
    await stage.press("هو بجانبك");
    await stage.press("ابدأ: سورة الإخلاص");
    expect(stage.where).toBe("/quran/hifz/person?s=112&from=1&to=4");
    await stage.until(() => document.querySelector('[data-word="112:1:1"]'));
    expect(document.querySelector('[data-word="113:1:1"]')!.className).toContain("hz-out");
  });
});
