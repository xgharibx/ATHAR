// @vitest-environment jsdom
/** «راجعها لاحقًا»: when a kept answer comes back, where it lies, and the quiet word on its day. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { copyKeepsBetweenOwners, dropKeep, getKeep, type Keep, listKeeps, putKeep } from "@/athar2/keeps";
import { afterDays, dueOf, graded, keepOf, mayKeep, questions, whenBack, wouldReturn } from "@/athar2/revise";
import { nextRing, readWish, REVISE_REMINDER_ID, saveWish, syncReviseReminder } from "@/athar2/reviseReminder";
import type { Turn } from "@/athar2/talks";
import { setAccountStorageOwner } from "@/lib/accountStorageScope";

const bell = vi.hoisted(() => ({ native: true, granted: true, asked: 0, set: [] as Array<Record<string, unknown>>, cancelled: [] as number[] }));
vi.mock("@capacitor/core", async (load) => { const real = await load<typeof import("@capacitor/core")>(); return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => bell.native, getPlatform: () => (bell.native ? "android" : "web") } }; });
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {
  checkPermissions: async () => ({ display: bell.granted ? "granted" : "denied" }), requestPermissions: async () => { bell.asked++; return { display: bell.granted ? "granted" : "denied" }; }, createChannel: async () => undefined,
  cancel: async ({ notifications }: { notifications: Array<{ id: number }> }) => { bell.cancelled.push(...notifications.map((n) => n.id)); }, schedule: async ({ notifications }: { notifications: Array<Record<string, unknown>> }) => { bell.set.push(...notifications); },
} }));

const turn = (over: Partial<Turn> = {}): Turn => ({ id: "t1", question: "ينفع أطلع زكاة الفطر فلوس؟", at: 1, by: "athar", state: "done", shown: [{ n: 1, marks: [], piece: { type: "claim", text: "جواب", from: ["dar:1"] } }], items: {}, steps: [], ...over });
const at = (iso: string) => new Date(iso).getTime(), keep = (id: string, due: string, over: Partial<Keep> = {}): Keep => ({ ...keepOf(turn({ id }), at("2026-12-20T10:00")), due, ...over });
beforeEach(async () => { setAccountStorageOwner("local"); for (const k of await listKeeps()) await dropKeep(k.id); localStorage.clear(); Object.assign(bell, { native: true, granted: true, asked: 0, set: [], cancelled: [] }); });

describe("when it comes back", () => {
  it("the next day, whatever the hour it was kept", () => {
    expect(keepOf(turn(), at("2026-12-24T00:05")).due).toBe("2026-12-25"); expect(keepOf(turn(), at("2026-12-24T23:55")).due).toBe("2026-12-25"); expect(keepOf(turn(), at("2026-12-31T12:00")).due).toBe("2027-01-01");
    const list = [keep("b", "2026-12-26"), keep("a", "2026-12-25"), keep("c", "2026-12-20")]; expect(dueOf(list, at("2026-12-25T00:01")).map((k) => k.id)).toEqual(["c", "a"]); expect(dueOf(list, at("2026-12-19T23:59"))).toEqual([]);
  });
  it("further away each time it is known, and tomorrow when it was forgotten", () => {
    let k = keepOf(turn(), at("2026-12-24T10:00")), now = at("2026-12-25T10:00"); const gaps: number[] = [];
    for (let i = 0; i < 5; i++) { k = graded(k, 3, now); const days = Math.round((at(`${k.due}T10:00`) - now) / 86_400_000); gaps.push(days); now = at(`${k.due}T10:00`); }
    expect(gaps[0]).toBe(4); for (let i = 1; i < gaps.length; i++) expect(gaps[i]!, String(gaps)).toBeGreaterThan(gaps[i - 1]!); expect(Math.max(...gaps)).toBeLessThanOrEqual(365);
    const forgotten = graded(k, 1, now); expect(whenBack(forgotten.due, now)).toBe("غدًا"); expect(forgotten.card!.lapses).toBe(1);
    // What stands under each choice is what it does.
    const would = wouldReturn(k, now); for (const g of [1, 2, 3, 4] as const) expect(whenBack(graded(k, g, now).due, now)).toBe(would[g]);
  });
  it("says it as people say it", () => {
    expect([0, 1, 2, 4, 11, 14, 21, 30, 70, 90, 365].map(afterDays)).toEqual(["اليوم", "غدًا", "بعد يومين", "بعد ٤ أيام", "بعد ١١ يومًا", "بعد أسبوعين", "بعد ٣ أسابيع", "بعد ٤ أسابيع", "بعد شهرين", "بعد ٣ أشهر", "بعد سنة"]);
    expect([1, 2, 5, 12].map(questions)).toEqual(["سؤال واحد", "سؤالان", "٥ أسئلة", "١٢ سؤالًا"]);
  });
  it("an answer may be kept; what was done, what was not finished, and words to someone in danger may not", () => {
    expect(mayKeep(turn())).toBe(true); expect(mayKeep(turn({ by: "librarian" }))).toBe(true);
    for (const no of [{ by: "phone" as const }, { state: "stopped" as const }, { care: true }, { request: true }, { shown: [] }, { sent: { notes: [], day: [{ record: "prayers" as const, title: "صلواتك", line: "٣٠ من ٣٥" }] } }]) expect(mayKeep(turn(no)), JSON.stringify(no)).toBe(false);
  });
});

describe("where it lies", () => {
  it("on this device, each account's own, and can be put back", async () => {
    expect(await putKeep(keep("a", "2026-12-25"))).toBe(true); expect((await listKeeps()).map((k) => k.id)).toEqual(["a"]);
    setAccountStorageOwner("user:amina"); expect(await listKeeps()).toEqual([]); setAccountStorageOwner("local");
    const was = await dropKeep("a"); expect(await getKeep("a")).toBeNull(); expect(was!.question).toContain("زكاة الفطر"); await putKeep(was!); expect(await getKeep("a")).toEqual(was); expect(await dropKeep("nothing")).toBeNull();
  });
  it("a guest's goes with them into their account, and the copy that was revised last stays", async () => {
    await putKeep(keep("a", "2026-12-25")); await putKeep(graded(keep("b", "2026-12-25"), 3, at("2026-12-25T09:00")));
    setAccountStorageOwner("user:amina"); await putKeep(graded(keep("b", "2026-12-25"), 4, at("2026-12-26T09:00"))); setAccountStorageOwner("local");
    await copyKeepsBetweenOwners("local", "user:amina"); const there = Object.fromEntries((await listKeeps("user:amina")).map((k) => [k.id, k])); expect(Object.keys(there).sort()).toEqual(["a", "b"]); expect(there.b!.card!.last).toBe(at("2026-12-26T09:00")); expect(await listKeeps("local")).toHaveLength(2);
  });
});

describe("the quiet word", () => {
  const now = new Date("2026-12-24T21:00");
  it("rings on the next day that has something, and says how many by then", () => {
    expect(nextRing([], "20:00", now)).toBeNull(); expect(nextRing([keep("a", "2026-12-27"), keep("b", "2026-12-27"), keep("c", "2026-12-30")], "20:00", now)).toEqual({ at: new Date("2026-12-27T20:00"), due: 2 });
    // Due since yesterday, and today's hour has passed: tomorrow, once.
    expect(nextRing([keep("a", "2026-12-23"), keep("b", "2026-12-25")], "20:00", now)).toEqual({ at: new Date("2026-12-25T20:00"), due: 2 }); expect(nextRing([keep("a", "2026-12-23")], "22:30", now)).toEqual({ at: new Date("2026-12-24T22:30"), due: 1 });
  });
  it("only for whoever asked for it, without the question itself, and for their own account", async () => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    try {
      await syncReviseReminder([keep("a", "2026-12-25")]); expect(bell.set).toEqual([]); expect(readWish()).toEqual({ on: false, time: "20:00" });
      saveWish({ on: true, time: "20:00" }); expect(await syncReviseReminder([keep("a", "2026-12-25"), keep("b", "2026-12-25")], { ask: true })).toBe(true); const [one] = bell.set; expect(bell.set).toHaveLength(1);
      expect(one).toMatchObject({ id: REVISE_REMINDER_ID, title: "سؤالان للمراجعة", body: "مما حفظته في «اسأل أثر» لتتذكّره.", schedule: { at: new Date("2026-12-25T20:00") }, extra: { route: "/ask?review=1", accountOwner: "local" } }); expect(JSON.stringify(one)).not.toContain("زكاة");
      // The same plan is not set twice; an empty list takes it away.
      await syncReviseReminder([keep("a", "2026-12-25"), keep("b", "2026-12-25")]); expect(bell.set).toHaveLength(1); await syncReviseReminder([]); expect(bell.cancelled.filter((id) => id === REVISE_REMINDER_ID).length).toBeGreaterThanOrEqual(2);
      await syncReviseReminder([keep("a", "2026-12-28")], { off: true }); expect(bell.set).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
  it("tells when the phone refuses, and asks nothing in a browser", async () => {
    saveWish({ on: true, time: "20:00" }); bell.granted = false; expect(await syncReviseReminder([keep("a", "2027-12-25")], { ask: true })).toBe(false); expect(bell.asked).toBe(1); expect(bell.set).toEqual([]);
    bell.native = false; expect(await syncReviseReminder([keep("a", "2027-12-26")], { ask: true })).toBe(false); expect(bell.asked).toBe(1);
  });
});
