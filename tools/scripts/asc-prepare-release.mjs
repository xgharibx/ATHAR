#!/usr/bin/env node
/**
 * Gets the App Store version ready for review, through the App Store Connect
 * API (the same key the TestFlight upload uses):
 *
 *   node tools/scripts/asc-prepare-release.mjs [--submit]
 *
 * - finds the version still being prepared (or one that was rejected or
 *   cancelled), or creates one, and gives it package.json's version;
 * - waits for this build number to finish processing and attaches it;
 * - sets «What's New» in every language from
 *   ios/fastlane/metadata/<locale>/release_notes.txt;
 * - with --submit, also sends it for review. Without it, the version is left
 *   ready for «Add for Review» in App Store Connect.
 *
 * Needs APPSTORE_KEY_ID, APPSTORE_ISSUER_ID, APPSTORE_PRIVATE_KEY (the .p8 text).
 */
import { createPrivateKey, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const BUNDLE_ID = "com.athar.adhkar";
const API = "https://api.appstoreconnect.apple.com";
const EDITABLE = new Set(["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"]);

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const VERSION = pkg.version;
const gradle = readFileSync("android/app/build.gradle", "utf8");
const BUILD = String(process.env.BUILD_NUMBER || gradle.match(/versionCode\s+(\d+)/)?.[1] || "");
const SUBMIT = process.argv.includes("--submit");
/** Withdraw a version waiting for (or in) review first, so this one takes its place. */
const REPLACE = process.argv.includes("--replace");
const PENDING = new Set(["WAITING_FOR_REVIEW", "IN_REVIEW", "UNRESOLVED_ISSUES", "READY_FOR_REVIEW"]);

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: process.env.APPSTORE_KEY_ID, typ: "JWT" });
  const body = b64({ iss: process.env.APPSTORE_ISSUER_ID, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" });
  const key = createPrivateKey(process.env.APPSTORE_PRIVATE_KEY.replace(/\\n/g, "\n"));
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${head}.${body}.${sig}`;
}

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 800)}`);
  return text ? JSON.parse(text) : {};
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = (v) => v.attributes.appVersionState || v.attributes.appStoreState;

async function main() {
  for (const k of ["APPSTORE_KEY_ID", "APPSTORE_ISSUER_ID", "APPSTORE_PRIVATE_KEY"]) if (!process.env[k]) throw new Error(`missing ${k}`);
  const app = (await api("GET", `/v1/apps?filter[bundleId]=${BUNDLE_ID}`)).data[0];
  if (!app) throw new Error(`no app ${BUNDLE_ID}`);
  console.log(`App ${app.attributes.name} (${app.id}); version ${VERSION}, build ${BUILD}`);

  // 0. With --replace: withdraw what is waiting for review, and wait until its version can be edited.
  if (REPLACE) {
    const subs = (await api("GET", `/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&limit=20`)).data;
    const pending = subs.filter((x) => PENDING.has(x.attributes.state) && x.attributes.state !== "READY_FOR_REVIEW");
    for (const sub of pending) {
      await api("PATCH", `/v1/reviewSubmissions/${sub.id}`, { data: { type: "reviewSubmissions", id: sub.id, attributes: { canceled: true } } });
      console.log(`Withdrew review submission ${sub.id} (${sub.attributes.state})`);
    }
    if (pending.length) {
      for (let i = 0; i < 40; i++) {
        const vs = (await api("GET", `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=20`)).data;
        if (vs.some((v) => EDITABLE.has(state(v)))) break;
        await sleep(15000);
      }
    }
  }

  // 1. The version to prepare.
  const versions = (await api("GET", `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=20`)).data;
  for (const v of versions) console.log(`  version ${v.attributes.versionString}: ${state(v)}`);
  let version = versions.find((v) => EDITABLE.has(state(v)));
  if (!version) {
    version = (await api("POST", "/v1/appStoreVersions", {
      data: { type: "appStoreVersions", attributes: { platform: "IOS", versionString: VERSION }, relationships: { app: { data: { type: "apps", id: app.id } } } },
    })).data;
    console.log(`Created version ${VERSION}`);
  } else if (version.attributes.versionString !== VERSION) {
    await api("PATCH", `/v1/appStoreVersions/${version.id}`, { data: { type: "appStoreVersions", id: version.id, attributes: { versionString: VERSION } } });
    console.log(`Renamed version ${version.attributes.versionString} → ${VERSION}`);
  } else {
    console.log(`Using version ${VERSION} (${state(version)})`);
  }

  // 2. The build, once processed.
  let build;
  for (let i = 0; i < 60; i++) {
    build = (await api("GET", `/v1/builds?filter[app]=${app.id}&filter[version]=${BUILD}&filter[preReleaseVersion.version]=${VERSION}&limit=1`)).data[0];
    const s = build?.attributes.processingState;
    if (s === "VALID") break;
    if (s === "INVALID" || s === "FAILED") throw new Error(`build ${BUILD} is ${s}`);
    console.log(`  build ${BUILD}: ${s ?? "not found yet"}; waiting`);
    await sleep(30000);
  }
  if (build?.attributes.processingState !== "VALID") throw new Error(`build ${BUILD} not ready`);
  if (build.attributes.usesNonExemptEncryption == null) {
    // Info.plist says ITSAppUsesNonExemptEncryption = false.
    await api("PATCH", `/v1/builds/${build.id}`, { data: { type: "builds", id: build.id, attributes: { usesNonExemptEncryption: false } } });
  }
  await api("PATCH", `/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: "builds", id: build.id } });
  console.log(`Attached build ${BUILD}`);

  // 3. «What's New».
  const locs = (await api("GET", `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=50`)).data;
  for (const loc of locs) {
    const file = `ios/fastlane/metadata/${loc.attributes.locale}/release_notes.txt`;
    const fallback = "ios/fastlane/metadata/ar-SA/release_notes.txt";
    // The App Store refuses emoji in «What's New» (Google Play takes them).
    const notes = readFileSync(existsSync(file) ? file : fallback, "utf8")
      .replace(/\p{Extended_Pictographic}|\uFE0F/gu, "")
      .replace(/[ \t]+$/gm, "")
      .trim();
    await api("PATCH", `/v1/appStoreVersionLocalizations/${loc.id}`, { data: { type: "appStoreVersionLocalizations", id: loc.id, attributes: { whatsNew: notes } } });
    console.log(`  What's New (${loc.attributes.locale}): ${notes}`);
  }

  // 4. Review, if asked.
  if (!SUBMIT) {
    console.log(`Ready: open App Store Connect › Athar › ${VERSION} and press «Add for Review».`);
    return;
  }
  const open = (await api("GET", `/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&limit=10`)).data
    .find((s) => s.attributes.state === "READY_FOR_REVIEW");
  const submission = open ?? (await api("POST", "/v1/reviewSubmissions", {
    data: { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: { data: { type: "apps", id: app.id } } } },
  })).data;
  try {
    await api("POST", "/v1/reviewSubmissionItems", {
      data: { type: "reviewSubmissionItems", relationships: {
        reviewSubmission: { data: { type: "reviewSubmissions", id: submission.id } },
        appStoreVersion: { data: { type: "appStoreVersions", id: version.id } },
      } },
    });
  } catch (e) {
    if (!/already|DUPLICATE|409/i.test(String(e))) throw e;
  }
  await api("PATCH", `/v1/reviewSubmissions/${submission.id}`, { data: { type: "reviewSubmissions", id: submission.id, attributes: { submitted: true } } });
  console.log(`Submitted ${VERSION} (${BUILD}) for review.`);
}

main().catch((e) => {
  console.error(`::error::${e.message}`);
  process.exit(1);
});
