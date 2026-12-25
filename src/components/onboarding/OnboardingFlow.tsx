import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { motion, AnimatePresence } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useNoorStore } from "@/store/noorStore";
import { isNativePlatform, requestNotificationPermission } from "@/lib/reminders";
import { requestPrayerLocation } from "@/hooks/usePrayerTimes";
import { arNum } from "@/lib/formatNumber";
import { FocusManagedDialog } from "@/components/ui/FocusManagedDialog";
import { markPermissionsAsked } from "@/lib/firstRunPermissions";
import { SEC } from "@/lib/motion";
import { SkyIcon } from "@/components/icons/SkyIcon";

type ReminderPermission = "granted" | "denied" | "prompt";

async function requestReminderPermission(): Promise<ReminderPermission> {
  try {
    if (await isNativePlatform()) {
      const permission = await requestNotificationPermission();
      return permission === "granted" ? "granted" : permission === "denied" ? "denied" : "prompt";
    }
  } catch {
    // Fall through to the browser notification API when available.
  }

  if (!("Notification" in globalThis)) return "prompt";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  const permission = await Notification.requestPermission().catch(() => "denied" as NotificationPermission);
  return permission === "granted" ? "granted" : permission === "denied" ? "denied" : "prompt";
}

const STEPS = [
  {
    emoji: "✨",
    title: "أهلاً بك في أثر",
    description: "تطبيقك اليومي للأذكار والقرآن الكريم. ابدأ رحلتك الروحية الآن.",
    action: "التالي",
  },
  {
    emoji: "🕌",
    title: "مواقيت الصلاة",
    description: "استخدم موقعك لحساب مواقيت الصلاة، أو تابع بمواقيت القاهرة.",
    action: "استخدام موقعي",
  },
  {
    emoji: "🔔",
    title: "التنبيهات",
    description: "هل تريد تذكيراً بالأذكار ومواقيت الصلاة؟ يمكنك تغيير هذا لاحقاً من الإعدادات.",
    action: "السماح",
    onAction: async () => {
      markPermissionsAsked(["notifications"]);
      await requestReminderPermission();
    },
  },
  {
    emoji: "🌅",
    title: "تذكير بأوقات الصلاة",
    description: "تفعيل تنبيهات الأذان لجميع الصلوات الخمس؟ يمكنك ضبط كل صلاة بشكل مستقل لاحقاً.",
    action: "تفعيل التنبيهات",
    prayerReminders: true, // handled in component
  },
] as const;

export function OnboardingFlow() {
  const queryClient = useQueryClient();
  const setOnboardingDone = useNoorStore((s) => s.setOnboardingDone);
  const setReminders = useNoorStore((s) => s.setReminders);
  // Browser delivery cannot provide the reliable prayer-alert behavior promised
  // here. Keep notification setup in the native app, where local alerts persist.
  const steps = Capacitor.isNativePlatform() ? STEPS : STEPS.slice(0, 2);
  const [step, setStep] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const current = steps[step];
  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const advanceOrFinish = () => {
    if (step < steps.length - 1) {
      setStep((s) => s + 1);
    } else {
      setOnboardingDone(true);
    }
  };

  const handleAction = async () => {
    if (step === 1) {
      // Start geolocation directly from the user's tap, but don't make onboarding
      // wait for a permission prompt or the browser's location timeout.
      markPermissionsAsked(["location"]);
      void requestPrayerLocation()
        .then((locationSaved) => {
          if (locationSaved) {
            void queryClient.invalidateQueries({ queryKey: ["prayer-times", "v4"] }).catch(() => undefined);
          }
        })
        .catch(() => undefined);
      advanceOrFinish();
      return;
    }

    setLoading(true);
    try {
      if ("onAction" in current && current.onAction) {
        await current.onAction();
      }
      if (!mountedRef.current) return;
      if ("prayerReminders" in current && current.prayerReminders) {
        markPermissionsAsked(["notifications"]);
        const remindersAllowed = (await requestReminderPermission()) === "granted";
        if (!mountedRef.current) return;
        if (!remindersAllowed) {
          setReminders({ enabled: false, prayerAlertsEnabled: false });
          toast.error("لم يتم السماح بالإشعارات");
          return;
        }
        setReminders({
          enabled: true,
          prayerAlertsEnabled: true,
          prayerAlerts: { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true },
        });
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
    if (!mountedRef.current) return;
    advanceOrFinish();
  };

  const handleSkip = () => {
    setOnboardingDone(true);
  };

  const handleLater = () => {
    // «ليس الآن» on the location step is an answer: the first-run sheet does not ask again.
    if (step === 1) markPermissionsAsked(["location"]);
    advanceOrFinish();
  };

  const actionLabel = loading ? "جارٍ…" : current.action;
  const showLaterButton = step === 1 || ("prayerReminders" in current && current.prayerReminders);

  return (
    <FocusManagedDialog className="onboarding-overlay" aria-labelledby="onboarding-title" onClose={handleSkip} stays onClick={(e) => e.stopPropagation()} dir="rtl">
      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          className="onboarding-card"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.97 }}
          transition={{ duration: SEC.close, ease: "easeOut" }}
        >
          <div className="text-5xl mb-5 text-center" aria-hidden="true"><SkyIcon>{current.emoji}</SkyIcon></div>
          <h2 className="text-xl font-bold text-center mb-3 arabic-text" id="onboarding-title">{current.title}</h2>
          <p className="text-sm opacity-70 text-center leading-relaxed mb-8 arabic-text">{current.description}</p>

          {/* Step dots */}
          <div
            className="onboarding-step-dots"
            role="progressbar"
            aria-label="خطوات التهيئة"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={step + 1}
            aria-valuetext={`الخطوة ${arNum(step + 1)} من ${arNum(steps.length)}`}
          >
            {steps.map((_, i) => (
              <span key={i} className={`onboarding-dot${i === step ? " active" : ""}`} aria-hidden="true" />
            ))}
          </div>

          <button type="button"
            autoFocus
            className="w-full mt-5 py-3.5 px-4 rounded-2xl bg-(--accent) text-(--on-accent) font-semibold text-sm leading-snug whitespace-normal arabic-text disabled:opacity-60 transition"
            onClick={handleAction}
            disabled={loading}
          >
            {actionLabel}
          </button>

          {step < steps.length - 1 && !showLaterButton && (
            <button type="button"
              className="w-full mt-2 py-2.5 text-sm opacity-45 hover:opacity-70 transition arabic-text"
              onClick={handleSkip}
              disabled={loading}
            >
              تخطي
            </button>
          )}
          {showLaterButton && (
            <button type="button"
              className="w-full mt-2 py-2.5 text-sm opacity-45 hover:opacity-70 transition arabic-text"
              onClick={handleLater}
              disabled={loading}
            >
              {step === 1 ? "ليس الآن" : "لاحقاً"}
            </button>
          )}
        </motion.div>
      </AnimatePresence>
    </FocusManagedDialog>
  );
}
