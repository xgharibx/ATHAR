// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const created = vi.hoisted(() => ({ count: 0 }));
const authEvents = vi.hoisted(() => ({ listeners: [] as Array<(event: string, session: unknown) => void> }));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => "web" },
  registerPlugin: () => ({}),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => {
    created.count += 1;
    return { auth: {
      getSession: async () => ({ data: { session: { user: { id: "account-a" } } }, error: null }),
      onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
        authEvents.listeners.push(cb);
        return { data: { subscription: { unsubscribe: () => {
          authEvents.listeners = authEvents.listeners.filter((l) => l !== cb);
        } } } };
      },
      signInWithOtp: async () => ({ error: null }),
    } };
  },
}));

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-public-key");
  created.count = 0;
  authEvents.listeners = [];
});
afterEach(() => vi.unstubAllEnvs());

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("the sign-in library loads only when needed", () => {
  it("a signed-out start never loads it", async () => {
    const auth = await import("@/lib/authClient");
    const seen: unknown[] = [];
    const unsub = auth.onAuthChange((session) => seen.push(session));
    expect(await auth.getSession()).toBeNull();
    expect(await auth.signOut()).toEqual({ ok: true });
    await flush();
    expect(created.count).toBe(0);
    unsub();
  });

  it("a saved session loads it after the first screen and wires the listeners", async () => {
    localStorage.setItem("sb-example-auth-token", JSON.stringify({ access_token: "a", refresh_token: "r", expires_at: 4_102_444_800, user: { id: "account-a" } }));
    const auth = await import("@/lib/authClient");
    const seen: unknown[] = [];
    auth.onAuthChange((session, event) => seen.push(event));
    // Not created synchronously, so the first render never waits for it.
    expect(created.count).toBe(0);
    await vi.waitFor(() => expect(created.count).toBe(1));
    expect(authEvents.listeners).toHaveLength(1);
    authEvents.listeners[0]("TOKEN_REFRESHED", null);
    expect(seen).toEqual(["TOKEN_REFRESHED"]);
    expect((await auth.getSession())?.user.id).toBe("account-a");
    expect(created.count).toBe(1);
  });

  it("signing in later reaches the listeners registered while signed out", async () => {
    const auth = await import("@/lib/authClient");
    const seen: string[] = [];
    const unsub = auth.onAuthChange((_session, event) => seen.push(String(event)));
    expect(await auth.signInWithEmail("person@example.com")).toEqual({ ok: true });
    expect(created.count).toBe(1);
    authEvents.listeners.forEach((l) => l("SIGNED_IN", { user: { id: "account-a" } }));
    expect(seen).toEqual(["SIGNED_IN"]);
    unsub();
    expect(authEvents.listeners).toHaveLength(0);
  });

  it("a web sign-in redirect loads it at once so the SDK can finish it", async () => {
    window.history.replaceState(null, "", "/?code=synthetic");
    try {
      const auth = await import("@/lib/authClient");
      auth.onAuthChange(() => undefined);
      await vi.waitFor(() => expect(created.count).toBe(1));
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("nothing in the app imports the library's code statically", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk("src");
    const offenders = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return /^import\s+(?!type\b)[^;]*from\s+["']@supabase\/supabase-js["']/m.test(text);
    });
    expect(offenders).toEqual([]);
  });
});
