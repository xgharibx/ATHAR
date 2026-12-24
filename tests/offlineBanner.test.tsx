// @vitest-environment jsdom
/**
 * «لا يوجد اتصال بالإنترنت». From 1.2.140 to 1.2.152 it was red words on red,
 * and it lay over the top bar's buttons for as long as there was no internet.
 * It is a line of the bar's own now, in the theme's own ink.
 */
import { readFileSync } from "node:fs";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "@/components/ui/OfflineBanner";

let online = true;
let root: Root;
let box: HTMLDivElement;
const net = (on: boolean) => act(async () => {
  online = on;
  window.dispatchEvent(new Event(on ? "online" : "offline"));
});
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const show = (what: React.ReactNode) => act(async () => root.render(what));

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("no internet: what is said, and when", () => {
  it("says so while there is none, then that it is back, then nothing", async () => {
    await show(<OfflineBanner />);
    expect(box.textContent).toBe("");
    await net(false);
    await wait(1500);
    expect(box.textContent).toContain("لا يوجد اتصال بالإنترنت");
    await wait(60_000);
    expect(box.textContent).toContain("لا يوجد اتصال بالإنترنت");
    await net(true);
    expect(box.textContent).toContain("عاد الاتصال بالإنترنت");
    await wait(3000);
    await wait(500); // the line closing
    expect(box.textContent).toBe("");
  });

  it("says nothing when it is gone for a moment only (a phone changing from Wi-Fi to mobile data)", async () => {
    await show(<OfflineBanner />);
    await net(false);
    await wait(600);
    await net(true);
    expect(box.textContent).toBe("");
    await wait(5000);
    expect(box.textContent).toBe("");
  });

  it("is there from the start when the app opens with no internet", async () => {
    online = false;
    await show(<OfflineBanner />);
    expect(box.textContent).toContain("لا يوجد اتصال بالإنترنت");
  });
});

describe("no internet: where it stands", () => {
  it.each(["classic", "ufuq"] as const)("%s: a line of the top bar, under its buttons, never over them", async (designMode) => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    online = false;
    const { useNoorStore } = await import("@/store/noorStore");
    const { AppShell } = await import("@/components/layout/AppShell");
    // The plain backgrounds: a sky or a garden cannot be drawn here.
    useNoorStore.getState().setPrefs({ designMode, theme: "light", ufuqLook: "plain" });
    await show(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/somewhere"]}>
          <AppShell />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const bar = box.querySelector("[data-app-topbar]")!;
    const line = [...box.querySelectorAll('[role="status"]')].find((x) => x.textContent?.includes("لا يوجد اتصال"))!;
    expect(line.parentElement).toBe(bar);
    // After the row of buttons, in the bar's own flow: nothing between the two takes it out of it.
    expect(bar.lastElementChild).toBe(line);
    expect(line.querySelector("a, button")).toBeNull();
    for (const el of [line, ...line.querySelectorAll("*")]) expect(el.getAttribute("class") ?? "").not.toMatch(/\b(fixed|absolute|sticky)\b/);
    useNoorStore.getState().setPrefs({ designMode: "classic" });
  });
});

describe("no internet: it can be read in every theme, by day and night", () => {
  const css = ["globals", "livingSky", "ufuq"].map((f) => readFileSync(`src/styles/${f}.css`, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = /\.net-line \{([^}]*)\}/.exec(css)?.[1] ?? "";
  const hex = (h: string) => {
    const x = h.length === 4 ? h.slice(1).replace(/./g, "$&$&") : h.slice(1);
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
  };
  const light = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: number[], b: number[]) => {
    const [x, y] = [light(a), light(b)].sort((m, n) => n - m) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };
  const values = (name: string) => [...new Set([...css.matchAll(new RegExp(`${name}: (#[0-9a-f]{3,6});`, "gi"))].map((m) => m[1]!))];

  it("writes in the page's ink on the page's colour, the red or green only a tint in it", () => {
    expect(rule).toContain("color: var(--fg);");
    const tint = Number(/background: color-mix\(in srgb, var\(--net\) (\d+)%, var\(--bg\)\);/.exec(rule)?.[1]) / 100;
    expect(tint).toBeGreaterThan(0);

    // Every theme sets its page and its ink together; each is tried with every red and green of the app.
    const themes = [...css.matchAll(/\{([^{}]*)\}/g)].flatMap(([, body]) => {
      const bg = /--bg: (#[0-9a-f]{3,6});/i.exec(body!)?.[1];
      const fg = /--fg: (#[0-9a-f]{3,6});/i.exec(body!)?.[1];
      return bg && fg ? [{ bg, fg }] : [];
    });
    // But two: «سما» keeps one ink over five pages (its hours), and «سكينة» has a deeper ink over the sky.
    const value = (selector: string, name: string) => new RegExp(`${selector.replace(/[.[\]]/g, "\\$&")} \\{[^}]*${name}: (#[0-9a-f]{3,6});`, "i").exec(css)![1]!;
    for (const hour of ["fajr", "dhuhr", "asr", "maghrib", "isha"]) themes.push({ bg: value(`.sama-${hour}`, "--bg"), fg: value(".sama", "--fg") });
    themes.push({ bg: value(".sakina", "--bg"), fg: value("html[data-sky].sakina", "--fg") });
    expect(themes.length).toBeGreaterThanOrEqual(35);
    const colours = [...values("--danger"), ...values("--ok")];
    expect(colours.length).toBeGreaterThanOrEqual(10);
    for (const { bg, fg } of themes) {
      for (const colour of colours) {
        const under = hex(bg).map((v, i) => v * (1 - tint) + hex(colour)[i]! * tint);
        expect(contrast(hex(fg), under), `${fg} on ${bg} with ${colour}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
