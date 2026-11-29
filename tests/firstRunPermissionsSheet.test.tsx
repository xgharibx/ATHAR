// @vitest-environment jsdom
/** The first-run sheet: shows what is missing, asks in turn, and turns on the adhan alerts it promised. */
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const asks = vi.hoisted(() => ({
  pending: vi.fn(async () => ["notifications", "location"] as const),
  notify: vi.fn(async () => "granted" as const),
  locate: vi.fn(async () => true),
  exact: vi.fn(async () => "granted" as const),
  mark: vi.fn(),
}));
vi.mock("@/lib/firstRunPermissions", () => ({ pendingPermissions: asks.pending, markPermissionsAsked: asks.mark }));
vi.mock("@/lib/reminders", () => ({ requestNotificationPermission: asks.notify }));
vi.mock("@/hooks/usePrayerTimes", () => ({ requestPrayerLocation: asks.locate }));
vi.mock("@/lib/customReminderNotifications", () => ({ requestExactAlarmPermission: asks.exact }));

import { FirstRunPermissions } from "@/components/onboarding/FirstRunPermissions";
import { useNoorStore } from "@/store/noorStore";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("first-run permissions sheet", () => {
  it("lists what is missing, asks for each in turn, and turns on the adhan alerts", async () => {
    vi.useFakeTimers();
    useNoorStore.getState().setReminders({ enabled: false, prayerAlertsEnabled: false });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    roots.push(root);
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><FirstRunPermissions /></QueryClientProvider>));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300);
    });
    const sheet = document.querySelector('[data-testid="first-run-permissions"]');
    expect(sheet?.textContent).toContain("الإشعارات");
    expect(sheet?.textContent).toContain("الموقع");
    expect(sheet?.textContent).not.toContain("المنبّهات في وقتها");
    expect(asks.mark).toHaveBeenCalledWith(["notifications", "location"]);

    const allow = [...document.querySelectorAll("button")].find((b) => b.textContent === "السماح")!;
    await act(async () => {
      allow.click();
      await vi.runAllTimersAsync();
    });
    expect(asks.notify).toHaveBeenCalledTimes(1);
    expect(asks.locate).toHaveBeenCalledTimes(1);
    expect(asks.exact).not.toHaveBeenCalled();
    expect(useNoorStore.getState().reminders).toMatchObject({ enabled: true, prayerAlertsEnabled: true });
  });
});
