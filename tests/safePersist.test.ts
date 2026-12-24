// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BACKUP_SUFFIX,
  DAMAGED_SUFFIX,
  STORE_NAMES,
  keepGoodCopies,
  keepMatchingTypes,
  readSaved,
  repairAllSaves,
  setAsideSave,
  takeRecoveryNotes,
} from "@/lib/safePersist";
import { useNoorStore } from "@/store/noorStore";
import { useQ2Store } from "@/quran2/store";
import { useListenStore } from "@/lib/listen/store";
import { useHadithPrefs } from "@/lib/hadithPrefs";
import { useIjazPrefs } from "@/ijaz/lib/ijazPrefs";

const good = JSON.stringify({ state: { progress: { "morning:0": 3 }, prefs: { theme: "forest" } }, version: 40 });
const src = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

beforeEach(() => {
  localStorage.clear();
  takeRecoveryNotes();
  keepGoodCopies(); // forget saves read by earlier tests
});

describe("damaged saves never stop the app", () => {
  it("a readable save is read as it is, and kept as the last good copy only once the app ran fine", () => {
    localStorage.setItem("s", good);
    expect(readSaved(localStorage, "s")).toBe(good);
    expect(localStorage.getItem("s" + BACKUP_SUFFIX)).toBeNull();
    keepGoodCopies();
    expect(localStorage.getItem("s" + BACKUP_SUFFIX)).toBe(good);
    expect(takeRecoveryNotes()).toEqual([]);
  });

  it("a very large save is not doubled", () => {
    const big = JSON.stringify({ state: { blob: "x".repeat(1_600_000) } });
    localStorage.setItem("s", big);
    readSaved(localStorage, "s");
    keepGoodCopies();
    expect(localStorage.getItem("s" + BACKUP_SUFFIX)).toBeNull();
  });

  it.each([
    ["cut off half way", good.slice(0, 30)],
    ["garbage", "\u0000garbage"],
    ["empty", ""],
    ["null", "null"],
    ["a list", "[1,2]"],
    ["no state", JSON.stringify({ version: 3 })],
    ["state not an object", JSON.stringify({ state: "x", version: 3 })],
  ])("%s: set aside, and the last good copy comes back", (_name, damaged) => {
    localStorage.setItem("s", damaged);
    localStorage.setItem("s" + BACKUP_SUFFIX, good);
    expect(readSaved(localStorage, "s")).toBe(good);
    expect(localStorage.getItem("s")).toBe(good);
    expect(localStorage.getItem("s" + DAMAGED_SUFFIX)).toBe(damaged);
    expect(takeRecoveryNotes()).toEqual([{ store: "s", how: "backup" }]);
  });

  it("without a good copy it starts fresh, and the damaged save stays aside", () => {
    localStorage.setItem("s", "{broken");
    expect(readSaved(localStorage, "s")).toBeNull();
    expect(localStorage.getItem("s")).toBeNull();
    expect(localStorage.getItem("s" + DAMAGED_SUFFIX)).toBe("{broken");
    expect(takeRecoveryNotes()).toEqual([{ store: "s", how: "fresh" }]);
  });

  it("a damaged good copy is never put back", () => {
    localStorage.setItem("s", "{broken");
    localStorage.setItem("s" + BACKUP_SUFFIX, "{also broken");
    expect(readSaved(localStorage, "s")).toBeNull();
  });

  it("a save that loaded but still failed is set aside for the good copy", () => {
    localStorage.setItem("s", JSON.stringify({ state: { a: 2 } }));
    localStorage.setItem("s" + BACKUP_SUFFIX, good);
    setAsideSave(localStorage, "s");
    expect(localStorage.getItem("s")).toBe(good);
    expect(localStorage.getItem("s" + DAMAGED_SUFFIX)).toContain('"a":2');
  });
});

describe("fields of the wrong type take their default", () => {
  const defaults = { list: [] as number[], map: {} as Record<string, number>, n: 0, s: "", on: false, maybe: null as string | null, act: () => 1 };

  it("keeps matching fields, drops the rest, and never replaces an action", () => {
    const out = keepMatchingTypes({ list: { a: 1 }, map: [1], n: "5", s: 3, on: true, maybe: "x", extra: 1, act: "boom" }, defaults, "t");
    expect(out).toEqual({ on: true, maybe: "x", extra: 1 });
    expect(takeRecoveryNotes()).toEqual([{ store: "t", how: "fields", fields: ["list", "map", "n", "s"] }]);
  });

  it("null where a list or number belongs takes the default", () => {
    expect(keepMatchingTypes({ list: null, n: null, maybe: null }, defaults)).toEqual({ maybe: null });
  });

  it("anything that is not an object reads as nothing saved", () => {
    expect(keepMatchingTypes(null, defaults)).toEqual({});
    expect(keepMatchingTypes("x", defaults)).toEqual({});
    expect(keepMatchingTypes([1], defaults)).toEqual({});
  });

  it.each([
    ["noor_store_v1", useNoorStore],
    ["athar_quran2_v1", useQ2Store],
    ["athar_listen_v1", useListenStore],
    ["athar-hadith-prefs", useHadithPrefs],
    ["athar-ijaz-prefs", useIjazPrefs],
  ])("%s: a save of its own defaults keeps every field", (_name, store) => {
    const initial = (store as unknown as { getInitialState: () => object }).getInitialState();
    const saved = JSON.parse(JSON.stringify(initial)) as Record<string, unknown>;
    expect(keepMatchingTypes(saved, initial, "x")).toEqual(saved);
    expect(takeRecoveryNotes()).toEqual([]);
  });
});

describe("the crash screen's repair", () => {
  it("puts back each save's last good copy, for every account, and sets the current one aside", () => {
    localStorage.setItem("noor_store_v1", "{bad");
    localStorage.setItem("noor_store_v1" + BACKUP_SUFFIX, good);
    localStorage.setItem("noor_store_v1::u1", "{bad2");
    localStorage.setItem("noor_store_v1" + BACKUP_SUFFIX + "::u1", good);
    localStorage.setItem("athar_listen_v1", "{bad3");
    localStorage.setItem("unrelated", "keep me");
    expect(repairAllSaves()).toBe(3);
    expect(localStorage.getItem("noor_store_v1")).toBe(good);
    expect(localStorage.getItem("noor_store_v1::u1")).toBe(good);
    expect(localStorage.getItem("noor_store_v1" + DAMAGED_SUFFIX + "::u1")).toBe("{bad2");
    expect(localStorage.getItem("athar_listen_v1")).toBeNull();
    expect(localStorage.getItem("athar_listen_v1" + DAMAGED_SUFFIX)).toBe("{bad3");
    expect(localStorage.getItem("unrelated")).toBe("keep me");
  });
});

describe("guards", () => {
  it("every saved store reads through the safe layer", () => {
    const files = ["src/store/noorStore.ts", "src/quran2/store.ts", "src/lib/listen/store.ts", "src/lib/hadithPrefs.ts", "src/ijaz/lib/ijazPrefs.ts"];
    for (const f of files) expect(src(f), f).toMatch(/safeJSONStorage\(\)|readSaved\(/);
    for (const f of files) expect(src(f), f).toMatch(/safeMerge\(|keepMatchingTypes\(/);
    // No new persisted store without it.
    const stores: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && /\bpersist\(/.test(fs.readFileSync(p, "utf8"))) {
          stores.push(path.relative(process.cwd(), p).replaceAll(path.sep, "/"));
        }
      }
    };
    walk(path.join(process.cwd(), "src"));
    expect(stores.sort()).toEqual([...files].sort());
    expect(STORE_NAMES).toHaveLength(files.length);
  });

  it("the crash screen repairs instead of wiping, and asks before starting fresh", () => {
    const main = src("src/main.tsx");
    expect(main).toContain("repairAllSaves();");
    expect(main).toMatch(/if \(!globalThis\.confirm\([^)]*\)\) return;\s*localStorage\.clear\(\);/);
    expect(main).toContain("if (!appCrashed) keepGoodCopies();");
  });

  it("the native copy follows saves repaired before it started", () => {
    expect(src("src/lib/nativeVault.ts")).toMatch(/for \(const name of STORE_NAMES\)/);
  });
});
