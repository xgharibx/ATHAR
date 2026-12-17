#!/usr/bin/env node
/**
 * Upload a signed Android App Bundle to Google Play (a testing track), with
 * no dependencies: a token for the service account, then the Play Developer
 * API's edit flow: open an edit, upload the bundle, put it on the track with
 * this version's «what's new», commit.
 *
 * The service account is reached in one of two ways:
 *   - Keyless (recommended, and the only way where the Google Cloud
 *     organisation forbids key files): GitHub's own sign-in token for this
 *     run is exchanged with Google (Workload Identity Federation) for a
 *     short-lived token of the service account. Nothing secret is stored.
 *       PLAY_WIF_PROVIDER     projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>
 *       PLAY_SERVICE_ACCOUNT  the service account's email
 *     (the job needs `permissions: id-token: write`)
 *   - A key file: PLAY_SERVICE_ACCOUNT_JSON, the service account key (JSON text).
 *
 *   node tools/scripts/play-upload.mjs <app-release.aab> [track] [status]
 *   node tools/scripts/play-upload.mjs --images wearScreenshots <folder of .png>
 *
 * track:  internal (default), alpha, beta, production; for the Wear OS app
 *         (android/wear) its own tracks: wear:internal (internal testing),
 *         wear:beta, wear:production. A watch track Play does not have yet is
 *         made through the API (edits.tracks.create, form factor WEAR) when
 *         Play allows it; what Play has is listed either way.
 * status: completed (default) or draft. An app never published yet only
 *         accepts draft releases; that refusal is retried as a draft.
 * Release notes: docs/PLAY_WHATS_NEW_<version>.txt (Arabic, 500 characters at most).
 * --images replaces that kind of picture (e.g. the Wear OS screenshots) in
 * every language of the store listing, in file-name order.
 */
import { createSign } from "node:crypto";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const PACKAGE = "com.athar.adhkar";
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;
const UPLOAD = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE}`;

const imagesMode = process.argv[2] === "--images";
const [, , bundlePath, track = "internal", status = "completed"] = imagesMode ? [] : process.argv;
const [imageType, imagesDir] = imagesMode ? process.argv.slice(3) : [];
if (imagesMode ? !imageType || !imagesDir || !existsSync(imagesDir) : !bundlePath || !existsSync(bundlePath)) {
  console.error(imagesMode ? `No pictures at ${imagesDir ?? "(none given)"}` : `No bundle at ${bundlePath ?? "(none given)"}`);
  process.exit(2);
}
/** The Wear OS app's version codes: the phone's, plus this (android/wear/build.gradle). */
const WEAR_VERSION_OFFSET = 900000;
const isWearTrack = track.startsWith("wear:");
const raw = process.env.PLAY_SERVICE_ACCOUNT_JSON?.trim();
const wifProvider = process.env.PLAY_WIF_PROVIDER?.trim().replace(/^(https:)?\/\/iam\.googleapis\.com\//, "");
const wifAccount = process.env.PLAY_SERVICE_ACCOUNT?.trim();
if (!raw && !(wifProvider && wifAccount)) {
  console.error("Set PLAY_WIF_PROVIDER and PLAY_SERVICE_ACCOUNT (keyless), or PLAY_SERVICE_ACCOUNT_JSON (a key file).");
  process.exit(2);
}
const account = raw ? JSON.parse(raw) : null;
const PLAY_SCOPE = "https://www.googleapis.com/auth/androidpublisher";

const b64url = (data) => Buffer.from(data).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** A token from the service account's key file (a signed JWT). */
async function keyFileToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: account.client_email,
    scope: PLAY_SCOPE,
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

async function json(res, what, hint) {
  const text = await res.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new Error(`${what}: ${res.status} ${body?.error_description ?? body?.error?.message ?? text}${hint ? `\n  → ${hint}` : ""}`);
  return body;
}

/**
 * Keyless: this run's GitHub sign-in token → Google's token exchange (the
 * workload identity pool trusts this repository) → a one-hour token of the
 * service account, for Google Play only.
 */
async function keylessToken() {
  const requestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!requestUrl || !requestToken) throw new Error("No GitHub sign-in token for this run: the job needs `permissions: id-token: write`.");
  const oidc = await json(
    await fetch(`${requestUrl}&audience=${encodeURIComponent(`https://iam.googleapis.com/${wifProvider}`)}`, { headers: { authorization: `bearer ${requestToken}` } }),
    "GitHub sign-in token",
  );
  const federated = await json(
    await fetch("https://sts.googleapis.com/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        audience: `//iam.googleapis.com/${wifProvider}`,
        grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
        requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
        scope: "https://www.googleapis.com/auth/cloud-platform",
        subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
        subjectToken: oidc.value,
      }),
    }),
    "Google token exchange",
    "Check PLAY_WIF_PROVIDER, and that the provider accepts this repository (its attribute condition).",
  );
  const minted = await json(
    await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(wifAccount)}:generateAccessToken`, {
      method: "POST",
      headers: { authorization: `Bearer ${federated.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ scope: [PLAY_SCOPE], lifetime: "3600s" }),
    }),
    "Service account token",
    "Give the pool «Workload Identity User» on the service account, and enable the IAM Service Account Credentials API.",
  );
  return minted.accessToken;
}

const accessToken = () => (account ? keyFileToken() : keylessToken());

async function call(token, url, init = {}) {
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const error = new Error(`${init.method ?? "GET"} ${url.replace(API, "").replace(UPLOAD, "")}: ${res.status} ${body?.error?.message ?? text}`);
    error.status = res.status;
    if (res.status === 401 || res.status === 403) {
      error.message += "\n  → In Play Console › Users and permissions, invite the service account and let it release to testing tracks.";
    }
    error.detail = body?.error?.message ?? text;
    throw error;
  }
  return body;
}

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const notesPath = `docs/PLAY_WHATS_NEW_${version}.txt`;
const notes = existsSync(notesPath) ? readFileSync(notesPath, "utf8").trim().slice(0, 500) : "";
const bundle = imagesMode ? null : readFileSync(bundlePath);

/** This build's version code, for a build Play already has (an internal release being promoted). */
const gradleVersionCode = () => {
  const phone = readFileSync("android/app/build.gradle", "utf8").match(/versionCode\s+(\d+)/)?.[1];
  return phone && isWearTrack ? String(WEAR_VERSION_OFFSET + Number(phone)) : phone;
};

/** Replace one kind of store picture, in every language the listing has. */
async function replaceImages(token) {
  const files = readdirSync(imagesDir).filter((name) => /\.png$/i.test(name)).sort();
  if (!files.length) throw new Error(`No .png in ${imagesDir}`);
  const edit = await call(token, `${API}/edits`, { method: "POST" });
  try {
    const { listings = [] } = await call(token, `${API}/edits/${edit.id}/listings`);
    const languages = listings.map((listing) => listing.language);
    if (!languages.length) throw new Error("The store listing has no language yet.");
    for (const language of languages) {
      await call(token, `${API}/edits/${edit.id}/listings/${language}/${imageType}`, { method: "DELETE" });
      for (const name of files) {
        await call(token, `${UPLOAD}/edits/${edit.id}/listings/${language}/${imageType}?uploadType=media`, {
          method: "POST",
          headers: { "content-type": "image/png" },
          body: readFileSync(join(imagesDir, name)),
        });
      }
      console.log(`${language}: ${files.length} ${imageType}.`);
    }
    await call(token, `${API}/edits/${edit.id}:commit`, { method: "POST" });
  } catch (error) {
    await call(token, `${API}/edits/${edit.id}`, { method: "DELETE" }).catch(() => undefined);
    throw error;
  }
}

/**
 * The watch track to release on, in this edit. Play has the Wear OS app's own
 * tracks once Wear OS is added as a form factor; if the one asked for is not
 * there, a closed testing track for the watch is made (edits.tracks.create,
 * form factor WEAR), which Play allows only once Wear OS is added.
 */
async function wearTrack(token, editId) {
  const { tracks = [] } = await call(token, `${API}/edits/${editId}/tracks`);
  const names = tracks.map((t) => t.track);
  console.log(`Google Play's tracks: ${names.join(", ") || "(none)"}`);
  if (names.includes(track)) return track;
  const closed = names.find((name) => name.startsWith("wear:") && !/production|beta/.test(name));
  if (closed) {
    console.log(`No ${track} track: releasing on ${closed}.`);
    return closed;
  }
  const made = "wear:qa";
  console.log(`No ${track} track: making ${made} (closed testing, Wear OS).`);
  await call(token, `${API}/edits/${editId}/tracks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ track: made, type: "CLOSED_TESTING", formFactor: "WEAR" }),
  });
  return made;
}

async function release(token, releaseStatus, reuse = false) {
  const edit = await call(token, `${API}/edits`, { method: "POST" });
  try {
    let uploaded;
    if (reuse) {
      // The build is already on Play (a version code is used once): release it on this track.
      uploaded = { versionCode: gradleVersionCode() };
      if (!uploaded.versionCode) throw new Error("no versionCode in android/app/build.gradle");
      console.log(`Version code ${uploaded.versionCode} is already on Play: releasing it on the ${track} track.`);
    } else {
      uploaded = await call(token, `${UPLOAD}/edits/${edit.id}/bundles?uploadType=media`, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: bundle,
      });
      console.log(`Uploaded version code ${uploaded.versionCode} (${(bundle.length / 1048576).toFixed(1)} MB).`);
    }
    const onTrack = isWearTrack ? await wearTrack(token, edit.id) : track;
    await call(token, `${API}/edits/${edit.id}/tracks/${onTrack}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        track: onTrack,
        releases: [{
          name: `${version} (${uploaded.versionCode})`,
          versionCodes: [String(uploaded.versionCode)],
          status: releaseStatus,
          ...(notes ? { releaseNotes: [{ language: "ar", text: notes }] } : {}),
        }],
      }),
    });
    const commitUrl = `${API}/edits/${edit.id}:commit`;
    try {
      await call(token, commitUrl, { method: "POST" });
    } catch (error) {
      // After a rejection, Play can require manual review submission in Console.
      // Commit the same edit only when Play specifically requests this flag.
      if (error.status !== 400 || !/changesNotSentForReview(?: to |=)true/i.test(error.detail)) throw error;
      await call(token, `${commitUrl}?changesNotSentForReview=true`, { method: "POST" });
      console.warn(`::warning::Saved ${version} (${uploaded.versionCode}) on ${onTrack}. Submit changes for review in Play Console.`);
      return;
    }
    console.log(`Released ${version} on the ${onTrack} track as ${releaseStatus}${notes ? ", with its notes" : ""}.`);
  } catch (error) {
    await call(token, `${API}/edits/${edit.id}`, { method: "DELETE" }).catch(() => undefined);
    throw error;
  }
}

const token = await accessToken();
if (imagesMode) {
  try {
    await replaceImages(token);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  process.exit(0);
}
/** Play uses a version code once: this build was uploaded already (to internal testing), so it is released, not uploaded again. */
const alreadyOnPlay = (error) => /already been used/i.test(String(error.detail ?? error.message));
try {
  try {
    await release(token, status);
  } catch (error) {
    if (!alreadyOnPlay(error)) throw error;
    await release(token, status, true);
  }
} catch (error) {
  // An app that has never been published only takes draft releases.
  if (status !== "draft" && /draft/i.test(String(error.detail ?? error.message))) {
    console.log("Play accepts only a draft release for this app now; releasing as a draft.");
    await release(token, "draft", alreadyOnPlay(error));
  } else {
    console.error(error.message);
    if (isWearTrack) {
      console.error("  → The Wear OS app needs its own place on Play first: Play Console › Test and release › Advanced settings › Form factors › Add form factor › Wear OS (and accept the Wear OS terms).");
    }
    process.exit(1);
  }
}
