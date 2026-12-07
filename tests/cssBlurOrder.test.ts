/**
 * The CSS minifier keeps only the LAST of `backdrop-filter` and
 * `-webkit-backdrop-filter` when both are written in one rule. With the
 * prefixed one last, Chrome (and so every Android app's web view) got no blur
 * at all on 40 rules — the tab bar, the top bars, the Quran reader's bars,
 * the glass cards — while the iPhone kept it. The prefixed line goes first.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function cssFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) cssFiles(path, out);
    else if (name.endsWith(".css")) out.push(path);
  }
  return out;
}

describe("blur reaches Android too", () => {
  it("no rule puts -webkit-backdrop-filter after backdrop-filter", () => {
    const offenders: string[] = [];
    for (const file of cssFiles("src")) {
      const css = readFileSync(file, "utf8");
      for (const block of css.split("}")) {
        const body = block.slice(block.lastIndexOf("{") + 1);
        const std = body.search(/(^|[;\s])backdrop-filter\s*:/);
        const prefixed = body.search(/-webkit-backdrop-filter\s*:/);
        if (std >= 0 && prefixed > std) offenders.push(`${file}: ${block.slice(0, block.lastIndexOf("{")).trim().split("\n").pop()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
