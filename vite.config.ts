import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { hardenHtmlPlugin } from "./tools/build/hardenHtml.ts";
import { thirdPartyNoticesPlugin } from "./tools/build/thirdPartyNotices.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** package.json is the single source of truth for the app's version. */
const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "package.json"), "utf-8"),
) as { version: string; released?: { android?: string | null; huawei?: string | null; ios?: string | null } };

/**
 * Publish what is actually available, per platform.
 *
 * `version` is this build, which for the web IS the release — deploying the
 * site is how a browser gets the new code.
 *
 * `android` and `ios` are something else entirely: what the STORES are serving.
 * Those move when a release is published and reviewed, not when a commit is
 * pushed, and the gap between the two is days. Telling an Android user that
 * 1.2.57 is out because it was pushed to git sends them to a Play listing that
 * still has 1.2.54 — and a prompt that is wrong once is a prompt nobody
 * believes again. A missing value means "do not prompt", so the failure mode is
 * silence rather than a wrong claim.
 */
function emitVersionManifest() {
  return {
    name: "athar-version-manifest",
    apply: "build" as const,
    generateBundle(this: {
      emitFile: (f: { type: "asset"; fileName: string; source: string }) => void;
    }) {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({
          version: pkg.version,
          builtAt: new Date().toISOString(),
          android: pkg.released?.android ?? null,
          // AppGallery reviews on its own schedule, so it has its own number.
          // Unset means no Huawei user is prompted, which is the safe default.
          huawei: pkg.released?.huawei ?? null,
          ios: pkg.released?.ios ?? null,
        }),
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "", "");
  const iconRev = env.VITE_ICON_REV || env.VITE_RUNTIME_VERSION || "2026-04-02-v1";

  return {
  // Custom domain, Vite preview, and Capacitor's local Android server all serve from root.
  // Absolute asset URLs prevent deep links like /c/morning from looking for /c/assets/*.
  base: "/",
  define: {
    // The version this bundle was built as, for comparison against the live
    // version.json at runtime.
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    // The browsers Tailwind CSS 4 supports, which set the app's floor:
    // iOS 16.4 and Android System WebView / Chrome 111.
    target: ["es2022", "chrome111", "edge111", "firefox128", "safari16.4"],
    // Never publish source maps: they would expose the original source tree.
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      // Production bundles ship without verbose logging. Calls whose result is
      // unused are dropped by the minifier; warnings and errors are kept so real
      // failures remain diagnosable. debugger statements are dropped by default.
      treeshake: mode === "production"
        ? { manualPureFunctions: ["console.log", "console.debug", "console.info", "console.trace"] }
        : undefined,
      output: {
        // Keep modules starting in the order they are imported, as they did
        // under Rollup. Without it, shared chunks can run before the module
        // that configures them (for example the validation library's settings).
        strictExecutionOrder: true,
        comments: { legal: false },
      },
    },
  },
  plugins: [
    emitVersionManifest(),
    hardenHtmlPlugin(),
    thirdPartyNoticesPlugin(__dirname),
    // B1: Force application/manifest+json on every .webmanifest response.
    //     VitePWA generates manifest.webmanifest at build time but the dev
    //     server's static middleware has been observed sending HTML on some
    //     environments, which trips Chrome's "Manifest must be JSON" check
    //     and stops the install prompt. We patch both preview and dev.
    {
      name: "noor-force-manifest-mime",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && req.url.split("?")[0]!.endsWith(".webmanifest")) {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            res.setHeader("Cache-Control", "no-cache");
          }
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && req.url.split("?")[0]!.endsWith(".webmanifest")) {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            res.setHeader("Cache-Control", "no-cache");
          }
          next();
        });
      },
    },
    react(),
    VitePWA({
      registerType: "prompt",
      // Registration and consent belong to src/pwa.ts. Do not inject a second
      // registration helper that could reload a tab without its user's choice.
      injectRegister: false,
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      // B1: Also serve the manifest during `vite dev` so the install
      //     prompt + browser-cache flow can be exercised before
      //     `npm run build && vite preview`. The default off-mode means
      //     Chrome reports "Manifest is not a valid JSON" because the
      //     dev server's HTML fallback returns index.html for the
      //     /manifest.webmanifest path.
      devOptions: {
        enabled: true,
        type: "module",
        navigateFallback: "index.html",
      },
      injectManifest: {
        injectionPoint: "self.__WB_MANIFEST",
        globPatterns: [
          "**/*.{js,css,html,ico,png,svg,woff2}",
          // What the classic sky is drawn from on a phone (500 KB).
          "assets/{air,phone}-*.webp",
          // The models of «أفق»'s garden: the bostan, the rise with its mosque, the palm and the trees (850 KB).
          "assets/{hill,bostan,trees,palm,pomegranate,cypress}-*.webp",
          "data/adhkar.json",
          "data/quran-en-sahih.json",
          "data/hadith/index.json",
          // The Quran: Tanzil's text and metadata, for the whole app (the section,
          // the home's ayah, search, saved ayahs), offline.
          "data/quran2/tanzil-uthmani.txt",
          "data/quran2/tanzil-meta.json",
          // Where every word stands on the Madina mushaf's pages (228 KB): the printed page offline.
          "data/quran2/madina-layout.json.gz",
        ],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
      },
      includeAssets: ["icons/*"],
      manifest: {
        name: "Athar — Adhkar",
        short_name: "Athar",
        id: "/",
        description: "أثر - Adhkar & Prayer Companion",
        lang: "ar",
        dir: "rtl",
        start_url: "/",
        scope: "/",
        display: "standalone",
        display_override: ["window-controls-overlay", "standalone"],
        orientation: "portrait-primary",
        categories: ["lifestyle", "education", "utilities"],
        theme_color: "#2F4F37",
        background_color: "#2F4F37",
        icons: [
          { src: `pwa-192x192.png?v=${iconRev}`, sizes: "192x192", type: "image/png", purpose: "any" },
          { src: `pwa-512x512.png?v=${iconRev}`, sizes: "512x512", type: "image/png", purpose: "any" },
          { src: `maskable-512x512.png?v=${iconRev}`, sizes: "512x512", type: "image/png", purpose: "maskable" }
        ],
        shortcuts: [
          {
            name: "أذكار الصباح",
            short_name: "الصباح",
            description: "ابدأ يومك بأذكار الصباح النبوية",
            url: "/c/morning"
          },
          {
            name: "المصحف",
            short_name: "القرآن",
            description: "اقرأ القرآن الكريم مع التفسير والترجمة",
            url: "/quran"
          },
          {
            name: "المفضلة",
            short_name: "المفضلة",
            description: "الأذكار والآيات المحفوظة لديك",
            url: "/favorites"
          }
        ],
        prefer_related_applications: false,
        screenshots: [
          {
            src: "icons/screenshot-mobile.png",
            sizes: "390x844",
            type: "image/png",
            form_factor: "narrow",
            label: "الشاشة الرئيسية لتطبيق أثر"
          },
          {
            src: "icons/screenshot-desktop.png",
            sizes: "1280x800",
            type: "image/png",
            form_factor: "wide",
            label: "واجهة سطح المكتب لتطبيق أثر"
          }
        ]
      }
    })
  ],
  server: { port: 5173, strictPort: true },
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(__dirname, "./src") },
      // «التسميع»'s tajweed engine: ONNX Runtime Web without its 15 MB WebAssembly in
      // the app (the engine downloads it, checked, with the model: src/quran2/tajweed/engine.ts).
      { find: /^onnxruntime-web\/wasm-extern$/, replacement: path.resolve(__dirname, "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs") },
      // webgl-constants declares a UMD build in "browser" next to an ES module
      // build. Vite 8 no longer detects that and would import the UMD build,
      // whose default export arrives wrapped. Use the ES module build.
      { find: /^webgl-constants$/, replacement: path.resolve(__dirname, "node_modules/webgl-constants/dist/webgl-constants.esm.js") },
    ],
  },
  };
});
