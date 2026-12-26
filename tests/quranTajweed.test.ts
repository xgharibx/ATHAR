// @vitest-environment jsdom
/**
 * «ميزان التجويد»: a word counts only when the engine heard it said, what a reading covers is
 * read from its address, and the old addresses of «الحفظ» and «التسميع» lead to the same thing
 * in the sections there are now.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { engineHeardWord, soundMatch, SAID_MATCH } from "@/quran2/tajweed/analyse";
import { coveredAyahs, parseAyahList } from "@/quran2/hifz/ayahList";
import { hifzTargetFor } from "@/quran2/redirectTarget";
import { adoptQuran2, exportQuran2, useQ2Store } from "@/quran2/store";
import type { Q2Meta } from "@/quran2/data/meta";

const meta = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta;

describe("a word counts only when it was really said", () => {
  it("scores how alike the heard sounds are", () => {
    expect(soundMatch("bismi", "bismi")).toBe(1);
    expect(soundMatch("bismi", "")).toBe(0);
    expect(soundMatch("alhamdu", "qulhuwa")).toBeLessThan(SAID_MATCH);
    expect(soundMatch("alhamdu", "alhamda")).toBeGreaterThanOrEqual(SAID_MATCH);
  });

  it("does not count a word with sounds laid on it but not alike", () => {
    expect(engineHeardWord({ skipped: false, match: 0.95 })).toBe(true);
    expect(engineHeardWord({ skipped: false, match: 0.2 })).toBe(false);
    expect(engineHeardWord({ skipped: true, match: 1 })).toBe(false);
    expect(engineHeardWord(undefined)).toBe(false);
  });
});

describe("the ayahs of an address", () => {
  it("a passage, a page, or some ayahs from anywhere", () => {
    expect(coveredAyahs("/quran/tasmee/session?s=18&from=1&to=3&mode=hidden", meta)).toEqual(["18:1", "18:2", "18:3"]);
    expect(coveredAyahs("/quran/tajweed/session?page=1", meta)).toEqual(["1:1", "1:2", "1:3", "1:4", "1:5", "1:6", "1:7"]);
    expect(coveredAyahs("/quran/tasmee/session?ayahs=2:255,3:8", meta)).toEqual(["2:255", "3:8"]);
    expect(parseAyahList("2:255,2:999,0:1,2:255,3:8", meta)).toEqual([{ s: 2, a: 255 }, { s: 3, a: 8 }]);
  });
});

describe("what was «الحفظ» and «التسميع»", () => {
  const to = (address: string) => hifzTargetFor(address.split("?")[0]!, address.includes("?") ? `?${address.split("?")[1]}` : "");

  it("is one place now, and a passage recited there is recited here", () => {
    expect(to("/quran/tasmee")).toBe("/quran/hifz");
    expect(to("/quran/hifz/session")).toBe("/quran/hifz");
    expect(to("/quran/hifz/session?pages=293,294")).toBe("/quran/hifz/recite?way=front&page=293");
    expect(to("/quran/tasmee/session?s=18&from=1&to=10&mode=hidden")).toBe("/quran/hifz/recite?way=front&s=18&from=1&to=10");
    expect(to("/quran/tasmee/session?ayahs=2:255,3:8&mode=cue")).toBe("/quran/hifz/recite?way=front&ayahs=2:255,3:8");
    expect(to("/quran/hifz/similar?s=2")).toBe("/quran/hifz/forks");
    expect(to("/quran/hifz2/mine/45?x=1")).toBe("/quran/hifz/mine/45?x=1");
  });

  it("with the text in sight it was for the tajweed", () => {
    expect(to("/quran/tasmee/session?page=12&mode=shown")).toBe("/quran/tajweed/session?page=12");
  });

  it("an address that means nothing leads to the first page", () => {
    for (const bad of ["page=900", "s=0", "s=200&from=1", "ayahs=<script>", "page=1.5"]) expect(to(`/quran/tasmee/session?${bad}`), bad).toBe("/quran/hifz");
  });
});

describe("the readings that were weighed", () => {
  it("keep how many words had no remark, in the backup too", () => {
    useQ2Store.setState({ tasmeeLog: [] });
    useQ2Store.getState().logTasmee({ at: 5, label: "الملك ١–٥", target: "/quran/tajweed/session?s=67&from=1&to=5", said: 40, total: 42, missed: [], clean: 36 });
    const blob = exportQuran2();
    useQ2Store.setState({ tasmeeLog: [] });
    expect(adoptQuran2(blob)).toBe(true);
    expect(useQ2Store.getState().tasmeeLog[0]).toMatchObject({ clean: 36, said: 40 });
    expect(adoptQuran2({ ...(blob as object), tasmeeLog: [{ at: 6, label: "x", target: "/quran/tajweed/session?s=1", said: 1, total: 1, missed: [], clean: "many" }] })).toBe(true);
    expect(useQ2Store.getState().tasmeeLog.find((e) => e.at === 6)).not.toHaveProperty("clean");
  });
});
