/** A recitation as the sheikh finds it: who sent it, the page to mark, and his answer, which goes back the way it came. */
import * as React from "react";
import { marksOf, type Marks } from "@/hifz2/letter/marks";
import { End, Slate, type SlateVoice, type Verdict } from "@/hifz2/letter/Slate";
import type { Answer, Letter, Noticed, Says } from "@/hifz2/letter/post";
import { answerText } from "@/hifz2/letter/tell";
import { Leaf } from "./Leaf";
import { letters } from "./letters";
import type { Passage } from "./passage";
import { onPhone } from "./phone";

type Step = "begin" | "mark" | "end" | "sent";
/** What he has done so far stays in his own browser: a page that was closed loses nothing. */
type Kept = { marks: Array<[number, { says: Says; note: string }]>; verdict: Verdict; step: Step };

const keyOf = (l: Letter) => `athar-ard:${l.id}:${l.from}`;
function readKept(l: Letter): Kept {
  try {
    const k = JSON.parse(localStorage.getItem(keyOf(l)) ?? "null") as Kept | null;
    if (k && Array.isArray(k.marks) && k.verdict) return { ...k, step: k.step === "sent" || k.step === "end" ? k.step : k.marks.length ? "mark" : "begin" };
  } catch {
    // Nothing is kept here: he begins.
  }
  return { marks: [], verdict: { accepted: null, note: "", sheikh: l.sheikh }, step: "begin" };
}

export function LetterPage({ letter, passage }: { letter: Letter; passage: Passage }) {
  const [kept] = React.useState(() => readKept(letter));
  const [marks, setMarks] = React.useState<Marks>(() => new Map(kept.marks));
  const [verdict, setVerdict] = React.useState(kept.verdict);
  const [step, setStep] = React.useState<Step>(kept.step);
  /** The answer was copied; or the browser does not let it be, and it stands there to be copied by hand. */
  const [copied, setCopied] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    try {
      localStorage.setItem(keyOf(letter), JSON.stringify({ marks: [...marks], verdict, step } satisfies Kept));
    } catch {
      // It stays on the page.
    }
  }, [letter, marks, verdict, step]);
  React.useEffect(() => void window.scrollTo(0, 0), [step]);
  const onMark = React.useCallback((w: number, m: { says: Says; note: string } | null) => {
    setMarks((had) => {
      const now = new Map(had);
      if (m) now.set(w, m);
      else now.delete(w);
      return now;
    });
  }, []);
  const noticed = React.useMemo(() => new Map<number, Noticed>(letter.noticed), [letter]);
  const sound = useSound(letter);
  const { words } = passage;
  // While he reads what to do, the page's own letters come.
  const first = words.page(letter.from);
  React.useEffect(() => void letters(first).catch(() => undefined), [first]);

  const answer = (): Answer => ({ id: letter.id, from: letter.from, to: letter.to, sheikh: verdict.sheikh.trim(), accepted: verdict.accepted === true, marks: marksOf(marks), note: verdict.note.trim() });
  const text = () => answerText(answer(), passage.name, words.text, words.place);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  // On a phone the messenger opens with the answer in it; on a computer it is copied, and WhatsApp's own page is offered.
  const opens = typeof navigator.share === "function" && onPhone();
  const send = async () => {
    if (opens) {
      try {
        await navigator.share({ text: text() });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        await copy();
      }
    } else await copy();
    setStep("sent");
  };
  const title = letter.name ? `${letter.name}: ${passage.name}` : passage.name;

  if (step === "begin") {
    return (
      <main className="hz">
        <Brand />
        <div className="ard-begin">
          <h1><small>{letter.name ? `القارئ: ${letter.name}` : "تلاوة تنتظر تصحيحك"}</small>{passage.name}</h1>
          <section className="hz-card">
            <ol className="ard-steps">
              <li>استمع إلى التلاوة التي وصلتك مع هذا الرابط.</li>
              <li>المس في الصفحة كل كلمة تحتاج إلى تصحيح.</li>
              <li>أرسل ردّك، ويصله كما علّمت.</li>
            </ol>
          </section>
          <button type="button" className="hz-btn is-wide" onClick={() => setStep("mark")}>ابدأ التصحيح</button>
          <p className="hz-dim">{letter.raw ? "التسجيل كما تُلي." : "التسجيل كما حُفظ في مصحفه: خرج منه ما صحّحه بنفسه وهو يتلو."}{noticed.size ? " وما تحته نقاط لاحظه التطبيق، والحكم لك أنت." : ""} لا تحتاج إلى تطبيق ولا حساب.</p>
          <Sources />
        </div>
      </main>
    );
  }
  if (step === "end") {
    return (
      <main className="hz">
        <Head title={title} onBack={() => setStep("mark")} />
        <End words={words} marks={marks} verdict={verdict} onVerdict={setVerdict} onBack={() => setStep("mark")} action={{ label: "أرسل الرد", onDo: () => void send() }} note={opens ? "يفتح تطبيق المراسلة، وتختار منه من أرسل إليك التلاوة." : "يُنسخ الرد، وتلصقه في المحادثة التي وصلتك منها التلاوة."} />
      </main>
    );
  }
  if (step === "sent") {
    return (
      <main className="hz">
        <Brand />
        <div className="ard-begin">
          <h1><small>جزاك الله خيرًا</small>ردّك جاهز</h1>
          <section className="hz-card hz-set">
            <p className="hz-line">{copied ? "نُسخ الرد. الصقه في المحادثة التي وصلتك منها التلاوة." : copied === null ? "إن كنت أرسلته فقد تمّ. وإن لم يصل فانسخه، والصقه في محادثتكما." : "لم يسمح المتصفح بنسخه. انسخه من هنا كله، والصقه في محادثتكما:"}</p>
            {copied === false ? <textarea className="hz-input" readOnly rows={5} value={text()} aria-label="ردّك" onFocus={(e) => e.currentTarget.select()} /> : null}
            <button type="button" className="hz-btn is-wide" onClick={() => void copy()}>{copied ? "نُسخ" : "انسخ الرد"}</button>
            <a className="hz-btn is-wide is-quiet" href={`https://wa.me/?text=${encodeURIComponent(text())}`} target="_blank" rel="noreferrer">أرسله بواتساب</a>
            <button type="button" className="hz-btn is-wide is-quiet" onClick={() => setStep("mark")}>عدّل علاماتك</button>
          </section>
        </div>
      </main>
    );
  }
  return (
    <main className="hz is-full">
      <Head title={title} onBack={() => setStep("begin")}>
        {sound.voice ? null : (
          <label className="hz-chip">
            أضف الصوت
            <input type="file" accept="audio/*,video/*,.ogg,.opus,.m4a" className="sr-only" onChange={(e) => sound.put(e.target.files?.[0])} />
          </label>
        )}
      </Head>
      <Slate
        from={letter.from}
        to={letter.to}
        words={words}
        view={(p) => <Leaf {...p} index={passage.index} leaves={passage.leaves} />}
        noticed={noticed}
        marks={marks}
        onMark={onMark}
        voice={sound.voice ?? undefined}
        end={{ label: "أنهيت", onEnd: () => { sound.stop(); setStep("end"); } }}
        hint="المس كل كلمة تحتاج إلى تصحيح"
      />
    </main>
  );
}

/** Whose the page is that he marks: the text is given on the condition that this is said. */
export const Sources = () => (
  <p className="ard-from">نص المصحف من <a href="https://tanzil.net" target="_blank" rel="noreferrer">مشروع تنزيل</a>، وخط صفحاته من مجمع الملك فهد، وترتيبها من <a href="https://quran.com" target="_blank" rel="noreferrer">Quran.com</a>.</p>
);

export const Brand = () => <p className="ard-mark"><b>أثر</b> الحفظ والتسميع</p>;

export function Head({ title, onBack, children }: { title: string; onBack: () => void; children?: React.ReactNode }) {
  return (
    <header className="ard-head">
      <button type="button" className="hz-icon" aria-label="رجوع" onClick={onBack}>
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </button>
      <h1>{title}</h1>
      {children}
    </header>
  );
}

/** The recording he was sent, if he puts it here: then each word lights up as it is heard, and a word is heard by a touch. */
function useSound(letter: Letter): { voice: SlateVoice | null; put: (f: File | undefined) => void; stop: () => void } {
  const [file, setFile] = React.useState<File | null>(null);
  const audio = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [now, setNow] = React.useState(-1);
  React.useEffect(() => {
    if (!file) return;
    const a = new Audio(URL.createObjectURL(file));
    audio.current = a;
    const on = () => setPlaying(!a.paused);
    for (const e of ["play", "pause", "ended"]) a.addEventListener(e, on);
    void a.play().catch(() => undefined);
    const look = window.setInterval(() => {
      if (a.paused || !letter.times) return;
      let k = -1;
      while (k + 1 < letter.times.length && letter.times[k + 1]! <= a.currentTime) k++;
      setNow(k < 0 ? -1 : letter.from + k);
    }, 60);
    return () => {
      window.clearInterval(look);
      for (const e of ["play", "pause", "ended"]) a.removeEventListener(e, on);
      a.pause();
      audio.current = null;
      URL.revokeObjectURL(a.src);
    };
  }, [file, letter]);
  const play = () => void audio.current?.play().catch(() => undefined);
  return {
    put: (f) => f && setFile(f),
    stop: () => audio.current?.pause(),
    voice: file && {
      playing,
      now,
      toggle: () => (playing ? audio.current?.pause() : play()),
      from: (w) => {
        const t = letter.times?.[w - letter.from];
        if (t !== undefined && audio.current) audio.current.currentTime = Math.max(0, t - 0.1);
        play();
      },
    },
  };
}
