/** Prayer alerts on a watch: a test alert, the how-to per watch, and «إيقاف الأذان» from the wrist. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  native: true,
  schedule: vi.fn(async (_options: unknown) => ({ notifications: [] })),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => mocks.native, getPlatform: () => (mocks.native ? "android" : "web") },
  registerPlugin: vi.fn(() => ({})),
}));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: { schedule: mocks.schedule } }));
vi.mock("@/lib/reminders", () => ({ ensureSilentChannel: async () => ({ channelId: "athar-quiet-v2", soundFile: "" }) }));

import { ANDROID_WATCH_GUIDES, IOS_WATCH_GUIDE, sendWatchTestAlert, WATCH_TEST_DELAY_MS, WATCH_TEST_NOTIFICATION_ID } from "@/lib/watchAlerts";

describe("prayer alerts on a watch", () => {
  beforeEach(() => {
    mocks.native = true;
    mocks.schedule.mockClear();
  });

  it("sends one quiet test alert a few seconds later, time enough to lock the phone", async () => {
    const before = Date.now();
    expect(await sendWatchTestAlert()).toBe(true);
    const request = mocks.schedule.mock.calls[0]?.[0] as { notifications: Array<{ id: number; channelId: string; schedule: { at: Date } }> };
    const [alert] = request.notifications;
    expect(alert.id).toBe(WATCH_TEST_NOTIFICATION_ID);
    expect(alert.channelId).toBe("athar-quiet-v2");
    expect(alert.schedule.at.getTime()).toBeGreaterThanOrEqual(before + WATCH_TEST_DELAY_MS);
  });

  it("does nothing on the website", async () => {
    mocks.native = false;
    expect(await sendWatchTestAlert()).toBe(false);
    expect(mocks.schedule).not.toHaveBeenCalled();
  });

  it("says how to let each kind of watch show Athar's alerts", () => {
    const names = ANDROID_WATCH_GUIDES.map((guide) => guide.name).join(" ");
    for (const watch of ["Wear OS", "Galaxy", "هواوي", "شاومي", "Amazfit"]) expect(names).toContain(watch);
    expect(IOS_WATCH_GUIDE.steps).toContain("مطابقة الآيفون");
    // The id is free: the other single notifications are 97xx.
    expect(readFileSync("src/quran2/native/reminder.ts", "utf8")).not.toContain("9801");
  });

  it("stops the Adhan from a watch: the phone handles «إيقاف الأذان» without opening the app", () => {
    expect(readFileSync("capacitor.config.ts", "utf8")).toContain('"stop_adhan"');
    const receiver = readFileSync("android/app/src/main/java/com/athar/adhkar/NotificationActionReceiver.java", "utf8");
    expect(receiver).toContain('if ("stop_adhan".equals(actionId)) {');
    expect(receiver).toContain("setAction(AdhanAlarmService.ACTION_STOP)");
    expect(readFileSync("src/lib/notificationActionQueue.ts", "utf8")).toContain('"stop_adhan"');
  });

  it("is found in Settings › تنبيهات الصلوات", () => {
    expect(readFileSync("src/components/settings/groups/PrayerGroup.tsx", "utf8")).toContain('<WatchAlertsCard id="watch-alerts"');
  });
});
