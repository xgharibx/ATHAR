/**
 * Reminders — user-facing reminder management page.
 * Reachable from the AI companion chip, the in-chat footer link
 * «افتح صفحة التذكيرات ↗», and direct URL `/reminders`.
 *
 * This is the ULTIMATE management surface for `customReminders`. It layers:
 *  - A header card summarising enabled reminders + upcoming schedule counts
 *  - A recommended-templates row (next 6 from `REMINDER_TEMPLATES`) with
 *    one-tap "أضف تذكيرًا" insertion
 *  - A horizontal category filter (الكل / أذكار / قرآن / سنة / صلاة / صيام / دعاء / عام)
 *  - The full custom-reminders list with active toggle, edit & delete
 *  - A create drawer + an edit drawer sharing one form (title, category,
 *    repeat type, time, weekday, anchor, description, deeplink, sound, vibrate)
 *  - A per-reminder settings sheet (snooze, enable/disable, sound profile,
 *    vibration)
 *  - An expanded action row per reminder (done / snooze / open deeplink)
 *  - A stats card with enabled reminders and upcoming scheduled occurrences
 *  - All dates/times rendered via `arNum` / `arTime` / `arFullDate` for
 *    locale-friendly Arabic-Indic output (no Western-digit fallback).
 */
import { DateField, Select, TimeField } from "@/components/ui/Pickers";
import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bell,
  Plus,
  Sparkles,
  ArrowRight,
  Pencil,
  Trash2,
  Pause,
  Play,
  Settings as SettingsIcon,
  ChevronDown,
  ChevronUp,
  Volume2,
  Vibrate,
  Clock,
  CalendarDays,
  ExternalLink,
  AlarmClock,
  Timer,
} from "lucide-react";
import toast from "react-hot-toast";

import { getInternalAppRoute } from "@/lib/internalAppRoute";
import { getAccountStorageOwner } from "@/lib/accountStorageScope";
import {
  getCustomReminderPermissionState,
  getExactAlarmPermissionState,
  notifyCustomReminderPermissionChange,
  requestExactAlarmPermission,
  requestCustomReminderPermission,
  type ExactAlarmPermissionState,
} from "@/lib/customReminderNotifications";
import { listenForAppResume } from "@/lib/reminderAppResume";
import { getCustomReminderSnoozeMinutes } from "@/lib/customReminderTypes";
import { getReminderScheduleStats } from "@/lib/reminderScheduleStats";
import { useNoorStore } from "@/store/noorStore";
import {
  addCustomReminder as storeAddCustomReminder,
  updateCustomReminder as storeUpdateCustomReminder,
  toggleCustomReminder as storeToggleCustomReminder,
  deleteCustomReminder as storeDeleteCustomReminder,
  restoreCustomReminder,
  dismissTemplateFlag,
} from "@/store/customReminderActions";
import type {
  CustomReminder,
  FastingPattern,
  ReminderCategory,
  ReminderRepeat,
} from "@/data/reminderTypes";
import type {
  ReminderTemplate,
} from "@/data/reminderTemplates";
import { REMINDER_TEMPLATES } from "@/data/reminderTemplates";
import { buildReminderFromTemplate, getReminderTemplateRepeat } from "@/lib/reminderTemplateBuilder";
import { nextOccurrences, type PrayerTimesSource } from "@/lib/reminderRecurrence";
import { applyNotificationAction, REMINDER_SOUND_OPTIONS } from "@/lib/reminders";
import { usePrayerTimes } from "@/hooks/usePrayerTimes";
import { arNum, arTime, arFullDate } from "@/lib/formatNumber";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { Card } from "@/components/ui/Card";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { NumberField } from "@/components/ui/NumberField";
import { SkyIcon } from "@/components/icons/SkyIcon";
import { useAsItOpens } from "@/hooks/useOnReturn";

/* ───────────────────── category helpers ───────────────────── */

const CATEGORY_TABS: ReadonlyArray<{ id: "all" | ReminderCategory; label: string }> = [
  { id: "all", label: "الكل" },
  { id: "adhkar", label: "أذكار" },
  { id: "quran", label: "قرآن" },
  { id: "sunnah", label: "سنة" },
  { id: "salat", label: "صلاة" },
  { id: "fasting", label: "صيام" },
  { id: "dua", label: "دعاء" },
  { id: "custom", label: "عام" },
];

function categoryLabel(c: CustomReminder["category"]): string {
  switch (c) {
    case "adhkar":
    case "dhikr":
      return "أذكار";
    case "quran":
      return "قرآن";
    case "sunnah":
      return "سنة";
    case "fast":
    case "fasting":
      return "صيام";
    case "salat":
      return "صلاة";
    case "dua":
      return "دعاء";
    case "custom":
      return "عام";
    case "general":
      return "عام";
    default:
      return c;
  }
}

const REPEAT_LABELS: Record<ReminderRepeat, string> = {
  once: "مرة واحدة",
  daily: "يوميًا",
  weekly: "أسبوعيًا",
  monthly: "شهريًا",
  sunnah_aligned: "مرتبط بسنة",
  prayer_aligned: "مرتبط بالصلاة",
  fasting_aligned: "مرتبط بالصيام",
};

const ANCHOR_LABELS: Record<NonNullable<CustomReminder["anchorKey"]>, string> = {
  fajr: "الفجر",
  sunrise: "الشروق",
  dhuhr: "الظهر",
  asr: "العصر",
  maghrib: "المغرب",
  isha: "العشاء",
  tahajjud: "التهجد",
  duha: "الضحى",
  witr: "الوتر",
  friday: "الجمعة",
};

const WEEKDAY_NAMES_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const FASTING_PATTERN_LABELS: Record<FastingPattern, string> = {
  "monday-thursday": "الاثنين والخميس",
  shawwal: "ستة أيام من شوال",
  "ayyam-al-beed": "الأيام البيض",
  arafah: "يوم عرفة",
  ashura: "يوم عاشوراء",
  "dhul-hijjah": "العشر الأوائل من ذي الحجة",
  muharram: "أيام من شهر المحرم",
  ramadan: "أيام شهر رمضان",
};
const EMPTY_SEEN_TEMPLATE_IDS: Record<string, boolean> = {};

function selectSeenTemplateIds(state: { seenTemplateIds?: Record<string, boolean> }): Record<string, boolean> {
  return state.seenTemplateIds ?? EMPTY_SEEN_TEMPLATE_IDS;
}

function weekdayLabel(value: number | undefined): string {
  if (typeof value !== "number" || value < 0 || value > 6) return "";
  return WEEKDAY_NAMES_AR[value]!;
}

function repeatText(r: CustomReminder): string {
  const base = REPEAT_LABELS[r.repeat] ?? r.repeat;
  if (r.repeat === "weekly" && typeof r.dayOfWeek === "number") {
    return `${base} • ${weekdayLabel(r.dayOfWeek)}`;
  }
  if (r.repeat === "monthly" && typeof r.dayOfMonth === "number") {
    return `${base}، يوم ${r.dayOfMonth}`;
  }
  if ((r.repeat === "sunnah_aligned" || r.repeat === "prayer_aligned" || r.repeat === "fasting_aligned") && r.anchorKey) {
    return `${base} • ${ANCHOR_LABELS[r.anchorKey]}`;
  }
  return base;
}

function nextFireLabel(reminder: CustomReminder, prayerTimes?: PrayerTimesSource): string {
  if (!reminder.enabled) return "موقوف";
  const next = nextOccurrences(reminder, { now: new Date(), count: 1, prayerTimes });
  if (!next[0]) return "—";
  const date = next[0];
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const isTomorrow =
    date.toDateString() === new Date(now.getTime() + 86400000).toDateString();
  const time = arTime(date);
  if (isToday) return `التالي: اليوم ${time}`;
  if (isTomorrow) return `التالي: غداً ${time}`;
  const day = arFullDate(date);
  return `التالي: ${day} ${time}`;
}

function timeLabel(value: string | undefined): string {
  if (!value) return "";
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return value;
  return arNum(`${m[1].padStart(2, "0")}:${m[2]}`);
}

/* ───────────────────── template helpers ───────────────────── */

function templateAlreadyAdded(t: ReminderTemplate, existing: CustomReminder[]): boolean {
  return existing.some((r) => {
    if (r.title === t.title.ar) return true;
    if (r.title === t.title.en) return true;
    if (t.deeplink?.route && r.deeplink?.route === t.deeplink.route && r.title === t.title.ar) {
      return true;
    }
    return false;
  });
}

/* ───────────────────── form (create / edit) ───────────────────── */

interface FormState {
  title: string;
  description: string;
  category: ReminderCategory;
  repeat: ReminderRepeat;
  atTimeOfDay: string;
  dayOfWeek: number;
  dayOfMonth: number;
  fastingPattern: FastingPattern | "";
  anchorKey: CustomReminder["anchorKey"];
  anchorOffsetMinutes: number;
  deeplinkRoute: string;
  soundId: string;
  vibration: boolean;
  /** The day of a one-time reminder ("YYYY-MM-DD"). */
  onceDate: string;
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const WEEKDAY_NAMES = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** Where a reminder can open, named; a route not listed shows as «صفحة أخرى». */
const DESTINATIONS: Array<{ route: string; label: string }> = [
  { route: "", label: "بدون صفحة" },
  { route: "/c/morning", label: "أذكار الصباح" },
  { route: "/c/evening", label: "أذكار المساء" },
  { route: "/c/sleep", label: "أذكار النوم" },
  { route: "/quran/page", label: "المصحف (حيث توقفت)" },
  { route: "/quran", label: "القرآن" },
  { route: "/listen", label: "السماع" },
  { route: "/wird", label: "جدول الورد" },
  { route: "/sebha", label: "السبحة" },
  { route: "/duas", label: "الأدعية" },
  { route: "/prayer-times", label: "مواقيت الصلاة" },
  { route: "/muhasaba", label: "المحاسبة" },
  { route: "/qadaa", label: "قضاء الفوائت" },
  { route: "/asma", label: "أسماء الله الحسنى" },
];

const EMPTY_FORM: FormState = {
  title: "",
  description: "",
  category: "custom",
  repeat: "daily",
  atTimeOfDay: "09:00",
  dayOfWeek: 0,
  dayOfMonth: 1,
  fastingPattern: "",
  anchorKey: undefined,
  anchorOffsetMinutes: 0,
  deeplinkRoute: "",
  soundId: REMINDER_SOUND_OPTIONS[0]?.id ?? "birds",
  vibration: true,
  onceDate: "",
};

const REMINDER_NOTIFICATION_PLATFORM_NOTE =
  "على Android يُطبّق الاختيار عبر قناة الإشعارات، وقد تتقدّم إعدادات النظام. في الويب يحدد المتصفح الصوت، والاهتزاز يعمل على الأجهزة الداعمة؛ وعلى iOS يحدد النظام سلوك الإشعار.";

function formFromReminder(r: CustomReminder): FormState {
  return {
    title: r.title,
    description: r.description ?? "",
    category: r.category,
    repeat: r.repeat,
    atTimeOfDay: r.atTimeOfDay ?? "09:00",
    dayOfWeek: typeof r.dayOfWeek === "number" ? r.dayOfWeek : 0,
    dayOfMonth: typeof r.dayOfMonth === "number" ? r.dayOfMonth : 1,
    fastingPattern: r.fastingPattern ?? "",
    anchorKey: r.anchorKey,
    anchorOffsetMinutes: r.anchorOffsetMinutes ?? 0,
    deeplinkRoute: r.deeplink?.route ?? "",
    soundId: REMINDER_SOUND_OPTIONS.find((option) => option.id === r.notification?.soundId)?.id ?? "birds",
    vibration: r.notification?.vibration ?? true,
    onceDate: r.repeat === "once" ? r.startDate ?? todayKey() : todayKey(),
  };
}

function reminderFromForm(state: FormState, base?: CustomReminder): Partial<CustomReminder> {
  const updatedAt = new Date().toISOString();
  const patch: Partial<CustomReminder> = {
    title: state.title.trim() || "تذكير",
    description: state.description.trim() || undefined,
    category: state.category,
    repeat: state.repeat,
    atTimeOfDay: state.atTimeOfDay || undefined,
    dayOfWeek: state.repeat === "weekly" ? state.dayOfWeek : undefined,
    dayOfMonth: state.repeat === "monthly" ? state.dayOfMonth : undefined,
    anchorKey:
      state.repeat === "prayer_aligned" ||
      state.repeat === "sunnah_aligned" ||
      state.repeat === "fasting_aligned"
        ? state.anchorKey
      : undefined,
    fastingPattern: state.repeat === "fasting_aligned" ? state.fastingPattern || base?.fastingPattern : undefined,
    anchorOffsetMinutes:
      state.repeat === "prayer_aligned" ||
      state.repeat === "sunnah_aligned" ||
      state.repeat === "fasting_aligned"
        ? state.anchorOffsetMinutes
        : undefined,
    deeplink: state.deeplinkRoute ? { route: state.deeplinkRoute } : undefined,
    notification: {
      soundId: state.soundId,
      vibration: state.vibration,
      snoozeMinutes: base?.notification?.snoozeMinutes ?? 10,
      ...(base?.notification?.wake ? { wake: true } : {}),
    },
    updatedAt,
  };
  // A one-time reminder fires on its chosen day; leaving «once» drops that day
  // (other reminders keep their own start date, as the plan reminder's).
  if (state.repeat === "once") patch.startDate = state.onceDate || todayKey();
  else if (base?.repeat === "once") patch.startDate = undefined;
  return patch;
}

/* ───────────────────── reminder row ───────────────────── */

function CategoryDot({ category }: { category: CustomReminder["category"] }) {
  const cls = {
    adhkar: "bg-(--ok)/15 text-(--ok) border-(--ok)/30",
    dhikr: "bg-(--ok)/15 text-(--ok) border-(--ok)/30",
    quran: "bg-(--warn)/15 text-(--warn) border-(--warn)/30",
    sunnah: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    salat: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    fast: "bg-(--danger)/15 text-(--danger) border-(--danger)/30",
    fasting: "bg-(--danger)/15 text-(--danger) border-(--danger)/30",
    dua: "bg-teal-500/15 text-teal-300 border-teal-500/30",
    custom: "bg-(--card) text-(--muted) border-(--stroke)",
    general: "bg-(--card) text-(--muted) border-(--stroke)",
  }[category] ?? "bg-(--card) text-(--muted) border-(--stroke)";
  return (
    <span
      className={cn(
        "shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold",
        cls,
      )}
    >
      {categoryLabel(category)}
    </span>
  );
}

function ReminderRow(props: {
  r: CustomReminder;
  onToggle: (id: string, next: boolean) => void;
  onEdit: (r: CustomReminder) => void;
  onDelete: (id: string) => void;
  onOpenSettings: (r: CustomReminder) => void;
  onDisable: (r: CustomReminder) => void;
  onSnooze: (r: CustomReminder) => void | Promise<void>;
  onOpenDeeplink: (r: CustomReminder) => void;
  prayerTimes?: PrayerTimesSource;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const r = props.r;
  const snoozeMinutes = getCustomReminderSnoozeMinutes(r.notification?.snoozeMinutes);
  return (
    <div
      className={cn(
        "rounded-2xl border border-(--stroke) bg-(--card) overflow-hidden",
        !r.enabled && "opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-3 px-3.5 py-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-sm text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--accent)"
          aria-expanded={expanded}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-base" aria-hidden="true"><SkyIcon>{r.icon ?? "🔔"}</SkyIcon></span>
              <span className="truncate text-[13.5px] font-semibold text-(--fg)">{r.title}</span>
              <CategoryDot category={r.category} />
              {!r.enabled ? (
                <span className="shrink-0 rounded-md border border-(--warn)/40 bg-(--warn)/10 px-1.5 py-0.5 text-[10px] font-semibold text-(--warn)">
                  موقوف
                </span>
              ) : null}
            </div>
            {r.description ? (
              <p className="mt-0.5 truncate text-[11.5px] text-(--muted-2)">{r.description}</p>
            ) : null}
            <p className="mt-1 text-[10.5px] text-(--muted-2)">
              {repeatText(r)}
              {r.atTimeOfDay ? ` • ${timeLabel(r.atTimeOfDay)}` : ""}
            </p>
            <p className="mt-0.5 text-[10.5px] font-semibold text-(--accent)">
              {nextFireLabel(r, props.prayerTimes)}
            </p>
          </div>
          {expanded ? (
            <ChevronUp className="h-4 w-4 shrink-0 self-center text-(--muted-2)" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 self-center text-(--muted-2)" aria-hidden="true" />
          )}
        </button>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <Switch
            checked={r.enabled}
            onCheckedChange={(v) => props.onToggle(r.id, v)}
            aria-label={`${r.enabled ? "إيقاف التذكير" : "تفعيل التذكير"}: ${r.title}`}
          />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => props.onEdit(r)}
              className="grid h-9 w-9 place-items-center rounded-lg border border-(--stroke) bg-(--card-2) text-(--muted-2) hover:text-(--fg) transition"
              aria-label={`تعديل التذكير: ${r.title}`}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => props.onDelete(r.id)}
              className="grid h-9 w-9 place-items-center rounded-lg border border-(--danger)/30 bg-(--danger)/10 text-(--danger) hover:bg-(--danger)/20 transition"
              aria-label={`حذف التذكير: ${r.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => props.onOpenSettings(r)}
              className="grid h-9 w-9 place-items-center rounded-lg border border-(--stroke) bg-(--card-2) text-(--muted-2) hover:text-(--fg) transition"
              aria-label={`إعدادات التذكير: ${r.title}`}
            >
              <SettingsIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {expanded ? (
        <div className="border-t border-(--stroke) bg-(--card-2)/50 px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => props.onDisable(r)}
              className="inline-flex items-center gap-1 rounded-xl bg-(--warn)/10 border border-(--warn)/30 px-2.5 py-1.5 text-[11px] font-semibold text-(--warn) hover:bg-(--warn)/20 transition"
            >
              <Pause className="h-3 w-3" aria-hidden="true" /> إيقاف التذكير
            </button>
            <button
              type="button"
              onClick={() => void props.onSnooze(r)}
              className="inline-flex items-center gap-1 rounded-xl bg-(--warn)/10 border border-(--warn)/30 px-2.5 py-1.5 text-[11px] font-semibold text-(--warn) hover:bg-(--warn)/20 transition"
              aria-label={`غفوة ${arNum(String(snoozeMinutes))} دقيقة`}
            >
              <Timer className="h-3 w-3" aria-hidden="true" /> غفوة {arNum(String(snoozeMinutes))} د
            </button>
            {r.deeplink?.route ? (
              <button
                type="button"
                onClick={() => props.onOpenDeeplink(r)}
                className="inline-flex items-center gap-1 rounded-xl bg-accent-15 border border-accent-35 px-2.5 py-1.5 text-[11px] font-semibold text-(--accent) hover:bg-accent-25 transition"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" /> افتح الصفحة المقترحة ↗
              </button>
            ) : null}
            {r.notification?.wake ? (
              <span className="inline-flex items-center gap-1 rounded-xl bg-accent-15 border border-accent-35 px-2.5 py-1.5 text-[11px] font-semibold text-(--accent)">
                <AlarmClock className="h-3 w-3" aria-hidden="true" /> يرنّ كالمنبّه
              </span>
            ) : null}
            {r.notification?.snoozeMinutes ? (
              <span className="inline-flex items-center gap-1 rounded-xl bg-(--card) border border-(--stroke) px-2.5 py-1.5 text-[11px] text-(--muted-2)">
                <Timer className="h-3 w-3" aria-hidden="true" /> غفوة: {arNum(r.notification.snoozeMinutes)} د
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ───────────────────── form drawer ───────────────────── */

function ReminderFormDrawer(props: {
  open: boolean;
  mode: "create" | "edit";
  initial: FormState;
  onClose: () => void;
  onSubmit: (form: FormState) => void;
}) {
  const [form, setForm] = React.useState<FormState>(props.initial);
  // It opens with what is to be changed; from then on it is the person's.
  useAsItOpens(() => {
    if (props.open) setForm({ ...props.initial, onceDate: props.initial.onceDate || todayKey() });
  }, [props.open, props.initial]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const showWeeklyField = form.repeat === "weekly";
  const showMonthlyField = form.repeat === "monthly";
  const showTimeField = form.repeat !== "prayer_aligned" && form.repeat !== "sunnah_aligned";
  const showAnchorField =
    form.repeat === "prayer_aligned" || form.repeat === "sunnah_aligned";

  const handleSubmit = () => {
    if (!form.title.trim()) {
      toast.error("الرجاء إدخال عنوان للتذكير");
      return;
    }
    if (form.repeat === "fasting_aligned" && !form.fastingPattern) {
      toast.error("اختر نمط الصيام حتى نحدد أيام التذكير بشكل صحيح");
      return;
    }
    props.onSubmit(form);
  };

  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      ariaLabel={props.mode === "create" ? "تذكير جديد" : "تعديل التذكير"}
      className="max-h-[92vh]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-(--stroke) p-4">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-(--accent)" aria-hidden="true" />
          <h2 className="text-sm font-bold">
            {props.mode === "create" ? "تذكير جديد" : "تعديل التذكير"}
          </h2>
        </div>
        <ModalCloseButton onClose={props.onClose} />
      </div>

      <div className="max-h-[calc(92vh-130px)] stack-y-3 overflow-y-auto p-4">
        <Field label="العنوان">
          <input
            value={form.title}
            onChange={(e) => update("title", e.target.value)}
            placeholder="مثلًا: أذكار الصباح"
            className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
          />
        </Field>

        <Field label="الوصف (اختياري)">
          <textarea
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            rows={2}
            placeholder="ملاحظة قصيرة تساعدك على الالتزام"
            className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
          />
        </Field>

        <Field label="التصنيف">
          <div className="flex flex-wrap gap-1.5">
            {(["adhkar", "quran", "sunnah", "salat", "fasting", "dua", "custom"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => update("category", cat)}
                className={cn(
                  "rounded-xl border px-3 min-h-[36px] text-[11.5px] font-semibold transition",
                  form.category === cat
                    ? "border-accent-45 bg-accent-15 text-(--accent)"
                    : "border-(--stroke) bg-(--card) text-(--muted-2) hover:bg-(--card-2)",
                )}
              >
                {categoryLabel(cat)}
              </button>
            ))}
          </div>
        </Field>

        <Field label="نوع التكرار">
          <Select
            value={form.repeat}
            onChange={(e) => update("repeat", e.target.value as ReminderRepeat)}
            className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
          >
            {(Object.entries(REPEAT_LABELS) as [ReminderRepeat, string][]).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
        </Field>

        {showWeeklyField ? (
          <Field label="يوم الأسبوع">
            <Select
              value={form.dayOfWeek}
              onChange={(e) => update("dayOfWeek", Number(e.target.value))}
              className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
            >
              {WEEKDAY_NAMES.map((name, idx) => (
                <option key={idx} value={idx}>{name}</option>
              ))}
            </Select>
          </Field>
        ) : null}

        {showMonthlyField ? (
          <Field label="يوم الشهر">
            <NumberField
              min={1}
              max={31}
              value={form.dayOfMonth}
              onChange={(e) => update("dayOfMonth", Number(e.target.value))}
              className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
            />
          </Field>
        ) : null}

        {showAnchorField ? (
          <>
            <Field label="الارتباط">
              <Select
                value={form.anchorKey ?? ""}
                onChange={(e) => update("anchorKey", (e.target.value || undefined) as CustomReminder["anchorKey"])}
                className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
              >
                <option value="">— بدون —</option>
                {(Object.entries(ANCHOR_LABELS) as [NonNullable<CustomReminder["anchorKey"]>, string][]).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </Field>
            <Field label="متى بالنسبة إليه">
              <div className="flex gap-2">
                <Select
                  value={form.anchorOffsetMinutes < 0 ? "before" : form.anchorOffsetMinutes > 0 ? "after" : "at"}
                  onChange={(e) => {
                    const minutes = Math.abs(form.anchorOffsetMinutes) || 10;
                    update("anchorOffsetMinutes", e.target.value === "before" ? -minutes : e.target.value === "after" ? minutes : 0);
                  }}
                  aria-label="قبل الموعد أو بعده"
                  className="form-field-readable flex-1 rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
                >
                  <option value="before">قبله</option>
                  <option value="at">في وقته</option>
                  <option value="after">بعده</option>
                </Select>
                {form.anchorOffsetMinutes !== 0 ? (
                  <span className="flex items-center gap-1.5">
                    <NumberField
                      min={1}
                      max={240}
                      value={Math.abs(form.anchorOffsetMinutes)}
                      onChange={(e) => {
                        const minutes = Math.max(1, Math.min(240, Math.round(Number(e.target.value) || 1)));
                        update("anchorOffsetMinutes", form.anchorOffsetMinutes < 0 ? -minutes : minutes);
                      }}
                      aria-label="عدد الدقائق"
                      className="form-field-readable w-20 rounded-2xl border border-(--stroke) bg-(--card) px-3 py-3 text-sm outline-hidden focus:border-accent-40 transition"
                    />
                    <span className="text-[12px] text-(--muted-2)">دقيقة</span>
                  </span>
                ) : null}
              </div>
            </Field>
          </>
        ) : null}

        {form.repeat === "once" ? (
          <Field label="اليوم">
            <DateField value={form.onceDate} min={todayKey()} onChange={(e) => update("onceDate", e.target.value)} />
          </Field>
        ) : null}

        {showTimeField ? (
          <Field label="وقت التذكير">
            <TimeField
              value={form.atTimeOfDay}
              onChange={(e) => update("atTimeOfDay", e.target.value)}
              className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition" />
          </Field>
        ) : null}

        <Field label="عند الضغط على الإشعار، افتح">
          <Select
            value={form.deeplinkRoute}
            onChange={(e) => update("deeplinkRoute", e.target.value)}
            className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
          >
            {DESTINATIONS.map((d) => (
              <option key={d.route || "none"} value={d.route}>{d.label}</option>
            ))}
            {form.deeplinkRoute && !DESTINATIONS.some((d) => d.route === form.deeplinkRoute) ? (
              <option value={form.deeplinkRoute}>صفحة أخرى</option>
            ) : null}
          </Select>
        </Field>

        <Field label="صوت التذكير">
          <div className="flex flex-wrap gap-1.5">
            {REMINDER_SOUND_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => update("soundId", opt.id)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-xl border px-3 min-h-[36px] text-[11.5px] font-semibold transition",
                  form.soundId === opt.id
                    ? "border-accent-45 bg-accent-15 text-(--accent)"
                    : "border-(--stroke) bg-(--card) text-(--muted-2) hover:bg-(--card-2)",
                )}
              >
                <Volume2 className="h-3 w-3" aria-hidden="true" />
                {opt.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="الاهتزاز">
          <div className="flex items-center gap-2">
            <Switch
              checked={form.vibration}
              onCheckedChange={(v) => update("vibration", v)}
            />
            <span className="inline-flex items-center gap-1 text-[12px] text-(--muted-2)">
              <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
              {form.vibration ? "مفعّل" : "موقوف"}
            </span>
          </div>
        </Field>

        {form.repeat === "fasting_aligned" ? (
          <Field label="نمط الصيام">
            <Select
              value={form.fastingPattern}
              onChange={(e) => update("fastingPattern", e.target.value as FastingPattern | "")}
              className="form-field-readable w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition"
            >
              <option value="">اختر نمطًا</option>
              {(Object.entries(FASTING_PATTERN_LABELS) as [FastingPattern, string][]).map(([pattern, label]) => (
                <option key={pattern} value={pattern}>{label}</option>
              ))}
            </Select>
          </Field>
        ) : null}
        <p className="text-[10.5px] leading-5 text-(--muted-2)">
          {REMINDER_NOTIFICATION_PLATFORM_NOTE}
        </p>
      </div>

      <div className="flex items-center gap-2 border-t border-(--stroke) p-3">
        <button
          type="button"
          onClick={props.onClose}
          className="flex-1 rounded-2xl border border-(--stroke) bg-(--card) px-3 py-2.5 text-sm font-semibold transition hover:bg-(--card-2)"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          className="flex-1 rounded-2xl bg-(--accent) px-3 py-2.5 text-sm font-bold text-black/85 transition active:scale-95"
        >
          {props.mode === "create" ? "أضف التذكير" : "حفظ التعديلات"}
        </button>
      </div>
    </Modal>
  );
}

function Field(props: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-(--muted-2)">
        {props.label}
      </span>
      {props.children}
    </label>
  );
}

/* ───────────────────── per-reminder settings sheet ───────────────────── */

function ReminderSettingsSheet(props: {
  open: boolean;
  reminder: CustomReminder | null;
  onClose: () => void;
  onToggle: (id: string, enabled: boolean) => void;
  onPatch: (id: string, patch: Partial<CustomReminder>) => void;
}) {
  const r = props.reminder;
  if (!r) {
    return <Modal open={props.open} onClose={props.onClose} ariaLabel="إعدادات التذكير"><div /></Modal>;
  }
  const snooze = r.notification?.snoozeMinutes ?? 10;
  return (
    <Modal open={props.open} onClose={props.onClose} ariaLabel="إعدادات التذكير">
      <div className="flex items-center justify-between gap-3 border-b border-(--stroke) p-4">
        <div className="flex items-center gap-2">
          <SettingsIcon className="h-4 w-4 text-(--accent)" aria-hidden="true" />
          <h2 className="text-sm font-bold">إعدادات التذكير</h2>
        </div>
        <ModalCloseButton onClose={props.onClose} />
      </div>

      <div className="max-h-[calc(88vh-130px)] stack-y-3 overflow-y-auto p-4">
        <div className="rounded-2xl border border-(--stroke) bg-(--card) p-3">
          <div className="flex items-center gap-3">
            <span className="text-2xl" aria-hidden="true"><SkyIcon>{r.icon ?? "🔔"}</SkyIcon></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold">{r.title}</p>
              <p className="truncate text-[10.5px] text-(--muted-2)">
                {repeatText(r)} • {timeLabel(r.atTimeOfDay) || "—"}
              </p>
            </div>
            <CategoryDot category={r.category} />
          </div>
        </div>

        <Field label="مفعّل">
          <div className="flex items-center gap-2">
            <Switch
              checked={r.enabled}
              onCheckedChange={(v) => props.onToggle(r.id, v)}
            />
            <span className="inline-flex items-center gap-1 text-[12px] text-(--muted-2)">
              {r.enabled ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
              {r.enabled ? "يعمل الآن" : "موقوف مؤقتًا"}
            </span>
          </div>
        </Field>

        <Field label="زمن الغفوة (بالدقائق)">
          <div className="flex flex-wrap gap-1.5">
            {[5, 10, 15, 30, 60].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() =>
                  props.onPatch(r.id, {
                    notification: { ...r.notification, snoozeMinutes: m },
                  })
                }
                className={cn(
                  "rounded-xl border px-3 min-h-[36px] text-[11.5px] font-semibold transition",
                  snooze === m
                    ? "border-accent-45 bg-accent-15 text-(--accent)"
                    : "border-(--stroke) bg-(--card) text-(--muted-2) hover:bg-(--card-2)",
                )}
              >
                {m} د
              </button>
            ))}
          </div>
        </Field>

        <Field label="صوت التذكير">
          <div className="flex flex-wrap gap-1.5">
            {REMINDER_SOUND_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  props.onPatch(r.id, {
                    notification: { ...r.notification, soundId: opt.id },
                  })
                }
                className={cn(
                  "inline-flex items-center gap-1 rounded-xl border px-3 min-h-[36px] text-[11.5px] font-semibold transition",
                  r.notification?.soundId === opt.id
                    ? "border-accent-45 bg-accent-15 text-(--accent)"
                    : "border-(--stroke) bg-(--card) text-(--muted-2) hover:bg-(--card-2)",
                )}
              >
                <Volume2 className="h-3 w-3" aria-hidden="true" />
                {opt.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="الاهتزاز">
          <div className="flex items-center gap-2">
            <Switch
              checked={r.notification?.vibration ?? true}
              onCheckedChange={(v) =>
                props.onPatch(r.id, {
                  notification: { ...r.notification, vibration: v },
                })
              }
            />
            <span className="inline-flex items-center gap-1 text-[12px] text-(--muted-2)">
              <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
              {r.notification?.vibration ?? true ? "مفعّل" : "موقوف"}
            </span>
          </div>
        </Field>
        {r.notification?.wake !== undefined ? (
          <Field label="يوقظك">
            <div className="flex items-center gap-2">
              <Switch
                checked={r.notification.wake}
                onCheckedChange={(v) => props.onPatch(r.id, { notification: { ...r.notification, wake: v } })}
              />
              <span className="inline-flex items-center gap-1 text-[12px] text-(--muted-2)">
                <AlarmClock className="h-3.5 w-3.5" aria-hidden="true" />
                {r.notification.wake ? "يرنّ كالمنبّه، ولو كان الهاتف صامتًا" : "تنبيه عادي"}
              </span>
            </div>
          </Field>
        ) : null}
        <p className="text-[10.5px] leading-5 text-(--muted-2)">
          {REMINDER_NOTIFICATION_PLATFORM_NOTE}
        </p>
      </div>

      <div className="border-t border-(--stroke) p-3">
        <button
          type="button"
          onClick={props.onClose}
          className="w-full rounded-2xl bg-(--accent) px-3 py-2.5 text-sm font-bold text-black/85 transition active:scale-95"
        >
          حسنًا
        </button>
      </div>
    </Modal>
  );
}

/* ───────────────────── page ───────────────────── */

export function RemindersPage() {
  const navigate = useNavigate();
  const storedReminders = useNoorStore((s) => s.customReminders);
  const reminders = React.useMemo(() => storedReminders ?? [], [storedReminders]);
  const seenTemplates = useNoorStore(selectSeenTemplateIds);
  const [reminderPermission, setReminderPermission] = React.useState(getCustomReminderPermissionState);
  const [exactAlarmPermission, setExactAlarmPermission] = React.useState<ExactAlarmPermissionState>("not-applicable");
  const [category, setCategory] = React.useState<"all" | ReminderCategory>("all");
  const [drawerMode, setDrawerMode] = React.useState<"create" | "edit" | null>(null);
  const [editingReminder, setEditingReminder] = React.useState<CustomReminder | null>(null);
  const [settingsReminder, setSettingsReminder] = React.useState<CustomReminder | null>(null);
  const ensureReminderPermission = async () => {
    const granted = await requestCustomReminderPermission();
    const state = getCustomReminderPermissionState();
    setReminderPermission(state);
    return granted && (state === "native" || state === "granted");
  };

  React.useEffect(() => {
    let mounted = true;
    const refreshExactAlarmPermission = () => {
      void getExactAlarmPermissionState().then((state) => {
        if (mounted) setExactAlarmPermission(state);
      });
    };
    refreshExactAlarmPermission();
    const stopListening = listenForAppResume(refreshExactAlarmPermission);
    return () => {
      mounted = false;
      stopListening();
    };
  }, []);

  // Real prayer times so prayer_aligned/sunnah_aligned reminders (anchored to
  // fajr/maghrib/etc.) show an actual next-fire time instead of "—" forever —
  // nextOccurrences() falls back to the reminder's (usually unset) atTimeOfDay
  // without this. Resolve each occurrence against its own date so future prayer
  // times reflect the calendar instead of reusing today's timings.
  const prayerTimesQuery = usePrayerTimes();
  const prayerTimesForRecurrence: PrayerTimesSource = prayerTimesQuery.getPrayerTimingsForDate;

  const filtered = React.useMemo(() => {
    if (category === "all") return reminders;
    return reminders.filter((r) => {
      if (r.category === category) return true;
      if (category === "adhkar" && r.category === "dhikr") return true;
      if (category === "fasting" && r.category === "fast") return true;
      if (category === "custom" && r.category === "general") return true;
      return false;
    });
  }, [reminders, category]);

  const recommendedTemplates = React.useMemo(() => {
    const seen = seenTemplates ?? {};
    const result: ReminderTemplate[] = [];
    for (const t of REMINDER_TEMPLATES) {
      if (seen[t.id]) continue;
      if (templateAlreadyAdded(t, reminders)) continue;
      result.push(t);
      if (result.length >= 6) break;
    }
    return result;
  }, [reminders, seenTemplates]);

  const stats = getReminderScheduleStats(reminders, new Date(), prayerTimesForRecurrence);
  const activeCount = stats.enabledCount;

  const handleAddTemplate = async (t: ReminderTemplate) => {
    const enabled = await ensureReminderPermission();
    const payload = { ...buildReminderFromTemplate(t), enabled };
    const id = storeAddCustomReminder(payload);
    dismissTemplateFlag(t.id);
    toast.success(enabled
      ? `تمت إضافة «${t.title.ar}»`
      : `تمت إضافة «${t.title.ar}» موقوفًا؛ فعّل إذن الإشعارات ثم شغّله.`);
    void id;
  };

  const handleCreate = async (form: FormState) => {
    const enabled = await ensureReminderPermission();
    const patch = reminderFromForm(form);
    storeAddCustomReminder({
      ...(patch as Parameters<typeof storeAddCustomReminder>[0]),
      enabled,
      title: form.title,
      category: form.category,
      repeat: form.repeat,
      atTimeOfDay: form.atTimeOfDay || undefined,
      dayOfWeek: form.repeat === "weekly" ? form.dayOfWeek : undefined,
      dayOfMonth: form.repeat === "monthly" ? form.dayOfMonth : undefined,
      fastingPattern: form.repeat === "fasting_aligned" ? form.fastingPattern || undefined : undefined,
      anchorKey: form.anchorKey,
      anchorOffsetMinutes: form.anchorOffsetMinutes,
      deeplink: form.deeplinkRoute ? { route: form.deeplinkRoute } : undefined,
      notification: {
        soundId: form.soundId,
        vibration: form.vibration,
        snoozeMinutes: 10,
      },
    });
    setDrawerMode(null);
    toast.success(enabled
      ? "تمت إضافة التذكير"
      : "تمت إضافة التذكير موقوفًا؛ فعّل إذن الإشعارات ثم شغّله.");
  };

  const handleSaveEdit = async (form: FormState) => {
    if (!editingReminder) return;
    const enabled = editingReminder.enabled ? await ensureReminderPermission() : false;
    const patch = reminderFromForm(form, editingReminder);
    storeUpdateCustomReminder(editingReminder.id, { ...patch, enabled });
    setEditingReminder(null);
    setDrawerMode(null);
    toast.success(enabled || !editingReminder.enabled
      ? "تم تحديث التذكير"
      : "تم تحديث التذكير وحُفظ موقوفًا لأن إذن الإشعارات غير متاح.");
  };

  const handleToggle = async (id: string, next: boolean) => {
    if (next && !await ensureReminderPermission()) {
      const state = getCustomReminderPermissionState();
      toast.error(state === "unsupported"
        ? "هذا المتصفح لا يدعم إشعارات التذكيرات."
        : state === "denied"
          ? "إذن الإشعارات مرفوض. فعّله من إعدادات الموقع ثم أعد المحاولة."
          : "اسمح بإشعارات التذكيرات لتفعيلها.");
      return;
    }
    storeToggleCustomReminder(id, next);
    toast.success(next ? "تم التفعيل" : "تم الإيقاف");
  };

  const handleEnableWebReminderNotifications = async () => {
    const permissionBeforeRequest = getCustomReminderPermissionState();
    if (!await ensureReminderPermission()) {
      const state = getCustomReminderPermissionState();
      toast.error(state === "unsupported"
        ? "هذا المتصفح لا يدعم إشعارات التطبيق."
        : state === "denied"
          ? "إذن الإشعارات مرفوض. فعّله من إعدادات الموقع ثم أعد المحاولة."
          : "تعذر تفعيل إشعارات التذكيرات.");
      return;
    }
    if (permissionBeforeRequest === "granted") notifyCustomReminderPermissionChange();
    toast.success("تم تفعيل الإشعارات وإعادة جدولة التذكيرات المفعّلة.");
  };

  const handleEnableExactAlarmPermission = async () => {
    const state = await requestExactAlarmPermission();
    setExactAlarmPermission(state);
    if (state === "granted") {
      toast.success("تم السماح بالتنبيهات في أوقاتها المحددة.");
    } else if (state === "denied") {
      toast.error("قد تتأخر بعض التنبيهات ما دام إذن المنبهات غير مفعّل.");
    } else if (state === "unsupported") {
      toast.error("تعذّر التحقق من دقة التنبيهات على هذا الجهاز.");
    }
  };

  // Deleting is one tap, so it can be taken back for a few seconds.
  const handleDelete = (id: string) => {
    const deleted = reminders.find((r) => r.id === id);
    storeDeleteCustomReminder(id);
    toast(
      (t) => (
        <span className="flex items-center gap-3">
          حُذف التذكير
          {deleted ? (
            <button
              type="button"
              className="rounded-lg px-3 min-h-[36px] font-semibold text-(--accent)"
              onClick={() => {
                restoreCustomReminder(deleted);
                toast.dismiss(t.id);
              }}
            >
              تراجع
            </button>
          ) : null}
        </span>
      ),
      { duration: 5000 },
    );
  };

  const handleDisable = (r: CustomReminder) => {
    storeToggleCustomReminder(r.id, false);
    toast.success("تم إيقاف التذكير. يمكنك تفعيله مجددًا من المفتاح.");
  };

  const handleSnooze = async (r: CustomReminder) => {
    const minutes = getCustomReminderSnoozeMinutes(r.notification?.snoozeMinutes);
    const permissionGranted = await ensureReminderPermission();
    if (!permissionGranted) {
      const state = getCustomReminderPermissionState();
      toast.error(state === "denied"
        ? "إذن الإشعارات مرفوض. فعّله من إعدادات الموقع لتأجيل التذكير."
        : "اسمح بإشعارات التذكيرات لتأجيل هذا التذكير.");
      return;
    }

    const scheduled = await applyNotificationAction({
      actionId: "snooze",
      extra: {
        accountOwner: getAccountStorageOwner(),
        reminderId: r.id,
        route: r.deeplink?.route,
        title: r.title,
        body: r.body ?? r.description ?? "",
        snoozeMinutes: minutes,
        vibration: r.notification?.vibration !== false,
      },
    });
    if (!scheduled) {
      toast.error("تعذرت جدولة الغفوة. تحقق من إذن الإشعارات.");
      return;
    }
    toast.success(`تمت جدولة الغفوة لمدة ${arNum(String(minutes))} دقيقة`);
  };

  const handleOpenDeeplink = (r: CustomReminder) => {
    const route = getInternalAppRoute(r.deeplink?.route);
    if (route) navigate(route);
  };

  const openCreate = () => {
    setEditingReminder(null);
    setDrawerMode("create");
  };

  const openEdit = (r: CustomReminder) => {
    setEditingReminder(r);
    setDrawerMode("edit");
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-32 pt-4" dir="rtl">
      {/* ─── Header ─────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-[1_1_calc(10*var(--zrem))] items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-15 border border-accent-35">
            <Bell className="h-5 w-5 text-(--accent)" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-bold text-(--fg)">
              تذكيراتي
            </h1>
            <p className="text-xs text-(--muted-2)">
              التذكيرات التي أضافها لك «أثر» أو أضفتها بنفسك
            </p>
          </div>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <Link
            to="/ask"
            className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-(--stroke) bg-(--card) px-2.5 min-h-[40px] text-[11px] font-semibold hover:bg-(--card-2) transition"
            aria-label="افتح «اسأل أثر»"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            اسأل أثر
          </Link>
          <button
            type="button"
            onClick={openCreate}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-(--accent) text-black/85 shadow-xs transition active:scale-95"
            aria-label="تذكير جديد"
            title="تذكير جديد"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ─── Stats Header Card ──────────────────────────── */}
      {reminders.length === 0 ? (
        <Card className="mt-5 p-5">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-accent-15 border border-accent-35 mb-3">
            <Bell className="h-6 w-6 text-(--accent)" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold">لا توجد تذكيرات بعد</p>
          <p className="mt-1 text-xs text-(--muted-2)">
            اطلب من «أثر» إضافة تذكير وسينشئه لك فورًا — مثلًا: «ذكّرني بقراءة سورة الكهف كل جمعة».
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate("/ask")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-3.5 py-2 text-[12px] font-bold text-black/85 active:scale-95 transition"
            >
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              اطلب تذكيرًا من «أثر»
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-(--stroke) bg-(--card) px-3.5 py-2 text-[12px] font-semibold hover:bg-(--card-2) transition"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              أنشئ تذكيرًا يدويًا
            </button>
          </div>
        </Card>
      ) : (
        <Card className="mt-5 grid grid-cols-3 gap-2 p-4">
          <Stat
            icon={<Bell className="h-4 w-4 text-(--accent)" aria-hidden="true" />}
            label="مفعّلة الآن"
            value={arNum(String(activeCount))}
            sub={`من ${arNum(String(stats.totalCount))}`}
          />
          <Stat
            icon={<CalendarDays className="h-4 w-4 text-(--accent)" aria-hidden="true" />}
            label="مواعيد اليوم"
            value={arNum(String(stats.todayOccurrences))}
            sub="وفق التكرار"
          />
          <Stat
            icon={<CalendarDays className="h-4 w-4 text-(--accent)" aria-hidden="true" />}
            label="خلال ٧ أيام"
            value={arNum(String(stats.nextSevenDaysOccurrences))}
            sub="وفق التكرار"
          />
        </Card>
      )}

      {activeCount > 0 && reminderPermission !== "native" ? (
        <Card className="mt-3 border border-(--warn)/30 p-4">
          <div role="status" aria-live="polite" className="flex items-start gap-3">
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-(--warn)" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-(--fg)">
                {reminderPermission === "granted"
                  ? "إشعارات المتصفح مفعّلة"
                  : reminderPermission === "unsupported"
                  ? "هذا المتصفح لا يوفّر إشعارات التطبيق."
                  : reminderPermission === "denied"
                    ? "إذن إشعارات التذكيرات مرفوض في المتصفح."
                    : "التذكيرات مفعّلة، لكن إشعارات المتصفح غير مفعّلة."}
              </p>
              <p className="mt-1 text-[11px] leading-5 text-(--muted-2)">
                {reminderPermission === "granted"
                  ? "قد يفوت إشعار الويب إذا أُغلقت الصفحة أو أوقف المتصفح نشاطها في الخلفية."
                  : reminderPermission === "unsupported"
                    ? "لا يمكن إرسال إشعارات التذكيرات من هذا المتصفح."
                    : reminderPermission === "denied"
                      ? "اسمح بإشعارات الموقع من إعدادات المتصفح. وحتى مع السماح، قد يفوت التنبيه إذا أُغلقت الصفحة أو أوقف المتصفح نشاطها في الخلفية."
                      : "فعّل الإشعارات لتعمل التذكيرات في المتصفح، مع احتمال فوات التنبيه إذا أُغلقت الصفحة أو أوقف المتصفح نشاطها في الخلفية."}
              </p>
              {reminderPermission !== "unsupported" && reminderPermission !== "granted" ? (
                <button
                  type="button"
                  onClick={() => void handleEnableWebReminderNotifications()}
                  className="mt-2 rounded-xl border border-(--warn)/40 bg-(--warn)/10 px-3 py-1.5 text-[11px] font-semibold text-(--warn) hover:bg-(--warn)/20 transition"
                >
                  {reminderPermission === "denied" ? "تحقق من إذن الإشعارات" : "تفعيل إشعارات التذكيرات"}
                </button>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      {activeCount > 0 && (exactAlarmPermission === "denied" || exactAlarmPermission === "unsupported") ? (
        <Card className="mt-3 border border-(--warn)/30 p-4">
          <div role="status" aria-live="polite" className="flex items-start gap-3">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-(--warn)" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-(--fg)">
                {exactAlarmPermission === "denied"
                  ? "قد تتأخر إشعارات التذكير على أندرويد"
                  : "تعذّر التحقق من دقة التنبيهات على هذا الجهاز"}
              </p>
              <p className="mt-1 text-[11px] leading-5 text-(--muted-2)">
                {exactAlarmPermission === "denied"
                  ? "التذكيرات مفعّلة، لكن السماح للمنبهات والتذكيرات يساعد على وصولها أقرب إلى وقتها. قد يؤخر وضع توفير الطاقة التنبيه حتى بعد السماح."
                  : "التذكيرات ما زالت مفعّلة، لكن تعذّر التحقق من إعدادات دقة التنبيه على هذا الجهاز."}
              </p>
              {exactAlarmPermission === "denied" ? (
                <button
                  type="button"
                  aria-label="ضبط دقة أوقات التذكير"
                  onClick={() => void handleEnableExactAlarmPermission()}
                  className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-(--warn)/40 bg-(--warn)/10 px-3 py-2 text-[12px] font-semibold text-(--warn) hover:bg-(--warn)/20 transition"
                >
                  ضبط دقة أوقات التذكير
                </button>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      {/* ─── Recommended Templates ──────────────────────── */}
      {recommendedTemplates.length > 0 ? (
        <section className="mt-6">
          <header data-on-garden="" className="mb-2 flex items-center justify-between">
            <h2 className="text-[13px] font-bold">اقتراحات لك</h2>
            <span className="text-[10.5px] text-(--muted-2)">٦ تذكيرات منتقاة</span>
          </header>
          <div className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1">
            {recommendedTemplates.map((t) => (
              <article
                key={t.id}
                className="glass-strong flex w-44 shrink-0 snap-start flex-col justify-between rounded-2xl border border-(--stroke) bg-(--card) p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl" aria-hidden="true"><SkyIcon>{t.defaultIcon}</SkyIcon></span>
                    <CategoryDot category={t.category} />
                  </div>
                  <h3 className="mt-2 text-[12.5px] font-bold leading-tight">{t.title.ar}</h3>
                  <p className="mt-1 line-clamp-2 text-[10.5px] text-(--muted-2)">{t.description}</p>
                  <p className="mt-1 text-[10px] text-(--muted-2)">
                    {timeLabel(t.defaultTime)} • {REPEAT_LABELS[getReminderTemplateRepeat(t)] ?? t.defaultRepeat}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleAddTemplate(t)}
                  className="mt-3 inline-flex items-center justify-center gap-1 rounded-xl bg-(--accent) px-3 min-h-[36px] text-[11px] font-bold text-black/85 transition active:scale-95"
                  aria-label={`أضف تذكير ${t.title.ar}`}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  أضف تذكيرًا
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* ─── Category Tabs ──────────────────────────────── */}
      {reminders.length > 0 ? (
        <div className="mt-5 -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1" role="tablist" aria-label="تصفية التذكيرات حسب التصنيف">
          {CATEGORY_TABS.map((tab) => {
            const active = tab.id === category;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={cn(
                  "shrink-0 rounded-xl border px-2.5 py-1.5 text-[11.5px] font-semibold transition",
                  active
                    ? "border-accent-45 bg-accent-15 text-(--accent)"
                    : "border-(--stroke) bg-(--card) text-(--muted-2) hover:bg-(--card-2)",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* ─── Reminders list ─────────────────────────────── */}
      <div className="mt-4 stack-y-2">
        {reminders.length === 0 ? null : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-(--stroke) bg-(--card)/60 p-5 text-center">
            <p className="text-sm font-semibold">لا توجد تذكيرات في هذا التصنيف</p>
            <p className="mt-1 text-[11px] text-(--muted-2)">
              جرّب تصنيفًا آخر، أو أنشئ تذكيرًا جديدًا.
            </p>
          </div>
        ) : (
          filtered.map((r) => (
            <ReminderRow
              key={r.id}
              r={r}
              onToggle={handleToggle}
              onEdit={openEdit}
              onDelete={handleDelete}
              onOpenSettings={(rem) => setSettingsReminder(rem)}
              onDisable={handleDisable}
              onSnooze={handleSnooze}
              onOpenDeeplink={handleOpenDeeplink}
              prayerTimes={prayerTimesForRecurrence}
            />
          ))
        )}

        {reminders.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-(--stroke) bg-(--card)/60 p-3 text-[11.5px] text-(--muted-2)">
            <div className="flex items-start gap-2">
              <Plus className="h-4 w-4 shrink-0 mt-0.5 text-(--accent)" aria-hidden="true" />
              <p>
                لإضافة تذكير جديد اطلبه من «أثر» بكلامك، مثلًا: «ذكّرني بأذكار المساء كل يوم الساعة السادسة».
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {/* ─── Create / Edit drawer ───────────────────────── */}
      <ReminderFormDrawer
        open={drawerMode !== null}
        mode={drawerMode === "edit" ? "edit" : "create"}
        initial={
          drawerMode === "edit" && editingReminder
            ? formFromReminder(editingReminder)
            : EMPTY_FORM
        }
        onClose={() => {
          setDrawerMode(null);
          setEditingReminder(null);
        }}
        onSubmit={drawerMode === "edit" ? handleSaveEdit : handleCreate}
      />

      {/* ─── Per-reminder Settings sheet ────────────────── */}
      <ReminderSettingsSheet
        open={settingsReminder !== null}
        reminder={settingsReminder}
        onClose={() => setSettingsReminder(null)}
        onToggle={handleToggle}
        onPatch={(id, patch) => storeUpdateCustomReminder(id, patch)}
      />
    </div>
  );
}

function Stat(props: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-xl border border-(--stroke) bg-(--card-2)/40 p-2 text-center">
      {props.icon}
      <p className="text-base font-bold leading-tight">{props.value}</p>
      <p className="text-[10.5px] text-(--muted-2)">{props.label}</p>
      <p className="text-[9.5px] text-(--muted-2) opacity-70">{props.sub}</p>
    </div>
  );
}

export default RemindersPage;
