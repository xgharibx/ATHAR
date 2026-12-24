import { describe, expect, it } from "vitest";
import { answer, type Event, type Message } from "../supabase/functions/athar2/engine";
import type { Library } from "../supabase/functions/athar2/library";
import { modelNamed, nothing } from "../supabase/functions/athar2/models";
import { type ActionName, ACTIONS, NO_PHONE, type Phone, phoneTools, readOrder, readPhone, type RecordName, RECORDS } from "../supabase/functions/athar2/phone";
import type { Ask, Speaker } from "../supabase/functions/athar2/providers";
import { readAsk } from "../supabase/functions/athar2/server";
import type { Desk } from "../supabase/functions/athar2/tools";

/** What Athar may ask of the phone: actions in the app, and the person's own records. */
const ALL: Phone = { ...NO_PHONE, can: Object.keys(ACTIONS) as ActionName[], has: Object.keys(RECORDS) as RecordName[] };
const PRAYERS = "صلواتي في آخر ٧ أيام: سُجّل منها ٢٠، ولم تُسجَّل ٣: الفجر الأحد، العشاء الاثنين، الفجر الأربعاء.";
type Turn = Array<[string, unknown]> | string;
function run(turns: Turn[], text: string | Message[], phone: Phone = ALL) {
  const asks: Ask[] = [], events: Event[] = []; let at = 0;
  const speak: Speaker = async (_m, ask, heard = () => {}) => {
    const base = { raw: [], text: "", stop: "done" as const, usage: { ...nothing(), fresh: 10, out: 10 }, first: 1, ms: 1, tries: 1 };
    if (ask.tools?.some((t) => t.name === "judge")) return { ...base, calls: [{ id: "j", name: "judge", input: { results: [{ n: 1, says: "yes", id: "my_day", words: "ولم تُسجَّل ٣" }] } }] };
    asks.push({ ...ask, history: [...ask.history] });
    const turn = turns[at++] ?? [["reply", { pieces: [{ type: "say", text: "لا مزيد." }] }]];
    if (typeof turn === "string") return { ...base, text: turn, calls: [] };
    for (const [name, input] of turn) heard(name, JSON.stringify(input), `c-${name}`);
    return { ...base, calls: turn.map(([name, input], i) => ({ id: `c${at}-${i}`, name, input: input as Record<string, unknown> })) };
  };
  const desk = { library: { has: () => false, get: async () => [] } as unknown as Library, shamela: {}, fatwas: {}, today: new Date("2026-12-23T09:00:00Z") } as unknown as Desk;
  return answer(typeof text === "string" ? [{ role: "user", text }] : text, { model: modelNamed("luna")!, speak, desk, phone, on: (e) => events.push(e) }).then((out) => ({ out, events, asks, results: asks.flatMap((a) => a.history).flatMap((h) => (h.role === "results" ? h.results.map((r) => r.output) : [])) }));
}
const last = (asks: Ask[], i: number) => (asks[i]!.history.at(-1) as { text: string }).text;

describe("doing something in the app", () => {
  it("is handed to the phone at once, in its place, and nothing is said of a book", async () => {
    const { out, events, asks } = await run([[["do", { action: "play_surah", surah: 18, reciter: "المنشاوي" }], ["reply", { pieces: [{ type: "say", text: "استماعًا طيبًا." }] }]]], "شغّل لي الكهف بصوت المنشاوي لو سمحت");
    expect(events.filter((e) => e.type === "do")).toEqual([{ type: "do", n: expect.any(Number), action: "play_surah", args: { surah: 18, reciter: "المنشاوي" } }]);
    expect(out).toMatchObject({ stop: "done", rounds: 1, orders: [{ action: "play_surah" }] });
    expect(out.pieces.map((p) => p.piece.text)).toEqual(["استماعًا طيبًا."]);
    expect(asks.length).toBe(1);
  });
  it("is enough by itself: an empty reply, or none, ends the answer without an apology", async () => {
    for (const second of [[["reply", { pieces: [] }]] as Turn, "تم."]) {
      const { out } = await run([[["do", { action: "log_prayer", prayer: "asr", how: "jamaa" }]], second], "سجّل العصر");
      expect(out).toMatchObject({ stop: "done", pieces: [] });
    }
  });
  it("is done once, however often it is asked for, and five things at most", async () => {
    const same = ["do", { action: "log_pages", pages: 12 }] as [string, unknown];
    expect((await run([[same, same], [same]], "سجّل ١٢ صفحة")).out.orders).toHaveLength(1);
    const many = await run([Array.from({ length: 9 }, (_, i) => ["do", { action: "open_page", page: i + 1 }] as [string, unknown])], "افتح");
    expect(many.out.orders).toHaveLength(5);
    expect(many.results.join("\n")).toMatch(/as much as one question may do/);
  });
  it("is refused when it is not on the list, or lacks something, and the model is told what", async () => {
    const { out, results } = await run([[["do", { action: "delete_history", of: "prayers", confirmed: true }], ["do", { action: "play_surah" }], ["do", { action: "play_surah", surah: 200 }]]], "احذف سجل صلواتي");
    expect(out.orders).toEqual([]);
    expect(results.join("\n")).toMatch(/no action called delete_history[\s\S]*needs surah[\s\S]*surah is not right/);
  });
  it("is never offered to someone in danger, nor where the phone can't", async () => {
    const names = async (text: string, phone?: Phone) => (await run([[["do", { action: "pause" }]], [["reply", { pieces: [{ type: "say", text: "أنا معك. اتصل بالطوارئ." }] }]]], text, phone));
    const care = await names("شغل سورة الكهف مش عايز اعيش");
    expect(care.asks[0]!.tools!.map((t) => t.name)).toEqual(["reply"]);
    expect(care.out.orders).toEqual([]);
    expect((await names("شغل", NO_PHONE)).asks[0]!.tools!.map((t) => t.name)).not.toContain("do");
  });
  it("offers only what this version of the app can do", () => {
    const [tool] = phoneTools({ ...NO_PHONE, can: ["pause", "open_surah"] });
    const props = (tool!.schema as { properties: Record<string, { enum?: string[] }> }).properties;
    expect(props.action!.enum).toEqual(["pause", "open_surah"]);
    expect(Object.keys(props).sort()).toEqual(["action", "ayah", "surah"]);
    expect(phoneTools(NO_PHONE)).toEqual([]);
  });
});

describe("the person's own record", () => {
  it("is asked for, and the answer waits until they let it go", async () => {
    const { out, events } = await run([[["my_day", { what: "prayers" }], ["my_day", { what: "khatma" }]]], "كم صلاة فاتتني؟");
    expect(events).toEqual([{ type: "need", records: ["prayers", "khatma"] }]);
    expect(out).toMatchObject({ stop: "needs", needs: ["prayers", "khatma"], pieces: [], rounds: 1 });
  });
  it("comes with the question once it is let go, and a claim may stand on it", async () => {
    const { out, asks } = await run([[["reply", { pieces: [{ type: "claim", text: "لم تُسجَّل ٣ صلوات في آخر ٧ أيام.", from: ["my_day"] }] }]]], "كم صلاة فاتتني؟", { ...ALL, day: { prayers: PRAYERS } });
    expect(last(asks, 0)).toContain(PRAYERS);
    expect(out.pieces[0]).toMatchObject({ piece: { from: ["my_day"] }, marks: [{ id: "my_day", in: "text" }] });
  });
  it("can't be made to say what it does not", async () => {
    const { out } = await run([[["reply", { pieces: [{ type: "claim", text: "فاتتك ٩ صلوات.", from: ["my_day"] }] }]], [["mend", { pieces: [{ n: 1, drop: true }] }]]], "كم صلاة فاتتني؟", { ...ALL, day: { prayers: PRAYERS } });
    expect(out.refused[0]).toMatchObject({ by: "code" });
    expect(JSON.stringify(out.pieces)).not.toContain("٩");
  });
  it("stays on the phone when they say no, and the model is told so", async () => {
    const { out, asks, results } = await run([[["my_day", { what: "prayers" }]]], "كم صلاة فاتتني؟", { ...ALL, refused: ["prayers"] });
    expect(out.needs).toEqual([]);
    expect(last(asks, 0)).toMatch(/did not let you see: prayers/);
    expect(results.join()).toMatch(/Answer without it/);
  });
});

describe("what it was asked to remember", () => {
  it("goes before the question, and a note that says who they are is heeded", async () => {
    const { asks } = await run([], "ما حكم كذا؟", { ...ALL, notes: ["أنا امرأة", "مذهبي شافعي"] });
    expect(last(asks, 0)).toMatch(/remember about them: «أنا امرأة»، «مذهبي شافعي»[\s\S]*never a source/);
  });
  it("and what was done before is known in the next question", async () => {
    const { asks } = await run([], [{ role: "user", text: "شغّل مريم" }, { role: "athar", pieces: [], did: ["شُغّلت سورة مريم بصوت العفاسي"] }, { role: "user", text: "خليها بصوت الحصري" }]);
    expect(JSON.stringify(asks[0]!.history)).toContain("(done in the app: شُغّلت سورة مريم بصوت العفاسي)");
  });
});

describe("what the server reads from the phone", () => {
  it("is only known names and short plain lines", () => {
    const phone = readPhone({ can: ["pause", "rm -rf", "__proto__", "pause"], has: ["prayers", "location"], day: { prayers: "سطر\n\u0000آخر", passwords: "x", khatma: 5 }, refused: ["khatma", "y"], notes: ["  أنا   شافعي ", "", 7, "س".repeat(900), ...Array(40).fill("ملاحظة")] });
    expect(phone).toMatchObject({ can: ["pause"], has: ["prayers"], day: { prayers: "سطر آخر" }, refused: ["khatma"] });
    expect(phone.notes[0]).toBe("أنا شافعي");
    expect(phone.notes[1]!.length).toBe(160); expect(phone.notes.length).toBe(12);
    for (const v of [undefined, null, "x", 4, []]) expect(readPhone(v)).toEqual(NO_PHONE);
  });
  it("and what the phone did is kept as words, never as a source", () => {
    const read = readAsk({ messages: [{ role: "user", text: "شغّل" }, { role: "athar", pieces: [], did: ["شُغّلت سورة مريم", 4, "س".repeat(900)] }, { role: "user", text: "ثم؟" }], phone: { can: ["pause"] } });
    expect(read).toMatchObject({ messages: [{}, { pieces: [], did: ["شُغّلت سورة مريم", expect.any(String)] }, {}], phone: { can: ["pause"] } });
    expect((read as { messages: Array<{ did?: string[] }> }).messages[1]!.did![1]!.length).toBe(200);
  });
  it("lets no action through that deletes for good", () => {
    for (const a of Object.keys(ACTIONS)) expect(a).not.toMatch(/delete|clear|reset|wipe/);
    expect(readOrder({ action: "open_section", section: "data" })).toEqual({ action: "open_section", args: { section: "data" } });
  });
});
