// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAll, readAbout, setSchool } from "@/athar2/about";
import { CareButtons, Grades, Next, OpinionsMap, Traces, WeekGrid, ZakatCard } from "@/athar2/Cards";
import { gradeOf, mineFirst, stopsOf, tracesOf } from "@/athar2/figures";
import { helplinesHere } from "@/athar2/helplines";
import { type Deed, nextWishes } from "@/athar2/hand";
import type { Sum } from "@/athar2/read";
import type { Turn } from "@/athar2/talks";
import type { Hadith, Item } from "@/athar2/types";
import { understand, type World } from "@/athar2/understand";
import { CHECK_THIS, offersFor } from "@/athar2/offers";
import { zakat } from "../supabase/functions/athar2/calc";
import { fold } from "../supabase/functions/athar2/words";

vi.mock("@/quran2/tasmee/useReciterWord", () => ({ useReciterWord: () => ({ playAyah: async () => true, playWord: async () => true, stop: () => undefined, playing: null }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let box: HTMLElement, root: Root;
beforeEach(() => { localStorage.clear(); forgetAll(); box = document.createElement("div"); document.body.append(box); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); box.remove(); });
const show = (node: React.ReactNode) => act(async () => root.render(node)), text = () => box.textContent!.replace(/[\u2066-\u2069]/g, "").replace(/\u00A0/g, " ");
const type = (input: HTMLInputElement, value: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
const press = (name: string) => act(async () => { const b = [...box.querySelectorAll("button")].find((x) => x.textContent!.trim().startsWith(name)); if (!b) throw new Error(`no button «${name}»`); b.click(); });

describe("the zakat, in the person's own hands", () => {
  const market = { price: 5460, currency: "EGP", day: "2026-12-23" }, sum = (given: object, m: typeof market | null = market): Sum => zakat({ kind: "money", ...given } as never, m) as Sum;
  const inputs = () => [...box.querySelectorAll("input")];
  it("says at first what the server's own sum says", async () => {
    await show(<ZakatCard sum={sum({ amount: 200_000 })} />);
    expect(inputs().map((i) => i.value)).toEqual(["٢٠٠٬٠٠٠", "٥٬٤٦٠"]); expect(text()).toContain("لا زكاة الآن"); expect(text()).toContain("النصاب ٨٥ جرامًا × ٥٬٤٦٠ جنيه"); expect(text()).not.toContain("غيّرتَ");
  });
  it("works it out again as they change the money or the price", async () => {
    await show(<ZakatCard sum={sum({ amount: 200_000 })} />);
    await type(inputs()[0]!, "٨٠٠٬٠٠٠"); expect(text()).toContain("الزكاة ٢٠٬٠٠٠ جنيه"); expect(text()).toContain("غيّرتَ الأرقام");
    await type(inputs()[0]!, "200000"); await type(inputs()[1]!, "2000"); expect(text()).toContain("النصاب ١٧٠٬٠٠٠"); expect(text()).toContain("الزكاة ٥٬٠٠٠");
    await press("أعد الأولى"); expect(text()).toContain("لا زكاة الآن"); expect(text()).not.toContain("غيّرتَ");
  });
  it("does not decide on an approximate price when the money is close to the threshold", async () => {
    await show(<ZakatCard sum={sum({ amount: 450_000 })} />); expect(text()).toContain("قريب جدًّا من النصاب"); expect(text()).not.toMatch(/لا زكاة الآن|الزكاة ١١/);
    // With the price of their own town it can be told.
    await type(inputs()[1]!, "5000"); expect(text()).toContain("الزكاة ١١٬٢٥٠");
  });
  it("asks for the price when it is not known, and knows gold, silver and crops", async () => {
    await show(<ZakatCard sum={sum({ amount: 200_000 }, null)} />); expect(text()).toContain("اكتب سعر الجرام ليُعرف النصاب"); await type(inputs()[1]!, "٥٠٠٠"); expect(text()).toContain("لا زكاة الآن");
    await show(<ZakatCard key="g" sum={sum({ kind: "gold", amount: 100, karat: 18 }, null)} />); expect(text()).toContain("الزكاة ٢٫٥ جرام"); expect(text()).toMatch(/النصاب ٩٩٫١٧/); expect(inputs()).toHaveLength(1);
    await show(<ZakatCard key="s" sum={sum({ kind: "silver", amount: 500 }, null)} />); expect(text()).toContain("لا زكاة الآن");
    await show(<ZakatCard key="c" sum={sum({ kind: "crops", amount: 1000, watering: "rain" }, null)} />); expect(text()).toContain("الزكاة ١٠٠ كيلو"); expect(text()).toContain("١٠٪، يوم الحصاد");
  });
  it("agrees with the server's calculator wherever the two can be compared", async () => {
    for (const amount of [0, 1_000, 100_000, 399_000, 700_000, 2_345_678]) {
      const made = sum({ amount, gram: 5_000 }, null); await show(<ZakatCard key={amount} sum={made} />);
      expect(text().includes("لا زكاة الآن"), String(amount)).toBe(made.reaches_nisab === false);
      if (made.reaches_nisab === true) expect(Number(/الزكاة ([٠-٩٬٫]+)/.exec(text())![1]!.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٬/g, "").replace("٫", "."))).toBeCloseTo(made.due as number, 2);
    }
  });
});

describe("the map of opinions", () => {
  const rows = [{ who: "الشافعية", view: "سنة كل يوم", text: "سنة.", from: ["a"] }, { who: "المالكية", view: "مستحب", text: "مستحب.", from: ["b"] }, { who: "الحنفية", view: "لا قنوت فيه", text: "لا.", from: ["c"] }, { who: "الحنابلة", view: "لا قنوت فيه.", text: "لا.", from: ["d"] }];
  it("puts those who hold the same together, and is not drawn when a view is missing or all agree", () => {
    expect(stopsOf(rows)).toEqual([{ view: "سنة كل يوم", who: ["الشافعية"] }, { view: "مستحب", who: ["المالكية"] }, { view: "لا قنوت فيه", who: ["الحنفية", "الحنابلة"] }]);
    expect(stopsOf([rows[0]!, { ...rows[1]!, view: undefined }])).toEqual([]); expect(stopsOf([rows[2]!, rows[3]!])).toEqual([]);
  });
  it("shows the person's own school first, once chosen, on this phone alone", async () => {
    await show(<OpinionsMap rows={rows} />); expect(text()).toContain("اختر مذهبك"); expect(text()).toContain("الحنفية والحنابلة");
    await press("اختر"); await press("الحنابلة"); expect(readAbout().school).toBe("الحنابلة"); expect(text()).toContain("مذهبك"); expect(mineFirst(rows, "الحنابلة")).toEqual([3, 0, 1, 2]); expect(mineFirst(rows, null)).toEqual([0, 1, 2, 3]);
    setSchool("مذهب لا يعرفه"); expect(readAbout().school).toBeNull();
  });
  it("offers no choice of school where the rows are not the schools", async () => { await show(<OpinionsMap rows={[{ who: "دار الإفتاء المصرية", view: "يجوز", text: "", from: [] }, { who: "اللجنة الدائمة", view: "لا يجوز", text: "", from: [] }]} />); expect(text()).not.toContain("مذهبك"); });
});

describe("who graded a hadith, and how", () => {
  it.each([["صحيح", "sound"], ["حسن صحيح", "sound"], ["إسناده حسن", "sound"], ["رواه مسلم (١٤٨٠)", "sound"], ["صحيح، متفق عليه", "sound"], ["ضعيف", "weak"], ["ضعيف جدًّا", "weak"], ["موضوع", "weak"], ["شاذ", "weak"], ["منكر", "weak"], ["موقوف", "other"], ["مقطوع", "other"], ["مرسل", "other"]])("«%s» is %s", (ruling, kind) => expect(gradeOf(ruling)).toBe(kind));
  it("sorts every wording in the app's books, and never calls a weak one sound", () => {
    const seen = new Set<string>(), walk = (v: unknown): void => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") { const g = (v as { gr?: Array<[number, string]> }).gr; if (Array.isArray(g)) for (const [, r] of g) seen.add(r); else Object.values(v).forEach(walk); } };
    for (const f of fs.readdirSync("public/data/hadith", { recursive: true }) as string[]) if (f.endsWith(".json")) walk(JSON.parse(fs.readFileSync(path.join("public/data/hadith", f), "utf8")));
    expect(seen.size).toBeGreaterThan(1_000);
    const bad = /ضعيف|موضوع|منكر|شاذ|باطل|مكذوب|متروك/;
    for (const r of seen) { if (bad.test(fold(r))) expect(gradeOf(r), r).not.toBe("sound"); if (/^(?:صحيح|حسن)$/.test(fold(r))) expect(gradeOf(r), r).toBe("sound"); }
  });
  const hadith = (rulings: Hadith["rulings"], grade = ""): Hadith => ({ kind: "hadith", id: "x:1", book: "x", number: "1", name: "كتاب ١", text: "نص", grade, rulings, begin: 0, also: [] });
  it("sets those who authenticated it beside those who weakened it, each by name", async () => {
    await show(<Grades hadith={hadith([{ scholar: "الألباني", ruling: "صحيح" }, { scholar: "شعيب الأرناؤوط", ruling: "صحيح لغيره" }, { scholar: "زبير علي زئي", ruling: "ضعيف" }])} />);
    expect(text()).toBe("صحّحه أو حسّنهالألباني، شعيب الأرناؤوط (صحيح لغيره)ضعّفهزبير علي زئي");
    await show(<Grades hadith={hadith([], "صحيح، رواه البخاري")} />); expect(box.querySelector(".is-ok")!.textContent).toContain("صحيح، رواه البخاري");
    await show(<Grades hadith={hadith([{ scholar: "الألباني", ruling: "موضوع" }])} />); expect(box.querySelector(".is-no")!.textContent).toContain("الألباني: موضوع");
    await show(<Grades hadith={hadith([{ scholar: "الألباني", ruling: "موقوف" }])} />); expect(box.querySelector(".is-ok, .is-no")).toBeNull();
  });
});

describe("what stands behind an answer", () => {
  const turn = (items: Array<Partial<Item> & { id: string; kind: string }>, more: Partial<Turn> = {}): Turn => ({ id: "t", question: "", at: 0, by: "athar", state: "done", shown: [], steps: [], items: Object.fromEntries(items.map((i) => [i.id, i])) as Turn["items"], ...more });
  it("counts the texts the answer rests on, in words that agree with their number", () => {
    expect(tracesOf(turn([{ id: "dar:1", kind: "fatwa" }, { id: "dar:2", kind: "fatwa" }, { id: "calc:1", kind: "sum", sum: { what: "zakat", basis: [] } } as never], { weighed: 3 }))).toEqual(["قرأ فتويين", "حسب الزكاة", "راجع ٣ جمل"]);
    expect(tracesOf(turn([{ id: "sh:5/1", kind: "book" }, { id: "sh:5/9", kind: "book" }, { id: "sh:7/1", kind: "book" }, { id: "2:3", kind: "verse" }], { weighed: 11 }))).toEqual(["فتح آية", "فتح كتابين", "راجع ١١ جملة"]);
    expect(tracesOf(turn([]))).toEqual([]);
  });
  it("shows them as a list, and the next questions as buttons", async () => {
    const asked: string[] = []; await show(<><Traces turn={turn([{ id: "a:1", kind: "hadith" }], { weighed: 1 })} /><Next list={["ما دليل الشافعية؟"]} ask={(q) => asked.push(q)} /></>);
    expect([...box.querySelectorAll("li")].map((l) => l.textContent!.trim())).toEqual(["قرأ حديثًا", "راجع جملة"]); await press("ما دليل الشافعية؟"); expect(asked).toEqual(["ما دليل الشافعية؟"]);
  });
});

describe("the person's week, and what is offered", () => {
  it("says in words what each dot is", async () => {
    await show(<WeekGrid week={{ days: ["خ", "ج"], rows: [{ name: "الفجر", cells: ["done", "open"] }, { name: "العشاء", cells: ["silent", "later"] }] }} />);
    expect([...box.querySelectorAll("td .sr-only")].map((e) => e.textContent)).toEqual(["سُجّلت", "لم تُسجَّل", "لم يُسجَّل شيء ذلك اليوم", "لم يحن وقتها"]); expect(text()).toContain("صلاة لم تُسجَّل"); expect(box.querySelectorAll("th[scope=row]")).toHaveLength(2);
  });
  const world: World = { reciter: (s) => /المنشاوي|الحصري/.test(s), wird: [], reminders: [], playing: true, paused: true, heard: true, last: { action: "play_surah", args: { surah: 18 } }, now: new Date(2026, 11, 23, 14, 10) };
  const timings = { Fajr: "05:15", Dhuhr: "11:54", Asr: "14:42", Maghrib: "17:00", Isha: "18:24", Sunrise: "06:46" } as never;
  it("offers only what the phone can really do", () => {
    const at = (h: number, day = 23) => new Date(2026, 11, day, h, 0), offers = [offersFor({ timings, prayed: {}, heard: null, now: at(12) }), offersFor({ timings, prayed: { Dhuhr: true }, heard: "سورة الكهف", now: at(12) }), offersFor({ timings, prayed: {}, heard: "سورة يس", now: at(12, 25) }), offersFor({ prayed: {}, heard: null, now: at(12) })];
    expect(offers[0]!.map((o) => o.name)).toEqual(["كيف كان أسبوعك؟", "سجّل أني صليت الظهر", "شغّل سورة الكهف", "تحقّق قبل أن تنشر"]); expect(offers[1]!.map((o) => o.name).slice(1, 3)).toEqual(["متى الصلاة القادمة؟", "أكمل سورة الكهف"]); expect(offers[2]![2]!.note).toBe("اليوم الجمعة");
    for (const o of offers.flat()) if (o.say !== CHECK_THIS) expect(understand(o.say, world), o.say).not.toBeNull();
  });
  it("and what it offers after each thing is said as it understands it", () => {
    const deed = (action: string, args: object = {}, says = ""): Deed => ({ id: "d", at: 0, state: "done", says, order: { action, args } as never });
    const all = [deed("play_surah", { surah: 18 }, "سورة الكهف بصوت المنشاوي"), deed("play_surah", { surah: 36 }, "سورة يس بصوت محمود خليل الحصري"), deed("log_pages"), deed("set_khatma"), deed("log_prayer"), deed("add_reminder")].map((d) => nextWishes({ deeds: [d] }));
    expect(all[0]).toEqual(["ذكّرني بسورة الكهف كل جمعة الساعة ٩ صباحًا", "خليها بصوت الحصري"]); expect(all[1]![1]).toBe("خليها بصوت المنشاوي");
    for (const wish of all.flat()) expect(understand(wish, world), wish).not.toBeNull();
    expect(nextWishes({ deeds: [{ ...deed("play_surah", { surah: 18 }), state: "failed" }] })).toEqual([]);
  });
});

describe("someone in danger", () => {
  const at = (timeZone: string) => vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
  afterEach(() => vi.restoreAllMocks());
  it("has a person within one touch, and is given no question to choose from", async () => {
    at("Asia/Kabul"); const said: string[] = []; await show(<CareButtons ask={(t) => said.push(t)} />);
    expect([...box.querySelectorAll("button")].map((b) => b.textContent!.trim())).toEqual(["لا، لكن أحتاج أن أتكلم", "نعم، أحتاج مساعدة الآن", "اتصل بشخص تثق به"]); expect(box.querySelectorAll("a")).toHaveLength(0);
    await press("لا، لكن أحتاج أن أتكلم"); expect(said).toEqual(["لا خطر الآن، لكني أحتاج أن أتكلم"]);
  });
  it("where the numbers for help are known, has them too, the emergency number first", async () => {
    at("Africa/Cairo"); await show(<CareButtons ask={() => undefined} />);
    expect([...box.querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.textContent!.trim()])).toEqual([["tel:123", "نعم، أحتاج مساعدة الآن"], ["tel:123", "الإسعاف ١٢٣"], ["tel:122", "النجدة ١٢٢"], ["tel:16328", "خط الدعم النفسي ١٦٣٢٨"]]);
    expect([...box.querySelectorAll("button")].at(-1)!.textContent!.trim()).toBe("اتصل بشخص تثق به");
  });
  it("gives a country's numbers only where they were read, and never another country's", () => {
    expect(helplinesHere("Asia/Riyadh")[0]).toEqual({ number: "997", name: "الإسعاف" }); expect(helplinesHere("Europe/Madrid")).toEqual([{ number: "112", name: "الطوارئ" }]); expect(helplinesHere("America/Indiana/Knox").map((l) => l.number)).toEqual(["911", "988"]);
    for (const unknown of ["Africa/Khartoum", "Asia/Aden", "Africa/Tripoli", "Asia/Damascus", "UTC", ""]) expect(helplinesHere(unknown), unknown).toEqual([]);
  });
});
