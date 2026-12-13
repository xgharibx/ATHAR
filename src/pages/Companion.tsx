/**
 * أثر — AI companion page.
 *
 * One AI for every user. No model picker, no API keys, no settings.
 * Features wired here:
 *  - Live-journey greeting + one primary "next step" CTA
 *  - Quick prompts, deep-linked `?ask=…`
 *  - Streaming chat with animated thinking state
 *  - In-line citation chips for Quran/hadith refs the user message can deep-link
 *  - Three suggested follow-up chips beneath every reply
 *  - Pin any reply to Favorites, share reply as image, copy
 *  - Conversation history with fuzzy search (Fuse.js — already a dep)
 *  - Persisted partial streams to IndexedDB so a closed tab doesn't lose long replies
 *  - Onboarding micro-question after the first welcome so the AI adapts fast
 */
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Sparkles, Send, History, Plus, Pencil, Check, Copy, X as XIcon,
  Search, Pin, Share2, Image as ImageIcon,
  MessageSquareQuote, Download, Star, Trash2, SlidersHorizontal, RotateCcw, SquarePen,
} from "lucide-react";
import { ReplyContent } from "@/components/companion/ReplyContent";
import { replyToPlainText } from "@/lib/companionEvidence";
import { followUpsFor } from "@/lib/companionFollowUps";
import { planReveal, prefersStillText } from "@/lib/companionReveal";
import { toast } from "react-hot-toast";
import Fuse from "fuse.js";
import { toPng } from "html-to-image";
import { getInternalAppRoute } from "@/lib/internalAppRoute";
import { askConfirm } from "@/lib/appDialogs";
import { Switch } from "@/components/ui/Switch";

import {
  buildCompanionContext,
  buildWeeklyReflectionPrompt,
  clearMemory,
  isCompanionReady,
  streamCompanionReply,
  type CompanionError,
  type CompanionMessage,
  type CompanionStage,
  type PersistedToolCall,
  type VerificationReport,
} from "@/lib/companionAI";
import {
  exportConversationText,
  groupConversationsByRecency,
  previewSnippet,
  type HistoryLayout,
} from "@/lib/companionHistoryGroup";
import {
  addPin,
  clearAllConversations,
  deleteConversation,
  getConversation,
  listConversations,
  newConversationId,
  pinConversation,
  renameConversation,
  removePin,
  saveConversation,
  savePartialStream,
  loadPartialStream,
  clearPartialStream,
  listPins,
  titleFromMessages,
  type CompanionConversation,
  type PinnedReply,
} from "@/lib/companionHistory";
import {
  LEVEL_LABEL,
  loadProfile,
  updateProfile,
  type CompanionProfile,
} from "@/lib/companionProfile";
import { useScrollRestoration } from "@/hooks/useScrollRestoration";
import { useStickToBottom } from "@/lib/useStickToBottom";
import { injectReminderStoreIds, reminderCategory } from "@/lib/companionReminderBlocks";
import { useNoorStore } from "@/store/noorStore";
import { hasCustomReminderPermission } from "@/lib/customReminderNotifications";
import {
  addCustomReminder as addCustomReminderAction,
  deleteCustomReminder as deleteCustomReminderAction,
} from "@/store/customReminderActions";
import { arNum } from "@/lib/formatNumber";
import {
  checkCompanionHealth,
  peekCompanionHealth,
  type CompanionHealthState,
} from "@/lib/companionHealth";
import { shareFileBlob, shareImageBlob, shareOrCopy } from "@/lib/shareTargets";
import { canSendCompanionAiMessage, grantCompanionAiConsent } from "@/lib/companionConsent";
import { CompanionAiConsentDialog } from "@/components/companion/CompanionAiConsentDialog";
import { writeClipboard } from "@/lib/nativeUI";

const NoorStarfield = React.lazy(() => import("@/components/background/NoorStarfield"));

/** Same moving-stars "athar theme" as the app's global background, embedded
 *  inside a slide-over panel — the same warm accent glow + starfield canvas
 *  NoorBackground paints app-wide, not a flat tinted panel. Respects the
 *  same 3D/reduced-motion prefs as NoorBackground — skips the WebGL canvas
 *  entirely rather than fighting a user's accessibility choice, but the
 *  gradient glow still shows either way so the panel never looks flat. */
function StarrySlideOverBg() {
  const enable3D = useNoorStore((s) => s.prefs.enable3D);
  const reduceMotion = useNoorStore((s) => s.prefs.reduceMotion);
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 60% at 15% 0%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 62%), " +
            "radial-gradient(120% 60% at 95% 100%, color-mix(in srgb, var(--accent-2) 20%, transparent), transparent 62%)",
        }}
      />
      {enable3D && !reduceMotion ? (
        <React.Suspense fallback={null}>
          <NoorStarfield mobile />
        </React.Suspense>
      ) : null}
    </div>
  );
}

function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "الآن";
  if (min < 60) return `قبل ${arNum(min)} د`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `قبل ${arNum(hr)} س`;
  const day = Math.floor(hr / 24);
  return `قبل ${arNum(day)} يوم`;
}

const QUICK_PROMPTS = [
  "ما الخطوة الأنسب لي الآن في يومي الإيماني؟",
  "اشرح لي فضل أذكار الصباح والمساء",
  "اقترح لي وردًا قرآنيًا يناسب وقتي",
  "كيف أحافظ على سلسلة المواظبة دون فتور؟",
  "دعاءٌ مأثورٌ يناسب حالي اليوم",
];

const MOOD_PROMPTS: Array<[string, string]> = [
  ["هل أنا بخير؟ أحسّ بقلق هذه الأيام", "مضطرب"],
  ["أحسّ بفتور عن الذكر، أنصحني", "مُفتَر"],
  ["أنا سعيد وأريد الشكر والحمد", "شاكر"],
  ["عندي ذنوب وأحتاج توبة", "تائب"],
  ["تعبان ومرهق ولا أستطيع التركيز", "مُنهَك"],
];

const FRIDAY = "خاطرة الجمعة";
const ASK_PARAM = "ask";

/* ─── Tiny status chip shown on the Companion header. Tells users whether
   AI is reachable BEFORE they type anything. Live-updates via the memo
   cache so reopens are instant. ─────────────────────────────────────── */
function CompanionStatusChip({ state, onRefresh }: {
  state: CompanionHealthState;
  onRefresh: () => void;
}) {
  if (state.status === "idle" || state.status === "checking") {
    return (
      <button
        type="button"
        onClick={onRefresh}
        className="flex items-center gap-1.5 rounded-full border border-(--stroke) bg-(--card) px-2.5 py-1 text-[10.5px] opacity-80 hover:opacity-100 transition"
        title="تحقّق من خادم الذكاء"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-(--muted) animate-pulse" />
        <span>جاري التحقّق…</span>
      </button>
    );
  }
  if (state.status === "ready") {
    return (
      <button
        type="button"
        onClick={onRefresh}
        className="flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-300 hover:opacity-100 transition"
        title={`مفعَّل، ${arNum(state.latencyMs)} مللي ثانية`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        <span>الذكاء مفعَّل</span>
      </button>
    );
  }
  // unreachable
  return (
    <button
      type="button"
      onClick={onRefresh}
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[10.5px] font-semibold text-amber-500 hover:opacity-100 transition"
      title={state.reason}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
      <span>متوقف مؤقتًا</span>
    </button>
  );
}

export function CompanionPage() {
  useScrollRestoration();
  const navigate = useNavigate();

  const [showHistory, setShowHistory] = React.useState(false);
  const [showPins, setShowPins] = React.useState(false);
  const [pins, setPins] = React.useState<PinnedReply[]>(() => listPins());
  const [history, setHistory] = React.useState<CompanionConversation[]>([]);
  /* Live AI endpoint reachability — surfaces a chip on the header so users
     see "الذكاء مفعَّل" / "غير متاح" before they type anything. */
  const [aiHealth, setAiHealth] = React.useState<CompanionHealthState>(
    () => peekCompanionHealth() ?? { status: "idle" },
  );
  const refreshAiHealth = React.useCallback(() => {
    setAiHealth({ status: "checking" });
    void checkCompanionHealth(true).then(setAiHealth).catch(() => {
      setAiHealth({ status: "unreachable", at: Date.now(), reason: "client-error", latencyMs: 0 });
    });
  }, []);
  React.useEffect(() => {
    if (aiHealth.status === "idle") refreshAiHealth();
  }, [aiHealth.status, refreshAiHealth]);
  const [historyQuery, setHistoryQuery] = React.useState("");
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const currentIdRef = React.useRef<string | null>(null);
  const currentTitleRef = React.useRef<string>("");
  const createdAtRef = React.useRef<number>(Date.now());

  const [messages, setMessages] = React.useState<CompanionMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [consentDialogOpen, setConsentDialogOpen] = React.useState(false);
  const [pendingConsentMessage, setPendingConsentMessage] = React.useState<string | null>(null);
  const [streamingText, setStreamingText] = React.useState<string | null>(null);
  const [followUps, setFollowUps] = React.useState<string[]>([]);
  const [verification, setVerification] = React.useState<VerificationReport | null>(null);
  /** The step the server reports while the reader waits. */
  const [stages, setStages] = React.useState<CompanionStage[]>([]);
  /** The answer being written onto the screen right now, by its place in the conversation. */
  const [writingIndex, setWritingIndex] = React.useState<number | null>(null);
  const writingTimerRef = React.useRef<number | null>(null);
  React.useEffect(() => () => { if (writingTimerRef.current) window.clearTimeout(writingTimerRef.current); }, []);
  /** The last failed question, shown in the chat with a way to send it again. */
  const [failure, setFailure] = React.useState<{ question: string; error: CompanionError } | null>(null);
  const [showSettings, setShowSettings] = React.useState(false);
  const [partialStopped, setPartialStopped] = React.useState(false);
  const serverFollowUpsRef = React.useRef<string[]>([]);

  const [profile, setProfile] = React.useState<CompanionProfile>(() => loadProfile());
  const [showOnboarding, setShowOnboarding] = React.useState(false);

  const busyRef = React.useRef(false);
  const abortRef = React.useRef<AbortController | null>(null);
  // Follow-the-stream scrolling: sticks to the bottom only while
  // the reader is already there, and lets go the moment they scroll up.
  const { endRef, atBottom, scrollToBottom, stickToBottom } = useStickToBottom();
  /** Store references minted by dispatchCreateReminderPage during this turn's onToolCalls,
   *  in call order — spliced into the persisted `:::reminder\n{...}\n:::`
   *  blocks once the full reply text is known (see onDone below). */
  const createdReminderIdsRef = React.useRef<Array<{ id: string; enabled: boolean }>>([]);
  const ctx = React.useMemo(buildCompanionContext, []);

  // Bridge action buttons (rendered from markdown) → react-router navigation
  React.useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ route: string }>).detail;
      const safeRoute = getInternalAppRoute(detail?.route);
      if (safeRoute) navigate(safeRoute);
    };
    window.addEventListener("athar-companion-navigate", handler);
    return () => window.removeEventListener("athar-companion-navigate", handler);
  }, [navigate]);

  const greeting = React.useMemo(() => {
    const salam = "السلام عليكم";
    const name = profile.greetingName ? ` يا ${profile.greetingName}` : "";
    const weekdayName = ctx.weekdayAr.replace(/^يوم\s*/, "");
    switch (ctx.timePhase) {
      case "qiyam": return `${salam}${name} — قيام مبارك، ربي يقبل منك 🌙`;
      case "fajr-pre": return `${salam}${name} — أظنّك ساهر الليلة، ثَبِّتْك الله 🌙`;
      case "fajr": return `${salam}${name}، صباحٌ مبارك — أذكار الصباح تُفتحِك على يومٍ طيّب ☀️`;
      case "duha": return `${salam}${name}، الضحى حلو، لو تسبّح قبل أن تنشغل يكون يومك أنور 🌿`;
      case "dhuhr": return `${salam}${name} — وقتٌ مبارك، احفظ سورة قصيرة الآن وتأملها قبل المغرب 🌤️`;
      case "asr": return `${salam}${name}، بقي وقتٌ من يومك — اغتنمه بذكرٍ أو آية قبل أن يدخل المغرب 🌇`;
      case "maghrib": return `${salam}${name}، دخل المغرب — هذا وقتٌ طيب لتكمل أذكار المساء إن بقي منها شيء 🌆`;
      case "isha": return `${salam}${name}، ليلةٌ طيبة، أذكار النوم الآن قبل أن يسبقك النعاس 🌙`;
      case "late-night": return `${salam}${name} — تأخّرت الليلة، ولو «سبحان الله» ثلاثين مرة فقد جبرتها ✨`;
      default: return `${salam}${name}، ${weekdayName} مبارك ✨`;
    }
  }, [ctx.timePhase, ctx.weekdayAr, profile.greetingName]);

  const fridayCountdown = React.useMemo(() => {
    if (ctx.isFriday) return "اليوم الجمعة 🌿";
    if (ctx.daysToFriday === 1) return "غدًا الجمعة";
    if (ctx.daysToFriday === 2) return "بعد غدٍ الجمعة";
    return `الجمعة بعد ${ctx.daysToFriday} أيام`;
  }, [ctx.isFriday, ctx.daysToFriday]);

  const prayerCountdown = React.useMemo(() => {
    if (!ctx.nextPrayer || ctx.hoursToNextPrayer === null) return null;
    const h = ctx.hoursToNextPrayer;
    if (h < 1) return `${Math.max(1, Math.round(h * 60))} دقيقة حتى ${ctx.nextPrayer.nameAr}`;
    if (h < 3) return `${h.toFixed(1)} ساعة حتى ${ctx.nextPrayer.nameAr}`;
    return `${ctx.nextPrayer.nameAr} في ${ctx.nextPrayer.time}`;
  }, [ctx.nextPrayer, ctx.hoursToNextPrayer]);

  const primary = React.useMemo(() => {
    const hour = new Date().getHours();
    const morning = { icon: "☀️", label: "أذكار الصباح لم تكتمل بعد", action: "ابدأ", onClick: () => navigate("/c/morning") };
    const evening = { icon: "🌙", label: "أذكار المساء بانتظارك", action: "ابدأ", onClick: () => navigate("/c/evening") };
    if (!ctx.morningDone && hour < 12) return morning;
    if (!ctx.eveningDone && hour >= 15) return evening;
    if (ctx.ayahsReadToday < ctx.dailyGoal)
      return { icon: "📖", label: `وردك اليوم: ${ctx.ayahsReadToday} من ${ctx.dailyGoal} آية`, action: "أكمل", onClick: () => navigate("/quran") };
    if (!ctx.morningDone) return morning;
    if (!ctx.eveningDone) return evening;
    if (ctx.nextPrayer)
      return { icon: "🕌", label: `الصلاة القادمة: ${ctx.nextPrayer.nameAr} في ${ctx.nextPrayer.time}`, action: "المواقيت", onClick: () => navigate("/prayer-times") };
    return {
      icon: "📿",
      label: ctx.tasbeehToday > 0 ? `سبَّحت اليوم ${ctx.tasbeehToday} مرة — أكمل` : "افتتح وقتك بالتسبيح",
      action: "السبحة",
      onClick: () => navigate("/sebha"),
    };
  }, [ctx, navigate]);

  const refreshHistory = React.useCallback(async () => {
    setHistory(await listConversations());
  }, []);

  React.useEffect(() => { void refreshHistory(); }, [refreshHistory]);

  // Show onboarding if the user has never told the AI anything about themselves
  React.useEffect(() => {
    if (!profile.onboarded) setShowOnboarding(true);
  }, [profile.onboarded]);

  // Load deep-link question (?ask=…) on mount
  const [searchParams, setSearchParams] = useSearchParams();
  const askHandled = React.useRef(false);
  React.useEffect(() => {
    const ask = searchParams.get(ASK_PARAM);
    if (!ask || askHandled.current) return;
    askHandled.current = true;
    setSearchParams({}, { replace: true });
    if (isCompanionReady()) void send(ask);
    else setInput(ask);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Restore partial stream from a previous session if any
  React.useEffect(() => {
    // An answer cut off when the app closed is kept as it stood, marked as
    // incomplete; nothing is still coming for it.
    const partial = loadPartialStream();
    if (partial && partial.text) {
      setMessages([...partial.messages, { role: "assistant", content: partial.text }]);
      setPartialStopped(true);
      clearPartialStream();
    }
  }, []);

  // A new turn: a question the user just sent always jumps to the bottom
  // (they expect to see it land); a finished assistant reply only follows if
  // the reader hadn't scrolled away to re-read something.
  React.useEffect(() => {
    const last = messages[messages.length - 1];
    if (last?.role === "user") scrollToBottom("smooth");
    // An answer being written is followed line by line instead (useFollowWriting).
    else if (writingIndex === null) stickToBottom("smooth");
  }, [messages.length, messages, scrollToBottom, stickToBottom, writingIndex]);

  // Streaming tokens: follow the growing reply only while at the bottom, with
  // an instant ("auto") scroll — a queued "smooth" animation per token can't
  // keep up with itself and visibly lags behind.
  React.useEffect(() => {
    if (streamingText) stickToBottom("auto");
  }, [streamingText, stickToBottom]);

  // Focused-chat mode: on this route the composer owns the bottom of the
  // screen, so the global floating tab-bar + FABs are hidden to
  // stop the old "two stacked bars fighting over the bottom" clutter. The top
  // bar's menu still provides navigation away.
  React.useEffect(() => {
    document.body.classList.add("companion-focus");
    return () => document.body.classList.remove("companion-focus");
  }, []);

  // Save full conversation on every change
  React.useEffect(() => {
    if (messages.length === 0) return;
    if (!currentIdRef.current) {
      currentIdRef.current = newConversationId();
      createdAtRef.current = Date.now();
    }
    if (!currentTitleRef.current) currentTitleRef.current = titleFromMessages(messages);
    void saveConversation({
      id: currentIdRef.current,
      title: currentTitleRef.current,
      messages,
      createdAt: createdAtRef.current,
      updatedAt: Date.now(),
    }).then(refreshHistory);
  }, [messages, refreshHistory]);


  const send = React.useCallback(async (text: string, consentApproved = false, base?: CompanionMessage[]) => {
    const trimmed = text.trim();
    if (!trimmed || busyRef.current) return;
    if (!isCompanionReady()) {
      toast("جاري تهيئة الرفيق…", { icon: "✨" });
      return;
    }
    if (!canSendCompanionAiMessage(consentApproved, () => {
      setInput(trimmed);
      setPendingConsentMessage(trimmed);
      setConsentDialogOpen(true);
    })) return;
    busyRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    const history: CompanionMessage[] = [...(base ?? messages), { role: "user", content: trimmed }];
    // Ensure the conversation id exists synchronously (not only via the
    // debounced "save full conversation" effect below) so the very first
    // streamed chunk can already be checkpointed for partial-stream recovery.
    if (!currentIdRef.current) {
      currentIdRef.current = newConversationId();
      createdAtRef.current = Date.now();
    }
    createdReminderIdsRef.current = [];
    setMessages(history);
    setInput("");
    setStreamingText("");
    setFollowUps([]);
    setVerification(null);
    setStages([]);
    setFailure(null);
    serverFollowUpsRef.current = [];

    let acc = "";
    let done = false;
    try {
      await streamCompanionReply(
        history,
        {
          onText: (chunk) => {
            acc += chunk;
            setStreamingText(acc);
            // Use this turn's local `history` (includes the user's just-sent
            // message), not the component's `messages` state — a callback
            // captured before this render's setMessages(history) takes effect
            // would still see the pre-turn value, so a restored partial
            // stream would silently drop the question that prompted it.
            if (currentIdRef.current) savePartialStream(currentIdRef.current, history, acc);
          },
          onDone: (fullText, report) => {
            done = true;
            const withIds = injectReminderStoreIds(fullText, createdReminderIdsRef.current);
            // The new answer takes the place right after this turn's question,
            // and is written onto the screen unless the reader wants less motion.
            if (!prefersStillText()) {
              if (writingTimerRef.current) window.clearTimeout(writingTimerRef.current);
              setWritingIndex(history.length);
              writingTimerRef.current = window.setTimeout(() => setWritingIndex(null), planReveal(withIds).totalMs);
            }
            setMessages((m) => [...m, { role: "assistant", content: withIds }]);
            setVerification(report);
            setStreamingText(null);
            setStages([]);
            clearPartialStream();
            setFollowUps(followUpsFor(serverFollowUpsRef.current, trimmed));
          },
          onStage: (next) => setStages((cur) => (cur.includes(next) ? cur : [...cur, next])),
          onFollowUps: (items) => { serverFollowUpsRef.current = items; },
          onError: (err) => {
            // The failure stays in the chat, under the question, with a way
            // to send it again; the header chip shows the service is down.
            if (err.kind !== "abort") setFailure({ question: trimmed, error: err });
            if (err.kind === "offline" || err.kind === "no-proxy" || err.kind === "server" || err.kind === "unavailable") {
              setAiHealth({ status: "unreachable", at: Date.now(), reason: err.detail ?? err.kind, latencyMs: 0 });
            }
            if (acc.trim()) {
              setMessages((m) => [...m, { role: "assistant", content: acc }]);
              setPartialStopped(true);
            }
            setStreamingText(null);
            setStages([]);
            clearPartialStream();
          },
          onToolCalls: async (calls: PersistedToolCall[]) => {
            const notificationsAllowed = await hasCustomReminderPermission();
            for (const c of calls) {
              if (c.name !== "create_reminder") continue;
              const repeatRaw = typeof c.input.repeat === "string" ? c.input.repeat : "once";
              const repeat = (VALID_REPEATS_PAGE as string[]).includes(repeatRaw)
                ? (repeatRaw as ParsedReminderView["repeat"])
                : "once";
              const categoryRaw = reminderCategory(c.input.category);
              const category = (VALID_CATEGORIES_PAGE as string[]).includes(categoryRaw)
                ? (categoryRaw as ParsedReminderView["category"])
                : "custom";
              const anchorRaw = typeof c.input.anchorKey === "string" ? c.input.anchorKey : "";
              const anchorKey = (VALID_ANCHORS_PAGE as string[]).includes(anchorRaw)
                ? (anchorRaw as NonNullable<ParsedReminderView["anchorKey"]>)
                : undefined;
              let deeplink: ParsedReminderView["deeplink"] = undefined;
              if (c.input.deeplink && typeof c.input.deeplink === "object") {
                const d = c.input.deeplink as { route?: unknown; hash?: unknown };
                if (typeof d.route === "string") deeplink = { route: d.route, hash: typeof d.hash === "string" ? d.hash : undefined };
              } else if (typeof c.input.deeplink === "string" && c.input.deeplink.startsWith("/")) {
                deeplink = { route: c.input.deeplink };
              }
              const parsed: ParsedReminderView = {
                id: `tool_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                enabled: notificationsAllowed,
                category,
                title: typeof c.input.title === "string" ? c.input.title : "",
                description: typeof c.input.description === "string" ? c.input.description : undefined,
                repeat,
                atTimeOfDay: typeof c.input.atTimeOfDay === "string" ? c.input.atTimeOfDay : undefined,
                dayOfWeek: parseDayOfWeekPage(c.input.dayOfWeek),
                dayOfMonth: parseDayOfMonthPage(c.input.dayOfMonth),
                anchorKey,
                anchorOffsetMinutes: typeof c.input.anchorOffsetMinutes === "number" ? c.input.anchorOffsetMinutes : undefined,
                deeplink,
                suggestion: typeof c.input.suggestion === "string" ? c.input.suggestion : undefined,
              };
              const createdId = dispatchCreateReminderPage(parsed);
              if (createdId) createdReminderIdsRef.current.push({ id: createdId, enabled: notificationsAllowed });
            }
          },
        },
        controller.signal,
      );
    } finally {
      busyRef.current = false;
      abortRef.current = null;
      if (!done) {
        if (acc.trim()) {
          // User hit Stop — keep the partial reply so they can copy/resume.
          setMessages((m) => [...m, { role: "assistant", content: acc }]);
          setPartialStopped(true);
        }
        setStreamingText(null);
        clearPartialStream();
      }
    }
  }, [messages]);

  /** Sends the failed question again, in place of the one already shown. */
  const retryFailed = () => {
    if (!failure) return;
    const last = messages[messages.length - 1];
    const base = last?.role === "user" && last.content === failure.question ? messages.slice(0, -1) : messages;
    void send(failure.question, false, base);
  };

  const approveAiSharing = React.useCallback(() => {
    const message = pendingConsentMessage;
    if (!message) return;
    grantCompanionAiConsent();
    setConsentDialogOpen(false);
    setPendingConsentMessage(null);
    void send(message, true);
  }, [pendingConsentMessage, send]);

  const cancelAiSharing = React.useCallback(() => {
    setConsentDialogOpen(false);
    setPendingConsentMessage(null);
  }, []);


  const stop = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    busyRef.current = false;
    setStreamingText(null);
    setPartialStopped(true);
  }, []);

  const startNewChat = React.useCallback(() => {
    currentIdRef.current = null;
    currentTitleRef.current = "";
    createdAtRef.current = Date.now();
    setMessages([]);
    setVerification(null);
    setStreamingText(null);
    setInput("");
    setFollowUps([]);
    clearPartialStream();
    setShowHistory(false);
  }, []);

  const loadConversation = React.useCallback((conv: CompanionConversation) => {
    currentIdRef.current = conv.id;
    currentTitleRef.current = conv.title;
    createdAtRef.current = conv.createdAt;
    setMessages(conv.messages);
    setStreamingText(null);
    setInput("");
    setFollowUps([]);
    setShowHistory(false);
  }, []);

  const openConversation = React.useCallback((id: string) => {
    void getConversation(id).then((conv) => { if (conv) loadConversation(conv); });
  }, [loadConversation]);

  const commitRename = React.useCallback((id: string) => {
    const title = renameDraft.trim();
    setRenamingId(null);
    if (!title) return;
    if (id === currentIdRef.current) currentTitleRef.current = title;
    void renameConversation(id, title).then(refreshHistory);
  }, [renameDraft, refreshHistory]);

  const confirmDelete = React.useCallback((id: string) => {
    if (confirmDeleteId !== id) { setConfirmDeleteId(id); return; }
    setConfirmDeleteId(null);
    if (id === currentIdRef.current) startNewChat();
    void deleteConversation(id).then(refreshHistory);
  }, [confirmDeleteId, refreshHistory, startNewChat]);

  // Pin reply (stored locally only)
  const pinReply = (text: string) => {
    try {
      addPin(text);
      setPins(listPins());
      toast.success("حُفظ في الإجابات المثبَّتة");
    } catch {
      toast.error("تعذَّر الحفظ");
    }
  };

  const deletePin = (id: string) => {
    try {
      removePin(id);
      setPins(listPins());
    } catch {
      toast.error("تعذَّر الحذف");
    }
  };

  // Share reply as an image
  const shareAsImage = async (text: string) => {
    try {
      const node = document.createElement("div");
      node.style.cssText = "padding:32px;background:linear-gradient(160deg,#0f3a2e,#1f6049);color:#fff;font-family:'Noto Naskh Arabic',serif;direction:rtl;width:520px;border-radius:24px;line-height:1.9;box-shadow:0 10px 60px rgba(0,0,0,.45)";
      const plain = replyToPlainText(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");
      node.innerHTML = `<div style="font-size:22px;font-weight:700;color:#a7f3d0;margin-bottom:14px">✨ أثر</div><div style="font-size:18px;white-space:pre-wrap">${plain}</div><div style="margin-top:18px;font-size:12px;opacity:.6">athark.org</div>`;
      document.body.appendChild(node);
      const dataUrl = await toPng(node, { cacheBust: true, pixelRatio: 2 });
      document.body.removeChild(node);
      const blob = await (await fetch(dataUrl)).blob();
      await shareImageBlob(blob, { filename: `athar-${Date.now()}.png`, title: "أثر" });
    } catch {
      toast.error("تعذَّر إنشاء الصورة");
    }
  };

  const filteredHistory = React.useMemo(() => {
    if (!historyQuery.trim()) return history;
    // Normalise the query: strip diacritics + leading الـ so Arabic articles
    // don't block matches. Fuse's threshold is loosened slightly for the
    // morphology differences between common Arabic spellings.
    const normalizedQuery = historyQuery
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/^ال/, "");
    const f = new Fuse(history, { keys: ["title", "messages.content"], threshold: 0.3, ignoreLocation: true });
    return f.search(normalizedQuery || historyQuery).map((r) => r.item);
  }, [history, historyQuery]);

  const togglePinConversation = React.useCallback(async (conv: CompanionConversation) => {
    const next = !conv.pinned;
    setHistory((cur) => cur.map((c) => c.id === conv.id ? { ...c, pinned: next, pinnedAt: next ? Date.now() : undefined } : c));
    if (currentIdRef.current === conv.id) {
      setMessages((m) => m);
    }
    await pinConversation(conv.id, next);
  }, []);

  const historyLayout = React.useMemo(() => groupConversationsByRecency(filteredHistory), [filteredHistory]);

  const isBusy = streamingText !== null;

  return (
    <>
    <div className="mx-auto w-full max-w-3xl px-4 pb-36 pt-4" dir="rtl">
      {/* Header: on a narrow screen or with a big font size the buttons go under the name. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-15 border border-accent-35">
            <Sparkles className="h-5 w-5 text-(--accent)" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="flex items-center gap-2 text-lg font-bold text-(--fg)">
                أثر
              </h1>
              {aiHealth.status === "unreachable" ? <CompanionStatusChip state={aiHealth} onRefresh={refreshAiHealth} /> : null}
            </div>
          </div>
        </div>
        <div className="ms-auto flex items-center gap-2">
          {messages.length > 0 && !isBusy ? (
            <button type="button"
              onClick={startNewChat}
              aria-label="محادثة جديدة"
              className="rounded-xl border border-(--stroke) bg-(--card) p-2.5 hover:bg-(--card-2) transition">
              <SquarePen className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          <button type="button"
            onClick={() => setShowPins(true)}
            aria-label="الإجابات المثبَّتة"
            className="relative rounded-xl border border-(--stroke) bg-(--card) p-2.5 hover:bg-(--card-2) transition">
            <Pin className="h-4 w-4" aria-hidden="true" />
            {pins.length > 0 ? (
              <span className="absolute -top-1 -inset-e-1 grid h-4 min-w-4 place-items-center rounded-full bg-(--accent) px-1 text-[9px] font-bold text-black">
                {arNum(pins.length)}
              </span>
            ) : null}
          </button>
          <button type="button"
            onClick={() => setShowHistory(true)}
            aria-label="المحادثات السابقة"
            className="rounded-xl border border-(--stroke) bg-(--card) p-2.5 hover:bg-(--card-2) transition">
            <History className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button"
            onClick={() => setShowSettings(true)}
            aria-label="إعدادات أثر"
            className="rounded-xl border border-(--stroke) bg-(--card) p-2.5 hover:bg-(--card-2) transition">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <CompanionSettingsSheet
        open={showSettings}
        onClose={() => setShowSettings(false)}
        profile={profile}
        onProfileChange={(patch: Partial<CompanionProfile>) => setProfile(updateProfile(patch))}
        onEditProfile={() => { setShowSettings(false); setShowOnboarding(true); }}
        onClearMemory={() => { clearMemory(); toast("مُسحت ذاكرة الأسئلة", { icon: "🧹" }); }}
      />

      {/* History slide-over */}
      {showHistory ? (
        <div className="fixed inset-0 z-50 flex justify-start" dir="rtl">
          <button type="button" aria-label="إغلاق" onClick={() => setShowHistory(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-md" />
          <div
            className="relative flex h-full w-[92%] max-w-md flex-col shadow-2xl backdrop-blur-xl"
            style={{ backgroundColor: "color-mix(in srgb, var(--bg) 42%, transparent)" }}
          >
            <StarrySlideOverBg />
            <div className="flex items-center justify-between gap-2 border-b border-(--stroke) p-4">
              <div>
                <h2 className="text-sm font-bold">المحادثات السابقة</h2>
                <p className="text-[11px] text-(--muted-2)">
                  {history.length === 0
                    ? "تبدأ رحلتك من هنا"
                    : `${arNum(history.length)} محادثة محفوظة على جهازك`}
                </p>
              </div>
              <button type="button" onClick={() => setShowHistory(false)} aria-label="إغلاق"
                className="rounded-lg p-1.5 hover:bg-(--card-2) transition">
                <XIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="border-b border-(--stroke) p-3 stack-y-2">
              <div className="relative">
                <Search className="absolute inset-e-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" aria-hidden="true" />
                <input
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="ابحث في محادثاتك…"
                  className="form-field-readable w-full rounded-xl border border-(--stroke) bg-(--card) px-3 py-2 ps-3 pe-9 text-sm"
                  aria-label="بحث في المحادثات"
                />
              </div>
              <button type="button" onClick={startNewChat}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-(--accent) px-3 py-2.5 text-sm font-bold text-black/80 active:scale-[0.99] transition">
                <Plus className="h-4 w-4" aria-hidden="true" /> محادثة جديدة
              </button>
              {history.length > 0 ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (!(await askConfirm({ title: "مسح كل المحادثات؟", body: "لا يمكن التراجع عن هذا.", confirmLabel: "مسح", danger: true }))) return;
                    void clearAllConversations().then(() => { startNewChat(); void refreshHistory(); });
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-(--stroke) px-3 py-2 text-xs font-semibold text-(--muted) hover:bg-red-500/10 hover:text-red-500 transition"
                  aria-label="مسح كل المحادثات"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> مسح كل المحادثات
                </button>
              ) : null}
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-4">
              {filteredHistory.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accent-15 border border-accent-35 mb-3">
                    <Sparkles className="h-6 w-6 text-(--accent)" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold">
                    {historyQuery ? "لا توجد نتائج" : "لا توجد محادثات بعد"}
                  </p>
                  <p className="mt-1 text-xs text-(--muted-2)">
                    {historyQuery
                      ? "جرّب كلمة مختلفة أو افتح محادثة جديدة."
                      : "ابدأ أول محادثة مع «أثر» وستظهر هنا تلقائيًا."}
                  </p>
                </div>
              ) : (
                <HistoryGroups
                  layout={historyLayout}
                  currentId={currentIdRef.current}
                  renamingId={renamingId}
                  renameDraft={renameDraft}
                  onRenameDraftChange={setRenameDraft}
                  confirmDeleteId={confirmDeleteId}
                  query={historyQuery}
                  onOpen={openConversation}
                  onStartRename={(c) => { setRenamingId(c.id); setRenameDraft(c.title); }}
                  onCommitRename={commitRename}
                  onConfirmDelete={confirmDelete}
                  onExport={(c) => downloadConversation(c)}
                  onTogglePin={togglePinConversation}
                />
              )}
            </div>

            {/* Companion status footer — local-only data summary */}
            <div
              data-testid="athar-companion-status-footer"
              className="flex items-center justify-between gap-2 border-t border-(--stroke) bg-(--card)/60 px-4 py-2.5 text-[10.5px] text-(--muted) backdrop-blur-sm"
            >
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                <span className="font-semibold text-(--fg)">حالة الرفيق</span>
              </span>
              <span className="flex items-center gap-3 tabular-nums">
                <span>
                  <span className="opacity-60">المحادثات:</span>{" "}
                  <span data-testid="athar-status-conv-count" className="font-semibold text-(--fg)">
                    {arNum(history.length)}
                  </span>
                </span>
                <span className="opacity-30">·</span>
                <span>
                  <span className="opacity-60">المثبَّتة:</span>{" "}
                  <span data-testid="athar-status-pinned-count" className="font-semibold text-amber-300">
                    {arNum(history.filter((c) => c.pinned).length)}
                  </span>
                </span>
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Pinned replies slide-over */}
      {showPins ? (
        <div className="fixed inset-0 z-50 flex justify-start" dir="rtl">
          <button type="button" aria-label="إغلاق" onClick={() => setShowPins(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-md" />
          <div
            className="relative flex h-full w-[92%] max-w-md flex-col shadow-2xl backdrop-blur-xl"
            style={{ backgroundColor: "color-mix(in srgb, var(--bg) 42%, transparent)" }}
          >
            <StarrySlideOverBg />
            <div className="flex items-center justify-between gap-2 border-b border-(--stroke) p-4">
              <div>
                <h2 className="flex items-center gap-1.5 text-sm font-bold">
                  <Pin className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  الإجابات المثبَّتة
                </h2>
                <p className="text-[11px] text-(--muted-2)">
                  {pins.length === 0
                    ? "لم تثبّت أي إجابة بعد"
                    : `${arNum(pins.length)} إجابة محفوظة على جهازك`}
                </p>
              </div>
              <button type="button" onClick={() => setShowPins(false)} aria-label="إغلاق"
                className="rounded-lg p-1.5 hover:bg-(--card-2) transition">
                <XIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-3 stack-y-2">
              {pins.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-500/15 border border-amber-300/30 mb-3">
                    <Pin className="h-6 w-6 text-amber-300" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold">لا توجد إجابات مثبَّتة</p>
                  <p className="mt-1 text-xs text-(--muted-2)">اضغط «حفظ» تحت أي رد من «أثر» لتثبيته هنا ومراجعته لاحقًا.</p>
                </div>
              ) : (
                pins.map((p) => (
                  <PinnedReplyCard key={p.id} pin={p} onDelete={() => deletePin(p.id)} />
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Onboarding card (first run only) */}
      {showOnboarding && messages.length === 0 ? (
        <OnboardingCard
          onDone={(patch) => {
            const next = updateProfile(patch);
            setProfile(next);
            setShowOnboarding(false);
            toast.success("تعريفنا عليك ساعد الرفيق يفهمك أكثر");
          }}
          onSkip={() => {
            // Mark onboarded so we don't show the card again, but keep the
            // default profile so the AI still has a baseline to work from.
            const next = updateProfile({ onboarded: true });
            setProfile(next);
            setShowOnboarding(false);
          }}
          initial={profile}
        />
      ) : null}

      {/* Welcome hero (only when no conversation yet and not onboarding) */}
      {messages.length === 0 && streamingText === null && !showOnboarding ? (
        <div className="mt-3 stack-y-3.5">
          <div className="relative overflow-hidden rounded-2xl border border-accent-35 bg-accent-8 p-4 text-center">
            <div className="pointer-events-none absolute inset-0 -z-10 opacity-60"
              style={{ background: "radial-gradient(ellipse at top, color-mix(in srgb, var(--accent) 18%, transparent), transparent 65%)" }} />
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accent-15 border border-accent-35 animate-pulse">
              <Sparkles className="h-6 w-6 text-(--accent)" aria-hidden="true" />
            </div>
            <h2 className="mt-2 text-base font-bold text-(--fg)">
              {greeting}
            </h2>
            <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-(--muted)">
              أنا <span className="font-semibold text-(--accent)">أثر</span>، رفيقك في الطريق إلى الله.
              {ctx.streakDays > 1 ? ` سلسلتك ${arNum(ctx.streakDays)} يوم 🔥 — ` : " "}
              بمَ أُعينك اليوم؟
            </p>
            {profile.onboarded ? (
              <p className="mt-0.5 text-[10.5px] text-(--muted-2)">
                أنت {LEVEL_LABEL[profile.level]}
              </p>
            ) : null}
          </div>

          {/* Awareness strip: Friday countdown + prayer countdown + Hijri date */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-(--stroke) bg-(--card) px-2.5 py-0.5 text-[10.5px] text-(--muted)">
              🕌 {fridayCountdown}
            </span>
            {prayerCountdown ? (
              <span className="rounded-full border border-(--stroke) bg-(--card) px-2.5 py-0.5 text-[10.5px] text-(--muted)">
                ⏰ {prayerCountdown}
              </span>
            ) : null}
            {ctx.hijriDate ? (
              <span className="rounded-full border border-accent-35 bg-accent-15 px-2.5 py-0.5 text-[10.5px] text-(--accent)">
                {ctx.hijriDate}
              </span>
            ) : null}
          </div>

          {primary ? (
            <button type="button" onClick={primary.onClick}
              className="flex w-full items-center gap-2.5 rounded-xl border border-(--stroke) bg-(--card) p-2.5 text-start transition hover:border-accent-35 active:scale-[0.99]">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-15 text-base" aria-hidden="true">{primary.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] text-(--muted-2)">خطوتك التالية الآن</div>
                <div className="truncate text-[12.5px] font-semibold text-(--fg)">{primary.label}</div>
              </div>
              <span className="shrink-0 rounded-md bg-accent-15 border border-accent-35 px-2.5 py-0.5 text-[11px] font-semibold text-(--accent)">
                {primary.action}
              </span>
            </button>
          ) : null}

          {/* 7-day adherence mini-bar — gives Athar's "I see you" feel */}
          {ctx.adherenceWeek.some((d) => d.score > 0) ? (
            <div className="rounded-xl border border-(--stroke) bg-(--card) px-2.5 py-2">
              <div className="mb-1 flex items-center justify-between text-[10px] text-(--muted-2)">
                <span>أسبوعك (الأقدم → الأحدث)</span>
                <span>{ctx.streakDays} يوم متواصل</span>
              </div>
              <div className="flex items-end gap-1">
                {ctx.adherenceWeek.map((d) => {
                  const h = Math.min(24, Math.max(4, d.score * 4));
                  const isToday = d.dateISO === ctx.adherenceWeek[ctx.adherenceWeek.length - 1].dateISO;
                  return (
                    <div key={d.dateISO} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        className={[
                          "w-full rounded-md transition-all",
                          d.score > 0 ? (isToday ? "bg-(--accent)" : "bg-accent-35") : "bg-(--card-2)",
                        ].join(" ")}
                        style={{ height: `${h}px` }}
                        title={`${d.weekdayAr}: ${d.score} نشاط`}
                      />
                      <span className={["text-[8.5px]", isToday ? "text-(--accent) font-bold" : "text-(--muted-2)"].join(" ")}>
                        {d.weekdayAr.slice(0, 3)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div>
            <div className="mb-1.5 px-1 text-[10.5px] text-(--muted)">جرّب أن تسألني</div>
            <div className="flex flex-wrap gap-1.5">
              {new Date().getDay() === 5 ? (
                <button type="button"
                  onClick={() => void send(buildWeeklyReflectionPrompt())}
                  className="rounded-full border border-accent-35 bg-accent-15 px-2.5 py-1 text-[11.5px] font-semibold text-(--accent) transition hover:bg-accent-15/80">
                  ✨ {FRIDAY}
                </button>
              ) : null}
              {QUICK_PROMPTS.map((q) => (
                <button type="button" key={q}
                  onClick={() => void send(q)}
                  className="rounded-full border border-(--stroke) bg-(--card-2) px-2.5 py-1 text-[11.5px] transition hover:border-accent-35">
                  {q}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1 text-[10.5px]">
              {MOOD_PROMPTS.map(([label, mood]) => (
                <button type="button" key={mood}
                  onClick={() => void send(label)}
                  className="rounded-lg border border-(--stroke) bg-(--card) px-2 py-1.5 text-start text-(--muted-2) hover:bg-(--card-2) transition">
                  {mood === "مضطرب" ? "😟" : mood === "مُفتَر" ? "🍂" : mood === "شاكر" ? "🤲" : mood === "تائب" ? "💧" : "🌙"} {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Conversation */}
      <div className="mt-5 stack-y-3" aria-live="polite">
        {messages.map((m, i) => (
          <MessageBubble key={i} role={m.role} text={m.content} writing={i === writingIndex} onPin={() => pinReply(m.content)} onShare={() => shareAsImage(m.content)} />
        ))}
        {/* The answer arrives whole, once verified, and is then written in the
            bubble that stands here while it is prepared. */}
        {streamingText !== null ? <ThinkingIndicator stages={stages} onStop={stop} /> : null}
        {failure && !isBusy ? (
          <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5">
            <span aria-hidden="true" className="mt-0.5 text-base">⚠️</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-6 text-(--fg)">{failure.error.message}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={retryFailed}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-3 py-1.5 text-xs font-bold text-black/80 active:scale-95 transition">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> أعد المحاولة
                </button>
                <button type="button" onClick={() => setFailure(null)}
                  className="rounded-xl border border-(--stroke) px-3 py-1.5 text-xs text-(--muted) hover:text-(--fg) transition">
                  إخفاء
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {verification?.flagged && streamingText === null && writingIndex === null ? (
          <div role="status" className="ai-after flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <span aria-hidden="true" className="mt-0.5">ⓘ</span>
            <ul className="list-inside list-disc">{verification.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
          </div>
        ) : null}
        {followUps.length > 0 && !isBusy && writingIndex === null ? (
          <div className="ai-after mt-2 flex flex-wrap gap-2">
            {followUps.map((s) => (
              <button type="button" key={s}
                onClick={() => void send(s)}
                className="rounded-full border border-accent-35 bg-accent-15 px-3 py-1.5 text-xs text-(--accent) hover:bg-accent-15/80 transition">
                {s}
              </button>
            ))}
          </div>
        ) : null}
        {partialStopped && !isBusy ? (
          <div className="mt-2 flex items-center gap-2 rounded-2xl border border-white/10 bg-(--card) px-3 py-1.5 text-[11px] text-(--muted)">
            <XIcon className="h-3 w-3" aria-hidden="true" />
            <span>اكتمل جزئيًا — أوقفت الرد قبل انتهائه.</span>
            <button type="button" onClick={() => setPartialStopped(false)} className="ms-auto text-(--accent) hover:underline">إخفاء</button>
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      {/* Jump-to-latest — only within an actual conversation and when the
          reader has scrolled up, so following along is one tap away without
          the stream yanking their scroll position. */}
      {(messages.length > 0 || streamingText !== null) && !atBottom ? (
        <button type="button"
          onClick={() => scrollToBottom("smooth")}
          aria-label="انتقل لأحدث رسالة"
          className="fixed inset-x-0 z-40 mx-auto grid h-9 w-9 place-items-center rounded-full border border-(--stroke) bg-(--card-2) text-(--fg) shadow-lg backdrop-blur-xl transition active:scale-90"
          style={{ bottom: "calc(max(var(--sab), var(--kb, 0px)) + 104px)", left: 0, right: 0, width: "36px" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7" /></svg>
        </button>
      ) : null}

      {/* Composer — docks at the very bottom of the screen (the floating tab-bar
          is hidden on this route), so the chat reads as one focused surface. */}
      <div className="fixed inset-x-0 z-40" style={{ bottom: "calc(max(var(--sab), var(--kb, 0px)) + 12px)" }}>
        <div className="mx-auto w-full max-w-3xl px-4">
          <div className="flex items-end gap-1.5 rounded-2xl border border-(--stroke) bg-(--bg)/95 p-2 shadow-2xl backdrop-blur-xl">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              placeholder="اكتب سؤالك لرفيق أثر…"
              aria-label="رسالتك"
              style={{ fontSize: "max(16px, 1rem)" }}
              className="form-field-readable max-h-32 min-w-0 flex-1 resize-none rounded-xl border border-transparent bg-transparent px-3 py-2 text-base focus:outline-hidden"
            />
            {isBusy ? (
              <button type="button"
                onClick={stop}
                aria-label="إيقاف"
                className="grid h-10 w-10 place-items-center rounded-xl border border-(--stroke) bg-(--card)">
                <XIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <button type="button"
                onClick={() => void send(input)}
                disabled={!input.trim()}
                aria-label="إرسال"
                className="grid h-10 w-10 place-items-center rounded-xl bg-(--accent) text-black/80 disabled:opacity-40 active:scale-95 transition">
                <Send className="h-4 w-4 -scale-x-100" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="mt-1.5 text-center text-[10px] text-(--muted-2)">
            قد يخطئ الذكاء الاصطناعي — تحقَّق دائمًا من المصادر، واستشر أهل العلم في الفتوى.
          </p>
        </div>
      </div>
    </div>
    <CompanionAiConsentDialog
      open={consentDialogOpen}
      onApprove={approveAiSharing}
      onCancel={cancelAiSharing}
    />
    </>
  );
}

/* ─── Onboarding ─────────────────────────────────────────────────────────── */

function OnboardingCard({ onDone, onSkip, initial }: { onDone: (p: Partial<CompanionProfile>) => void; onSkip: () => void; initial: CompanionProfile }) {
  const [level, setLevel] = React.useState<CompanionProfile["level"]>(initial.level);
  const [goals, setGoals] = React.useState<string[]>(initial.goals);
  const [name, setName] = React.useState(initial.greetingName);

  const toggleGoal = (g: string) =>
    setGoals((cur) => cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]);

  return (
    <div className="mt-6 rounded-3xl border border-accent-35 bg-accent-8 p-5 stack-y-4">
      <div>
        <h3 className="text-sm font-bold">عرّفني على نفسك بجملتين</h3>
      </div>

      <div>
        <div className="text-[11px] text-(--muted) mb-1.5">اختر اسمًا مختصرًا (اختياري)</div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 20))}
          placeholder="مثلًا: أبو عبدالله"
          className="form-field-readable w-full rounded-xl border border-(--stroke) bg-(--card) px-3 py-2 text-sm"
          aria-label="اسم مختصر"
        />
      </div>

      <div>
        <div className="text-[11px] text-(--muted) mb-1.5">مستواك الآن</div>
        <div className="grid grid-cols-3 gap-2">
          {(["new", "regular", "advanced"] as const).map((l) => (
            <button type="button" key={l}
              onClick={() => setLevel(l)}
              className={[
                "rounded-xl border px-3 py-2 text-xs transition",
                level === l ? "border-accent-35 bg-accent-15 text-(--accent)" : "border-(--stroke) bg-(--card)",
              ].join(" ")}>
              {l === "new" ? "مبتدئ" : l === "regular" ? "منتظم" : "متقدّم"}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="text-[11px] text-(--muted) mb-1.5">ما الذي يهمّك هذه الفترة؟ (متعدّد)</div>
        <div className="flex flex-wrap gap-2">
          {([
            ["quran", "القرآن"], ["adhkar", "الأذكار"], ["consistency", "المواظبة"],
            ["learning", "تعلُّم العلم"], ["tarbiyah", "تزكية النفس"],
          ] as const).map(([k, label]) => (
            <button type="button" key={k}
              onClick={() => toggleGoal(k)}
              className={[
                "rounded-full border px-3 py-1.5 text-xs transition",
                goals.includes(k) ? "border-accent-35 bg-accent-15 text-(--accent)" : "border-(--stroke) bg-(--card)",
              ].join(" ")}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <button type="button"
        onClick={() => onDone({ level, goals: goals.length ? (goals as CompanionProfile["goals"]) : ["consistency"], greetingName: name.trim(), onboarded: true, createdAt: Date.now() })}
        className="w-full rounded-xl bg-(--accent) px-4 py-2.5 text-sm font-bold text-black/80 active:scale-95 transition">
        ابدأ الرحلة
      </button>
      <button type="button"
        onClick={onSkip}
        className="w-full min-h-11 text-[11px] text-(--muted-2) hover:text-(--accent) transition">
        أكمل لاحقًا
      </button>
    </div>
  );
}

/* ─── Settings sheet ─────────────────────────────────────────────────────── */

/**
 * What used to sit on the page itself (the personal-context switch) and
 * behind an unlabelled icon (wiping the question memory in one tap), in one
 * place: what «أثر» may know about you, editing what you told it, and
 * forgetting it — with a confirmation, since it cannot be undone.
 */
export function CompanionSettingsSheet(props: {
  open: boolean;
  onClose: () => void;
  profile: CompanionProfile;
  onProfileChange: (patch: Partial<CompanionProfile>) => void;
  onEditProfile: () => void;
  onClearMemory: () => void;
}) {
  // Mounted only while open, so a half-made confirmation never outlives it.
  return props.open ? <SettingsSheetBody {...props} /> : null;
}

function SettingsSheetBody(props: Parameters<typeof CompanionSettingsSheet>[0]) {
  const [confirmClear, setConfirmClear] = React.useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" dir="rtl">
      <button type="button" aria-label="إغلاق" onClick={props.onClose} className="absolute inset-0 bg-black/55 backdrop-blur-sm" />
      <div
        role="dialog"
        aria-label="إعدادات أثر"
        className="relative w-full max-w-lg rounded-t-3xl border border-(--stroke) bg-(--bg) p-4 shadow-2xl"
        style={{ paddingBottom: "calc(var(--sab, 0px) + 16px)" }}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-(--stroke)" aria-hidden="true" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-(--fg)">إعدادات أثر</h2>
          <button type="button" onClick={props.onClose} aria-label="إغلاق" className="rounded-lg p-1.5 hover:bg-(--card-2) transition">
            <XIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="stack-y-2">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-(--stroke) bg-(--card) p-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-(--fg)">تخصيص الردود بسياقي الشخصي</p>
              <p className="mt-0.5 text-[11.5px] leading-5 text-(--muted-2)">ورد اليوم وأذكارك وسلسلتك، ليقترح ما يناسب يومك.</p>
            </div>
            <Switch
              aria-label="تخصيص الردود بسياقي الشخصي"
              checked={props.profile.includePersonalContext}
              onCheckedChange={(checked) => props.onProfileChange({ includePersonalContext: checked })}
            />
          </div>

          <button type="button" onClick={props.onEditProfile}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-(--stroke) bg-(--card) p-3 text-start transition hover:bg-(--card-2)">
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-(--fg)">عرِّف أثر بنفسك</span>
              <span className="mt-0.5 block text-[11.5px] text-(--muted-2)">
                {props.profile.greetingName ? `${props.profile.greetingName} · ` : ""}{LEVEL_LABEL[props.profile.level]}
              </span>
            </span>
            <Pencil className="h-4 w-4 shrink-0 text-(--muted)" aria-hidden="true" />
          </button>

          <div className="rounded-2xl border border-(--stroke) bg-(--card) p-3">
            <p className="text-[13px] font-semibold text-(--fg)">ذاكرة الأسئلة</p>
            <p className="mt-0.5 text-[11.5px] leading-5 text-(--muted-2)">يتذكّر أثر عناوين أسئلتك الأخيرة ليفهم سياقك. محفوظة على جهازك فقط.</p>
            {confirmClear ? (
              <div className="mt-2 flex items-center gap-2">
                <button type="button"
                  onClick={() => { props.onClearMemory(); setConfirmClear(false); }}
                  className="rounded-xl bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-500 transition hover:bg-red-500/25">
                  نعم، امسحها
                </button>
                <button type="button" onClick={() => setConfirmClear(false)} className="rounded-xl px-3 py-1.5 text-xs text-(--muted)">
                  إلغاء
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmClear(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-(--stroke) px-3 py-1.5 text-xs text-(--muted) transition hover:text-red-500">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> مسح الذاكرة
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Thinking indicator with stop button + speaking state ──────────────── */

/** What the reader is told at each step the server reports. */
const STAGE_STEPS: Array<{ stage: CompanionStage; label: string }> = [
  { stage: "gathering", label: "يجمع الأدلة من القرآن والسنة" },
  { stage: "searching", label: "يراجع المصادر الموثوقة" },
  { stage: "writing", label: "يكتب الجواب" },
  { stage: "verifying", label: "يتحقق من الآيات والأحاديث" },
];

/**
 * The answer's own bubble, before the answer: where it will be written, a
 * few lines of light, and the step the server is on. When the answer comes
 * it is written into a bubble in this same place, so nothing jumps.
 */
export function ThinkingIndicator({ stages, onStop }: { stages: CompanionStage[]; onStop: () => void }) {
  // Steps the server has reached. "searching" only shows when a search runs.
  const steps = STAGE_STEPS.filter((step) => stages.includes(step.stage));
  const current = steps[steps.length - 1];
  return (
    <div className="flex justify-end gap-2" role="status">
      <div className="min-w-0 w-[88%] max-w-[88%]">
        <div className="relative overflow-hidden rounded-2xl rounded-tl-md border border-accent-35 bg-(--card) px-4 py-3.5 shadow-[0_0_28px_-10px_var(--accent)]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-bold text-(--fg)" aria-live="polite">
              {current ? `${current.label}…` : "يقرأ سؤالك…"}
            </span>
            <button type="button" onClick={onStop}
              className="shrink-0 rounded-lg border border-(--stroke) bg-(--bg)/60 px-2.5 py-1 text-[11px] text-(--muted) transition hover:text-(--fg)">
              إيقاف
            </button>
          </div>
          <div className="mt-3 stack-y-2.5" aria-hidden="true">
            <div className="ai-wait-line w-[92%]" />
            <div className="ai-wait-line w-[78%]" style={{ animationDelay: "0.18s" }} />
            <div className="ai-wait-line w-[56%]" style={{ animationDelay: "0.36s" }} />
          </div>
          {steps.length > 1 ? (
            <ol className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-(--muted-2)">
              {steps.slice(0, -1).map((step) => (
                <li key={step.stage} className="flex items-center gap-1">
                  <Check className="h-3 w-3 text-(--accent)" aria-hidden="true" />
                  {step.label}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </div>
      <AssistantMark busy />
    </div>
  );
}

/** «أثر»'s mark beside its answers; it breathes while an answer is prepared or written. */
function AssistantMark({ busy = false }: { busy?: boolean }) {
  return (
    <span className="relative mt-0.5 grid h-8 w-8 shrink-0 place-items-center self-start rounded-xl border border-accent-35 bg-accent-15">
      {busy ? (
        <span
          aria-hidden="true"
          className="absolute -inset-1 rounded-[14px] opacity-70"
          style={{ background: "conic-gradient(from 0deg, var(--accent), transparent 40%, var(--accent))", animation: "athar-orb-spin 2.6s linear infinite", filter: "blur(3px)", zIndex: -1 }}
        />
      ) : null}
      <Sparkles className="h-4 w-4 text-(--accent)" aria-hidden="true" />
      <style>{`@keyframes athar-orb-spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
    </span>
  );
}

/**
 * While an answer is written, keep the line being written in view, the way
 * a reader's eye would follow it. Scrolling up to re-read stops the
 * following at once.
 */
function useFollowWriting(ref: React.RefObject<HTMLDivElement | null>, active: boolean, totalMs: number) {
  React.useEffect(() => {
    const element = ref.current;
    if (!active || !element || typeof window === "undefined") return;
    const written = Array.from(element.querySelectorAll<HTMLElement>("[data-at]"));
    if (written.length === 0) return;
    const start = performance.now();
    let following = true;
    let frame = 0;
    let lastCheck = 0;
    let frontier = 0;
    let grown = 0;
    let touchY = 0;
    // A card unfolds a moment before its first word; show it as it does.
    const LOOKAHEAD_MS = 260;
    element.classList.add("ai-growing");
    element.style.setProperty("--grow", "56px");
    const onWheel = (event: WheelEvent) => { if (event.deltaY < 0) following = false; };
    const onTouchStart = (event: TouchEvent) => { touchY = event.touches[0]?.clientY ?? 0; };
    const onTouchMove = (event: TouchEvent) => { if ((event.touches[0]?.clientY ?? 0) > touchY + 8) following = false; };
    const finish = () => {
      element.classList.remove("ai-growing");
      element.style.removeProperty("--grow");
    };
    const tick = (now: number) => {
      const elapsed = now - start;
      if (elapsed >= totalMs) {
        finish();
        return;
      }
      if (now - lastCheck > 110) {
        lastCheck = now;
        while (frontier + 1 < written.length && Number(written[frontier + 1]!.dataset.at) <= elapsed + LOOKAHEAD_MS) frontier += 1;
        const box = element.getBoundingClientRect();
        const word = written[frontier]!.getBoundingClientRect();
        // The bubble is shown down to the line being written, and only grows.
        grown = Math.max(grown, word.bottom - box.top + 22);
        element.style.setProperty("--grow", `${Math.min(grown, box.height)}px`);
        if (following) {
          // The composer covers the bottom of the screen.
          const limit = window.innerHeight - 150;
          if (word.bottom > limit) window.scrollBy({ top: word.bottom - limit + 48, behavior: "smooth" });
        }
      }
      frame = requestAnimationFrame(tick);
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      finish();
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [ref, active, totalMs]);
}

/* ─── Message bubble with share + pin ──────────────────────────────────── */

function MessageBubble(props: {
  role: "user" | "assistant";
  text: string;
  streaming?: boolean;
  tokens?: number;
  /** A new answer being written onto the screen (see companionReveal.ts). */
  writing?: boolean;
  onStop?: () => void;
  onPin?: () => void;
  onShare?: () => void;
}) {
  const isUser = props.role === "user";
  const bubbleRef = React.useRef<HTMLDivElement>(null);
  const totalMs = React.useMemo(() => (props.writing ? planReveal(props.text).totalMs : 0), [props.writing, props.text]);
  useFollowWriting(bubbleRef, Boolean(props.writing) && !isUser, totalMs);
  const [copied, setCopied] = React.useState(false);
  const copy = React.useCallback(async () => {
    try { await writeClipboard(isUser ? props.text : replyToPlainText(props.text)); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* ignore */ }
  }, [props.text, isUser]);

  if (isUser) {
    return (
      <div className="flex justify-start">
        <div className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-accent-35 bg-accent-15 px-4 py-3 text-sm leading-relaxed">
          {props.text}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-end gap-2">
      <div className="min-w-0 max-w-[88%]">
        <div ref={bubbleRef} className="rounded-2xl rounded-tl-md border border-(--stroke) bg-(--card) px-4 py-3 text-sm leading-relaxed">
          <BubbleContent text={props.text} streaming={!!props.streaming} tokens={props.tokens} writing={props.writing} />
        </div>
        {!props.streaming && !props.writing && props.text.trim() ? (
          <div className="ai-after mt-1.5 flex items-center gap-1 px-1 text-[11px] text-(--muted-2)">
            <button type="button" onClick={copy} className="flex items-center gap-1 hover:text-(--fg) transition" aria-label="نسخ الرد">
              {copied ? <Check className="h-3 w-3 text-(--ok)" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
              {copied ? "نُسخ" : "نسخ"}
            </button>
            <span className="opacity-30">·</span>
            <button type="button" onClick={props.onPin} className="flex items-center gap-1 hover:text-(--fg) transition" aria-label="حفظ في المفضلة">
              <Pin className="h-3 w-3" aria-hidden="true" /> حفظ
            </button>
            <span className="opacity-30">·</span>
            <button type="button" onClick={props.onShare} className="flex items-center gap-1 hover:text-(--fg) transition" aria-label="مشاركة كصورة">
              <ImageIcon className="h-3 w-3" aria-hidden="true" /> صورة
            </button>
          </div>
        ) : null}
      </div>
      <AssistantMark busy={props.writing} />
    </div>
  );
}

/* ─── Markdown renderer with action buttons + callout blocks ────────────── */

function navigateRoute(route: string) {
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("athar-companion-navigate", { detail: { route } }));
    }
  } catch { /* ignore */ }
}

/* ─── Bubble content: pre-split into text / callout / action segments ─── */

/* ─── AI-created custom reminder chip ──────────────────────────────────── */

type ParsedReminderView = {
  id: string;
  /** Real store id, round-tripped from the tool-call dispatch that actually
   *  created it (see companionReminderBlocks.ts). Falls back to title
   *  matching when absent (conversations saved before this field existed). */
  storeId?: string;
  enabled: boolean;
  category: "dhikr" | "quran" | "sunnah" | "fast" | "salat" | "dua" | "custom";
  title: string;
  description?: string;
  body?: string;
  icon?: string;
  repeat:
    | "once" | "daily" | "weekly" | "monthly"
    | "sunnah_aligned" | "prayer_aligned" | "fasting_aligned";
  atTimeOfDay?: string;
  dayOfWeek?: number;
  dayOfMonth?: number;
  anchorKey?:
    | "tahajjud" | "duha" | "witr" | "fajr" | "dhuhr" | "asr" | "maghrib" | "isha" | "sunrise";
  anchorOffsetMinutes?: number;
  deeplink?: { route: string; hash?: string };
  suggestion?: string;
};

const REMINDER_BLOCK_RE_PAGE = /:::reminder\n([\s\S]*?)\n:::/g;

const VALID_CATEGORIES_PAGE: ParsedReminderView["category"][] = [
  "dhikr", "quran", "sunnah", "fast", "salat", "dua", "custom",
];

const VALID_REPEATS_PAGE: ParsedReminderView["repeat"][] = [
  "once", "daily", "weekly", "monthly", "sunnah_aligned", "prayer_aligned", "fasting_aligned",
];

const VALID_ANCHORS_PAGE: NonNullable<ParsedReminderView["anchorKey"]>[] = [
  "tahajjud", "duha", "witr", "fajr", "dhuhr", "asr", "maghrib", "isha", "sunrise",
];

const WEEKDAY_NAME_TO_NUMBER_PAGE: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};

function parseDayOfWeekPage(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 6) return value;
  if (typeof value === "string") {
    const n = WEEKDAY_NAME_TO_NUMBER_PAGE[value.trim().toLowerCase()];
    if (typeof n === "number") return n;
  }
  return undefined;
}

function parseDayOfMonthPage(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

export function parseReminderToolCallsPage(text: string): ParsedReminderView[] {
  const out: ParsedReminderView[] = [];
  for (const m of text.matchAll(REMINDER_BLOCK_RE_PAGE)) {
    const raw = m[1] ?? "";
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.title !== "string") continue;
      const repeat = String(parsed.repeat ?? "") as ParsedReminderView["repeat"];
      if (!VALID_REPEATS_PAGE.includes(repeat)) continue;
      const category = (VALID_CATEGORIES_PAGE as string[]).includes(reminderCategory(parsed.category))
        ? (reminderCategory(parsed.category) as ParsedReminderView["category"])
        : "custom";
      const anchorKey = (VALID_ANCHORS_PAGE as string[]).includes(String(parsed.anchorKey ?? ""))
        ? (parsed.anchorKey as NonNullable<ParsedReminderView["anchorKey"]>)
        : undefined;
      let deeplink: ParsedReminderView["deeplink"] = undefined;
      if (parsed.deeplink && typeof parsed.deeplink === "object") {
        const d = parsed.deeplink as { route?: unknown; hash?: unknown };
        if (typeof d.route === "string") deeplink = { route: d.route, hash: typeof d.hash === "string" ? d.hash : undefined };
      } else if (typeof parsed.deeplink === "string" && parsed.deeplink.startsWith("/")) {
        deeplink = { route: parsed.deeplink };
      }
      out.push({
        id: `pr_${out.length}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        storeId: typeof parsed.id === "string" ? parsed.id : undefined,
        enabled: parsed.enabled !== false,
        category,
        title: parsed.title,
        description: typeof parsed.description === "string" ? parsed.description : undefined,
        body: typeof parsed.body === "string" ? parsed.body : undefined,
        icon: typeof parsed.icon === "string" ? parsed.icon : undefined,
        repeat,
        atTimeOfDay: typeof parsed.atTimeOfDay === "string" ? parsed.atTimeOfDay : undefined,
        dayOfWeek: parseDayOfWeekPage(parsed.dayOfWeek),
        dayOfMonth: parseDayOfMonthPage(parsed.dayOfMonth),
        anchorKey,
        anchorOffsetMinutes: typeof parsed.anchorOffsetMinutes === "number" ? parsed.anchorOffsetMinutes : undefined,
        deeplink,
        suggestion: typeof parsed.suggestion === "string" ? parsed.suggestion : undefined,
      });
    } catch { /* skip */ }
  }
  return out;
}

/** Creates the reminder via the IDB-persisting store helper (see
 *  `@/store/customReminderActions`) — NOT the bare Zustand `addCustomReminder`
 *  action, which only mutates in-memory state and is never written to
 *  IndexedDB or localStorage (customReminders is excluded from the persisted
 *  snapshot; see noorStore.ts's `partialize`). Using the bare store action
 *  here used to mean every companion-created reminder vanished on the next
 *  reload/app restart. */
function dispatchCreateReminderPage(parsed: ParsedReminderView): string | null {
  try {
    return addCustomReminderAction({
      category: parsed.category,
      title: parsed.title,
      enabled: parsed.enabled,
      description: parsed.description,
      body: parsed.body,
      icon: parsed.icon,
      repeat: parsed.repeat,
      atTimeOfDay: parsed.atTimeOfDay,
      dayOfWeek: parsed.dayOfWeek,
      dayOfMonth: parsed.dayOfMonth,
      anchorKey: parsed.anchorKey,
      anchorOffsetMinutes: parsed.anchorOffsetMinutes,
      deeplink: parsed.deeplink,
      suggestion: parsed.suggestion,
    });
  } catch { return null; }
}

function ReminderChip({
  reminder,
  onCancel,
  onOpen,
}: {
  reminder: ParsedReminderView;
  onCancel: () => void;
  onOpen: () => void;
}) {
  const when = reminder.atTimeOfDay ?? "—";
  const inactive = reminder.enabled === false;
  return (
    <div className={`my-1.5 flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-[12.5px] ${inactive ? "border-amber-400/40 bg-amber-500/10 text-amber-50" : "border-emerald-400/35 bg-emerald-500/10 text-emerald-50"}`}>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-start"
        aria-label={inactive ? `افتح التذكيرات لتفعيل ${reminder.title}` : `افتح ${reminder.title}`}
      >
        <span aria-hidden="true">{inactive ? "!" : "✓"}</span>
        <span className="min-w-0 whitespace-normal wrap-break-word font-semibold">{inactive
          ? `حُفظ التذكير، لكنه غير مفعّل: ${reminder.title} — افتح التذكيرات لتفعيله`
          : `أُضيفت التذكير: ${reminder.title} — ${when}`}</span>
        <span className={`ms-1 shrink-0 text-[10px] ${inactive ? "text-amber-200/70" : "text-emerald-200/70"}`}>↗</span>
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="shrink-0 rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-emerald-200/80 hover:bg-red-500/20 hover:text-red-200"
        aria-label={`إلغاء ${reminder.title}`}
      >
        إلغاء
      </button>
    </div>
  );
}

function ReminderFooterLink() {
  return (
    <a
      href="/reminders"
      onClick={(e) => {
        e.preventDefault();
        navigateRoute("/reminders");
      }}
      className="ms-2 inline-flex items-center gap-1 text-[10.5px] text-emerald-200/70 underline-offset-2 hover:underline"
      aria-label="افتح صفحة التذكيرات"
    >
      افتح صفحة التذكيرات ↗
    </a>
  );
}

/** Resolves a parsed reminder chip back to its live store entry. Prefers the
 *  real store id (round-tripped via companionReminderBlocks.ts) so two
 *  reminders sharing a title can never resolve to the wrong one; falls back
 *  to a title match only for conversations saved before that round-trip
 *  existed. */
function resolveActualReminderPage(r: ParsedReminderView | undefined) {
  if (!r) return undefined;
  const store = useNoorStore.getState();
  if (r.storeId) {
    const byId = store.customReminders.find((x) => x.id === r.storeId);
    if (byId) return byId;
  }
  return store.customReminders.find((x) => x.title === r.title);
}

function BubbleContent({ text, streaming, tokens, writing }: { text: string; streaming?: boolean; tokens?: number; writing?: boolean }) {
  const reminders = React.useMemo(() => (streaming ? [] : parseReminderToolCallsPage(text)), [text, streaming]);
  const navigate = useNavigate();
  return (
    <>
      <ReplyContent text={text} onNavigate={navigateRoute} write={writing} />
      {!streaming && !writing && reminders.length > 0 ? (
        <div className="ai-after mt-2 stack-y-1.5">
          {reminders.map((r) => (
            <ReminderChip
              key={r.id}
              reminder={r}
              onCancel={() => {
                const actual = resolveActualReminderPage(r);
                if (actual) deleteCustomReminderAction(actual.id);
              }}
              onOpen={() => {
                const actual = resolveActualReminderPage(r);
                if (r.enabled === false || actual?.enabled === false) navigate("/reminders");
                else navigate(getInternalAppRoute(actual?.deeplink?.route) ?? "/reminders");
              }}
            />
          ))}
          <div className="flex justify-end">
            <ReminderFooterLink />
          </div>
        </div>
      ) : null}
      {streaming ? <ShimmerCursor tokens={typeof tokens === "number" ? tokens : undefined} /> : null}
    </>
  );
}

function ShimmerCursor({ tokens }: { tokens?: number }) {
  const formatted = typeof tokens === "number"
    ? arNum(tokens)
    : null;
  return (
    <span className="relative inline-flex items-end align-baseline" aria-hidden="true">
      <span className="relative inline-block">
        <span
          className="absolute -inset-s-1 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-(--accent)/30 blur-md"
          style={{ animation: "athar-cursor-glow 1s ease-in-out infinite" }}
        />
        <span
          className="relative inline-block h-[1.15em] w-[3px] mb-[-3px] ms-0.5 rounded-full"
          style={{
            background: "linear-gradient(180deg, color-mix(in srgb, var(--accent) 100%, transparent 0%) 0%, color-mix(in srgb, var(--accent) 35%, transparent 65%) 100%)",
            boxShadow: "0 0 10px color-mix(in srgb, var(--accent) 75%, transparent), 0 0 2px var(--accent)",
            animation: "athar-cursor-blink 0.9s ease-in-out infinite",
          }}
        />
      </span>
      {formatted !== null ? (
        <span
          data-testid="athar-token-counter"
          className="ms-1.5 -mb-1 text-[9.5px] font-medium text-(--muted-2) tabular-nums tracking-wide"
          aria-live="polite"
        >
          جاري توليد {formatted} رمز
        </span>
      ) : null}
      <style>{`@keyframes athar-cursor-blink { 0%, 100% { opacity: 1 } 50% { opacity: 0.35 } } @keyframes athar-cursor-glow { 0%, 100% { opacity: 0.4; transform: translateY(-50%) scale(1) } 50% { opacity: 0.85; transform: translateY(-50%) scale(1.4) }`}</style>
    </span>
  );
}


/* ─── Conversation history grouping + export helpers (in lib) ────────────── */

/**
 * Saves a conversation as a text file. In the app this opens the phone's own
 * sheet (save to Files, send, keep in notes): an <a download> click there has
 * nowhere to put the file and did nothing. In a browser it downloads.
 */
async function downloadConversation(conv: CompanionConversation): Promise<void> {
  try {
    const blob = new Blob([exportConversationText(conv)], { type: "text/plain;charset=utf-8" });
    const result = await shareFileBlob(blob, { filename: `athar-${conv.id.slice(2, 10)}.txt`, title: conv.title || "محادثة" });
    if (result === "downloaded") toast.success("تم تنزيل المحادثة");
    else if (result === "failed") toast.error("تعذَّر تصدير المحادثة");
  } catch {
    toast.error("تعذَّر تصدير المحادثة");
  }
}

function HistoryGroups(props: {
  layout: HistoryLayout;
  currentId: string | null;
  renamingId: string | null;
  renameDraft: string;
  onRenameDraftChange: (v: string) => void;
  confirmDeleteId: string | null;
  query: string;
  onOpen: (id: string) => void;
  onStartRename: (c: CompanionConversation) => void;
  onCommitRename: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onExport: (c: CompanionConversation) => void;
  onTogglePin: (c: CompanionConversation) => void;
}) {
  const { pinned, groups } = props.layout;
  if (pinned.length === 0 && groups.length === 0) return null;
  return (
    <div className="stack-y-5 pt-2">
      {pinned.length > 0 ? (
        <section>
          <header className="sticky top-0 z-1 -mx-2 mb-2 bg-linear-to-b from-(--bg) via-(--bg)/95 to-transparent px-3 py-1.5 backdrop-blur-md">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300/90">
              <Star className="h-3 w-3 fill-amber-300 text-amber-300" aria-hidden="true" />
              <span>المثبَّتة</span>
              <span className="text-amber-300/50">·</span>
              <span>{arNum(pinned.length)}</span>
            </div>
          </header>
          <div className="stack-y-1.5">
            {pinned.map((conv) => (
              <HistoryItem
                key={conv.id}
                conv={conv}
                isCurrent={conv.id === props.currentId}
                isRenaming={props.renamingId === conv.id}
                renameDraft={props.renameDraft}
                onRenameDraftChange={props.onRenameDraftChange}
                confirmDelete={props.confirmDeleteId === conv.id}
                query={props.query}
                variant="pinned"
                onOpen={() => props.onOpen(conv.id)}
                onStartRename={() => props.onStartRename(conv)}
                onCommitRename={() => props.onCommitRename(conv.id)}
                onConfirmDelete={() => props.onConfirmDelete(conv.id)}
                onExport={() => props.onExport(conv)}
                onTogglePin={() => props.onTogglePin(conv)}
              />
            ))}
          </div>
        </section>
      ) : null}
      {groups.map((g) => (
        <section key={g.key}>
          <header className="sticky top-0 z-1 -mx-2 mb-1.5 bg-linear-to-b from-(--bg) via-(--bg)/95 to-transparent px-3 py-1.5 backdrop-blur-md">
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-(--muted-2)">
              <span>{g.label}</span>
              <span className="text-(--muted-2)/60">·</span>
              <span>{arNum(g.items.length)}</span>
            </div>
          </header>
          <div className="stack-y-1.5">
            {g.items.map((conv) => (
              <HistoryItem
                key={conv.id}
                conv={conv}
                isCurrent={conv.id === props.currentId}
                isRenaming={props.renamingId === conv.id}
                renameDraft={props.renameDraft}
                onRenameDraftChange={props.onRenameDraftChange}
                confirmDelete={props.confirmDeleteId === conv.id}
                query={props.query}
                variant="default"
                onOpen={() => props.onOpen(conv.id)}
                onStartRename={() => props.onStartRename(conv)}
                onCommitRename={() => props.onCommitRename(conv.id)}
                onConfirmDelete={() => props.onConfirmDelete(conv.id)}
                onExport={() => props.onExport(conv)}
                onTogglePin={() => props.onTogglePin(conv)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function HistoryItem(props: {
  conv: CompanionConversation;
  isCurrent: boolean;
  isRenaming: boolean;
  renameDraft: string;
  onRenameDraftChange: (v: string) => void;
  confirmDelete: boolean;
  query: string;
  variant: "default" | "pinned";
  onOpen: () => void;
  onStartRename: () => void;
  onCommitRename: () => void;
  onConfirmDelete: () => void;
  onExport: () => void;
  onTogglePin: () => void;
}) {
  const preview = React.useMemo(() => previewSnippet(props.conv), [props.conv]);
  const variant = props.variant;

  const containerCls = [
    "group relative overflow-hidden rounded-2xl border transition-all duration-200",
    variant === "pinned"
      ? "border-amber-300/35 shadow-[0_4px_24px_-8px_rgba(251,191,36,0.4)]"
      : props.isCurrent
        ? "border-accent-35 shadow-[0_4px_20px_-8px_var(--accent)]"
        : "border-(--stroke)/70 shadow-xs",
  ].join(" ");

  const containerBg = variant === "pinned"
    ? "bg-linear-to-br from-amber-500/[0.14] via-(--card)/40 to-emerald-500/8 backdrop-blur-xl"
    : props.isCurrent
      ? "bg-linear-to-br from-accent-15 via-(--card)/40 to-(--card)/40 backdrop-blur-xl"
      : "bg-(--card)/28 backdrop-blur-xl hover:bg-(--card)/45 hover:border-accent-35/50";

  const iconCls = [
    "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border shadow-inner",
    variant === "pinned"
      ? "bg-linear-to-br from-amber-400/20 to-amber-500/10 border-amber-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
      : props.isCurrent
        ? "bg-linear-to-br from-(--accent)/20 to-(--accent)/5 border-accent-35 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
        : "bg-linear-to-br from-accent-15 to-(--card-2) border-accent-35/40",
  ].join(" ");

  const iconEl = variant === "pinned"
    ? <Star className="h-4 w-4 fill-amber-300 text-amber-300" aria-hidden="true" />
    : <MessageSquareQuote className="h-4 w-4 text-(--accent)" aria-hidden="true" />;

  return (
    <div className={[containerCls, containerBg].join(" ")}>
      {/* Top-edge spark for premium feel — small rotating star at top-left */}
      <div
        aria-hidden="true"
        className={[
          "pointer-events-none absolute -inset-s-2 -top-2 h-12 w-12 rounded-full opacity-60 blur-md transition-opacity group-hover:opacity-90",
          variant === "pinned"
            ? "bg-linear-to-br from-amber-300/40 to-transparent"
            : props.isCurrent
              ? "bg-linear-to-br from-(--accent)/40 to-transparent"
              : "bg-linear-to-br from-(--accent)/15 to-transparent",
        ].join(" ")}
      />
      {/* Right-edge strip */}
      <div
        aria-hidden="true"
        className={[
          "pointer-events-none absolute inset-y-0 inset-e-0 w-[3px]",
          variant === "pinned"
            ? "bg-linear-to-b from-amber-300/80 via-amber-300/30 to-transparent"
            : props.isCurrent
              ? "bg-linear-to-b from-(--accent)/80 via-(--accent)/30 to-transparent"
              : "bg-linear-to-b from-(--accent)/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition",
        ].join(" ")}
      />
      {props.isRenaming ? (
        <div className="flex items-center gap-1.5 px-3 py-2.5">
          <input
            autoFocus
            value={props.renameDraft}
            onChange={(e) => props.onRenameDraftChange(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") props.onCommitRename(); if (e.key === "Escape") props.onOpen(); }}
            className="form-field-readable flex-1 rounded-lg border border-(--stroke) px-2 py-1 text-xs"
          />
          <button type="button" onClick={props.onCommitRename} aria-label="حفظ الاسم" className="rounded-lg p-1.5 hover:bg-(--card-2)">
            <Check className="h-3.5 w-3.5 text-(--ok)" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button type="button" onClick={props.onOpen} className="block w-full px-3.5 py-3 text-start">
          <div className="flex items-start gap-3">
            <span className={iconCls}>{iconEl}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className={[
                  "truncate text-[14px] font-extrabold leading-tight tracking-tight",
                  variant === "pinned" ? "text-amber-50" : "text-(--fg)",
                ].join(" ")}>{props.conv.title}</span>
                {props.isCurrent ? (
                  <span className="shrink-0 rounded-full bg-(--accent) px-1.5 py-0.5 text-[9px] font-extrabold text-black shadow-xs">
                    جارية
                  </span>
                ) : null}
              </div>
              {preview ? (
                <div className={[
                  "mt-1.5 line-clamp-2 text-[11.5px] leading-5",
                  variant === "pinned" ? "text-amber-100/75" : "text-(--muted)",
                ].join(" ")}>{preview}</div>
              ) : null}
              <div className={[
                "mt-2 flex items-center gap-1.5 text-[10px] font-medium",
                variant === "pinned" ? "text-amber-200/70" : "text-(--muted-2)",
              ].join(" ")}>
                <span>{relativeTime(props.conv.updatedAt)}</span>
                <span className="opacity-40">·</span>
                <span>{arNum(props.conv.messages.length)} رسالة</span>
              </div>
            </div>
          </div>
        </button>
      )}
      {!props.isRenaming ? (
        <div className="flex items-center gap-0.5 border-t border-(--stroke)/60 bg-(--bg)/30 px-1.5 py-0.5 backdrop-blur-xs">
          <button type="button"
            onClick={props.onTogglePin}
            className={[
              "flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition",
              variant === "pinned"
                ? "text-amber-200 hover:text-amber-100"
                : "text-(--muted) hover:text-amber-300 hover:bg-amber-500/10",
            ].join(" ")}
            aria-label={variant === "pinned" ? "إلغاء التثبيت" : "تثبيت"}>
            <Star className={["h-3 w-3", variant === "pinned" ? "fill-amber-300 text-amber-300" : ""].join(" ")} aria-hidden="true" />
            {variant === "pinned" ? "مثبتة" : "تثبيت"}
          </button>
          <button type="button"
            onClick={props.onStartRename}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-(--muted) hover:text-(--fg) hover:bg-(--card-2) transition">
            <Pencil className="h-3 w-3" aria-hidden="true" /> تسمية
          </button>
          <button type="button"
            onClick={props.onExport}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-(--muted) hover:text-(--fg) hover:bg-(--card-2) transition">
            <Download className="h-3 w-3" aria-hidden="true" /> تصدير
          </button>
          <span className="flex-1" />
          <button type="button"
            onClick={props.onConfirmDelete}
            className={[
              "flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition",
              props.confirmDelete ? "bg-(--danger)/15 text-(--danger)" : "text-(--muted) hover:text-(--danger) hover:bg-(--card-2)",
            ].join(" ")}>
            {props.confirmDelete ? "تأكيد الحذف؟" : "حذف"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ─── Pinned reply card (per-reply, not per-conversation) ─────────────── */

function PinnedReplyCard({ pin, onDelete }: { pin: PinnedReply; onDelete: () => void }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try { await writeClipboard(replyToPlainText(pin.text)); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* ignore */ }
  };
  const share = async () => {
    try {
      await shareOrCopy(replyToPlainText(pin.text), { title: "أثر" });
    } catch { /* user cancelled */ }
  };
  return (
    <div className="rounded-2xl border border-amber-300/30 bg-linear-to-br from-amber-500/10 via-(--card)/40 to-(--card)/40 backdrop-blur-xl p-3">
      <div className="max-h-72 overflow-hidden text-[13px] leading-6 text-(--fg) [mask-image:linear-gradient(to_bottom,black_80%,transparent)]">
        <ReplyContent text={pin.text} size="compact" onNavigate={navigateRoute} />
      </div>
      <div className="mt-2 flex items-center gap-1 text-[11px] text-(--muted-2)">
        <button type="button" onClick={copy} className="flex items-center gap-1 hover:text-(--fg) transition" aria-label="نسخ">
          {copied ? <Check className="h-3 w-3 text-(--ok)" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
          {copied ? "نُسخ" : "نسخ"}
        </button>
        <span className="opacity-30">·</span>
        <button type="button" onClick={share} className="flex items-center gap-1 hover:text-(--fg) transition" aria-label="مشاركة">
          <Share2 className="h-3 w-3" aria-hidden="true" /> مشاركة
        </button>
        <span className="flex-1" />
        <span className="text-[10px]">{relativeTime(pin.savedAt)}</span>
        <span className="opacity-30">·</span>
        <button type="button" onClick={onDelete} className="flex items-center gap-1 hover:text-(--danger) transition" aria-label="حذف المثبَّت">
          <XIcon className="h-3 w-3" aria-hidden="true" /> حذف
        </button>
      </div>
    </div>
  );
}
