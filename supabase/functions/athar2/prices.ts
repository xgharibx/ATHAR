/**
 * Today's price of gold, so that the zakat sum can say whether money reaches
 * the threshold. The world price of gold (gold-api.com, free for apps) turned
 * into the person's currency (exchangerate-api.com's open rates, which ask for
 * a link where they are used). Markets differ from it by a few per cent, so
 * what comes out is always called approximate. Only a currency's name is sent.
 */
export type GramPrice = { price: number; currency: string; day: string };
const OUNCE = 31.1034768;

export class Prices {
  private readonly fetcher: typeof fetch;
  private readonly kept = new Map<string, { at: number; value: Promise<Record<string, unknown>> }>();
  constructor(options: { fetcher?: typeof fetch } = {}) { this.fetcher = options.fetcher ?? ((...a) => fetch(...a)); }

  private read(url: string, keep: number): Promise<Record<string, unknown>> {
    const old = this.kept.get(url);
    if (old && Date.now() - old.at < keep) return old.value;
    const value = this.fetcher(url, { signal: AbortSignal.timeout(4_000) }).then(async (r) => { if (!r.ok) throw new Error(`prices answered ${r.status}`); return await r.json() as Record<string, unknown>; });
    this.kept.set(url, { at: Date.now(), value });
    value.catch(() => this.kept.delete(url));
    return value;
  }

  /** The approximate price today of a gram of 21-carat gold; nothing when it can't be known. */
  async gram21(currency: string): Promise<GramPrice | null> {
    const code = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) return null;
    try {
      const [gold, rates] = await Promise.all([this.read("https://api.gold-api.com/price/XAU", 1_800_000), this.read("https://open.er-api.com/v6/latest/USD", 43_200_000)]);
      const ounce = Number(gold.price), rate = Number((rates.rates as Record<string, number> | undefined)?.[code]);
      // A price far outside anything gold has cost is a fault, not a price.
      if (!(ounce > 500 && ounce < 50_000) || !(rate > 0)) return null;
      return { price: ounce / OUNCE * 0.875 * rate, currency: code, day: String(gold.updatedAt ?? "").slice(0, 10) };
    } catch { return null; }
  }
}
