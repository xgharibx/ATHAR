/**
 * «اسأل أثر», on the server.
 *
 * Settings (Supabase → Edge Functions → Secrets):
 *   OPENAI_API_KEY     the key of the model's company
 *   ATHAR2_OFF         "1" turns it off for everyone within a minute, without a new release
 *   ATHAR2_ONLY        account ids with commas: while it is set, only these may ask; everyone may when it is not
 *   ATHAR2_MODEL       the model that writes (models.ts), "luna" when not set
 *   ATHAR2_READER      the model that checks, "luna" when not set
 *   ATHAR2_EAR         "on" lets the server write down a spoken question, with a model other than Luna (hear.ts); shut when not set
 *   ATHAR2_DATA_URL    where the app's data files are, https://www.athark.org/data when not set
 */
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { Fatwas } from "./fatwas.ts";
import { openaiEars } from "./hear.ts";
import { Library } from "./library.ts";
import { modelNamed } from "./models.ts";
import { Prices } from "./prices.ts";
import { speaker } from "./providers.ts";
import { Addresses, type Env, handle, type Room } from "./server.ts";
import { Shamela } from "./shamela.ts";
import type { Desk } from "./tools.ts";

type Runtime = { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): unknown };
const runtime = (globalThis as unknown as { Deno: Runtime }).Deno;
const setting = (name: string) => runtime.env.get(name)?.trim() || undefined;
const key = (name: string) => setting(name)?.replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "").trim() || undefined;

const DATA = (setting("ATHAR2_DATA_URL") ?? "https://www.athark.org/data").replace(/\/+$/, "");
const read = async (file: string): Promise<Uint8Array> => {
  const res = await fetch(`${DATA}/${file}`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`the library's file ${file} answered ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};
let opened: Promise<Desk> | null = null;
const desk = (): Promise<Desk> => (opened ??= Library.open(read).then((library) => ({ library, shamela: new Shamela(), fatwas: new Fatwas(), prices: new Prices(), today: new Date() })).catch((e) => { opened = null; throw e; }));

const url = setting("SUPABASE_URL"), service = setting("SUPABASE_SERVICE_ROLE_KEY"), anon = setting("SUPABASE_ANON_KEY");
const database = url && service ? createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const only = new Set((setting("ATHAR2_ONLY") ?? "").split(",").map((t) => t.trim()).filter(Boolean));
const openai = key("OPENAI_API_KEY"), luna = modelNamed("luna")!;

const env: Env = {
  off: setting("ATHAR2_OFF") === "1",
  speak: openai ? speaker({ openai }) : null,
  hear: openai && setting("ATHAR2_EAR") === "on" ? openaiEars(openai) : null,
  model: modelNamed(setting("ATHAR2_MODEL") ?? "luna") ?? luna,
  reader: modelNamed(setting("ATHAR2_READER") ?? "luna") ?? luna,
  desk,
  async who(bearer) {
    if (anon && bearer === anon) return null;
    if (!database) throw new Error("no database");
    const { data, error } = await database.auth.getUser(bearer);
    return error || !data.user?.id ? undefined : data.user.id;
  },
  welcome: (id) => !only.size || (id !== null && only.has(id)),
  async reserve(id, micro, counts) {
    if (!database) throw new Error("no database");
    const { data, error } = await database.rpc("athar2_reserve", { p_user_id: id, p_micro_usd: micro, p_counts: counts });
    if (error) throw new Error("the limits could not be read");
    return data as Room;
  },
  async settle(id, reserved, spent) { await database?.rpc("athar2_settle", { p_user_id: id, p_reserved: reserved, p_spent: spent }); },
  addresses: new Addresses(),
  origins: new Set(["https://www.athark.org", "https://athark.org", "capacitor://localhost", "https://localhost"]),
};
runtime.serve((req) => handle(req, env));
