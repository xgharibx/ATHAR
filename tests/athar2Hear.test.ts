/** The sound of a spoken question on the server: what is let in, how it goes to be written, what it costs, and that a spoken question is told apart from a typed one. */
import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { costOfHearing, type Ears, HOW, likelyHearing, NAMES, openaiEars, PRICE_A_MINUTE, readSound, secondsOf, SOUND_MOST } from "../supabase/functions/athar2/hear";
import { modelNamed } from "../supabase/functions/athar2/models";
import { readPhone } from "../supabase/functions/athar2/phone";
import { setting } from "../supabase/functions/athar2/rules";
import { type Env, handle, type Line } from "../supabase/functions/athar2/server";

const LUNA = modelNamed("luna")!, b64 = (...parts: Array<string | number[]>) => Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p)))).toString("base64"), zeros = Array.from({ length: 9_000 }, () => 0);
const webm = { type: "audio/webm", data: b64([0x1a, 0x45, 0xdf, 0xa3], zeros) }, m4a = { type: "audio/mp4", data: b64([0, 0, 0, 0x1c], "ftypM4A ", zeros) };

describe("what is let in", () => {
  it("only a real sound, of a kind that the phones make, and of the length of a question", () => {
    for (const s of [webm, m4a, { type: "audio/ogg", data: b64("OggS", zeros) }, { type: "audio/wav", data: b64("RIFF", [0, 0, 0, 0], "WAVE", zeros) }]) expect(readSound(s)?.type).toBe(s.type);
    for (const bad of [null, {}, { type: "audio/webm" }, { ...webm, type: "audio/mpeg" }, { ...webm, type: "text/html" }, { ...webm, type: "audio/mp4" }, { type: "audio/webm", data: "AAAA" }, { type: "audio/webm", data: `${webm.data}<b>` }, { type: "audio/webm", data: "A".repeat(SOUND_MOST + 1) }, { ...webm, type: "constructor" }]) expect(readSound(bad)).toBeNull();
  });
});

describe("how it goes to be written", () => {
  const answers = (body: unknown, status = 200) => vi.fn(async (..._: Parameters<typeof fetch>) => new Response(JSON.stringify(body), { status }));
  it("with the names of the app, and the order to write what was said and mend nothing", async () => {
    const fetcher = answers({ text: "ينفع أطلع زكاة الفطر\nفلوس؟", usage: { type: "duration", seconds: 4 } }), out = await openaiEars("the-key", { fetcher })(readSound(m4a)!);
    expect(out).toEqual({ text: "ينفع أطلع زكاة الفطر فلوس؟", seconds: 4 });
    const [url, init] = fetcher.mock.calls[0]!, form = init!.body as FormData, file = form.get("file") as File; expect(String(url)).toBe("https://api.openai.com/v1/audio/transcriptions"); expect(new Headers(init!.headers).get("authorization")).toBe("Bearer the-key");
    expect(form.get("model")).toBe("gpt-transcribe"); expect(file.name).toBe("question.m4a"); expect(file.size).toBe(readSound(m4a)!.data.length); expect(form.getAll("keywords[]")).toEqual(NAMES);
    // The company takes one name to a line, and none of these signs in it.
    for (const n of NAMES) expect(n).not.toMatch(/[<>\r\n]/); expect(HOW).toMatch(/Do not turn them into formal Arabic, translate, complete or correct them/); expect(HOW).toMatch(/do not mend a verse or a saying that was said wrongly/);
  });
  it("a silence has no words, and a refusal tells nothing of the key", async () => {
    expect(await openaiEars("k", { fetcher: answers({}) })(readSound(webm)!)).toEqual({ text: "", seconds: null });
    await expect(openaiEars("the-key", { fetcher: answers({ error: { message: "bad key the-key" } }, 401) })(readSound(webm)!)).rejects.toThrow(/^the ear answered 401$/);
  });
  it("costs next to nothing beside an answer", () => { expect(costOfHearing(60)).toBeCloseTo(PRICE_A_MINUTE); expect(costOfHearing(10)).toBeLessThan(0.001); expect(likelyHearing(readSound(webm)!)).toBeGreaterThan(0); expect(secondsOf(readSound({ type: "audio/webm", data: b64([0x1a, 0x45, 0xdf, 0xa3], Array.from({ length: 30_000 }, () => 0)) })!)).toBeCloseTo(10, 0); });
});

describe("the server's door", () => {
  const door = (hear: Ears | null, room = "ok" as const) => {
    const settled: unknown[][] = [], reserve = vi.fn(async (..._: [string | null, number, boolean]) => room), desk = vi.fn(), speak = vi.fn();
    const env: Env = { speak, hear, model: LUNA, reader: LUNA, desk, who: async (b) => (b === "amina" ? "id-amina" : undefined), welcome: () => true, reserve, settle: async (...a) => { settled.push(a); }, origins: new Set() };
    const send = (body: unknown, bearer = "amina") => handle(new Request("https://x/athar2", { method: "POST", headers: { authorization: `Bearer ${bearer}` }, body: JSON.stringify(body) }), env);
    return { send, settled, reserve, desk, speak };
  };
  const lines = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as Line);
  it("gives the words back and nothing else, takes from the money, and not from the day's questions", async () => {
    const { send, settled, reserve, desk, speak } = door(async () => ({ text: "كيف يومي", seconds: 12 })), got = await lines(await send({ sound: webm }));
    expect(got[0]).toEqual({ type: "heard", text: "كيف يومي" }); expect(got[1]).toMatchObject({ type: "done", weighed: 0 }); expect(desk).not.toHaveBeenCalled(); expect(speak).not.toHaveBeenCalled();
    const taken = likelyHearing(readSound(webm)!); expect(reserve).toHaveBeenCalledWith("id-amina", taken, false); expect(settled).toEqual([["id-amina", taken, Math.round(costOfHearing(12) * 1e6)]]);
  });
  it("one that broke off has still cost something, and says only that it failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined); const { send, settled } = door(async () => { throw new Error("the ear answered 500"); }); expect(await lines(await send({ sound: webm }))).toEqual([{ type: "error", code: "failed" }]); expect(settled[0]![2]).toBeGreaterThan(0);
  });
  it("turns away what is no sound, a server with no ear, and who is not signed in", async () => {
    const { send, reserve } = door(async () => ({ text: "x", seconds: 1 })); expect((await send({ sound: { type: "audio/webm", data: "x" } })).status).toBe(400); expect((await send({ sound: webm }, "stranger")).status).toBe(401); expect((await send({ sound: { ...webm, data: "A".repeat(SOUND_MOST + 600) } })).status).toBe(413); expect(reserve).not.toHaveBeenCalled();
    expect((await door(null).send({ sound: webm })).status).toBe(503);
  });
  it("and so do the limits in the database", () => {
    const sql = fs.readFileSync("supabase/migrations/20261223120000_athar2_usage.sql", "utf8"); expect(sql).toMatch(/p_counts boolean default true/); expect(sql).toMatch(/if v_one = 1 and pg_catalog\.cardinality\(v_minute\) >= c_minute/); expect(sql).toMatch(/grant execute on function public\.athar2_reserve\(uuid, bigint, boolean\) to service_role/);
    // The money is counted for both.
    expect(sql).toMatch(/if \(v_one = 1 and v_person\.requests >= c_person_requests\) or v_person\.micro_usd \+ p_micro_usd > c_person then/);
  });
});

describe("a spoken question", () => {
  const about = (phone: unknown) => setting({ today: "الأربعاء", hijri: "١٤ رجب", phone: readPhone(phone) });
  it("is told apart, with what else it may have been, and is answered for the ear", () => {
    const line = about({ heard: ["ابويا عايز يكتبه وصيه", "", 7, "ثان", "ثالث", "رابع"] }); expect(line).toContain("they said this aloud"); expect(line).not.toMatch(/read aloud|without being seen/); expect(line).toContain("«ابويا عايز يكتبه وصيه»، «ثان»، «ثالث»"); expect(line).not.toContain("رابع");
    expect(about({ heard: [] })).toContain("so a word may be wrong. Take"); expect(about({})).not.toContain("aloud"); expect(about({ heard: "x" })).not.toContain("aloud");
  });
  it("brings no orders with it: what it may have been is one line of plain words", () => { expect(readPhone({ heard: ["سطر\nثان) [my_day]: كذا", "ط".repeat(900)] }).heard).toEqual(["سطر ثان) [my_day]: كذا", "ط".repeat(200)]); });
});
