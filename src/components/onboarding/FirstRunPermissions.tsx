import * as React from "react";
import { AlarmClock, Bell, Check, MapPin } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "@/components/ui/Modal";
import { useNoorStore } from "@/store/noorStore";
import { requestNotificationPermission } from "@/lib/reminders";
import { requestPrayerLocation } from "@/hooks/usePrayerTimes";
import { requestExactAlarmPermission } from "@/lib/customReminderNotifications";
import { markPermissionsAsked, pendingPermissions, type PermissionKind } from "@/lib/firstRunPermissions";
import { cn } from "@/lib/utils";

const ROWS: Record<PermissionKind, { icon: React.ReactNode; title: string; why: string }> = {
  notifications: {
    icon: <Bell size={18} aria-hidden="true" />,
    title: "الإشعارات",
    why: "لتصلك تنبيهات الأذان للصلوات الخمس وتذكيرات الأذكار.",
  },
  location: {
    icon: <MapPin size={18} aria-hidden="true" />,
    title: "الموقع",
    why: "لمواقيت الصلاة واتجاه القبلة حيث أنت.",
  },
  exactAlarm: {
    icon: <AlarmClock size={18} aria-hidden="true" />,
    title: "المنبّهات في وقتها",
    why: "ليأتي تنبيه الأذان في دقيقته لا بعدها. يفتح إعدادات الهاتف: فعّل «السماح بضبط المنبّهات» ثم ارجع.",
  },
};

/**
 * Once on a new phone, in the app: the permissions Athar needs that are not
 * allowed yet, why each is needed, and one button that asks for them in turn
 * (notifications, then location, then exact alarms, which opens settings).
 */
export function FirstRunPermissions() {
  const queryClient = useQueryClient();
  const [kinds, setKinds] = React.useState<PermissionKind[]>([]);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [allowed, setAllowed] = React.useState<Set<PermissionKind>>(new Set());

  React.useEffect(() => {
    let cancelled = false;
    // After the first screen settles, not over the splash.
    const t = window.setTimeout(() => {
      void pendingPermissions().then((pending) => {
        if (cancelled || pending.length === 0) return;
        markPermissionsAsked(pending);
        setKinds(pending);
        setOpen(true);
      });
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, []);

  const allow = async () => {
    setBusy(true);
    const now = new Set<PermissionKind>();
    let notificationsOk = !kinds.includes("notifications");
    try {
      for (const kind of kinds) {
        if (kind === "notifications") {
          const permission = await requestNotificationPermission().catch(() => "denied" as const);
          notificationsOk = permission === "granted";
          if (notificationsOk) {
            now.add(kind);
            // Allowed here, so turn on what it was asked for, unless the person already set reminders up.
            const { reminders, setReminders } = useNoorStore.getState();
            if (!reminders.enabled && !reminders.prayerAlertsEnabled) {
              setReminders({
                enabled: true,
                prayerAlertsEnabled: true,
                prayerAlerts: { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true },
              });
            }
          }
        } else if (kind === "location") {
          const saved = await requestPrayerLocation().catch(() => false);
          if (saved) {
            now.add(kind);
            void queryClient.invalidateQueries({ queryKey: ["prayer-times", "v4"] }).catch(() => undefined);
          }
        } else if (kind === "exactAlarm" && notificationsOk) {
          // Leaves the app for the system switch; last, so nothing else waits on it.
          const state = await requestExactAlarmPermission();
          if (state === "granted") now.add(kind);
        }
        setAllowed(new Set(now));
      }
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  if (!kinds.length) return null;
  return (
    <Modal open={open} onClose={() => !busy && setOpen(false)} ariaLabel="أذونات أثر" stays>
      <div className="px-5 pt-3 pb-5" dir="rtl" data-testid="first-run-permissions">
        <h2 className="text-lg font-bold text-center">ليعمل أثر كما ينبغي</h2>
        <p className="text-sm opacity-70 text-center mt-1 mb-4 leading-relaxed">
          يحتاج التطبيق إذنك لهذه، ويسألك الهاتف عن كل واحد منها. تغيّرها متى شئت من الإعدادات.
        </p>
        <ul className="space-y-2.5">
          {kinds.map((kind) => (
            <li key={kind} className="flex items-start gap-3 rounded-2xl border border-(--stroke) bg-(--card) p-3">
              <span className="shrink-0 mt-0.5 grid place-items-center w-9 h-9 rounded-xl bg-accent-15 text-(--accent)">{ROWS[kind].icon}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold">{ROWS[kind].title}</span>
                <span className="block text-[12.5px] opacity-70 leading-relaxed mt-0.5">{ROWS[kind].why}</span>
              </span>
              {allowed.has(kind) ? <Check size={18} className="shrink-0 mt-1 text-(--ok)" aria-label="مسموح" /> : null}
            </li>
          ))}
        </ul>
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={() => void allow()}
          className={cn("w-full mt-5 py-3.5 rounded-2xl bg-(--accent) text-(--on-accent) font-semibold text-sm disabled:opacity-60")}
        >
          {busy ? "لحظة…" : "السماح"}
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="w-full mt-2 py-2.5 text-sm opacity-60">
          ليس الآن
        </button>
      </div>
    </Modal>
  );
}
