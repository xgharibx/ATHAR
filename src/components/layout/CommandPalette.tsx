import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { Search, Moon, Sun, Sparkles, Download, BookOpen, LibraryBig } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Fuse from "fuse.js";
import toast from "react-hot-toast";

import { useAdhkarDB } from "@/data/useAdhkarDB";
import { useQuranDB } from "@/data/useQuranDB";
import { useIslamicLibraryDB } from "@/data/useIslamicLibraryDB";
import { useNoorStore } from "@/store/noorStore";
import type { NoorTheme } from "@/store/noorStore";
import type { FlatDhikr } from "@/data/types";
import { getSectionIdentity } from "@/lib/sectionIdentity";
import { travelReady } from "@/hifz2/travel";
import { shareFileBlob } from "@/lib/shareTargets";
import { CuratedIcon } from "@/components/hadith/CuratedIcon";
import { useOnBody } from "@/hooks/useOnBody";
import { useBackClose } from "@/lib/backStack";
import { SkyIcon } from "@/components/icons/SkyIcon";
import { Num } from "@/components/ui/Num";
import { upTo } from "@/lib/appHistory";

type Props = {
  open: boolean;
  setOpen: (v: boolean) => void;
};

export function CommandPalette(props: Props) {
  const navigate = useNavigate();
  const { data } = useAdhkarDB();
  const { data: quranData } = useQuranDB();
  const { data: libraryData } = useIslamicLibraryDB();
  const theme = useNoorStore((s) => s.prefs.theme);
  const setPrefs = useNoorStore((s) => s.setPrefs);
  const exportState = useNoorStore((s) => s.exportState);
  const quranLastRead = useNoorStore((s) => s.quranLastRead);
  // Android's back button closes the search first.
  useBackClose(props.open, () => props.setOpen(false));
  useOnBody("sheet", props.open && "open");

  const onQuickBackup = async () => {
    try {
      await travelReady().catch(() => undefined);
      const backup = exportState();
      const result = await shareFileBlob(
        new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
        {
          filename: `ATHAR-نسخة-احتياطية-${backup.exportedAt.slice(0, 10)}.athar`,
          title: "ATHAR نسخة احتياطية",
        },
      );
      if (result === "shared") toast.success("تم فتح خيارات حفظ النسخة الاحتياطية");
      else if (result === "downloaded") toast.success("تم تنزيل النسخة الاحتياطية");
      else if (result === "failed") toast.error("تعذر تصدير النسخة الاحتياطية");
    } catch {
      toast.error("تعذر تصدير النسخة الاحتياطية");
    } finally {
      props.setOpen(false);
    }
  };

  const themeLabel = (t: NoorTheme) => {
    const map: Partial<Record<NoorTheme, string>> = {
      system: "تلقائي",
      dark: "داكن",
      light: "فاتح",
      noor: "نور",
      midnight: "ليلي",
      forest: "غابة",
      bees: "نحل",
      roses: "زهور",
      sapphire: "ياقوت",
      violet: "بنفسجي",
      sunset: "غروب",
      mist: "ضباب",
      bustan: "بستان",
      waraq: "ورق",
      fanous: "فانوس",
      sajjada: "سجادة",
      mihrab: "محراب",
      sama: "سماء",
      layl: "ليل",
      teen: "طين",
      jura: "جرأة",
      andalus: "أندلس",
      sakina: "سكينة",
      shafaq: "شفق",
      mushaf: "مصحف",
      diwan: "الديوان",
      faham: "فحم",
      hadiqa: "حديقة الليل"
    };
    return map[t] ?? "تلقائي";
  };

  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<FlatDhikr[]>([]);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);

  // Normalize Arabic: strip diacritics + unify alef/ta/ya variants for matching
  /* eslint-disable no-misleading-character-class */
  const normalizeArabic = React.useCallback((text: string) =>
    text
      .replace(/[\u064B-\u065F\u0610-\u061A\u06D6-\u06EF\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي"),
  []);
  /* eslint-enable no-misleading-character-class */

  const fuse = React.useMemo(() => {
    if (!data) return null;
    // Map items to include normalized text so diacritic-free queries match diacritical text
    const indexed = data.flat.map((d) => ({ ...d, _norm: normalizeArabic(d.text ?? "") }));
    return new Fuse(indexed, {
      includeScore: true,
      threshold: 0.35,
      keys: ["_norm", "sectionTitle", "sectionId"]
    });
  }, [data, normalizeArabic]);

  // Quran surah fuzzy search index
  const surahFuse = React.useMemo(() => {
    if (!quranData) return null;
    return new Fuse(quranData, {
      includeScore: true,
      threshold: 0.35,
      keys: ["name", "englishName", "id"],
    });
  }, [quranData]);

  const ayahIndex = React.useMemo(() => {
    if (!quranData) return [] as Array<{ surahId: number; surahName: string; ayahIndex: number; text: string; normalized: string }>;
    const arr: Array<{ surahId: number; surahName: string; ayahIndex: number; text: string; normalized: string }> = [];
    for (const surah of quranData) {
      for (let i = 0; i < surah.ayahs.length; i++) {
        const text = surah.ayahs[i] as string;
        arr.push({ surahId: surah.id, surahName: surah.name, ayahIndex: i + 1, text, normalized: normalizeArabic(text) });
      }
    }
    return arr;
  }, [quranData, normalizeArabic]);

  const ayahFuse = React.useMemo(() => {
    if (!ayahIndex.length) return null;
    return new Fuse(ayahIndex, {
      includeScore: true,
      threshold: 0.3,
      keys: ["normalized"],
      minMatchCharLength: 3,
    });
  }, [ayahIndex]);

  const libraryFuse = React.useMemo(() => {
    if (!libraryData) return null;
    return new Fuse(libraryData.flat, {
      includeScore: true,
      threshold: 0.34,
      keys: ["searchText", "arabic", "title", "narrator", "tags", "collectionTitle"],
      minMatchCharLength: 2,
    });
  }, [libraryData]);

  const ayahResults = React.useMemo(() => {
    if (!ayahFuse || query.trim().length < 3) return [] as typeof ayahIndex;
    try { return ayahFuse.search(normalizeArabic(query)).slice(0, 6).map((r) => r.item); }
    catch { return [] as typeof ayahIndex; }
  }, [ayahFuse, query, normalizeArabic]);

  const libraryResults = React.useMemo(() => {
    if (!libraryFuse || query.trim().length < 2) return [];
    try { return libraryFuse.search(normalizeArabic(query)).slice(0, 8).map((r) => r.item); }
    catch { return []; }
  }, [libraryFuse, normalizeArabic, query]);

  const surahResults = React.useMemo(() => {
    if (!surahFuse || !query.trim()) return [] as NonNullable<typeof quranData>;
    try { return surahFuse.search(query).slice(0, 8).map((r) => r.item); }
    catch { return [] as NonNullable<typeof quranData>; }
  }, [surahFuse, query]);

  React.useEffect(() => {
    if (!props.open) setQuery("");
  }, [props.open]);

  React.useEffect(() => {
    if (!fuse || !query.trim()) {
      setResults([]);
      return;
    }
    try {
      const out = fuse.search(normalizeArabic(query)).slice(0, 20).map((r) => r.item);
      setResults(out);
    } catch {
      setResults([]);
    }
  }, [fuse, query, normalizeArabic]);

  const go = (path: string) => {
    if (path === "/") upTo("/");
    else navigate(path);
    props.setOpen(false);
  };

  const ALL_THEMES: NoorTheme[] = ["roses", "noor", "sapphire", "violet", "sunset", "forest", "midnight", "bees", "mist", "bustan", "waraq", "fanous", "sajjada", "mihrab", "sama", "layl", "teen", "jura", "andalus", "sakina", "shafaq", "mushaf", "hadiqa", "dark", "light", "system"];

  const cycleTheme = () => {
    const idx = ALL_THEMES.indexOf(theme);
    const next = ALL_THEMES[(idx + 1) % ALL_THEMES.length] ?? "dark";
    setPrefs({ theme: next });
  };

  return (
    <Dialog.Root open={props.open} onOpenChange={props.setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay
          aria-hidden="true"
          className="palette-back fixed inset-0 z-(--z-sheet) bg-black/40 backdrop-blur-xs"
          onClick={() => props.setOpen(false)}
        />

        <Dialog.Content
          tabIndex={-1}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            restoreFocusRef.current = document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const restoreTarget = restoreFocusRef.current;
            if (restoreTarget?.isConnected) restoreTarget.focus({ preventScroll: true });
          }}
          className="palette-panel fixed left-1/2 top-14 z-(--z-sheet) -translate-x-1/2 w-[92vw] max-w-2xl"
        >
          <Dialog.Title className="sr-only">البحث السريع</Dialog.Title>
        <div className="glass-strong rounded-3xl overflow-hidden border border-(--stroke)">
          <Command className="w-full" shouldFilter={false}>
            <div className="flex items-center gap-3 px-4 py-4 border-b border-(--stroke)">
              <Search size={18} aria-hidden="true" className="opacity-70" />
              <Command.Input
                ref={inputRef}
                value={query}
                onValueChange={setQuery}
                placeholder="ابحث عن ذكر أو سورة أو آية…"
                aria-label="ابحث عن ذكر أو سورة أو آية"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="w-full bg-transparent outline-hidden text-sm placeholder:text-(--muted-2)"
              />
              <kbd className="text-[11px] opacity-40 pointer-events-none shrink-0 font-mono border border-(--stroke) rounded-md px-1.5 py-0.5">Ctrl+K</kbd>
              <kbd className="text-[11px] opacity-40 pointer-events-none shrink-0 font-mono border border-(--stroke) rounded-md px-1.5 py-0.5">esc</kbd>
            </div>

            <Command.List className="max-h-[60vh] overflow-auto py-2">
              <Command.Empty className="px-4 py-6 text-sm opacity-70">
                لا توجد نتائج.
              </Command.Empty>

              {!query.trim() && (
                <>
                  <Command.Group heading="الصفحات" className="px-2">
                    <Item onSelect={() => go("/")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🏠</SkyIcon></span>}>الرئيسية</Item>
                    <Item onSelect={() => go("/quran")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>📖</SkyIcon></span>}>المصحف</Item>
                    <Item onSelect={() => go("/ask")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>✨</SkyIcon></span>}>اسأل أثر</Item>
                    <Item onSelect={() => go("/sebha")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>📿</SkyIcon></span>}>السبحة</Item>
                    <Item onSelect={() => go("/prayer-times")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🕌</SkyIcon></span>}>مواقيت الصلاة</Item>
                    <Item onSelect={() => go("/library")} icon={<LibraryBig size={16} aria-hidden="true" />}>المكتبة الإسلامية</Item>
                    <Item onSelect={() => go("/search")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🔍</SkyIcon></span>}>البحث</Item>
                    <Item onSelect={() => go("/favorites")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>❤️</SkyIcon></span>}>المفضلة</Item>
                    <Item onSelect={() => go("/insights")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>📊</SkyIcon></span>}>الإحصاءات</Item>
                    <Item onSelect={() => go("/leaderboard")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🏆</SkyIcon></span>}>المتصدرون</Item>
                    <Item onSelect={() => go("/settings")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>⚙️</SkyIcon></span>}>الإعدادات</Item>
                  </Command.Group>

                  <Command.Separator className="h-px bg-(--card) my-2" />
                  <Command.Group heading="محتوى وأدلة" className="px-2">
                    <Item onSelect={() => go("/asma")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>✨</SkyIcon></span>}>أسماء الله الحسنى</Item>
                    <Item onSelect={() => go("/duas")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🤲</SkyIcon></span>}>الأدعية المأثورة</Item>
                    <Item onSelect={() => go("/library")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>📚</SkyIcon></span>}>صحيح مسلم والجوامع</Item>
                    <Item onSelect={() => go("/listen")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🎧</SkyIcon></span>}>السماع: القرآن بأصوات القرّاء</Item>
                    <Item onSelect={() => go("/listen/qiyam")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🌙</SkyIcon></span>}>قيام الليل في الحرمين</Item>
                    <Item onSelect={() => go("/listen/tawasheeh")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🎙️</SkyIcon></span>}>التواشيح والابتهالات</Item>
                    <Item onSelect={() => go("/quran-vocab")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>📖</SkyIcon></span>}>مفردات القرآن</Item>
                    <Item onSelect={() => go("/stories")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🕌</SkyIcon></span>}>قصص الأنبياء</Item>
                    <Item onSelect={() => go("/prayer-guide")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>🧎</SkyIcon></span>}>كيفية الصلاة</Item>
                    <Item onSelect={() => go("/wudu")} icon={<span className="text-base" aria-hidden="true"><SkyIcon>💧</SkyIcon></span>}>كيفية الوضوء</Item>
                  </Command.Group>

                  <Command.Separator className="h-px bg-(--card) my-2" />
                  <Command.Group heading="روابط إضافية" className="px-2">
                    <Item onSelect={() => go("/sources")}>المصادر والبيانات</Item>
                  </Command.Group>

                  <Command.Separator className="h-px bg-(--card) my-2" />

                  <Command.Group heading="أوامر سريعة" className="px-2">
                    <Item
                      onSelect={() => {
                        cycleTheme();
                        props.setOpen(false);
                      }}
                      icon={
                        theme === "dark" ? <Moon size={16} aria-hidden="true" /> : theme === "light" ? <Sun size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />
                      }
                    >
                      تبديل المظهر (الحالي: {themeLabel(theme)})
                    </Item>
                    <Item
                      onSelect={() => {
                        void onQuickBackup();
                      }}
                      icon={<Download size={16} aria-hidden="true" />}
                    >
                      نسخ احتياطي سريع
                    </Item>
                    {quranLastRead && (
                      <Item
                        onSelect={() => go(`/quran/read/${quranLastRead.surahId}?a=${quranLastRead.ayahIndex}`)}
                        icon={<BookOpen size={16} aria-hidden="true" />}
                      >
                        <Num>{["تابع قراءة القرآن (آية ", quranLastRead.ayahIndex, " من سورة ", quranLastRead.surahId, ")"]}</Num>
                      </Item>
                    )}
                  </Command.Group>

                  {data?.db?.sections?.length ? (
                    <>
                      <Command.Separator className="h-px bg-(--card) my-2" />
                      <Command.Group heading="الأقسام" className="px-2">
                        {data.db.sections.map((s) => {
                          const identity = getSectionIdentity(s.id);
                          return (
                            <Item key={s.id} onSelect={() => go(`/c/${s.id}`)} icon={<span className="text-base"><SkyIcon art={identity.art}>{identity.icon}</SkyIcon></span>}>
                              {s.title}
                            </Item>
                          );
                        })}
                      </Command.Group>
                    </>
                  ) : null}
                </>
              )}

              {surahResults.length ? (
                <>
                  <Command.Separator className="h-px bg-(--card) my-2" />
                  <Command.Group heading="السور" className="px-2">
                    {surahResults.map((s) => (
                      <Item key={s.id} onSelect={() => go(`/quran/read/${s.id}`)} icon={<span className="text-base" aria-hidden="true"><SkyIcon>📖</SkyIcon></span>}>
                        <span className="arabic-text">{s.name}</span>
                        {s.englishName ? (
                          <span className="text-[11px] opacity-55 block mt-0.5" lang="en">{s.englishName} • {s.id}</span>
                        ) : (
                          <span className="text-[11px] opacity-55 block mt-0.5"><Num>{s.id}</Num></span>
                        )}
                      </Item>
                    ))}
                  </Command.Group>
                </>
              ) : null}

              {ayahResults.length ? (
                <>
                  <Command.Separator className="h-px bg-(--card) my-2" />
                  <Command.Group heading="آيات قرآنية" className="px-2">
                    {ayahResults.map((a) => (
                      <Item key={`${a.surahId}:${a.ayahIndex}`} onSelect={() => go(`/quran/read/${a.surahId}?a=${a.ayahIndex}`)} icon={<span className="text-base"><SkyIcon>🌙</SkyIcon></span>}>
                        <span className="text-[11px] opacity-55 block">{a.surahName}، آية <Num>{a.ayahIndex}</Num></span>
                        <span className="text-sm arabic-text line-clamp-2">{a.text.slice(0, 120)}</span>
                      </Item>
                    ))}
                  </Command.Group>
                </>
              ) : null}

              {libraryResults.length ? (
                <>
                  <Command.Separator className="h-px bg-(--card) my-2" />
                  <Command.Group heading="نتائج داخل المكتبة" className="px-2">
                    {libraryResults.map((entry) => (
                      <Item key={entry.key} onSelect={() => go(`/library/${entry.collectionId}/${entry.id}`)} icon={<CuratedIcon id={entry.collectionId} size={15} />}>
                        <span className="text-sm">{entry.collectionTitle} • {entry.title}</span>
                        <span className="text-[11px] opacity-60 block mt-1 line-clamp-2 arabic-text">
                          {entry.arabic.slice(0, 140)}
                        </span>
                      </Item>
                    ))}
                  </Command.Group>
                </>
              ) : null}

              {results.length ? (
                <>
                  <Command.Separator className="h-px bg-(--card) my-2" />
                  <Command.Group heading="نتائج داخل الأذكار" className="px-2">
                    {results.map((r) => (
                      <Item key={r.key} onSelect={() => go(`/c/${r.sectionId}?focus=${r.index}`)}>
                        <span className="text-sm">{r.sectionTitle}</span>
                        <span className="text-[11px] opacity-60 block mt-1 line-clamp-2">
                          {r.text.slice(0, 140)}
                        </span>
                      </Item>
                    ))}
                  </Command.Group>
                </>
              ) : null}
            </Command.List>
          </Command>
        </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Item(props: { children: React.ReactNode; onSelect: () => void; icon?: React.ReactNode }) {
  return (
    <Command.Item
      onSelect={props.onSelect}
      className="flex items-start gap-2 rounded-2xl px-3 py-2.5 text-sm cursor-pointer select-none data-[selected=true]:bg-accent-12 data-[selected=true]:text-(--accent) min-h-[44px]"
    >
      <span className="mt-0.5 opacity-70">{props.icon}</span>
      <div className="min-w-0">{props.children}</div>
    </Command.Item>
  );
}
