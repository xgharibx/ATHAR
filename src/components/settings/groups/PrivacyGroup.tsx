import * as React from "react";
import toast from "react-hot-toast";
import { Brain, Fingerprint, Sparkles, ShieldCheck } from "lucide-react";
import { useNoorStore } from "@/store/noorStore";
import { appLockMethodLabel, appLockStatus, appLockSupported, confirmOwner, type AppLockStatus } from "@/lib/appLock";
import { mayAsk, withdrawAsking } from "@/athar2/consent";
import { useNavigate } from "react-router-dom";
import { openInApp } from "@/lib/inAppBrowser";
import { SettingsRow, SettingsSection, ToggleRow } from "@/components/settings/SettingsUI";

export function PrivacyGroup() {
  const navigate = useNavigate();
  const prefs = useNoorStore((s) => s.prefs);
  const setPrefs = useNoorStore((s) => s.setPrefs);
  const [available, setAvailable] = React.useState<boolean | null>(null);
  const [kind, setKind] = React.useState<AppLockStatus["kind"]>("passcode");
  const [busy, setBusy] = React.useState(false);
  const [, refresh] = React.useReducer((n: number) => n + 1, 0);
  const aiAllowed = mayAsk();

  React.useEffect(() => {
    if (!appLockSupported()) return;
    let active = true;
    void appLockStatus().then((status) => {
      if (!active) return;
      setAvailable(status.available);
      setKind(status.kind);
    });
    return () => { active = false; };
  }, []);

  const toggleLock = async (next: boolean) => {
    setBusy(true);
    try {
      const status = await appLockStatus();
      if (!status.available) {
        setAvailable(false);
        toast.error("فعّل رمز قفل الهاتف أو البصمة من إعدادات الهاتف أولًا");
        return;
      }
      if (!(await confirmOwner(next ? "تفعيل قفل التطبيق" : "إيقاف قفل التطبيق"))) return;
      setPrefs({ biometricLock: next });
      toast.success(next ? "فُعّل قفل التطبيق" : "أُوقف قفل التطبيق");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {appLockSupported() ? (
        <SettingsSection title="القفل">
          <ToggleRow
            id="app-lock"
            icon={<Fingerprint size={17} />}
            title="قفل التطبيق"
            hint={available === false
              ? "فعّل رمز قفل الهاتف أو البصمة من إعدادات الهاتف لاستخدام القفل"
              : `يُطلب ${appLockMethodLabel(kind)} لفتح أثر بعد إغلاقه أو تركه دقيقة`}
            checked={prefs.biometricLock ?? false}
            disabled={available === false || busy}
            onChange={(next) => void toggleLock(next)}
          />
        </SettingsSection>
      ) : null}

      <SettingsSection
        title="الذكاء الاصطناعي"
        footer="حين تسأل أو تتحقّق من رسالة، يُرسل سؤالك أو نصّها وما سبقه في المحادثة وما طلبت أن يتذكّره عنك إلى خدمة OpenAI للذكاء الاصطناعي (GPT-6 Luna) لكتابة الجواب، وكلمات البحث وحدها إلى المكتبة الشاملة. ولا يخرج شيء من سجلّك إلا بعد أن ترى نصّه وتأذن. يمكنك سحب الإذن هنا متى شئت."
      >
        <SettingsRow
          id="ai"
          icon={<Sparkles size={17} />}
          title="إذن «اسأل أثر»"
          hint={aiAllowed ? "مسموح — ستُطلب موافقتك من جديد إن سحبته" : "سيطلب أثر إذنك قبل أول سؤال"}
          control={aiAllowed ? (
            <button
              type="button"
              className="settings-choice-preview"
              onClick={() => {
                withdrawAsking();
                refresh();
                toast.success("سُحب الإذن، وسيُطلب قبل السؤال التالي");
              }}
            >
              سحب الإذن
            </button>
          ) : undefined}
        />
        <SettingsRow id="ai-about" icon={<Brain size={17} />} title="ما يعرفه أثر عنك" hint="ما طلبت أن يتذكّره، وما يراه من يومك" onClick={() => navigate("/ask?about=1")} />
      </SettingsSection>

      <SettingsSection>
        <SettingsRow
          id="privacy-policy"
          icon={<ShieldCheck size={17} />}
          title="سياسة الخصوصية"
          hint="ما الذي يحفظه أثر، وأين، ولماذا"
          onClick={() => void openInApp("https://www.athark.org/privacy.html")}
        />
      </SettingsSection>
    </>
  );
}
