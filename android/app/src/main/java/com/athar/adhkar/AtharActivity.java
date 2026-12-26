package com.athar.adhkar;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import androidx.activity.BackEventCompat;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.google.android.material.color.DynamicColors;

public class AtharActivity extends BridgeActivity {

    /** Route requested by a widget tap, injected once the web app is ready. */
    private String pendingRoute;
    /** Invalidates retries queued for an older widget tap. */
    private long routeDeliveryGeneration;

    /** OAuth callback URL (app.athar://auth?...) captured from the intent that
     *  brought us back from the system browser, handed to JS once it's ready. */
    private String pendingAuthUrl;

    /**
     * Android closed Athar by itself while it was out of sight, and brings it
     * back: the page opens on what was open in it (src/lib/lastOpen.ts). Closed
     * by the person, there is no saved state, and it starts at the home.
     */
    private boolean reopened;
    private LaunchRoute launch;

    /** Skip the cold-start onResume; React's initial effects already sync schedules. */
    private boolean hasResumed;
    private boolean authDeliveryInProgress;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 11C: Install AndroidX SplashScreen compat — required for Android 12+ splash
        //      to transition correctly (prevents black flash and respects postSplashScreenTheme)
        SplashScreen.installSplashScreen(this);
        reopened = savedInstanceState != null;
        // The phone's own colours for what the system draws (selection menu,
        // pickers, dialogs): from the wallpaper on Android 12 and later.
        DynamicColors.applyToActivityIfAvailable(this);
        registerPlugin(WidgetRefreshPlugin.class);
        registerPlugin(AuthBridgePlugin.class);
        registerPlugin(ShareBridgePlugin.class);
        registerPlugin(QuietChannelPlugin.class);
        registerPlugin(StoreInfoPlugin.class);
        registerPlugin(CompassPlugin.class);
        registerPlugin(NativeHapticsPlugin.class);
        registerPlugin(QuranAudioPlugin.class);
        registerPlugin(PrayerActivityPlugin.class);
        registerPlugin(StoreReviewPlugin.class);
        registerPlugin(AppLockPlugin.class);
        registerPlugin(InAppUpdatePlugin.class);
        registerPlugin(AppIconPlugin.class);
        registerPlugin(PrayerTopUpPlugin.class);
        registerPlugin(VoiceTasbeehPlugin.class);
        registerPlugin(AppShortcutsPlugin.class);
        registerPlugin(AskDoorsPlugin.class);
        registerPlugin(AskVoicePlugin.class);
        registerPlugin(AdhanAlarmPlugin.class);
        registerPlugin(PrayerSilencePlugin.class);
        registerPlugin(LocationAccessPlugin.class);
        registerPlugin(ScreenAwakePlugin.class);
        registerPlugin(InAppBrowserPlugin.class);
        registerPlugin(NotificationActionsPlugin.class);
        registerPlugin(SystemSettingsPlugin.class);
        registerPlugin(NativeUIPlugin.class);
        registerPlugin(EarPlugin.class);
        registerPlugin(PocketPlugin.class);
        super.onCreate(savedInstanceState);

        // Ask once a day, in the background, whether a newer version has been
        // published — the people who need telling are the ones not opening the
        // app, so an in-app check alone never reaches them.
        UpdateCheckWorker.schedule(this);
        PrayerTopUp.ensureScheduled(this);

        // (Reopened, the intent is still the one Athar was first started with: it has been answered.)
        if (!reopened) pendingRoute = isReturnFromFeedback(getIntent()) ? "/" : readRoute(getIntent());
        pendingAuthUrl = readAuthUrl(getIntent());

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            // Android 13 and later: while the back gesture is held, the sheet or
            // panel on top follows it, and with none open the screen itself
            // (src/lib/backStack.ts), as the system's own do.
            @Override
            public void handleOnBackProgressed(@NonNull BackEventCompat backEvent) {
                previewBack(backEvent.getProgress() + (backEvent.getSwipeEdge() == BackEventCompat.EDGE_LEFT ? ",'left'" : ",'right'"));
            }

            @Override
            public void handleOnBackCancelled() {
                previewBack("'cancel'");
            }

            @Override
            public void handleOnBackPressed() {
                handleAtharBackPressed();
            }
        });
    }

    /**
     * A widget tap on a closed app: the page reads its route before it first
     * draws (src/main.tsx), so Athar opens straight on it instead of showing
     * the home screen and then jumping. The bridge is added before the web
     * view loads anything.
     */
    @Override
    protected void load() {
        WebView webView = findViewById(com.getcapacitor.android.R.id.webview);
        launch = new LaunchRoute(reopened || isReturnFromFeedback(getIntent()) ? null : readRoute(getIntent()), reopened);
        if (webView != null) webView.addJavascriptInterface(launch, "AtharLaunch");
        // The saved-data copy, for the page to fill back a web storage the
        // system cleared, before any of the app's code reads it (index.html).
        if (webView != null) webView.addJavascriptInterface(new VaultBridge(getApplicationContext()), "AtharVault");
        if (webView != null) {
            // The phone's font size. Left alone, Android's web view multiplies
            // every text by it without bound (at 200% even text that must fit a
            // box, as a Madina page line, comes out twice as wide). Athar follows
            // it up to TextZoom.MAX_PERCENT; its own «حجم النص» enlarges the
            // reading text further. The page is told the zoom (src/lib/textZoom.ts).
            float fontScale = getResources().getConfiguration().fontScale;
            int zoom = TextZoom.percentFor(fontScale);
            webView.getSettings().setTextZoom(zoom);
            webView.addJavascriptInterface(new TextZoom(zoom, fontScale), "AtharText");
        }
        super.load();
    }

    /** The text zoom the web view uses, for the page (read once, at start). */
    static final class TextZoom {
        /** The largest zoom the app's screens are laid out for. */
        static final int MAX_PERCENT = 130;
        private final int zoom;
        private final float system;

        TextZoom(int zoom, float system) {
            this.zoom = zoom;
            this.system = system;
        }

        /** The phone's font size, as a percent the web view applies: never above MAX_PERCENT. */
        static int percentFor(float fontScale) {
            if (Float.isNaN(fontScale) || fontScale <= 0f) return 100;
            return Math.max(80, Math.min(MAX_PERCENT, Math.round(fontScale * 100f)));
        }

        @android.webkit.JavascriptInterface
        public int zoom() {
            return zoom;
        }

        /** The phone's own font size (1 = default), before the cap. */
        @android.webkit.JavascriptInterface
        public float system() {
            return system;
        }
    }

    /** Hands the saved-data copy to the page (read once, at start). */
    static final class VaultBridge {
        private final android.content.Context context;

        VaultBridge(android.content.Context context) {
            this.context = context;
        }

        @android.webkit.JavascriptInterface
        public String dump() {
            return NativeUIPlugin.NativeVault.readAll(context);
        }
    }

    /** Tells the page how it was opened: hands it the launch route, once, and whether the phone reopens it. */
    static final class LaunchRoute {
        private String route;
        private boolean taken;
        private final boolean reopened;

        LaunchRoute(String route, boolean reopened) {
            this.route = route;
            this.reopened = reopened;
        }

        /** A widget touched while Athar is being reopened: its page is the one to open, if the page has not started yet. */
        synchronized void offer(String route) {
            if (!taken && route != null) this.route = route;
        }

        @android.webkit.JavascriptInterface
        public boolean reopened() {
            return reopened;
        }

        @android.webkit.JavascriptInterface
        public synchronized String take() {
            String value = route;
            route = null;
            taken = true;
            return value == null ? "" : value;
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (isReturnFromFeedback(intent)) {
            // Launch the app home without touching the OAuth callback handler.
            routeDeliveryGeneration++;
            pendingRoute = "/";
            injectPendingRoute();
        } else {
            handleWidgetRoute(intent);
        }
        String authUrl = readAuthUrl(intent);
        if (authUrl != null) {
            pendingAuthUrl = authUrl;
            // Warm start: the WebView already exists, so hand it over now.
            deliverPendingAuthUrl();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        RecitationDownloadWorker.appVisible = true;
        injectPendingRoute();
        deliverPendingAuthUrl();
        if (hasResumed) dispatchReminderScheduleResume();
        hasResumed = true;
    }

    /**
     * Android does not include Capacitor's App plugin in this build. Notify the
     * web layer on each warm resume so it can re-check OS permissions and rebuild
     * enabled reminder schedules without requesting permission in the background.
     */
    private void dispatchReminderScheduleResume() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        webView.evaluateJavascript(
            "window.dispatchEvent(new Event('athar-app-resume'))",
            null
        );
    }

    /** Strict matching for the public feedback page's open-app link. */
    private static boolean isReturnFromFeedback(Intent intent) {
        if (intent == null) return false;
        android.net.Uri uri = intent.getData();
        if (uri == null) return false;
        String path = uri.getPath();
        return "app.athar".equals(uri.getScheme())
            && "open".equals(uri.getHost())
            && uri.getPort() == -1
            && uri.getUserInfo() == null
            && (path == null || path.isEmpty() || "/".equals(path));
    }

    /** The OAuth callback, or null for any other intent. */
    private static String readAuthUrl(Intent intent) {
        if (intent == null) return null;
        android.net.Uri data = intent.getData();
        if (data == null) return null;
        String path = data.getPath();
        if (!"app.athar".equals(data.getScheme()) || !"auth".equals(data.getHost())
                || data.getPort() != -1 || data.getUserInfo() != null
                || (path != null && !path.isEmpty() && !"/".equals(path))) return null;
        return data.toString();
    }

    /**
     * Hand the OAuth callback to the web layer as a DOM event. Retries briefly
     * because on a cold start the browser can return before React has mounted;
     * without that the user would sign in successfully and land back signed out.
     */
    private void deliverPendingAuthUrl() {
        final String url = pendingAuthUrl;
        if (url == null || authDeliveryInProgress) return;
        authDeliveryInProgress = true;

        final Handler handler = new Handler(Looper.getMainLooper());
        final int[] attempts = {0};
        final String quotedUrl = org.json.JSONObject.quote(url);

        Runnable attempt = new Runnable() {
            @Override
            public void run() {
                if (!url.equals(pendingAuthUrl)) {
                    authDeliveryInProgress = false;
                    deliverPendingAuthUrl();
                    return;
                }
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    if (attempts[0]++ < 25) handler.postDelayed(this, 400);
                    else authDeliveryInProgress = false;
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){" +
                        "if(!window.__atharAuthCallbackReady){" +
                            "window.__atharPendingAuthUrl=" + quotedUrl + ";return 'wait';}" +
                        "delete window.__atharPendingAuthUrl;" +
                        "window.dispatchEvent(new CustomEvent('athar-auth-callback',{detail:{url:" + quotedUrl + "}}));" +
                        "return 'ok';" +
                    "})()",
                    value -> {
                        if ("\"ok\"".equals(value)) {
                            if (url.equals(pendingAuthUrl)) pendingAuthUrl = null;
                            authDeliveryInProgress = false;
                            deliverPendingAuthUrl();
                        } else if (attempts[0]++ < 25) {
                            handler.postDelayed(this, 400);
                        } else authDeliveryInProgress = false;
                    }
                );
            }
        };
        handler.post(attempt);
    }

    @Override
    public void onStop() {
        super.onStop();
        // A new app icon is switched in only once Athar is off screen, since
        // some launchers close an app whose launcher entry changes.
        AppIconPlugin.applyPending(this);
    }

    @Override
    public void onPause() {
        super.onPause();
        // The user is likely heading to the home screen — make sure every
        // widget repaints with the freshest data the web app just synced.
        RecitationDownloadWorker.appVisible = false;
        WidgetUpdater.updateAll(this);
        // And Athar on a Wear OS watch.
        WearSync.sendPrayer(this);
    }

    private String readRoute(Intent intent) {
        if (intent == null) return null;
        String linked = readSharedLink(intent);
        if (linked != null) return linked;
        String route = intent.getStringExtra(AtharWidgetProvider.EXTRA_ROUTE);
        // Only accept simple absolute in-app paths (defense in depth — the
        // extra is only ever set by our own widgets).
        if (route != null && route.matches("/[a-zA-Z0-9/_-]*")) return WidgetRoutes.resolve(this, route);
        return null;
    }

    /** Where a sheikh's answer to a recitation is taken in (src/hifz2/pages/Radd.tsx). */
    private static final String ANSWER = "/quran/hifz/radd";

    /**
     * A shared hadith link (https://www.athark.org/hadith/bukhari/1) as its in-app path, or null. And a sheikh's
     * answer, which stands in the link itself: https://www.athark.org/radd/#…, or from the browser's button
     * app.athar://open/quran/hifz/radd?d=….
     */
    static String readSharedLink(Intent intent) {
        android.net.Uri uri = intent.getData();
        if (uri == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        String host = uri.getHost();
        String path = uri.getPath();
        if ("app.athar".equals(uri.getScheme()) && "open".equals(host) && ANSWER.equals(path)) return answer(uri.getQueryParameter("d"));
        if (!"https".equals(uri.getScheme()) || uri.getPort() != -1 || uri.getUserInfo() != null) return null;
        if (!"www.athark.org".equals(host) && !"athark.org".equals(host)) return null;
        if (path != null && path.matches("/radd/?")) return answer(uri.getFragment());
        if (path == null || !path.matches("/hadith(/[a-z]+(/[0-9]+)?)?/?")) return null;
        return path.endsWith("/") && path.length() > 1 ? path.substring(0, path.length() - 1) : path;
    }

    /** Only the letters such an answer is written in: nothing else comes near the page. */
    private static String answer(String data) {
        return data != null && data.matches("[A-Za-z0-9_-]{8,20000}") ? ANSWER + "?d=" + data : null;
    }

    /** Capture and deliver a widget route immediately when a warm intent arrives. */
    void handleWidgetRoute(Intent intent) {
        routeDeliveryGeneration++;
        pendingRoute = readRoute(intent);
        if (launch != null) launch.offer(pendingRoute);
        injectPendingRoute();
    }

    /**
     * Navigate the SPA to the widget-requested route once React has mounted.
     * Retries briefly on cold start until the app shell is on screen.
     */
    private void injectPendingRoute() {
        final String route = pendingRoute;
        if (route == null) return;
        pendingRoute = null;
        final long generation = routeDeliveryGeneration;

        final Handler handler = new Handler(Looper.getMainLooper());
        final int[] attempts = {0};

        Runnable attempt = new Runnable() {
            @Override
            public void run() {
                if (generation != routeDeliveryGeneration) return;
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    if (attempts[0]++ < 20) handler.postDelayed(this, 400);
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){" +
                        "var r=document.querySelector('#root');" +
                        "if(!r||!r.firstChild){return 'wait';}" +
                        // Opened on it from the start (src/main.tsx), and it may have led further by now. For the first
                        // seconds of the page, not once: while it loads, the web view can run this twice in one moment.
                        "if(location.pathname==='" + route + "'||(window.__atharLaunched==='" + route + "'&&performance.now()<15000)){return 'ok';}" +
                        "history.pushState({},'','" + route + "');" +
                        "window.dispatchEvent(new PopStateEvent('popstate'));" +
                        "return 'ok';" +
                    "})()",
                    value -> {
                        if (generation != routeDeliveryGeneration) return;
                        if (!"\"ok\"".equals(value) && attempts[0]++ < 20) {
                            handler.postDelayed(this, 400);
                        }
                    }
                );
            }
        };
        handler.post(attempt);
    }

    /** Hands the back gesture's progress (0..1, or 'cancel') to the page. */
    private void previewBack(String progress) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        webView.evaluateJavascript("window.__atharBackPreview&&window.__atharBackPreview(" + progress + ")", null);
    }

    private void handleAtharBackPressed() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }

        // The page knows what back means where it stands (src/lib/backStack.ts):
        // what is open closes, then the screen goes back. "root" is the home with
        // nothing open: Android leaves the app. (A page that is not the app's own
        // has no such answer, and goes back to the app.)
        webView.evaluateJavascript(
            "(function(){" +
                "if(window.__atharBack){return window.__atharBack();}" +
                "if(history.length>1){history.back();return 'back';}" +
                "return 'root';" +
            "})()",
            value -> {
                if ("\"root\"".equals(value)) {
                    moveTaskToBack(true);
                }
            }
        );
    }
}
