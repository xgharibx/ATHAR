import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * App Review (Guideline 2.5.1) rejected the app for referencing HealthKit
 * without health or fitness as a core feature. The optional "mindful
 * minutes" for tasbeeh was removed; nothing may bring HealthKit back.
 */
const NATIVE = /\.(swift|m|h|plist|entitlements|strings|pbxproj|xcprivacy|json)$/;
const SKIP = new Set(["public", "Pods", "build", "DerivedData", "node_modules", ".build"]);

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (NATIVE.test(name)) out.push(path);
  }
  return out;
}

describe("no HealthKit in the iPhone app", () => {
  it("has no HealthKit import, entitlement, usage text or plugin", () => {
    const hits = files("ios").filter((path) =>
      /HealthKit|HKHealthStore|NSHealth(Share|Update)UsageDescription|com\.apple\.developer\.healthkit|MindfulHealth/.test(readFileSync(path, "utf8")),
    );
    expect(hits).toEqual([]);
  });

  it("has no Apple Health setting or bridge in the app code", () => {
    const hits = readdirSync("src", { recursive: true })
      .map(String)
      .filter((p) => /\.(ts|tsx)$/.test(p))
      .map((p) => join("src", p))
      .filter((path) => /MindfulHealth|mindfulMinutes|healthMindful|Apple Health/.test(readFileSync(path, "utf8")));
    expect(hits).toEqual([]);
  });
});
