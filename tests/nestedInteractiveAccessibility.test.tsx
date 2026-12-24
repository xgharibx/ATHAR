// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const surahs = [{ id: 1, name: "الفاتحة", englishName: "Al-Fatihah", ayahs: ["بِسْمِ اللَّهِ", "الْحَمْدُ لِلَّهِ"] }];

vi.mock("@/data/useQuranDB", () => ({ useQuranDB: () => ({ data: surahs, isLoading: false, error: null }) }));
vi.mock("@/data/quranLoad", () => ({ loadQuranPageMap: () => new Promise(() => {}) }));
vi.mock("@/hooks/useScrollRestoration", () => ({ useScrollRestoration: () => {} }));
vi.mock("@/data/quranExtras", async () => {
  const actual = await vi.importActual<typeof import("@/data/quranExtras")>("@/data/quranExtras");
  return {
    ...actual,
    sajdaInSurah: () => [],
    loadQuranExtras: () => new Promise(() => {}),
    getEnglishRowPreview: () => null,
  };
});
vi.mock("@/store/customReminderActions", () => ({
  addCustomReminder: () => "test-reminder",
  deleteCustomReminder: vi.fn(),
}));

import { SebhaPage } from "@/pages/Sebha";
import { useNoorStore } from "@/store/noorStore";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function mount(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(node));
}

beforeEach(() => {
  document.body.innerHTML = "";
  useNoorStore.setState((state) => ({
    ...state,
    prefs: { ...state.prefs, quranSortMode: "mushaf", quranFilterJuz: null, quranFilterRevelation: "all" },
    sebhaSelected: "subhanallah",
    sebhaCustom: { phrase: "سبحان الله وبحمده", target: 33 },
    quickTasbeeh: {},
    khatmaStartISO: null,
    khatmaDays: null,
    khatmaDone: {},
    customReminders: [{ id: "stored-reminder", title: "تذكير الاختبار", category: "dhikr", repeat: "daily", enabled: true, atTimeOfDay: "06:30", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }],
  }));
  vi.clearAllMocks();
  window.scrollTo = () => {};
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.documentElement.classList.remove("reduce-motion");
});

describe("interactive controls inside content rows", () => {


  it("gives the custom dhikr selector and edit action independent button semantics", () => {
    mount(<MemoryRouter><SebhaPage /></MemoryRouter>);

    const edit = container.querySelector<HTMLButtonElement>('button[aria-label="تعديل الذكر المخصص"]');
    expect(edit?.type).toBe("button");
    const card = edit?.parentElement;
    expect(card?.querySelector('[role="button"]')).toBeNull();
    const select = card?.querySelector<HTMLButtonElement>('button[aria-pressed]');
    expect(select?.type).toBe("button");
    expect(select?.getAttribute("aria-pressed")).toBe("false");

    act(() => edit!.click());
    expect(container.querySelector("#custom-phrase")).not.toBeNull();
    expect(select?.getAttribute("aria-pressed")).toBe("false");

    act(() => select!.click());
    expect(select?.getAttribute("aria-pressed")).toBe("true");
  });
});
