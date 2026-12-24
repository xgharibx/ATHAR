/** The models Athar can think with, and what they cost: dollars for a million tokens, from each company's page on 23 December 2026. */
export type Company = "openai" | "anthropic" | "google";
export type Price = { in: number; cached: number; out: number; write?: number };
export type Model = { as: string; name: string; id: string; company: Company; effort: "low" | "medium" | "high"; price: Price };
export type Usage = { fresh: number; cached: number; written: number; out: number };

export const MODELS: Model[] = [
  { as: "luna", name: "GPT-6 Luna", id: "gpt-6-luna", company: "openai", effort: "low", price: { in: 0.1, cached: 0.01, write: 0.125, out: 0.5 } },
  { as: "terra", name: "GPT-6.1 Terra", id: "gpt-6.1-terra", company: "openai", effort: "low", price: { in: 1, cached: 0.05, out: 5 } },
  { as: "sol", name: "GPT-6.2 Sol", id: "gpt-6.2-sol", company: "openai", effort: "low", price: { in: 2, cached: 0.1, out: 10 } },
  { as: "haiku", name: "Claude Haiku 5.5", id: "claude-haiku-5-5", company: "anthropic", effort: "low", price: { in: 0.1, cached: 0.01, write: 0.125, out: 0.5 } },
  { as: "sonnet", name: "Claude Sonnet 5.6", id: "claude-sonnet-5-6", company: "anthropic", effort: "low", price: { in: 2, cached: 0.1, write: 2.5, out: 10 } },
  { as: "flash", name: "Gemini 3.8 Flash", id: "gemini-3.8-flash", company: "google", effort: "low", price: { in: 1.5, cached: 0.15, out: 7.5 } },
  { as: "hydrogen", name: "Gemini 4 Hydrogen", id: "gemini-4-hydrogen", company: "google", effort: "low", price: { in: 1.5, cached: 0.075, out: 7.5 } },
];
export const modelNamed = (as: string): Model | undefined => MODELS.find((m) => m.as === as);
export const nothing = (): Usage => ({ fresh: 0, cached: 0, written: 0, out: 0 });
export const add = (a: Usage, b: Usage): Usage => ({ fresh: a.fresh + b.fresh, cached: a.cached + b.cached, written: a.written + b.written, out: a.out + b.out });
/** What some tokens cost, in dollars. Thinking counts as output, as all three companies bill it. */
export const cost = (model: Pick<Model, "price">, u: Usage): number => (u.fresh * model.price.in + u.cached * model.price.cached + u.written * (model.price.write ?? model.price.in) + u.out * model.price.out) / 1e6;
