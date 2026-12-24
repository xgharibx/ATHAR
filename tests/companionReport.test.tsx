// @vitest-environment jsdom
import fs from "node:fs";
import vm from "node:vm";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportReply } from "@/components/companion/ReportReply";
import { FEEDBACK_ENDPOINT, REPORT_HEADING, buildReport, sendReport } from "@/lib/companionReport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const answer = `الوتر سنة مؤكدة.

:::hadith
«الوتر حق على كل مسلم»
— المصدر: إرشاد الساري (2/228) | الدرجة: إسناده صحيح — القسطلاني
:::

المصادر: [الإسلام سؤال وجواب](https://islamqa.info/ar/answers/46544)`;

describe("the report message", () => {
  it("holds the reason, the note, the question, the answer as read, and its links", () => {
    const message = buildReport({ reason: "source", answer, question: "ما حكم صلاة الوتر؟", note: "الصفحة لا تذكر هذا", place: "ask" });
    expect(message.startsWith(REPORT_HEADING)).toBe(true);
    expect(message).toContain("السبب: المصدر لا يقول هذا");
    expect(message).toContain("ملاحظة: الصفحة لا تذكر هذا");
    expect(message).toContain("السؤال: ما حكم صلاة الوتر؟");
    expect(message).toContain("«الوتر حق على كل مسلم»");
    expect(message).toContain("https://islamqa.info/ar/answers/46544");
    expect(message).toMatch(/النسخة: \d+\.\d+\.\d+ · web · اسأل أثر/);
    expect(message).not.toContain(":::");
  });

  it("leaves the question out when the reader does, and names the ayah", () => {
    const message = buildReport({ reason: "wrong", answer: "جواب", place: "ayah", about: "2:255" });
    expect(message).not.toContain("السؤال:");
    expect(message).toContain("عن: 2:255");
  });

  it("always fits the inbox", () => {
    const message = buildReport({ reason: "other", answer: "كلمة ".repeat(4000), question: "س".repeat(5000), note: "م".repeat(5000), place: "ask" });
    expect(message.length).toBeLessThanOrEqual(3000);
    expect(message).toContain("النسخة:");
  });
});

describe("sending", () => {
  const send = (response: () => Promise<Response>) => sendReport({ reason: "wrong", answer: "جواب", place: "ask" }, response as unknown as typeof fetch);
  it("tells a stored report from a full day, a server fault and no connection", async () => {
    expect(await send(async () => new Response("{}", { status: 201 }))).toBe("sent");
    expect(await send(async () => new Response("{}", { status: 429 }))).toBe("limit");
    expect(await send(async () => new Response("{}", { status: 503 }))).toBe("failed");
    expect(await send(async () => { throw new TypeError("Failed to fetch"); })).toBe("offline");
  });

  it("goes to the private inbox as a note on content, never to be shared", async () => {
    const calls: Array<[string, RequestInit]> = [];
    await sendReport({ reason: "wrong", answer: "جواب", place: "ask" }, (async (url: string, init: RequestInit) => { calls.push([url, init]); return new Response("{}", { status: 201 }); }) as unknown as typeof fetch);
    expect(calls[0]![0]).toBe(FEEDBACK_ENDPOINT);
    const body = JSON.parse(String(calls[0]![1].body)) as Record<string, unknown>;
    expect(body).toMatchObject({ category: "content", share_consent: false });
    expect(Object.keys(body).sort()).toEqual(["category", "message", "share_consent", "website"]);
  });
});

describe("the sheet", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });
  const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(label))!;

  it("asks for a reason, shows what is sent, sends it, and says it arrived", async () => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetcher);
    act(() => root.render(<ReportReply answer={answer} question="ما حكم صلاة الوتر؟" place="ask" />));
    act(() => button("بلّغ عن خطأ").click());
    const sheet = document.querySelector('[role="dialog"]')!;
    expect(sheet.textContent).toContain("لا يُرسل اسمك ولا حسابك");
    expect(sheet.textContent).toContain("سؤالك: ما حكم صلاة الوتر؟");
    expect((button("أرسل البلاغ") as HTMLButtonElement).disabled).toBe(true);

    act(() => (sheet.querySelector('input[value="wrong"]') as HTMLInputElement).click());
    act(() => (sheet.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    await act(async () => { button("أرسل البلاغ").click(); });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetcher.mock.calls[0]![1].body)) as { message: string };
    expect(sent.message).toContain("معلومة غير صحيحة");
    expect(sent.message).not.toContain("السؤال:");
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("وصلنا بلاغك");
    expect(host.textContent).toContain("وصل بلاغك");
  });

  it("keeps what was written when sending fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    act(() => root.render(<ReportReply answer={answer} place="hadith" />));
    act(() => button("بلّغ عن خطأ").click());
    act(() => (document.querySelector('input[value="harm"]') as HTMLInputElement).click());
    await act(async () => { button("أرسل البلاغ").click(); });
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("تعذّر الإرسال");
    expect((document.querySelector('input[value="harm"]') as HTMLInputElement).checked).toBe(true);
  });
});

describe("the button stands under every AI answer", () => {
  it.each([
    ["src/athar2/AskPage.tsx", 'place="ask"'],
    ["src/quran2/reader/AskPanel.tsx", 'place="ayah"'],
    ["src/components/hadith/HadithAskPanel.tsx", 'place="hadith"'],
  ])("%s", (file, place) => expect(fs.readFileSync(file, "utf8")).toContain(place));
  it("which all three draw in one way", () => expect(fs.readFileSync("src/athar2/Answer.tsx", "utf8")).toContain("<ReportReply"));
});

describe("the inbox (athar-feedback)", () => {
  function inbox() {
    let handler!: (request: Request) => Promise<Response>;
    const saved: Array<Record<string, unknown>> = [];
    const mails: Array<Record<string, unknown>> = [];
    const source = fs.readFileSync("supabase/functions/athar-feedback/index.ts", "utf8").replace(/^import .*;\r?\n/gm, "");
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
    vm.runInContext(js, vm.createContext({
      console, Request, Response, Headers, TextEncoder, crypto: globalThis.crypto, AbortSignal, Date, JSON, Number, String, Uint8Array,
      createClient: () => ({
        rpc: async (_name: string, args: Record<string, unknown>) => { saved.push(args); return { data: "id-1", error: null }; },
        from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }),
      }),
      fetch: async (_url: string, init: RequestInit) => { mails.push(JSON.parse(String(init.body)) as Record<string, unknown>); return new Response("{}", { status: 200 }); },
      Deno: {
        serve: (fn: typeof handler) => { handler = fn; },
        env: { get: (name: string) => ({ SUPABASE_URL: "https://synthetic.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "key", RESEND_API_KEY: "mail", FEEDBACK_NOTIFY_TO: "to@example.test", FEEDBACK_NOTIFY_FROM: "from@example.test" } as Record<string, string>)[name] },
      },
    }));
    const post = (origin: string | null, body: unknown) => {
      const request = new Request("https://synthetic.invalid/athar-feedback", { method: "POST", body: JSON.stringify(body) });
      // Browsers set Origin themselves; the test stands in for them.
      return handler({ method: "POST", headers: { get: (name: string) => (name.toLowerCase() === "origin" ? origin : request.headers.get(name)) }, text: () => request.text() } as unknown as Request);
    };
    return { post, saved, mails };
  }
  const report = { category: "content", message: buildReport({ reason: "wrong", answer: "جواب طويل بما يكفي", place: "ask" }), share_consent: false, website: "" };

  it.each(["https://www.athark.org", "https://athark.org", "https://localhost", "capacitor://localhost"])("takes messages from %s", async (origin) => {
    const app = inbox();
    const response = await app.post(origin, report);
    expect(response.status).toBe(201);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(app.saved[0]).toMatchObject({ p_category: "content", p_share_consent: false });
  });

  it("refuses other sites", async () => {
    const app = inbox();
    expect((await app.post("https://example.com", report)).status).toBe(403);
    expect(app.saved).toHaveLength(0);
  });

  it("names the alert a report, without the text of it", async () => {
    const app = inbox();
    await app.post("https://localhost", report);
    expect(app.mails[0]?.subject).toContain("بلاغ عن جواب «اسأل أثر»");
    expect(JSON.stringify(app.mails[0])).not.toContain("جواب طويل");
  });
});
