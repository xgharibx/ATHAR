/**
 * «حمّل التطبيق»: the website, opened on a phone, offers «أثر» from that
 * phone's store (App Store on iPhone and iPad, Google Play on Android), with
 * «متابعة على الموقع» for anyone who would rather stay. Built on the shared
 * sheet, so it slides up, pulls down to close and answers the back button.
 * Which phones, and how long a skip lasts: src/lib/getTheApp.ts.
 */
import * as React from "react";
import { BellRing, BookOpen, Download, Watch } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useNoorStore } from "@/store/noorStore";
import { currentAppOffer, markAppOfferSeen, setAppOfferShowing, skipAppOffer, wentToStore, type AppOffer } from "@/lib/getTheApp";

/** Long enough for the page to draw first; short enough to come before reading starts. */
const APPEAR_DELAY_MS = 1200;
/** A first visit has only the welcome screens behind it, so the offer comes almost at once, before them. */
const FIRST_VISIT_DELAY_MS = 250;

const STORE_TEXT: Record<AppOffer["store"], { cta: string; where: string }> = {
  ios: { cta: "حمّل من App Store", where: "لـ iPhone وiPad، ومعه تطبيق Apple Watch" },
  play: { cta: "حمّل من Google Play", where: "لهواتف أندرويد، ومعه تطبيق ساعات Wear OS" },
  huawei: { cta: "حمّل من AppGallery", where: "لهواتف هواوي" },
};

const FEATURES = [
  { Icon: BellRing, title: "الأذان في وقته", text: "ولو كان الهاتف مقفلًا أو التطبيق مغلقًا" },
  { Icon: BookOpen, title: "مصحف المدينة كاملًا", text: "يُقرأ ويُسمع بلا إنترنت" },
  { Icon: Watch, title: "على شاشتك وساعتك", text: "ودجت الصلاة والأذكار، وتطبيق للساعة" },
] as const;

export function GetTheAppPrompt() {
  const [offer, setOffer] = React.useState<AppOffer | null>(null);
  const [open, setOpen] = React.useState(false);
  const firstVisit = !useNoorStore.getState().onboardingDone;

  React.useEffect(() => {
    const found = currentAppOffer();
    if (!found) return;
    // The welcome screens wait for it (see useAppOfferShowing).
    setAppOfferShowing(true);
    const timer = window.setTimeout(() => {
      setOffer(found);
      setOpen(true);
      markAppOfferSeen();
    }, firstVisit ? FIRST_VISIT_DELAY_MS : APPEAR_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      setAppOfferShowing(false);
    };
  }, [firstVisit]);

  const close = React.useCallback(() => {
    setOpen(false);
    setAppOfferShowing(false);
  }, []);
  // Any way of closing it (the button, the backdrop, a pull, back) counts as «continue on the website».
  const skip = React.useCallback(() => {
    skipAppOffer();
    close();
  }, [close]);

  if (!offer) return null;
  const text = STORE_TEXT[offer.store];

  return (
    <Modal open={open} onClose={skip} ariaLabel="تطبيق أثر" portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <div dir="rtl" className="relative overflow-y-auto px-5 pb-5 pt-1 text-center">
        {/* A soft glow behind the icon, in the theme's own colour. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-6 mx-auto h-44 w-64 rounded-full bg-(--accent) opacity-20 blur-3xl" />

        <div className="relative mx-auto mt-2 w-fit">
          <img
            src="/apple-touch-icon.png"
            alt=""
            width={84}
            height={84}
            className="h-21 w-21 rounded-[24px] shadow-[0_14px_34px_-10px_rgba(0,0,0,0.55)] ring-1 ring-(--stroke)"
          />
        </div>

        <h2 className="relative mt-4 text-[1.35rem] font-bold leading-snug text-(--fg)">أثر أجمل في تطبيقه</h2>
        <p className="relative mt-1 text-sm text-(--muted)">مجانًا {text.where}</p>

        <ul className="relative mx-auto mt-5 max-w-sm space-y-2.5 text-start">
          {FEATURES.map(({ Icon, title, text: line }) => (
            <li key={title} className="flex items-center gap-3 rounded-2xl border border-(--stroke) bg-(--card) px-3.5 py-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-(--accent)">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-(--fg)">{title}</span>
                <span className="block text-xs leading-relaxed text-(--muted)">{line}</span>
              </span>
            </li>
          ))}
        </ul>

        <a
          href={offer.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            wentToStore();
            close();
          }}
          className="relative mx-auto mt-6 flex min-h-13 w-full max-w-sm items-center justify-center gap-2 rounded-2xl bg-(--accent) px-5 text-base font-bold text-(--on-accent) shadow-[0_12px_30px_-12px_var(--accent)] transition-transform active:scale-[0.98]"
        >
          <Download className="h-5 w-5" aria-hidden="true" />
          {text.cta}
        </a>
        <button
          type="button"
          onClick={skip}
          className="relative mx-auto mt-2 flex min-h-11 w-full max-w-sm items-center justify-center rounded-2xl px-5 text-sm font-semibold text-(--muted) transition-colors hover:text-(--fg)"
        >
          متابعة على الموقع
        </button>
      </div>
    </Modal>
  );
}
