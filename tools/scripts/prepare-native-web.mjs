#!/usr/bin/env node
/**
 * Fits the built web app (dist) to a phone app, after `npm run build` and
 * before `npx cap sync <platform>`:
 *
 *   node tools/scripts/prepare-native-web.mjs ios|android [dist]
 *
 * Both apps:
 *   - Leave out what only the website uses: the large install icons of the web
 *     app's manifest and link previews (pwa-512x512.png, maskable-512x512.png).
 * Android:
 *   - Leave out the sounds the app already carries natively (res/raw): the
 *     adhan and the birds. Their preview plays the native copy
 *     (AdhanAlarm.preview, src/lib/reminders.ts).
 * iPhone:
 *   - iOS keeps an app's files uncompressed on the phone (Android keeps them
 *     compressed inside the app), so the data files are stored gzipped
 *     (`<file>.gz`) and listed in data/packed.json. The app unpacks them as it
 *     reads them (src/lib/packedData.ts), so every reader asks for the plain
 *     file as before.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync, constants } from "node:zlib";

const platform = process.argv[2];
const dist = path.resolve(process.argv[3] ?? "dist");
if (platform !== "ios" && platform !== "android") {
  console.error("Usage: node tools/scripts/prepare-native-web.mjs ios|android [dist]");
  process.exit(2);
}
if (!existsSync(path.join(dist, "index.html"))) {
  console.error(`No built app in ${dist}: run "npm run build" first.`);
  process.exit(1);
}

const WEB_ONLY = ["pwa-512x512.png", "maskable-512x512.png"];
const NATIVE_SOUNDS = ["sounds/prayer-alerts/adhan_ahmad_al_nafees.mp3", "sounds/reminders/birds.mp3"];
/** Data worth packing: text formats, from this size up. */
const PACK = /\.(json|txt)$/;
const PACK_MIN_BYTES = 8 * 1024;
export const PACKED_MANIFEST = "data/packed.json";

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
let removed = 0;
/** Reads a file once (null when it is not there): its size and bytes come from that one read. */
const read = (file) => {
  try {
    return readFileSync(file);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
};
const remove = (rel) => {
  const file = path.join(dist, rel);
  const bytes = read(file);
  if (!bytes) return;
  removed += bytes.length;
  rmSync(file, { force: true });
};

for (const rel of WEB_ONLY) remove(rel);
if (platform === "android") for (const rel of NATIVE_SOUNDS) remove(rel);
console.log(`Left out of the ${platform} app: ${mb(removed)} (web-only files${platform === "android" ? " and the sounds it carries natively" : ""}).`);

if (platform === "ios") {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  walk(path.join(dist, "data"));
  let before = 0;
  let after = 0;
  const packed = [];
  for (const file of files) {
    const rel = path.relative(dist, file).split(path.sep).join("/");
    if (rel === PACKED_MANIFEST || !PACK.test(rel)) continue;
    const bytes = read(file);
    const size = bytes?.length ?? 0;
    if (!bytes || size < PACK_MIN_BYTES) continue;
    const gz = gzipSync(bytes, { level: constants.Z_BEST_COMPRESSION });
    if (gz.length >= size * 0.9) continue;
    writeFileSync(`${file}.gz`, gz);
    rmSync(file, { force: true });
    before += size;
    after += gz.length;
    packed.push(rel);
  }
  packed.sort();
  writeFileSync(path.join(dist, PACKED_MANIFEST), JSON.stringify({ files: packed }));
  console.log(`Packed ${packed.length} data files for the iPhone: ${mb(before)} → ${mb(after)} on the phone.`);
}
