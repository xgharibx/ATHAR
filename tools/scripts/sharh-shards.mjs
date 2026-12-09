/**
 * The bundled hadith explanations live in SHARH_SHARDS small files
 * (public/data/hadith/sharh/NN.json), chosen by the record's id, so opening
 * one explanation (or the home's daily hadith) reads about 350 KB instead of
 * the whole 5.5 MB. src/lib/sharhShards.ts holds the same rule for the app.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

export const SHARH_SHARDS = 16;
export const SHARH_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../public/data/hadith/sharh");

export const sharhShardOf = (id) => Number(id) % SHARH_SHARDS;
export const sharhShardFile = (n) => `${String(n).padStart(2, "0")}.json`;

/** Every bundled explanation, as one object keyed by id. */
export function readSharhBundle(dir = SHARH_DIR) {
  const bundle = {};
  for (let n = 0; n < SHARH_SHARDS; n++) {
    const file = join(dir, sharhShardFile(n));
    if (existsSync(file)) Object.assign(bundle, JSON.parse(readFileSync(file, "utf8")));
  }
  return bundle;
}

/** Writes the explanations back, each in its shard (ids in ascending order, so diffs stay small). */
export function writeSharhBundle(bundle, dir = SHARH_DIR) {
  mkdirSync(dir, { recursive: true });
  const shards = Array.from({ length: SHARH_SHARDS }, () => ({}));
  for (const id of Object.keys(bundle).sort((a, b) => Number(a) - Number(b))) shards[sharhShardOf(id)][id] = bundle[id];
  shards.forEach((shard, n) => writeFileSync(join(dir, sharhShardFile(n)), JSON.stringify(shard), "utf8"));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === "--split") {
  // One-off: split the old single file into shards.
  const old = join(SHARH_DIR, "..", "sharh-bundled.json");
  writeSharhBundle(JSON.parse(readFileSync(old, "utf8")));
  console.log(`split ${old} into ${SHARH_SHARDS} files`);
}
