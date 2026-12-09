/**
 * The bundled hadith explanations are split into SHARH_SHARDS files by the
 * record's id (tools/scripts/sharh-shards.mjs writes them with the same rule),
 * so one explanation, such as the home's daily hadith, reads about 350 KB
 * instead of all 5.5 MB.
 */
export const SHARH_SHARDS = 16;

export function sharhShardOf(id: string | number): number | null {
  const n = Number(id);
  return Number.isSafeInteger(n) && n >= 0 ? n % SHARH_SHARDS : null;
}

export function sharhShardPath(shard: number): string {
  return `data/hadith/sharh/${String(shard).padStart(2, "0")}.json`;
}
