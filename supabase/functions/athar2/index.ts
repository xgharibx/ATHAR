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
import { Addresses, type Env, handle } from "./server.ts";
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
  // One pot for this server and the older one (companion): 250 questions and two dollars a day for everyone, 30 questions a day and 5 a
  // minute for each account (supabase/migrations/*companion*). There a cost is given as bytes and 1,024 more, and 3 for each token.
  async reserve(id, micro) {
    if (!database) throw new Error("no database");
    const size = { p_request_bytes: Math.max(0, Math.round(micro) - 1_027), p_max_output_tokens: 1 };
    const { data, error } = id === null ? await database.rpc("reserve_companion_anonymous_request", size) : await database.rpc("reserve_companion_request", { p_user_id: id, ...size });
    if (error) throw new Error("the limits could not be read");
    return data === true ? "ok" : "full";
  },
  addresses: new Addresses(),
  origins: new Set(["https://www.athark.org", "https://athark.org", "capacitor://localhost", "https://localhost"]),
};
// The library begins to open with the first knock, while it is still being seen who asks.
runtime.serve((req) => { void desk().catch(() => undefined); return handle(req, env); });
