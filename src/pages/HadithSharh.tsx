/**
 * الموسوعة الحديثية الميسرة — scholarly hadith commentary, in-app.
 *
 * Browse: sections → hadith titles → the full hadith with grade, الشرح,
 * الفوائد, and غريب الألفاظ — served verbatim from the Encyclopedia of
 * Translated Prophetic Hadiths (hadeethenc.com) with attribution, cached
 * for offline revisits, plus a way to «اسأل أثر».
 */
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, BookOpenText, ChevronLeft, Search, Share2, Sparkles, WifiOff } from "lucide-react";


import {
  fetchSharhChildren,
  fetchSharhHadith,
  fetchSharhList,
  fetchSharhRoots,
  loadBundledSharhList,
  type SharhCategory,
  type SharhHadith,
  type SharhListItem,
} from "@/lib/hadithSharhAPI";
import { verdictColor } from "@/lib/dorarTakhrij";
import { westernToArabicDigits } from "@/lib/formatNumber";
import { HADITH, countAr } from "@/lib/arabicCount";
import { shareOrCopy } from "@/lib/shareTargets";
import { foldHadithSearch } from "@/lib/fullHadithSearch";
import { clearInk } from "@/lib/ink";
import { goBack, usePageMode } from "@/lib/backStack";


/** The levels of the page. `up` is the one it was opened from: back leads there (none for a hadith a link opened). */
type View =
  | { kind: "roots"; up?: undefined }
  | { kind: "category"; root: SharhCategory; up: View }
  | { kind: "list"; category: SharhCategory; up: View }
  | { kind: "hadith"; id: string; up?: View };

export function HadithSharhPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [view, setView] = React.useState<View>(() => {
    const hid = searchParams.get("h");
    return hid ? { kind: "hadith", id: hid } : { kind: "roots" };
  });
  const [loading, setLoading] = React.useState(false);
  const [offline, setOffline] = React.useState(false);

  const [roots, setRoots] = React.useState<SharhCategory[]>([]);
  const [children, setChildren] = React.useState<SharhCategory[]>([]);
  const [items, setItems] = React.useState<SharhListItem[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(false);
  const [hadith, setHadith] = React.useState<SharhHadith | null>(null);
  const viewRequestId = React.useRef(0);

  // The explanations that ship with the app: searchable, and shown first offline.
  const [bundled, setBundled] = React.useState<Array<{ id: string; title: string; text: string; folded: string }>>([]);
  const [q, setQ] = React.useState("");
  React.useEffect(() => {
    let alive = true;
    void loadBundledSharhList().then((list) => {
      if (alive) setBundled(list.map((x) => ({ ...x, folded: foldHadithSearch(`${x.title} ${x.text}`) })));
    });
    return () => {
      alive = false;
    };
  }, []);
  const term = foldHadithSearch(q);
  const bundledShown = React.useMemo(() => {
    if (term.length >= 2) return bundled.filter((x) => x.folded.includes(term)).slice(0, 60);
    return offline && roots.length === 0 ? bundled.slice(0, 60) : [];
  }, [bundled, term, offline, roots.length]);

  const run = React.useCallback(async (task: () => Promise<void>, isCurrent: () => boolean = () => true) => {
    setLoading(true);
    setOffline(false);
    try {
      await task();
    } catch {
      if (isCurrent()) setOffline(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, []);

  // Load per view (once: a view that has loaded is as it was when the page is come back to)
  const loaded = React.useRef<View | null>(null);
  React.useEffect(() => {
    if (loaded.current === view) return;
    const requestId = ++viewRequestId.current;
    const isCurrent = () => viewRequestId.current === requestId;
    const load = (task: () => Promise<void>) => void run(async () => {
      await task();
      if (isCurrent()) loaded.current = view;
    }, isCurrent);

    if (view.kind === "roots") {
      setChildren([]);
      load(async () => {
        const nextRoots = await fetchSharhRoots();
        if (isCurrent()) setRoots(nextRoots);
      });
    } else if (view.kind === "category") {
      setChildren([]);
      load(async () => {
        const kids = await fetchSharhChildren(view.root.id);
        if (!isCurrent()) return;
        if (kids.length === 0) {
          // Leaf root — jump straight to its hadith list
          setView({ kind: "list", category: view.root, up: view.up });
          return;
        }
        setChildren(kids);
      });
    } else if (view.kind === "list") {
      setItems([]);
      setPage(1);
      load(async () => {
        const p = await fetchSharhList(view.category.id, 1);
        if (!isCurrent()) return;
        setItems(p.items);
        setHasMore(p.hasMore);
      });
    } else if (view.kind === "hadith") {
      setHadith(null);
      load(async () => {
        const nextHadith = await fetchSharhHadith(view.id);
        if (isCurrent()) setHadith(nextHadith);
      });
    }
    return () => {
      if (viewRequestId.current === requestId) viewRequestId.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const loadMore = React.useCallback(() => {
    if (view.kind !== "list") return;
    const next = page + 1;
    const requestId = viewRequestId.current;
    const isCurrent = () => viewRequestId.current === requestId;
    void run(async () => {
      const p = await fetchSharhList(view.category.id, next);
      if (!isCurrent()) return;
      setItems((prev) => [...prev, ...p.items]);
      setHasMore(p.hasMore);
      setPage(next);
    }, isCurrent);
  }, [view, page, run]);

  const share = React.useCallback(async (h: SharhHadith) => {
    const text = `${h.hadeeth}\n\n${h.attribution} — ${h.grade}\n\nالشرح: ${h.explanation}\n\nمن موسوعة الأحاديث النبوية`;
    try {
      await shareOrCopy(text);
    } catch { /* user cancelled */ }
  }, []);

  // Back goes one level up before it leaves the page.
  const { up } = view;
  usePageMode(up !== undefined, () => {
    if (up) setView(up);
  });

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-4" dir="rtl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button type="button" onClick={goBack} aria-label="رجوع" data-page-back=""
          className="rounded-xl border border-(--stroke) bg-(--card) p-2.5 hover:bg-(--card-2) transition">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <h1 className="text-lg font-bold">شروح الأحاديث</h1>
          <p className="truncate text-xs text-(--muted-2)">
            شرح ميسّر مُراجَع لكل حديث
          </p>
        </div>
      </div>

      {offline ? (
        <div className="mt-5 flex items-center gap-3 rounded-2xl border border-(--stroke) bg-(--card) p-4 text-sm text-(--muted)">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          تعذّر الاتصال. ما فتحته سابقًا متاح دون إنترنت، وأعد المحاولة لاحقًا.
        </div>
      ) : null}

      {loading && !hadith && items.length === 0 && roots.length === 0 && children.length === 0 ? (
        <div className="py-16 text-center text-sm opacity-60">جارٍ التحميل…</div>
      ) : null}

      {/* Search in the explanations kept on this device (works offline). */}
      {view.kind === "roots" ? (
        <div className="mt-5 stack-y-2">
          <div className="relative">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--muted)" aria-hidden="true" />
            <input enterKeyHint="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} dir="rtl"
              placeholder={bundled.length ? `ابحث في ${countAr(bundled.length, HADITH)} بشرحها على جهازك…` : "ابحث في الشروح…"}
              aria-label="ابحث في الشروح المحفوظة"
              className="w-full rounded-2xl border border-(--stroke) bg-(--card) py-3 pr-9 pl-3 text-sm outline-hidden focus:border-accent-45" />
          </div>
          {bundledShown.length > 0 && (
            <div className="grid gap-2" role="list" aria-label="شروح محفوظة على جهازك">
              {term.length < 2 && <p className="text-xs font-semibold text-(--muted)">شروح محفوظة على جهازك</p>}
              {bundledShown.map((x) => (
                <button type="button" key={x.id} role="listitem"
                  onClick={() => setView({ kind: "hadith", id: x.id, up: view })}
                  className="rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-start transition hover:bg-(--card-2)">
                  <div className="text-sm font-semibold leading-7 line-clamp-2">{x.title || x.text}</div>
                </button>
              ))}
            </div>
          )}
          {term.length >= 2 && bundledShown.length === 0 && <p className="py-4 text-center text-xs text-(--muted)">لا نتائج في الشروح المحفوظة.</p>}
        </div>
      ) : null}

      {/* Roots */}
      {view.kind === "roots" && term.length < 2 ? (
        <div className="mt-5 grid gap-2">
          {roots.map((c) => (
            <button type="button" key={c.id}
              onClick={() => {
                setChildren([]);
                setView({ kind: "category", root: c, up: view });
              }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3.5 text-start transition hover:bg-(--card-2)">
              <div>
                <div className="text-sm font-semibold">{c.title}</div>
                <div className="mt-0.5 text-[11px] text-(--muted-2)">
                  {countAr(Number(c.hadeeths_count), HADITH)} بشرحها
                </div>
              </div>
              <ChevronLeft className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}

      {/* Category children */}
      {view.kind === "category" ? (
        <div className="mt-5 grid gap-2">
          <div className="text-sm font-bold text-(--accent)">{view.root.title}</div>
          <button type="button"
            onClick={() => setView({ kind: "list", category: view.root, up: view })}
            className="rounded-2xl border border-accent-35 bg-accent-15 px-4 py-3 text-start text-sm font-semibold transition hover:opacity-90">
            كل أحاديث القسم
          </button>
          {children.map((c) => (
            <button type="button" key={c.id}
              onClick={() => setView({ kind: "list", category: c, up: view })}
              className="flex items-center justify-between gap-3 rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-start transition hover:bg-(--card-2)">
              <div>
                <div className="text-sm">{c.title}</div>
                <div className="mt-0.5 text-[11px] text-(--muted-2)">
                  {countAr(Number(c.hadeeths_count), HADITH)}
                </div>
              </div>
              <ChevronLeft className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}

      {/* Hadith list */}
      {view.kind === "list" ? (
        <div className="mt-5 grid gap-2">
          <div className="text-sm font-bold text-(--accent)">{view.category.title}</div>
          {items.map((h) => (
            <button type="button" key={h.id}
              onClick={() => setView({ kind: "hadith", id: h.id, up: view })}
              className="flex items-center justify-between gap-3 rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-start transition hover:bg-(--card-2)">
              <div className="text-sm leading-7">{h.title}</div>
              <BookOpenText className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
            </button>
          ))}
          {hasMore ? (
            <button type="button" onClick={loadMore} disabled={loading}
              className="mt-1 rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm font-semibold transition hover:bg-(--card-2) disabled:opacity-50">
              {loading ? "جارٍ التحميل…" : "المزيد من الأحاديث"}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Hadith detail */}
      {view.kind === "hadith" && hadith ? (
        <article className="mt-5 stack-y-4">
          <div className="rounded-2xl border border-(--stroke) bg-(--card) p-5">
            <p className="arabic-text text-base font-medium leading-9">{hadith.hadeeth}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-accent-15 px-2.5 py-0.5 text-xs font-bold text-(--accent)">
                {hadith.attribution}
              </span>
              {hadith.grade ? (
                <span className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                  style={{ background: verdictColor(hadith.grade) + "22", color: clearInk(verdictColor(hadith.grade)) }}>
                  {hadith.grade}
                </span>
              ) : null}
              <span className="ms-auto flex items-center gap-1">
                <button type="button" onClick={() => void share(hadith)} aria-label="مشاركة"
                  className="rounded-lg p-1.5 opacity-60 transition hover:opacity-100">
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" aria-label="تدبر بالذكاء"
                  onClick={() => navigate(`/ask?straight=1&ask=${encodeURIComponent(
                    `قرأت هذا الحديث وشرحه في الموسوعة، ساعدني أن أعيشه عمليًا هذا الأسبوع بخطوات محددة تناسب حالي:\n«${hadith.hadeeth.slice(0, 500)}» — ${hadith.attribution}`
                  )}`)}
                  className="rounded-lg p-1.5 text-(--accent) opacity-80 transition hover:opacity-100">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </button>
              </span>
            </div>
          </div>

          {hadith.words_meanings && hadith.words_meanings.length > 0 ? (
            <div className="rounded-2xl border border-(--stroke) bg-(--card) p-5">
              <h2 className="mb-2 text-sm font-bold text-(--accent)">غريب الألفاظ</h2>
              <dl className="stack-y-1.5 text-sm leading-7">
                {hadith.words_meanings.map((w, i) => (
                  <div key={i} className="flex gap-2">
                    <dt className="shrink-0 font-bold">{w.word}:</dt>
                    <dd className="m-0 text-(--muted)">{w.meaning}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          <div className="rounded-2xl border border-(--stroke) bg-(--card) p-5">
            <h2 className="mb-2 text-sm font-bold text-(--accent)">الشرح</h2>
            <p className="whitespace-pre-wrap text-sm leading-8">{hadith.explanation}</p>
          </div>

          {hadith.hints && hadith.hints.length > 0 ? (
            <div className="rounded-2xl border border-(--stroke) bg-(--card) p-5">
              <h2 className="mb-2 text-sm font-bold text-(--accent)">من فوائد الحديث</h2>
              <ul className="list-inside list-disc stack-y-1.5 text-sm leading-8">
                {hadith.hints.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {hadith.reference ? (
            <div className="rounded-2xl border border-(--stroke) bg-(--card) p-4">
              <h2 className="mb-1 text-xs font-bold text-(--muted)">المراجع</h2>
              <p className="whitespace-pre-wrap text-xs leading-6 text-(--muted-2)">{westernToArabicDigits(hadith.reference)}</p>
            </div>
          ) : null}

        </article>
      ) : null}
    </div>
  );
}
