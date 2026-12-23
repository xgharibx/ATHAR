import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, ChevronUp, Copy, Share2 } from "lucide-react";
import toast from "react-hot-toast";
import { Card } from "@/components/ui/Card";
import { PRAYER_STEPS } from "@/data/prayerGuide";
import { useScrollRestoration } from "@/hooks/useScrollRestoration";
import { shareOrCopy } from "@/lib/shareTargets";
import { writeClipboard } from "@/lib/nativeUI";
import { arNum } from "@/lib/formatNumber";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { Expand } from "@/components/ui/Expand";
import type { SkyWindow } from "@/components/icons/skyWindows";
import { SkyIcon } from "@/components/icons/SkyIcon";
import { ink } from "@/lib/ink";

async function sharePrayerStep(step: { title: string; arabic?: string; description: string }) {
  const text = [step.title, step.arabic, step.description].filter(Boolean).join("\n\n");
  await shareOrCopy(text);
}

/** The classic draws each posture itself; the other steps keep the drawing of their sign. */
const POSTURE: Record<string, SkyWindow> = { "🧍": "standing", "🙌": "takbir", "🙇": "bowing", "🫱": "prostrating", "🧎": "sitting", "↩️": "sitting" };

export function PrayerGuidePage() {
  const navigate = useNavigate();
  const [expandedId, setExpandedId] = React.useState<number | null>(1);
  useScrollRestoration();
  // Someone learning the prayer reads a step, stands to do it, and looks
  // back: the screen stays on while the guide is open.
  useKeepScreenAwake(true);

  const toggleStep = (id: number, isOpen: boolean) => {
    setExpandedId(isOpen ? null : id);
  };

  const shareFullGuide = async () => {
    const lines = PRAYER_STEPS.map((s) => {
      const parts = [`${arNum(s.id)}. ${s.title}`, s.arabic, s.description].filter(Boolean);
      return parts.join("\n");
    });
    const text = `دليل الصلاة خطوة بخطوة\n\n${lines.join("\n\n")}`;
    await shareOrCopy(text);
  };

  return (
    <div dir="rtl" className="min-h-screen-safe pb-32 page-enter">
      {/* Header Card */}
      <div className="px-4 pt-4">
        <Card className="p-5 overflow-hidden relative">
          <div className="dhikr-card-stars absolute inset-0 pointer-events-none" />
          <div
            className="absolute inset-0 bg-linear-to-bl from-(--ok)/15 to-teal-500/10 pointer-events-none opacity-55"
            style={{ borderRadius: "inherit" }}
          />
          <div className="relative">
            <div className="hero-head flex items-start gap-3">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label="رجوع"
                className="mt-1 p-2 rounded-xl shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center"
                style={{ background: "var(--card)", color: "var(--fg)" }}
              >
                <ArrowRight size={18} aria-hidden="true" />
              </button>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-lg" aria-hidden="true"><SkyIcon>🕌</SkyIcon></span>
                  <div className="text-xs opacity-60">دليل الصلاة</div>
                </div>
                <h1 className="text-xl font-semibold" style={{ color: ink("#10b981") }}>كيفية الصلاة</h1>
                <div className="text-sm opacity-70 mt-1">دليل مُفصَّل خطوة بخطوة</div>
              </div>
              <button
                type="button"
                onClick={shareFullGuide}
                className="mt-1 p-2 rounded-xl opacity-60 hover:opacity-100 transition min-w-[44px] min-h-[44px] flex items-center justify-center"
                style={{ background: "var(--card)", color: "var(--fg)" }}
                aria-label="مشاركة الدليل"
              >
                <Share2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </Card>
      </div>

      {/* Intro banner */}
      <div
        className="mx-4 mt-4 rounded-2xl p-4 text-center"
        data-on-garden="tinted"
          style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--accent) 25%, transparent)" }}
      >
        <p className="text-sm font-medium" style={{ color: "var(--accent)" }}>
          صَلُّوا كَمَا رَأَيْتُمُونِي أُصَلِّي
        </p>
        <p className="text-xs opacity-60 mt-1" style={{ color: "var(--fg)" }}>رواه البخاري</p>
      </div>

      {/* Steps */}
      <div className="px-4 mt-4 stack-y-2" role="list" aria-label="خطوات الصلاة">
        {PRAYER_STEPS.map((step) => {
          const isOpen = expandedId === step.id;
          return (
            <div
              key={step.id}
              role="listitem"
              className="rounded-2xl overflow-hidden transition-all duration-(--dur-quick)"
              style={{
                background: isOpen ? "color-mix(in srgb, var(--accent) 13%, var(--card))" : "var(--card)",
                border: isOpen ? "1px solid color-mix(in srgb, var(--accent) 45%, var(--stroke))" : "1px solid var(--stroke)",
                color: "var(--fg)",
              }}
            >
              <button type="button"
                onClick={() => toggleStep(step.id, isOpen)}
                className="w-full flex items-center gap-3 p-4 text-right"
                aria-expanded={isOpen}
                aria-controls={`prayer-step-panel-${step.id}`}
              >
                <div className="flex items-center gap-2">
                  {isOpen ? (
                    <ChevronUp size={16} aria-hidden="true" style={{ color: "var(--accent)" }} />
                  ) : (
                    <ChevronDown size={16} aria-hidden="true" style={{ color: "var(--accent)" }} />
                  )}
                </div>
                <span className="text-xl" aria-hidden="true"><SkyIcon art={POSTURE[step.position]} size={34}>{step.position}</SkyIcon></span>
                <div className="flex-1 text-right">
                  <div className="flex items-center gap-2 justify-end">
                    <span className="font-bold text-sm">{step.title}</span>
                    <span
                      className="text-xs h-6 min-w-6 px-1 rounded-full flex items-center justify-center font-bold shrink-0"
                      style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                      aria-hidden="true"
                    >
                      {arNum(step.id)}
                    </span>
                  </div>
                  {step.arabic && (
                    <p
                      className="text-xs opacity-75 mt-0.5"
                      style={{ fontFamily: "var(--font-arabic, inherit)" }}
                    >
                      {step.arabic.length > 50 ? step.arabic.slice(0, 50) + "..." : step.arabic}
                    </p>
                  )}
                </div>
              </button>

              <Expand open={isOpen} id={`prayer-step-panel-${step.id}`} className="px-4 pb-4">
                  <div className="h-px mb-3" style={{ background: "color-mix(in srgb, var(--accent) 25%, var(--stroke))" }} />
                  {step.arabic && (
                    <p
                      className="text-base leading-loose text-right mb-3 font-medium"
                      style={{ fontFamily: "var(--font-arabic, inherit)", color: "var(--fg)" }}
                    >
                      {step.arabic}
                    </p>
                  )}
                  <p className="text-sm leading-relaxed text-right" style={{ color: "color-mix(in srgb, var(--fg) 78%, transparent)" }}>
                    {step.description}
                  </p>
                  <div className="flex items-center gap-2 justify-end mt-3">
                    <button
                      type="button"
                      onClick={async () => {
                        try { const systemConfirmed = await writeClipboard([step.title, step.arabic, step.description].filter(Boolean).join("\n\n")); if (!systemConfirmed) toast.success("تم النسخ"); } catch { toast.error("تعذّر النسخ"); }
                      }}
                      aria-label="نسخ الخطوة"
                      className="p-2 rounded-xl transition-opacity hover:opacity-75 min-w-[44px] min-h-[44px] flex items-center justify-center"
                      style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }}
                    >
                      <Copy size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => sharePrayerStep(step)}
                      aria-label="مشاركة الخطوة"
                      className="p-2 rounded-xl transition-opacity hover:opacity-75 min-w-[44px] min-h-[44px] flex items-center justify-center"
                      style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }}
                    >
                      <Share2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </Expand>
            </div>
          );
        })}
      </div>
    </div>
  );
}
