/** The signed Android release can be built and sent to Google Play from CI. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Android release workflow", () => {
  const wf = readFileSync(".github/workflows/android-release.yml", "utf8");
  const script = readFileSync("tools/scripts/play-upload.mjs", "utf8");

  it("is run by hand, signs with secrets only, and refuses an unsigned bundle", () => {
    expect(wf).toContain("workflow_dispatch:");
    expect(wf).toContain("secrets.ATHAR_UPLOAD_KEYSTORE_BASE64");
    expect(wf).toContain("./gradlew --no-daemon :app:bundleRelease");
    expect(wf).toContain("The bundle is not signed.");
    expect(wf).toContain('rm -f "$RUNNER_TEMP/athar-upload.jks"');
    // Every action is pinned to a commit.
    for (const uses of wf.match(/uses: \S+/g) ?? []) expect(uses).toMatch(/@[0-9a-f]{40}$/);
  });

  it("uploads to the chosen Play track with this version's notes, a draft when Play only takes drafts", () => {
    expect(wf).toContain("node tools/scripts/play-upload.mjs");
    expect(script).toContain('const PACKAGE = "com.athar.adhkar";');
    expect(script).toContain("docs/PLAY_WHATS_NEW_${version}.txt");
    expect(script).toContain('await release(token, "draft")');
  });

  it("has «what's new» for this version within Play's 500 characters", () => {
    const version = JSON.parse(readFileSync("package.json", "utf8")).version as string;
    const notes = readFileSync(`docs/PLAY_WHATS_NEW_${version}.txt`, "utf8").trim();
    expect(notes.length).toBeGreaterThan(20);
    expect(notes.length).toBeLessThanOrEqual(500);
  });
});
