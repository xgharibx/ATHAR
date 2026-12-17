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
    expect(wf).toContain("The bundle is not signed: $aab");
    expect(wf).toContain('rm -f "$RUNNER_TEMP/athar-upload.jks"');
    // Every action is pinned to a commit.
    for (const uses of wf.match(/uses: \S+/g) ?? []) expect(uses).toMatch(/@[0-9a-f]{40}$/);
  });

  it("checks the packaged manifest before upload and allows a phone-only release", () => {
    expect(wf).toContain("base/manifest/AndroidManifest.xml");
    expect(wf).toContain("com.google.android.gms.car.application");
    expect(wf.indexOf("base/manifest/AndroidManifest.xml")).toBeLessThan(wf.indexOf("Upload to Google Play"));
    expect(wf).toContain("inputs.publish_wear && inputs.track != 'alpha'");
  });

  it("uploads to the chosen Play track with this version's notes, a draft when Play only takes drafts", () => {
    expect(wf).toContain("node tools/scripts/play-upload.mjs");
    expect(script).toContain('const PACKAGE = "com.athar.adhkar";');
    expect(script).toContain("docs/PLAY_WHATS_NEW_${version}.txt");
    expect(script).toContain('await release(token, "draft", alreadyOnPlay(error))');
    // A version code is used once: a build already on Play (internal testing) is released, not uploaded again.
    expect(script).toContain("/already been used/i");
    expect(script).toContain("await release(token, status, true);");
  });

  it("saves the same edit for manual submission only on Play's explicit request", () => {
    expect(script).toContain("error.status !== 400 || !/changesNotSentForReview");
    expect(script).toContain("${commitUrl}?changesNotSentForReview=true");
    expect(script).toContain("Submit changes for review in Play Console.");
  });

  it("reaches Google Play without a key file: GitHub's sign-in token, exchanged for the service account", () => {
    // Where the Google Cloud organisation forbids service-account keys (Secure by Default), this is the only way.
    expect(wf).toMatch(/permissions:\n\s+contents: read\n(\s+#.*\n)*\s+id-token: write/);
    expect(wf).toContain("PLAY_WIF_PROVIDER: ${{ vars.PLAY_WIF_PROVIDER || secrets.PLAY_WIF_PROVIDER }}");
    expect(wf).toContain("PLAY_SERVICE_ACCOUNT: ${{ vars.PLAY_SERVICE_ACCOUNT || secrets.PLAY_SERVICE_ACCOUNT }}");
    expect(wf).toContain("HAS_PLAY: ${{ secrets.PLAY_SERVICE_ACCOUNT_JSON != '' || ((vars.PLAY_WIF_PROVIDER");
    expect(script).toContain("process.env.ACTIONS_ID_TOKEN_REQUEST_URL");
    expect(script).toContain('"https://sts.googleapis.com/v1/token"');
    expect(script).toContain(":generateAccessToken`");
    expect(script).toContain("const accessToken = () => (account ? keyFileToken() : keylessToken());");
    // The guide's setup trusts this repository's main branch only.
    const guide = readFileSync("docs/ANDROID_RELEASE_AR.md", "utf8");
    expect(guide).toContain("assertion.repository_id=='1131394531' && assertion.ref=='refs/heads/main'");
  });

  it("has «what's new» for this version within Play's 500 characters", () => {
    const version = JSON.parse(readFileSync("package.json", "utf8")).version as string;
    const notes = readFileSync(`docs/PLAY_WHATS_NEW_${version}.txt`, "utf8").trim();
    expect(notes.length).toBeGreaterThan(20);
    expect(notes.length).toBeLessThanOrEqual(500);
  });

  it("sends the same app to HUAWEI AppGallery: an APK built for AppGallery, signed alike, submitted with a production release", () => {
    expect(wf).toContain("./gradlew --no-daemon -Pstore=huawei :app:assembleRelease");
    expect(wf).toContain("The AppGallery APK is not signed.");
    expect(wf).toContain('if [ "${{ inputs.track }}" = "production" ]; then mode=submit; else mode=skip; fi');
    expect(wf).toMatch(/Upload to HUAWEI AppGallery[\s\S]*?continue-on-error: true/);
    const gallery = readFileSync("tools/scripts/appgallery-upload.mjs", "utf8");
    expect(gallery).toContain('const PACKAGE = "com.athar.adhkar";');
    expect(gallery).toContain("/publish/v2/upload-url/for-obs");
    expect(gallery).toContain("body: { fileType: 5, files: [{ fileName, fileDestUrl: urlInfo.objectId }] }");
    expect(gallery).toContain("/publish/v2/package/compile/status");
    expect(gallery).toContain('await call("POST", "/publish/v2/app-submit"');
    // Huawei's recommended sign-in: a Service Account's own signed token (PS256).
    expect(gallery).toContain('alg: "PS256"');
    expect(gallery).toContain("padding: constants.RSA_PKCS1_PSS_PADDING");
    // Never adds a language to the listing: Arabic, or its default.
    expect(gallery).toContain("/^ar\\b/i.test(code)");
  });
});
