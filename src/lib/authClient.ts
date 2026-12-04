/**
 * Athar accounts — Supabase Auth wrapper.
 *
 * Core app features remain available without sign-in. Accounts enable cloud
 * sync and Companion replies. Every export degrades to a no-op when auth isn't
 * configured (missing env vars) rather than taking local features down.
 *
 * Two providers, per the owner's choice:
 *   - Google OAuth
 *   - Email magic link (passwordless), for users without a Google account
 *
 * Platform note — the OAuth redirect differs and this is the usual thing that
 * breaks on mobile:
 *   - Web / iOS PWA: normal browser redirect back to the site origin.
 *   - Android (Capacitor): the app is a WebView on `https://localhost`, so a
 *     normal web redirect would strand the user in a browser tab that can never
 *     hand the session back. It instead redirects to our custom scheme
 *     (`app.athar://auth`), which Android's intent filter and iOS's registered
 *     URL type route back into the app for the shared native callback handler.
 */
import { Capacitor } from "@capacitor/core";
// Types only: the Supabase library (~250 KB) loads on demand (getSupabase), so
// it never weighs on the app's start. Signed-in people get it right after the
// first screen; signed-out people only when they sign in.
import type { AuthChangeEvent, Session, SupabaseClient, User } from "@supabase/supabase-js";
import { getAccountStorageOwner, normalizeAccountStorageOwner, type AccountStorageOwner } from "@/lib/accountStorageScope";
import { peekLeaderboardIdentity } from "@/lib/leaderboard";

/** Custom scheme used for native OAuth round-trips. It must match the
 *  Android intent filter, iOS URL type, and Supabase redirect allow-list. */
export const NATIVE_AUTH_REDIRECT = "app.athar://auth";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True when the project has been given Supabase credentials. When false the
 *  whole accounts feature stays invisible instead of showing broken UI. */
export function isAuthConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function sessionStorageKey(): string | null {
  if (!isAuthConfigured()) return null;
  try {
    // Keep the SDK's existing project-specific key so upgrades preserve sessions.
    return `sb-${new URL(SUPABASE_URL!).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

/**
 * Saved identity for device-local UI and storage routing only. Expiry does not
 * change ownership of offline data. Cloud requests still use getSession(),
 * which lets the SDK refresh/validate the access token.
 */
export function getCachedSession(): Session | null {
  const key = sessionStorageKey();
  if (!key) return null;
  try {
    if (typeof globalThis.localStorage === "undefined") return null;
    const serialized = globalThis.localStorage.getItem(key);
    if (!serialized) return null;
    const saved = JSON.parse(serialized) as Partial<Session> | null;
    if (!saved || typeof saved !== "object" ||
        typeof saved.access_token !== "string" || !saved.access_token ||
        typeof saved.refresh_token !== "string" || !saved.refresh_token ||
        typeof saved.expires_at !== "number" || !Number.isFinite(saved.expires_at) ||
        typeof saved.user?.id !== "string" || !saved.user.id.trim()) return null;
    return saved as Session;
  } catch {
    // Invalid/unavailable auth storage cannot authorize an account partition.
    return null;
  }
}

/** Checks persisted ownership without waiting for SDK initialization/network. */
export function getPersistedAccountStorageOwner(): AccountStorageOwner {
  return normalizeAccountStorageOwner(getCachedSession()?.user.id);
}

let _client: SupabaseClient | null = null;
let _loading: Promise<SupabaseClient> | null = null;
let nativeCallbackInstalled = false;
const nativeExchanges = new Map<string, Promise<AuthResult>>();

type AuthListener = {
  cb: (session: Session | null, event?: AuthChangeEvent) => void;
  sub?: { unsubscribe(): void };
};
/** onAuthChange subscribers, attached to the client once it exists. */
const authListeners = new Set<AuthListener>();

function attachListener(client: SupabaseClient, listener: AuthListener): void {
  if (listener.sub) return;
  const { data } = client.auth.onAuthStateChange((event, session) => listener.cb(session, event));
  listener.sub = data.subscription;
}

type NativeAuthWindow = Window & {
  __atharPendingAuthUrl?: string;
  __atharAuthCallbackReady?: boolean;
};

function finishNativeAuthCallback(url: string): void {
  const publish = (result: AuthResult) => {
    window.dispatchEvent(new CustomEvent("athar-auth-result", { detail: result }));
  };
  void completeNativeSignIn(url).then(
    publish,
    () => publish({ ok: false, error: "تعذّر إكمال تسجيل الدخول" }),
  );
}

/** One app-wide consumer. Native retains a callback until this listener is ready. */
function installNativeAuthCallback(): void {
  if (nativeCallbackInstalled || !Capacitor.isNativePlatform() || typeof window === "undefined") return;
  nativeCallbackInstalled = true;
  const authWindow = window as NativeAuthWindow;
  authWindow.addEventListener("athar-auth-callback", (event: Event) => {
    const url = (event as CustomEvent<{ url?: unknown }>).detail?.url;
    if (typeof url === "string") finishNativeAuthCallback(url);
  });
  authWindow.__atharAuthCallbackReady = true;
  const queued = authWindow.__atharPendingAuthUrl;
  delete authWindow.__atharPendingAuthUrl;
  if (typeof queued === "string") finishNativeAuthCallback(queued);
}

/**
 * Whether the auth client is needed now: a saved session to refresh, or (web)
 * a sign-in redirect in the address bar for the SDK to finish. Otherwise the
 * person is signed out, every session read is null, and the library can wait
 * until they sign in.
 */
function clientNeededNow(): boolean {
  if (_client || _loading) return true;
  const key = sessionStorageKey();
  try {
    if (key && typeof globalThis.localStorage !== "undefined" && globalThis.localStorage.getItem(key)) return true;
  } catch {
    // Unreadable storage: let the SDK decide.
    return true;
  }
  if (Capacitor.isNativePlatform() || typeof location === "undefined") return false;
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  return query.has("code") || query.has("error_description") || hash.has("access_token") || hash.has("error_description");
}

/**
 * The shared client, created on first use (the library loads then). Null when
 * accounts aren't configured; rejects if the library cannot load.
 */
export function getSupabase(): Promise<SupabaseClient | null> {
  if (!isAuthConfigured()) return Promise.resolve(null);
  installNativeAuthCallback();
  if (_client) return Promise.resolve(_client);
  _loading ??= import("@supabase/supabase-js").then(({ createClient }) => {
    const client = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: sessionStorageKey() ?? undefined,
        // On native the session arrives via our custom scheme, which Supabase's
        // URL detection can't see, so we complete the exchange by hand in
        // completeNativeSignIn() instead.
        detectSessionInUrl: !Capacitor.isNativePlatform(),
        flowType: "pkce",
      },
    });
    _client = client;
    for (const listener of authListeners) attachListener(client, listener);
    return client;
  }, (error: unknown) => {
    _loading = null;
    throw error;
  });
  return _loading;
}

/** For sign-in actions: the client, or the message to show. */
async function clientFor(): Promise<SupabaseClient | AuthResult> {
  try {
    return (await getSupabase()) ?? { ok: false, error: "الحسابات غير مُهيّأة بعد" };
  } catch {
    return { ok: false, error: "تعذّر الاتصال. تحقق من الإنترنت وحاول مجددًا" };
  }
}

function isResult(value: SupabaseClient | AuthResult): value is AuthResult {
  return typeof (value as AuthResult).ok === "boolean";
}

function redirectTarget(): string {
  if (Capacitor.isNativePlatform()) return NATIVE_AUTH_REDIRECT;
  return `${window.location.origin}/`;
}

export type AuthResult = { ok: boolean; error?: string };

/**
 * Start Google sign-in.
 *
 * On native we must NOT let Supabase navigate the WebView itself — that would
 * load Google's consent page inside the app, which Google blocks for OAuth
 * ("disallowed_useragent"). We ask for the URL only, then hand it to the system
 * browser, which is both the supported path and the one that can reach an
 * existing Google session.
 */
export async function signInWithGoogle(): Promise<AuthResult> {
  const supabase = await clientFor();
  if (isResult(supabase)) return supabase;

  const native = Capacitor.isNativePlatform();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: redirectTarget(),
      skipBrowserRedirect: native,
    },
  });
  if (error) return { ok: false, error: error.message };

  if (native && data?.url) {
    // The local AuthBridge uses ASWebAuthenticationSession on iOS and the
    // system URL handler on Android. We avoid @capacitor/browser because its
    // Android Gradle config is rejected by the project's current AGP.
    const { registerPlugin } = await import("@capacitor/core");
    const AuthBridge = registerPlugin<{ openExternal(o: { url: string }): Promise<void> }>("AuthBridge");
    try {
      await AuthBridge.openExternal({ url: data.url });
    } catch {
      return { ok: false, error: "تعذّر فتح المتصفح الآمن لتسجيل الدخول" };
    }
  }
  return { ok: true };
}

/** Whether this device offers «تسجيل الدخول عبر Apple»: the iPhone and iPad app. */
export function canSignInWithApple(): boolean {
  return Capacitor.getPlatform() === "ios";
}

type AppleSignInResult = { identityToken: string; user: string; email?: string; givenName?: string; familyName?: string };

/** A random nonce: Apple signs its SHA-256 into the token, Supabase checks it against this. */
export function makeNonce(bytes = 32): string {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return Array.from(values, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * «تسجيل الدخول عبر Apple», with the system sheet (Face ID, Hide My Email) —
 * no browser. Apple's identity token goes to Supabase, which verifies it
 * (signature, audience = the app's bundle id, nonce) and signs the person in.
 * Apple shares the name only the first time, so it is saved then.
 */
export async function signInWithApple(): Promise<AuthResult> {
  if (!isAuthConfigured()) return { ok: false, error: "الحسابات غير مُهيّأة بعد" };
  if (!canSignInWithApple()) return { ok: false, error: "تسجيل الدخول عبر Apple متاح في تطبيق iPhone" };
  // Start loading the library while the Apple sheet is up.
  const client = clientFor();

  const nonce = makeNonce();
  let apple: AppleSignInResult;
  try {
    const { registerPlugin } = await import("@capacitor/core");
    const AppleSignIn = registerPlugin<{ signIn(o: { nonce: string }): Promise<AppleSignInResult> }>("AppleSignIn");
    apple = await AppleSignIn.signIn({ nonce });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    // Closing the sheet is the person's choice, not an error.
    if (code === "CANCELED") return { ok: false };
    return { ok: false, error: "تعذّر تسجيل الدخول عبر Apple. حاول مجددًا" };
  }

  const supabase = await client;
  if (isResult(supabase)) return supabase;
  const { error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: apple.identityToken, nonce });
  if (error) return { ok: false, error: error.message };

  const fullName = [apple.givenName, apple.familyName].filter(Boolean).join(" ").trim();
  if (fullName) {
    await supabase.auth.updateUser({ data: { full_name: fullName, name: fullName } }).catch(() => {});
  }
  return { ok: true };
}

/** Send a passwordless magic link. */
export async function signInWithEmail(email: string): Promise<AuthResult> {
  if (!isAuthConfigured()) return { ok: false, error: "الحسابات غير مُهيّأة بعد" };
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { ok: false, error: "أدخل بريدًا إلكترونيًا صحيحًا" };
  }
  const supabase = await clientFor();
  if (isResult(supabase)) return supabase;
  const { error } = await supabase.auth.signInWithOtp({
    email: trimmed,
    options: { emailRedirectTo: redirectTarget() },
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Finish a native sign-in from the deep link the system browser returns to.
 * Accept only a PKCE authorization code. This client is explicitly configured
 * for PKCE, so accepting bearer tokens from a custom-scheme URL would let any
 * app or webpage open this app as a different Supabase user.
 */
export function completeNativeSignIn(url: string): Promise<AuthResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
    if (parsed.protocol !== "app.athar:" || parsed.hostname !== "auth" ||
        parsed.port || parsed.username || parsed.password ||
        (parsed.pathname !== "" && parsed.pathname !== "/")) {
      return Promise.resolve({ ok: false, error: "رابط الدخول غير صالح" });
    }
  } catch {
    return Promise.resolve({ ok: false, error: "رابط الدخول غير صالح" });
  }

  const existing = nativeExchanges.get(url);
  if (existing) return existing;
  // Defer the exchange until the map owns it: creating the client also drains
  // an early native callback and must share this same one-time-code exchange.
  const exchange = Promise.resolve().then(() => exchangeNativeSignIn(parsed));
  nativeExchanges.set(url, exchange);
  void exchange.then((result) => {
    if (!result.ok) nativeExchanges.delete(url);
    // Bound successful callback retention; tokens are kept only in memory.
    while (nativeExchanges.size > 32) nativeExchanges.delete(nativeExchanges.keys().next().value!);
  }, () => {
    nativeExchanges.delete(url);
  });
  return exchange;
}

async function exchangeNativeSignIn(parsed: URL): Promise<AuthResult> {
  const supabase = await clientFor();
  if (isResult(supabase)) return supabase;
  try {
    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ""));
    if (parsed.searchParams.has("error") || parsed.searchParams.has("error_description") ||
        hash.has("error") || hash.has("error_description")) {
      return { ok: false, error: "تعذّر تسجيل الدخول" };
    }
    const code = parsed.searchParams.get("code");
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }
    return { ok: false, error: "رابط الدخول غير مكتمل" };
  } catch {
    return { ok: false, error: "تعذّر إكمال تسجيل الدخول" };
  }
}

export async function signOut(): Promise<AuthResult> {
  // Signed out already when there is no client and no saved session.
  if (!isAuthConfigured() || !clientNeededNow()) return { ok: true };
  const supabase = await clientFor();
  if (isResult(supabase)) return supabase.error ? supabase : { ok: true };
  const { error } = await supabase.auth.signOut();
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

const SESSION_READ_TIMEOUT_MS = 5_000;

export async function getSession(): Promise<Session | null> {
  if (!isAuthConfigured()) return null;
  // Signed out with nothing to finish: the SDK would answer null too.
  if (!clientNeededNow()) return null;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const { data, error } = await Promise.race([
      getSupabase().then((supabase) => supabase
        ? supabase.auth.getSession()
        : { data: { session: null }, error: null }),
      new Promise<never>((_resolve, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("تعذّر التحقق من جلسة الحساب")),
          SESSION_READ_TIMEOUT_MS,
        );
      }),
    ]);
    if (error) throw error;
    return data.session ?? null;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

/** Subscribe to sign-in/sign-out. Returns an unsubscribe function. */
export function onAuthChange(cb: (session: Session | null, event?: AuthChangeEvent) => void): () => void {
  if (!isAuthConfigured()) return () => {};
  installNativeAuthCallback();
  const listener: AuthListener = { cb };
  authListeners.add(listener);
  if (_client) attachListener(_client, listener);
  // A saved session (or a web sign-in redirect) needs the client now, to
  // refresh it; the load runs after the first screen, never before it.
  else if (clientNeededNow()) void getSupabase().catch(() => undefined);
  return () => {
    authListeners.delete(listener);
    listener.sub?.unsubscribe();
  };
}

/** A friendly display name for the signed-in user. */
export function displayNameOf(user: User | null | undefined): string {
  if (!user) return "";
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const name = typeof meta?.full_name === "string" ? meta.full_name
    : typeof meta?.name === "string" ? meta.name
    : "";
  return name || user.email || "حسابي";
}

/**
 * Permanently delete the account and all its synced rows.
 *
 * Google Play REQUIRES an in-app path to account deletion for any app that
 * offers account creation, so this is not optional polish. Deleting an auth
 * user needs the service-role key, which must never ship in a client bundle —
 * so this calls an edge function that performs the delete server-side.
 */
export async function deleteAccount(expectedUserId: string): Promise<AuthResult> {
  if (!isAuthConfigured()) return { ok: false, error: "الحسابات غير مُهيّأة بعد" };
  const confirmedUserId = expectedUserId.trim();
  if (!confirmedUserId) return { ok: false, error: "تعذّر التحقق من الحساب" };
  let session: Session | null;
  try {
    session = await getSession();
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "تعذّر التحقق من جلسة الحساب",
    };
  }
  if (!session?.access_token) return { ok: false, error: "لست مسجّل الدخول" };
  const token = session.access_token;
  const userId = session.user?.id?.trim();
  if (!userId || userId !== confirmedUserId) {
    return { ok: false, error: "تغيّر الحساب المحدد. راجعه ثم أعد المحاولة." };
  }
  const expectedOwner = normalizeAccountStorageOwner(userId);
  if (getAccountStorageOwner() !== expectedOwner || getPersistedAccountStorageOwner() !== expectedOwner) {
    return { ok: false, error: "جارٍ تبديل الحساب. انتظر لحظة ثم أعد المحاولة." };
  }

  try {
    const supabase = await getSupabase();
    if (!supabase) return { ok: false, error: "الحسابات غير مُهيّأة بعد" };
    const { error } = await supabase.functions.invoke("delete-account", {
      headers: { Authorization: `Bearer ${token}` },
      body: { leaderboardIdentity: peekLeaderboardIdentity() },
    });
    if (error) return { ok: false, error: error.message };
    // The user may switch accounts while the delete request is in flight. Do
    // not sign out that newly active account when the old request completes.
    const activeSession = await getSession().catch(() => null);
    if (activeSession?.user?.id === confirmedUserId &&
        getAccountStorageOwner() === expectedOwner &&
        getPersistedAccountStorageOwner() === expectedOwner) {
      await supabase.auth.signOut();
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "تعذّر حذف الحساب" };
  }
}
