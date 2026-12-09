/**
 * Keep `package.json > released.android` and `released.ios` equal to what
 * Google Play and the App Store are serving.
 *
 * The update prompt has to be about the store, not about git. A release is
 * pushed, reviewed and rolled out over days, so the only number worth telling
 * users about is the one they can actually install — and nobody remembers to
 * update a number by hand, which is exactly how a prompt starts lying.
 *
 * Play does not offer an API for this, but the public listing carries the
 * version in its serialised page data. The App Store answers Apple's public
 * lookup (itunes.apple.com/lookup, by bundle id) with the version it serves.
 * So this reads both, and for each:
 *
 *   - writes it only when it differs and is genuinely newer,
 *   - leaves the existing value alone on ANY doubt — no match, a shape that
 *     changed, a network failure, a number that moved backwards.
 *
 * That asymmetry is the whole design. A stale value costs a late prompt; a
 * wrong value sends people to a listing that has nothing for them, and they
 * stop believing the next one.
 *
 * Usage:  node tools/scripts/sync-store-version.mjs [--write]
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PKG = path.join(ROOT, "package.json");
const LISTING =
  "https://play.google.com/store/apps/details?id=com.athar.adhkar&hl=en";
/** Apple's public lookup; the app is listed in Egypt (its first storefront) and elsewhere. */
const APP_STORE_LOOKUP = "https://itunes.apple.com/lookup?bundleId=com.athar.adhkar&country=eg";

/** `1.2.54` → [1,2,54] */
function parts(v) {
  return String(v ?? "").split(".").map((n) => Number.parseInt(n, 10) || 0);
}

export function isNewer(latest, current) {
  const a = parts(latest);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/**
 * Pull the version out of the listing HTML.
 *
 * Play serialises it as `[[["1.2.54"]]` inside the page's data blob. The page
 * also contains other version-shaped strings, so this deliberately matches the
 * bracket shape rather than the first number that looks like a version.
 */
export function extractPlayVersion(html) {
  const m = String(html ?? "").match(/\[\[\["(\d+\.\d+(?:\.\d+)?)"\]\]/);
  return m ? m[1] : null;
}

/**
 * The version in Apple's lookup answer, only when it is exactly one result for
 * this app and the version looks like ours (`1.2.91`); otherwise null.
 */
export function extractAppStoreVersion(json) {
  const results = json && typeof json === "object" ? json.results : null;
  if (!Array.isArray(results) || results.length !== 1) return null;
  const r = results[0];
  if (!r || r.bundleId !== "com.athar.adhkar") return null;
  const v = typeof r.version === "string" ? r.version.trim() : "";
  return /^\d+\.\d+(?:\.\d+)?$/.test(v) ? v : null;
}

/** One store: write `released[key]` only when `found` is genuinely newer; any doubt leaves it alone. */
function apply(pkg, key, found, store) {
  const current = pkg.released?.[key] ?? null;
  if (!found) {
    console.log(`${store}: no version found; leaving ${current} alone`);
    return false;
  }
  if (found === current) {
    console.log(`${store} is on ${found}; unchanged`);
    return false;
  }
  if (current && !isNewer(found, current)) {
    console.log(`${store} says ${found}, which is not newer than ${current}; leaving it alone`);
    return false;
  }
  console.log(`${store} moved: ${current ?? "(unset)"} -> ${found}`);
  // Written from its numbers only, never the store's own text.
  pkg.released = { ...(pkg.released ?? {}), [key]: parts(found).join(".") };
  return true;
}

async function appStoreVersion() {
  try {
    const res = await fetch(APP_STORE_LOOKUP, { headers: { accept: "application/json" } });
    if (!res.ok) {
      console.log(`app store lookup returned ${res.status}`);
      return null;
    }
    return extractAppStoreVersion(await res.json());
  } catch (e) {
    console.log(`could not reach the app store lookup (${e})`);
    return null;
  }
}

async function playVersion() {
  try {
    const res = await fetch(LISTING, {
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    });
    if (!res.ok) {
      console.log(`play listing returned ${res.status}`);
      return null;
    }
    // The markup changed, or the page came without its data blob: no answer, never a guess.
    return extractPlayVersion(await res.text());
  } catch (e) {
    console.log(`could not reach the play listing (${e})`);
    return null;
  }
}

async function main() {
  const write = process.argv.includes("--write");
  const pkg = JSON.parse(fs.readFileSync(PKG, "utf-8"));
  const [play, appStore] = await Promise.all([playVersion(), appStoreVersion()]);
  const changed = [apply(pkg, "android", play, "play"), apply(pkg, "ios", appStore, "app store")].some(Boolean);
  if (!changed) return;
  if (!write) {
    console.log("dry run; pass --write to apply");
    return;
  }
  fs.writeFileSync(PKG, `${JSON.stringify(pkg, null, 2)}\n`, "utf-8");
  console.log("package.json updated");
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("sync-store-version.mjs")) {
  await main();
}
