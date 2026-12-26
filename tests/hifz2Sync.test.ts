// @vitest-environment jsdom
/**
 * «الحفظ والتسميع» through the app's own sync, from end to end: the real store, the real database, the real sync client,
 * two devices with a storage each, and one server between them. What must hold: nothing is lost, both end up the same, and
 * then they are quiet.
 */
import "fake-indexeddb/auto";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import Dexie from "dexie";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "synthetic-user";
type Row = { kind: string; payload: unknown; updated_at: string; revision: number };
type Write = { kind: string; expected_revision: number | null; payload: unknown };

/** PostgREST and the batch functions, as far as the client asks of them. */
function makeServer() {
  const rows = new Map<string, Row>();
  const log: string[][] = [];
  const answer = <T,>(data: T) => Object.assign(Promise.resolve({ data, error: null }), { setHeader() { return this; } });
  const client = {
    from: () => ({ select: () => ({ eq: () => answer([...rows.values()].map((r) => ({ ...r, payload: structuredClone(r.payload) }))) }) }),
    rpc(name: string, args: { p_writes?: Write[] }) {
      if (name === "athar_sync_ack_batch") return answer({ acknowledged: true });
      const writes = args.p_writes!;
      if (writes.some((w) => (rows.get(w.kind)?.revision ?? null) !== w.expected_revision)) return answer({ status: "conflict" });
      const revisions: Record<string, number> = {};
      for (const w of writes) {
        revisions[w.kind] = (rows.get(w.kind)?.revision ?? 0) + 1;
        rows.set(w.kind, { kind: w.kind, payload: JSON.parse(JSON.stringify(w.payload)) as unknown, updated_at: new Date().toISOString(), revision: revisions[w.kind]! });
      }
      log.push(writes.map((w) => w.kind));
      return answer({ status: "committed", revisions });
    },
  };
  return { rows, log, client };
}

let server = makeServer();
vi.mock("@/lib/authClient", () => ({
  getSupabase: () => Promise.resolve(server.client),
  getSession: () => Promise.resolve({ user: { id: USER }, access_token: "synthetic" }),
  getPersistedAccountStorageOwner: () => `user:${USER}`,
}));

/** A device: its own storage, and its own copy of the app. */
async function device() {
  const storage = new Map<string, string>();
  const local = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, String(v)),
    removeItem: (k: string) => void storage.delete(k),
    clear: () => storage.clear(),
    key: (i: number) => [...storage.keys()][i] ?? null,
    get length() { return storage.size; },
  };
  const base = new IDBFactory();
  const enter = () => {
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("indexedDB", base);
    // What opens a database from now on opens it on this device.
    Dexie.dependencies = { indexedDB: base, IDBKeyRange };
  };
  enter();
  vi.resetModules();
  const [scope, store, sync, db, travel, settings, quran] = await Promise.all([
    import("@/lib/accountStorageScope"), import("@/store/noorStore"), import("@/lib/syncClient"), import("@/hifz2/db"), import("@/hifz2/travel"), import("@/hifz2/settings"), import("@/hifz2/ear/quran"),
  ]);
  await store.hydrateAccountStorageOwner(`user:${USER}`);
  // What is loaded when it is first needed is this device's too.
  await travel.travelReady();
  const q = new quran.QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  return {
    q, db, travel, settings, scope, store: store.useNoorStore,
    do: async <T,>(work: () => Promise<T>): Promise<T> => {
      enter();
      return work();
    },
    /** Until it has nothing more to say, as the app goes on by itself; how often it had to. */
    sync: async (): Promise<number> => {
      enter();
      for (let n = 1; n <= 8; n++) if ((await sync.syncNow()) && !sync.getSyncStatus().pending) return n;
      throw new Error(`it never came to rest: ${JSON.stringify(sync.getSyncStatus())}`);
    },
  };
}
type Device = Awaited<ReturnType<typeof device>>;

const T = Date.UTC(2026, 11, 20, 5);
let [a, b]: Device[] = [];
beforeAll(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
beforeEach(async () => {
  server = makeServer();
  [a, b] = [await device(), await device()];
});
const cloud = () => ((server.rows.get("favorites")?.payload as { hifz2?: { rows: Record<string, string> } } | undefined)?.hifz2?.rows ?? {});
const heldBy = (d: Device) => d.do(async () => (await d.db.getHeld()).map((h) => h.id));
const recite = (d: Device, at: number) => d.do(async () => {
  const { q } = d;
  const alert = { kind: "alert" as const, words: [q.first(2, 58) + 5], reason: 3, sound: 0, heard: 0, there: q.first(7, 161) + 6, fork: true as const, at: 100 };
  await d.db.saveSitting(q, { at, ms: 60_000, way: "front", level: "sheikh", stretches: [[q.first(2, 58), q.after(2, 59)]], words: 30, marks: [alert], caught: [] });
});

describe("one person, two devices", () => {
  it("what is held, a recitation and the plan come over; then both are quiet", async () => {
    await a!.do(() => a!.db.hold([64, 65, 1114], "told", T));
    await a!.do(async () => a!.settings.setSettings({ plan: { minutes: 25, cycle: null, fresh: "none", order: "back" } }));
    await recite(a!, T + 5);
    await a!.sync();
    expect(cloud()).toHaveProperty("h64");
    await b!.sync();
    expect(await heldBy(b!)).toEqual([64, 65, 1114]);
    expect((await b!.do(() => b!.db.getSitting(T + 5)))!.marks).toHaveLength(1);
    expect((await b!.do(() => b!.db.getSpots())).map((x) => x.key)).toEqual(["2:58:6", "7:161:7"]);
    expect(await b!.do(async () => b!.settings.getSettings().plan?.minutes)).toBe(25);
    await a!.sync();
    const said = server.log.length;
    for (const d of [a!, b!, a!, b!]) expect(await d.sync()).toBe(1);
    expect(server.log).toHaveLength(said);
  });

  it("each did something while it was offline: both have all of it", async () => {
    await a!.do(() => a!.db.hold([1, 2, 3], "told", T));
    await a!.sync();
    await b!.sync();
    await recite(a!, T + 5);
    await a!.do(() => a!.db.release([2]));
    await recite(b!, T + 60_000);
    await b!.do(() => b!.db.hold([9], "told", T));
    await b!.do(() => b!.db.keepNote("2:58|7:161", "ادخلوا"));
    await a!.sync();
    await b!.sync();
    await a!.sync();
    await b!.sync();
    for (const d of [a!, b!]) {
      expect(await heldBy(d)).toEqual([1, 3, 9]);
      expect((await d.do(() => d.db.lastSittings(9))).map((r) => r.at)).toEqual([T + 60_000, T + 5]);
      expect((await d.do(() => d.db.getNotes())).size).toBe(1);
    }
    const said = server.log.length;
    for (const d of [a!, b!]) await d.sync();
    expect(server.log).toHaveLength(said);
  });

  it("a setting changed at every page read does not send what is held along", async () => {
    await a!.do(() => a!.db.hold([1, 2, 3], "told", T));
    await a!.sync();
    server.log.length = 0;
    await a!.do(async () => a!.store.getState().setPrefs({ quranFontScale: 1.25 }));
    await a!.sync();
    expect(server.log.flat()).toEqual(["settings"]);
  });

  it("an older version of the app on a third device, which knows nothing of it, takes nothing away for good", async () => {
    await a!.do(() => a!.db.hold([1, 2], "told", T));
    await a!.sync();
    await b!.sync();
    // The old one writes the document without what it does not know.
    const row = server.rows.get("favorites")!;
    const { hifz2: _, ...rest } = row.payload as Record<string, unknown>;
    server.rows.set("favorites", { ...row, payload: rest, revision: row.revision + 1, updated_at: new Date().toISOString() });
    await b!.sync();
    await a!.sync();
    expect(await heldBy(a!)).toEqual([1, 2]);
    expect(await heldBy(b!)).toEqual([1, 2]);
    expect(cloud()).toHaveProperty("h1");
  });

  it("a device whose database was lost gets everything back", async () => {
    await a!.do(() => a!.db.hold([1, 2], "told", T));
    await a!.sync();
    await a!.do(async () => {
      const d = a!.db.database()!;
      await d.transaction("rw", d.held, d.kept, async () => {
        await d.held.clear();
        await d.kept.clear();
      });
    });
    await a!.do(() => a!.db.hold([5], "told", T + 9));
    await a!.sync();
    expect(await heldBy(a!)).toEqual([1, 2, 5]);
    expect(Object.keys(cloud()).sort()).toEqual(["h1", "h2", "h5"]);
  });

  it("the whole Quran held, and every ayah of it recited, goes over in one go", async () => {
    await a!.do(async () => {
      const d = a!.db.database()!;
      await d.held.bulkPut(Array.from({ length: 6236 }, (_, id) => ({ id, since: T, from: "told" as const, read: T + id * 1000, own: { s: 10 + id / 700, d: 4.31, last: T + id * 1000, grade: 4 as const }, join: { s: 9 + id / 900, d: 4.8, last: T + id * 1000, grade: 4 as const } })));
    });
    const started = performance.now();
    await a!.sync();
    await b!.sync();
    expect(await heldBy(b!)).toHaveLength(6236);
    expect(JSON.stringify(server.rows.get("favorites")!.payload).length).toBeLessThan(500_000);
    console.info(`the whole Quran, both ways: ${Math.round(performance.now() - started)} ms, ${Math.round(JSON.stringify(server.rows.get("favorites")!.payload).length / 1000)} KB`);
  }, 30_000);
});
