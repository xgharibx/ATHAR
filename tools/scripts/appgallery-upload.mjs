#!/usr/bin/env node
/**
 * Send a signed APK of Athar to HUAWEI AppGallery (AppGallery Connect
 * Publishing API), with no dependencies:
 *
 *   1. sign in (a Service Account, or an older API client)
 *   2. find the app's id from its package name (or HUAWEI_APP_ID)
 *   3. ask for an upload address, upload the APK, attach it to the app
 *   4. wait until AppGallery has checked the package
 *   5. set this version's «what's new» (docs/PLAY_WHATS_NEW_<version>.txt)
 *      in the listing's Arabic, or its default language
 *   6. with --submit, send the version for Huawei's review (it is released
 *      when approved); without it, the version waits in AppGallery Connect
 *      as a draft, to be submitted there.
 *
 *   node tools/scripts/appgallery-upload.mjs <app-release.apk> [--submit]
 *
 * Sign-in, either:
 *   HUAWEI_SERVICE_ACCOUNT_JSON   the Service Account's credential file (recommended
 *                                 by Huawei): Users and permissions › API key ›
 *                                 Connect API › Service Account › Create
 *   HUAWEI_CLIENT_ID + HUAWEI_CLIENT_SECRET   an API client (same page, API client tab)
 * Optional: HUAWEI_APP_ID (otherwise looked up from com.athar.adhkar).
 *
 * Reference: developer.huawei.com › AppGallery Connect › References › Connect API
 * (Obtaining a Token, Obtaining the File Upload URL, Uploading a File, Updating
 * App File Information, Querying the Compilation Status of an App Package,
 * Updating App Localization Information, Submitting an App for Release).
 */
import { createHash, sign as rsaSign, constants } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";

const PACKAGE = "com.athar.adhkar";
const API = "https://connect-api.cloud.huawei.com/api";
const SA_TOKEN_AUDIENCE = "https://oauth-login.cloud.huawei.com/oauth2/v3/token";

const args = process.argv.slice(2);
const submit = args.includes("--submit");
const apkPath = args.find((arg) => !arg.startsWith("--"));
if (!apkPath || !existsSync(apkPath)) {
  console.error(`No APK at ${apkPath ?? "(none given)"}`);
  process.exit(2);
}
const serviceAccountRaw = process.env.HUAWEI_SERVICE_ACCOUNT_JSON?.trim();
const clientId = process.env.HUAWEI_CLIENT_ID?.trim();
const clientSecret = process.env.HUAWEI_CLIENT_SECRET?.trim();
if (!serviceAccountRaw && !(clientId && clientSecret)) {
  console.error("Set HUAWEI_SERVICE_ACCOUNT_JSON (a Service Account), or HUAWEI_CLIENT_ID and HUAWEI_CLIENT_SECRET (an API client).");
  process.exit(2);
}

const b64url = (data) => Buffer.from(data).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Service Account: a JWT signed with its key (PS256) is itself the bearer token. */
function serviceAccountJwt(account) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ kid: account.key_id, typ: "JWT", alg: "PS256" }));
  const payload = b64url(JSON.stringify({ aud: SA_TOKEN_AUDIENCE, iss: account.sub_account, iat: now, exp: now + 3600 }));
  const signature = rsaSign("sha256", Buffer.from(`${header}.${payload}`), {
    key: account.private_key,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: 32,
  });
  return `${header}.${payload}.${b64url(signature)}`;
}

/** The headers every Connect API call carries. */
async function signIn() {
  if (serviceAccountRaw) {
    return { authorization: `Bearer ${serviceAccountJwt(JSON.parse(serviceAccountRaw))}` };
  }
  const res = await fetch(`${API}/oauth2/v1/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`Sign-in: ${res.status} ${JSON.stringify(body.ret ?? body)}\n  → Check HUAWEI_CLIENT_ID and HUAWEI_CLIENT_SECRET (AppGallery Connect › Users and permissions › API key › Connect API).`);
  }
  return { client_id: clientId, authorization: `Bearer ${body.access_token}` };
}

let auth;
/** A Connect API call; AppGallery answers 200 with ret.code 0 on success. */
async function call(method, path, { query, body } = {}) {
  const url = new URL(`${API}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value));
  const res = await fetch(url, {
    method,
    headers: { ...auth, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON */
  }
  const code = json?.ret?.code;
  if (!res.ok || (code !== undefined && code !== 0)) {
    const hint = res.status === 401 || res.status === 403
      ? "\n  → Give the Service Account (or API client) the App administrator or Administrator role in AppGallery Connect."
      : "";
    throw new Error(`${method} ${path}: ${res.status} ${json?.ret?.msg ?? text}${hint}`);
  }
  return json;
}

async function appId() {
  if (process.env.HUAWEI_APP_ID?.trim()) return process.env.HUAWEI_APP_ID.trim();
  const { appids = [] } = await call("GET", "/publish/v2/appid-list", { query: { packageName: PACKAGE } });
  const id = appids[0]?.value;
  if (!id) throw new Error(`AppGallery has no app with the package ${PACKAGE} yet: create it in AppGallery Connect › My apps › New app.`);
  return id;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const notesPath = `docs/PLAY_WHATS_NEW_${version}.txt`;
const notes = existsSync(notesPath) ? readFileSync(notesPath, "utf8").trim().slice(0, 500) : "";

try {
  auth = await signIn();
  const id = await appId();
  const apk = readFileSync(apkPath);
  const fileName = `athar-${version}.apk`;
  console.log(`AppGallery app ${id}: uploading ${fileName} (${(apk.length / 1048576).toFixed(1)} MB).`);

  // 3. Upload address (valid ~5 minutes), the upload, and the package on the app.
  const { urlInfo } = await call("GET", "/publish/v2/upload-url/for-obs", {
    query: {
      appId: id,
      fileName,
      contentLength: apk.length,
      sha256: createHash("sha256").update(apk).digest("hex"),
      releaseType: 1,
      // Mandatory for a team registered outside the Chinese mainland; Athar is not offered there.
      chineseMainlandFlag: 0,
    },
  });
  const put = await fetch(urlInfo.url, { method: urlInfo.method ?? "PUT", headers: urlInfo.headers ?? {}, body: apk });
  if (!put.ok) throw new Error(`Upload: ${put.status} ${await put.text()}`);
  const attached = await call("PUT", "/publish/v2/app-file-info", {
    query: { appId: id, releaseType: 1 },
    body: { fileType: 5, files: [{ fileName, fileDestUrl: urlInfo.objectId }] },
  });
  const pkgId = attached.pkgVersion?.[0];
  console.log(`Attached as package ${pkgId ?? "(id not returned)"}.`);

  // 4. AppGallery checks the package before it can be submitted (about two minutes).
  if (pkgId) {
    for (let tries = 0; ; tries++) {
      const { pkgStateList = [] } = await call("GET", "/publish/v2/package/compile/status", { query: { appId: id, pkgIds: pkgId } });
      const state = pkgStateList[0]?.successStatus;
      if (state === 0) break;
      if (state === 2) throw new Error("AppGallery could not use the package (successStatus 2). See AppGallery Connect › the app › Version information.");
      if (tries >= 40) throw new Error("AppGallery is still checking the package after 10 minutes; submit it later in AppGallery Connect.");
      await wait(15_000);
    }
    console.log("AppGallery has checked the package.");
  } else {
    await wait(120_000);
  }

  // 5. «What's new», in the listing's Arabic (or its default language). Never adds a language.
  if (notes) {
    const info = await call("GET", "/publish/v2/app-info", { query: { appId: id } });
    const languages = (info.languages ?? []).map((language) => language.lang).filter(Boolean);
    const lang = languages.find((code) => /^ar\b/i.test(code)) ?? info.appInfo?.defaultLang ?? languages[0];
    if (lang) {
      await call("PUT", "/publish/v2/app-language-info", { query: { appId: id }, body: { lang, newFeatures: notes } });
      console.log(`«What's new» set (${lang}).`);
    }
  }

  // 6. Review, or a draft to submit by hand.
  if (submit) {
    await call("POST", "/publish/v2/app-submit", { query: { appId: id, releaseType: 1 } });
    console.log(`Submitted ${version} for review on AppGallery; it is released when approved.`);
  } else {
    console.log(`${version} is on AppGallery as a draft: submit it in AppGallery Connect › My apps › Athar, or run again with --submit.`);
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
