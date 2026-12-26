// @vitest-environment jsdom
/** A guest who makes an account: «الحفظ والتسميع» goes into it with the rest, when they choose to bring their data (src/lib/accountDataImport.ts). */
import "fake-indexeddb/auto";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAccountStorageOwner, setAccountStorageOwner } from "@/lib/accountStorageScope";
import { copyLocalDataIntoAccount, hasLocalDataToImport } from "@/lib/accountDataImport";
import { hydrateAccountStorageOwner } from "@/store/noorStore";
import { getHeld, getNotes, hold, keepNote } from "@/hifz2/db";
import { keepHifzInStep } from "@/hifz2/inStep";
import * as voice from "@/hifz2/mine/store";
import { DEFAULTS, getSettings, setSettings } from "@/hifz2/settings";
import { adoptHifz2, exportHifz2, travelReady } from "@/hifz2/travel";

describe("a guest", () => {
  beforeEach(async () => {
    localStorage.clear();
    setAccountStorageOwner("local");
    await hydrateAccountStorageOwner("local");
  });
  afterEach(() => setAccountStorageOwner("local"));

  it("brings «الحفظ والتسميع» and the person's own voice along, and leaves the guest's where it is", async () => {
    const owner: `user:${string}` = `user:hifz-import-${crypto.randomUUID()}`;
    expect(await hasLocalDataToImport()).toBe(false);
    // A choice alone is no reason to ask.
    setSettings({ ...DEFAULTS, level: "gentle", way: "silent" });
    expect(await hasLocalDataToImport()).toBe(false);
    await hold([10, 11], "told", 5);
    await keepNote("2:58|7:161", "ادخلوا");
    expect(await hasLocalDataToImport()).toBe(true);
    const take = { page: 604, from: 1, to: 9, at: 77, frames: 10, size: 3, word: new Int32Array([1]), start: new Int32Array([0]), dear: [], clear: 20, helps: 0, vague: [], shape: new Uint8Array(4) };
    const sound = { kind: "test", bytes: new Uint8Array([1, 2, 3]) };
    await voice.change([{ take, sound: sound as never }], []);

    for (let twice = 0; twice < 2; twice++) await copyLocalDataIntoAccount(owner);
    expect(getAccountStorageOwner()).toBe(owner);
    expect((await getHeld()).map((h) => h.id)).toEqual([10, 11]);
    expect((await getNotes()).get("2:58|7:161")).toBe("ادخلوا");
    expect(getSettings()).toMatchObject({ level: "gentle", way: "silent" });
    const takes = await voice.getTakes();
    expect(takes.map((t) => [t.page, t.at])).toEqual([[604, 77]]);
    expect(Array.from((await voice.getSound(takes[0]!.id) as unknown as typeof sound).bytes)).toEqual([1, 2, 3]);
    // What is learned in the account is not the guest's.
    await hold([12], "told", 6);
    await hydrateAccountStorageOwner("local");
    expect((await getHeld()).map((h) => h.id)).toEqual([10, 11]);
    expect(await voice.getTakes()).toHaveLength(1);
  });
});

describe("what the pages have read", () => {
  it("is read again when something came from another device, and forgotten when another account takes its place", async () => {
    const client = new QueryClient();
    keepHifzInStep(client);
    const at = (...key: string[]) => client.getQueryState(["hifz2", ...key]);
    for (const key of ["tend", "past", "quran", "ear", "habits"]) client.setQueryData(["hifz2", key], key);
    await hold([3], "told", 5);
    await travelReady();
    const mine = exportHifz2()!;
    await adoptHifz2({ born: mine.born, rows: { ...mine.rows, h4: mine.rows.h3! } });
    expect([at("tend"), at("past"), at("quran"), at("ear"), at("habits")].map((x) => x!.isInvalidated)).toEqual([true, true, false, false, false]);
    setAccountStorageOwner("user:someone-else");
    expect([at("tend"), at("past"), at("habits")]).toEqual([undefined, undefined, undefined]);
    expect(at("quran")!.data).toBe("quran");
    setAccountStorageOwner("local");
  });
});
