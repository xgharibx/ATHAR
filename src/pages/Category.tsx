import * as React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Home, AlertTriangle } from "lucide-react";

import { useAdhkarDB } from "@/data/useAdhkarDB";
import { DhikrList } from "@/components/dhikr/DhikrList";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";

import { useNoorStore } from "@/store/noorStore";
import { coerceCount, type DhikrItem } from "@/data/types";
import { useScrollRestoration } from "@/hooks/useScrollRestoration";

export function CategoryPage() {
  const navigate = useNavigate();
  useScrollRestoration();
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, refetch } = useAdhkarDB();
  const customPacks = useNoorStore((s) => s.customPacks);
  const deleteCustomPack = useNoorStore((s) => s.deleteCustomPack);
  const [sp] = useSearchParams();
  const customPack = customPacks.find((p) => p.id === id);

  React.useEffect(() => {
    if (!id) return;
    useNoorStore.getState().setLastVisitedSectionId(id);
  }, [id]);

  // The same list objects for as long as the section is the same, so the
  // cards (which skip redrawing when their dhikr has not changed) are not all
  // redrawn whenever this page is.
  const customItems = React.useMemo<DhikrItem[] | null>(() => customPack
    ? customPack.items.map((it) => ({
      id: it.id,
      text: it.text,
      count: it.count,
      benefit: "",
      source: "",
      source_label: "",
      source_url: "",
      minimal: false,
      count_description: "",
    }))
    : null, [customPack]);
  const section = data?.db.sections.find((s) => s.id === id);
  const sectionItems = React.useMemo(
    () => section?.content.map((i) => ({ ...i, count: coerceCount(i.count) })) ?? [],
    [section],
  );

  const focusIndex = React.useMemo(() => {
    const raw = sp.get("focus");
    if (!raw) return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  }, [sp]);

  if (!id) {
    return (
      <div className="p-6">
        <Card className="p-6">
          <div className="font-semibold">القسم غير موجود</div>
        </Card>
      </div>
    );
  }

  // Custom packs live in the local app store. Resolve them before consulting
  // the bundled catalog so a failed or still-loading catalog cannot hide them.
  if (customPack && customItems) {
    return (
      <DhikrList
        sectionId={customPack.id}
        title={customPack.title}
        items={customItems}
        focusIndex={focusIndex}
        isCustomSection={true}
        onDeleteCategory={() => { deleteCustomPack(customPack.id); navigate("/"); }}
      />
    );
  }

  if (isLoading) return (
    <div className="stack-y-4 page-enter" role="status" aria-label="جارٍ التحميل…">
      <span className="sr-only">جارٍ التحميل…</span>
      <div className="glass-strong rounded-3xl p-5 stack-y-3">
        <div className="skeleton h-3 w-16 rounded-lg" />
        <div className="skeleton h-7 w-48 rounded-xl" />
        <div className="skeleton h-4 w-32 rounded-lg" />
        <div className="skeleton h-2 w-full rounded-full mt-2" />
      </div>
      <div className="glass-strong rounded-3xl p-5 stack-y-4">
        <div className="skeleton h-4 w-full rounded-lg" />
        <div className="skeleton h-4 w-5/6 rounded-lg" />
        <div className="skeleton h-4 w-3/4 rounded-lg" />
        <div className="skeleton h-12 w-full rounded-2xl mt-2" />
      </div>
    </div>
  );
  if (!data) {
    return (
      <div className="p-6">
        <Card className="p-6">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={18} aria-hidden="true" />
            تعذّر تحميل الأذكار
          </div>
          <div className="mt-2 text-sm opacity-70">تحقّق من اتصالك ثم حاول مرة أخرى.</div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => { void refetch(); }}>
              إعادة المحاولة
            </Button>
            <Button variant="ghost" onClick={() => navigate("/")}>
              <Home size={16} aria-hidden="true" />
              العودة
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!section) {
    return (
      <div className="p-6">
        <Card className="p-6">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={18} aria-hidden="true" />
            القسم غير موجود
          </div>
          <div className="mt-2 text-sm opacity-70">قد يكون المعرّف خاطئًا: {id}</div>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => navigate("/")}>
              <Home size={16} aria-hidden="true" />
              العودة
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <DhikrList
      sectionId={section.id}
      title={section.title}
      items={sectionItems}
      focusIndex={focusIndex}
    />
  );
}
