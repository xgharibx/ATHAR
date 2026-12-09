import * as React from "react";
import { Vibrate, Target, SkipForward } from "lucide-react";
import { useNoorStore } from "@/store/noorStore";
import { arNum } from "@/lib/formatNumber";
import { Segmented, SettingsRow, SettingsSection, Stepper, ToggleRow } from "@/components/settings/SettingsUI";
import { usePlatform } from "@/components/settings/settingsHooks";
import { DEFAULT_HAPTIC_STRENGTH, playPulse } from "@/lib/haptics";

const GOAL_PRESETS = [33, 100, 200, 500] as const;

export function TasbeehGroup() {
  const prefs = useNoorStore((s) => s.prefs);
  const setPrefs = useNoorStore((s) => s.setPrefs);
  const sebhaTarget = useNoorStore((s) => s.sebhaTarget);
  const setSebhaTarget = useNoorStore((s) => s.setSebhaTarget);
  const platform = usePlatform();
  const strength = prefs.hapticStrength ?? DEFAULT_HAPTIC_STRENGTH;
  const vibrating = prefs.enableHaptics && strength !== "off";

  return (
    <>
      <SettingsSection title="العدّ">
        <ToggleRow
          id="haptics"
          icon={<Vibrate size={17} />}
          title="الاهتزاز عند العدّ"
          hint={platform === "web"
            ? "مع كل عدّة في الأذكار والتسبيح فقط. في المتصفح يتبع الاهتزاز ما يسمح به المتصفح، ولا يعرف وضع الصامت؛ في تطبيق أثر لا يهتز والهاتف على الصامت."
            : "مع كل عدّة في الأذكار والتسبيح فقط، ولا يهتز والهاتف على الصامت."}
          checked={vibrating}
          onChange={(on) => {
            const next = on && strength === "off" ? DEFAULT_HAPTIC_STRENGTH : strength;
            setPrefs({ enableHaptics: on, ...(next !== strength ? { hapticStrength: next } : {}) });
            if (on && next !== "off") playPulse("tap", next);
          }}
        >
          {vibrating ? (
            <Segmented
              label="قوة الاهتزاز"
              value={strength}
              onChange={(value) => {
                setPrefs({ hapticStrength: value });
                // Feel the strength just chosen.
                playPulse("tap", value);
              }}
              options={[
                { value: "light", label: "خفيف" },
                { value: "medium", label: "متوسط" },
                { value: "strong", label: "قوي" },
              ] as const}
            />
          ) : null}
        </ToggleRow>
        <ToggleRow
          id="auto-advance"
          icon={<SkipForward size={17} />}
          title="الانتقال التلقائي"
          hint="ينتقل إلى الذكر التالي عند إتمام العدد"
          checked={prefs.autoAdvanceDhikr ?? true}
          onChange={(on) => setPrefs({ autoAdvanceDhikr: on })}
        />
      </SettingsSection>

      <SettingsSection title="الهدف" footer="يظهر هدفك في الصفحة الرئيسية وفي السبحة.">
        <SettingsRow
          id="sebha-goal"
          icon={<Target size={17} />}
          title="هدف السبحة اليومي"
          control={
            <Stepper
              label="هدف السبحة اليومي"
              value={sebhaTarget}
              min={10}
              max={9999}
              step={10}
              format={(n) => arNum(n)}
              onChange={setSebhaTarget}
            />
          }
        >
          <Segmented
            label="أهداف شائعة"
            value={GOAL_PRESETS.includes(sebhaTarget as (typeof GOAL_PRESETS)[number]) ? sebhaTarget : -1}
            onChange={(value) => setSebhaTarget(value)}
            options={GOAL_PRESETS.map((n) => ({ value: n as number, label: arNum(n) }))}
          />
        </SettingsRow>
      </SettingsSection>

    </>
  );
}
