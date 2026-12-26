/**
 * «ميزان التجويد»: read aloud, and the tajweed model on the device says what it heard in
 * every word. Choose what to read, a passage of a surah or a page, and whether the text is
 * in sight; then see your past readings. For what is held from memory there is
 * «الحفظ والتسميع» (src/hifz2).
 */
import * as React from "react";
import { Select } from "@/components/ui/Pickers";
import { useNavigate } from "react-router-dom";
import { AlignRight, ArrowLeft, BookOpen, Mic, RotateCcw } from "lucide-react";
import { useQ2Meta } from "../hooks";
import { useQ2Store } from "../store";
import { pageOf } from "../data/meta";
import { arDigits } from "../data/arabic";
import { Q2Error, Q2Loading } from "../components/ui";
import { Rosette } from "../components/Mishkat";
import type { TasmeeMode } from "../tasmee/types";
import { TajweedEngineCard } from "../tasmee/TajweedEngineCard";
import { useEngineInstalled } from "../tasmee/useEngineInstalled";
import { NumberField } from "@/components/ui/NumberField";

type What = "surah" | "page";

const MODES: Array<{ id: TasmeeMode; label: string; hint: string }> = [
  { id: "shown", label: "ظاهر", hint: "تقرأ من المصحف" },
  { id: "hidden", label: "مخفي", hint: "تقرأ من حفظك" },
];
const VIEWS = [
  ["madina", BookOpen, "على مصحف المدينة", "الصفحة كما طُبعت"],
  ["text", AlignRight, "نصًّا متصلًا", "الآيات متتابعة بخط كبير"],
] as const;

/** Two or more things to choose from, side by side. */
function Choices<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (x: T) => void; options: Array<{ id: T; label: string; hint: string; Icon?: typeof BookOpen }> }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 10 }} role="radiogroup" aria-label={label}>
      {options.map(({ id, label: name, hint, Icon }) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} className={`q2-card q2-press${value === id ? " is-on" : ""}`} style={{ padding: "12px 10px", textAlign: "center", borderColor: value === id ? "var(--q2-green)" : undefined }} onClick={() => onChange(id)}>
          {Icon ? <Icon size={18} aria-hidden="true" style={{ color: value === id ? "var(--q2-green)" : undefined }} /> : null}
          <b style={{ display: "block", fontFamily: "var(--q2-display)", fontWeight: 600, marginTop: Icon ? 4 : 0, color: value === id ? "var(--q2-green)" : undefined }}>{name}</b>
          <span className="q2-small">{hint}</span>
        </button>
      ))}
    </div>
  );
}

export default function Q2Tajweed() {
  const navigate = useNavigate();
  const meta = useQ2Meta();
  const lastRead = useQ2Store((s) => s.lastRead);
  const all = useQ2Store((s) => s.tasmeeLog);
  const view = useQ2Store((s) => s.prefs.tasmeeView ?? "madina");
  const setPrefs = useQ2Store((s) => s.setPrefs);
  const [installed, refresh] = useEngineInstalled();
  const [what, setWhat] = React.useState<What>("surah");
  const [mode, setMode] = React.useState<TasmeeMode>("shown");
  const [surah, setSurah] = React.useState(lastRead?.s ?? 1);
  const [from, setFrom] = React.useState(1);
  const [to, setTo] = React.useState(7);
  const [page, setPage] = React.useState<number | null>(null);
  const log = React.useMemo(() => all.filter((e) => e.target.startsWith("/quran/tajweed/")), [all]);

  if (meta.isError) return <Q2Error label="تعذّر تحميل المصحف." />;
  if (!meta.data) return <Q2Loading of="cards" />;
  const m = meta.data;
  const count = m.surahs[surah - 1]!.ayahs;
  const f = Math.min(Math.max(1, from), count);
  const t = Math.min(Math.max(f, to), count);
  const p = page ?? (lastRead ? pageOf(m, lastRead.s, lastRead.a) : 1);
  const start = () => navigate(`/quran/tajweed/session?${what === "surah" ? `s=${surah}&from=${f}&to=${t}` : `page=${p}`}&mode=${mode}`);

  return (
    <main className="q2-main">
      <div className="q2-card" style={{ padding: "14px 16px 16px" }}>
        <h1 className="q2-h1" style={{ fontSize: 27 }}>ميزان التجويد</h1>
        <p className="q2-soft" style={{ fontSize: 14.5, lineHeight: 1.9, marginTop: 4 }}>
          اقرأ بصوتك، ويزن أثر كل كلمة: مدودها وغننها وقلقلتها، وتفخيمها وترقيقها. ثم تسمع نطقك ونطق القارئ لها.
        </p>
      </div>

      <section className="q2-section">
        <TajweedEngineCard onChange={refresh} />
      </section>

      <section className="q2-section">
        <div className="q2-section-title"><Rosette size={14} /> ماذا تقرأ؟</div>
        <div className="q2-chips" style={{ marginTop: 10 }} role="tablist">
          {([["surah", "مقطع من سورة"], ["page", "صفحة"]] as Array<[What, string]>).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={what === id} className={`q2-chip q2-press${what === id ? " is-on" : ""}`} onClick={() => setWhat(id)}>
              {label}
            </button>
          ))}
        </div>

        {what === "surah" ? (
          <div className="q2-card" style={{ padding: 14, marginTop: 10, display: "grid", gap: 10 }}>
            <Select className="q2-input" title="اختر السورة" value={surah} onChange={(e) => { const s = Number(e.target.value); setSurah(s); setFrom(1); setTo(Math.min(7, m.surahs[s - 1]!.ayahs)); }} aria-label="السورة">
              {m.surahs.map((x, i) => (
                <option key={i} value={i + 1}>{arDigits(i + 1)}. {x.name} ({arDigits(x.ayahs)} آية)</option>
              ))}
            </Select>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label className="q2-small">من الآية
                <NumberField className="q2-input" min={1} max={count} value={f} onChange={(e) => setFrom(Number(e.target.value) || 1)} />
              </label>
              <label className="q2-small">إلى الآية
                <NumberField className="q2-input" min={f} max={count} value={t} onChange={(e) => setTo(Number(e.target.value) || f)} />
              </label>
            </div>
            <button type="button" className="q2-link" onClick={() => { setFrom(1); setTo(count); }}>السورة كاملة ({arDigits(count)} آية)</button>
          </div>
        ) : (
          <div className="q2-card" style={{ padding: 14, marginTop: 10 }}>
            <label className="q2-small">رقم الصفحة (١–٦٠٤)
              <NumberField className="q2-input" min={1} max={604} value={p} onChange={(e) => setPage(Math.min(604, Math.max(1, Number(e.target.value) || 1)))} />
            </label>
          </div>
        )}
      </section>

      <section className="q2-section">
        <div className="q2-section-title"><Rosette size={14} /> كيف يظهر النص؟</div>
        <Choices label="كيف يظهر النص" value={mode} onChange={setMode} options={MODES} />
        <Choices label="أين تقرأ" value={view} onChange={(id) => setPrefs({ tasmeeView: id })} options={VIEWS.map(([id, Icon, label, hint]) => ({ id, Icon, label, hint }))} />
      </section>

      <button type="button" className="q2-btn q2-press" style={{ width: "100%", marginTop: 20, minHeight: 54, fontSize: 16 }} disabled={installed === false} onClick={start}>
        <Mic size={19} aria-hidden="true" /> ابدأ القراءة
      </button>
      {installed === false ? <p className="q2-small" style={{ textAlign: "center", marginTop: 8 }}>نزّل محرك التجويد أولًا، من أعلى الصفحة.</p> : null}

      <section className="q2-section">
        <button type="button" className="q2-card q2-press" style={{ display: "flex", alignItems: "center", gap: 14, width: "100%", padding: 16, textAlign: "start" }} onClick={() => navigate("/quran/hifz")}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: "block", fontFamily: "var(--q2-display)" }}>تسمّع من حفظك؟</b>
            <span className="q2-small">«الحفظ والتسميع» يعرف أين أنت، وينبّهك إن زللت</span>
          </span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
      </section>

      {log.length ? (
        <section className="q2-section">
          <div className="q2-section-title"><Rosette size={14} /> قراءاتك الأخيرة</div>
          <div className="q2-card" style={{ marginTop: 10 }}>
            {log.slice(0, 8).map((e) => (
              <button key={e.at} type="button" className="q2-row q2-press" onClick={() => navigate(e.target)}>
                <span style={{ flex: 1 }}>
                  <b style={{ display: "block" }}>{e.label}</b>
                  <span className="q2-small">
                    {new Date(e.at).toLocaleDateString("ar-u-nu-arab", { day: "numeric", month: "long" })}، {arDigits(e.clean ?? 0)} كلمة بلا ملاحظة من {arDigits(e.said)}
                  </span>
                </span>
                <RotateCcw size={15} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
