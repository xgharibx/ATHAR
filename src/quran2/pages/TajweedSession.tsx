/**
 * «ميزان التجويد» — a passage read aloud, and what the tajweed model on the device
 * (tajweed/engine.ts) heard in it: every word gets its remarks (madd, ghunnah,
 * qalqalah, ikhfa, iqlab, idgham, tafkhim and tarqiq, clear mistakes), with your own
 * voice and the reciter's for the same word. While you read, the engine follows the
 * words itself (tajweed/follow.ts): every second or two it hears the last seconds and
 * finds them in the passage; the word you are on glows like the lamp.
 *
 * The text is in sight, or hidden for whoever reads from memory. What was forgotten
 * is not its business: that is «الحفظ والتسميع» (src/hifz2).
 */
import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { AlignRight, ArrowRight, BookOpen, Cpu, Mic, RotateCcw, Square, Volume2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { useQ2Meta, useQ2Text } from "../hooks";
import { useQ2Store } from "../store";
import { pageRange, refFromIndex } from "../data/meta";
import { parseAyahList } from "../hifz/ayahList";
import { arDigits } from "../data/arabic";
import { useReciterWord } from "../tasmee/useReciterWord";
import { readMode } from "../tasmee/types";
import { Q2Error, Q2Loading, Q2Sheet } from "../components/ui";
import { QuranPrint } from "../components/QuranPrint";
import { startCapture, type Capture } from "../tajweed/capture";
import { judgeRecitation, prepareEngine, startFollowing } from "../tajweed/engine";
import { wordAt } from "../tajweed/follow";
import { ourWord } from "../tajweed/pieces";
import { playPcm, stopPcm } from "../tajweed/playback";
import { engineHeardWord, type AyahVerdict, type JudgedWord } from "../tajweed/analyse";
import { TajweedEngineCard } from "../tasmee/TajweedEngineCard";
import { TasmeeMadina, type WordLook } from "../tasmee/TasmeeMadina";
import { useEngineInstalled } from "../tasmee/useEngineInstalled";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { goBack } from "@/lib/backStack";

type Ayah = { s: number; a: number; words: Array<{ n: number; text: string; after?: string }>; before?: string };
type Phase = "ready" | "listening" | "judging" | "done";

/** What a remark is about, for the summary. */
function noteGroup(rule: string): "madd" | "ghunnah" | "qalqalah" | "shadda" | "tafkheem" | "jali" {
  if (rule.includes("Madd") || rule === "madd_added") return "madd";
  if (rule === "tafkheem_or_taqeeq") return "tafkheem";
  if (["ghunnah", "idgham_ghunnah", "ikhfa", "iqlab", "idgham"].includes(rule)) return "ghunnah";
  if (rule === "qalqalah") return "qalqalah";
  if (rule === "shadda") return "shadda";
  return "jali";
}
const GROUP_NAMES = { madd: "المدود", ghunnah: "الغنن والنون الساكنة", qalqalah: "القلقلة", shadda: "الشدة", tafkheem: "التفخيم والترقيق", jali: "أخطاء النطق" } as const;

/** A word's verdicts (a word recited twice, after a stop, has two), merged. */
type WordVerdict = { notes: JudgedWord["notes"]; madd: JudgedWord["madd"]; at: [number, number] | null; skipped: boolean; match: number };
function byWord(verdicts: AyahVerdict[]): Map<string, WordVerdict> {
  const out = new Map<string, WordVerdict>();
  for (const v of verdicts) {
    for (const w of v.words) {
      const key = `${v.s}:${v.a}:${ourWord(v.s, v.a, w.index)}`;
      const old = out.get(key);
      const skipped = w.notes.some((n) => n.rule === "word");
      if (!old) {
        out.set(key, { notes: [...w.notes], madd: [...w.madd], at: w.at, skipped, match: w.match });
        continue;
      }
      old.match = Math.max(old.match, w.match);
      // Said again after a stop: the second time counts when the first was skipped; notes are kept once each.
      for (const n of w.notes) if (!old.notes.some((x) => x.msg === n.msg)) old.notes.push(n);
      if (old.skipped && !skipped) {
        old.notes = old.notes.filter((n) => n.rule !== "word");
        old.skipped = false;
        old.at = w.at;
      }
      old.madd.push(...w.madd.filter((m) => !old.madd.some((x) => x.rule === m.rule && x.heard === m.heard)));
    }
  }
  return out;
}

export default function Q2TajweedSession() {
  const [params, setParams] = useSearchParams();
  const text = useQ2Text();
  const meta = useQ2Meta();
  const reciter = useQ2Store((s) => s.prefs.reciter);
  const logTasmee = useQ2Store((s) => s.logTasmee);
  const mode = readMode(params.get("mode"));
  // On the Madina mushaf's pages (the default), or as flowing text.
  const viewPref = useQ2Store((s) => s.prefs.tasmeeView ?? "madina");
  const view = params.get("view") === "text" ? "text" : params.get("view") === "madina" ? "madina" : viewPref;
  const voice = useReciterWord(reciter);

  // The passage: a page, or ayahs from…to of a surah.
  const passage = React.useMemo((): { ayahs: Ayah[]; label: string } | null => {
    if (!text.data || !meta.data) return null;
    const m = meta.data;
    // Ayahs from anywhere in the mushaf, in the order given.
    const list = parseAyahList(params.get("ayahs"), m);
    if (list.length) {
      const ayahs = list.map(({ s, a }) => {
        const ay = text.data!.surahs[s - 1]!.ayahs[a - 1]!;
        return { s, a, words: ay.words, before: ay.before };
      });
      return { ayahs, label: list.length === 1 ? `${m.surahs[list[0]!.s - 1]!.name} ${arDigits(list[0]!.a)}` : `${arDigits(list.length)} آيات` };
    }
    const page = Number(params.get("page"));
    if (page >= 1 && page <= 604) {
      const [first, last] = pageRange(m, page);
      const ayahs: Ayah[] = [];
      for (let i = first; i <= last; i++) {
        const [s, a] = refFromIndex(m, i);
        const ay = text.data.surahs[s - 1]!.ayahs[a - 1]!;
        ayahs.push({ s, a, words: ay.words, before: ay.before });
      }
      return { ayahs, label: `الصفحة ${arDigits(page)}` };
    }
    const s = Math.min(114, Math.max(1, Number(params.get("s")) || 1));
    const count = m.surahs[s - 1]!.ayahs;
    const from = Math.min(count, Math.max(1, Number(params.get("from")) || 1));
    const to = Math.min(count, Math.max(from, Number(params.get("to")) || from));
    const ayahs = text.data.surahs[s - 1]!.ayahs.slice(from - 1, to).map((ay) => ({ s, a: ay.a, words: ay.words, before: ay.before }));
    return { ayahs, label: `${m.surahs[s - 1]!.name} ${arDigits(from)}${to > from ? `–${arDigits(to)}` : ""}` };
  }, [text.data, meta.data, params]);

  const flat = React.useMemo(() => passage?.ayahs.flatMap((ay) => ay.words.map((w) => ({ key: `${ay.s}:${ay.a}:${w.n}`, text: w.text }))) ?? [], [passage]);
  // Where each ayah's words start in the flat list.
  const offsets = React.useMemo(() => {
    const out: number[] = [];
    let n = 0;
    for (const ay of passage?.ayahs ?? []) {
      out.push(n);
      n += ay.words.length;
    }
    return out;
  }, [passage]);
  const [phase, setPhase] = React.useState<Phase>("ready");
  // Nobody touches the screen while reading aloud: it stays on.
  useKeepScreenAwake(true, { idleMinutes: phase === "listening" ? null : undefined });
  const [marks, setMarks] = React.useState<Array<"ok" | "missed" | undefined>>([]);
  const [position, setPosition] = React.useState(0);
  const [hinted, setHinted] = React.useState<Set<number>>(() => new Set());
  const finishing = React.useRef(false);
  // The engine's microphone has picked up nothing for a while (a muted or blocked microphone).
  const [micSilent, setMicSilent] = React.useState(false);
  // The tajweed engine: the recitation as samples, then the verdicts.
  const [engineReady, refreshEngine] = useEngineInstalled();
  const setPrefs = useQ2Store((s) => s.setPrefs);
  const capture = React.useRef<Capture | null>(null);
  const samples = React.useRef<Float32Array | null>(null);
  const [verdicts, setVerdicts] = React.useState<Map<string, WordVerdict> | null>(null);
  const [judged, setJudged] = React.useState(0);
  const [meter, setMeter] = React.useState<{ level: number; seconds: number }>({ level: 0, seconds: 0 });
  const [opened, setOpened] = React.useState<{ s: number; a: number; n: number; text: string } | null>(null);
  const [following, setFollowing] = React.useState(false);
  const [hasSamples, setHasSamples] = React.useState(false);
  // The engine following live: which session it belongs to (a new start or the end stops it), and its timer.
  const followSession = React.useRef(0);
  const followTimer = React.useRef(0);

  // The engine loads while the reciter gets ready, so it follows from the first word.
  React.useEffect(() => {
    if (engineReady) prepareEngine();
  }, [engineReady]);
  React.useEffect(() => () => {
    followSession.current++;
    window.clearTimeout(followTimer.current);
    void capture.current?.stop();
    stopPcm();
  }, []);
  // The level of the voice while the engine listens.
  React.useEffect(() => {
    if (phase !== "listening") return;
    let lastLoud = performance.now();
    const id = window.setInterval(() => {
      const c = capture.current;
      if (!c) return;
      const level = c.level();
      setMeter({ level, seconds: c.seconds() });
      if (level > 0.05) lastLoud = performance.now();
      setMicSilent(c.seconds() > 6 && performance.now() - lastLoud > 6000);
    }, 200);
    return () => window.clearInterval(id);
  }, [phase]);
  // Keep the word you are on in view.
  React.useEffect(() => {
    if (phase !== "listening") return;
    document.getElementById(`q2-tw-${position}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [position, phase]);

  const finish = React.useCallback(async () => {
    if (finishing.current) return;
    const c = capture.current;
    if (!c || !passage) return;
    finishing.current = true;
    followSession.current++;
    window.clearTimeout(followTimer.current);
    capture.current = null;
    // The engine hears the whole of it, on the device.
    setPhase("judging");
    setJudged(0);
    try {
      const audio = await c.stop();
      samples.current = audio;
      setHasSamples(true);
      const ayahs = passage.ayahs.map((ay) => ({ s: ay.s, a: ay.a }));
      const v = byWord(await judgeRecitation(audio.slice(), ayahs, (done, total) => setJudged(done / total)));
      setVerdicts(v);
      // A word is said when the engine heard it said (not just sounds laid on it).
      const final = flat.map((w) => (engineHeardWord(v.get(w.key)) ? ("ok" as const) : ("missed" as const)));
      setMarks(final);
      const said = final.filter((x) => x === "ok").length;
      const clean = flat.filter((w) => { const x = v.get(w.key); return x && !x.skipped && !x.notes.length; }).length;
      if (said) logTasmee({ at: Date.now(), label: passage.label, target: `/quran/tajweed/session?${params.toString()}`, said, total: flat.length, missed: [], clean });
    } catch {
      toast.error("تعذّر وزن التجويد هذه المرة. أعد المحاولة.");
    }
    setPhase("done");
    finishing.current = false;
  }, [flat, passage, logTasmee, params]);

  /**
   * The engine follows the words itself: every second or two it hears the last
   * six seconds and finds them in the passage; the word reached glows, the
   * words before it turn green. (What was really said, the verdict tells at the end.)
   */
  const followWithEngine = async () => {
    const c = capture.current;
    if (!c || !passage) return;
    const session = ++followSession.current;
    const alive = () => followSession.current === session && capture.current === c;
    let f: Awaited<ReturnType<typeof startFollowing>>;
    try {
      f = await startFollowing(passage.ayahs.map((ay) => ({ s: ay.s, a: ay.a })));
    } catch {
      return;
    }
    if (!alive()) return;
    const index = new Map(flat.map((w, i) => [w.key, i]));
    const toFlat = f.words.map((w) => index.get(w.key) ?? -1);
    let at = 0;
    let reached = -1;
    setFollowing(true);
    const loop = async () => {
      if (!alive()) return;
      if (c.seconds() < 1.5) {
        followTimer.current = window.setTimeout(() => void loop(), 400);
        return;
      }
      const t0 = performance.now();
      const heard = await f.step(c.tail(6), at).catch(() => null);
      if (!alive()) return;
      if (heard !== null) {
        at = Math.max(at, heard.to);
        const fi = toFlat[wordAt(f.words, at)] ?? -1;
        if (fi > reached) {
          reached = fi;
          // Green only for the words heard in these seconds; a stretch left out stays for the verdict to tell.
          const first = toFlat[wordAt(f.words, heard.from + 1)] ?? 0;
          setMarks((m) => {
            const next = [...m];
            for (let i = Math.max(0, first); i < fi; i++) next[i] ??= "ok";
            return next;
          });
          setPosition(fi);
        }
        // The end of the passage: a moment for the last sound, then the verdict.
        if (at >= f.length - 2) {
          followTimer.current = window.setTimeout(() => alive() && void finish(), 1200);
          return;
        }
      }
      // As often as the device manages, without crowding it.
      followTimer.current = window.setTimeout(() => void loop(), Math.max(600, (performance.now() - t0) * 0.8));
    };
    void loop();
  };

  const start = async () => {
    if (!passage || !engineReady) return;
    voice.stop();
    stopPcm();
    setVerdicts(null);
    samples.current = null;
    setHasSamples(false);
    setMarks([]);
    setPosition(0);
    setHinted(new Set());
    setMicSilent(false);
    setFollowing(false);
    try {
      capture.current = await startCapture();
    } catch {
      toast.error("اسمح لأثر بالميكروفون، ثم أعد المحاولة");
      return;
    }
    setPhase("listening");
    void followWithEngine();
  };

  if (text.isError || meta.isError) return <Q2Error label="تعذّر تحميل المصحف." />;
  /** How word i looks now, the same in both views. */
  const lookOf = (i: number): WordLook => {
    const key = flat[i]!.key;
    const mark = marks[i];
    if (phase === "done") {
      const v = verdicts?.get(key);
      if (v && !v.skipped) return v.notes.some((x) => x.severity === "jali") ? "jali" : v.notes.length ? "khafi" : "ok";
      return mark === "ok" ? "said" : "shown";
    }
    if (mark === "ok") return "said";
    return mode === "shown" || hinted.has(i) ? "shown" : "hidden";
  };
  /** A word touched: a hidden one shows (a hint), one judged opens its verdict, any other is heard from the reciter. */
  const tapWord = (i: number) => {
    const [s, a, n] = flat[i]!.key.split(":").map(Number) as [number, number, number];
    if (lookOf(i) === "hidden") {
      setHinted((h) => new Set(h).add(i));
      return;
    }
    if (phase === "done" && verdicts?.get(flat[i]!.key)) {
      setOpened({ s, a, n, text: flat[i]!.text });
      return;
    }
    void voice.playWord(s, a, n).then((ok) => ok || toast("لا توقيت لهذه الكلمة عند هذا القارئ"));
  };
  const switchView = () => {
    const next = view === "madina" ? "text" : "madina";
    setPrefs({ tasmeeView: next });
    const p = new URLSearchParams(params);
    p.delete("view");
    setParams(p, { replace: true });
  };
  if (!passage || !meta.data) return <Q2Loading of="text" />;

  const said = marks.filter((x) => x === "ok").length;
  const groups = { madd: 0, ghunnah: 0, qalqalah: 0, shadda: 0, tafkheem: 0, jali: 0 };
  let clean = 0;
  if (verdicts) {
    for (const w of flat) {
      const v = verdicts.get(w.key);
      if (!v || v.skipped) continue;
      if (!v.notes.length) clean++;
      for (const n of v.notes) groups[noteGroup(n.rule)]++;
    }
  }
  const openedVerdict = opened ? verdicts?.get(`${opened.s}:${opened.a}:${opened.n}`) : undefined;
  /** Not heard in it: left out, or said too low. */
  const unheard = marks.map((x, i) => (x === "missed" ? i : -1)).filter((i) => i >= 0);
  const pct = said ? Math.round((clean / said) * 100) : 0;

  return (
    <div>
      <header className="q2-top">
        <button type="button" className="q2-icon-btn q2-press" onClick={goBack} aria-label="رجوع">
          <ArrowRight size={20} aria-hidden="true" />
        </button>
        <h1 className="q2-top-title"><QuranPrint />التجويد، {passage.label}</h1>
        <button
          type="button"
          className="q2-icon-btn q2-press"
          onClick={switchView}
          aria-label={view === "madina" ? "اعرض النص متصلًا" : "اعرضه على مصحف المدينة"}
          title={view === "madina" ? "نص متصل" : "مصحف المدينة"}
        >
          {view === "madina" ? <AlignRight size={19} aria-hidden="true" /> : <BookOpen size={19} aria-hidden="true" />}
        </button>
      </header>

      <main className="q2-main" style={{ paddingBottom: "calc(var(--q2-bottom) + 190px)" }}>
        {view === "madina" ? (
          <TasmeeMadina
            meta={meta.data}
            text={text.data!}
            keys={flat.map((w) => w.key)}
            look={lookOf}
            lit={position}
            playing={voice.playing}
            listening={phase === "listening"}
            onWord={tapWord}
          />
        ) : (
          <p className="q2-text" style={{ textAlign: "justify" }}>
            {passage.ayahs.map((ay, ai) => {
              const head = ay.a === 1 ? (
                <span key={`h${ay.s}`} style={{ display: "block", textAlign: "center", margin: "8px 0" }}>
                  <span className="q2-surah-name" style={{ fontSize: 22 }}>سورة {meta.data!.surahs[ay.s - 1]!.name}</span>
                  {text.data!.surahs[ay.s - 1]!.basmala ? <span className="q2-basmala" style={{ display: "block" }}>{text.data!.surahs[ay.s - 1]!.basmala}</span> : null}
                </span>
              ) : null;
              return (
                <React.Fragment key={`${ay.s}:${ay.a}`}>
                  {head}
                  {ay.before ? <span className="q2-mark">{ay.before} </span> : null}
                  {ay.words.map((w, wi) => {
                    const i = offsets[ai]! + wi;
                    const mark = marks[i];
                    const visible = mode === "shown" || mark !== undefined || hinted.has(i) || phase === "done";
                    const verdict = phase === "done" ? verdicts?.get(`${ay.s}:${ay.a}:${w.n}`) : undefined;
                    const tj = verdict ? (verdict.skipped ? "" : verdict.notes.some((n) => n.severity === "jali") ? " q2-tj-jali" : verdict.notes.length ? " q2-tj-khafi" : " q2-tj-ok") : "";
                    const cls = [
                      "q2-tw" + tj,
                      mark === "ok" ? "q2-said" : !visible ? "q2-hide" : "",
                      phase === "listening" && i === position ? "is-lit" : "",
                      voice.playing === `${ay.s}:${ay.a}:${w.n}` ? "is-playing" : "",
                    ].join(" ");
                    return (
                      <React.Fragment key={w.n}>
                        <span
                          id={`q2-tw-${i}`}
                          className={cls}
                          role="button"
                          tabIndex={0}
                          aria-label={visible ? `استمع إلى «${w.text}»` : "كلمة مخفية: المسها لتظهر"}
                          onClick={() => {
                            if (!visible) {
                              setHinted((h) => new Set(h).add(i));
                              return;
                            }
                            if (verdict) {
                              setOpened({ s: ay.s, a: ay.a, n: w.n, text: w.text });
                              return;
                            }
                            void voice.playWord(ay.s, ay.a, w.n).then((ok) => ok || toast("لا توقيت لهذه الكلمة عند هذا القارئ"));
                          }}
                        >
                          {w.text}
                        </span>
                        {w.after && visible ? <span className="q2-mark"> {w.after}</span> : null}{" "}
                      </React.Fragment>
                    );
                  })}
                  <span className="q2-end" role="button" tabIndex={0} aria-label={`استمع إلى الآية ${ay.a}`} onClick={() => void voice.playAyah(ay.s, ay.a)}>
                    ۝{arDigits(ay.a)}
                  </span>{" "}
                </React.Fragment>
              );
            })}
          </p>
        )}

        {phase === "done" && verdicts ? (
          <section className="q2-card q2-rise" style={{ padding: 16, marginTop: 18 }}>
            {said ? (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <b style={{ fontFamily: "var(--q2-display)", fontSize: 40, color: pct >= 90 ? "var(--q2-green)" : "var(--q2-gold)" }}>{arDigits(pct)}٪</b>
                  <span className="q2-soft" style={{ lineHeight: 1.8 }}>
                    {arDigits(clean)} كلمة بلا ملاحظة، من {arDigits(said)} سمعتُها{hinted.size ? `. واستعنتَ بـ${arDigits(hinted.size)}` : ""}.
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                  {(Object.keys(groups) as Array<keyof typeof groups>).map((g) => (
                    <span key={g} className={`q2-chip${groups[g] ? " is-on" : ""}`} style={{ cursor: "default" }}>
                      {GROUP_NAMES[g]}: {groups[g] ? arDigits(groups[g]) : "سليمة"}
                    </span>
                  ))}
                </div>
                <p className="q2-small" style={{ marginTop: 10, lineHeight: 1.9 }}>
                  المس أي كلمة ملوّنة لترى ملاحظتها، وتسمع نطقك ونطق القارئ لها. الأحمر خطأ في النطق، والذهبي حكم من أحكام التجويد.
                </p>
              </>
            ) : (
              <p className="q2-soft" style={{ lineHeight: 1.9 }}>لم أسمع من هذا المقطع شيئًا. قرّب الهاتف، وأعد القراءة.</p>
            )}
            {said && unheard.length ? (
              <>
                <div className="q2-small" style={{ marginTop: 12 }}>لم أسمع هذه. المس الكلمة لتسمعها من القارئ:</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                  {unheard.slice(0, 40).map((i) => {
                    const [s, a, n] = flat[i]!.key.split(":").map(Number) as [number, number, number];
                    return (
                      <button key={i} type="button" className="q2-chip q2-press" style={{ fontFamily: "var(--q2-quran)", fontSize: 18 }} onClick={() => void voice.playWord(s, a, n)}>
                        <Volume2 size={14} aria-hidden="true" /> {flat[i]!.text}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
            <p className="q2-small" style={{ marginTop: 12, lineHeight: 1.9 }}>هذا نموذج ذكاء اصطناعي، وقد يخطئ. والتجويد يؤخذ عن معلّم متقن.</p>
          </section>
        ) : null}
      </main>

      <div className="q2-player">
        {engineReady === false ? <TajweedEngineCard compact onChange={() => refreshEngine()} /> : null}
        <div className="q2-player-row" style={{ justifyContent: "center", gap: 14 }}>
          {phase === "judging" ? (
            <span className="q2-small" style={{ flex: 1, display: "flex", alignItems: "center", gap: 10 }} role="status" aria-live="polite">
              <Cpu size={18} aria-hidden="true" style={{ color: "var(--q2-gold)" }} />
              <span style={{ flex: 1 }}>
                أزن تلاوتك على جهازك…
                <span className="q2-bar" style={{ marginTop: 6 }}><span style={{ width: `${Math.max(6, judged * 100)}%` }} /></span>
              </span>
            </span>
          ) : phase === "listening" ? (
            <>
              <span className="q2-small" style={{ flex: 1 }} aria-live="polite">
                {following ? (
                  <>أصغي… الكلمة {arDigits(Math.min(position + 1, flat.length))} من {arDigits(flat.length)}</>
                ) : (
                  <>أصغي… {arDigits(Math.floor(meter.seconds / 60))}:{arDigits(String(Math.floor(meter.seconds % 60)).padStart(2, "0"))}</>
                )}
                <span className="q2-meter" aria-hidden="true"><span style={{ transform: `scaleX(${Math.max(0.04, meter.level)})` }} /></span>
                {micSilent ? (
                  <span style={{ display: "block", marginTop: 4, color: "var(--q2-gold)" }}>
                    الميكروفون لا يلتقط صوتًا. اسمح لأثر باستخدامه، وتأكد أنه غير مكتوم.
                  </span>
                ) : null}
              </span>
              <button type="button" className="q2-listen is-on q2-press" style={{ width: 64, height: 64 }} onClick={() => void finish()} aria-label="انتهيت، زِن تلاوتي">
                <Square size={22} aria-hidden="true" />
              </button>
            </>
          ) : engineReady ? (
            <>
              <span className="q2-small" style={{ flex: 1 }}>
                {phase === "done" ? "أعد القراءة، أو المس أي كلمة لتسمعها." : "المس الميكروفون، واقرأ بصوتك."}
              </span>
              <button type="button" className="q2-listen q2-press" style={{ width: 64, height: 64 }} onClick={() => void start()} aria-label={phase === "done" ? "أعد القراءة" : "ابدأ القراءة"}>
                {phase === "done" ? <RotateCcw size={22} aria-hidden="true" /> : <Mic size={24} aria-hidden="true" />}
              </button>
            </>
          ) : null}
        </div>
      </div>

      <Q2Sheet open={Boolean(opened)} onClose={() => { stopPcm(); setOpened(null); }} label="تجويد الكلمة">
        {opened ? (
          <div>
            <p style={{ fontFamily: "var(--q2-quran)", fontSize: 34, textAlign: "center", lineHeight: 1.9 }}>{opened.text}</p>
            {openedVerdict?.skipped ? (
              <p className="q2-soft" style={{ textAlign: "center" }}>لم يسمعها المحرك في تلاوتك.</p>
            ) : openedVerdict?.notes.length ? (
              <ul style={{ display: "grid", gap: 8, marginTop: 6 }}>
                {openedVerdict.notes.map((n, k) => (
                  <li key={k} className={`q2-note is-${n.severity}`}>{n.msg}</li>
                ))}
              </ul>
            ) : (
              <p className="q2-soft" style={{ textAlign: "center" }}>أحسنت: لا ملاحظة على هذه الكلمة.</p>
            )}
            {openedVerdict?.madd.length ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 10 }}>
                {openedVerdict.madd.map((m, k) => (
                  <span key={k} className="q2-chip" style={{ cursor: "default" }}>
                    {m.name}: {m.heard === 2 ? "حركتان" : `${arDigits(m.heard)} حركات`}
                  </span>
                ))}
              </div>
            ) : null}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 14 }}>
              <button
                type="button"
                className="q2-btn is-ghost q2-press"
                disabled={!openedVerdict?.at || !hasSamples}
                onClick={() => openedVerdict?.at && samples.current && playPcm(samples.current, openedVerdict.at[0], openedVerdict.at[1])}
              >
                <Mic size={16} aria-hidden="true" /> نطقك
              </button>
              <button
                type="button"
                className="q2-btn q2-press"
                onClick={() => void voice.playWord(opened.s, opened.a, opened.n).then((ok) => ok || toast("لا توقيت لهذه الكلمة عند هذا القارئ"))}
              >
                <Volume2 size={16} aria-hidden="true" /> نطق القارئ
              </button>
            </div>
          </div>
        ) : null}
      </Q2Sheet>
    </div>
  );
}
