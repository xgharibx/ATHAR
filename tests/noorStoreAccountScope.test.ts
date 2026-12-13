// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { hydrateAccountStorageOwner, useNoorStore } from "@/store/noorStore";
import { accountScopedStorageKey, getAccountStorageOwner, setAccountStorageOwner } from "@/lib/accountStorageScope";
import { THEME_BOOTSTRAP_STORAGE_KEY } from "@/lib/themeBootstrap";
import { beginAccountReminderTransition, completeAccountReminderTransition } from "@/lib/reminders";

function seedStore(key: string, favorites: Record<string, boolean>) {
  localStorage.setItem(key, JSON.stringify({
    state: { favorites },
    version: 33,
  }));
}

describe("Noor store account scope", () => {
  beforeEach(() => {
    completeAccountReminderTransition();
    localStorage.clear();
    setAccountStorageOwner("local");
  });

  afterEach(async () => {
    completeAccountReminderTransition();
    localStorage.clear();
    setAccountStorageOwner("local");
  });

  it("starts with defaults until a storage owner is explicitly hydrated", () => {
    seedStore("noor_store_v1", { "legacy:1": true });
    expect(useNoorStore.persist.hasHydrated()).toBe(false);
    expect(useNoorStore.getState().favorites).toEqual({});
  });

  it("rehydrates each account independently and restores legacy data only for local", async () => {
    seedStore("noor_store_v1", { "legacy:1": true });
    seedStore("noor_store_v1::user-a", { "account-a:1": true });
    seedStore("noor_store_v1::user-b", { "account-b:1": true });

    await hydrateAccountStorageOwner("user:user-a");
    expect(useNoorStore.getState().favorites).toEqual({ "account-a:1": true });

    await hydrateAccountStorageOwner("user:user-b");
    expect(useNoorStore.getState().favorites).toEqual({ "account-b:1": true });

    await hydrateAccountStorageOwner("user:user-a");
    expect(useNoorStore.getState().favorites).toEqual({ "account-a:1": true });

    await hydrateAccountStorageOwner("local");
    expect(useNoorStore.getState().favorites).toEqual({ "legacy:1": true });
  });

  it("migrates an existing version-33 account to the default-off reading preference", async () => {
    localStorage.setItem("noor_store_v1::user-a", JSON.stringify({
      state: { prefs: { theme: "midnight" }, favorites: { "account-a:1": true } },
      version: 33,
    }));

    await hydrateAccountStorageOwner("user:user-a");

    expect(useNoorStore.getState().prefs.clearReading).toBe(false);
    expect(useNoorStore.getState().prefs.theme).toBe("midnight");
    expect(useNoorStore.getState().favorites).toEqual({ "account-a:1": true });
    expect(JSON.parse(localStorage.getItem("noor_store_v1::user-a") ?? "{}").version).toBe(40);
  });

  it("refreshes the pre-paint theme hint from the active account snapshot", async () => {
    localStorage.setItem("noor_store_v1::user-a", JSON.stringify({
      state: { prefs: { theme: "diwan" } },
      version: 35,
    }));

    await hydrateAccountStorageOwner("user:user-a");

    expect(JSON.parse(localStorage.getItem(THEME_BOOTSTRAP_STORAGE_KEY) ?? "null").theme).toBe("diwan");
  });

  it("publishes only the settled account theme after account-to-local inspection", async () => {
    localStorage.setItem("noor_store_v1::user-a", JSON.stringify({
      state: { prefs: { theme: "diwan" } },
      version: 35,
    }));
    localStorage.setItem("noor_store_v1", JSON.stringify({
      state: { prefs: { theme: "forest" } },
      version: 35,
    }));
    localStorage.setItem(THEME_BOOTSTRAP_STORAGE_KEY, "light");

    beginAccountReminderTransition();
    await hydrateAccountStorageOwner("user:user-a");
    await hydrateAccountStorageOwner("local");
    await hydrateAccountStorageOwner("user:user-a");

    expect(localStorage.getItem(THEME_BOOTSTRAP_STORAGE_KEY)).toBe("light");
    completeAccountReminderTransition("user:user-a");
    expect(JSON.parse(localStorage.getItem(THEME_BOOTSTRAP_STORAGE_KEY) ?? "null").theme).toBe("diwan");
  });

  it("saves the active sama phase color from the account-scoped prayer snapshot", async () => {
    localStorage.setItem("noor_store_v1::user-a", JSON.stringify({
      state: { prefs: { theme: "sama" } },
      version: 35,
    }));
    localStorage.setItem(accountScopedStorageKey("noor_widget_prayer_v2", "user:user-a"), JSON.stringify({
      nextPrayer: { nameAr: "الفجر" },
    }));

    await hydrateAccountStorageOwner("user:user-a");

    expect(JSON.parse(localStorage.getItem(THEME_BOOTSTRAP_STORAGE_KEY) ?? "null")).toEqual({
      theme: "sama",
      color: "#1c2145",
    });
  });

  it("opens the destination account even when its snapshot is damaged, setting it aside without mixing in the previous account", async () => {
    seedStore("noor_store_v1::user-a", { "account-a:1": true });
    await hydrateAccountStorageOwner("user:user-a");
    localStorage.setItem("noor_store_v1::user-b", "not valid JSON");

    await hydrateAccountStorageOwner("user:user-b");
    expect(getAccountStorageOwner()).toBe("user:user-b");
    expect(useNoorStore.getState().favorites).toEqual({});
    expect(localStorage.getItem("noor_store_v1__damaged::user-b")).toBe("not valid JSON");
    expect(localStorage.getItem("noor_store_v1::user-a")).toContain("account-a:1");
  });

  it("restores the previous in-memory owner when loading fails for another reason", async () => {
    seedStore("noor_store_v1::user-a", { "account-a:1": true });
    await hydrateAccountStorageOwner("user:user-a");
    seedStore("noor_store_v1::user-b", { "account-b:1": true });
    const persistApi = useNoorStore.persist as unknown as { rehydrate: () => Promise<void> };
    const real = persistApi.rehydrate;
    persistApi.rehydrate = () => Promise.reject(new Error("storage unavailable"));
    try {
      await expect(hydrateAccountStorageOwner("user:user-b")).rejects.toThrow("storage unavailable");
    } finally {
      persistApi.rehydrate = real;
    }
    expect(getAccountStorageOwner()).toBe("user:user-a");
    expect(useNoorStore.getState().favorites).toEqual({ "account-a:1": true });
  });

});
