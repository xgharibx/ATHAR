/**
 * Settings › تنبيهات الصلوات › على الساعة: a test alert to see the prayer
 * alerts reach the watch, and how to let each kind of watch show them
 * (src/lib/watchAlerts.ts).
 */
import * as React from "react";
import toast from "react-hot-toast";
import { Watch } from "lucide-react";
import { ANDROID_WATCH_GUIDES, IOS_WATCH_GUIDE, sendWatchTestAlert, WATCH_TEST_DELAY_MS } from "@/lib/watchAlerts";
import { arNum } from "@/lib/formatNumber";
import { ensureNotificationsAllowed } from "@/components/settings/settingsHooks";
import { SettingsRow } from "@/components/settings/SettingsUI";

export function WatchAlertsCard({ id, platform }: { id: string; platform: "ios" | "android" }) {
  const [sending, setSending] = React.useState(false);
  const guides = platform === "ios" ? [IOS_WATCH_GUIDE] : ANDROID_WATCH_GUIDES;

  const test = async () => {
    if (sending) return;
    setSending(true);
    try {
      if (!(await ensureNotificationsAllowed())) return;
      if (await sendWatchTestAlert()) {
        toast.success(`يصل خلال ${arNum(WATCH_TEST_DELAY_MS / 1000)} ثوانٍ: اقفل الهاتف وانظر إلى ساعتك`);
      }
    } catch {
      toast.error("تعذّر إرسال التنبيه التجريبي");
    } finally {
      setSending(false);
    }
  };

  return (
    <SettingsRow
      id={id}
      icon={<Watch size={17} />}
      title="تنبيهات الصلاة على الساعة"
      hint="تصل إلى الساعة المقترنة بالهاتف كبقية تنبيهاته"
      control={(
        <button type="button" className="settings-choice-preview" onClick={() => void test()} disabled={sending}>
          جرّبها
        </button>
      )}
    >
      <details className="rounded-2xl border border-(--stroke) bg-(--card) p-3 text-xs leading-6">
        <summary className="cursor-pointer text-sm font-semibold">لا تصل إلى ساعتك؟</summary>
        <ul className="mt-2 space-y-2">
          {guides.map((guide) => (
            <li key={guide.name}>
              <span className="font-semibold">{guide.name}: </span>
              <span className="opacity-75">{guide.steps}</span>
            </li>
          ))}
        </ul>
      </details>
    </SettingsRow>
  );
}
