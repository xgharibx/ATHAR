/**
 * Every sum is done here, never by the AI: zakat, inheritance, plain
 * arithmetic and dates. Each result says which rule it used, and names the
 * ayahs or hadith the rule comes from, so that they can be opened and cited.
 */

const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a < 0n ? -a : a);
/** An exact fraction, as the books of inheritance reckon. */
export class Part {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint | number, d: bigint | number = 1n) {
    const top = BigInt(n), under = BigInt(d), g = gcd(top, under) || 1n;
    this.n = top / g;
    this.d = under / g;
  }
  add(o: Part): Part { return new Part(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o: Part): Part { return new Part(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o: Part): Part { return new Part(this.n * o.n, this.d * o.d); }
  div(o: Part): Part { return new Part(this.n * o.d, this.d * o.n); }
  less(o: Part): boolean { return this.n * o.d < o.n * this.d; }
  get zero(): boolean { return this.n === 0n; }
  get value(): number { return Number(this.n) / Number(this.d); }
  toString(): string { return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`; }
}
const ONE = new Part(1), NONE = new Part(0);
const round = (x: number) => Math.round(x * 100) / 100;

export const HEIRS = ["husband", "wives", "father", "mother", "sons", "daughters", "full_brothers", "full_sisters", "grandmother"] as const;
type Heir = (typeof HEIRS)[number];
export const HEIR_NAMES: Record<Heir, string> = { husband: "الزوج", wives: "الزوجة", father: "الأب", mother: "الأم", sons: "الأبناء", daughters: "البنات", full_brothers: "الإخوة الأشقاء", full_sisters: "الأخوات الشقيقات", grandmother: "الجدة" };
export type Share = { who: Heir; name: string; heads: number; share: string; each: string; amount?: number; amount_each?: number };
export type Sum = { what: string; basis: string[]; note?: string; [more: string]: unknown };

/**
 * Shares of an estate among the closest heirs, as the majority of the schools
 * divide it: with the reduction when shares exceed the whole (awl), the return
 * of what is left (radd) and the two Umari cases.
 */
export function inheritance(given: Record<string, unknown>): Sum & { shares: Share[]; blocked: string[] } {
  const h = Object.fromEntries(HEIRS.map((k) => [k, Math.max(0, Math.floor(Number(given[k] ?? 0) || 0))])) as Record<Heir, number>;
  if (h.husband && h.wives) throw new Error("a husband and a wife cannot both inherit from one person");
  if (h.husband > 1 || h.father > 1 || h.mother > 1 || h.wives > 4) throw new Error("impossible heirs");
  if (!HEIRS.some((k) => h[k])) throw new Error("no heirs were given");
  const child = h.sons + h.daughters > 0, siblings = h.full_brothers + h.full_sisters, siblingsInherit = !h.father && !h.sons;
  const shares = new Map<Heir, Part>(), why: string[] = [];
  const give = (who: Heir, share: Part, reason: string) => { shares.set(who, (shares.get(who) ?? NONE).add(share)); why.push(`${HEIR_NAMES[who]}: ${reason}`); };
  const spouse = h.husband ? new Part(1, child ? 4 : 2) : h.wives ? new Part(1, child ? 8 : 4) : NONE;
  if (h.husband) give("husband", spouse, child ? "الربع لوجود الولد" : "النصف لعدم الولد");
  if (h.wives) give("wives", spouse, child ? "الثمن لوجود الولد" : "الربع لعدم الولد");
  if (h.mother) {
    if (child || siblings >= 2) give("mother", new Part(1, 6), child ? "السدس لوجود الولد" : "السدس لوجود جمع من الإخوة");
    else if (h.father && !spouse.zero) give("mother", ONE.sub(spouse).mul(new Part(1, 3)), "ثلث الباقي بعد نصيب الزوج أو الزوجة (المسألة العمرية)");
    else give("mother", new Part(1, 3), "الثلث لعدم الولد والجمع من الإخوة");
  } else if (h.grandmother) give("grandmother", new Part(1, 6), "السدس لعدم الأم");
  if (h.father && child) give("father", new Part(1, 6), "السدس لوجود الولد");
  if (h.daughters && !h.sons) give("daughters", h.daughters === 1 ? new Part(1, 2) : new Part(2, 3), h.daughters === 1 ? "النصف للبنت الواحدة" : "الثلثان للبنتين فأكثر");
  if (h.full_sisters && !h.full_brothers && siblingsInherit && !h.daughters) give("full_sisters", h.full_sisters === 1 ? new Part(1, 2) : new Part(2, 3), h.full_sisters === 1 ? "النصف للأخت الواحدة" : "الثلثان للأختين فأكثر");
  let total = [...shares.values()].reduce((a, b) => a.add(b), NONE), note = "";
  if (ONE.less(total)) {
    for (const [who, s] of shares) shares.set(who, s.div(total));
    note = `زادت الأنصبة على التركة (${total}) فنقص كلٌّ منها بقدره، وهو العول`;
    total = ONE;
  }
  const rest = ONE.sub(total);
  if (!rest.zero) {
    if (h.sons) {
      const units = new Part(h.sons * 2 + h.daughters);
      give("sons", rest.mul(new Part(h.sons * 2)).div(units), h.daughters ? "الباقي مع البنات، للذكر مثل حظ الأنثيين" : "الباقي تعصيبًا");
      if (h.daughters) give("daughters", rest.mul(new Part(h.daughters)).div(units), "الباقي مع الأبناء، للذكر مثل حظ الأنثيين");
    } else if (h.father) give("father", rest, "الباقي تعصيبًا");
    else if (siblingsInherit && h.full_brothers) {
      const units = new Part(h.full_brothers * 2 + h.full_sisters);
      give("full_brothers", rest.mul(new Part(h.full_brothers * 2)).div(units), h.full_sisters ? "الباقي مع الأخوات، للذكر مثل حظ الأنثيين" : "الباقي تعصيبًا");
      if (h.full_sisters) give("full_sisters", rest.mul(new Part(h.full_sisters)).div(units), "الباقي مع الإخوة، للذكر مثل حظ الأنثيين");
    } else if (siblingsInherit && h.full_sisters && h.daughters) give("full_sisters", rest, "الباقي مع البنات");
    else {
      const back = [...shares].filter(([who]) => who !== "husband" && who !== "wives"), sum = back.reduce((a, [, s]) => a.add(s), NONE);
      if (back.length) { for (const [who, s] of back) shares.set(who, s.add(rest.mul(s).div(sum))); note = "رُدّ الباقي على أصحاب الفروض غير الزوجين"; }
      else note = `بقي ${rest} من التركة لا وارث له فيما ذُكر: يُرجع فيه إلى المحكمة`;
    }
  }
  const estate = Number(given.estate ?? 0) || 0;
  const heads: Record<Heir, number> = { ...h, husband: 1, father: 1, mother: 1 };
  const blocked = (["full_brothers", "full_sisters"] as Heir[]).filter((k) => h[k] && !shares.has(k));
  if (h.grandmother && h.mother) blocked.push("grandmother");
  return {
    what: "inheritance", estate: estate || undefined,
    shares: [...shares].map(([who, s]) => ({ who, name: who === "wives" && h.wives > 1 ? "الزوجات" : who === "sons" && h.sons === 1 ? "الابن" : who === "daughters" && h.daughters === 1 ? "البنت" : who === "full_brothers" && h.full_brothers === 1 ? "الأخ الشقيق" : who === "full_sisters" && h.full_sisters === 1 ? "الأخت الشقيقة" : HEIR_NAMES[who], heads: heads[who], share: String(s), each: String(s.div(new Part(heads[who]))), ...(estate ? { amount: round(estate * s.value), amount_each: round(estate * s.value / heads[who]) } : {}) })),
    blocked: blocked.map((k) => HEIR_NAMES[k]), note: note || undefined, rules: why, basis: ["4:11", "4:12", "4:176"],
    caution: "تُخرج الديون والوصية (في حدود الثلث) أولًا، والقسمة الفعلية مرجعها المحكمة أو دار الإفتاء.",
  };
}

/** The threshold of zakat on money and gold: 85 grams of 21-carat gold. */
export const NISAB_GRAMS = 85;
/** An approximate figure, to three digits: 463,845 is said as 464,000. */
const roughly = (x: number) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 2); return Math.round(x / step) * step; };
/**
 * Zakat on money or trade goods, gold, silver and crops. `gram` is the price of
 * a gram of 21-carat gold when the person gave it; `market` is today's
 * approximate one (prices.ts).
 */
export function zakat(given: { kind?: string; amount?: unknown; debts?: unknown; karat?: unknown; watering?: string; gram?: unknown }, market?: { price: number; currency: string; day: string } | null): Sum {
  const kind = given.kind ?? "money", amount = Math.max(0, Number(given.amount) || 0), debts = Math.max(0, Number(given.debts) || 0), base = Math.max(0, amount - debts), gram = Math.max(0, Number(given.gram) || 0);
  if (kind === "crops") {
    const rate = given.watering === "rain" ? 0.1 : given.watering === "half" ? 0.075 : given.watering === "paid" ? 0.05 : null;
    if (rate === null) throw new Error("say how the crops are watered: rain, paid or half");
    return { what: "zakat", kind, amount, rate_percent: rate * 100, due: round(amount * rate), nisab: "خمسة أوسق، نحو ٦١٢ كيلو من القمح", reaches_nisab: amount >= 612, basis: ["bukhari:1483", "bukhari:1405"] };
  }
  if (kind === "gold") {
    const karat = Number(given.karat) || 21, pure = base * karat / 24;
    return { what: "zakat", kind, grams: base, karat, pure_grams: round(pure), rate_percent: 2.5, due_grams_of_the_same_gold: round(base * 0.025), nisab: `${NISAB_GRAMS} جرامًا من عيار ٢١`, reaches_nisab: pure >= NISAB_GRAMS * 21 / 24, ...(gram ? { due_money: round(base * 0.025 * gram * karat / 21) } : {}), basis: ["dar:20631"] };
  }
  if (kind === "silver") return { what: "zakat", kind, grams: base, rate_percent: 2.5, due_grams: round(base * 0.025), nisab: "مائتا درهم، نحو ٥٩٥ جرامًا", reaches_nisab: base >= 595, basis: ["abudawud:1573", "bukhari:1405"] };
  const nisab = gram ? round(NISAB_GRAMS * gram) : market ? roughly(NISAB_GRAMS * market.price) : null, near = !gram && nisab !== null && Math.abs(base - nisab) < nisab * 0.12;
  // Below the threshold nothing is due, and the sum must not look as if something were.
  const known = nisab !== null && !near, share = round(base * 0.025), ar = (x: number) => x.toLocaleString("ar-EG", { maximumFractionDigits: 2 });
  return {
    // The same in plain words, so that a sentence can stand on it word for word.
    in_words: `${debts ? `يُطرح الدين الحالّ (${ar(debts)}) من المال (${ar(amount)})، فيبقى ${ar(base)}. ` : `المال المحسوب ${ar(base)}. `}${nisab === null ? `تجب الزكاة إذا بلغ المال قيمة ${ar(NISAB_GRAMS)} جرامًا من الذهب عيار ٢١ اليوم، وهي حينئذ ${ar(share)}.` : near ? `وهو قريب من النصاب (نحو ${ar(nisab)})، فسعر الذهب في بلدك هو الذي يحسم. فإن بلغه فالزكاة ${ar(share)}.` : base >= nisab ? `وقد بلغ النصاب (نحو ${ar(nisab)})، فالزكاة الواجبة فيه ${ar(share)} إذا مرّ عليه عام هجري.` : `وهو دون النصاب (نحو ${ar(nisab)})، فلا زكاة واجبة فيه الآن. ولو بلغه لكانت ${ar(share)}.`}`,
    what: "zakat", kind: "money", amount, debts: debts || undefined, counted: base, rate_percent: 2.5, ...(known && base >= nisab ? { due: share } : known ? { due: 0, due_if_it_reached: share } : { due_if_it_reaches: share }),
    nisab: nisab ?? `قيمة ${NISAB_GRAMS} جرامًا من الذهب عيار ٢١ بسعر اليوم`, nisab_rule: `قيمة ${NISAB_GRAMS} جرامًا من الذهب عيار ٢١`,
    ...(gram ? { gram_price: gram } : market ? { gram_price: roughly(market.price), currency: market.currency, price_note: `سعر تقريبي بالذهب العالمي يوم ${market.day}، وقد يختلف سعر السوق في بلدك` } : {}),
    reaches_nisab: nisab === null ? "unknown: say that zakat is due only if the money reaches the price of 85 grams of 21-carat gold today" : near ? "too close to tell: the local price of gold decides" : base >= nisab,
    condition: "أن يمر عليه عام هجري كامل", ...(debts ? { debts_rule: "شرط الزكاة في المال أن يكون خاليًا من الدين، فيُطرح الدين الحالّ أولًا" } : {}), basis: ["dar:17620", ...(debts ? ["dar:17652"] : [])],
  };
}

/** Plain arithmetic: + - * / and brackets, nothing else. */
export function arithmetic(text: string): Sum & { result: number } {
  const s = String(text).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, ".").replace(/[٬,\s]/g, "").replace(/[×✕xX]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-");
  if (!s || s.length > 200 || !/^[\d.+\-*/()]+$/.test(s)) throw new Error("only numbers and + - * / ( ) can be worked out");
  let i = 0;
  const atom = (): number => {
    if (s[i] === "-") { i++; return -atom(); }
    if (s[i] === "(") { i++; const v = sum(); if (s[i++] !== ")") throw new Error("a bracket is missing"); return v; }
    const m = /^\d+(?:\.\d+)?/.exec(s.slice(i));
    if (!m) throw new Error("this sum can't be read");
    i += m[0].length;
    return Number(m[0]);
  };
  const product = (): number => {
    let v = atom();
    while (s[i] === "*" || s[i] === "/") { const by = s[i++] === "*", w = atom(); if (!by && w === 0) throw new Error("division by zero"); v = by ? v * w : v / w; }
    return v;
  };
  const sum = (): number => { let v = product(); while (s[i] === "+" || s[i] === "-") { const plus = s[i++] === "+", w = product(); v = plus ? v + w : v - w; } return v; };
  const value = sum();
  if (i !== s.length) throw new Error("this sum can't be read");
  return { what: "arithmetic", expression: s, result: Math.round(value * 1e6) / 1e6, basis: [] };
}

// ---- dates

const MONTHS = ["المحرم", "صفر", "ربيع الأول", "ربيع الآخر", "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال", "ذو القعدة", "ذو الحجة"];
const DAYS: Record<string, { name: string; month: number; day: number }> = {
  ramadan: { name: "أول رمضان", month: 9, day: 1 }, eid_fitr: { name: "عيد الفطر", month: 10, day: 1 }, arafah: { name: "يوم عرفة", month: 12, day: 9 }, eid_adha: { name: "عيد الأضحى", month: 12, day: 10 },
  hijri_year: { name: "أول السنة الهجرية", month: 1, day: 1 }, ashura: { name: "عاشوراء", month: 1, day: 10 }, white_days: { name: "الأيام البيض", month: 0, day: 13 }, mid_shaban: { name: "نصف شعبان", month: 8, day: 15 },
};
export const DATES = Object.keys(DAYS);
const umalqura = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });
const spoken = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export function hijri(day: Date): { day: number; month: number; year: number; text: string } {
  const p = Object.fromEntries(umalqura.formatToParts(day).map((x) => [x.type, parseInt(x.value)])) as Record<string, number>;
  return { day: p.day!, month: p.month!, year: p.year!, text: `${p.day} ${MONTHS[p.month! - 1]} ${p.year}`.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d))) };
}
/** The next time a day of the Hijri year comes, by the Umm al-Qura calendar. */
export function dates(of: string, today: Date): Sum {
  const now = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (of === "today") return { what: "date", today: spoken.format(now), hijri: hijri(now).text, note: "بتقويم أم القرى، وقد يختلف يومًا بحسب الرؤية", basis: [] };
  const want = DAYS[of];
  if (!want) throw new Error(`dates known here: today, ${DATES.join(", ")}`);
  for (let n = 0; n < 390; n++) {
    const day = new Date(now.getTime() + n * 86_400_000), h = hijri(day);
    if (h.day === want.day && (!want.month || h.month === want.month)) return { what: "date", of: want.name, date: spoken.format(day), hijri: h.text, days_left: n, note: "بالحساب، والعبرة بإعلان الجهة المختصة في بلدك", basis: [] };
  }
  throw new Error("the date was not found");
}

const ar = (x: number): string => x.toLocaleString("ar-EG", { maximumFractionDigits: 1 });
const daysOf = (n: number): string => (n === 1 ? "يوم واحد" : n === 2 ? "يومين" : `${ar(n)} ${n % 100 >= 3 && n % 100 <= 10 ? "أيام" : "يومًا"}`);
/** An amount shared out evenly over days, and over times in each day: the pages of a khatma, prayers to make up, a debt. */
export function share(given: { amount?: unknown; days?: unknown; times?: unknown }): Sum {
  const amount = Math.round(Number(given.amount)), days = Math.round(Number(given.days)), times = Math.max(1, Math.round(Number(given.times) || 1));
  if (!(amount > 0) || !(days > 0) || amount > 1e9 || days > 1e5 || times > 100) throw new Error("give the whole amount in amount, and the days in days");
  const low = Math.floor(amount / days), more = amount - low * days, each = Math.floor(low / times), extra = low - each * times;
  const day = !low ? `واحدة كل ${daysOf(Math.floor(days / amount))} تقريبًا` : more ? `نحو ${ar(amount / days)} في اليوم: ${ar(low)} في ${daysOf(days - more)}، و${ar(low + 1)} في ${daysOf(more)}` : `${ar(low)} في كل يوم`;
  const parts = times < 2 || !low ? "" : each ? ` وعلى ${ar(times)} مرات في اليوم: ${ar(each)} في كل مرة${extra ? `، وتزيد واحدة في ${extra === 1 ? "مرة" : ar(extra)} منها` : ""}${more ? "؛ وفي الأيام التي فيها زيادة تزيد واحدة أخرى" : ""}.` : ` وعلى ${ar(times)} مرات في اليوم: واحدة في ${ar(low)} منها.`;
  return { in_words: `${ar(amount)} على ${daysOf(days)}: ${day}.${parts}`, what: "share", amount, days, ...(times > 1 ? { times } : {}), a_day: Math.round((amount / days) * 100) / 100, basis: [] };
}

export function calculate(input: Record<string, unknown>, today: Date, market?: Parameters<typeof zakat>[1]): Sum {
  switch (input.what) {
    case "zakat": return zakat(input as Parameters<typeof zakat>[0], market);
    case "inheritance": return inheritance(input);
    case "arithmetic": return arithmetic(String(input.expression ?? ""));
    case "share": return share(input);
    case "date": return dates(String(input.of ?? "today"), today);
    default: throw new Error("what must be zakat, inheritance, share, arithmetic or date");
  }
}
