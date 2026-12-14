/**
 * "Add to Home Screen" prompt, for computers and for phones without a store app
 * to offer (a Huawei phone before the AppGallery listing exists).
 *
 * iPhone, iPad and Android phones are offered the real app from their store
 * instead (GetTheAppPrompt), so this banner stays away there. Where it shows,
 * Chromium fires `beforeinstallprompt`: we keep the event and trigger the
 * browser's own install dialog from our button.
 *
 * Never shown when the app is already installed (running standalone), and the
 * dismissal is remembered.
 */
import { useState, useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { isStorePhone } from "@/lib/getTheApp";

const DISMISSED_KEY = "noor_pwa_install_dismissed";
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** True when launched from the home screen rather than a browser tab. */
function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  // iOS exposes a non-standard flag; everything else uses the media query.
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const mq = window.matchMedia?.("(display-mode: standalone)")?.matches === true;
  const minimal = window.matchMedia?.("(display-mode: minimal-ui)")?.matches === true;
  return iosStandalone || mq || minimal;
}

export function PwaInstallBanner() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    // A phone with a store app is offered the app instead (GetTheAppPrompt).
    if (isStorePhone()) return;
    if (localStorage.getItem(DISMISSED_KEY)) return;
    // Already installed → nothing to advertise.
    if (isStandalone()) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", handler);

    // If the user installs while the banner is up, retire it immediately.
    const installed = () => {
      localStorage.setItem(DISMISSED_KEY, "1");
      setVisible(false);
    };
    window.addEventListener("appinstalled", installed);

    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  const handleInstall = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") localStorage.setItem(DISMISSED_KEY, "1");
    setVisible(false);
    setPrompt(null);
  };

  const handleDismiss = () => {
    localStorage.setItem(DISMISSED_KEY, "1");
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      dir="rtl"
      className="fixed bottom-20 inset-x-3 z-(--z-install) flex items-center gap-3 rounded-2xl border border-(--stroke) bg-(--bg)/95 px-4 py-3 shadow-2xl backdrop-blur-xl"
      role="dialog"
      aria-label="تثبيت أثر على الشاشة الرئيسية"
    >
      <img
        src="/apple-touch-icon.png"
        alt=""
        aria-hidden="true"
        className="h-10 w-10 shrink-0 rounded-xl"
        loading="lazy"
        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
      />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug text-(--fg)">
          ثبّت أثر على شاشتك الرئيسية
        </p>
        <p className="mt-0.5 text-xs text-(--muted)">وصول أسرع بدون متصفح</p>
      </div>

      <button
        type="button"
        onClick={handleInstall}
        className="shrink-0 rounded-xl bg-(--ok) px-3 py-1.5 text-xs font-bold text-white transition-transform active:scale-95"
      >
        تثبيت
      </button>

      <button
        type="button"
        onClick={handleDismiss}
        aria-label="إغلاق"
        className="shrink-0 rounded-xl p-1.5 text-(--muted-2) transition-transform hover:text-(--muted) active:scale-95"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}
