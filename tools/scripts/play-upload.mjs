#!/usr/bin/env node
/**
 * Upload a signed Android App Bundle to Google Play (a testing track), with
 * no dependencies: a service-account token (RS256 JWT), then the Play
 * Developer API's edit flow: open an edit, upload the bundle, put it on the
 * track with this version's «what's new», commit.
 *
 *   PLAY_SERVICE_ACCOUNT_JSON  the service account key (JSON text)
 *   node tools/scripts/play-upload.mjs <app-release.aab> [track] [status]
 *
 * track:  internal (default), alpha, beta, production
 * status: completed (default) or draft. An app never published yet only
 *         accepts draft releases; that refusal is retried as a draft.
 * Release notes: docs/PLAY_WHATS_NEW_<version>.txt (Arabic, 500 characters at most).
 */
import { createSign } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";

const PACKAGE = "com.athar.adhkar";
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;
const UPLOAD = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE}`;

const [, , bundlePath, track = "internal", status = "completed"] = process.argv;
if (!bundlePath || !existsSync(bundlePath)) {
  console.error(`No bundle at ${bundlePath ?? "(none given)"}`);
  process.exit(2);
}
const raw = process.env.PLAY_SERVICE_ACCOUNT_JSON;
if (!raw) {
  console.error("PLAY_SERVICE_ACCOUNT_JSON is not set.");
  process.exit(2);
}
const account = JSON.parse(raw);

const b64url = (data) => Buffer.from(data).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/androidpublisher",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const jwt = `${header}.${claims}.${b64url(signer.sign(account.private_key))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const body = await res.json();
  if (!res.ok || !body.access_token) throw new Error(`token: ${res.status} ${JSON.stringify(body)}`);
  return body.access_token;
}

async function call(token, url, init = {}) {
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const error = new Error(`${init.method ?? "GET"} ${url.replace(API, "").replace(UPLOAD, "")}: ${res.status} ${body?.error?.message ?? text}`);
    error.status = res.status;
    error.detail = body?.error?.message ?? text;
    throw error;
  }
  return body;
}

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const notesPath = `docs/PLAY_WHATS_NEW_${version}.txt`;
const notes = existsSync(notesPath) ? readFileSync(notesPath, "utf8").trim().slice(0, 500) : "";
const bundle = readFileSync(bundlePath);

async function release(token, releaseStatus) {
  const edit = await call(token, `${API}/edits`, { method: "POST" });
  try {
    const uploaded = await call(token, `${UPLOAD}/edits/${edit.id}/bundles?uploadType=media`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: bundle,
    });
    console.log(`Uploaded version code ${uploaded.versionCode} (${(bundle.length / 1048576).toFixed(1)} MB).`);
    await call(token, `${API}/edits/${edit.id}/tracks/${track}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        track,
        releases: [{
          name: `${version} (${uploaded.versionCode})`,
          versionCodes: [String(uploaded.versionCode)],
          status: releaseStatus,
          ...(notes ? { releaseNotes: [{ language: "ar", text: notes }] } : {}),
        }],
      }),
    });
    await call(token, `${API}/edits/${edit.id}:commit`, { method: "POST" });
    console.log(`Released ${version} on the ${track} track as ${releaseStatus}${notes ? ", with its notes" : ""}.`);
  } catch (error) {
    await call(token, `${API}/edits/${edit.id}`, { method: "DELETE" }).catch(() => undefined);
    throw error;
  }
}

const token = await accessToken();
try {
  await release(token, status);
} catch (error) {
  // An app that has never been published only takes draft releases.
  if (status !== "draft" && /draft/i.test(String(error.detail ?? error.message))) {
    console.log("Play accepts only a draft release for this app now; releasing as a draft.");
    await release(token, "draft");
  } else {
    console.error(error.message);
    process.exit(1);
  }
}
