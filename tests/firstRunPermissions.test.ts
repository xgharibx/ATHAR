// @vitest-environment jsdom
/** On a new phone, the app asks once for the permissions it needs, even when onboarding was skipped. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { askedPermissions, markPermissionsAsked, permissionsToAsk } from "@/lib/firstRunPermissions";

describe("first-run permissions", () => {
  beforeEach(() => localStorage.clear());

  it("asks for everything not yet allowed on a new phone, in order", () => {
    expect(permissionsToAsk({ notifications: "prompt", location: false, exactAlarm: "denied" }, new Set())).toEqual([
      "notifications",
      "location",
      "exactAlarm",
    ]);
  });

  it("asks for nothing that is already allowed", () => {
    expect(permissionsToAsk({ notifications: "granted", location: true, exactAlarm: "granted" }, new Set())).toEqual([]);
    expect(permissionsToAsk({ notifications: "granted", location: true, exactAlarm: "not-applicable" }, new Set())).toEqual([]);
  });

  it("asks each once: what onboarding or this sheet already asked is not asked again", () => {
    markPermissionsAsked(["notifications", "location"]);
    expect([...askedPermissions()].sort()).toEqual(["location", "notifications"]);
    expect(permissionsToAsk({ notifications: "prompt", location: false, exactAlarm: "denied" }, askedPermissions())).toEqual([]);
  });

  it("does not ask for exact alarms while notifications are refused", () => {
    expect(permissionsToAsk({ notifications: "denied", location: true, exactAlarm: "denied" }, new Set(["notifications"]))).toEqual([]);
    expect(permissionsToAsk({ notifications: "granted", location: true, exactAlarm: "denied" }, new Set(["notifications"]))).toEqual(["exactAlarm"]);
  });

  it("is shown after onboarding, so skipping it or restoring an account still asks", () => {
    const app = readFileSync("src/App.tsx", "utf8");
    expect(app).toContain("{onboardingDone && <FirstRunPermissions />}");
    const onboarding = readFileSync("src/components/onboarding/OnboardingFlow.tsx", "utf8");
    expect(onboarding).toContain('markPermissionsAsked(["location"])');
    expect(onboarding).toContain('markPermissionsAsked(["notifications"])');
  });
});
