import * as React from "react";
import { countHaptic } from "@/lib/haptics";
import { useCountHapticsReady } from "@/lib/useCountHaptics";
import { celebrate } from "@/lib/celebrate";
import {
  ArrowRight,
  CheckCircle2,
  RotateCw,
  Sparkles,
  Target,
  History,
  Trash2,
  Plus,
  Pencil,
  BarChart2,
  Share2,
  Flame,
  BookHeart,
  Activity as ActivityIcon,
  MoveUp,
  MoveDown,
  Timer,
  Focus,
  Mic,
  X,
} from "lucide-react";
import { ASMA_AL_HUSNA } from "@/data/asmaAlHusna";
import toast from "react-hot-toast";
import { usePressCounter } from "@/hooks/usePressCounter";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { useNoorStore } from "@/store/noorStore";
import type { SebhaSession, CustomDhikr } from "@/store/noorStore";
import { cn, pct } from "@/lib/utils";
import { toArabicNumeral } from "@/lib/quranMeta";
import { getDailyTasbeeh } from "@/lib/leaderboardScores";
import { getLocalDateKey } from "@/lib/dayBoundaries";
import { customCounterKey, QUICK_SEBHA_PHRASES } from "@/lib/sebhaCustom";
import { playCompletionSound } from "@/lib/sebhaHaptics";
import { SOUND_PROFILES, mascotForPhrase } from "@/lib/dhikrCatalog";
import type { MascotKey } from "@/lib/dhikrCatalog";
import { CUSTOM_DHIKR_COLORS, suggestColorForPhrase, isValidHexColor } from "@/lib/dhikrCustom";
import { arNum } from "@/lib/formatNumber";
import { normalizeArabic, startVoiceTasbeeh, VOICE_TASBEEH_PHRASES, voiceTasbeehAvailable, type VoicePhrase } from "@/lib/voiceTasbeeh";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { shareOrCopy } from "@/lib/shareTargets";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { Misbaha } from "@/components/sebha/Misbaha";
import { NumberField } from "@/components/ui/NumberField";
import { Expand } from "@/components/ui/Expand";
import { SkyIcon, SkyText } from "@/components/icons/SkyIcon";
import { Num } from "@/components/ui/Num";
import { goBack, usePageMode } from "@/lib/backStack";
import { useNow } from "@/hooks/useNow";
import { useOnBody } from "@/hooks/useOnBody";
import { useAsItOpens, useOnChange } from "@/hooks/useOnReturn";
import { useTodayKey } from "@/hooks/useTodayKey";


// ─── Constants ────────────────────────────────────────────────────────────────

const TASBEEHAT = [
  {
    key: "subhanallah",
    label: "سُبْحَانَ الله",
    short: "سبحان الله",
    hint: "تنزيه لله وتعظيم له",
    accent: "#7dd3fc",
  },
  {
    key: "alhamdulillah",
    label: "الْحَمْدُ لِلَّه",
    short: "الحمد لله",
    hint: "شكر وثناء في كل حال",
    accent: "#fbbf24",
  },
  {
    key: "la_ilaha_illallah",
    label: "لا إِلَهَ إِلَّا الله",
    short: "لا إله إلا الله",
    hint: "كلمة التوحيد وأصل الذكر",
    accent: "#a78bfa",
  },
  {
    key: "allahu_akbar",
    label: "اللهُ أَكْبَر",
    short: "الله أكبر",
    hint: "تكبير يرفع القلب عن الشواغل",
    accent: "#34d399",
  },
] as const;

type TasbeehKey = typeof TASBEEHAT[number]["key"] | "custom";

/**
 * The counter key for a chosen phrase.
 *
 * Every custom dhikr and every quick phrase used to count into the single key
 * "custom", so they all shared one number: pick a different one and it showed
 * the previous one's count, and tapping any of them moved the same total. The
 * phrase IS the identity here — both the quick list and the saved list carry
 * nothing else that survives an edit — so the key is derived from it.
 *
 * Whitespace is collapsed so the same phrase typed with a stray space is the
 * same counter, not a second one.
 */
export { customCounterKey } from "@/lib/sebhaCustom";

const TARGETS = [33, 100, 1000] as const;

// The count's vibration is `countHaptic` (@/lib/haptics), the same on every
// counter in the app: a tap, two at each 33 and 100, three at the target.

// ─── Mascot (decorative animated icon per dhikr) ──────────────────────────

function DhikrMascot({ mascot, accent }: { mascot: MascotKey; accent?: string }) {
  const color = accent ?? "var(--accent)";
  const common = "absolute inset-0 m-auto";
  switch (mascot) {
    case "wave":
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common + " mascot-anim"} aria-hidden="true">
          <path d="M4 28 Q11 18 18 28 T32 28 T44 28" stroke={color} strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M4 22 Q11 12 18 22 T32 22 T44 22" stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.5" />
        </svg>
      );
    case "sun":
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common + " mascot-spin-slow"} aria-hidden="true">
          <circle cx="22" cy="22" r="7" fill={color} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line key={deg} x1="22" y1="22" x2="22" y2="6" stroke={color} strokeWidth="2" strokeLinecap="round" transform={`rotate(${deg} 22 22)`} opacity="0.7" />
          ))}
        </svg>
      );
    case "moon":
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common + " mascot-anim"} aria-hidden="true">
          <path d="M30 6 a16 16 0 1 0 8 32 a12 12 0 1 1 -8 -32" fill={color} />
        </svg>
      );
    case "drop":
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common + " mascot-anim"} aria-hidden="true">
          <path d="M22 4 C12 18 8 26 8 32 a14 14 0 0 0 28 0 c0 -6 -4 -14 -14 -28 z" fill={color} />
        </svg>
      );
    case "leaf":
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common + " mascot-anim"} aria-hidden="true">
          <path d="M8 36 C8 16 20 4 40 4 C40 24 28 36 8 36 z" fill={color} opacity="0.85" />
          <path d="M8 36 L36 8" stroke="white" strokeWidth="1.5" opacity="0.7" />
        </svg>
      );
    case "flame":
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common + " mascot-anim"} aria-hidden="true">
          <path d="M22 4 C18 14 12 18 14 28 C14 36 22 40 22 40 C22 40 30 36 30 28 C32 18 26 14 22 4 z" fill={color} />
        </svg>
      );
    case "heart":
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common + " mascot-anim"} aria-hidden="true">
          <path d="M22 38 C8 28 4 22 4 14 a8 8 0 0 1 18 -2 a8 8 0 0 1 18 2 c0 8 -4 14 -18 24 z" fill={color} />
        </svg>
      );
    default:
      return (
        <svg width="44" height="44" viewBox="0 0 44 44" className={common} aria-hidden="true">
          <circle cx="22" cy="22" r="10" fill={color} opacity="0.8" />
        </svg>
      );
  }
}

// ─── 30-day history mini-chart ─────────────────────────────────────────────

function HistoryChart({ log }: { log: Record<string, Record<string, number>> }) {
  const data = React.useMemo(() => {
    const today = new Date();
    const cells: Array<{ key: string; total: number; date: Date }> = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const day = log[key] ?? {};
      const total = Object.values(day).reduce((s, v) => s + (Number(v) || 0), 0);
      cells.push({ key, total, date: d });
    }
    return cells;
  }, [log]);
  const max = Math.max(1, ...data.map((c) => c.total));
  const total = data.reduce((s, c) => s + c.total, 0);
  if (total === 0) return null;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <ActivityIcon size={14} className="text-(--accent)" />
        <span className="text-sm font-semibold">آخر ٣٠ يوماً</span>
        <span className="text-[11px] opacity-50 mr-auto tabular-nums">المجموع: {arNum(total)}</span>
      </div>
      <div className="flex items-end gap-1 h-16" aria-label="رسم بياني للتسابيح اليومية">
        {data.map((c) => {
          const heightPct = Math.round((c.total / max) * 100);
          const isToday = c.key === data[data.length - 1]?.key;
          return (
            <div
              key={c.key}
              title={`${c.key}: ${c.total}`}
              className="flex-1 rounded-xs transition-all"
              style={{
                height: `${Math.max(4, heightPct)}%`,
                background: isToday ? "var(--accent)" : c.total > 0 ? "var(--card-2)" : "transparent",
                border: c.total === 0 ? "1px solid var(--stroke)" : undefined,
                opacity: c.total > 0 ? 1 : 0.4,
              }}
            />
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] opacity-50">
        <span>قبل ٣٠ يوماً</span>
        <span>اليوم</span>
      </div>
    </Card>
  );
}

// ─── Streak card ──────────────────────────────────────────────────────────

function StreakCard({ streak, best, lastActive }: { streak: number; best: number; lastActive: string | null }) {
  const today = getLocalDateKey();
  const active = lastActive === today;
  const yest = (() => {
    const d = new Date(); d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const broken = !active && lastActive !== yest && streak > 0;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-2">
        <Flame size={14} className={streak > 0 ? "text-(--warn)" : "text-(--accent)"} />
        <span className="text-sm font-semibold">سلسلة التسبيح</span>
        <span className="text-[10px] opacity-50 mr-auto">
          {best > 0 ? <Num>{`أفضل: ${best} يوم`}</Num> : "ابدأ سلسلتك اليوم"}
        </span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-black tabular-nums"><Num>{streak}</Num></span>
        <span className="text-xs opacity-60">يوم متواصل</span>
        {streak >= 7 && <span className="text-xs"><SkyIcon flat>⚡</SkyIcon></span>}
        {streak >= 30 && <span className="text-xs"><SkyIcon flat>🔥</SkyIcon></span>}
      </div>
      {broken && (
        <div className="mt-2 text-[11px] opacity-70 leading-5">
          <SkyText>{"⚠️ انقطعت سلسلتك — اعمل ١ تسبيحة للحفاظ على سلسلتك"}</SkyText>
        </div>
      )}
      {!active && streak === 0 && (
        <div className="mt-2 text-[11px] opacity-60">اعمل ١ تسبيحة للحفاظ على سلسلتك</div>
      )}
      {active && (
        <div className="mt-2 text-[11px] font-semibold" style={{ color: "var(--ok)" }}>✓ اليوم مكتمل</div>
      )}
    </Card>
  );
}

// ─── Daily goal card ───────────────────────────────────────────────────────

function DailyGoalCard({
  goal,
  today,
  celebratedDate,
  onChangeGoal,
  onShare,
}: {
  goal: number;
  today: number;
  celebratedDate: string | null;
  onChangeGoal: (n: number) => void;
  onShare: () => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(String(goal));
  const todayKey = getLocalDateKey();
  const pctDone = goal > 0 ? Math.min(100, Math.round((today / goal) * 100)) : 0;
  const completed = goal > 0 && today >= goal;
  useOnChange(goal, () => setDraft(String(goal)));
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-2">
        <Target size={14} className="text-(--accent)" />
        <span className="text-sm font-semibold">هدف اليوم</span>
        <span className="text-[10px] opacity-50 mr-auto">{arNum(today)} / {goal > 0 ? arNum(goal) : "—"}</span>
      </div>
      {goal > 0 ? (
        <>
          <div className="h-2 rounded-full bg-(--card) border border-(--stroke) overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-(--dur-slow)"
              style={{ width: `${pctDone}%`, background: completed ? "var(--ok)" : "var(--accent)" }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px] opacity-60 tabular-nums"><Num>{[pctDone, "%"]}</Num></span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="text-[10px] opacity-50 hover:opacity-80 transition"
                aria-label="تعديل الهدف"
              >
                <Pencil size={11} />
              </button>
              {completed && celebratedDate !== todayKey && (
                <button
                  type="button"
                  onClick={onShare}
                  className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                  style={{ background: "rgba(125,211,252,0.15)", color: "var(--accent)" }}
                >
                  <Share2 size={11} />
                  مشاركة الإنجاز
                </button>
              )}
            </div>
          </div>
          {editing && (
            <div className="mt-2 flex items-center gap-2">
              <NumberField
                min={0}
                max={10000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="flex-1 rounded-xl bg-(--card) border border-(--stroke) px-2 py-1 text-xs outline-hidden"
              />
              <Button size="sm" onClick={() => { onChangeGoal(Math.max(0, Number(draft) || 0)); setEditing(false); }}>حفظ</Button>
              <Button size="sm" variant="secondary" onClick={() => { setDraft(String(goal)); setEditing(false); }}>إلغاء</Button>
            </div>
          )}
          {completed && (
            <div className="mt-2 text-[11px] font-semibold" style={{ color: "var(--ok)" }}>
              <SkyText>{"🎉 أتممت هدف اليوم"}</SkyText>
            </div>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={() => { setEditing(true); }}
          className="text-[11px] opacity-60 hover:opacity-90 transition min-h-9 px-2"
        >
          + تعيين هدف يومي (مثال: ١٠٠ تسبيحة)
        </button>
      )}
      {editing && goal === 0 && (
        <div className="mt-2 flex items-center gap-2">
          <NumberField
            min={1}
            max={10000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="flex-1 rounded-xl bg-(--card) border border-(--stroke) px-2 py-1 text-xs outline-hidden"
            placeholder="100"
          />
          <Button size="sm" onClick={() => { onChangeGoal(Math.max(1, Number(draft) || 100)); setEditing(false); }}>حفظ</Button>
        </div>
      )}
    </Card>
  );
}

// ─── Circular progress ring (S4) — single tap only, no drag, no hint. ─────

const RING_R = 106;
const RING_C = 2 * Math.PI * RING_R;

function CircularRing({
  percent,
  completed,
  children,
  onClick,
  accent,
  beads,
}: {
  percent: number;
  completed: boolean;
  children: React.ReactNode;
  onClick: () => void;
  showHint?: boolean;
  accent?: string;
  /** The count, for the string of beads round the number (the classic design); without it, a plain ring. */
  beads?: number;
}) {
  const offset = RING_C * (1 - Math.min(percent, 100) / 100);
  const press = usePressCounter(onClick);

  return (
    <div
      className={cn("relative mx-auto flex items-center justify-center", beads === undefined ? "mt-6" : "mt-14 mb-11")}
      style={{ width: 224, height: 224, maxWidth: "74vw", maxHeight: "74vw" }}
    >
      {beads !== undefined ? <Misbaha count={beads} /> : <svg className="absolute inset-0 w-full h-full" viewBox="0 0 224 224" aria-hidden="true" style={{ pointerEvents: "none" }}>
        <circle cx="112" cy="112" r={RING_R} fill="none" stroke="var(--stroke)" strokeWidth="6" />
        <circle
          cx="112"
          cy="112"
          r={RING_R}
          fill="none"
          stroke={completed ? "var(--ok)" : (accent ?? "var(--accent)")}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={RING_C}
          strokeDashoffset={offset}
          transform="rotate(-90 112 112)"
          style={{ transition: "stroke-dashoffset 0.3s ease, stroke 0.3s ease" }}
        />
      </svg>}
      <button type="button"
        onPointerDown={press.onPointerDown}
        onClick={press.onClick}
        // A press on the ring is always a count, never the start of a scroll.
        style={{ touchAction: "none", WebkitTouchCallout: "none" }}
        data-sky-quiet={beads === undefined ? undefined : ""}
        className={cn(
          "absolute inset-0 rounded-full border transition active:scale-[.98] select-none flex items-center justify-center",
          beads !== undefined ? "border-transparent" : completed
            ? "bg-transparent border-ok-30"
            : "bg-transparent border-accent-25 hover:bg-accent-8"
        )}
        aria-label="اضغط للعد"
        aria-keyshortcuts="Space"
      >
        {children}
      </button>
    </div>
  );
}

// ─── Format timestamp ────────────────────────────────────────────────────────

function fmtTime(iso: string) {
  try {
    return new Date(iso).toLocaleString("ar-SA", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

// ─── Animated counter number: rolling digits ──────────────────────────────

function CounterNumber({ value }: { value: number }) {
  // The digits roll into place, like an odometer (RollingNumber).
  return (
    <div className="text-6xl font-black tabular-nums leading-none">
      <RollingNumber value={value} />
    </div>
  );
}

// ─── Today's count line ─────────────────────────────────────────────────────

function TodayLine({ tasbeehDailyLog }: { tasbeehDailyLog: Record<string, Record<string, number>> }) {
  const now = useNow(60_000);
  const totals = React.useMemo(() => {
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const day = tasbeehDailyLog[today] ?? {};
    const todayTotal = Object.values(day).reduce((s, v) => s + (Number(v) || 0), 0);
    let weekTotal = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const t = Object.values(tasbeehDailyLog[dk] ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
      weekTotal += t;
    }
    return { todayTotal, weekTotal };
  }, [tasbeehDailyLog, now]);
  if (totals.todayTotal === 0 && totals.weekTotal === 0) return null;
  return (
    <div className="mt-3 flex items-center justify-center gap-3 text-[11px] opacity-60 tabular-nums">
      <span>اليوم: <span className="font-semibold opacity-90">{arNum(totals.todayTotal)}</span></span>
      <span aria-hidden="true">·</span>
      <span>هذا الأسبوع: <span className="font-semibold opacity-90">{arNum(totals.weekTotal)}</span></span>
    </div>
  );
}

// Silence unused import warning — SebhaSession is used via the store
type _UseSession = SebhaSession;

// ─── 6B: Voice tasbeeh ──────────────────────────────────────────────────────

/** The last few words heard, for the line under the button. */
function lastWords(text: string, count = 4): string {
  return text.trim().split(/\s+/).slice(-count).join(" ");
}

function useVoiceTasbeeh(phrases: VoicePhrase[], onCount: (key: string) => void) {
  const [supported, setSupported] = React.useState(false);
  const [listening, setListening] = React.useState(false);
  const [starting, setStarting] = React.useState(false);
  const [heard, setHeard] = React.useState("");
  const stopRef = React.useRef<(() => void) | null>(null);
  const countRef = React.useRef(onCount);
  const phrasesRef = React.useRef(phrases);
  React.useEffect(() => {
    countRef.current = onCount;
    phrasesRef.current = phrases;
  });

  React.useEffect(() => {
    let alive = true;
    void voiceTasbeehAvailable().then((ok) => { if (alive) setSupported(ok); });
    return () => { alive = false; };
  }, []);

  const stop = React.useCallback(() => {
    const stopListening = stopRef.current;
    stopRef.current = null;
    stopListening?.();
    setListening(false);
    setHeard("");
  }, []);

  const toggle = React.useCallback(async () => {
    if (stopRef.current) { stop(); return; }
    if (starting) return;
    setStarting(true);
    let explained = false;
    try {
      stopRef.current = await startVoiceTasbeeh({
        phrases: phrasesRef.current,
        onCount: (key) => countRef.current(key),
        onHeard: setHeard,
        onState: (state) => {
          if (state === "denied") {
            explained = true;
            toast.error("اسمح بالميكروفون والتعرّف على الكلام لتفعيل العدّ بالصوت");
            stop();
          } else if (state === "error" || state === "unavailable") {
            explained = true;
            toast.error("توقف العدّ بالصوت، حاول مرة أخرى");
            stop();
          }
        },
      });
      setListening(true);
    } catch {
      if (!explained) toast.error("تعذر تشغيل العدّ بالصوت");
    } finally {
      setStarting(false);
    }
  }, [starting, stop]);

  // It does not listen on after the page is left, nor say so when it is come back to.
  React.useEffect(() => stop, [stop]);

  return { supported, listening, starting, heard, toggle };
}

// ─── 6C: Weekly stats bar chart ──────────────────────────────────────────────

function dateKeyOf(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function TasbeehStatsCard({
  tasbeehDailyLog,
  tasbeehLifetime,
  sebhaCustom,
}: {
  tasbeehDailyLog: Record<string, Record<string, number>>;
  tasbeehLifetime: Record<string, number>;
  sebhaCustom: { phrase: string; target: number } | null;
}) {
  const stats = React.useMemo(() => {
    const today = new Date();
    // The selected phrase's own counter, not the old shared "custom" bucket.
    const customKey = customCounterKey(sebhaCustom?.phrase);
    const allItems: Array<{ key: string; short: string }> = [
      ...TASBEEHAT,
      ...(sebhaCustom && (tasbeehLifetime[customKey] ?? 0) > 0
        ? [{ key: customKey, short: sebhaCustom.phrase }]
        : []),
    ];
    const thisWeek: Record<string, number> = {};
    const lastWeek: Record<string, number> = {};
    for (const item of allItems) { thisWeek[item.key] = 0; lastWeek[item.key] = 0; }
    for (let i = 0; i < 7; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const dk = dateKeyOf(d);
      const day = tasbeehDailyLog[dk] ?? {};
      for (const item of allItems) { thisWeek[item.key] += day[item.key] ?? 0; }
    }
    for (let i = 7; i < 14; i++) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const dk = dateKeyOf(d);
      const day = tasbeehDailyLog[dk] ?? {};
      for (const item of allItems) { lastWeek[item.key] += day[item.key] ?? 0; }
    }
    const maxVal = Math.max(1, ...allItems.flatMap(i => [thisWeek[i.key], lastWeek[i.key]]));
    return { thisWeek, lastWeek, maxVal, allItems };
  }, [tasbeehDailyLog, tasbeehLifetime, sebhaCustom]);

  const totalLifetime = Object.values(tasbeehLifetime).reduce((s, v) => s + (v ?? 0), 0);
  if (totalLifetime === 0 && Object.keys(tasbeehDailyLog).length === 0) return null;

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-4">
        <BarChart2 size={14} className="text-(--accent)" />
        <span className="text-sm font-semibold">إحصائيات التسبيح</span>
        <span className="text-[11px] opacity-50 mr-auto">هذا الأسبوع مقابل الماضي</span>
      </div>
      <div className="stack-y-3">
        {stats.allItems.map((item) => {
          const tw = stats.thisWeek[item.key] ?? 0;
          const lw = stats.lastWeek[item.key] ?? 0;
          const twPct = Math.round((tw / stats.maxVal) * 100);
          const lwPct = Math.round((lw / stats.maxVal) * 100);
          const lifetime = tasbeehLifetime[item.key] ?? 0;
          return (
            <div key={item.key}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] opacity-70 truncate max-w-[60%]">{item.short}</span>
                <span className="text-[10px] opacity-40 tabular-nums">مجموع: {lifetime.toLocaleString()}</span>
              </div>
              {/* This week bar */}
              <div className="flex items-center gap-2 mb-0.5">
                <span className="text-[9px] opacity-40 w-14 shrink-0">هذا: {tw.toLocaleString()}</span>
                <div className="flex-1 h-2 rounded-full bg-(--card) overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-(--dur-slow)"
                    style={{ width: `${twPct}%`, background: 'var(--accent)' }}
                  />
                </div>
              </div>
              {/* Last week bar */}
              <div className="flex items-center gap-2">
                <span className="text-[9px] opacity-40 w-14 shrink-0">سبق: {lw.toLocaleString()}</span>
                <div className="flex-1 h-2 rounded-full bg-(--card) overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-(--dur-slow)"
                    style={{ width: `${lwPct}%`, background: 'var(--card-2)' }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {/* Legend */}
      <div className="mt-3 flex items-center gap-4 justify-end">
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-1.5 rounded-full" style={{ background: 'var(--accent)' }} />
          <span className="text-[10px] opacity-50">هذا الأسبوع</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-1.5 rounded-full bg-(--card-2)" />
          <span className="text-[10px] opacity-50">الأسبوع الماضي</span>
        </div>
      </div>
    </Card>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────

const PlantingWindow = React.lazy(() =>
  import("@/components/ufuq/garden/PlantingWindow").then((m) => ({ default: m.PlantingWindow })),
);

export function SebhaPage() {

  // Persisted selections (survive page reload)
  const sebhaSelected = useNoorStore((s) => s.sebhaSelected) as TasbeehKey;
  const setSebhaSelected = useNoorStore((s) => s.setSebhaSelected);
  const sebhaTarget = useNoorStore((s) => s.sebhaTarget);
  const setSebhaTarget = useNoorStore((s) => s.setSebhaTarget);
  // Keep local aliases for brevity
  const selected: TasbeehKey = TASBEEHAT.some(t => t.key === sebhaSelected) || sebhaSelected === "custom" ? sebhaSelected : "subhanallah";
  const setSelected = setSebhaSelected;
  const target = (TARGETS as readonly number[]).includes(sebhaTarget) ? sebhaTarget as typeof TARGETS[number] : 100;
  const setTarget = (v: typeof TARGETS[number]) => setSebhaTarget(v);

  const [confirmReset, setConfirmReset] = React.useState(false);

  // وضع حر — free counting, no target. Toggled from the small chip in the header.
  const [tallyMode, setTallyMode] = React.useState(false);
  const [tallyCount, setTallyCount] = React.useState(0);

  // S2 - Custom dhikr form
  const [showCustomForm, setShowCustomForm] = React.useState(false);
  /**
   * Counting with the screen out of the way.
   *
   * The ring is a small target, and someone doing a long tasbeeh is looking at
   * the dhikr, not aiming at a button. In focus mode the whole screen counts:
   * everything behind it is dimmed and blurred so there is nothing to read and
   * nothing to hit by accident, and the only two controls are the count itself
   * and the way out.
   */
  const [focusMode, setFocusMode] = React.useState(false);
  // Back leaves the focus before it leaves the page.
  usePageMode(focusMode, () => setFocusMode(false));
  useOnBody("tasbeehFocus", focusMode && "on");

  const [customPhraseInput, setCustomPhraseInput] = React.useState("");
  const [customTargetInput, setCustomTargetInput] = React.useState("100");
  const [customColorInput, setCustomColorInput] = React.useState(CUSTOM_DHIKR_COLORS[0]!.hex);
  const [customTranslitInput, setCustomTranslitInput] = React.useState("");
  const [editingCustomId, setEditingCustomId] = React.useState<string | null>(null);

  // S3 - Sessions panel toggle
  const [showHistory, setShowHistory] = React.useState(false);

  // Tabs — "dua" removed per user request.
  const [activeTab, setActiveTab] = React.useState<"dhikr" | "asma">("dhikr");

  const quickTasbeeh = useNoorStore((s) => s.quickTasbeeh);
  const incQuickTasbeeh = useNoorStore((s) => s.incQuickTasbeeh);
  const resetQuickTasbeeh = useNoorStore((s) => s.resetQuickTasbeeh);
  const resetAllQuickTasbeeh = useNoorStore((s) => s.resetAllQuickTasbeeh);
  const prefs = useNoorStore((s) => s.prefs);
  // «أفق» with its garden: each dhikr is planted in a window above the counter,
  // and the header is kept short so both are on screen together.
  const garden = prefs.designMode === "ufuq" && prefs.ufuqLook !== "plain";
  // The classic design counts on a string of glass beads, on the open sky (Misbaha.tsx).
  const beads = prefs.designMode !== "ufuq";
  const sebhaSessions = useNoorStore((s) => s.sebhaSessions);
  const addSebhaSession = useNoorStore((s) => s.addSebhaSession);
  const clearSebhaSessions = useNoorStore((s) => s.clearSebhaSessions);
  const sebhaCustom = useNoorStore((s) => s.sebhaCustom);
  const setSebhaCustom = useNoorStore((s) => s.setSebhaCustom);
  const sebhaCustomList = useNoorStore((s) => s.sebhaCustomList);
  const addSebhaCustomItem = useNoorStore((s) => s.addSebhaCustomItem);
  const updateSebhaCustomItem = useNoorStore((s) => s.updateSebhaCustomItem);
  const deleteSebhaCustomItem = useNoorStore((s) => s.deleteSebhaCustomItem);
  const reorderSebhaCustomList = useNoorStore((s) => s.reorderSebhaCustomList);
  const tasbeehDailyLog = useNoorStore((s) => s.tasbeehDailyLog);
  const tasbeehLifetime = useNoorStore((s) => s.tasbeehLifetime);
  const tasbeehStreak = useNoorStore((s) => s.tasbeehStreak);
  const tasbeehStreakBest = useNoorStore((s) => s.tasbeehStreakBest);
  const tasbeehLastActiveDate = useNoorStore((s) => s.tasbeehLastActiveDate);
  const recordTasbeehActivity = useNoorStore((s) => s.recordTasbeehActivity);
  const tasbeehDailyGoal = useNoorStore((s) => s.tasbeehDailyGoal);
  const setTasbeehDailyGoal = useNoorStore((s) => s.setTasbeehDailyGoal);
  const tasbeehGoalCelebratedDate = useNoorStore((s) => s.tasbeehGoalCelebratedDate);
  const markTasbeehGoalCelebrated = useNoorStore((s) => s.markTasbeehGoalCelebrated);
  const incAsmaHusnaCount = useNoorStore((s) => s.incAsmaHusnaCount);
  const asmaHusnaCounts = useNoorStore((s) => s.asmaHusnaCounts);

  // Today's leaderboard tasbeeh challenge
  const civilDay = useTodayKey();
  const dailyChallenge = React.useMemo(() => getDailyTasbeeh(civilDay), [civilDay]);

  // Sync custom phrase form with stored custom dhikr
  useAsItOpens(() => {
    if (sebhaCustom) {
      setCustomPhraseInput(sebhaCustom.phrase);
      setCustomTargetInput(String(sebhaCustom.target));
    }
  }, [sebhaCustom]);

  const current =
    selected === "custom"
      ? { key: "custom" as const, label: sebhaCustom?.phrase ?? "ذكر مخصص", short: sebhaCustom?.phrase ?? "ذكر مخصص", hint: "", accent: undefined as string | undefined }
      : TASBEEHAT.find((item) => item.key === selected) ?? TASBEEHAT[0];

  const effectiveTarget = selected === "custom" ? (sebhaCustom?.target ?? 100) : target;
  /** Which counter the screen is actually reading and writing right now. */
  const counterKey = selected === "custom" ? customCounterKey(sebhaCustom?.phrase) : selected;
  const count = tallyMode ? tallyCount : Number(quickTasbeeh[counterKey] ?? 0);
  const percent = tallyMode ? 0 : pct(Math.min(count, effectiveTarget), effectiveTarget);
  const remaining = tallyMode ? null : Math.max(0, effectiveTarget - count);
  const completed = !tallyMode && count >= effectiveTarget;

  // increment accepts an optional keyOverride so voice recognition can count
  // a matched phrase's key directly (avoids stale-closure bug when key differs
  // from the currently selected item).
  const increment = React.useCallback((keyOverride?: TasbeehKey | React.SyntheticEvent) => {
    // Some call sites wire `onClick={increment}` directly. React passes the
    // SyntheticEvent as the first argument, but we expect either no arg OR a
    // TasbeehKey. Detect and ignore the SyntheticEvent case.
    const isSyntheticEvent = keyOverride != null
      && typeof keyOverride === "object"
      && ("nativeEvent" in (keyOverride as object) || "persist" in (keyOverride as object) || "currentTarget" in (keyOverride as object));
    const override: TasbeehKey | undefined = isSyntheticEvent ? undefined : (keyOverride as TasbeehKey | undefined);
    if (tallyMode) {
      // وضع حر: count locally, with the same vibration as every other counter
      // (no target: a tap, and two taps at each 33 and 100).
      const nextCount = tallyCount + 1;
      // Functional update: voice counting can add several in one go.
      setTallyCount((value) => value + 1);
      countHaptic(prefs, nextCount, tallyCount, null);
      return;
    }
    const picked = (override ?? selected) as string;
    const activeKey = picked === "custom" ? customCounterKey(sebhaCustom?.phrase) : picked;
    const activeEffTarget =
      picked === "custom" ? (sebhaCustom?.target ?? 100) : target;
    const activeLabel = override
      ? (TASBEEHAT.find((t) => t.key === override)?.short ?? override)
      : current.short;
    // Read fresh value from the store to avoid stale-closure on rapid taps
    const beforeCount = Number(useNoorStore.getState().quickTasbeeh[activeKey] ?? 0);
    const next = incQuickTasbeeh(activeKey, activeEffTarget);
    if (next === beforeCount && beforeCount >= activeEffTarget) {
      toast("اكتملت التسبيحة ✓ اضغط \"تصفير الحالي\" للبدء من جديد", { id: "tasbeeh-blocked" });
      return;
    }
    countHaptic(prefs, next, beforeCount, activeEffTarget);
    const reachedTarget = next === activeEffTarget;
    // Streak + activity
    recordTasbeehActivity(getLocalDateKey());
    // Daily goal completion
    const todayKey = getLocalDateKey();
    const todayTotal = Object.values(useNoorStore.getState().tasbeehDailyLog[todayKey] ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
    if (tasbeehDailyGoal > 0 && todayTotal >= tasbeehDailyGoal && tasbeehGoalCelebratedDate !== todayKey) {
      markTasbeehGoalCelebrated(todayKey);
      const getConfetti = async () => (opts: Record<string, unknown>) => { void celebrate([opts]); };
      getConfetti().then((c) => {
        c({ particleCount: 120, spread: 100, startVelocity: 32, scalar: 1, origin: { y: 0.5 } });
      });
      const profile = SOUND_PROFILES.find((p) => p.id === prefs.tasbeehSoundProfile) ?? SOUND_PROFILES[0]!;
      playCompletionSound(prefs.tasbeehSoundEnabled, profile);
      toast.success(`أتممت هدف اليوم (${tasbeehDailyGoal}) 🎉`, { duration: 3500 });
    }
    if (reachedTarget) {
      const getConfetti = async () => (opts: Record<string, unknown>) => { void celebrate([opts]); };
      getConfetti().then((c) => {
        c({ particleCount: 80, spread: 80, startVelocity: 28, scalar: 0.9, origin: { y: 0.6 } });
        setTimeout(() => c({ particleCount: 40, spread: 90, startVelocity: 18, scalar: 0.85, origin: { x: 0.2, y: 0.75 } }), 320);
      });
      const profile = SOUND_PROFILES.find((p) => p.id === prefs.tasbeehSoundProfile) ?? SOUND_PROFILES[0]!;
      playCompletionSound(prefs.tasbeehSoundEnabled, profile);
      addSebhaSession({
        dhikrKey: activeKey,
        dhikrLabel: activeLabel,
        count: next,
        target: activeEffTarget,
        timestamp: new Date().toISOString(),
      });
      toast.success("اكتمل هدف التسبيح 🎉", { duration: 2500 });
      if (prefs.autoAdvanceDhikr) {
        const idx = TASBEEHAT.findIndex((t) => t.key === activeKey);
        if (idx >= 0 && idx < TASBEEHAT.length - 1) {
          const nextKey = TASBEEHAT[idx + 1].key;
          setTimeout(() => setSelected(nextKey), 700);
        } else if (idx === TASBEEHAT.length - 1) {
          setTimeout(() => setSelected(TASBEEHAT[0].key), 700);
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tallyMode, tallyCount, incQuickTasbeeh, prefs.enableHaptics, prefs.hapticStrength, prefs.tasbeehSoundEnabled, prefs.autoAdvanceDhikr, prefs.tasbeehSoundProfile, selected, target, sebhaCustom, current.short, addSebhaSession, setSelected, recordTasbeehActivity, tasbeehDailyGoal, tasbeehGoalCelebratedDate, markTasbeehGoalCelebrated]);

  useCountHapticsReady();

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (target?.closest?.('[role="dialog"],[role="alertdialog"],[data-state="open"][aria-modal="true"]')) return;
      if (showCustomForm || showHistory || confirmReset) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); increment(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [increment, showCustomForm, showHistory, confirmReset]);

  // Intentionally not adding fast-tasbeeh here: per user request, only one
  // single tap at a time should register — no long-press bulk, no double-click
  // menu, no drag-to-count. The pointer handlers on CircularRing still
  // support a single tap-as-click; everything else is dropped.

  // Android-style physical volume-button increment (when turned on in the tasbeeh settings)
  React.useEffect(() => {
    if (!prefs.tasbeehVolumeKeysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "AudioVolumeUp" || e.key === "AudioVolumeDown") {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
        e.preventDefault();
        if (e.key === "AudioVolumeUp") increment();
        else {
          // Decrement: manually rewind by 1 if count > 0
          const k = selected;
          const before = Number(useNoorStore.getState().quickTasbeeh[k] ?? 0);
          if (before > 0) useNoorStore.setState((s) => ({ quickTasbeeh: { ...s.quickTasbeeh, [k]: before - 1 } }));
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prefs.tasbeehVolumeKeysEnabled, increment, selected]);

  // Share current stats
  const shareStats = React.useCallback(async () => {
    const todayKey = getLocalDateKey();
    const todayTotal = Object.values(useNoorStore.getState().tasbeehDailyLog[todayKey] ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
    const week = (() => {
      let t = 0;
      const now = new Date();
      for (let i = 0; i < 7; i++) {
        const d = new Date(now); d.setDate(now.getDate() - i);
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        t += Object.values(useNoorStore.getState().tasbeehDailyLog[k] ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
      }
      return t;
    })();
    const life = Object.values(useNoorStore.getState().tasbeehLifetime).reduce((s, v) => s + (Number(v) || 0), 0);
    const text = `إحصائياتي في أثر:\n• اليوم: ${arNum(todayTotal)} تسبيحة\n• هذا الأسبوع: ${arNum(week)} تسبيحة\n• الإجمالي: ${arNum(life)} تسبيحة\n🔥 سلسلة ${tasbeehStreak} يوم\n\n﴿ فَاذْكُرُونِي أَذْكُرْكُمْ ﴾`;
    try {
      await shareOrCopy(text, { copiedMessage: "تم نسخ الإحصائيات" });
    } catch { /* ignore */ }
  }, [tasbeehStreak]);

  // 6B: Voice tasbeeh — each phrase heard counts once, on its own counter.
  // The matched key is passed straight to increment() so it lands on the
  // right dhikr even before React re-renders with the new selection.
  const customVoicePhrase = sebhaCustom?.phrase?.trim() ?? "";
  const voicePhrases = React.useMemo<VoicePhrase[]>(() => {
    const builtIn = VOICE_TASBEEH_PHRASES.map((phrase) => normalizeArabic(phrase.text));
    const custom = normalizeArabic(customVoicePhrase);
    return custom.length >= 3 && !builtIn.includes(custom)
      ? [...VOICE_TASBEEH_PHRASES, { key: "custom", text: customVoicePhrase }]
      : VOICE_TASBEEH_PHRASES;
  }, [customVoicePhrase]);
  const voice = useVoiceTasbeeh(
    voicePhrases,
    React.useCallback((key: string) => {
      if (tallyMode) { increment(); return; }
      const matched = key === "custom" ? "custom" : TASBEEHAT.find((t) => t.key === key)?.key;
      if (!matched) return;
      if (matched !== selected) setSelected(matched);
      increment(matched);
    }, [tallyMode, selected, increment, setSelected]),
  );
  // Counting taps keep the screen on; counting by voice keeps it on throughout.
  useKeepScreenAwake(true, { idleMinutes: voice.listening ? null : undefined });

  const totalDone = TASBEEHAT.reduce(
    (sum, item) => sum + Math.min(Number(quickTasbeeh[item.key] ?? 0), target),
    0
  );
  const totalTarget = TASBEEHAT.length * target;
  const allPercent = pct(totalDone, totalTarget);

  function handleReset() {
    if (tallyMode) {
      setTallyCount(0);
      toast.success("تم تصفير العداد الحر");
      return;
    }
    resetQuickTasbeeh(selected === "custom" ? customCounterKey(sebhaCustom?.phrase) : selected);
    toast.success("تم تصفير الذكر الحالي");
  }

  function saveCustomDhikr() {
    const phrase = customPhraseInput.trim();
    const t = Math.max(1, Math.min(10000, Number(customTargetInput) || 100));
    const color = isValidHexColor(customColorInput) ? customColorInput : CUSTOM_DHIKR_COLORS[0]!.hex;
    const translit = customTranslitInput.trim() || undefined;
    if (!phrase) { toast.error("أدخل نص الذكر"); return; }
    if (editingCustomId) {
      updateSebhaCustomItem(editingCustomId, { phrase, target: t, color, transliteration: translit });
      setSebhaCustom({ phrase, target: t });
      toast.success("تم تحديث الذكر");
    } else {
      const id = addSebhaCustomItem({ phrase, target: t, color, transliteration: translit });
      setSebhaCustom({ phrase, target: t });
      setSelected("custom");
      toast.success("تم حفظ الذكر المخصص");
      void id;
    }
    setShowCustomForm(false);
    setEditingCustomId(null);
  }

  function openEditCustom(item: CustomDhikr) {
    setCustomPhraseInput(item.phrase);
    setCustomTargetInput(String(item.target));
    setCustomColorInput(item.color);
    setCustomTranslitInput(item.transliteration ?? "");
    setEditingCustomId(item.id);
    setShowCustomForm(true);
  }

  function openNewCustom() {
    setCustomPhraseInput("");
    setCustomTargetInput("100");
    setCustomColorInput(suggestColorForPhrase(""));
    setCustomTranslitInput("");
    setEditingCustomId(null);
    setShowCustomForm(true);
  }

  function pickCustomItem(item: CustomDhikr) {
    setSebhaCustom({ phrase: item.phrase, target: item.target });
    setSelected("custom");
    toast.success(`تم اختيار: ${item.phrase}`);
  }

  return (
    <div className="stack-y-3 page-enter">
      {focusMode && (
        <div
          className="sebha-focus"
          role="button"
          tabIndex={0}
          aria-label={`عدّ ${current.short}`}
          onPointerDown={(e) => {
            // Counting on pointerdown, not click: it is the press people feel,
            // and it survives the finger moving a little on a long session.
            if ((e.target as HTMLElement).closest("[data-focus-exit]")) return;
            increment();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") { setFocusMode(false); return; }
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); increment(); }
          }}
        >
          <button
            type="button"
            data-focus-exit
            className="sebha-focus-exit"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setFocusMode(false)}
            aria-label="إنهاء وضع التركيز"
          >
            <X size={18} aria-hidden="true" />
          </button>

          <div className="sebha-focus-body" aria-live="polite">
            <div className="sebha-focus-count">{arNum(count)}</div>
            {!tallyMode && <div className="sebha-focus-target">من {arNum(effectiveTarget)}</div>}
            <div className="sebha-focus-phrase arabic-text">{current.short}</div>
          </div>

          <div className="sebha-focus-hint">اضغط في أي مكان للعدّ</div>
        </div>
      )}
      {/* Tabs — kept simple: only "ذكر" and "أسماء" per user request. */}
      <div className="flex items-center gap-1 rounded-2xl border border-(--stroke) bg-(--card) p-1" role="tablist" aria-label="أقسام السبحة">
        {[
          { id: "dhikr", label: "ذكر", icon: Sparkles },
          { id: "asma", label: "أسماء", icon: ActivityIcon },
        ].map((t) => (
          <button key={t.id} role="tab" aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id as typeof activeTab)}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition",
              activeTab === t.id ? "bg-(--accent) text-(--on-accent)" : "text-(--muted) hover:bg-(--card-2)"
            )}>
            <t.icon size={13} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Header card */}
      <Card className="p-5 overflow-hidden relative">
        {/* The text keeps at least 13rem (more with a bigger font size); on a
            narrow screen the buttons move under it instead of squeezing it to
            a word a line. */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className={cn("flex items-center gap-3 min-w-0", garden ? "flex-1" : "flex-[1_1_calc(13*var(--zrem))]")}>
            {/* «أفق» has its own back button in the top bar. */}
            {!garden && (
              <IconButton aria-label="رجوع" onClick={goBack}>
                <ArrowRight size={18} aria-hidden="true" />
              </IconButton>
            )}
            <div className="min-w-0">
              {!garden && (
                <div className="flex items-center gap-2 flex-wrap">
                  <Sparkles size={15} aria-hidden="true" className="text-(--accent)" />
                  <span className="text-xs font-semibold opacity-60">سبحة ذكية</span>
                  {<Badge><Num>{[totalDone, "/", totalTarget]}</Num></Badge>}
                </div>
              )}
              <h1 className={cn("text-xl md:text-2xl font-bold leading-tight", !garden && "mt-2")}>السبحة اليومية</h1>
              {!garden && (
                <div className="mt-1 text-sm opacity-65 leading-6">
                  عداد هادئ للتسبيح والصلاة على النبي، محفوظ ضمن يومك الإيماني.
                </div>
              )}
              {/* Leaderboard daily challenge */}
              <div className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[11px] opacity-60">
                <Target size={11} aria-hidden="true" className="text-(--accent) shrink-0" />
                <span>تحدي اليوم في الترتيب:</span>
                <span className="font-semibold text-(--accent)">{dailyChallenge.label} × <Num>{dailyChallenge.target}</Num></span>
              </div>
            </div>
          </div>
          <div className="shrink-0 flex flex-col items-end gap-2">
            {/* وضع حر — free counting chip. Toggles to "no target" counting mode.
                With the garden, «حر» in the row of targets below is the one switch. */}
            {!garden && <button type="button"
              aria-label="تفعيل وضع العدّ الحر"
              aria-pressed={tallyMode}
              onClick={() => setTallyMode((v) => !v)}
              className={cn(
                "flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-bold transition",
                tallyMode
                  ? "bg-accent-20 border-accent-50 text-(--accent) shadow-[0_0_18px_-2px_rgba(125,211,252,0.45)]"
                  : "border-(--stroke) bg-(--card) text-(--muted) hover:bg-(--card-2)"
              )}>
              <Timer size={11} aria-hidden="true" />
              {tallyMode ? "وضع حر مُفعّل" : "وضع حر"}
            </button>}
            {/* S3 - Sessions history toggle + global reset */}
            <div className="flex items-center gap-2">
            <IconButton
              aria-label="سجل الجلسات"
              aria-expanded={showHistory}
              aria-controls="sebha-history-panel"
              onClick={() => setShowHistory((v) => !v)}
              className={cn(showHistory && "text-(--accent)")}
            >
              <History size={17} aria-hidden="true" />
            </IconButton>
            {confirmReset ? (
              <>
                <Button size="sm" variant="danger" onClick={() => {
                  resetAllQuickTasbeeh();
                  setConfirmReset(false);
                  toast.success("تم تصفير السبحة");
                }}>تأكيد</Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirmReset(false)}>إلغاء</Button>
              </>
            ) : (
              <IconButton aria-label="تصفير كل التسابيح" onClick={() => setConfirmReset(true)} title="تصفير كل التسابيح">
                <RotateCw size={17} aria-hidden="true" />
              </IconButton>
            )}
            </div>
          </div>
        </div>
        <div
          className="mt-4 h-2 rounded-full bg-(--card) border border-(--stroke) overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(allPercent)}
          aria-label={`تقدم الجلسة: ${Math.round(allPercent)}%`}
        >
          <div className="h-full progress-accent transition-[width] duration-(--dur-open)" style={{ width: `${allPercent}%` }} />
        </div>
      </Card>

      {/* S3 - Sessions history panel */}
      <Expand open={showHistory}>
        <Card id="sebha-history-panel" className="p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <History size={15} aria-hidden="true" className="text-(--accent)" />
              <span className="text-sm font-semibold">سجل الجلسات</span>
              {sebhaSessions.length > 0 && <Badge>{sebhaSessions.length}</Badge>}
            </div>
            {sebhaSessions.length > 0 && (
              <div className="flex items-center gap-2">
                <button type="button"
                  onClick={async () => {
                    const lines = sebhaSessions.slice(0, 10).map(
                      (s) => `• ${s.dhikrLabel}: ${s.count}${s.target ? `/${s.target}` : ""}`
                    );
                    const text = `جلسات التسبيح اليوم:\n${lines.join("\n")}`;
                    await shareOrCopy(text);
                  }}
                  className="flex items-center gap-1 text-xs opacity-50 hover:opacity-80 transition"
                >
                  <Share2 size={13} />
                  مشاركة
                </button>
                <button type="button"
                  onClick={() => { clearSebhaSessions(); toast.success("تم مسح السجل"); }}
                  className="flex items-center gap-1 text-xs opacity-50 hover:opacity-80 hover:text-(--danger) transition"
                >
                  <Trash2 size={13} />
                  مسح
                </button>
              </div>
            )}
          </div>
          {sebhaSessions.length === 0 ? (
            <div className="text-xs opacity-40 text-center py-4">لا توجد جلسات مسجلة بعد</div>
          ) : (
            <div className="stack-y-2 max-h-60 overflow-y-auto">
              {sebhaSessions.map((s, i) => (
                <div key={`${s.timestamp}-${s.dhikrKey}-${i}`} className="flex items-center justify-between gap-3 rounded-xl bg-(--card) px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {s.target === null
                      ? <ActivityIcon size={12} aria-hidden="true" className="text-(--accent) shrink-0" />
                      : <CheckCircle2 size={12} className="text-(--ok) shrink-0" />}
                    <span className="truncate opacity-85">{s.dhikrLabel}</span>
                    <Badge>{s.count}{s.target ? `/${s.target}` : ""}</Badge>
                  </div>
                  <span className="opacity-40 shrink-0">{fmtTime(s.timestamp)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </Expand>

      {/* Counter card */}
      <Card data-open-sky={beads ? "" : undefined} className="p-5 text-center">
        {/*
          Unified mode row. The user picks between a fixed number
          (1000 / 100 / 33) and the unbounded "وضع حر" free-count mode.
          - Always visible — picking a quick azkar chip below must not
            hide this row (the user explicitly asked for this).
          - Active state shows a small accent dot inside the chip.
        */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div
            role="radiogroup"
            aria-label="وضع العدّ"
            className={cn(
              "flex items-center gap-1 rounded-2xl border border-(--stroke) bg-(--card) p-1 max-w-full",
              // One row on a narrow phone, so the ring stays in reach under the garden.
              garden ? "w-full [&>button]:min-w-0 [&>button]:flex-auto [&>button]:px-1.5" : "flex-wrap",
            )}
          >
            {TARGETS.map((value) => (
              <button
                type="button"
                role="radio"
                key={value}
                aria-checked={!tallyMode && target === value}
                onClick={() => {
                  setTallyMode(false);
                  setTarget(value);
                }}
                className={cn(
                  "min-w-12 rounded-xl px-3 py-2 text-xs font-bold transition",
                  !tallyMode && target === value
                    ? "bg-(--accent) text-(--on-accent) shadow-[0_0_18px_-4px_var(--accent)]"
                    : "text-(--muted) hover:bg-(--card-2)"
                )}
              >
                {toArabicNumeral(value)}
              </button>
            ))}
            {/* وضع حر — free count, no target. Sits in the same row as
                the number chips so the user can swap modes in one tap. */}
            <button
              type="button"
              role="radio"
              aria-checked={tallyMode}
              onClick={() => {
                setTallyMode((v) => !v);
                if (!tallyMode) {
                  toast.success("تم تفعيل وضع العدّ الحر");
                }
              }}
              className={cn(
                "min-w-12 rounded-xl px-3 py-2 text-xs font-bold transition flex items-center justify-center gap-1.5",
                tallyMode
                  ? "bg-accent-15 border border-accent-50 text-(--accent) shadow-[0_0_18px_-4px_var(--accent)]"
                  : "text-(--muted) hover:bg-(--card-2) border border-transparent",
              )}
              title="بدون هدف — عدّ حر"
            >
              <Timer size={11} aria-hidden="true" />
              حر
            </button>
            <button
              type="button"
              onClick={() => setFocusMode(true)}
              className="min-w-12 rounded-xl px-3 py-2 text-xs font-bold transition flex items-center justify-center gap-1.5 text-(--muted) hover:bg-(--card-2) border border-transparent"
              title="عدّ بالضغط في أي مكان"
            >
              <Focus size={11} aria-hidden="true" />
              تركيز
            </button>
          </div>
          {!garden && (
            <Button variant="secondary" onClick={handleReset}>
              <RotateCw size={16} aria-hidden="true" />
              تصفير الحالي
            </Button>
          )}
        </div>

        {garden && (
          <React.Suspense fallback={<div className="u-planting" aria-hidden="true" />}>
            <PlantingWindow freeCounts={tallyCount} />
          </React.Suspense>
        )}

        {/* S4 - Circular ring counter (single tap only) */}
        <div
          data-sebha-counter
          className={cn(garden && "relative")}
        >
          {/* Beside the ring's curve, so it takes no row of its own. */}
          {garden && (
            <IconButton className="absolute top-0 start-0" aria-label="تصفير الحالي" title="تصفير الحالي" onClick={handleReset}>
              <RotateCw size={17} aria-hidden="true" />
            </IconButton>
          )}
          <CircularRing percent={percent} completed={completed} onClick={increment} accent={selected === "custom" ? undefined : current.accent} beads={beads ? count : undefined}>
            <div className="text-center">
              {!beads && prefs.tasbeehMascotEnabled !== false && (
                <div className="relative w-11 h-11 mx-auto mb-1">
                  <DhikrMascot mascot={mascotForPhrase(current.short)} accent={current.accent} />
                </div>
              )}
              <div className="text-xs opacity-55 mb-2">{current.short}</div>
              <CounterNumber value={count} />
              {tallyMode ? (
                <div className="mt-2 text-xs opacity-60">وضع حر — بلا هدف</div>
              ) : (
                <div className="mt-2 text-xs opacity-60">من <Num>{effectiveTarget}</Num></div>
              )}
            </div>
          </CircularRing>
        </div>

        {/* Status line */}
        <div className="mt-4 flex items-center justify-center gap-2 text-sm opacity-75">
          {tallyMode ? (
            <><Timer size={17} aria-hidden="true" className="text-(--accent)" />عدّ حر — بدون هدف</>
          ) : completed ? (
            <><CheckCircle2 size={17} aria-hidden="true" className="text-(--ok)" />تم الهدف</>
          ) : (
            <><Target size={17} aria-hidden="true" className="text-(--accent)" /><span><Num>{remaining ?? 0}</Num> متبقي</span></>
          )}
        </div>

        {/* Voice tasbeeh */}
        {voice.supported && (
          <div className="mt-3 flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => void voice.toggle()}
              aria-pressed={voice.listening}
              disabled={voice.starting}
              className={cn(
                "flex items-center gap-1.5 rounded-2xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95",
                voice.listening
                  ? "border-accent-35 bg-accent-15 text-(--accent)"
                  : "border-(--stroke) text-(--muted) hover:bg-(--card-2)",
                voice.starting && "opacity-60",
              )}
            >
              {voice.listening ? (
                <span className="relative flex h-3.5 w-3.5 items-center justify-center" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-(--accent) opacity-40 motion-reduce:animate-none" />
                  <Mic size={13} className="relative" />
                </span>
              ) : (
                <Mic size={14} aria-hidden="true" />
              )}
              {voice.starting ? "جارٍ التحضير…" : voice.listening ? "أسمعك… اضغط للإيقاف" : "سبّح بصوتك"}
            </button>
            {voice.listening && (
              <div className="max-w-64 truncate text-[11px] opacity-60" aria-live="polite">
                {voice.heard ? `«${lastWords(voice.heard)}»` : "قل: سبحان الله، الحمد لله، الله أكبر…"}
              </div>
            )}
          </div>
        )}

        {/* Share-on-completion */}
        {completed && (
          <button type="button"
            onClick={async () => {
              const label = current.short || "السبحة";
              const text = `${label} × ${effectiveTarget}\n\n﴿ فَاذْكُرُونِي أَذْكُرْكُمْ ﴾\n`;
              try {
                await shareOrCopy(text, { copiedMessage: "تم نسخ الذكر" });
              } catch { /* ignore */ }
            }}
            className="mt-3 mx-auto flex items-center gap-1.5 rounded-2xl border border-accent-35 bg-accent-15 px-3 py-1.5 text-xs font-semibold text-(--accent) transition active:scale-95"
            aria-label="مشاركة اكتمال الذكر"
          >
            <Share2 size={13} aria-hidden="true" />
            مشاركة الإنجاز
          </button>
        )}

        {/* Today's count line */}
        <TodayLine tasbeehDailyLog={tasbeehDailyLog} />
      </Card>

      {/* Quick-select phrase shortcuts */}
      <div>
        <div data-on-garden="" className="w-fit text-[10px] font-semibold opacity-40 mb-2 uppercase tracking-wider px-1">أذكار سريعة</div>
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {QUICK_SEBHA_PHRASES.map((qp) => {
            const isActiveQP = selected === "custom" && sebhaCustom?.phrase === qp.phrase;
            return (
              <button
                key={qp.phrase}
                type="button"
                onClick={() => {
                  setSebhaCustom({ phrase: qp.phrase, target: qp.target });
                  setSelected("custom");
                  toast.success("تم اختيار الذكر");
                }}
                className={cn(
                  "shrink-0 px-3 py-2 rounded-2xl text-xs font-medium transition-all active:scale-95 arabic-text whitespace-nowrap border",
                  isActiveQP
                    ? "bg-accent-15 border-accent-40 text-(--accent)"
                    : "border-(--stroke) bg-(--card) hover:bg-(--card-2)"
                )}
              >
                {qp.phrase}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tasbeehat grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {TASBEEHAT.map((item) => {
          const itemCount = Number(quickTasbeeh[item.key] ?? 0);
          const itemPercent = pct(Math.min(itemCount, target), target);
          const active = item.key === selected;
          const itemDone = itemCount >= target;
          return (
            <button type="button"
              key={item.key}
              onClick={() => setSelected(item.key)}
              className={cn(
                "glass rounded-3xl p-4 text-right border transition active:scale-[.98]",
                active ? "border-accent-35 bg-accent-8"
                : itemDone ? "border-ok-35 bg-ok-6 hover:bg-ok-8"
                : "border-(--stroke) hover:bg-(--card)"
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="arabic-text text-base font-bold leading-7">{item.label}</div>
                  <div className="mt-1 text-xs opacity-55 leading-5">{item.hint}</div>
                </div>
                <Badge><Num>{[Math.min(itemCount, target), "/", target]}</Num></Badge>
              </div>
              <div
                className="mt-3 h-1.5 rounded-full bg-(--card) overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(Math.round(itemPercent), 100)}
                aria-label={`${item.label}: ${Math.min(itemCount, target)} من ${target}`}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${itemPercent}%`, background: itemPercent >= 100 ? "var(--ok)" : (item.accent ?? "var(--accent)") }}
                />
              </div>
            </button>
          );
        })}

        {/* S2 - Custom dhikr card */}
        {sebhaCustom ? (
          <div
            className={cn(
              "relative glass rounded-3xl p-4 text-right border transition",
              selected === "custom"
                ? "border-accent-35 bg-accent-8"
                : "border-(--stroke) hover:bg-(--card)"
            )}
          >
            <button
              type="button"
              onClick={() => setSelected("custom")}
              aria-pressed={selected === "custom"}
              aria-label={`اختيار الذكر المخصص: ${sebhaCustom.phrase}`}
              className="block w-full border-0 bg-transparent p-0 text-right text-inherit cursor-pointer active:scale-[.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-50"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="arabic-text text-base font-bold leading-7 truncate">{sebhaCustom.phrase}</div>
                  <div className="mt-1 text-xs opacity-55">ذكر مخصص، هدف {sebhaCustom.target}</div>
                </div>
                <div className="flex items-center gap-1">
                  <Badge><Num>{[Math.min(Number(quickTasbeeh[customCounterKey(sebhaCustom.phrase)] ?? 0), sebhaCustom.target), "/", sebhaCustom.target]}</Num></Badge>
                  <span aria-hidden="true" className="block h-[21px] w-[21px] shrink-0" />
                </div>
              </div>
              <div
                className="mt-3 h-1.5 rounded-full bg-(--card) overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(Math.round(pct(Math.min(Number(quickTasbeeh[customCounterKey(sebhaCustom.phrase)] ?? 0), sebhaCustom.target), sebhaCustom.target)), 100)}
                aria-label={`${sebhaCustom.phrase}: ${Math.min(Number(quickTasbeeh[customCounterKey(sebhaCustom.phrase)] ?? 0), sebhaCustom.target)} من ${sebhaCustom.target}`}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${pct(Math.min(Number(quickTasbeeh[customCounterKey(sebhaCustom.phrase)] ?? 0), sebhaCustom.target), sebhaCustom.target)}%`,
                    background:
                      pct(Math.min(Number(quickTasbeeh[customCounterKey(sebhaCustom.phrase)] ?? 0), sebhaCustom.target), sebhaCustom.target) >= 100
                        ? "var(--ok)"
                        : "var(--accent)",
                  }}
                />
              </div>
            </button>
            <button
              type="button"
              onClick={openNewCustom}
              className="absolute inset-e-4 top-4 grid h-[21px] w-[21px] place-items-center rounded-md border-0 bg-transparent p-1 opacity-40 transition hover:opacity-80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-50"
              aria-label="تعديل الذكر المخصص"
            >
              <Pencil size={13} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button type="button"
            onClick={openNewCustom}
            className="glass rounded-3xl p-4 text-center border border-dashed border-(--stroke) hover:bg-(--card) transition active:scale-[.98] flex flex-col items-center justify-center gap-2 min-h-[100px]"
          >
            <Plus size={20} aria-hidden="true" className="opacity-40" />
            <span className="text-xs opacity-50">إضافة ذكر مخصص</span>
          </button>
        )}
      </div>

      {/* NEW: custom dhikr library (CRUD + reorder) */}
      {sebhaCustomList.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <BookHeart size={14} className="text-(--accent)" />
            <span className="text-sm font-semibold">أذكاري المخصصة</span>
            <Badge>{sebhaCustomList.length}</Badge>
          </div>
          <div className="stack-y-2">
            {sebhaCustomList.map((item, idx) => (
              <div key={item.id} className="flex items-center gap-2 rounded-xl bg-(--card) border border-(--stroke) px-3 py-2">
                <div className="w-2 h-8 rounded-full shrink-0" style={{ background: item.color }} aria-hidden="true" />
                <button type="button" onClick={() => pickCustomItem(item)} className="flex-1 text-right min-w-0">
                  <div className="arabic-text text-sm font-semibold truncate">{item.phrase}</div>
                  {item.transliteration && <div className="text-[10px] opacity-50 truncate">{item.transliteration}</div>}
                  <div className="text-[10px] opacity-55">هدف {item.target}</div>
                </button>
                <button type="button" onClick={() => reorderSebhaCustomList(item.id, "up")} disabled={idx === 0}
                  className="p-1 opacity-50 hover:opacity-90 disabled:opacity-20" aria-label="نقل للأعلى">
                  <MoveUp size={12} />
                </button>
                <button type="button" onClick={() => reorderSebhaCustomList(item.id, "down")} disabled={idx === sebhaCustomList.length - 1}
                  className="p-1 opacity-50 hover:opacity-90 disabled:opacity-20" aria-label="نقل للأسفل">
                  <MoveDown size={12} />
                </button>
                <button type="button" onClick={() => openEditCustom(item)} className="p-1 opacity-50 hover:opacity-90" aria-label="تعديل">
                  <Pencil size={12} />
                </button>
                <button type="button" onClick={() => { deleteSebhaCustomItem(item.id); toast.success("تم حذف الذكر"); }}
                  className="p-1 opacity-50 hover:opacity-90 hover:text-(--danger)" aria-label="حذف">
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={openNewCustom}
            className="mt-3 w-full flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-(--stroke) px-3 py-2 text-[11px] opacity-60 hover:opacity-90 transition">
            <Plus size={11} /> إضافة ذكر جديد
          </button>
        </Card>
      )}

      {/* S2 - Custom dhikr form */}
      {showCustomForm && (
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Pencil size={15} aria-hidden="true" className="text-(--accent)" />
            <span className="text-sm font-semibold">{editingCustomId ? "تعديل ذكر" : "ذكر مخصص جديد"}</span>
          </div>
          <div className="stack-y-3">
            <div>
              <label htmlFor="custom-phrase" className="text-xs opacity-60 mb-1 block">نص الذكر</label>
              <input
                id="custom-phrase"
                type="text"
                dir="rtl"
                value={customPhraseInput}
                onChange={(e) => {
                  const v = e.target.value;
                  setCustomPhraseInput(v);
                  if (!editingCustomId && !customColorInput) setCustomColorInput(suggestColorForPhrase(v));
                }}
                placeholder="مثال: صلِّ على النبي"
                spellCheck={false}
                autoComplete="off"
                className="w-full rounded-xl bg-(--card) border border-(--stroke) px-3 py-2 text-sm outline-hidden focus:border-accent-50 transition"
              />
            </div>
            <div>
              <label htmlFor="custom-translit" className="text-xs opacity-60 mb-1 block">نص لاتيني (اختياري)</label>
              <input
                id="custom-translit"
                type="text"
                value={customTranslitInput}
                onChange={(e) => setCustomTranslitInput(e.target.value)}
                placeholder="mثال: Subhan Allah"
                spellCheck={false}
                autoComplete="off"
                className="w-full rounded-xl bg-(--card) border border-(--stroke) px-3 py-2 text-sm outline-hidden focus:border-accent-50 transition"
              />
            </div>
            <div>
              <label htmlFor="custom-target" className="text-xs opacity-60 mb-1 block">الهدف</label>
              <NumberField
                id="custom-target"
                min={1}
                max={10000}
                value={customTargetInput}
                onChange={(e) => setCustomTargetInput(e.target.value)}
                className="w-full rounded-xl bg-(--card) border border-(--stroke) px-3 py-2 text-sm outline-hidden focus:border-accent-50 transition"
              />
            </div>
            <div>
              <span className="text-xs opacity-60 mb-1 block">لون التمييز</span>
              <div className="flex items-center gap-2 flex-wrap">
                {CUSTOM_DHIKR_COLORS.map((c) => (
                  <button key={c.hex} type="button"
                    onClick={() => setCustomColorInput(c.hex)}
                    aria-label={c.name}
                    className={cn(
                      "w-8 h-8 rounded-full border-2 transition",
                      customColorInput === c.hex ? "border-white scale-110" : "border-transparent"
                    )}
                    style={{ background: c.hex }}
                  />
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={saveCustomDhikr} className="flex-1">{editingCustomId ? "تحديث" : "حفظ"}</Button>
              <Button variant="secondary" onClick={() => { setShowCustomForm(false); setEditingCustomId(null); }} className="flex-1">إلغاء</Button>
              {editingCustomId && (
                <Button
                  variant="danger"
                  onClick={() => {
                    deleteSebhaCustomItem(editingCustomId);
                    setShowCustomForm(false);
                    setEditingCustomId(null);
                    toast.success("تم حذف الذكر");
                  }}
                >
                  حذف
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* 6C: Weekly stats */}
      <TasbeehStatsCard tasbeehDailyLog={tasbeehDailyLog} tasbeehLifetime={tasbeehLifetime} sebhaCustom={sebhaCustom} />

      {/* NEW: Streak / Goal / History sidebar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {prefs.tasbeehStreakEnabled !== false && (
          <StreakCard streak={tasbeehStreak} best={tasbeehStreakBest} lastActive={tasbeehLastActiveDate} />
        )}
        <DailyGoalCard
          goal={tasbeehDailyGoal}
          today={Object.values(tasbeehDailyLog[getLocalDateKey()] ?? {}).reduce((s, v) => s + (Number(v) || 0), 0)}
          celebratedDate={tasbeehGoalCelebratedDate}
          onChangeGoal={(n) => setTasbeehDailyGoal(n)}
          onShare={shareStats}
        />
        <HistoryChart log={tasbeehDailyLog} />
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">مشاركة إحصائياتك</span>
            <button type="button" onClick={shareStats}
              className="flex items-center gap-1.5 rounded-xl border border-(--stroke) bg-(--card) px-3 py-2 text-[11px] font-semibold hover:bg-(--card-2) transition">
              <Share2 size={12} /> مشاركة الآن
            </button>
          </div>
        </Card>
      </div>

      {/* Mascot animations — always on now that long-press is gone */}
      <style>{`
        [data-sebha-counter] { user-select: none; }
        .mascot-anim { animation: sebha-mascot 3s ease-in-out infinite; transform-origin: 22px 22px; }
        .mascot-spin-slow { animation: sebha-spin 12s linear infinite; transform-origin: 22px 22px; }
        @keyframes sebha-mascot { 0%,100%{transform:scale(1);opacity:.85} 50%{transform:scale(1.08);opacity:1} }
        @keyframes sebha-spin { from{transform:rotate(0)} to{transform:rotate(360deg)} }
      `}</style>

      {/* Quick-set counter removed — single tap only, no double-click menu. */}

      {/* ─── Dua tab removed per user — only "ذكر" + "أسماء" tabs remain. ─── */}

      {/* ─── Asma Al-Husna tab ─── */}
      {activeTab === "asma" && (
        <AsmaHusnaCounter
          counts={asmaHusnaCounts}
          onCount={(id, target) => {
            const before = Number(useNoorStore.getState().asmaHusnaCounts[id] ?? 0);
            const next = incAsmaHusnaCount(id, target);
            countHaptic(prefs, next, before, target);
            recordTasbeehActivity(getLocalDateKey());
            return next;
          }}
        />
      )}
    </div>
  );
}

// ─── Asma Al-Husna grid (99 names counter) ──────────────────────────────────

function AsmaHusnaCounter({
  counts,
  onCount,
}: {
  counts: Record<number, number>;
  onCount: (id: number, target: number) => number;
}) {
  const [target, setTarget] = React.useState(100);
  const [query, setQuery] = React.useState("");
  // Real Asma ul Husna data is sourced from /data/asmaAlHusna.ts. The Sebha
  // version uses the same canonical 99 names — not numeric placeholders.
  const names = React.useMemo(
    () => ASMA_AL_HUSNA.map((n) => ({ id: n.id, arabic: n.arabic, transliteration: n.transliteration, meaning: n.meaning })),
    []
  );
  const filtered = React.useMemo(() => {
    if (!query.trim()) return names;
    const q = query.trim().toLowerCase();
    return names.filter(
      (n) =>
        String(n.id).includes(q) ||
        n.arabic.includes(q) ||
        (n.transliteration ?? "").toLowerCase().includes(q) ||
        (n.meaning ?? "").toLowerCase().includes(q)
    );
  }, [names, query]);
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <ActivityIcon size={14} className="text-(--accent)" />
        <span className="text-sm font-semibold">أسماء الله الحسنى</span>
        <span className="text-[10px] opacity-50">انقر للعدّ على كل اسم</span>
        <div className="ms-auto flex items-center gap-1 rounded-xl border border-(--stroke) bg-(--card) p-0.5">
          {[33, 100, 1000].map((t) => (
            <button key={t} type="button"
              onClick={() => setTarget(t)}
              className={cn(
                "rounded-lg px-2 py-1 text-[10px] font-semibold transition",
                target === t ? "bg-(--accent) text-(--on-accent)" : "text-(--muted) hover:bg-(--card-2)"
              )}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <input enterKeyHint="search"
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث باسم أو معنى…"
        className="w-full rounded-xl bg-(--card) border border-(--stroke) px-3 py-2 text-xs outline-hidden mb-3"
      />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[60vh] overflow-y-auto" role="list">
        {filtered.map((n) => {
          const count = Number(counts[n.id] ?? 0);
          const pctDone = Math.min(100, Math.round((count / target) * 100));
          const done = count >= target;
          return (
            <button key={n.id} type="button"
              onClick={() => onCount(n.id, target)}
              className={cn(
                "glass rounded-2xl p-3 text-right border transition active:scale-[.98]",
                done ? "border-(--ok)" : "border-(--stroke) hover:bg-(--card-2)"
              )}
              aria-label={`${n.arabic} — ${n.meaning ?? ""} (${count} من ${target})`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold opacity-60 tabular-nums">{toArabicNumeral(n.id)}</span>
                <Badge><Num>{[count, "/", target]}</Num></Badge>
              </div>
              <div className="arabic-text text-base font-bold leading-7 mt-1 truncate" title={n.meaning}>{n.arabic}</div>
              <div className="text-[10px] opacity-55 truncate" title={n.meaning}>{n.meaning}</div>
              <div className="mt-2 h-1 rounded-full bg-(--card-2) overflow-hidden">
                <div className="h-full rounded-full transition-[width] duration-(--dur-open)" style={{ width: `${pctDone}%`, background: pctDone >= 100 ? "var(--ok)" : "var(--accent)" }} />
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
