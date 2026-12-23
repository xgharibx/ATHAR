import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Brain, Heart, Search, Share2, Star } from "lucide-react";
import { ASMA_AL_HUSNA } from "@/data/asmaAlHusna";
import { useNoorStore } from "@/store/noorStore";
import { Card } from "@/components/ui/Card";
import toast from "react-hot-toast";
import { useScrollRestoration } from "@/hooks/useScrollRestoration";
import { shareOrCopy } from "@/lib/shareTargets";
import { writeClipboard } from "@/lib/nativeUI";
import { arNum } from "@/lib/formatNumber";
import { normalizeArabicSearch } from "@/lib/arabic";
import { SkyIcon, SkyText } from "@/components/icons/SkyIcon";
import { clearFill, ink } from "@/lib/ink";

type FilterTab = "all" | "memorized" | "favorites";

function getDailyAsmaId(): number {
  const today = new Date();
  const dayIndex = Math.floor(today.getTime() / 86400000);
  return (dayIndex % 99) + 1;
}

export function AsmaAlHusnaPage() {
  const navigate = useNavigate();
  useScrollRestoration();
  const [query, setQuery] = React.useState("");
  const [expandedId, setExpandedId] = React.useState<number | null>(null);
  const [tab, setTab] = React.useState<FilterTab>("all");

  const memorized = useNoorStore((s) => s.asmaHusnaMemorized);
  const favorites = useNoorStore((s) => s.asmaHusnaFavorites);
  const toggleMemorized = useNoorStore((s) => s.toggleAsmaMemorized);
  const toggleFavorite = useNoorStore((s) => s.toggleAsmaFavorite);

  const dailyAsmaId = React.useMemo(() => getDailyAsmaId(), []);

  // Close expanded card on ESC key
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && expandedId !== null) setExpandedId(null);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [expandedId]);

  const filtered = React.useMemo(() => {
    let list = ASMA_AL_HUSNA;
    if (tab === "memorized") list = list.filter((n) => memorized.includes(n.id));
    else if (tab === "favorites") list = list.filter((n) => favorites.includes(n.id));
    if (!query.trim()) return list;
    // The names are voweled: «الرحمن» must find «الرَّحْمَٰنُ».
    const q = normalizeArabicSearch(query.trim().toLowerCase());
    return list.filter(
      (n) =>
        normalizeArabicSearch(n.arabic).includes(q) ||
        n.transliteration.toLowerCase().includes(q) ||
        normalizeArabicSearch(n.meaning.toLowerCase()).includes(q)
    );
  }, [query, tab, memorized, favorites]);

  const memorizedCount = memorized.length;
  const pct = Math.round((memorizedCount / 99) * 100);

  const shareAsma = React.useCallback(async (name: (typeof ASMA_AL_HUSNA)[number]) => {
    const text = `${name.arabic} — ${name.meaning}\n\n${name.benefit}`;
    try {
      await shareOrCopy(text);
    } catch {
      try { const systemConfirmed = await writeClipboard(text); if (!systemConfirmed) toast.success("تم النسخ"); } catch { toast.error("تعذّر النسخ"); }
    }
  }, []);

  return (
    <div dir="rtl" className="min-h-screen-safe pb-32 page-enter">
      {/* Header Card — matches DhikrList style */}
      <div className="px-4 pt-4 stack-y-4">
        <Card className="p-5 overflow-hidden relative">
          <div className="dhikr-card-stars absolute inset-0 pointer-events-none" />
          <div
            className="absolute inset-0 bg-linear-to-bl from-(--warn)/15 to-(--warn)/10 pointer-events-none opacity-55"
            style={{ borderRadius: "inherit" }}
          />
          <div className="relative">
            <div className="hero-head flex items-start gap-3 mb-3">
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
                  <span className="text-lg" aria-hidden="true"><SkyIcon>✨</SkyIcon></span>
                  <div className="text-xs opacity-60">أسماء الله</div>
                </div>
                <h1 className="text-xl font-semibold" style={{ color: ink("#f59e0b") }}>أسماء الله الحسنى</h1>
                <div className="text-sm opacity-70 mt-1 tabular-nums">
                  ٩٩ اسمًا من أسماء الله تعالى
                  {memorizedCount > 0 && `، حفظت ${arNum(memorizedCount)} من ٩٩ (${arNum(pct)}٪)`}
                </div>
              </div>
            </div>
            {memorizedCount > 0 && (
              <div className="h-1.5 rounded-full mb-3 overflow-hidden" style={{ background: "var(--card-2)" }}>
                <div
                  className="h-full rounded-full transition-all duration-(--dur-slow)"
                  style={{ width: `${pct}%`, background: "#f59e0b" }}
                />
              </div>
            )}
            {/* Search */}
            <div
              role="search"
              aria-label="بحث في أسماء الله الحسنى"
              className="flex items-center gap-2 px-3 rounded-xl mb-3"
              style={{ background: "var(--card)", border: "1px solid var(--stroke)" }}
            >
              <Search size={15} style={{ color: ink("#f59e0b") }} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setExpandedId(null); }}
                aria-label="بحث في أسماء الله الحسنى"
                placeholder="ابحث بالاسم أو المعنى..."
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="none"
                className="flex-1 bg-transparent text-sm outline-hidden min-h-10 py-2.5"
                style={{ color: "var(--fg)" }}
              />
              {query && (
                <button type="button" onClick={() => { setQuery(""); setExpandedId(null); }} className="opacity-50 text-xs min-w-[36px] min-h-[36px] -my-2 flex items-center justify-center" aria-label="مسح البحث">✕</button>
              )}
            </div>
            {/* Filter tabs */}
            <div className="flex flex-wrap gap-2" role="tablist" aria-orientation="horizontal" aria-label="تصفية الأسماء"
          onKeyDown={(e) => {
            const tabs = Array.from(e.currentTarget.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
            const idx = tabs.findIndex(t => t === document.activeElement);
            if (idx === -1) return;
            if (e.key === 'ArrowRight') { e.preventDefault(); const n=(idx-1+tabs.length)%tabs.length; tabs[n].focus(); tabs[n].click(); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); const n=(idx+1)%tabs.length; tabs[n].focus(); tabs[n].click(); }
            else if (e.key === 'Home') { e.preventDefault(); tabs[0].focus(); tabs[0].click(); }
            else if (e.key === 'End') { e.preventDefault(); tabs[tabs.length-1].focus(); tabs[tabs.length-1].click(); }
          }}>
              {(["all", "memorized", "favorites"] as FilterTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => { setTab(t); setExpandedId(null); }}
                  className="shrink-0 px-3 min-h-[36px] rounded-full text-xs font-medium transition-all"
                  style={{
                    background: tab === t ? clearFill("#f59e0b") : "var(--card)",
                    color: tab === t ? "var(--clear-fill-ink, var(--on-accent))" : "var(--fg)",
                    border: "1px solid var(--stroke)",
                  }}
                >
                  <SkyText>{t === "all" ? `الكل (${arNum(ASMA_AL_HUSNA.length)})` : t === "memorized" ? `🧠 محفوظة (${arNum(memorized.length)})` : `❤️ مفضلة (${arNum(favorites.length)})`}</SkyText>
                </button>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Visually hidden live region for search result count */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {query ? `نتائج البحث: ${arNum(filtered.length)} من أسماء الله الحسنى` : null}
      </div>
      {/* Grid */}
      <div className="px-4 pt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,calc(8.5*var(--zrem))),1fr))] gap-3" role="list" aria-label="أسماء الله الحسنى">
        {filtered.map((name) => {
          const isExpanded = expandedId === name.id;
          const isMem = memorized.includes(name.id);
          const isFav = favorites.includes(name.id);
          return (
            <div
              key={name.id}
              role="listitem"
              className={`rounded-2xl transition-all duration-(--dur-quick)${!isExpanded ? " cv-auto" : ""}`}
              style={{
                background: isExpanded ? "color-mix(in srgb, var(--accent) 13%, var(--card))" : "var(--card)",
                border: `1px solid ${isExpanded ? "color-mix(in srgb, var(--accent) 45%, var(--stroke))" : "var(--stroke)"}`,
                color: "var(--fg)",
                gridColumn: isExpanded ? "span 2" : undefined,
              }}
            >
              <button
                type="button"
                className="w-full text-right p-4"
                aria-expanded={isExpanded}
                aria-controls={`asma-panel-${name.id}`}
                aria-label={`${name.arabic} — ${name.meaning}`}
                onClick={() => setExpandedId(isExpanded ? null : name.id)}
              >
                <div className="flex items-start justify-between">
                  <span
                    className="text-xs opacity-60 mt-1"
                    style={{ color: "var(--fg)" }}
                  >
                    {arNum(name.id)}
                  </span>
                  <div className="flex-1 text-center">
                    {name.id === dailyAsmaId && (
                      <div className="flex items-center justify-center gap-1 mb-1">
                        <Star size={10} aria-hidden="true" className="fill-current" style={{ color: "var(--accent)" }} />
                        <span className="text-[10px] font-semibold" style={{ color: "var(--accent)" }}>اسم اليوم</span>
                      </div>
                    )}
                    <div className="text-2xl font-bold mb-1" style={{ fontFamily: "var(--font-arabic, inherit)" }}>
                      {name.arabic}
                    </div>
                    <div className="text-xs opacity-75" lang="en">{name.transliteration}</div>
                    <div className="text-sm font-semibold mt-1">{name.meaning}</div>
                  </div>
                  {isMem && (
                    <span className="text-xs mt-1" role="img" aria-label="محفوظة"><SkyIcon flat>🧠</SkyIcon></span>
                  )}
                </div>
              </button>
              {/* Benefit panel */}
              <div
                id={`asma-panel-${name.id}`}
                aria-hidden={!isExpanded}
                className="overflow-hidden px-4 text-sm opacity-90 leading-relaxed text-right transition-all duration-(--dur-open)"
                style={{
                  maxHeight: isExpanded ? "400px" : "0",
                  paddingBottom: isExpanded ? "12px" : "0",
                  color: "var(--fg)",
                }}
              >
                {name.benefit}
              </div>
              {/* Action row */}
              <div className="flex items-center justify-end gap-1 px-3 pb-2 pt-0">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); void shareAsma(name); }}
                  aria-label="مشاركة"
                  className="w-10 h-10 flex items-center justify-center rounded-lg transition-colors hover:bg-black/10"
                  style={{ color: "var(--fg)", opacity: 0.5 }}
                >
                  <Share2 size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); toggleMemorized(name.id); }}
                  aria-label={isMem ? "إلغاء الحفظ" : "تمييز كمحفوظ"}
                  aria-pressed={isMem}
                  className="w-10 h-10 flex items-center justify-center rounded-lg transition-colors hover:bg-black/10"
                  style={{ color: isMem ? ("var(--accent)") : ("var(--fg)"), opacity: isMem ? 1 : 0.4 }}
                >
                  <Brain size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); toggleFavorite(name.id); }}
                  aria-label={isFav ? "إلغاء التفضيل" : "إضافة للمفضلة"}
                  aria-pressed={isFav}
                  className="w-10 h-10 flex items-center justify-center rounded-lg transition-colors hover:bg-black/10"
                  style={{ color: isFav ? "#ef4444" : ("var(--fg)"), opacity: isFav ? 1 : 0.4 }}
                >
                  <Heart size={16} aria-hidden="true" fill={isFav ? "#ef4444" : "none"} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="flex flex-col items-center gap-1 py-16 opacity-50" style={{ color: "var(--fg)" }}>
          {query ? (
            <>
              <span>لا توجد نتائج</span>
              <span className="text-xs opacity-70">جرّب كلمة مختلفة</span>
            </>
          ) : tab === "memorized" ? (
            <>
              <span>لم تحفظ أي اسم بعد</span>
              <span className="text-xs opacity-70"><SkyText>انقر 🧠 على أي اسم لتبدأ</SkyText></span>
            </>
          ) : tab === "favorites" ? (
            <>
              <span>لا توجد أسماء مفضلة</span>
              <span className="text-xs opacity-70"><SkyText>انقر ❤️ على أي اسم لتضيفه</SkyText></span>
            </>
          ) : (
            <span>لا توجد نتائج</span>
          )}
        </div>
      )}
    </div>
  );
}
