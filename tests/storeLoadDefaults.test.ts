// @vitest-environment jsdom
/**
 * A setting added since the last save must load with its default. The store
 * used to replace its settings with the saved object as it was, so a newer
 * setting read `undefined` and its screen crashed (Settings → Appearance and
 * the «أفق» home went blank).
 */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { useNoorStore } from "@/store/noorStore";

describe("loading saved settings", () => {
  it("keeps what was saved and fills in what was not", async () => {
    localStorage.setItem(
      "noor_store_v1",
      JSON.stringify({ state: { onboardingDone: true, prefs: { designMode: "ufuq", fontScale: 1.2 }, reminders: { enabled: true } }, version: 40 }),
    );
    await useNoorStore.persist.rehydrate();
    const { prefs, reminders, onboardingDone } = useNoorStore.getState();
    expect(onboardingDone).toBe(true);
    expect(prefs.designMode).toBe("ufuq");
    expect(prefs.fontScale).toBe(1.2);
    // Settings the saved copy did not have.
    expect(typeof prefs.homeWidgets.dailyStep).toBe("boolean");
    expect(prefs.hapticStrength).toBe("light");
    expect(reminders.enabled).toBe(true);
    expect(reminders.prayerSoundProfile).toBeTruthy();
  });
});
