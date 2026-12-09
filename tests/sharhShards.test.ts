import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHARH_SHARDS, sharhShardOf, sharhShardPath } from "@/lib/sharhShards";

const dir = "public/data/hadith/sharh";
const read = (n: number) => JSON.parse(readFileSync(`public/${sharhShardPath(n)}`, "utf8")) as Record<string, { id: string; hadeeth: string; explanation: string }>;

describe("bundled hadith explanations in shards", () => {
  it("has exactly SHARH_SHARDS files and no leftover single bundle", () => {
    expect(readdirSync(dir).filter((f) => f.endsWith(".json")).sort()).toEqual(
      Array.from({ length: SHARH_SHARDS }, (_, n) => `${String(n).padStart(2, "0")}.json`),
    );
    expect(existsSync("public/data/hadith/sharh-bundled.json")).toBe(false);
  });

  it("keeps each record in the shard its id names, and every shard small", () => {
    let total = 0;
    for (let n = 0; n < SHARH_SHARDS; n++) {
      expect(statSync(`public/${sharhShardPath(n)}`).size).toBeLessThan(600 * 1024);
      for (const [id, record] of Object.entries(read(n))) {
        expect(sharhShardOf(id), id).toBe(n);
        expect(record.id).toBe(id);
        expect(record.hadeeth && record.explanation, id).toBeTruthy();
        total++;
      }
    }
    expect(total).toBeGreaterThanOrEqual(1631);
  });

  it("uses the same rule as the build script", () => {
    const script = readFileSync("tools/scripts/sharh-shards.mjs", "utf8");
    expect(script).toContain(`SHARH_SHARDS = ${SHARH_SHARDS}`);
    expect(script).toMatch(/Number\(id\) % SHARH_SHARDS/);
    expect(sharhShardOf("abc")).toBeNull();
  });

  it("the home no longer loads every explanation on start", () => {
    const carousel = readFileSync("src/components/ui/DailyCarousel.tsx", "utf8");
    const api = readFileSync("src/lib/hadithSharhAPI.ts", "utf8");
    expect(carousel).not.toMatch(/prewarmSharh/);
    expect(api).not.toMatch(/sharh-bundled/);
    expect(api).toMatch(/loadSharhShard\(shard\)/);
  });
});
