// @vitest-environment jsdom
/**
 * «ختمتي» counts a plan's days from the plan's own first day. It counted from
 * the first opening of the app, so a plan of thirty days asked for all 604
 * pages on the day it was set. Once the plan's days are over it says so, as the
 * plan's card above the line does.
 */
import * as React from "react";
import { act } from "react";
import { readFileSync } from "node:fs";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Q2Khatma from "@/quran2/pages/Khatma";
import { emptyBits } from "@/quran2/reading/khatma";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const meta: unknown = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8"));
const JUNE = new Date(2026, 5, 1, 9);

describe("«ختمتي»: the plan's days", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 15) });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    useNoorStore.getState().resetKhatma();
    vi.useRealTimers();
  });

  /** The page, with nothing read yet, a plan of thirty days from `plan`, and a khatma begun at `began`. */
  function open(plan: string, began: Date) {
    useQ2Store.setState({ readLog: {}, khatma: { bits: emptyBits(), startedAt: began.getTime(), goalDays: null, finished: [] } });
    useNoorStore.getState().setKhatmaPlan({ startISO: plan, days: 30 });
    const client = new QueryClient();
    client.setQueryData(["q2", "meta"], meta);
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <Q2Khatma />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
  }
  /** The line under the plan's card. */
  const line = () => [...host.querySelectorAll("p")].map((p) => p.textContent ?? "").find((t) => t.includes("بحساب الصفحات"));
  const card = () => host.querySelector(".q2-section .q2-bar")!.parentElement!.textContent!;

  it("starts a plan set months after the app was first opened on its first day", () => {
    open("2026-12-23", JUNE);
    expect(line()).toBe("بحساب الصفحات: اقرأ اليوم ٢١ صفحة لتختم في موعدك؛ بقي ٣٠ يومًا. أنت على الموعد.");
    expect(card()).toContain("اليوم ١ من ٣٠");
  });

  it("says the plan's days are over, and how much is left, when the card says so", () => {
    open("2026-11-23", JUNE);
    expect(line()).toBe("بحساب الصفحات: انتهت مدة الخطة، وبقي من ختمتك ٦٠٤ صفحة.");
    expect(card()).toContain("انتهت مدتها قبل أن تكتمل أيامها");
  });

  it("turns with the day, together with the card, while the page stays open", () => {
    open("2026-11-24", JUNE); // today is its thirtieth day
    expect(line()).toContain("بقي هذا اليوم.");
    expect(card()).toContain("اليوم ٣٠ من ٣٠");
    act(() => vi.setSystemTime(new Date(2026, 11, 24, 7)));
    act(() => window.dispatchEvent(new Event("focus")));
    expect(card()).toContain("انتهت مدتها");
    expect(line()).toContain("انتهت مدة الخطة");
  });

  it("counts a khatma begun after the plan from its own first day, and says that it does", () => {
    open("2026-11-20", new Date(2026, 11, 20, 9));
    expect(card()).toContain("انتهت مدتها");
    expect(line()).toBe("بحساب الصفحات من يوم بدأت هذه الختمة: اقرأ اليوم ٢٣ صفحة لتختم في موعدك؛ بقي ٢٧ يومًا. تأخرتَ عن الموعد، وإدراكه ممكن.");
  });
});
