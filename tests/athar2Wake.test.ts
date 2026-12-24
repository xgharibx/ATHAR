// @vitest-environment jsdom
/** «صحّني»: understood as people say it, kept as a reminder that wakes, and handed to the phone so that it rings while the app is closed. */
import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CustomReminder } from "@/data/reminderTypes";

const native = vi.hoisted(() => ({ platform: "web", status: { available: false, authorized: false }, wakes: [] as unknown[][], display: "granted", refuses: false, headers: undefined as unknown, planned: [] as string[] }));
vi.mock("@capacitor/core", async (load) => {
  const real = await load<typeof import("@capacitor/core")>();
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => native.platform !== "web", getPlatform: () => native.platform, get PluginHeaders() { return native.headers; } }, registerPlugin: (name: string) => (name === "AdhanAlarm" ? { status: async () => native.status, requestPermission: async () => native.status, setWakes: async ({ wakes }: { wakes: unknown[] }) => { if (native.refuses) throw new Error("unimplemented"); native.wakes.push(wakes); } } : {}) };
});
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: { checkPermissions: async () => ({ display: native.display }), requestPermissions: async () => ({ display: native.display }), createChannel: async () => undefined, registerActionTypes: async () => undefined, cancel: async () => undefined, schedule: async ({ notifications }: { notifications: Array<{ title: string }> }) => { native.planned.push(...notifications.map((n) => n.title)); } } }));

import { isWake, syncWakes, wakesOf, wakeStatus } from "@/lib/wakeAlarm";
import { doIt, takeBack } from "@/athar2/hand";
import { understand, wayToSay } from "@/athar2/understand";
import { useNoorStore } from "@/store/noorStore";

// A Wednesday, a little after noon.
const now = new Date(2026, 11, 23, 12, 30), world = { reciter: () => false, wird: [], reminders: [], playing: false, paused: false, heard: false, now };
const said = (text: string) => understand(text, world as never);
const args = (text: string) => { const u = said(text); return u && "do" in u ? u.do.map((o) => ({ ...o.args, action: o.action })) : u; };

describe("«صحّني» is understood", () => {
  it.each<[string, Record<string, unknown>]>([
    ["صحّني الساعة ٥ الصبح", { title: "الاستيقاظ", time: "05:00" }],
    ["صحيني بكرة الساعة ٦ ونص الصبح", { title: "الاستيقاظ", time: "06:30", day: "tomorrow" }],
    ["أيقظني الساعة ٤:٣٠ صباحًا للسحور", { title: "السحور", time: "04:30" }],
    ["صحيني عشان السحور الساعة ٤ الفجر", { title: "السحور", time: "04:00" }],
    ["قومني أذاكر الساعة ٩ الصبح", { title: "أذاكر", time: "09:00" }],
    ["قومني لصلاة الضحى كل يوم الساعة ٩ الصبح", { title: "صلاة الضحى", time: "09:00", days: ["daily"] }],
    ["اضبط المنبه الساعة ٧ الصبح", { title: "الاستيقاظ", time: "07:00" }],
    ["اضبط منبّهًا الساعة ٧ مساءً", { title: "الاستيقاظ", time: "19:00" }],
    ["ظبطلي المنبه الساعة ٥ الفجر", { title: "الاستيقاظ", time: "05:00" }],
    ["صحّيني من النوم الساعة ٧ الصبح", { title: "الاستيقاظ", time: "07:00" }],
    ["صحّني كل يوم الساعة ٥ الصبح", { title: "الاستيقاظ", time: "05:00", days: ["daily"] }],
    ["صحّني كل يوم جمعة الساعة ٩ الصبح", { title: "الاستيقاظ", time: "09:00", days: ["friday"] }],
    ["صحّني بعد ساعتين", { title: "الاستيقاظ", time: "14:30" }],
    ["صحّني قبل الفجر بنص ساعة كل يوم", { title: "الاستيقاظ", prayer: "fajr", offset: -30, days: ["daily"] }],
    ["صحّني للسحور قبل الفجر بساعة كل يوم", { title: "السحور", prayer: "fajr", offset: -60, days: ["daily"] }],
    ["صحّني لصلاة الفجر كل يوم", { title: "صلاة الفجر", prayer: "fajr", days: ["daily"] }],
    ["wake me up at 5 am", { title: "الاستيقاظ", time: "05:00" }],
    ["set an alarm for 7:15 am", { title: "الاستيقاظ", time: "07:15" }],
  ])("%s", (text, want) => { expect(args(text)).toEqual([{ ...want, wake: "yes", action: "add_reminder" }]); });

  it("asks for what was not said, and never guesses an hour", () => {
    expect(said("صحّني الساعة ٥")).toMatchObject({ ask: "صباحًا أم مساءً؟", labels: ["صباحًا", "مساءً"] });
    expect(said("صحّني")).toMatchObject({ ask: "في أي ساعة أوقظك؟" });
    expect(said("صحّني للفجر")).toMatchObject({ ask: "مرة واحدة أم كل يوم؟" });
    const suhoor = said("صحّني للسحور"); expect(suhoor).toMatchObject({ ask: "متى أوقظك: السحور؟", labels: ["قبل الفجر بساعة", "قبل الفجر بنصف ساعة", "الساعة ٤ صباحًا"] });
    // Each answer it offers is understood in its turn, down to an alarm.
    for (const option of (suhoor as { options: string[] }).options) {
      const next = said(option)!, last = "ask" in next ? said(next.options![0]!)! : next;
      expect("do" in last && last.do[0]).toMatchObject({ action: "add_reminder", args: { title: "السحور", wake: "yes" } });
    }
    for (const text of ["صحّني", "صحّني الساعة ٥", "صحّني للفجر"]) for (const option of (said(text) as { options: string[] }).options) expect(said(option)).not.toBeNull();
  });
  it("leaves an ordinary reminder an ordinary one", () => { expect(args("ذكّرني بالدواء الساعة ٨ الصبح كل يوم")).toEqual([{ action: "add_reminder", title: "الدواء", time: "08:00", days: ["daily"] }]); });
  it("«ألغِ المنبّه» is about what wakes, and asks which when there are two", () => {
    const with1 = { ...world, reminders: ["السحور", "الدواء"], wakes: ["السحور"] }, with2 = { ...world, reminders: ["السحور", "قيام الليل"], wakes: ["السحور", "قيام الليل"] };
    for (const text of ["ألغِ المنبّه", "الغي منبه السحور", "احذف المنبه", "cancel my alarm"]) expect(understand(text, with1 as never)).toEqual({ do: [{ action: "remove_reminder", args: { title: "السحور" } }] });
    expect(understand("ألغِ المنبّه", with2 as never)).toMatchObject({ ask: "أي تذكير تقصد؟", labels: ["السحور", "قيام الليل"] });
  });
  it("tells how it can be said when the phone could not read it alone", () => { expect(wayToSay("صحيني لما الشمس تطلع")).toBe("صحّني الساعة ٤ صباحًا"); });
});

const reminder = (r: Partial<CustomReminder>): CustomReminder => ({ id: "r", category: "custom", title: "السحور", enabled: true, repeat: "daily", atTimeOfDay: "04:30", notification: { wake: true }, createdAt: "", updatedAt: "", ...r });
describe("what the phone is given", () => {
  beforeEach(() => { localStorage.clear(); native.platform = "android"; native.status = { available: true, authorized: true }; native.display = "granted"; native.refuses = false; native.headers = undefined; native.wakes = []; native.planned = []; useNoorStore.setState({ customReminders: [] } as never); });

  it("an hour it can count by itself, or the moments themselves", () => {
    const zone = "Africa/Cairo", of = (r: Partial<CustomReminder>) => wakesOf([reminder(r)], { now, zone, prayerTimes: () => ({ Fajr: "05:12" }) })[0];
    expect(of({})).toEqual({ id: "r", title: "السحور", clock: "04:30" });
    expect(of({ atTimeOfDay: "٠٤:٣٠" })).toMatchObject({ clock: "04:30" });
    expect(of({ repeat: "weekly", dayOfWeek: 5 })).toEqual({ id: "r", title: "السحور", clock: "04:30", days: [5] });
    expect(of({ repeat: "once", startDate: "2026-12-24" })).toEqual({ id: "r", title: "السحور", clock: "04:30", date: "2026-12-24" });
    const byFajr = of({ repeat: "prayer_aligned", atTimeOfDay: undefined, anchorKey: "fajr", anchorOffsetMinutes: -30 }) as { at: number[]; zone: string };
    expect(byFajr.zone).toBe(zone); expect(byFajr.at).toHaveLength(60); expect(new Date(byFajr.at[0]!)).toEqual(new Date(2026, 11, 24, 4, 42)); expect(new Date(byFajr.at[59]!)).toEqual(new Date(2027, 1, 21, 4, 42));
    // Neither an ordinary reminder nor one that was turned off ever rings.
    expect(wakesOf([reminder({ notification: {} }), reminder({ enabled: false }), reminder({ notification: undefined })], { now })).toEqual([]);
  });
  it("nothing until the phone may ring, and on Android not without the notification that stops it", async () => {
    await syncWakes([reminder({})]); expect(native.wakes.at(-1)).toHaveLength(1);
    native.display = "denied"; expect(await wakeStatus()).toEqual({ can: true, may: false }); await syncWakes([reminder({})]); expect(native.wakes.at(-1)).toEqual([]);
    native.platform = "ios"; expect(await wakeStatus()).toEqual({ can: true, may: true });
    native.status = { available: false, authorized: false }; expect(await wakeStatus()).toEqual({ can: false, may: false });
  });
  it("never leaves it neither ringing nor seen: a phone that did not take it gets the notification", async () => {
    const { syncCustomReminders } = await import("@/lib/reminderSync"), plan = async () => { native.planned = []; const stop = syncCustomReminders([reminder({ id: `r${Math.random()}` })]); await new Promise((r) => setTimeout(r, 60)); stop(); return native.planned.length; };
    expect(await plan()).toBe(0); expect(native.wakes.at(-1)).toHaveLength(1);
    native.refuses = true; expect(await plan()).toBeGreaterThan(0);
    // An app built without the part that rings, and one that was not allowed to.
    native.refuses = false; native.headers = [{ name: "AdhanAlarm", methods: [{ name: "status" }] }]; expect(await wakeStatus()).toEqual({ can: false, may: false }); expect(await plan()).toBeGreaterThan(0);
    native.headers = [{ name: "AdhanAlarm", methods: [{ name: "status" }, { name: "setWakes" }] }]; expect(await plan()).toBe(0); native.status = { available: true, authorized: false }; expect(await plan()).toBeGreaterThan(0);
  });
  it("is asked nothing by whoever never wanted to be woken", async () => { await syncWakes([reminder({ notification: {} })]); await syncWakes([]); expect(native.wakes).toEqual([]); });
  it("clears the last alarm when it is taken back", async () => {
    const deed = await doIt("d", { action: "add_reminder", args: { title: "السحور", time: "04:30", days: ["daily"], wake: "yes" } }, { now });
    expect(deed).toMatchObject({ state: "done", says: "سأوقظك: السحور.", live: "wake" });
    const [kept] = useNoorStore.getState().customReminders; expect(isWake(kept)).toBe(true);
    await syncWakes(useNoorStore.getState().customReminders); expect(native.wakes.at(-1)).toMatchObject([{ title: "السحور", clock: "04:30" }]);
    expect(takeBack(deed)).toBeNull(); await syncWakes(useNoorStore.getState().customReminders); expect(native.wakes.at(-1)).toEqual([]);
  });
});

describe("where it is kept", () => {
  const read = (f: string) => fs.readFileSync(f, "utf8");
  it("stays an alarm when the reminder is edited, and comes as one thing, not two", () => {
    expect(read("src/pages/Reminders.tsx")).toMatch(/base\?\.notification\?\.wake \? \{ wake: true \}/);
    expect(read("src/lib/reminderSync.ts")).toMatch(/!reminder\.enabled \|\| \(rings && isWake\(reminder\)\)/);
  });
  it("Android sets it again after a restart, a change of the clock and an update, and stops with one button", () => {
    const receiver = read("android/app/src/main/java/com/athar/adhkar/AdhanAlarmReceiver.java"), service = read("android/app/src/main/java/com/athar/adhkar/AdhanAlarmService.java"), manifest = read("android/app/src/main/AndroidManifest.xml");
    expect(receiver).toContain("WakeAlarms.sync(context)");
    const block = manifest.slice(manifest.indexOf('android:name=".AdhanAlarmReceiver"')); for (const event of ["BOOT_COMPLETED", "TIME_SET", "TIMEZONE_CHANGED", "MY_PACKAGE_REPLACED"]) expect(block.slice(0, 1_200)).toContain(event);
    expect(service).toMatch(/USAGE_ALARM/); expect(service).toMatch(/ACTION_SNOOZE/); expect(service).toMatch(/MAX_WAKE_MS/);
  });
  it("the dhikr on its screen is the app's own, letter for letter", () => {
    const screen = read("android/app/src/main/java/com/athar/adhkar/AdhanAlarmActivity.java"), dhikr = /wake \? "([^"]+)"/.exec(screen)![1]!;
    expect(read("public/data/adhkar.json")).toContain(`«${dhikr}» — رواه البخاري (٦٣١٢)`);
  });
});
