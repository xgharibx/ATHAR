import * as React from "react";
import { arCount, arNum, westernToArabicDigits } from "@/lib/formatNumber";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ChevronDown, ChevronUp, Search, X, Bookmark, BookmarkCheck, Share2 } from "lucide-react";
import { PROPHET_STORIES, type ProphetStory } from "@/data/prophetStories";
import { Card } from "@/components/ui/Card";
import toast from "react-hot-toast";
import { useScrollRestoration } from "@/hooks/useScrollRestoration";
import { accountScopedLocalStorage } from "@/lib/accountStorageScope";
import { shareOrCopy } from "@/lib/shareTargets";
import { Expand } from "@/components/ui/Expand";
import { SkyIcon, SkyText } from "@/components/icons/SkyIcon";
import { ink } from "@/lib/ink";

const STORY_BOOKMARKS_KEY = "noor_story_bookmarks";

function loadStoryBookmarks(): Set<string> {
  try {
    const v = accountScopedLocalStorage.getItem(STORY_BOOKMARKS_KEY);
    return v ? new Set(JSON.parse(v) as string[]) : new Set();
  } catch { return new Set(); }
}

function saveStoryBookmarks(s: Set<string>) {
  accountScopedLocalStorage.setItem(STORY_BOOKMARKS_KEY, JSON.stringify([...s]));
}

function StoryCard({
  story,
  bookmarked,
  onToggleBookmark,
}: {
  story: ProphetStory;
  bookmarked: boolean;
  onToggleBookmark: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [openChapter, setOpenChapter] = React.useState<number | null>(null);
  const chapterRefs = React.useRef<Array<HTMLDivElement | null>>([]);

  const handleToggleChapter = React.useCallback((idx: number, isOpen: boolean) => {
    const next = isOpen ? null : idx;
    setOpenChapter(next);
    if (next === null) return;
    window.setTimeout(() => {
      const el = chapterRefs.current[idx];
      if (!el) return;
      const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-h") || "0");
      const top = el.getBoundingClientRect().top + window.scrollY - headerH - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }, 0);
  }, []);

  React.useEffect(() => {
    if (!open) setOpenChapter(null);
  }, [open]);

  return (
    <div
      role="listitem"
      className={`rounded-2xl overflow-hidden transition-all duration-(--dur-quick)${!open ? " cv-auto" : ""}`}
      style={{ background: "var(--card)", border: "1px solid var(--stroke)" }}
    >
      <button type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between p-4 text-right"
        aria-expanded={open}
        aria-controls={`story-panel-${story.id}`}
        style={{ color: "var(--fg)" }}
      >
        <div className="flex items-center gap-2">
          {open ? (
            <ChevronUp size={18} aria-hidden="true" style={{ color: "var(--accent)" }} />
          ) : (
            <ChevronDown size={18} aria-hidden="true" style={{ color: "var(--accent)" }} />
          )}
        </div>
        <div className="flex-1 text-right mr-2">
          <div className="font-bold text-base" style={{ fontFamily: "var(--font-arabic, inherit)" }}>
            {story.nameAr}
          </div>
          {story.period && (
            <div className="text-xs opacity-50 mt-0.5">{westernToArabicDigits(story.period)}</div>
          )}
          {story.chapters && story.chapters.length > 0 && (
            <div className="text-[10px] font-semibold mt-1" style={{ color: "var(--accent)" }}><SkyText>{"📚 "}</SkyText>{arNum(story.chapters.length)} فصول</div>
          )}
          {!story.chapters && story.fullStory && (
            <div className="text-[10px] font-semibold mt-1" style={{ color: "var(--accent)" }}><SkyText>{"📖 قصة كاملة"}</SkyText></div>
          )}
        </div>
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold shrink-0"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          {story.nameAr.charAt(0)}
        </div>
      </button>

      <Expand open={open} id={`story-panel-${story.id}`} className="px-4 pb-4 stack-y-4">
          <div className="h-px" style={{ background: "var(--stroke)" }} />
          {story.chapters && story.chapters.length > 0 ? (
            <div className="stack-y-2">
              {story.chapters.map((chapter, idx) => {
                const chOpen = openChapter === idx;
                return (
                  <div
                    key={idx}
                    ref={(el) => {
                      chapterRefs.current[idx] = el;
                    }}
                    className="rounded-xl overflow-hidden"
                    style={{ border: "1px solid var(--stroke)" }}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleChapter(idx, chOpen)}
                      className="w-full flex items-center justify-between px-3 py-3 text-right"
                      style={{ color: "var(--fg)" }}
                    >
                      <div className="flex items-center gap-1.5">
                        {chOpen
                          ? <ChevronUp size={14} aria-hidden="true" style={{ color: "var(--accent)" }} />
                          : <ChevronDown size={14} aria-hidden="true" style={{ color: "var(--accent)" }} />}
                      </div>
                      <span className="flex-1 text-right text-sm font-semibold mr-2" style={{ fontFamily: "var(--font-arabic, inherit)" }}>
                        {chapter.title}
                      </span>
                    </button>
                    <div
                      className={chOpen ? "block" : "hidden"}
                      aria-hidden={!chOpen}
                    >
                      <div className="px-3 pb-3 stack-y-3">
                        <div className="h-px" style={{ background: "var(--stroke)" }} />
                        {chapter.content.split('\n\n').map((para, i) => (
                          <p key={i} className="text-sm leading-loose text-right" style={{ color: "var(--fg)", opacity: 0.85 }}>
                            {para}
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="stack-y-3">
              {(story.fullStory ?? story.summary).split('\n\n').map((para, i) => (
                <p key={i} className="text-sm leading-loose text-right" style={{ color: "var(--fg)", opacity: 0.85 }}>
                  {para}
                </p>
              ))}
            </div>
          )}
          {story.quranRefs && story.quranRefs.length > 0 && (
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "var(--accent)" }}>المراجع القرآنية:</p>
              <div className="flex flex-wrap gap-1.5">
                {story.quranRefs.map((ref) => (
                  <span
                    key={ref}
                    className="text-xs px-2.5 py-0.5 rounded-full"
                    style={{ background: "color-mix(in srgb, var(--accent) 15%, transparent)", color: "var(--accent)", border: "1px solid color-mix(in srgb, var(--accent) 25%, transparent)" }}
                  >
                    {ref}
                  </span>
                ))}
              </div>
            </div>
          )}
          {story.sources && story.sources.length > 0 && (
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "var(--fg)", opacity: 0.6 }}><SkyText>{"📚 المصادر:"}</SkyText></p>
              <div className="flex flex-wrap gap-1.5">
                {story.sources.map((src) => (
                  <span
                    key={src}
                    className="text-xs px-2.5 py-0.5 rounded-full"
                    style={{ background: "color-mix(in srgb, var(--fg) 8%, transparent)", color: "var(--fg)", opacity: 0.75, border: "1px solid color-mix(in srgb, var(--fg) 15%, transparent)" }}
                  >
                    {src}
                  </span>
                ))}
              </div>
            </div>
          )}
          {story.lessons.length > 0 && (
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "var(--accent)" }}>
                الدروس المستفادة:
              </p>
              <ul role="list" className="stack-y-1.5">
                {story.lessons.map((lesson) => (
                  <li key={lesson} className="flex items-start gap-2 text-sm text-right" style={{ color: "var(--fg)" }}>
                    <span style={{ color: "var(--accent)" }} className="mt-0.5 shrink-0">•</span>
                    <span className="opacity-80">{lesson}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                const lessons = story.lessons.length > 0
                  ? "\n\nالدروس المستفادة:\n" + story.lessons.map((l) => `• ${l}`).join("\n")
                  : "";
                const text = story.chapters && story.chapters.length > 0
                  ? `${story.nameAr}\n\n${story.chapters.map(c => `【${c.title}】\n${c.content}`).join('\n\n')}${lessons}`
                  : `${story.nameAr}\n\n${story.fullStory ?? story.summary}${lessons}`;
                await shareOrCopy(text);
              }}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 min-h-[44px] rounded-full transition-all"
              style={{ background: "var(--stroke)", color: "var(--fg)", border: "1px solid var(--stroke)", opacity: 0.7 }}
            >
              <Share2 size={13} aria-hidden="true" />
              مشاركة
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onToggleBookmark(story.id); }}
              aria-pressed={bookmarked}
              aria-label={bookmarked ? "إلغاء حفظ القصة" : "حفظ القصة"}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 min-h-[44px] rounded-full transition-all"
              style={bookmarked
                ? { background: "color-mix(in srgb, var(--accent) 18%, transparent)", color: "var(--accent)", border: "1px solid color-mix(in srgb, var(--accent) 35%, transparent)" }
                : { background: "var(--stroke)", color: "var(--fg)", border: "1px solid var(--stroke)", opacity: 0.7 }}
            >
              {bookmarked ? <BookmarkCheck size={13} aria-hidden="true" /> : <Bookmark size={13} aria-hidden="true" />}
              {bookmarked ? "محفوظة" : "حفظ"}
            </button>
          </div>
        </Expand>
    </div>
  );
}

export function ProphetStoriesPage() {
  const navigate = useNavigate();
  useScrollRestoration();
  const [query, setQuery] = React.useState("");
  const [showBookmarksOnly, setShowBookmarksOnly] = React.useState(false);
  const [bookmarks, setBookmarks] = React.useState<Set<string>>(() => loadStoryBookmarks());

  const toggleBookmark = React.useCallback((id: string) => {
    const wasBookmarked = bookmarks.has(id);
    setBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); }
      else { next.add(id); }
      saveStoryBookmarks(next);
      return next;
    });
    if (wasBookmarked) { toast.success("تمت إزالة الحفظ"); }
    else { toast.success("تم الحفظ ✓"); }
  }, [bookmarks]);

  const filtered = React.useMemo(() => {
    let list = PROPHET_STORIES;
    if (showBookmarksOnly) list = list.filter((s) => bookmarks.has(s.id));
    if (!query.trim()) return list;
    const q = query.trim();
    return list.filter((s) =>
      s.nameAr.includes(q) ||
      s.summary.includes(q) ||
      (s.lessons ?? []).some((l) => l.includes(q))
    );
  }, [query, showBookmarksOnly, bookmarks]);

  return (
    <div dir="rtl" className="min-h-screen-safe pb-32 page-enter">
      {/* Header Card */}
      <div className="px-4 pt-4">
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
                  <span className="text-lg" aria-hidden="true"><SkyIcon>📜</SkyIcon></span>
                  <div className="text-xs opacity-60">قصص الأنبياء</div>
                </div>
                <h1 className="text-xl font-semibold" style={{ color: ink("#f59e0b") }}>قصص الأنبياء</h1>
                <div className="text-sm opacity-70 mt-1">{arNum(filtered.length)} من {arNum(PROPHET_STORIES.length)} نبيًا</div>
              </div>
              <button
                type="button"
                onClick={() => setShowBookmarksOnly((v) => !v)}
                aria-pressed={showBookmarksOnly}
                className="mt-1 p-2 rounded-xl transition-all min-w-[44px] min-h-[44px] flex items-center justify-center"
                style={showBookmarksOnly
                  ? { background: "rgba(245,158,11,0.2)", color: "#f59e0b" }
                  : { background: "var(--card)", color: "var(--fg)" }}
                aria-label="المحفوظة"
              >
                <Bookmark size={17} aria-hidden="true" />
              </button>
            </div>
            {/* Search */}
            <div className="relative" role="search" aria-label="بحث في قصص الأنبياء">
              <Search size={14} aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
              <input
                type="search"
                dir="rtl"
                placeholder="ابحث باسم النبي أو الدرس…"
                aria-label="بحث في قصص الأنبياء"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="none"
                className="w-full h-9 pr-8 pl-8 rounded-2xl text-sm outline-hidden"
                style={{ background: "var(--card)", color: "var(--fg)", border: "1px solid var(--stroke)" }}
              />
              {query && (
                <button type="button" aria-label="مسح البحث" onClick={() => setQuery("")} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-80">
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Visually hidden live region for search count */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {query ? `نتائج البحث: ${arCount(filtered.length, { one: "قصة", two: "قصتان", few: "قصص" })}` : null}
      </div>
      {/* Stories */}
      <div className="px-4 pt-4 stack-y-3" role="list" aria-label="قائمة قصص الأنبياء">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-1 py-10 opacity-50 text-sm" style={{ color: "var(--fg)" }}>
            {showBookmarksOnly ? (
            <>
              <span>لا توجد قصص محفوظة</span>
              <span className="text-xs opacity-70"><SkyText>انقر 🔖 على أي قصة لتحفظها</SkyText></span>
            </>
          ) : query ? (
            <>
              <span>لا توجد نتائج</span>
              <span className="text-xs opacity-70">جرّب كلمة مختلفة</span>
            </>
          ) : (
            <span>لا توجد نتائج</span>
          )}
          </div>
        ) : filtered.map((story) => (
          <StoryCard
            key={story.id}
            story={story}
            bookmarked={bookmarks.has(story.id)}
            onToggleBookmark={toggleBookmark}
          />
        ))}
      </div>
    </div>
  );
}
