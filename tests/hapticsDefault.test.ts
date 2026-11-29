// @vitest-environment jsdom
/** The count's vibration is soft by default, for new installs and for everyone who never chose a strength. */
import { describe, expect, it } from "vitest";
import { useNoorStore } from "@/store/noorStore";

type Migrated = { prefs: { hapticStrength?: string; enableHaptics?: boolean } };
const migrate = (state: unknown, version: number) =>
  useNoorStore.persist.getOptions().migrate!(state, version) as unknown as Migrated;

describe("soft vibration by default", () => {
  it("starts soft on a new install", () => {
    expect(useNoorStore.getState().prefs.hapticStrength).toBe("light");
    expect(useNoorStore.getState().prefs.enableHaptics).toBe(true);
  });

  it("turns the old default «medium» into «light» once, and keeps a stronger or no vibration as chosen", () => {
    expect(migrate({ prefs: { enableHaptics: true, hapticStrength: "medium" } }, 39).prefs.hapticStrength).toBe("light");
    expect(migrate({ prefs: { enableHaptics: true } }, 39).prefs.hapticStrength).toBe("light");
    expect(migrate({ prefs: { enableHaptics: true, hapticStrength: "strong" } }, 39).prefs.hapticStrength).toBe("strong");
    expect(migrate({ prefs: { enableHaptics: false, hapticStrength: "off" } }, 39).prefs).toMatchObject({ enableHaptics: false, hapticStrength: "off" });
    // Chosen after the change: kept.
    expect(migrate({ prefs: { enableHaptics: true, hapticStrength: "medium" } }, 40).prefs.hapticStrength).toBe("medium");
  });
});
