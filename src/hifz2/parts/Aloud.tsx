/**
 * A sitting aloud that lives with its page: it begins when the page opens, stops when nobody
 * can see it, and whichever way the page is left, what was recited is kept as a record.
 * «أمامي» (pages/Recite.tsx) and, on the website and the iPhone, «في جيبي» (pages/Pocket.tsx)
 * only show it.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { endAt } from "@/lib/appHistory";
import { claimAudioFocus } from "@/lib/audioFocus";
import { usePageMode } from "@/lib/backStack";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { dropDraft, keepDraft, recoverDraft, saveSitting } from "../db";
import { theEar } from "../ear/ear";
import type { Habits } from "../ear/evidence";
import { earInstalled } from "../ear/install";
import { leavePage } from "../leave";
import { keepClips } from "../memory";
import { gather, hold, letGoOfLast } from "../mine/gather";
import { TROUBLES } from "../say";
import { getSettings, type Settings } from "../settings";
import { stops } from "../silent";
import { Sitting, type Shown } from "../sitting";
import { readHours } from "../tend/useTend";
import { allowSound, ReciterVoice } from "../voice";
import { loadForks, type Quran } from "../words";

const HOME = "/quran/hifz";
/** How often what was recited so far is kept (ms). */
const DRAFT_MS = 15_000;

/** What a page that shows it is given. */
export type Live = {
  s: Shown;
  sitting: Sitting;
  /** As they were when it began: a change is for the next one. */
  settings: Settings;
  /** It is opening, listening, or the reciter helps. */
  live: boolean;
  /** The end: its record takes the page's place. */
  leave: () => Promise<void>;
};

export function Aloud({ quran, ranges, lead, habits, way, children }: {
  quran: Quran;
  ranges: Array<[number, number]> | null;
  lead: boolean;
  habits: Habits | null;
  way: "front" | "pocket";
  children: (live: Live) => React.ReactNode;
}) {
  const [sitting, setSitting] = React.useState<Sitting | null>(null);
  const [settings] = React.useState(getSettings);
  const [again, setAgain] = React.useState(0);
  const [lost, setLost] = React.useState(false);
  const saved = React.useRef(new WeakSet<Sitting>());

  /** The end, once: the record is kept, and its number given back. */
  const conclude = React.useCallback(async (s: Sitting): Promise<number | null> => {
    const e = await s.finish();
    if (!e) {
      await dropDraft().catch(() => undefined);
      return null;
    }
    if (!saved.current.has(s)) {
      saved.current.add(s);
      keepClips(e.record.at, e.clips);
      await saveSitting(quran.q, e.record).catch(() => undefined);
      if (e.tape) {
        hold({ at: e.record.at, recited: e.recited, tape: e.tape, marks: e.record.marks });
        // For whoever has begun a mushaf in their voice; the record goes on showing how it comes along.
        if (getSettings().mine.on) void gather(quran, e.record);
      }
    }
    return e.record.at;
  }, [quran]);

  React.useEffect(() => {
    let mine: Sitting | null = null;
    let gone = false;
    readHours();
    letGoOfLast();
    void recoverDraft(quran.q).catch(() => undefined);
    void Promise.all([theEar().catch(() => null), earInstalled()]).then(([ear, installed]) => {
      if (gone) return;
      setLost(!ear);
      if (!ear) return;
      // Opened from a link, without the listener: the first page offers it.
      if (!installed) return endAt(HOME);
      mine = new Sitting(
        { way, ranges, level: settings.level, voice: settings.voice, lead, tape: settings.mine.on ? "file" : "memory" },
        { q: quran.q, ear, speaker: new ReciterVoice(quran.q, settings.reciter), habits, forks: loadForks, mayStop: stops(quran.q, quran.text) },
      );
      setSitting(mine);
      // The app's own radio would be heard as another reciter.
      const s = mine;
      claimAudioFocus("hifz", () => s.pause());
      void s.start();
    });
    return () => {
      gone = true;
      if (mine) void conclude(mine);
    };
  }, [quran, ranges, lead, habits, way, settings, conclude, again]);

  if (lost) return <main className="hz"><Q2Error label="تعذّر فتح العرض." onRetry={() => setAgain((n) => n + 1)} /></main>;
  if (!sitting) return <main className="hz"><Q2Loading /></main>;
  return <Going key={again} sitting={sitting} settings={settings} conclude={conclude} onAgain={() => setAgain((n) => n + 1)}>{children}</Going>;
}

function Going({ sitting, settings, conclude, onAgain, children }: {
  sitting: Sitting;
  settings: Settings;
  conclude: (s: Sitting) => Promise<number | null>;
  onAgain: () => void;
  children: (live: Live) => React.ReactNode;
}) {
  const navigate = useNavigate();
  const s = React.useSyncExternalStore(sitting.subscribe, sitting.get, sitting.get);
  const { phase } = s;
  const live = phase === "listening" || phase === "speaking" || phase === "opening";
  useKeepScreenAwake(live, { idleMinutes: null });

  const leave = React.useCallback(async () => {
    const at = await conclude(sitting);
    // Its record takes its place, so that back never finds a sitting that has ended.
    if (at === null) leavePage();
    else navigate(`${HOME}/record/${at}`, { replace: true });
  }, [conclude, navigate, sitting]);
  usePageMode(true, () => void leave());

  React.useEffect(() => {
    if (phase !== "done") return;
    const id = window.setTimeout(() => void leave(), 1300);
    return () => window.clearTimeout(id);
  }, [phase, leave]);

  // Out of sight, nothing is heard: this way of reciting is with the page open.
  React.useEffect(() => {
    const on = () => document.visibilityState === "hidden" && sitting.pause();
    // It may have been left while it was opening.
    on();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [sitting, phase]);

  // Kept now and then, and whenever it stops: the phone may close the app at any moment.
  const keep = React.useCallback(() => {
    const r = sitting.draft();
    if (r) void keepDraft(r).catch(() => undefined);
  }, [sitting]);
  React.useEffect(() => {
    if (phase === "paused") keep();
  }, [phase, keep]);
  React.useEffect(() => {
    const id = window.setInterval(() => sitting.get().phase !== "paused" && keep(), DRAFT_MS);
    return () => window.clearInterval(id);
  }, [sitting, keep]);

  if (phase === "broken") {
    return (
      <main className="hz">
        <Q2Error label={TROUBLES[s.trouble ?? "stopped"]} onRetry={() => { allowSound(); onAgain(); }} />
        <button type="button" className="hz-btn is-quiet" onClick={() => void leave()}>رجوع</button>
      </main>
    );
  }
  return children({ s, sitting, settings, live, leave });
}
