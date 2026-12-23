// PrayerTimes page — P1-P12 complete implementation
import { Select } from "@/components/ui/Pickers";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlarmClock, AlertTriangle, ArrowRight, BarChart2, CalendarDays, Check, ChevronLeft, ChevronRight,
  Clock3, CloudSun, Compass, Globe, MapPin, Moon, MoonStar, Plus, RefreshCw,
  Settings2, Share2, Sparkles, Sunrise, Sunset, TimerReset, Trash2, X,
} from "lucide-react";
import toast from "react-hot-toast";

import { Card } from "@/components/ui/Card";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { PrayerCountdown } from "@/components/layout/PrayerCountdown";
import { CountdownSuggestion } from "@/components/prayer/CountdownSuggestion";
import { PrayerTimesPageSkeleton } from "@/components/ui/Skeleton";
import { requestPrayerLocation, usePrayerTimes } from "@/hooks/usePrayerTimes";
import { useTodayKey } from "@/hooks/useTodayKey";
import { syncReminders } from "@/lib/reminders";
import { buildPrayerSchedule, format12h, type PrayerDetailRow, PRAYER_LABELS, parseClockToMinutes, formatMinutes12h } from "@/lib/prayerSchedule";
import { cn } from "@/lib/utils";
import { HIJRI_MONTH_NAMES } from "@/lib/hijri";
import { toArabicIndic } from "@/lib/arabic";
import { PTRIndicator, usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useNoorStore } from "@/store/noorStore";
import type { PrayerAlertPrayer } from "@/store/noorStore";
import { clearCachedPrayerCoordinates, DEFAULT_PRAYER_CITY, getPrayerLocationIdentity, readCachedPrayerCoordinates } from "@/lib/prayerLocation";
import { adjustTimings, hasAdjustments, type PrayerTimeAdjust } from "@/lib/prayerAdjust";
import { PRAYER_CALC_METHODS } from "@/lib/prayerCalcMethods";
import { shareOrCopy } from "@/lib/shareTargets";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Expand } from "@/components/ui/Expand";

// ─── Constants ────────────────────────────────────────────────────────────────



const PRIMARY_PRAYERS: PrayerAlertPrayer[] = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];

const POPULAR_CITIES = [
  { city: "Mecca",          country: "Saudi Arabia", label: "مكة المكرمة" },
  { city: "Medina",         country: "Saudi Arabia", label: "المدينة المنورة" },
  { city: "Riyadh",         country: "Saudi Arabia", label: "الرياض" },
  { city: "Cairo",          country: "Egypt",         label: "القاهرة" },
  { city: "Dubai",          country: "UAE",           label: "دبي" },
  { city: "Istanbul",       country: "Turkey",        label: "إسطنبول" },
  { city: "Karachi",        country: "Pakistan",      label: "كراتشي" },
  { city: "London",         country: "UK",            label: "لندن" },
  { city: "Paris",          country: "France",        label: "باريس" },
  { city: "New York",       country: "United States", label: "نيويورك" },
  { city: "Kuala Lumpur",   country: "Malaysia",      label: "كوالالمبور" },
  { city: "Jakarta",        country: "Indonesia",     label: "جاكرتا" },
];

const ISLAMIC_EVENTS: Record<number, Record<number, string[]>> = {
  1:  { 1: ["رأس السنة الهجرية"], 10: ["يوم عاشوراء"] },
  3:  { 12: ["المولد النبوي الشريف"] },
  7:  { 27: ["الإسراء والمعراج"] },
  8:  { 15: ["ليلة النصف من شعبان"] },
  9:  {
    1:  ["بداية شهر رمضان المبارك"],
    17: ["غزوة بدر الكبرى"],
    21: ["ليلة القدر (مرجحة)"],
    23: ["ليلة القدر (مرجحة)"],
    25: ["ليلة القدر (مرجحة)"],
    27: ["ليلة القدر (الأرجح)"],
    29: ["ليلة القدر (مرجحة)"],
  },
  10: { 1: ["عيد الفطر المبارك"] },
  12: {
    8:  ["يوم التروية"],
    9:  ["يوم عرفة"],
    10: ["عيد الأضحى المبارك"],
    11: ["أيام التشريق"],
    12: ["أيام التشريق"],
    13: ["أيام التشريق"],
  },
};

type TabKey = "today" | "weekly" | "monthly" | "track" | "hijri" | "cities" | "stats" | "arc";

// ─── Types ────────────────────────────────────────────────────────────────────

type CalendarDayEntry = {
  timings: Record<string, string>;
  date: {
    readable: string;
    gregorian: {
      date: string; day: string;
      month: { number: number; en: string };
      year: string;
      weekday: { en: string };
    };
    hijri: {
      date: string; day: string;
      month: { number: number; en: string; ar: string };
      year: string;
    };
  };
};

// ─── Utilities ────────────────────────────────────────────────────────────────

const SECONDARY_PRAYER_REQUEST_TIMEOUT_MS = 10_000;
const REQUIRED_PRAYER_TIMINGS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;

function cleanTime(raw: string) { return (raw ?? "").split(" ")[0] ?? raw; }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function requestPrayerJSON<T>(url: string, parse: (payload: unknown) => T, querySignal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const abortFromQuery = () => controller.abort();
  if (querySignal?.aborted) controller.abort();
  else querySignal?.addEventListener("abort", abortFromQuery, { once: true });
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SECONDARY_PRAYER_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`تعذر جلب مواقيت الصلاة (${response.status})`);
    return parse(await response.json());
  } catch (error) {
    if (timedOut) throw new Error("انتهت مهلة طلب مواقيت الصلاة؛ أعد المحاولة.", { cause: error });
    throw error;
  } finally {
    globalThis.clearTimeout(timeoutId);
    querySignal?.removeEventListener("abort", abortFromQuery);
  }
}

function parsePrayerTimings(payload: unknown): Record<string, string> {
  const data = isRecord(payload) ? payload.data : null;
  const timings = isRecord(data) ? data.timings : null;
  if (!isRecord(timings) || !REQUIRED_PRAYER_TIMINGS.every((prayer) =>
    typeof timings[prayer] === "string" && parseClockToMinutes(cleanTime(timings[prayer] as string)) !== null)) {
    throw new Error("استجابة مواقيت الصلاة غير صالحة");
  }
  return timings as Record<string, string>;
}

function parsePrayerCalendar(payload: unknown, year: number, month: number): CalendarDayEntry[] {
  const data = isRecord(payload) ? payload.data : null;
  const expectedDays = new Date(year, month, 0).getDate();
  if (!Array.isArray(data) || data.length !== expectedDays) throw new Error("استجابة تقويم الصلاة غير صالحة");
  const parsed = data as unknown[];
  for (let index = 0; index < parsed.length; index += 1) {
    const entry = parsed[index];
    const date = isRecord(entry) && isRecord(entry.date) ? entry.date : null;
    const gregorian = date && isRecord(date.gregorian) ? date.gregorian : null;
    const hijri = date && isRecord(date.hijri) ? date.hijri : null;
    const gregorianMonth = gregorian && isRecord(gregorian.month) ? gregorian.month : null;
    const weekday = gregorian && isRecord(gregorian.weekday) ? gregorian.weekday : null;
    const hijriMonth = hijri && isRecord(hijri.month) ? hijri.month : null;
    const timings = isRecord(entry) ? entry.timings : null;
    if (
      !isRecord(entry) || !isRecord(timings) || !gregorian || !hijri || !gregorianMonth || !weekday || !hijriMonth ||
      Number(gregorian.day) !== index + 1 || Number(gregorianMonth.number) !== month || Number(gregorian.year) !== year ||
      typeof gregorian.date !== "string" || typeof weekday.en !== "string" ||
      typeof hijri.day !== "string" || typeof hijri.date !== "string" || typeof hijriMonth.ar !== "string" ||
      !Number.isInteger(hijriMonth.number) || !REQUIRED_PRAYER_TIMINGS.every((prayer) =>
        typeof timings[prayer] === "string" && parseClockToMinutes(cleanTime(timings[prayer] as string)) !== null)
    ) {
      throw new Error("استجابة تقويم الصلاة غير صالحة");
    }
  }
  return parsed as CalendarDayEntry[];
}

function rowIcon(row: PrayerDetailRow) {
  if (row.type === "forbidden") return AlertTriangle;
  if (row.id === "sunrise")    return Sunrise;
  if (row.id === "sunset")     return Sunset;
  if (row.id === "duha")       return CloudSun;
  if (row.id === "midnight")   return Moon;
  if (row.id === "last-third") return Sparkles;
  if (row.id === "tahajjud")   return MoonStar;
  if (row.id === "imsak")      return AlarmClock;
  return Clock3;
}

function rowStyles(row: PrayerDetailRow, active: boolean, next: boolean) {
  if (active)                   return "bg-accent-12 border-accent-30";
  if (next && row.type === "prayer") return "bg-(--card) border-(--stroke)";
  switch (row.type) {
    case "forbidden": return "bg-[#ff9b9b]/12 border-[#ffb1b1]/25";
    case "marker":    return "bg-accent-12 border-accent-25";
    case "moment":    return "bg-[#90d8ff]/10 border-[#90d8ff]/22";
    default:          return "bg-(--card) border-(--stroke)";
  }
}

function getLocalDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ─── Calendar hook ────────────────────────────────────────────────────────────

/** The person's prayer-time adjustments and Hijri offset, applied to a downloaded month. */
function adjustCalendar(entries: CalendarDayEntry[], adjust: PrayerTimeAdjust | undefined, hijriOffset: number): CalendarDayEntry[] {
  if (!hasAdjustments(adjust) && !hijriOffset) return entries;
  return entries.map((entry) => {
    let hijri = entry.date.hijri;
    if (hijriOffset) {
      const [dd, mm, yyyy] = entry.date.gregorian.date.split("-").map(Number);
      const day = new Date(yyyy, (mm ?? 1) - 1, dd ?? 1, 12);
      day.setDate(day.getDate() + hijriOffset);
      try {
        const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", year: "numeric" }).formatToParts(day);
        const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
        const month = part("month");
        hijri = {
          ...hijri,
          day: String(part("day")),
          year: String(part("year")),
          date: `${String(part("day")).padStart(2, "0")}-${String(month).padStart(2, "0")}-${part("year")}`,
          month: { ...hijri.month, number: month, ar: HIJRI_MONTH_NAMES[month - 1] ?? hijri.month.ar },
        };
      } catch {
        // Keep the downloaded date.
      }
    }
    return { ...entry, timings: adjustTimings(entry.timings, adjust), date: { ...entry.date, hijri } };
  });
}

function usePrayerCalendar(year: number, month: number, enabled = true) {
  const method  = useNoorStore((s) => s.prefs.prayerCalcMethod ?? 5);
  const school  = useNoorStore((s) => s.prefs.asrMadhab ?? 0);
  const coords = readCachedPrayerCoordinates();
  const city = DEFAULT_PRAYER_CITY.city;
  const country = DEFAULT_PRAYER_CITY.country;
  const locationIdentity = getPrayerLocationIdentity(coords);
  const adjust = useNoorStore((s) => s.prefs.prayerTimeAdjust);
  const hijriOffset = useNoorStore((s) => s.prefs.hijriOffsetDays ?? 0);
  const select = React.useCallback((entries: CalendarDayEntry[]) => adjustCalendar(entries, adjust, hijriOffset), [adjust, hijriOffset]);

  return useQuery<CalendarDayEntry[]>({
    queryKey: ["prayer-calendar", year, month, method, school, locationIdentity],
    enabled,
    select,
    queryFn: async (context?: { signal?: AbortSignal }) => {
      const url = coords
        ? `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${coords.lat}&longitude=${coords.lng}&method=${method}&school=${school}`
        : `https://api.aladhan.com/v1/calendarByCity/${year}/${month}?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${method}&school=${school}`;
      return requestPrayerJSON(url, (payload) => parsePrayerCalendar(payload, year, month), context?.signal);
    },
    staleTime: 24 * 60 * 60 * 1000,
    retry: 1,
    retryDelay: 1_000,
  });
}

// ─── City prayer times hook ───────────────────────────────────────────────────

function useCityTimes(city: string, country: string, dayKey: string) {
  const method = useNoorStore((s) => s.prefs.prayerCalcMethod ?? 5);
  const school = useNoorStore((s) => s.prefs.asrMadhab ?? 0);
  const [year, month, day] = dayKey.split("-");
  return useQuery({
    queryKey: ["city-times", city, country, method, school, dayKey],
    queryFn: async (context?: { signal?: AbortSignal }) => {
      const url = `https://api.aladhan.com/v1/timingsByCity/${day}-${month}-${year}?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${method}&school=${school}`;
      return requestPrayerJSON(url, parsePrayerTimings, context?.signal);
    },
    staleTime: 60 * 60 * 1000,
    retry: 1,
    retryDelay: 1_000,
  });
}

function IqamaTimeInline({ prayerTime, offset }: { prayerTime: string; offset: number }) {
  const mins = parseClockToMinutes(cleanTime(prayerTime));
  if (mins == null) return null;
  return (
    <div className="text-sm font-medium tabular-nums opacity-60">
      {formatMinutes12h(mins + offset)}
    </div>
  );
}

// ─── CityRow ──────────────────────────────────────────────────────────────────

function CityRow({ city, country, label, dayKey, onRemove }: {
  city: string; country: string; label: string; dayKey: string; onRemove: () => void;
}) {
  const { data, isLoading, error, refetch } = useCityTimes(city, country, dayKey);
  return (
    <div className="rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3">
      <div className="flex items-center justify-between mb-2">
        <div className="font-semibold text-sm">{label}</div>
        <button type="button" onClick={onRemove} className="opacity-40 hover:opacity-70 transition-opacity p-1" aria-label="حذف المدينة">
          <X size={13} aria-hidden="true" />
        </button>
      </div>
      {isLoading ? (
        <div className="text-xs opacity-40" role="status" aria-live="polite" aria-atomic="true">جارٍ التحميل...</div>
      ) : (error || !data) ? (
        <div className="flex items-center justify-between gap-2 text-xs opacity-60">
          <span>تعذر التحميل</span>
          <button type="button" className="text-(--accent) underline" onClick={() => void refetch()}>إعادة المحاولة</button>
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1 px-1">
          <div className="grid grid-cols-5 gap-1 text-center text-xs" style={{ minWidth: "13.75rem" }}>
          {PRIMARY_PRAYERS.map((p) => (
            <div key={p}>
              <div className="opacity-50 mb-0.5">{PRAYER_LABELS[p]}</div>
              <div className="font-medium tabular-nums">{format12h(cleanTime(data[p] ?? ""))}</div>
            </div>
          ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── SettingsPanel (P4, P5, P6, P7) ──────────────────────────────────────────

function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs            = useNoorStore((s) => s.prefs);
  const reminders        = useNoorStore((s) => s.reminders);
  const setPrefs         = useNoorStore((s) => s.setPrefs);
  const setReminders     = useNoorStore((s) => s.setReminders);
  const customAdhanBase64   = useNoorStore((s) => s.customAdhanBase64);
  const setCustomAdhanBase64 = useNoorStore((s) => s.setCustomAdhanBase64);
  const fileRef  = React.useRef<HTMLInputElement>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  const iqamaOffsets = reminders.iqamaOffsets ?? { Fajr: 20, Dhuhr: 15, Asr: 15, Maghrib: 10, Isha: 15 };

  const handleAdhanUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("حجم الملف أكبر من 5 ميغابايت"); return; }
    const reader = new FileReader();
    reader.onload = () => { setCustomAdhanBase64(reader.result as string); toast.success("تم رفع صوت الأذان المخصص"); };
    reader.readAsDataURL(file);
  };

  const playCustomAdhan = () => {
    if (!customAdhanBase64) return;
    audioRef.current?.pause();
    audioRef.current = new Audio(customAdhanBase64);
    void audioRef.current.play();
  };

  React.useEffect(() => { if (!open) audioRef.current?.pause(); }, [open]);
  React.useEffect(() => { return () => { audioRef.current?.pause(); }; }, []);

  return (
    // The shared sheet: slides up, pulls down, back closes it (Modal).
    <Modal open={open} onClose={onClose} ariaLabel="إعدادات مواقيت الصلاة">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5 stack-y-5">
        <div className="flex items-center justify-between">
          <div className="font-semibold">إعدادات مواقيت الصلاة</div>
          <ModalCloseButton onClose={onClose} />
        </div>

        {/* P5 */}
        <div>
          <div className="text-xs font-semibold opacity-60 mb-2 uppercase tracking-wide">طريقة الحساب</div>
          <Select
            value={prefs.prayerCalcMethod ?? 5}
            onChange={(e) => setPrefs({ prayerCalcMethod: Number(e.target.value) })}
            aria-label="طريقة الحساب"
            className="w-full rounded-xl border border-(--stroke) bg-(--card) px-3 py-2 text-sm outline-hidden focus:border-accent-50"
          >
            {PRAYER_CALC_METHODS.map((m) => (
              <option key={m.value} value={m.value} className="bg-(--card) text-white">{m.label}</option>
            ))}
          </Select>
        </div>

        {/* P6 */}
        <div>
          <div className="text-xs font-semibold opacity-60 mb-2 uppercase tracking-wide">حساب وقت العصر</div>
          <div className="flex gap-2">
            {([0, 1] as const).map((v) => (
              <button type="button" key={v}
                onClick={() => setPrefs({ asrMadhab: v })}
                className={cn(
                  "flex-1 rounded-xl border px-3 py-2 text-sm transition",
                  (prefs.asrMadhab ?? 0) === v
                    ? "bg-accent-15 border-accent-40 text-(--fg)"
                    : "border-(--stroke) bg-(--card) opacity-60 hover:opacity-80"
                )}>
                {v === 0 ? "شافعي / مالكي / حنبلي" : "حنفي"}
              </button>
            ))}
          </div>
        </div>

        {/* P7 */}
        <div>
          <div className="text-xs font-semibold opacity-60 mb-2 uppercase tracking-wide">دقائق الإقامة بعد الأذان</div>
          <div className="stack-y-2">
            {PRIMARY_PRAYERS.map((p) => (
              <div key={p} className="flex items-center justify-between gap-3">
                <span className="text-sm w-16">{PRAYER_LABELS[p]}</span>
                <div className="flex items-center gap-2">
                  <button type="button"
                    onClick={() => setReminders({ iqamaOffsets: { ...iqamaOffsets, [p]: Math.max(0, (iqamaOffsets[p] ?? 15) - 5) } })}
                    aria-label={`تقليل وقت إقامة ${PRAYER_LABELS[p]}`}
                    className="w-8 h-8 rounded-full bg-(--card) hover:bg-(--card-2) transition-colors grid place-items-center text-sm">−</button>
                  <span className="w-12 text-center text-sm font-medium tabular-nums">{toArabicIndic(String(iqamaOffsets[p] ?? 15))}</span>
                  <button type="button"
                    onClick={() => setReminders({ iqamaOffsets: { ...iqamaOffsets, [p]: Math.min(60, (iqamaOffsets[p] ?? 15) + 5) } })}
                    aria-label={`زيادة وقت إقامة ${PRAYER_LABELS[p]}`}
                    className="w-8 h-8 rounded-full bg-(--card) hover:bg-(--card-2) transition-colors grid place-items-center text-sm">+</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* P4 */}
        <div>
          <div className="text-xs font-semibold opacity-60 mb-2 uppercase tracking-wide">صوت أذان مخصص</div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Plus size={14} aria-hidden="true" /> رفع ملف MP3
            </Button>
            {customAdhanBase64 && (
              <>
                <Button variant="secondary" size="sm" onClick={playCustomAdhan}>▶ تشغيل</Button>
                <Button variant="secondary" size="sm" onClick={() => { setCustomAdhanBase64(null); toast.success("تم حذف الأذان المخصص"); }}>
                  <Trash2 size={13} /> حذف
                </Button>
              </>
            )}
            {!customAdhanBase64 && <span className="text-xs opacity-40 flex items-center">لم يُرفع صوت بعد</span>}
          </div>
          <input ref={fileRef} type="file" accept="audio/mp3,audio/mpeg,audio/*" className="hidden" onChange={handleAdhanUpload} />
        </div>
      </div>
    </Modal>
  );
}

// ─── WeeklyTab (P8) ───────────────────────────────────────────────────────────

function WeeklyTab() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const currentMonth = usePrayerCalendar(year, month);
  const needsNextMonth = now.getDate() + 6 > new Date(year, month, 0).getDate();
  const nextMonthDate = new Date(year, month, 1);
  const nextMonth = usePrayerCalendar(nextMonthDate.getFullYear(), nextMonthDate.getMonth() + 1, needsNextMonth);
  const data = currentMonth.data && needsNextMonth
    ? [...currentMonth.data, ...(nextMonth.data ?? [])]
    : currentMonth.data;
  const isLoading = currentMonth.isLoading || (needsNextMonth && nextMonth.isLoading);
  const error = currentMonth.error || (needsNextMonth && nextMonth.error);
  const todayDay = now.getDate();

  if (isLoading) return <div className="text-sm opacity-50 p-2" role="status" aria-live="polite" aria-atomic="true">جارٍ التحميل...</div>;
  if (error || !data) return (
    <div role="alert" className="flex items-center justify-between gap-3 p-2 text-sm opacity-70">
      <span>تعذر تحميل الجدول الأسبوعي</span>
      <button type="button" className="text-(--accent) underline" onClick={() => {
        void currentMonth.refetch();
        if (needsNextMonth) void nextMonth.refetch();
      }}>إعادة المحاولة</button>
    </div>
  );

  const todayIdx = data.findIndex((d) => Number(d.date.gregorian.day) === todayDay);
  const start = Math.max(0, todayIdx === -1 ? 0 : todayIdx);
  const week  = data.slice(start, start + 7);

  const DAY_NAMES: Record<string, string> = {
    Monday: "الاثنين", Tuesday: "الثلاثاء", Wednesday: "الأربعاء",
    Thursday: "الخميس", Friday: "الجمعة", Saturday: "السبت", Sunday: "الأحد",
  };

  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-xs">
        <thead>
          <tr className="opacity-50">
            <th scope="col" className="text-right pb-2 pr-1">اليوم</th>
            {PRIMARY_PRAYERS.map((p) => <th key={p} scope="col" className="pb-2 px-1 text-center">{PRAYER_LABELS[p]}</th>)}
          </tr>
        </thead>
        <tbody>
          {week.map((day) => {
            const isToday = Number(day.date.gregorian.day) === todayDay;
            return (
              <tr key={day.date.gregorian.date} className={cn("border-t border-(--stroke)", isToday && "bg-accent-8 rounded-xl")}>
                <td className="py-2 pr-1">
                  <div className="flex flex-col">
                    <span className={cn("font-medium", isToday && "text-(--accent)")}>
                      {DAY_NAMES[day.date.gregorian.weekday.en] ?? day.date.gregorian.weekday.en}
                    </span>
                    <span className="opacity-40 text-[10px]">{day.date.gregorian.day}/{day.date.gregorian.month.number}</span>
                  </div>
                </td>
                {PRIMARY_PRAYERS.map((p) => (
                  <td key={p} className="py-2 px-1 text-center">
                    <span className={cn("tabular-nums", isToday && "text-(--accent) font-semibold")}>
                      {format12h(cleanTime(day.timings[p] ?? ""))}
                    </span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── MonthlyTab (P3) ──────────────────────────────────────────────────────────

function MonthlyTab() {
  const now = new Date();
  const [viewYear,  setViewYear]  = React.useState(now.getFullYear());
  const [viewMonth, setViewMonth] = React.useState(now.getMonth() + 1);
  const { data, isLoading, error, refetch } = usePrayerCalendar(viewYear, viewMonth);
  const todayDay       = now.getDate();
  const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth() + 1;

  const MONTH_NAMES = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];

  const prev = () => { if (viewMonth === 1) { setViewMonth(12); setViewYear((y) => y - 1); } else setViewMonth((m) => m - 1); };
  const next = () => { if (viewMonth === 12) { setViewMonth(1);  setViewYear((y) => y + 1); } else setViewMonth((m) => m + 1); };

  return (
    <div className="stack-y-3">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="الشهر السابق" onClick={prev} className="p-2 rounded-full bg-(--card) hover:bg-(--card-2)"><ChevronRight size={16} aria-hidden="true" /></button>
        <div className="font-semibold text-sm">{MONTH_NAMES[viewMonth - 1]} {viewYear}</div>
        <button type="button" aria-label="الشهر التالي" onClick={next} className="p-2 rounded-full bg-(--card) hover:bg-(--card-2)"><ChevronLeft size={16} aria-hidden="true" /></button>
      </div>
      {isLoading && <div className="text-sm opacity-50" role="status" aria-live="polite" aria-atomic="true">جارٍ التحميل...</div>}
      {(error || (!isLoading && !data)) && (
        <div role="alert" className="flex items-center justify-between gap-3 text-sm opacity-70">
          <span>تعذر تحميل التقويم الشهري</span>
          <button type="button" className="text-(--accent) underline" onClick={() => void refetch()}>إعادة المحاولة</button>
        </div>
      )}
      {data && (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="opacity-50">
                <th scope="col" className="text-right pb-1.5 pr-1">اليوم</th>
                {PRIMARY_PRAYERS.map((p) => <th key={p} scope="col" className="pb-1.5 px-0.5 text-center">{PRAYER_LABELS[p]}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.map((day) => {
                const dayNum  = Number(day.date.gregorian.day);
                const isToday = isCurrentMonth && dayNum === todayDay;
                return (
                  <tr key={day.date.gregorian.date} className={cn("border-t border-(--stroke)", isToday && "bg-accent-8")}>
                    <td className="py-1.5 pr-1">
                      <div className={cn("font-medium", isToday && "text-(--accent)")}>{day.date.gregorian.day}</div>
                      <div className="opacity-40 text-[9px]">{toArabicIndic(Number(day.date.hijri.day))} {day.date.hijri.month.ar}</div>
                    </td>
                    {PRIMARY_PRAYERS.map((p) => (
                      <td key={p} className="py-1.5 px-0.5 text-center">
                        <span className={cn("tabular-nums", isToday && "text-(--accent) font-semibold")}>
                          {format12h(cleanTime(day.timings[p] ?? ""))}
                        </span>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── TrackingTab (P9) ─────────────────────────────────────────────────────────

function TrackingTab({ timings }: { timings: Record<string, string> | null }) {
  const today           = getLocalDateKey();
  const prayerLog       = useNoorStore((s) => s.prayerLog);
  const setPrayerLogged = useNoorStore((s) => s.setPrayerLogged);
  const todayLog        = prayerLog[today] ?? {};

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const done = PRIMARY_PRAYERS.filter((p) => (prayerLog[key] ?? {})[p]).length;
    return { key, day: d.getDate(), done };
  });

  const totalThisWeek = weekDays.reduce((acc, d) => acc + d.done, 0);

  return (
    <div className="stack-y-4">
      <div>
        <div className="text-xs font-semibold opacity-60 mb-3 uppercase tracking-wide">صلوات اليوم</div>
        {!PRIMARY_PRAYERS.every((p) => !!todayLog[p]) && (
          <button
            type="button"
            onClick={() => { PRIMARY_PRAYERS.forEach((p) => setPrayerLogged(today, p, true)); }}
            className="w-full mb-3 py-2 px-4 rounded-2xl bg-accent-10 border border-accent-25 text-sm text-(--fg) hover:bg-accent-18 transition"
          >
            صلّيت جميع الصلوات اليوم ✓
          </button>
        )}
        <div className="stack-y-2">
          {PRIMARY_PRAYERS.map((p) => {
            const prayed  = !!todayLog[p];
            const timeRaw = timings?.[p];
            return (
              <div key={p}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition cursor-pointer select-none",
                  prayed ? "bg-accent-12 border-accent-30" : "bg-(--card) border-(--stroke) hover:bg-(--card-2)"
                )}
                onClick={() => setPrayerLogged(today, p, !prayed)}
                role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPrayerLogged(today, p, !prayed); } }}
                aria-label={`${PRAYER_LABELS[p]} - ${prayed ? "تم الصلاة" : "لم يُصلَّ بعد"}`}
              >
                <div className="flex items-center gap-3">
                  <div className={cn("w-9 h-9 rounded-xl border-2 grid place-items-center transition",
                    prayed ? "bg-(--accent) border-(--accent)" : "border-(--stroke) bg-(--card)")}>
                    {prayed && <Check size={16} aria-hidden="true" strokeWidth={3} />}
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{PRAYER_LABELS[p]}</div>
                    {timeRaw && <div className="text-xs opacity-50 text-left">{format12h(cleanTime(timeRaw))}</div>}
                  </div>
                </div>
                {prayed && <Badge className="text-[10px] bg-accent-16 border-accent-20">صلّيتُ ✓</Badge>}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold opacity-60 mb-3 uppercase tracking-wide">
          آخر ٧ أيام، {toArabicIndic(totalThisWeek)} / ٣٥ صلاة
        </div>
        <div className="flex items-end gap-1.5">
          {weekDays.map((d) => {
            const pct     = d.done / 5;
            const isToday = d.key === today;
            return (
              <div key={d.key} className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full rounded-full bg-(--card) overflow-hidden" style={{ height: 60 }}>
                  <div className={cn("w-full rounded-full transition-all duration-(--dur-slow)", isToday ? "bg-(--accent)" : "bg-(--card-2)")}
                    style={{ height: `${Math.round(pct * 100)}%`, marginTop: `${100 - Math.round(pct * 100)}%` }} />
                </div>
                <div className={cn("text-[10px] tabular-nums", isToday ? "text-(--accent) font-bold" : "opacity-40")}>{d.day}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── HijriCalendarTab (P11 + P12) ─────────────────────────────────────────────

function HijriCalendarTab() {
  const now  = new Date();
  const [viewYear,  setViewYear]  = React.useState(now.getFullYear());
  const [viewMonth, setViewMonth] = React.useState(now.getMonth() + 1);
  const { data, isLoading, error, refetch } = usePrayerCalendar(viewYear, viewMonth);
  const todayDay       = now.getDate();
  const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth() + 1;

  const MONTH_NAMES = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];

  const prev = () => { if (viewMonth === 1) { setViewMonth(12); setViewYear((y) => y - 1); } else setViewMonth((m) => m - 1); };
  const next = () => { if (viewMonth === 12) { setViewMonth(1);  setViewYear((y) => y + 1); } else setViewMonth((m) => m + 1); };

  const calendarGrid = React.useMemo(() => {
    if (!data) return null;
    const firstDay = new Date(viewYear, viewMonth - 1, 1);
    const arabicWeekStart = (firstDay.getDay() + 1) % 7;
    return { blanks: arabicWeekStart, days: data };
  }, [data, viewYear, viewMonth]);

  const hijriHeader = data?.[todayDay - 1]?.date?.hijri;

  return (
    <div className="stack-y-3">
      {hijriHeader && isCurrentMonth && (
        <div className="text-center py-2 rounded-2xl bg-accent-8 border border-accent-15 text-sm">
          اليوم: {toArabicIndic(Number(hijriHeader.day))} {HIJRI_MONTH_NAMES[(hijriHeader.month.number ?? 1) - 1] ?? hijriHeader.month.ar} {toArabicIndic(Number(hijriHeader.year))}هـ
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="الشهر السابق" onClick={prev} className="p-2 rounded-full bg-(--card) hover:bg-(--card-2)"><ChevronRight size={16} aria-hidden="true" /></button>
        <div className="font-semibold text-sm text-center">{MONTH_NAMES[viewMonth - 1]} {viewYear}</div>
        <button type="button" aria-label="الشهر التالي" onClick={next} className="p-2 rounded-full bg-(--card) hover:bg-(--card-2)"><ChevronLeft size={16} aria-hidden="true" /></button>
      </div>

      {isLoading && <div className="text-sm opacity-50" role="status" aria-live="polite" aria-atomic="true">جارٍ التحميل...</div>}
      {(error || (!isLoading && !data)) && (
        <div role="alert" className="flex items-center justify-between gap-3 text-sm opacity-70">
          <span>تعذر تحميل التقويم الهجري</span>
          <button type="button" className="text-(--accent) underline" onClick={() => void refetch()}>إعادة المحاولة</button>
        </div>
      )}

      {calendarGrid && (
        <>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {["س","ح","إث","ث","أر","خ","ج"].map((d) => (
              <div key={d} className="text-[10px] opacity-40 py-1 font-semibold">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {Array.from({ length: calendarGrid.blanks }, (_, i) => <div key={`blank-${i}`} />)}
            {calendarGrid.days.map((day) => {
              const dayNum     = Number(day.date.gregorian.day);
              const isToday    = isCurrentMonth && dayNum === todayDay;
              const hijriDay   = Number(day.date.hijri.day);
              const hijriMonth = day.date.hijri.month.number;
              const events     = ISLAMIC_EVENTS[hijriMonth]?.[hijriDay] ?? [];
              const hasEvent   = events.length > 0;
              const isFriday   = day.date.gregorian.weekday.en === "Friday";

              return (
                <div key={day.date.gregorian.date} title={hasEvent ? events.join("، ") : undefined}
                  className={cn(
                    "rounded-xl p-1 min-h-[52px] flex flex-col items-center gap-0.5 text-center relative",
                    isToday    && "bg-accent-20 ring-1 ring-accent-40",
                    hasEvent   && !isToday && "bg-accent-8 ring-1 ring-accent-25",
                    isFriday   && !isToday && !hasEvent && "bg-(--card)"
                  )}>
                  <div className={cn("text-sm font-bold leading-tight",
                    isToday && "text-(--accent)", isFriday && !isToday && "text-(--accent-2)")}
                    style={isFriday && !isToday ? { color: "var(--u-gold-ink, var(--accent-2))" } : undefined}>
                    {day.date.gregorian.day}
                  </div>
                  <div className="text-[9px] opacity-40 leading-tight">{toArabicIndic(Number(day.date.hijri.day))}</div>
                  {hasEvent && <div className="w-1.5 h-1.5 rounded-full bg-(--accent) mt-0.5" />}
                </div>
              );
            })}
          </div>

          {/* Upcoming events (P12) */}
          {(() => {
            const upcoming: { date: string; hijriLabel: string; events: string[] }[] = [];
            for (const day of calendarGrid.days) {
              const hijriDay   = Number(day.date.hijri.day);
              const hijriMonth = day.date.hijri.month.number;
              const dayNum     = Number(day.date.gregorian.day);
              const events     = ISLAMIC_EVENTS[hijriMonth]?.[hijriDay] ?? [];
              if (events.length > 0 && (!isCurrentMonth || dayNum >= todayDay)) {
                upcoming.push({
                  date: `${day.date.gregorian.day}/${day.date.gregorian.month.number}`,
                  hijriLabel: `${day.date.hijri.day} ${HIJRI_MONTH_NAMES[(day.date.hijri.month.number - 1)] ?? day.date.hijri.month.ar}`,
                  events,
                });
              }
            }
            if (upcoming.length === 0) return null;
            return (
              <div className="mt-3 stack-y-2">
                <div className="text-xs font-semibold opacity-60 uppercase tracking-wide">المناسبات القادمة</div>
                {upcoming.map((ev) => (
                  <div key={ev.date} className="rounded-xl bg-accent-8 border border-accent-20 px-3 py-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className="text-[10px] bg-accent-15 border-accent-25 text-(--accent)">{ev.hijriLabel}</Badge>
                      <span className="text-[10px] opacity-50">{ev.date}</span>
                    </div>
                    {ev.events.map((e, j) => <div key={j} className="text-sm mt-1">{e}</div>)}
                  </div>
                ))}
              </div>
            );
          })()}
        </>
      )}
    </div>
  );
}

// ─── CitiesTab (P2) ───────────────────────────────────────────────────────────

function CitiesTab() {
  const favoriteCities    = useNoorStore((s) => s.favoriteCities);
  const dayKey = useTodayKey();
  const addFavoriteCity   = useNoorStore((s) => s.addFavoriteCity);
  const removeFavoriteCity = useNoorStore((s) => s.removeFavoriteCity);
  const [showAdd, setShowAdd]         = React.useState(false);
  const [cityInput,    setCityInput]   = React.useState("");
  const [countryInput, setCountryInput] = React.useState("");
  const [labelInput,   setLabelInput]  = React.useState("");

  const handleAdd = () => {
    const city    = cityInput.trim();
    const country = countryInput.trim();
    const label   = labelInput.trim() || city;
    if (!city || !country) { toast.error("أدخل اسم المدينة والدولة"); return; }
    addFavoriteCity({ id: `${city}:${country}:${Date.now()}`, city, country, label });
    setCityInput(""); setCountryInput(""); setLabelInput(""); setShowAdd(false);
    toast.success("تمت إضافة المدينة");
  };

  return (
    <div className="stack-y-3">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold opacity-60 uppercase tracking-wide">{favoriteCities.length} مدن محفوظة</div>
        <Button variant="secondary" size="sm" onClick={() => setShowAdd((v) => !v)} aria-expanded={showAdd} aria-controls="pt-add-city-panel">
          <Plus size={13} aria-hidden="true" /> إضافة مدينة
        </Button>
      </div>

      <Expand open={showAdd}>
        <div id="pt-add-city-panel" className="rounded-2xl border border-(--stroke) bg-(--card) p-4 stack-y-3">
          <div className="text-sm font-semibold">إضافة مدينة جديدة</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-xs opacity-50 mb-1">اسم المدينة</div>
              <input value={cityInput} onChange={(e) => setCityInput(e.target.value)} placeholder="Cairo"
                aria-label="اسم المدينة"
                className="w-full rounded-xl border border-(--stroke) bg-(--card) px-3 py-2 text-sm outline-hidden focus:border-accent-50" />
            </div>
            <div>
              <div className="text-xs opacity-50 mb-1">الدولة</div>
              <input value={countryInput} onChange={(e) => setCountryInput(e.target.value)} placeholder="Egypt"
                aria-label="الدولة"
                className="w-full rounded-xl border border-(--stroke) bg-(--card) px-3 py-2 text-sm outline-hidden focus:border-accent-50" />
            </div>
          </div>
          <div>
            <div className="text-xs opacity-50 mb-1">الاسم المعروض (اختياري)</div>
            <input value={labelInput} onChange={(e) => setLabelInput(e.target.value)} placeholder="القاهرة"
              aria-label="الاسم المعروض"
              className="w-full rounded-xl border border-(--stroke) bg-(--card) px-3 py-2 text-sm outline-hidden focus:border-accent-50" />
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={handleAdd}>حفظ</Button>
            <Button variant="outline" size="sm" onClick={() => setShowAdd(false)}>إلغاء</Button>
          </div>
          <div>
            <div className="text-xs opacity-40 mb-2">اختيار سريع</div>
            <div className="flex flex-wrap gap-1.5">
              {POPULAR_CITIES.map((c) => (
                <button type="button" key={c.city}
                  onClick={() => { addFavoriteCity({ id: `${c.city}:${c.country}`, city: c.city, country: c.country, label: c.label }); toast.success(`تمت إضافة ${c.label}`); }}
                  disabled={favoriteCities.some((f) => f.city === c.city && f.country === c.country)}
                  className="text-xs rounded-full border border-(--stroke) bg-(--card) px-2.5 py-1 hover:bg-(--card-2) disabled:opacity-30 disabled:cursor-not-allowed">
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Expand>

      {favoriteCities.length === 0 && !showAdd && (
        <div className="text-sm opacity-50 text-center py-8">أضف مدناً لمقارنة مواقيت الصلاة</div>
      )}

      <div className="stack-y-3">
        {favoriteCities.map((c) => (
          <CityRow key={c.id} city={c.city} country={c.country} label={c.label} dayKey={dayKey} onRemove={() => removeFavoriteCity(c.id)} />
        ))}
      </div>
    </div>
  );
}

// ─── StatsTab (4C) ───────────────────────────────────────────────────────────

function StatsTab() {
  const prayerLog = useNoorStore((s) => s.prayerLog);
  const today = getLocalDateKey();

  const days30 = React.useMemo(() => Array.from({ length: 30 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (29 - i));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }), []);

  const days35 = React.useMemo(() => Array.from({ length: 35 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (34 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { key, day: d.getDate(), done: PRIMARY_PRAYERS.filter((p) => prayerLog[key]?.[p]).length };
  }), [prayerLog]);

  const prayerStats = React.useMemo(() => PRIMARY_PRAYERS.map((prayer) => {
    const done = days30.filter((day) => prayerLog[day]?.[prayer]).length;
    return { prayer, done, pct: Math.round((done / 30) * 100) };
  }), [prayerLog, days30]);

  const streaks = React.useMemo(() => PRIMARY_PRAYERS.map((prayer) => {
    const allDays = Object.keys(prayerLog).sort();
    let maxStreak = 0, curStreak = 0;
    for (let i = 0; i < allDays.length; i++) {
      if (prayerLog[allDays[i]]?.[prayer]) {
        if (i === 0) { curStreak = 1; }
        else {
          const prev = new Date(allDays[i - 1]!).getTime();
          const curr = new Date(allDays[i]!).getTime();
          curStreak = Math.round((curr - prev) / 86400000) === 1 ? curStreak + 1 : 1;
        }
        maxStreak = Math.max(maxStreak, curStreak);
      } else { curStreak = 0; }
    }
    return { prayer, maxStreak };
  }), [prayerLog]);

  return (
    <div className="stack-y-5">
      {/* Calendar heatmap */}
      <div>
        <div className="text-xs font-semibold opacity-60 mb-3 uppercase tracking-wide">آخر ٣٥ يوم</div>
        <div className="grid grid-cols-7 gap-1">
          {days35.map((d) => (
            <div key={d.key} data-prayed={d.done} className="aspect-square rounded-lg relative overflow-hidden flex items-center justify-center"
              style={{ outline: d.key === today ? "2px solid var(--stroke)" : "none" }}
              title={`${d.done}/5 صلوات`}>
              <div className="absolute inset-0" style={{ backgroundColor: "var(--accent)", opacity: d.done === 0 ? 0.06 : 0.12 + d.done * 0.17 }} />
              <span className="relative z-10 text-[10px] font-medium" style={{ opacity: d.done === 0 ? 0.3 : 0.75 }}>{d.day}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-end gap-2 mt-2 text-[9px] opacity-40">
          <div data-prayed-key={0} className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: "var(--accent)", opacity: 0.1 }} /> <span>٠</span>
          <div data-prayed-key={2} className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: "var(--accent)", opacity: 0.45 }} /> <span>٢</span>
          <div data-prayed-key={4} className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: "var(--accent)", opacity: 0.79 }} /> <span>٤</span>
          <div data-prayed-key={5} className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: "var(--accent)", opacity: 1 }} /> <span>٥</span>
        </div>
      </div>

      {/* Per-prayer % */}
      <div>
        <div className="text-xs font-semibold opacity-60 mb-3 uppercase tracking-wide">نسبة الأداء (٣٠ يوم)</div>
        <div className="stack-y-2.5">
          {prayerStats.map(({ prayer, done, pct }) => (
            <div key={prayer} className="flex items-center gap-3">
              <div className="w-14 text-sm shrink-0">{PRAYER_LABELS[prayer]}</div>
              <div
                className="flex-1 h-2 rounded-full bg-(--card) overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pct)}
                aria-label={`${PRAYER_LABELS[prayer]}: ${done} من ٣٠ يوم (${Math.round(pct)}%)`}
              >
                <div className="h-full rounded-full transition-all duration-(--dur-slow)" style={{ width: `${pct}%`, backgroundColor: "var(--accent)" }} />
              </div>
              <div className="w-8 text-right text-xs font-semibold tabular-nums" style={{ color: "var(--accent)" }}>{toArabicIndic(pct)}٪</div>
              <div className="w-9 text-right text-[10px] opacity-40 tabular-nums">{toArabicIndic(done)}/٣٠</div>
            </div>
          ))}
        </div>
      </div>

      {/* Longest streaks */}
      <div>
        <div className="text-xs font-semibold opacity-60 mb-3 uppercase tracking-wide">أطول سلسلة مواظبة</div>
        <div className="overflow-x-auto -mx-1 px-1">
          <div className="grid grid-cols-5 gap-2" style={{ minWidth: "13.75rem" }}>
            {streaks.map(({ prayer, maxStreak }) => (
              <div key={prayer} className="rounded-2xl border border-(--stroke) bg-(--card) p-3 text-center">
                <div className="text-[11px] opacity-60 mb-1">{PRAYER_LABELS[prayer]}</div>
                <div className="text-2xl font-bold" style={{ color: "var(--accent)" }}>{toArabicIndic(maxStreak)}</div>
                <div className="text-[9px] opacity-40 mt-0.5">يوم</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── DayArcTab (4D) ───────────────────────────────────────────────────────────

function DayArcTab({ timings }: { timings: Record<string, string> }) {
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const fajrMins    = parseClockToMinutes(cleanTime(timings["Fajr"]    ?? "")) ?? 300;
  const sunriseMins = parseClockToMinutes(cleanTime(timings["Sunrise"] ?? "")) ?? 360;
  const dhuhrMins   = parseClockToMinutes(cleanTime(timings["Dhuhr"]   ?? "")) ?? 720;
  const asrMins     = parseClockToMinutes(cleanTime(timings["Asr"]     ?? "")) ?? 900;
  const maghribMins = parseClockToMinutes(cleanTime(timings["Maghrib"] ?? "")) ?? 1140;
  const ishaMins    = parseClockToMinutes(cleanTime(timings["Isha"]    ?? "")) ?? 1200;

  const W = 360, H = 200, arcBase = H - 35, arcPeak = 28, PAD = 20;
  const rangeStart = Math.max(0, fajrMins - 40);
  const rangeEnd   = Math.min(1440, ishaMins + 40);
  const range      = rangeEnd - rangeStart;
  const toX        = (m: number) => PAD + ((m - rangeStart) / range) * (W - 2 * PAD);

  const P0x = toX(sunriseMins), P1x = toX(dhuhrMins), P2x = toX(maghribMins);
  const pathD = `M ${P0x} ${arcBase} Q ${P1x} ${arcPeak} ${P2x} ${arcBase}`;

  const getArcY = (x: number): number => {
    const a = P0x - 2 * P1x + P2x;
    const b = 2 * P1x - 2 * P0x;
    const c = P0x - x;
    if (Math.abs(a) < 0.001) {
      const t = Math.max(0, Math.min(1, -c / b));
      return (1 - t) ** 2 * arcBase + 2 * (1 - t) * t * arcPeak + t ** 2 * arcBase;
    }
    const disc = b * b - 4 * a * c;
    if (disc < 0) return arcBase;
    const t = Math.max(0, Math.min(1, (-b - Math.sqrt(disc)) / (2 * a)));
    return (1 - t) ** 2 * arcBase + 2 * (1 - t) * t * arcPeak + t ** 2 * arcBase;
  };

  const prayers = [
    { id: "Fajr",    mins: fajrMins,    label: PRAYER_LABELS["Fajr"] },
    { id: "Dhuhr",   mins: dhuhrMins,   label: PRAYER_LABELS["Dhuhr"] },
    { id: "Asr",     mins: asrMins,     label: PRAYER_LABELS["Asr"] },
    { id: "Maghrib", mins: maghribMins, label: PRAYER_LABELS["Maghrib"] },
    { id: "Isha",    mins: ishaMins,    label: PRAYER_LABELS["Isha"] },
  ] as const;

  const prayerPoints = prayers.map((p) => {
    const x = Math.max(PAD + 2, Math.min(W - PAD - 2, toX(p.mins)));
    const onArc = p.mins >= sunriseMins && p.mins <= maghribMins;
    return { ...p, x, y: onArc ? getArcY(x) : arcBase, onArc, isPast: nowMins > p.mins, time: cleanTime(timings[p.id] ?? "") };
  });

  const curX   = Math.max(PAD, Math.min(W - PAD, toX(nowMins)));
  const curOnArc = nowMins >= sunriseMins && nowMins <= maghribMins;
  const curY   = curOnArc ? getArcY(curX) : arcBase;
  const showCursor = nowMins >= rangeStart && nowMins <= rangeEnd;

  return (
    <div className="stack-y-4">
      <div className="text-xs font-semibold opacity-60 uppercase tracking-wide">قوس اليوم الشمسي</div>
      <div data-dark-picture="" className="rounded-2xl overflow-hidden border border-(--stroke)" style={{ background: "linear-gradient(160deg, #0d1a2e, #1a0a2e)" }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 180 }} aria-hidden="true">
          <defs>
            <linearGradient id="arcGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ff7b35" stopOpacity="0.8" />
              <stop offset="50%" stopColor="#ffe040" stopOpacity="1" />
              <stop offset="100%" stopColor="#ff5e50" stopOpacity="0.8" />
            </linearGradient>
          </defs>
          {/* Night overlays */}
          <rect x="0" y="0" width={toX(sunriseMins)} height={H} fill="rgba(0,0,60,0.35)" />
          <rect x={toX(maghribMins)} y="0" width={W - toX(maghribMins)} height={H} fill="rgba(0,0,60,0.35)" />
          {/* Ground */}
          <line x1={PAD} y1={arcBase} x2={W - PAD} y2={arcBase} stroke="var(--stroke)" strokeWidth="1.5" />
          {/* Arc glow */}
          <path d={pathD} fill="none" stroke="rgba(255,200,50,0.2)" strokeWidth="14" />
          {/* Arc line */}
          <path d={pathD} fill="none" stroke="url(#arcGrad)" strokeWidth="2.5" />
          {/* Sunrise / Sunset ticks */}
          {[{ x: toX(sunriseMins), label: "شروق" }, { x: toX(maghribMins), label: "غروب" }].map((m) => (
            <g key={m.label}>
              <line x1={m.x} y1={arcBase - 8} x2={m.x} y2={arcBase + 3} stroke="rgba(255,200,80,0.5)" strokeWidth="1.5" />
              <text x={m.x} y={arcBase + 14} textAnchor="middle" fill="rgba(255,200,80,0.55)" fontSize="7.5">{m.label}</text>
            </g>
          ))}
          {/* Prayer markers */}
          {prayerPoints.map((p) => (
            <g key={p.id}>
              {!p.onArc && <line x1={p.x} y1={p.y - 2} x2={p.x} y2={arcBase - 1} stroke="var(--stroke)" strokeWidth="1" strokeDasharray="2,2" />}
              <circle cx={p.x} cy={p.y} r="5" fill={p.isPast ? "var(--card-2)" : "var(--accent)"} />
              <circle cx={p.x} cy={p.y} r="8.5" fill="none" stroke={p.isPast ? "var(--stroke)" : "var(--accent)"} strokeWidth="1" strokeOpacity="0.5" />
              <text x={p.x} y={p.y - 13} textAnchor="middle" fill={p.isPast ? "var(--muted-2)" : "var(--muted)"} fontSize="7.5" fontWeight="600">{p.label}</text>
              <text x={p.x} y={arcBase + (p.onArc ? 0 : 20)} textAnchor="middle" fill="var(--muted-2)" fontSize="6.5" dy={p.onArc ? 20 : 0}>{format12h(p.time)}</text>
            </g>
          ))}
          {/* Current time cursor */}
          {showCursor && (
            <g>
              <line x1={curX} y1={curY + 8} x2={curX} y2={arcBase} stroke="rgba(255,230,80,0.25)" strokeWidth="1" strokeDasharray="2,3" />
              <circle cx={curX} cy={curY} r="9" fill="rgba(255,220,50,0.85)" />
              <circle cx={curX} cy={curY} r="4.5" fill="rgba(255,245,130,1)" />
            </g>
          )}
        </svg>
      </div>
      <div className="overflow-x-auto -mx-1 px-1">
        <div className="grid grid-cols-5 gap-1.5" style={{ minWidth: "15rem" }}>
          {prayerPoints.map((p) => (
            <div key={p.id} className="rounded-xl border px-2 py-2 text-center" style={{ backgroundColor: p.isPast ? "var(--card)" : "var(--card)", borderColor: p.isPast ? "var(--stroke)" : "var(--stroke)" }}>
              <div data-quiet="" className="font-medium text-[11px]" style={{ opacity: p.isPast ? 0.35 : 1 }}>{p.label}</div>
              <div data-quiet="" className="text-[10px] tabular-nums mt-0.5" style={{ opacity: 0.45 }}>{format12h(p.time)}</div>
              {p.isPast && <div data-quiet="" className="text-[9px] mt-0.5 opacity-30">مضى</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── PrayerTimesPage ──────────────────────────────────────────────────────────

type PendingLocationRefresh = {
  identity: string;
  successMessage: string;
  errorMessage: string;
};

export function PrayerTimesPage() {
  // The five prayers alone, or every moment of the day between them (remembered).
  const [dayView, setDayViewState] = React.useState<"prayers" | "all">(() => {
    try {
      return localStorage.getItem("athar_prayer_day_view") === "prayers" ? "prayers" : "all";
    } catch {
      return "all";
    }
  });
  const setDayView = (v: "prayers" | "all") => {
    setDayViewState(v);
    try {
      localStorage.setItem("athar_prayer_day_view", v);
    } catch {
      // Not remembered; fine.
    }
  };

  const navigate       = useNavigate();
  const prayerTimes    = usePrayerTimes();
  const reminders      = useNoorStore((s) => s.reminders);
  const [now, setNow]  = React.useState(() => new Date());
  const [manualRefreshing, setManualRefreshing] = React.useState(false);
  const [locating, setLocating] = React.useState(false);
  const [pendingLocationRefresh, setPendingLocationRefresh] = React.useState<PendingLocationRefresh | null>(null);
  const [activeTab,    setActiveTab]    = React.useState<TabKey>("today");
  const [showSettings, setShowSettings] = React.useState(false);
  const [isOnline, setIsOnline] = React.useState(() => navigator.onLine);
  React.useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  const prayerLocationIdentity = getPrayerLocationIdentity(readCachedPrayerCoordinates());
  const hasSavedPrayerLocation = readCachedPrayerCoordinates() !== null;

  React.useEffect(() => {
    if (!pendingLocationRefresh || pendingLocationRefresh.identity !== prayerLocationIdentity || prayerTimes.isFetching) return;

    const timings = prayerTimes.data?.data?.timings;
    if (!timings) {
      if (prayerTimes.error) {
        toast.error(pendingLocationRefresh.errorMessage);
        setPendingLocationRefresh(null);
        setLocating(false);
      }
      return;
    }

    let cancelled = false;
    void syncReminders(reminders, {
      Fajr: timings.Fajr,
      Dhuhr: timings.Dhuhr,
      Asr: timings.Asr,
      Maghrib: timings.Maghrib,
      Isha: timings.Isha,
    }, undefined, prayerTimes.tomorrow?.data?.timings).then(() => {
      if (cancelled) return;
      toast.success(pendingLocationRefresh.successMessage);
      setPendingLocationRefresh(null);
      setLocating(false);
    }).catch(() => {
      if (cancelled) return;
      toast.error(pendingLocationRefresh.errorMessage);
      setPendingLocationRefresh(null);
      setLocating(false);
    });

    return () => { cancelled = true; };
  }, [pendingLocationRefresh, prayerLocationIdentity, prayerTimes.data, prayerTimes.error, prayerTimes.isFetching, prayerTimes.tomorrow?.data?.timings, reminders]);

  async function refreshPrayerTimes() {
    setManualRefreshing(true);
    try {
      const result = await prayerTimes.refetch();
      if (result.error || !result.data?.data?.timings) throw result.error ?? new Error("refresh failed");
      const rt = result.data.data.timings;
      await syncReminders(
        reminders,
        { Fajr: rt.Fajr, Dhuhr: rt.Dhuhr, Asr: rt.Asr, Maghrib: rt.Maghrib, Isha: rt.Isha },
        undefined,
        prayerTimes.tomorrow?.data?.timings,
      );
      toast.success("تم تحديث مواقيت الصلاة");
    } catch { toast.error("تعذر تحديث المواقيت الآن"); }
    finally { setManualRefreshing(false); }
  }

  async function handleUseCurrentLocation() {
    setLocating(true);
    let waitingForLocationTimes = false;
    try {
      if (!(await requestPrayerLocation())) {
        toast.error("تعذر الوصول للموقع. تحقّق من إذن الموقع وحاول مرة أخرى.");
        return;
      }
      waitingForLocationTimes = true;
      setPendingLocationRefresh({
        identity: getPrayerLocationIdentity(readCachedPrayerCoordinates()),
        successMessage: "تم تحديث المواقيت حسب موقعك",
        errorMessage: "تعذر تحديث المواقيت ومزامنة التذكيرات الآن",
      });
    } catch {
      toast.error("تعذر تحديث المواقيت الآن");
    } finally {
      if (!waitingForLocationTimes) setLocating(false);
    }
  }

  function handleStopUsingCurrentLocation() {
    if (!clearCachedPrayerCoordinates()) {
      toast.error("تعذر إيقاف استخدام الموقع المحفوظ");
      return;
    }
    setLocating(true);
    setPendingLocationRefresh({
      identity: getPrayerLocationIdentity(null),
      successMessage: "تم إيقاف استخدام الموقع والعودة إلى القاهرة",
      errorMessage: "تم إيقاف استخدام الموقع، لكن تعذر تحديث المواقيت والتذكيرات",
    });
  }

  // De2: Pull-to-refresh
  const { isPulling, isRefreshing } = usePullToRefresh({
    onRefresh: refreshPrayerTimes,
    enabled: true,
  });

  React.useEffect(() => {
    const id = globalThis.setInterval(() => setNow(new Date()), 30_000);
    return () => globalThis.clearInterval(id);
  }, []);

  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const data     = prayerTimes.data;
  const timings  = data?.data?.timings;
  const date     = data?.data?.date;
  const schedule = React.useMemo(() => (timings ? buildPrayerSchedule(timings, now) : null), [now, timings]);

  const iqamaOffsets = reminders.iqamaOffsets ?? { Fajr: 20, Dhuhr: 15, Asr: 15, Maghrib: 10, Isha: 15 };

  if (prayerTimes.isLoading) return (
    <div className="p-4 md:p-5 stack-y-4 page-enter" role="status" aria-label="جارٍ التحميل…">
      <span className="sr-only">جارٍ التحميل…</span>
      <PrayerTimesPageSkeleton />
    </div>
  );

  if (prayerTimes.error || !data || !timings || !date || !schedule) {
    return (
      <div className="p-4">
        <Card className="p-5 text-sm">
          <div className="opacity-70">تعذر تحميل صفحة مواقيت الصلاة حاليًا.</div>
          <Button className="mt-4" variant="secondary" onClick={() => void refreshPrayerTimes()} disabled={manualRefreshing || prayerTimes.isFetching}>
            <RefreshCw size={15} aria-hidden="true" className={manualRefreshing || prayerTimes.isFetching ? "animate-spin" : ""} />
            تحديث المواقيت
          </Button>
        </Card>
      </div>
    );
  }

  const TABS: { key: TabKey; label: string; icon: React.ElementType }[] = [
    { key: "today",   label: "اليوم",      icon: Clock3 },
    { key: "weekly",  label: "الأسبوع",       icon: CalendarDays },
    { key: "monthly", label: "الشهر",         icon: CalendarDays },
    { key: "track",   label: "سجلّ صلاتي",    icon: Check },
    { key: "stats",   label: "إحصاءاتي",      icon: BarChart2 },
    { key: "arc",     label: "مسار الشمس",    icon: Sunrise },
    { key: "hijri",   label: "التقويم الهجري", icon: MoonStar },
    { key: "cities",  label: "مدن العالم",    icon: Globe },
  ];

  return (
    <div className="p-4 md:p-5 stack-y-4 page-enter">
      <PTRIndicator isPulling={isPulling} isRefreshing={isRefreshing} />
      {(isRefreshing || manualRefreshing) && (
        <div className="animate-pulse" role="status" aria-label="جارٍ التحميل…" aria-busy="true">
          <span className="sr-only">جارٍ التحميل…</span>
          <PrayerTimesPageSkeleton />
        </div>
      )}
      {!isRefreshing && !manualRefreshing && <>
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-xl font-bold">مواقيت الصلاة</h1>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" aria-label="مشاركة المواقيت" onClick={async () => {
            if (!timings) return;
            const lines = PRIMARY_PRAYERS.map((p) => `${PRAYER_LABELS[p]}: ${cleanTime(timings[p] ?? "")}`);
            const text = `مواقيت الصلاة اليوم:\n${lines.join("\n")}`;
            await shareOrCopy(text);
          }}>
            <Share2 size={15} aria-hidden="true" />
            <span className="hidden sm:inline">مشاركة</span>
          </Button>
          <Button variant="secondary" size="sm" aria-label="إعدادات المواقيت" onClick={() => setShowSettings(true)}>
            <Settings2 size={15} aria-hidden="true" />
            <span className="hidden sm:inline">إعدادات</span>
          </Button>
          <Button variant="secondary" size="sm" aria-label="تحديث المواقيت" onClick={() => void refreshPrayerTimes()} disabled={manualRefreshing || prayerTimes.isFetching}>
            <RefreshCw size={15} aria-hidden="true" className={manualRefreshing || prayerTimes.isFetching ? "animate-spin" : ""} />
          </Button>
          <Button variant="outline" size="sm" aria-label="رجوع" onClick={() => navigate(-1)}>
            <ArrowRight size={15} aria-hidden="true" />
            رجوع
          </Button>
        </div>
      </div>

      {/* Quick feature cards — Qibla & Nearby Mosques */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate("/qibla")}
          className="flex flex-wrap items-center gap-3 px-4 py-3.5 rounded-2xl border border-(--stroke) bg-(--card) hover:bg-(--card-2) transition glass press-effect text-right w-full"
          aria-label="فتح بوصلة القبلة"
        >
          <div className="w-10 h-10 rounded-xl bg-accent-10 border border-accent-20 flex items-center justify-center shrink-0">
            <Compass size={20} className="text-(--accent)" aria-hidden="true" />
          </div>
          {/* Under the icon when the tile is narrow (big text, a small screen), not a word a line beside it. */}
          <div className="min-w-0 flex-[1_1_calc(7*var(--zrem))]">
            <div className="text-sm font-semibold">القبلة</div>
            <div className="text-[11px] opacity-55 mt-0.5">اتجاه مكة المكرمة</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => navigate("/mosques")}
          className="flex flex-wrap items-center gap-3 px-4 py-3.5 rounded-2xl border border-(--stroke) bg-(--card) hover:bg-(--card-2) transition glass press-effect text-right w-full"
          aria-label="البحث عن مساجد قريبة"
        >
          <div className="w-10 h-10 rounded-xl bg-accent-10 border border-accent-20 flex items-center justify-center shrink-0">
            <MapPin size={20} className="text-(--accent)" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-[1_1_calc(7*var(--zrem))]">
            <div className="text-sm font-semibold">المساجد القريبة</div>
            <div className="text-[11px] opacity-55 mt-0.5">ابحث عن مسجد حولك</div>
          </div>
        </button>
      </div>

      {/* Dates card */}
      <Card className="p-4 overflow-hidden relative">
        <div className="absolute inset-0 opacity-[0.07] pointer-events-none" style={{ background: "radial-gradient(circle at top right, var(--accent), transparent 55%)" }} />
        <div className="relative">
          <div className="flex items-center gap-2 flex-wrap mb-4">
            <Badge className="text-[11px]">
              {(() => {
                const ARABIC_MONTHS = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
                const d = new Date();
                return `${toArabicIndic(d.getDate())} ${ARABIC_MONTHS[d.getMonth()]} ${toArabicIndic(d.getFullYear())}`;
              })()}
            </Badge>
            <Badge className="text-[11px]">
              {(() => {
                // The API gives «09-06-1448»: day, month, year.
                const [d, m, y] = String(date.hijri.date ?? "").split("-").map((v) => Number.parseInt(v, 10));
                if (!d || !m || !y) return `${date.hijri.date} ${date.hijri.month.ar}`;
                return `${toArabicIndic(d)} ${HIJRI_MONTH_NAMES[m - 1] ?? date.hijri.month.ar} ${toArabicIndic(y)}هـ`;
              })()}
            </Badge>
            {data.__sourceLabel && <Badge className="text-[11px] opacity-60">{data.__sourceLabel}</Badge>}
            <Button variant="secondary" size="sm" onClick={() => void handleUseCurrentLocation()} disabled={locating || prayerTimes.isFetching} aria-label="استخدام موقعي لمواقيت الصلاة">
              <MapPin size={13} aria-hidden="true" />
              {locating ? "جارٍ تحديد الموقع…" : "استخدام موقعي"}
            </Button>
            {hasSavedPrayerLocation && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleStopUsingCurrentLocation}
                disabled={locating || prayerTimes.isFetching}
                aria-label="إيقاف استخدام موقعي لمواقيت الصلاة"
              >
                إيقاف استخدام موقعي
              </Button>
            )}
          </div>
          <div className="rounded-[28px] border border-(--stroke) bg-(--card) p-4 md:p-5">
            <PrayerCountdown timings={timings} />
          </div>
          <div className="mt-3">
            <CountdownSuggestion />
          </div>
          {data.__fromCache && !isOnline && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-(--stroke) bg-(--card) px-3 py-1.5 text-[11px] opacity-60">
              <TimerReset size={12} aria-hidden="true" /> يتم عرض آخر نسخة محفوظة بدون اتصال.
            </div>
          )}
        </div>
      </Card>

      {/* Tab bar */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-orientation="horizontal" aria-label="عرض مواقيت الصلاة"
          onKeyDown={(e) => {
            const tabs = Array.from(e.currentTarget.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
            const idx = tabs.findIndex(t => t === document.activeElement);
            if (idx === -1) return;
            if (e.key === 'ArrowRight') { e.preventDefault(); const n=(idx-1+tabs.length)%tabs.length; tabs[n].focus(); tabs[n].click(); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); const n=(idx+1)%tabs.length; tabs[n].focus(); tabs[n].click(); }
            else if (e.key === 'Home') { e.preventDefault(); tabs[0].focus(); tabs[0].click(); }
            else if (e.key === 'End') { e.preventDefault(); tabs[tabs.length-1].focus(); tabs[tabs.length-1].click(); }
          }}>
        {TABS.map((tab) => (
          <button type="button" key={tab.key} id={`pt-tab-${tab.key}`} role="tab" aria-controls={`pt-panel-${tab.key}`} aria-selected={activeTab === tab.key} onClick={() => setActiveTab(tab.key)}
            className={cn(
              "shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition",
              activeTab === tab.key
                ? "bg-accent-15 border border-accent-35 text-(--fg) font-medium"
                : "bg-(--card) border border-(--stroke) opacity-60 hover:opacity-80"
            )}>
            <tab.icon size={13} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <Card className="p-5">
        {/* TODAY */}
        {activeTab === "today" && (
          <div className="stack-y-2.5" role="tabpanel" id="pt-panel-today" aria-labelledby="pt-tab-today" tabIndex={0}>
            <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
              <div>
                <div className="text-sm font-semibold">تفاصيل اليوم</div>
                <div className="text-[10px] opacity-40 mt-0.5">الإقامة بعد الأذان بالدقائق المحددة</div>
              </div>
              <SegmentedControl
                size="sm"
                label="ما يُعرض"
                value={dayView}
                onChange={setDayView}
                options={[{ value: "prayers", label: "الصلوات" }, { value: "all", label: "كل الأوقات" }]}
              />
            </div>
            {schedule.detailRows.filter((row) => dayView === "all" || row.type === "prayer" || row.id === schedule.currentPhase.id).map((row) => {
              const Icon = rowIcon(row);
              const isActive = row.id === schedule.currentPhase.id
                || (schedule.currentPhase.type === "prayer" && row.prayerName === schedule.current.name);
              const isNext   = row.id === schedule.nextPhase.id
                || (schedule.nextPhase.type === "prayer" && row.prayerName === schedule.next.name);
              const offset     = row.prayerName ? (iqamaOffsets[row.prayerName] ?? 15) : null;
              const showIqama  = row.type === "prayer" && row.prayerName && offset != null;
              return (
                <div key={row.id}
                  className={cn("rounded-2xl border px-4 py-3 flex items-start justify-start gap-x-3 gap-y-1.5 flex-wrap transition", rowStyles(row, isActive, isNext))}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-(--card-2) grid place-items-center shrink-0">
                      <Icon size={18} aria-hidden="true" className="opacity-80" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="text-sm font-semibold">{row.prayerName === "Dhuhr" && new Date().getDay() === 5 ? "الجمعة" : row.label}</div>
                        {isActive && <Badge className="text-[10px] bg-accent-16 border-accent-20 text-(--accent)">الآن</Badge>}
                        {!isActive && isNext && <Badge className="text-[10px]">التالي</Badge>}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 ms-auto">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      <div className="text-right">
                        <div className="text-[10px] opacity-40 mb-0.5">{row.type === "prayer" ? "وقتها" : "الوقت"}</div>
                        <div className="text-sm font-medium tabular-nums">{row.timeLabel}</div>
                      </div>
                      {showIqama && row.prayerName && (
                        <>
                          <div className="w-px self-stretch bg-(--card-2)" />
                          <div className="text-right">
                            <div className="text-[10px] opacity-40 mb-0.5">إقامة</div>
                            <IqamaTimeInline prayerTime={timings[row.prayerName] ?? ""} offset={iqamaOffsets[row.prayerName] ?? 15} />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Night Sixths (Layl) section */}
            {schedule.nightSixths.length > 0 && (
              <div className="mt-6 pt-5 border-t border-(--stroke)">
                <div className="flex items-center gap-2 mb-3">
                  <Moon size={14} className="text-[#93c5fd]" aria-hidden="true" />
                  <span className="text-sm font-semibold">أسداس الليل</span>
                  <span className="text-[10px] opacity-40 ms-auto">من المغرب إلى الفجر</span>
                </div>
                <div className="stack-y-1">
                  {schedule.nightSixths.map((sixth, idx) => {
                    const isActive = schedule.currentSixthIndex === idx && idx < 6;
                    return (
                      <div
                        key={idx}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition",
                          isActive
                            ? "bg-[#1e2d4a] border border-[#2d4a7a]"
                            : "border border-transparent"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {sixth.isMaghrib ? (
                            <Sunset size={13} className="text-[#ffd27d] shrink-0" aria-hidden="true" />
                          ) : sixth.isFajr ? (
                            <Sunrise size={13} className="text-[#ffd27d] shrink-0" aria-hidden="true" />
                          ) : (
                            <span className="text-[11px] text-[#93c5fd] opacity-70 w-[18px] shrink-0 font-medium">{sixth.fractionLabel}</span>
                          )}
                          <span className={cn("text-xs", isActive ? "font-semibold" : "opacity-60")}>
                            {sixth.label}
                          </span>
                          {isActive && (
                            <Badge className="text-[10px] bg-[#1a3a6a] border-[#2d5a9a] text-[#93c5fd]">الآن</Badge>
                          )}
                        </div>
                        <span className={cn("text-xs tabular-nums font-medium shrink-0", isActive ? "text-[#93c5fd]" : "opacity-55")}>
                          {sixth.timeLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* WEEKLY */}
        {activeTab === "weekly" && (
          <div role="tabpanel" id="pt-panel-weekly" aria-labelledby="pt-tab-weekly" tabIndex={0}>
            <div className="text-sm font-semibold mb-4">صلوات الأسبوع الحالي</div>
            <WeeklyTab />
          </div>
        )}

        {/* MONTHLY */}
        {activeTab === "monthly" && (
          <div role="tabpanel" id="pt-panel-monthly" aria-labelledby="pt-tab-monthly" tabIndex={0}>
            <div className="text-sm font-semibold mb-4">التقويم الشهري للمواقيت</div>
            <MonthlyTab />
          </div>
        )}

        {/* TRACKING */}
        {activeTab === "track" && <div role="tabpanel" id="pt-panel-track" aria-labelledby="pt-tab-track" tabIndex={0}><TrackingTab timings={timings} /></div>}

        {/* HIJRI */}
        {activeTab === "hijri" && (
          <div role="tabpanel" id="pt-panel-hijri" aria-labelledby="pt-tab-hijri" tabIndex={0}>
            <div className="text-sm font-semibold mb-4">التقويم الهجري والمناسبات الإسلامية</div>
            <HijriCalendarTab />
          </div>
        )}

        {/* CITIES */}
        {activeTab === "cities" && (
          <div role="tabpanel" id="pt-panel-cities" aria-labelledby="pt-tab-cities" tabIndex={0}>
            <div className="text-sm font-semibold mb-4">مواقيت الصلاة في مدن أخرى</div>
            <CitiesTab />
          </div>
        )}

        {/* STATS */}
        {activeTab === "stats" && <div role="tabpanel" id="pt-panel-stats" aria-labelledby="pt-tab-stats" tabIndex={0}><StatsTab /></div>}

        {/* ARC */}
        {activeTab === "arc" && <div role="tabpanel" id="pt-panel-arc" aria-labelledby="pt-tab-arc" tabIndex={0}><DayArcTab timings={timings} /></div>}
      </Card>

      <SettingsPanel open={showSettings} onClose={() => setShowSettings(false)} />
      </>}
    </div>
  );
}
