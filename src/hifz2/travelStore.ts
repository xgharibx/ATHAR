/** The section's data as lines, and lines as its data: the part of travel.ts that opens the database. */
import Dexie from "dexie";
import { accountScopedDatabaseName, getAccountStorageOwner, type AccountStorageOwner } from "@/lib/accountStorageScope";
import type { Habits } from "./ear/evidence";
import { BOOKS, database, NOTE, type Brought, type Day, type Progress } from "./db";
import type { Sent } from "./letter/letters";
import type { SittingRecord } from "./record";
import { keepNote, onNote, readNote } from "./ring";
import { CHOICES, MOST, pack, packSitting, pickRow, unpack, type Kept, type Travel } from "./rows";
import { DEFAULTS, getSettings, onSettings, readSettings, setSettings, type Settings } from "./settings";
import { moved } from "./travel";

// ——— When something changes ———

type Range = { from?: unknown; to?: unknown };
/** The draft of a sitting is written every few seconds, and does not travel. */
const onlyDraft = (what: unknown): boolean => {
  const r = what as Range | undefined;
  return r?.from === "draft" && r.to === "draft";
};
Dexie.on("storagemutated", (parts) => {
  const mine = `idb://${accountScopedDatabaseName(BOOKS)}/`;
  const changed = Object.entries(parts as Record<string, unknown>).filter(([part]) => part.startsWith(mine));
  if (changed.some(([part, what]) => !part.startsWith(`${mine}kept/`) || !onlyDraft(what))) moved();
});
onSettings(moved);
onNote(moved);

// ——— Reading ———

/** What the person chose, where it is not as it is at first. */
function choices(): Partial<Settings> {
  const s = getSettings();
  return Object.fromEntries(CHOICES.filter((k) => JSON.stringify(s[k]) !== JSON.stringify(DEFAULTS[k])).map((k) => [k, s[k]]));
}

export async function readAll(owner: AccountStorageOwner): Promise<Travel | null> {
  const d = database(owner);
  if (!d) return null;
  const all = await d.transaction("r", [d.held, d.spots, d.forks, d.kept, d.sittings], async () => {
    const [held, spots, forks, kept, sittings] = await Promise.all([d.held.toArray(), d.spots.toArray(), d.forks.toArray(), d.kept.where("key").notEqual("draft").toArray(), d.sittings.orderBy("at").reverse().limit(MOST).toArray()]);
    return { held, spots, forks, sittings, kept: new Map(kept.map((r) => [r.key, r.value])) };
  });
  const one = <T>(key: string): T | null => (all.kept.get(key) as T | undefined) ?? null;
  const here = owner === getAccountStorageOwner();
  const rows = pack({
    held: all.held,
    spots: all.spots,
    forks: all.forks,
    notes: [...all.kept].flatMap(([k, v]): Array<[string, string]> => (k.startsWith(NOTE) ? [[k.slice(NOTE.length), String(v)]] : [])),
    habits: one<Habits>("habits"),
    lessons: one<Progress[]>("lessons") ?? [],
    letters: one<Sent[]>("letters") ?? [],
    brought: one<Brought>("brought"),
    day: one<Day>("day"),
    sittings: all.sittings,
    word: here ? readNote() : null,
    choices: here ? choices() : {},
  } satisfies Kept);
  let born = one<number>("born");
  if (born === null) {
    // Nothing was ever kept here: nothing goes along.
    if (!Object.keys(rows).length) return null;
    born = Date.now();
    await d.kept.put({ key: "born", value: born });
  }
  return { born, rows };
}

// ——— Writing ———

/** `was`: as it stood here when `next` was put together. What has been recited since then is not written over. */
export async function writeAll(owner: AccountStorageOwner, was: Travel | null, next: Travel): Promise<void> {
  const d = database(owner);
  if (!d) return;
  const before = was?.rows ?? {};
  const come = Object.fromEntries(Object.entries(next.rows).filter(([k, v]) => before[k] !== v));
  const gone = Object.keys(before).filter((k) => !(k in next.rows));
  const touched = (letter: string) => gone.some((k) => k[0] === letter) || Object.keys(come).some((k) => k[0] === letter);
  await d.transaction("rw", [d.held, d.spots, d.forks, d.kept, d.sittings], async () => {
    // An ayah recited here in this very moment: what both say of it is put together.
    const ids = Object.keys(come).filter((k) => k[0] === "h").map((k) => Number(k.slice(1)));
    for (const h of await d.held.bulkGet(ids)) {
      const key = h && `h${h.id}`;
      const now = h && pack({ ...unpack({}), held: [h] })[key!]!;
      if (key && now && now !== before[key]) come[key] = pickRow(key, now, come[key]!) ?? come[key]!;
    }
    const k = unpack(come);
    const keys = (letter: string) => gone.filter((x) => x[0] === letter).map((x) => x.slice(1));
    await d.held.bulkPut(k.held);
    await d.held.bulkDelete(keys("h").map(Number));
    await d.spots.bulkPut(k.spots);
    await d.spots.bulkDelete(keys("s"));
    await d.forks.bulkPut(k.forks);
    await d.forks.bulkDelete(keys("f"));
    for (const [fork, note] of k.notes) await d.kept.put({ key: NOTE + fork, value: note });
    await d.kept.bulkDelete(keys("n").map((x) => NOTE + x));

    // A recitation that is here with its marks stays so, though it comes without them; and what it changed is still known.
    const old = new Map((await d.sittings.bulkGet(k.sittings.map((r) => r.at))).flatMap((r) => (r ? [[r.at, r] as const] : [])));
    await d.sittings.bulkPut(
      k.sittings.flatMap((r): SittingRecord[] => {
        const mine = old.get(r.at);
        if (mine && r.light && packSitting(mine, true) === packSitting(r)) return [];
        return [{ ...r, ...(mine?.before ? { before: mine.before } : {}) }];
      }),
    );
    // Those beyond the number that is carried are missing there because they are old, and not because they were taken away.
    const carried = Object.keys(next.rows).filter((x) => x[0] === "r").map((x) => parseInt(x.slice(1), 36));
    const oldest = carried.length >= MOST ? Math.min(...carried) : 0;
    await d.sittings.bulkDelete(keys("r").map((x) => parseInt(x, 36)).filter((x) => x >= oldest));

    const whole = unpack(next.rows);
    const list = async <T>(key: string): Promise<T[]> => ((await d.kept.get(key))?.value as T[] | undefined) ?? [];
    if (touched("a")) await (whole.habits ? d.kept.put({ key: "habits", value: whole.habits }) : d.kept.delete("habits"));
    if (touched("p")) {
      // As they lay here, and what is new by its day.
      const place = new Map((await list<Progress>("lessons")).map((p, i) => [p.span.join(), i]));
      const order = (p: Progress) => place.get(p.span.join()) ?? -1;
      await d.kept.put({ key: "lessons", value: whole.lessons.sort((x, y) => y.day - x.day || order(x) - order(y)) });
    }
    if (touched("l")) {
      const takes = new Map((await list<Sent>("letters")).map((x) => [x.id, x.takes]));
      await d.kept.put({ key: "letters", value: whole.letters.map((x) => ({ ...x, takes: takes.get(x.id) ?? [] })).sort((x, y) => y.id - x.id) });
    }
    if (touched("b")) await (whole.brought ? d.kept.put({ key: "brought", value: whole.brought }) : d.kept.delete("brought"));
    if (touched("d")) await (whole.day ? d.kept.put({ key: "day", value: whole.day }) : d.kept.delete("day"));
    if (next.born !== was?.born) await d.kept.put({ key: "born", value: next.born });
  });
  if (owner !== getAccountStorageOwner()) return;
  const { word, choices: chosen } = unpack(next.rows);
  if (touched("w") && word) keepNote(word);
  if (touched("o")) {
    const back = Object.fromEntries(CHOICES.map((k) => [k, DEFAULTS[k]]));
    setSettings(readSettings(JSON.stringify({ ...getSettings(), ...back, ...chosen })));
  }
}
