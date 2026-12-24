/**
 * What Athar may ask of the phone: to do something in the app, or to show a
 * record the person keeps there. The server can do neither. It hands an action
 * over, and the phone does it and says so in its own words, with an undo. A
 * record is one line that the person has seen and let go.
 *
 * Nothing here deletes anything for good. The app and the server read this
 * same list, so neither can know an action that the other does not.
 */
import type { Tool } from "./providers.ts";

export const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
export const ADHKAR = ["morning", "evening", "sleep", "waking", "post_prayer", "home", "mosque", "wudu", "food", "istikhara", "ruqyah", "friday", "ramadan", "istighfar", "salawat"] as const;
export const SECTIONS = ["quran", "khatma", "hifz", "tasmee", "tafsir", "listen", "hadith", "duas", "asma", "adhkar", "sebha", "prayer_times", "qibla", "mosques", "qadaa", "wird", "muhasaba", "reminders", "insights", "seerah", "stories", "library", "favorites", "leaderboard", "settings", "data"] as const;

type Field = { about: string } & ({ type: "whole"; from: number; to: number } | { type: "words"; most: number } | { type: "one of"; of: readonly string[] } | { type: "time" } | { type: "day" } | { type: "days" });
const FIELDS = {
  surah: { type: "whole", from: 1, to: 114, about: "1 to 114" },
  ayah: { type: "whole", from: 1, to: 286, about: "Ayah number" },
  page: { type: "whole", from: 1, to: 604, about: "Page of the Madinah mushaf" },
  reciter: { type: "words", most: 60, about: "The reciter's name in Arabic, as the person said it" },
  minutes: { type: "whole", from: 1, to: 300, about: "Minutes" },
  dhikr: { type: "words", most: 200, about: "The words of the dhikr, in Arabic" },
  target: { type: "whole", from: 1, to: 10_000, about: "How many times" },
  prayer: { type: "one of", of: PRAYERS, about: "Which prayer" },
  how: { type: "one of", of: ["in_time", "jamaa", "late"], about: "How it was prayed, if they said so" },
  day: { type: "day", about: "today, yesterday, tomorrow, or YYYY-MM-DD" },
  pages: { type: "whole", from: 1, to: 604, about: "Pages read" },
  in_days: { type: "whole", from: 1, to: 730, about: "Length of the khatma in days" },
  starts: { type: "one of", of: ["today", "tomorrow"], about: "When it begins" },
  count: { type: "whole", from: 1, to: 1_000, about: "How many" },
  item: { type: "words", most: 80, about: "The name of the wird item, as the person said it" },
  group: { type: "one of", of: ADHKAR, about: "Which adhkar" },
  title: { type: "words", most: 80, about: "The reminder's words, in Arabic" },
  time: { type: "time", about: "24-hour time, HH:MM" },
  offset: { type: "whole", from: -180, to: 180, about: "Minutes after the prayer, or before it with a minus" },
  days: { type: "days", about: "Days of a reminder that repeats: daily, or days of the week. Without it, it comes once" },
  wake: { type: "one of", of: ["yes"], about: "yes only when they ask to be woken, or for an alarm: it rings through silent mode until it is stopped" },
  mode: { type: "one of", of: ["night", "day"], about: "The look of the app" },
  size: { type: "one of", of: ["bigger", "smaller"], about: "The size of the text" },
  section: { type: "one of", of: SECTIONS, about: "The page to open. data is where records are deleted" },
  note: { type: "words", most: 160, about: "What to remember, in their own words" },
} satisfies Record<string, Field>;
export type FieldName = keyof typeof FIELDS;

type Action = { needs: FieldName[]; may?: FieldName[]; about: string };
export const ACTIONS = {
  play_surah: { needs: ["surah"], may: ["reciter"], about: "plays a surah" },
  play_radio: { needs: [], about: "plays the Quran radio that the app has. It has no station of Cairo or of any other city: when they asked for one, say so in a say" },
  pause: { needs: [], about: "pauses what is playing" },
  resume: { needs: [], about: "goes on with the last recitation" },
  sleep_timer: { needs: ["minutes"], about: "stops the recitation after some minutes" },
  open_surah: { needs: ["surah"], may: ["ayah"], about: "opens the mushaf" },
  open_page: { needs: ["page"], about: "opens a printed page" },
  continue_reading: { needs: [], about: "opens the mushaf where they stopped" },
  open_tafsir: { needs: ["surah", "ayah"], about: "opens the tafsir of an ayah" },
  bookmark_ayah: { needs: ["surah", "ayah"], about: "puts a mark on an ayah" },
  log_pages: { needs: ["pages"], about: "records pages read in the khatma" },
  set_khatma: { needs: ["in_days"], may: ["starts"], about: "sets the plan of the khatma" },
  finish_wird: { needs: [], about: "records that today's portion of the khatma is read" },
  log_prayer: { needs: ["prayer"], may: ["how", "day"], about: "records a prayer that was prayed" },
  log_qadaa: { needs: ["prayer"], may: ["count"], about: "records missed prayers that were made up" },
  owe_qadaa: { needs: ["prayer"], may: ["count"], about: "adds missed prayers to those still to be made up" },
  log_wird: { needs: ["item"], may: ["count"], about: "records something done of their wird" },
  open_sebha: { needs: [], may: ["dhikr", "target"], about: "opens the counter, on a dhikr" },
  open_adhkar: { needs: ["group"], about: "opens a group of adhkar" },
  add_reminder: { needs: ["title"], may: ["time", "days", "day", "prayer", "offset", "wake"], about: "adds a reminder, at a time or by a prayer's adhan" },
  pause_reminder: { needs: ["title"], about: "turns a reminder off for a while: when they say stop it or pause it" },
  remove_reminder: { needs: ["title"], about: "removes a reminder: when they say cancel, delete or remove it («ألغِ»، «احذف»، «امسح»)" },
  look: { needs: ["mode"], about: "turns the app to night or to day" },
  text_size: { needs: ["size"], about: "makes the text bigger or smaller" },
  open_section: { needs: ["section"], about: "opens another page of the app" },
  remember: { needs: ["note"], about: "keeps something they asked you to remember about them" },
} satisfies Record<string, Action>;
export type ActionName = keyof typeof ACTIONS;
export type Args = Partial<Record<FieldName, string | number | string[]>>;
export type Order = { action: ActionName; args: Args };
export const isAction = (v: unknown): v is ActionName => typeof v === "string" && Object.hasOwn(ACTIONS, v);

/** What can be asked about the person's own days. Each is one line of text, written by the phone. */
export const RECORDS = {
  prayers: "their prayers in the last seven days", khatma: "their reading and the plan of their khatma", wird: "their wird today",
  qadaa: "the missed prayers they still make up", reminders: "their reminders", times: "today's prayer times where they are",
} as const;
export type RecordName = keyof typeof RECORDS;
export const isRecord = (v: unknown): v is RecordName => typeof v === "string" && Object.hasOwn(RECORDS, v);

/** What the phone says it can do, and what the person let go with this question. */
export type Phone = { can: ActionName[]; has: RecordName[]; day: Partial<Record<RecordName, string>>; refused: RecordName[]; notes: string[]; /** The question was spoken: what else it may have been. */ heard?: string[] };
export const NO_PHONE: Phone = { can: [], has: [], day: {}, refused: [], notes: [] };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const plain = (v: unknown, most: number): string => (typeof v === "string" ? v.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, most) : "");

/** One value as its field allows it, or null. */
function value(name: FieldName, v: unknown): string | number | string[] | null {
  const f: Field = FIELDS[name];
  switch (f.type) {
    case "whole": { const n = typeof v === "string" && /^-?\d+$/.test(v) ? Number(v) : v; return typeof n === "number" && Number.isInteger(n) && n >= f.from && n <= f.to ? n : null; }
    case "words": return plain(v, f.most) || null;
    case "one of": return typeof v === "string" && f.of.includes(v) ? v : null;
    case "day": return v === "today" || v === "yesterday" || v === "tomorrow" || (typeof v === "string" && DATE.test(v)) ? v : null;
    case "time": { const m = /^(\d{1,2}):(\d{2})$/.exec(typeof v === "string" ? v.trim() : ""); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null; }
    case "days": { const list = (Array.isArray(v) ? v : [v]).filter((d): d is string => typeof d === "string"); if (!list.length || list.includes("daily")) return ["daily"]; const known = WEEK.filter((d) => list.includes(d)); return known.length === new Set(list).size ? (known.length === 7 ? ["daily"] : [...known]) : null; }
  }
}

/** An action with everything it needs and nothing it does not know, or what is wrong with it in words. */
export function readOrder(v: unknown, can: readonly ActionName[] = Object.keys(ACTIONS) as ActionName[]): Order | string {
  const given = (v ?? {}) as Record<string, unknown>;
  if (!isAction(given.action) || !can.includes(given.action)) return `there is no action called ${String(given.action).slice(0, 40)}`;
  const { needs, may = [] }: Action = ACTIONS[given.action], args: Args = {};
  for (const name of [...needs, ...may]) {
    if (given[name] === undefined || given[name] === null || given[name] === "") { if (needs.includes(name)) return `${given.action} needs ${name} (${FIELDS[name].about})`; continue; }
    const got = value(name, given[name]);
    if (got === null) return `${name} is not right for ${given.action}: ${FIELDS[name].about}`;
    args[name] = got;
  }
  if (given.action === "add_reminder" && !args.time && !args.prayer) return "add_reminder needs a time, or a prayer to go by";
  return { action: given.action, args };
}

const shape = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const schemaOf = (f: Field): Record<string, unknown> => ({
  description: f.about, ...(f.type === "whole" ? { type: "integer" } : f.type === "days" ? { type: "array", items: { type: "string", enum: ["daily", ...WEEK] } } : f.type === "one of" ? { type: "string", enum: f.of } : { type: "string" }),
});
/** The model's two tools for the phone, with only what this phone can do. */
export function phoneTools(phone: Phone): Tool[] {
  const tools: Tool[] = [];
  if (phone.can.length) {
    const used = new Set(phone.can.flatMap((a) => { const { needs, may = [] }: Action = ACTIONS[a]; return [...needs, ...may]; }));
    const list = phone.can.map((a) => { const { needs, may = [], about }: Action = ACTIONS[a], fields = [...needs, ...may.map((m) => `${m}?`)]; return `${a}${fields.length ? `(${fields.join(", ")})` : ""}: ${about}`; });
    tools.push({ name: "do", description: `Does one thing in the app, only when the person asks for it.\n${list.join("\n")}`, schema: shape({ action: { type: "string", enum: phone.can, description: "What to do" }, ...Object.fromEntries((Object.keys(FIELDS) as FieldName[]).filter((f) => used.has(f)).map((f) => [f, schemaOf(FIELDS[f])])) }, ["action"]) });
  }
  if (phone.has.length) tools.push({ name: "my_day", description: `Reads a record the person keeps in the app, only when they ask about it.\n${phone.has.map((r) => `${r}: ${RECORDS[r]}`).join("\n")}`, schema: shape({ what: { type: "string", enum: phone.has, description: "Which record" } }, ["what"]) });
  return tools;
}

const MOST = { line: 900, notes: 12, note: 160, heard: 200 };
/** What the app sent about itself, read again: only known names, and plain short lines. */
export function readPhone(v: unknown): Phone {
  if (!v || typeof v !== "object") return NO_PHONE;
  const p = v as Record<string, unknown>, names = <T>(list: unknown, is: (x: unknown) => x is T): T[] => [...new Set((Array.isArray(list) ? list : []).slice(0, 60).filter(is))];
  const day = Object.fromEntries(Object.entries((p.day ?? {}) as Record<string, unknown>).flatMap(([k, line]) => { const text = plain(line, MOST.line); return isRecord(k) && text ? [[k, text]] : []; })) as Phone["day"];
  return { can: names(p.can, isAction), has: names(p.has, isRecord), day, refused: names(p.refused, isRecord), notes: (Array.isArray(p.notes) ? p.notes : []).map((n) => plain(n, MOST.note)).filter(Boolean).slice(0, MOST.notes), ...(Array.isArray(p.heard) ? { heard: p.heard.map((h) => plain(h, MOST.heard)).filter(Boolean).slice(0, 3) } : {}) };
}
