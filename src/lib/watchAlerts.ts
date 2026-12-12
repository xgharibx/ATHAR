/**
 * Prayer alerts on a watch. Athar's alerts are ordinary notifications, so a
 * paired watch shows them the way it shows any phone alert: an Apple Watch
 * and every Wear OS watch by themselves, and other watches (Huawei, Xiaomi,
 * Amazfit, older Galaxy) through their own phone app, once «أثر» is allowed
 * there. This sends one test alert so the user can see it arrive, and holds
 * the short how-to for each kind of watch (Settings › على الساعة).
 */
import { Capacitor } from "@capacitor/core";
import { ensureSilentChannel } from "@/lib/reminders";

/** Its own id, beside the other single notifications (97xx). */
export const WATCH_TEST_NOTIFICATION_ID = 9801;
/** Enough time to lock the phone: many watches only show alerts while it is locked. */
export const WATCH_TEST_DELAY_MS = 10_000;

export type WatchGuide = { name: string; steps: string };

export const ANDROID_WATCH_GUIDES: readonly WatchGuide[] = [
  {
    name: "ساعات Wear OS (Pixel Watch، Galaxy Watch 4 وأحدث، وغيرها)",
    steps: "تصلها التنبيهات بنفسها. وثبّت «أثر» على الساعة من متجر Play فيها لتظهر الصلاة القادمة والتسبيح.",
  },
  {
    name: "سامسونج Galaxy Watch",
    steps: "في تطبيق Galaxy Wearable: إعدادات الساعة › الإشعارات › فعّل «أثر»، وفعّل إظهار الإشعارات أثناء استخدام الهاتف إن أردتها دائمًا.",
  },
  {
    name: "هواوي وهونر",
    steps: "في تطبيق الصحة (Huawei Health): الأجهزة › ساعتك › الإشعارات › فعّل «أثر».",
  },
  {
    name: "شاومي وريدمي",
    steps: "في تطبيق Mi Fitness: ساعتك › تنبيهات التطبيقات › أضِف «أثر».",
  },
  {
    name: "Amazfit",
    steps: "في تطبيق Zepp: الملف الشخصي › ساعتك › تنبيهات التطبيقات › فعّل «أثر».",
  },
];

export const IOS_WATCH_GUIDE: WatchGuide = {
  name: "Apple Watch",
  steps: "تصلها تنبيهات الصلاة بنفسها حين يكون الآيفون مقفلًا. وإن لم تصل: تطبيق Watch على الآيفون › الإشعارات › أثر › «مطابقة الآيفون».",
};

/**
 * Queue one quiet alert (it vibrates, never rings) a few seconds from now.
 * False when there is nothing to send it with (the website).
 */
export async function sendWatchTestAlert(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  const quiet = await ensureSilentChannel();
  await LocalNotifications.schedule({
    notifications: [{
      id: WATCH_TEST_NOTIFICATION_ID,
      title: "أثر على ساعتك",
      body: "وصلك هذا؟ إذن ستصلك تنبيهات الصلاة على الساعة أيضًا.",
      channelId: quiet.channelId,
      smallIcon: "ic_stat_athar_notification",
      iconColor: "#2F4F37",
      schedule: { at: new Date(Date.now() + WATCH_TEST_DELAY_MS), allowWhileIdle: true },
      extra: { watchTest: true },
    }],
  });
  return true;
}
