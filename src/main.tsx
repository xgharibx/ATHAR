// First: on iPhone, data files are stored packed and unpacked as they are read (packedData.ts).
import "@/lib/packedData";
import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast, Toaster } from "react-hot-toast";
import { SwipeBanner } from "@/components/ui/SwipeBanner";
import { AppRouter } from "@/components/AppRouter";

// Must run before any module that validates data.
import "@/lib/validationConfig";
// Android's back button asks the page what back means (window.__atharBack).
import { closeEverything } from "@/lib/backStack";
import { startAppHistory } from "@/lib/appHistory";
import App from "./App";
import "./styles/fonts.css";
import "./styles/globals.css";
import "./styles/ufuq.css";
import "./styles/press.css";
import "./styles/shape.css";
import "./pwa";
import { installAppShellBehaviour } from "@/lib/appShellBehaviour";
import { loadStoreIdentity } from "@/lib/storeIdentity";
import { setPendingNotificationAction } from "@/lib/reminders";
import { parseWebReminderActionFragment } from "@/lib/webReminderActions";
import { markStartupReady } from "@/lib/startup";
import { startKeyboardInset } from "@/lib/keyboardInset";
import { startNativeVault } from "@/lib/nativeVault";
import { DESIGN_BOOTSTRAP_STORAGE_KEY } from "@/lib/design";
import { applyTextZoom } from "@/lib/textZoom";
import { nativePlatform } from "@/lib/nativeUI";
import { keepGoodCopies, repairAllSaves, takeRecoveryNotes } from "@/lib/safePersist";
import { keepHifzInStep } from "@/hifz2/inStep";

const APP_RUNTIME_VERSION = (import.meta.env.VITE_RUNTIME_VERSION as string | undefined) ?? "local-dev";
const APP_RUNTIME_VERSION_KEY = "noor_app_runtime_version";
const ROOT_INSTANCE_KEY = "noor_react_root_instance";

type AuthNoticeWindow = Window & { __atharNativeAuthNoticeInstalled?: boolean };
const authNoticeWindow = window as AuthNoticeWindow;
if (!authNoticeWindow.__atharNativeAuthNoticeInstalled) {
  authNoticeWindow.__atharNativeAuthNoticeInstalled = true;
  authNoticeWindow.addEventListener("athar-auth-result", (event: Event) => {
    const result = (event as CustomEvent<{ ok?: boolean; error?: string }>).detail;
    if (result?.ok) toast.success("تم تسجيل الدخول بنجاح");
    else toast.error(result?.error ?? "تعذّر تسجيل الدخول. يمكنك المحاولة مجددًا.");
  });
}

type ErrorBoundaryState = { hasError: boolean; message: string };

/** Set when the app crashed: its saves are then not kept as the last good copies. */
let appCrashed = false;

/**
 * Tells the person once when saved data had to be repaired as it loaded
 * (src/lib/safePersist.ts), and keeps the saves the app started from as the
 * last good copies once it has run a while without a crash.
 */
function watchSavedData(): void {
  const report = () => {
    const notes = takeRecoveryNotes();
    if (!notes.length) return;
    const restored = notes.some((n) => n.how === "backup");
    toast(
      restored
        ? "تعذّرت قراءة جزء من بياناتك المحفوظة، فاستُعيدت آخر نسخة سليمة منها."
        : "تعذّرت قراءة جزء من بياناتك المحفوظة، فعاد إلى وضعه الأول وبقي الباقي كما هو.",
      { id: "saved-data-repaired", duration: 7000 },
    );
  };
  window.setTimeout(report, 4000);
  window.setTimeout(() => {
    report();
    if (!appCrashed) keepGoodCopies();
  }, 20000);
}

class AppErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message ?? "حدث خطأ غير متوقع" };
  }

  componentDidCatch(error: Error) {
    appCrashed = true;
    // B9: Stable root — capture the offending error so we can log a single
    //     diagnostic line. The duplicate-root symptom was caused by external
    //     integrations re-running this module, which used to call
    //     `createRoot` again on the same container — React then fires
    //     "removeChild" while tearing down the previous root. Guarding the
    //     singleton + module-level mount below eliminates that.
    console.error("App runtime error:", error);
    markStartupReady();
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen-safe flex items-center justify-center p-6" dir="rtl">
        <div className="glass rounded-3xl p-6 max-w-md w-full border border-(--stroke)">
          <div className="text-lg font-semibold">تعذر عرض التطبيق</div>
          <div className="mt-2 text-sm opacity-75 leading-7">
            تم اكتشاف خطأ أثناء تحميل الواجهة. جرّب التحديث أولًا، فإن تكرر فأصلِح البيانات المحفوظة: تعود آخر نسخة سليمة منها، وتبقى الحالية محفوظة جانبًا.
          </div>
          <div className="mt-2 text-xs opacity-60 wrap-break-word">{this.state.message}</div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="px-4 py-3 rounded-2xl bg-(--card) border border-(--stroke) min-h-[44px]" onClick={() => globalThis.location.reload()}>
              تحديث الصفحة
            </button>
            <button type="button"
              className="px-4 py-3 rounded-2xl bg-(--card) border border-(--stroke) min-h-[44px]"
              onClick={() => {
                repairAllSaves();
                globalThis.location.reload();
              }}
            >
              إصلاح البيانات المحفوظة
            </button>
          </div>
          <button type="button"
            className="mt-3 text-xs opacity-60 underline min-h-[44px]"
            onClick={() => {
              if (!globalThis.confirm("سيُحذف كل ما حفظه التطبيق على هذا الجهاز: التقدّم والمفضلة والإعدادات. هل تريد البدء من جديد؟")) return;
              localStorage.clear();
              globalThis.location.reload();
            }}
          >
            البدء من جديد
          </button>
        </div>
      </div>
    );
  }
}

// GitHub Pages SPA fallback support:
// public/404.html redirects to /ATHAR/?p=<encoded_path>
// This rewrites the URL back to the real route so React Router can render it.
try {
  const seenVersion = localStorage.getItem(APP_RUNTIME_VERSION_KEY);
  if (seenVersion !== APP_RUNTIME_VERSION) {
    localStorage.setItem(APP_RUNTIME_VERSION_KEY, APP_RUNTIME_VERSION);
    sessionStorage.removeItem("noor_preload_recover_once");
  }

  const url = new URL(globalThis.location.href);
  const p = url.searchParams.get("p");
  if (p) {
    const decoded = decodeURIComponent(p);
    const next = `${import.meta.env.BASE_URL.replace(/\/$/, "")}${decoded}`;
    globalThis.history.replaceState(null, "", next);
  }
} catch {
  // ignore
}

// A service-worker notification can open the app from a cold start. Buffer its
// validated action before React mounts, then remove the one-use payload from
// the visible URL so a refresh cannot replay it.
try {
  const action = parseWebReminderActionFragment(globalThis.location.hash);
  if (action) {
    const url = new URL(globalThis.location.href);
    url.hash = "";
    globalThis.history.replaceState(globalThis.history.state, "", url.toString());
    setPendingNotificationAction({
      actionId: action.action,
      route: action.route,
      extra: action,
      notification: { title: action.title, body: action.body },
    });
  }
} catch {
  // Invalid or unavailable browser state must not prevent app startup.
}

globalThis.addEventListener("vite:preloadError", () => {
  try {
    const key = "noor_preload_recover_once";
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      globalThis.location.reload();
    }
  } catch {
    globalThis.location.reload();
  }
});

globalThis.addEventListener("unhandledrejection", (event) => {
  console.error("Unhandled promise rejection:", event.reason);
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 60, retry: 1 }
  }
});
keepHifzInStep(queryClient);

// How the phone opened the app (AtharActivity.LaunchRoute; AtharBridgeViewController on iPhone).
// A widget tap on a closed Android app: start on the widget's page instead of
// drawing the home screen first and then jumping. Reopened after the phone had
// closed it by itself: start where it was.
let reopened = false;
try {
  const launch = (window as unknown as { AtharLaunch?: { take(): string; reopened?(): boolean } }).AtharLaunch;
  reopened = launch?.reopened?.() === true;
  const launchRoute = launch?.take();
  if (launchRoute && /^\/[A-Za-z0-9/_-]*(\?[A-Za-z0-9_=&-]*)?$/.test(launchRoute) && window.location.pathname === "/") {
    window.history.replaceState(window.history.state, "", launchRoute);
    // The app hands the same address over once more when it is on the screen: it has been answered.
    (window as unknown as { __atharLaunched?: string }).__atharLaunched = launchRoute;
  }
} catch {
  // No bridge (a browser): nothing to do.
}

// What lies beneath each screen, from the first one on: back is never a dead end (appHistory.ts).
startAppHistory({ app: nativePlatform() !== "web", reopened, onOpenedFromOutside: closeEverything });

// On Capacitor Android, BASE_URL is "./" which breaks React Router (routes won't match).
// Use "/" as basename for Capacitor, otherwise use Vite's BASE_URL (handles GitHub Pages /ATHAR/).
const isCapacitorRuntime = !!(globalThis as unknown as Record<string, unknown>).Capacitor;
const routerBasename = isCapacitorRuntime
  ? "/"
  : (import.meta.env.BASE_URL as string);

// B9: Singleton React root. Only create the root once per page — calling
//     createRoot on the same container twice (HMR re-execution, embedded
//     scripts, etc.) triggers `NotFoundError: Failed to execute 'removeChild'`
//     and the "createRoot … Container already in use" warning. Cache the root
//     instance on window and bail out if it's already mounted.
const rootContainer = document.getElementById("root");
if (rootContainer) {
  const previouslyRenderedChild = rootContainer.firstElementChild;
  // After a hard reload React clears the container; only guard against a
  // re-entry while the previous React tree is still attached.
  const rootAlreadyMounted =
    !!previouslyRenderedChild &&
    previouslyRenderedChild.hasAttribute("data-react-root");

  const existingRoot = (window as unknown as Record<string, unknown>)[ROOT_INSTANCE_KEY] as
    | ReactDOM.Root
    | undefined;

  if (!existingRoot && !rootAlreadyMounted) {
    // Mark the container so a duplicate import can detect it and not
    // re-mount a second tree on top of the live one.
    const sentinel = document.createElement("div");
    sentinel.setAttribute("data-react-root", "true");
    sentinel.style.display = "contents";
    rootContainer.appendChild(sentinel);

    // Suppress browser-only affordances (page pinch-zoom, double-tap zoom) on
    // touch devices, so the app does not behave like a web page inside itself.
    installAppShellBehaviour();
    // The phone's font size, for the few styles that must know it (textZoom.ts).
    applyTextZoom();
    // "ios" | "android" | "web": what the styles adapt to (the iPhone's card stack…).
    document.documentElement.dataset.platform = nativePlatform();
    // On Android the bars of «أفق» are the same glass with nothing blurred behind it (ufuq.css): a phone's chip
    // had to put the whole screen together twice more, for every step of a scroll, to blur what passes under them.
    if (/android/i.test(navigator.userAgent)) document.documentElement.dataset.glass = "plain";
    // In «أفق», its garden (code and drawing worker) starts loading with the
    // app instead of after the first screen, so it is ready sooner.
    try {
      const remembered = JSON.parse(localStorage.getItem(DESIGN_BOOTSTRAP_STORAGE_KEY) ?? "null") as { design?: string; look?: string } | null;
      if (remembered?.design === "ufuq" && remembered.look !== "plain") {
        void import("@/components/ufuq/ufuqLazy").then((m) => m.preloadUfuq()).catch(() => undefined);
      }
    } catch {
      // Storage unavailable: the garden loads as the shell draws, as before.
    }
    // Learn which store this build is for before anyone can tap share or an
    // update prompt; both read it. Never blocks startup and never throws.
    void loadStoreIdentity();
    // Copy must work the same in a phone WebView as in a browser.
    void import("@/lib/clipboardFallback").then((m) => m.installClipboardFallback());
    // Every Hijri date follows the person's adjustment (Settings › الصلاة).
    void import("@/lib/hijriOffsetSync").then((m) => m.startHijriOffsetSync());
    // Sharing and web links use the phone's own share menu and in-app browser.
    void import("@/lib/shareTargets").then((m) => m.installNativeWebShare());
    void import("@/lib/inAppBrowser").then((m) => m.installInAppBrowserLinks());

    // Head start for the shorts feed: fetching YouTube's IFrame API was measured at
    // ~900ms and only began once the feed opened. Doing it when the browser is idle,
    // a few seconds after launch, means it is usually done before the first tap, and
    // it never competes with first paint.
    const warm = () => void import("@/lib/youtubePlayer").then((m) => m.warmYouTubeApi()).catch(() => undefined);
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    window.setTimeout(() => (idle ? idle(warm, { timeout: 4000 }) : warm()), 3500);

    // Phones: the Madina mushaf's page fonts come after install, in the background (madinaAutoDownload.ts).
    if ((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) void import("@/quran2/data/madinaAutoDownload").then((m) => m.startMadinaAutoDownload()).catch(() => undefined);

    // Bars pinned to the bottom lift above the iPhone keyboard (see keyboardInset.ts).
    startKeyboardInset();
    // A native copy of what the app saves, so a cleared web storage can be restored (see nativeVault.ts).
    startNativeVault();

    watchSavedData();

    const root = ReactDOM.createRoot(sentinel);
    (window as unknown as Record<string, unknown>)[ROOT_INSTANCE_KEY] = root;
    root.render(
      <React.StrictMode>
        <AppErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <AppRouter basename={routerBasename}>
              <App />
              <Toaster
                position="top-center"
                toastOptions={{
                  duration: 3000,
                  style: {
                    background: "color-mix(in srgb, var(--bg) 88%, var(--fg))",
                    color: "var(--fg)",
                    border: "1px solid var(--stroke)",
                    borderRadius: "20px",
                    direction: "rtl",
                    fontSize: "0.875rem",
                    fontWeight: 500,
                    padding: "12px 16px",
                    minWidth: "min(340px, calc(100vw - 32px))",
                    boxShadow: "0 12px 36px rgba(0,0,0,.32)",
                    backdropFilter: "blur(20px) saturate(1.6)",
                  },
                  success: {
                    iconTheme: {
                      primary: "var(--ok)",
                      secondary: "color-mix(in srgb, var(--bg) 88%, var(--fg))",
                    },
                  },
                  error: {
                    iconTheme: {
                      primary: "var(--danger)",
                      secondary: "color-mix(in srgb, var(--bg) 88%, var(--fg))",
                    },
                  },
                }}
              >
                {(t) => <SwipeBanner t={t} />}
              </Toaster>
            </AppRouter>
          </QueryClientProvider>
        </AppErrorBoundary>
      </React.StrictMode>
    );
  }
}

/**
 * Catch notification taps that land during cold start.
 *
 * Tapping a notification (or one of its action buttons) launches the app, and
 * the plugin emits `localNotificationActionPerformed` while the WebView is
 * still booting — well before App.tsx mounts its listener. Those events are not
 * queued, so the very tap that opened the app used to be dropped and the user
 * just landed on the home screen instead of the thing being reminded about.
 *
 * This registers as early as possible and dispatches to the router-aware
 * handler when it is ready, buffering only while the app shell is mounting.
 */
void (async () => {
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (!Capacitor.isNativePlatform()) return;
    const [{ LocalNotifications }, { dispatchNativeNotificationAction }] = await Promise.all([
      import("@capacitor/local-notifications"),
      import("@/lib/reminders"),
    ]);
    await LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
      const extra = action.notification.extra as Record<string, unknown> | undefined;
      const route = typeof extra?.route === "string" ? (extra.route as string) : undefined;
      // Keep the action extras and original notification so cold-start prayer
      // logging and snooze scheduling have the same data as the warm listener.
      dispatchNativeNotificationAction({ actionId: action.actionId, route, extra, notification: action.notification });
    });
  } catch {
    // Non-fatal: the in-app listener still covers warm taps.
  }
})();
