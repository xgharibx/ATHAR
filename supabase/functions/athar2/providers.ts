/**
 * One turn with a model, the same way for three companies: what it wants done,
 * its words, its cost, and when its first words came.
 *
 * Nothing is kept on the companies' side (store: false), and no model is ever
 * swapped for another in silence.
 */
import type { Company, Model, Usage } from "./models.ts";
import type { Picture } from "./picture.ts";

export type Tool = { name: string; description: string; schema: Record<string, unknown> };
export type Call = { id: string; name: string; input: Record<string, unknown> | null };
export type Entry =
  | { role: "user"; text: string; picture?: Picture }
  /** An answer from earlier in the talk, as plain words. */
  | { role: "said"; text: string }
  | { role: "model"; raw: unknown[] }
  | { role: "results"; results: Array<{ id: string; name: string; output: string; error?: boolean }> };
export type Ask = { system: string; tools?: Tool[]; history: Entry[]; most?: number; signal?: AbortSignal };
/** Called with each bit of text, or of a tool's input, as it is written. */
export type Heard = (tool: string | null, delta: string, call: string) => void;
export type Turned = { raw: unknown[]; text: string; calls: Call[]; stop: "done" | "cut" | "declined"; usage: Usage };
export type Keys = Partial<Record<Company, string>>;
export type Speaker = (model: Model, ask: Ask, heard?: Heard) => Promise<Turned & { first: number | null; ms: number; tries: number }>;

export const COMPANIES: Record<Company, { name: string; key: string; base: string }> = {
  openai: { name: "OpenAI", key: "OPENAI_API_KEY", base: "https://api.openai.com" },
  anthropic: { name: "Anthropic", key: "ANTHROPIC_API_KEY", base: "https://api.anthropic.com" },
  google: { name: "Google", key: "GEMINI_API_KEY", base: "https://generativelanguage.googleapis.com" },
};
export class Refused extends Error {
  readonly status: number;
  readonly wait: number;
  constructor(status: number, message: string, wait = 0) { super(message); this.status = status; this.wait = wait; }
}

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (v && typeof v === "object" ? v as Bag : {});
const list = (v: unknown): Bag[] => (Array.isArray(v) ? v as Bag[] : []);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const parse = (text: string): Record<string, unknown> | null => { try { const v = JSON.parse(text || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; } };

async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<Bag> {
  const reader = body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += value;
    if (done) buffer += "\n\n";
    let m: RegExpExecArray | null;
    while ((m = /\r?\n\r?\n/.exec(buffer))) {
      const block = buffer.slice(0, m.index);
      buffer = buffer.slice(m.index + m[0].length);
      const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
      if (data && data !== "[DONE]") yield JSON.parse(data) as Bag;
    }
    if (done) return;
  }
}

type Way = { keys: Keys; base?: Partial<Record<Company, string>>; fetcher: typeof fetch };
async function post(way: Way, company: Company, path: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal) {
  const res = await way.fetcher((way.base?.[company] ?? COMPANIES[company].base) + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal });
  if (res.ok && res.body) return res.body as ReadableStream<Uint8Array>;
  const said = await res.text().catch(() => "");
  const inner = bag(parse(said)?.error);
  throw new Refused(res.status, `${COMPANIES[company].name} answered ${res.status}: ${String(inner.message ?? said).slice(0, 300)}`, Number(res.headers.get("retry-after")) || 0);
}

const SPEAK: Record<Company, (way: Way, model: Model, ask: Ask, heard: Heard) => Promise<Turned>> = {
  /** OpenAI, Responses API. The model's own items, its sealed reasoning included, go back as they came. */
  async openai(way, model, { system, tools = [], history, most = 4_000, signal }, heard) {
    const input = history.flatMap((h): unknown[] => (h.role === "user" ? [{ role: "user", content: h.picture ? [{ type: "input_text", text: h.text }, { type: "input_image", image_url: `data:${h.picture.type};base64,${h.picture.data}`, detail: "high" }] : h.text }] : h.role === "said" ? [{ role: "assistant", content: h.text }] : h.role === "model" ? h.raw : h.results.map((r) => ({ type: "function_call_output", call_id: r.id, output: r.output }))));
    const body = {
      model: model.id, instructions: system, input, reasoning: { effort: model.effort }, include: ["reasoning.encrypted_content"], max_output_tokens: most, store: false, stream: true,
      ...(tools.length ? { tools: tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.schema, strict: false })), tool_choice: "auto" } : {}),
    };
    const names = new Map<unknown, string>();
    let end: Bag | null = null, text = "";
    for await (const e of events(await post(way, "openai", "/v1/responses", { authorization: `Bearer ${way.keys.openai ?? ""}` }, body, signal))) {
      const item = bag(e.item);
      if (e.type === "response.output_item.added" && item.type === "function_call") names.set(item.id, String(item.name));
      else if (e.type === "response.function_call_arguments.delta" && e.delta) heard(names.get(e.item_id) ?? "", String(e.delta), String(e.item_id));
      else if (e.type === "response.output_text.delta" && e.delta) { text += String(e.delta); heard(null, String(e.delta), ""); }
      else if (e.type === "response.completed" || e.type === "response.incomplete") end = bag(e.response);
      else if (e.type === "response.failed" || e.type === "error") throw new Refused(500, `OpenAI: ${String(bag(bag(e.response).error).message ?? e.message ?? bag(e.error).message ?? "the answer broke off")}`);
    }
    if (!end) throw new Refused(500, "OpenAI: the answer broke off before its end");
    const out = list(end.output), u = bag(end.usage), known = bag(u.input_tokens_details), cached = num(known.cached_tokens), written = num(known.cache_write_tokens);
    const spoken = out.filter((i) => i.type === "message").flatMap((i) => list(i.content));
    const declined = spoken.some((c) => c.type === "refusal") || bag(end.incomplete_details).reason === "content_filter";
    return {
      raw: out, text: spoken.filter((c) => c.type === "output_text").map((c) => String(c.text)).join("\n") || text,
      calls: out.filter((i) => i.type === "function_call").map((i) => ({ id: String(i.call_id), name: String(i.name), input: parse(String(i.arguments ?? "")) })),
      stop: declined ? "declined" : end.status === "incomplete" ? "cut" : "done",
      usage: { fresh: Math.max(0, num(u.input_tokens) - cached - written), cached, written, out: num(u.output_tokens) },
    };
  },

  /** Anthropic, Messages API. Thinking blocks go back untouched, and the fixed part of every request is cached. */
  async anthropic(way, model, { system, tools = [], history, most = 4_000, signal }, heard) {
    const messages: Array<{ role: string; content: unknown[] }> = [];
    for (const h of history) {
      const role = h.role === "model" || h.role === "said" ? "assistant" : "user";
      const content: unknown[] = h.role === "user" && h.picture ? [{ type: "image", source: { type: "base64", media_type: h.picture.type, data: h.picture.data } }, { type: "text", text: h.text }] : h.role === "user" || h.role === "said" ? [{ type: "text", text: h.text }] : h.role === "model" ? h.raw : h.results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.output, ...(r.error ? { is_error: true } : {}) }));
      const last = messages.at(-1);
      if (last?.role === role) last.content = [...last.content, ...content]; else messages.push({ role, content });
    }
    const body = {
      model: model.id, max_tokens: most, system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], cache_control: { type: "ephemeral" }, messages, output_config: { effort: model.effort }, stream: true,
      ...(tools.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema, eager_input_streaming: true })) } : {}),
    };
    const blocks: Bag[] = [], args = new Map<number, string>();
    let u: Bag = {}, stop: unknown = null, ended = false;
    for await (const e of events(await post(way, "anthropic", "/v1/messages", { "x-api-key": way.keys.anthropic ?? "", "anthropic-version": "2026-10-21" }, body, signal))) {
      const i = num(e.index), d = bag(e.delta);
      if (e.type === "message_start") u = { ...bag(bag(e.message).usage) };
      else if (e.type === "content_block_start") { blocks[i] = { ...bag(e.content_block) }; if (blocks[i]!.type === "tool_use") args.set(i, ""); }
      else if (e.type === "content_block_delta") {
        const b = blocks[i]!;
        if (d.type === "text_delta") { b.text = String(b.text ?? "") + String(d.text); if (d.text) heard(null, String(d.text), ""); }
        else if (d.type === "input_json_delta") { args.set(i, (args.get(i) ?? "") + String(d.partial_json)); if (d.partial_json) heard(String(b.name), String(d.partial_json), String(b.id)); }
        else if (d.type === "thinking_delta") b.thinking = String(b.thinking ?? "") + String(d.thinking);
        else if (d.type === "signature_delta") b.signature = String(b.signature ?? "") + String(d.signature);
      } else if (e.type === "message_delta") { stop = d.stop_reason ?? stop; for (const [k, v] of Object.entries(bag(e.usage))) if (v != null) u[k] = v; }
      else if (e.type === "message_stop") ended = true;
      else if (e.type === "error") throw new Refused(bag(e.error).type === "overloaded_error" ? 529 : 500, `Anthropic: ${String(bag(e.error).message ?? "the answer broke off")}`);
    }
    if (!ended) throw new Refused(500, "Anthropic: the answer broke off before its end");
    const inputs = new Map([...args].map(([i, text]) => [i, parse(text)] as const));
    for (const [i, v] of inputs) blocks[i]!.input = v ?? {};
    return {
      raw: blocks.filter(Boolean), text: blocks.filter((b) => b?.type === "text").map((b) => String(b.text)).join("\n"),
      calls: stop === "tool_use" ? blocks.flatMap((b, i) => (b?.type === "tool_use" ? [{ id: String(b.id), name: String(b.name), input: inputs.get(i) ?? null }] : [])) : [],
      stop: stop === "refusal" ? "declined" : stop === "max_tokens" ? "cut" : "done",
      usage: { fresh: num(u.input_tokens), cached: num(u.cache_read_input_tokens), written: num(u.cache_creation_input_tokens), out: num(u.output_tokens) },
    };
  },

  /** Google, Interactions API. Every step the model made goes back as it came, its thought signatures included. */
  async google(way, model, { system, tools = [], history, most = 4_000, signal }, heard) {
    const input = history.flatMap((h): unknown[] => (h.role === "user" ? [{ type: "user_input", content: [{ type: "text", text: h.text }, ...(h.picture ? [{ type: "image", mime_type: h.picture.type, data: h.picture.data }] : [])] }] : h.role === "said" ? [{ type: "model_output", content: [{ type: "text", text: h.text }] }] : h.role === "model" ? h.raw : h.results.map((r) => ({ type: "function_result", call_id: r.id, name: r.name, result: [{ type: "text", text: r.output }], ...(r.error ? { is_error: true } : {}) }))));
    const body = {
      model: model.id, system_instruction: system, input, store: false, stream: true,
      generation_config: { thinking_level: model.effort, max_output_tokens: most, ...(tools.length ? { tool_choice: "validated", stream_function_call_arguments: true } : {}) },
      ...(tools.length ? { tools: tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.schema })) } : {}),
    };
    const steps: Bag[] = [], args = new Map<number, string>();
    let end: Bag | null = null;
    for await (const e of events(await post(way, "google", "/v1beta/interactions", { "x-goog-api-key": way.keys.google ?? "" }, body, signal))) {
      const type = e.event_type ?? e.type, i = num(e.index), d = bag(e.delta);
      if (type === "step.start") steps[i] = { ...bag(e.step) };
      else if (type === "step.delta") {
        const s = steps[i] ?? (steps[i] = { type: "model_output" });
        if (d.type === "arguments_delta") { args.set(i, (args.get(i) ?? "") + String(d.arguments ?? "")); if (d.arguments) heard(String(s.name), String(d.arguments), String(s.id)); }
        else if (d.type === "thought_signature") s.signature = d.signature;
        else if (d.type === "thought_summary") s.summary = [...list(s.summary), ...([] as unknown[]).concat(d.content ?? [])];
        else if (d.type === "text" && d.text) {
          const c = (s.content ??= []) as Bag[], last = c.at(-1);
          if (last?.type === "text") last.text = String(last.text) + String(d.text); else c.push({ type: "text", text: d.text });
          heard(null, String(d.text), "");
        }
      } else if (type === "interaction.completed") end = bag(e.interaction);
      else if (type === "error") throw new Refused(500, `Google: ${String(bag(e.error).message ?? "the answer broke off")}`);
    }
    if (!end) throw new Refused(500, "Google: the answer broke off before its end");
    const calls: Call[] = [];
    for (const [i, s] of steps.entries()) if (s?.type === "function_call") { const whole = args.has(i) ? parse(args.get(i)!) : bag(s.arguments); s.arguments = whole ?? {}; calls.push({ id: String(s.id), name: String(s.name), input: whole }); }
    const u = bag(end.usage), cached = num(u.total_cached_tokens), made = steps.filter(Boolean);
    return {
      raw: made, text: made.filter((s) => s.type === "model_output").flatMap((s) => list(s.content)).filter((c) => c.type === "text").map((c) => String(c.text)).join("\n"),
      calls, stop: end.status === "failed" ? "declined" : end.status === "incomplete" ? "cut" : "done",
      usage: { fresh: Math.max(0, num(u.total_input_tokens) - cached), cached, written: 0, out: num(u.total_output_tokens) + num(u.total_thought_tokens) },
    };
  },
};

const rest = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** A way to speak to the models with these keys. A busy company is asked again; a wrong request or a wrong key is not. */
export function speaker(keys: Keys, options: { base?: Way["base"]; fetcher?: typeof fetch; limit?: number; tries?: number; pause?: number } = {}): Speaker {
  const { limit = 90_000, tries = 3, pause = 900 } = options;
  const way: Way = { keys, base: options.base, fetcher: options.fetcher ?? ((...a) => fetch(...a)) };
  return async (model, ask, heard = () => {}) => {
    for (let n = 1; ; n++) {
      let first: number | null = null;
      const began = performance.now();
      const signal = ask.signal ? AbortSignal.any([ask.signal, AbortSignal.timeout(limit)]) : AbortSignal.timeout(limit);
      try {
        const out = await SPEAK[model.company](way, model, { ...ask, signal }, (tool, delta, call) => { first ??= performance.now() - began; heard(tool, delta, call); });
        return { ...out, first, ms: performance.now() - began, tries: n };
      } catch (e) {
        const again = !ask.signal?.aborted && first === null && (!(e instanceof Refused) || [408, 409, 429].includes(e.status) || e.status >= 500);
        if (!again || n >= tries) throw e;
        await rest(Math.max((e instanceof Refused ? e.wait : 0) * 1000, pause * 2 ** (n - 1)));
      }
    }
  };
}
