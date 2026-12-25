/**
 * «القرآن الكريم» — the reader's player: one whole-surah recitation, with the
 * reciter's word timings telling which word is being said.
 *
 * Two backends behind one logic:
 *  - web: an audio element, read every frame;
 *  - phone: the app's native player (AVPlayer / ExoPlayer), so the recitation
 *    carries on with the screen locked, with lock-screen and headphone
 *    controls; its position is read several times a second while the app is
 *    on screen, and the highlight picks up again when it comes back.
 *
 * The current word does not go through React state: the reader's text can be
 * thousands of words, so the highlight is moved on the DOM directly (onWord),
 * and React only hears when the ayah changes.
 *
 * «تابع إلى السورة التالية»: the recitation carries on into the surahs that
 * follow. On a phone they are queued in the native player itself, so it goes on
 * with the screen locked (the page may be asleep), and the reader follows when
 * it sees the player move on (onSurah). On the web the next file is started
 * when one ends. The sleep timer stops it after a while (the phone's player
 * keeps that time too) or at the end of the surah, which then queues nothing.
 *
 * «كرّر مقطعًا»: ayahs from…to, so many times (or until stopped), then a stop;
 * for memorising. Nothing is queued after the surah while it repeats.
 */
import * as React from "react";
import { locate, wordSpan, type Q2SurahTiming } from "../data/timings";
import { hasNativeRecitation, nativePlaybackPosition, nativeSeek, nativeSleepAt, startNativeRecitation, type NativeRecitationSession } from "@/lib/nativeRecitation";

export type RepeatMode = 0 | 3 | -1; // off، three times، until stopped

/** The sleep timer: off, after some minutes (with a fade), or at the end of the surah. */
export type ReaderSleep = { mode: "off" } | { mode: "time"; endsAt: number; minutes: number } | { mode: "surah" };

/** «كرّر مقطعًا»: the ayahs, how many times in all (−1: until stopped), and which time this is. */
export type ReaderLoop = { from: number; to: number; times: number; round: number };

/** A surah of the run: what the player is handed for it. */
type RunItem = { s: number; url: string; title: string };

const FADE_MS = 12_000;

export type PlayerView = {
  playing: boolean;
  waiting: boolean;
  ayah: number | null;
  rate: number;
  repeat: RepeatMode;
  error: boolean;
  /** Playing through the phone's own player (background and lock screen). */
  native: boolean;
  sleep: ReaderSleep;
  loop: ReaderLoop | null;
};

type Backend = {
  play(fromMs?: number): Promise<void>;
  pause(): void;
  seek(ms: number): void;
  setRate(rate: number): void;
  setVolume(volume: number): void;
  playing(): boolean;
  /** The player carried the run on into this file by itself: the reader's new surah keeps playing. */
  holds(url: string): boolean;
  /** Hand the phone's player the run as it should now be (the following surahs, or none). */
  reshape(): void;
  /** Let the phone's own player keep the sleep time (false when it cannot). */
  sleepAt(atMs: number): Promise<boolean>;
  dispose(): void;
};

export function useQ2Player(options: {
  timing: Q2SurahTiming | undefined;
  title: string;
  artist: string;
  onWord: (ayah: number | null, word: number | null) => void;
  /** The surah on screen. */
  surah: number;
  /** «تابع إلى السورة التالية». */
  continuous: boolean;
  /** Every surah's recitation file for this reciter (index 0 is al-Fatihah), once known. */
  files: string[] | undefined;
  /** The name shown on the lock screen for a surah of the run. */
  surahTitle: (s: number) => string;
  /** The recitation moved on to surah `s` by itself: the reader turns to it. */
  onSurah: (s: number) => void;
}) {
  const { timing, title, artist, onWord } = options;
  const stopAt = React.useRef<number | null>(null);
  const repeatLeft = React.useRef<{ ayah: number; left: number } | null>(null);
  /** The passage being repeated, and how many more times (−1: until stopped). */
  const loop = React.useRef<{ from: number; to: number; left: number } | null>(null);
  const last = React.useRef<{ a: number | null; w: number | null; ms: number }>({ a: null, w: null, ms: 0 });
  const onWordRef = React.useRef(onWord);
  const timingRef = React.useRef(timing);
  const meta = React.useRef({ title, artist });
  const opts = React.useRef(options);
  const [view, setView] = React.useState<PlayerView>({
    playing: false, waiting: false, ayah: null, rate: 1, repeat: 0, error: false, native: hasNativeRecitation(), sleep: { mode: "off" }, loop: null,
  });
  const viewRef = React.useRef(view);
  const [progress, setProgress] = React.useState(0);
  const backend = React.useRef<Backend | null>(null);
  const sleep = React.useRef<ReaderSleep>({ mode: "off" });
  const sleepTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The phone's player keeps the sleep time itself (it also fades). */
  const nativeSleeps = React.useRef(false);
  /** The run ended where the next file was not known: start the next surah once the reader has it. */
  const autoplay = React.useRef<number | null>(null);

  React.useLayoutEffect(() => {
    onWordRef.current = onWord;
    timingRef.current = timing;
    viewRef.current = view;
    meta.current = { title, artist };
    opts.current = options;
  });

  /** The surahs that follow `from` in the run, while it should carry on. */
  const following = React.useCallback((from: number): RunItem[] => {
    const o = opts.current;
    if (!o.continuous || sleep.current.mode === "surah" || loop.current || !o.files) return [];
    const out: RunItem[] = [];
    for (let n = from + 1; n <= 114; n++) {
      const url = o.files[n - 1];
      if (!url) break;
      out.push({ s: n, url, title: o.surahTitle(n) });
    }
    return out;
  }, []);

  const setSleepState = React.useCallback((next: ReaderSleep) => {
    sleep.current = next;
    setView((v) => ({ ...v, sleep: next }));
  }, []);

  const setLoopState = React.useCallback((next: ReaderLoop | null) => {
    setView((v) => ({ ...v, loop: next }));
  }, []);

  /**
   * The repeated passage reached its end: once more from its first ayah, or, the
   * last time done, a stop. Returns where to start again (ms), or null when it is over.
   */
  const loopAgain = React.useCallback((): number | null => {
    const lp = loop.current;
    const first = lp ? timingRef.current?.verses.find((v) => v.a === lp.from) : undefined;
    if (!lp || !first) return null;
    if (lp.left === 0) {
      loop.current = null;
      setLoopState(null);
      return null;
    }
    if (lp.left > 0) lp.left -= 1;
    setView((v) => (v.loop ? { ...v, loop: { ...v.loop, round: v.loop.round + 1 } } : v));
    return first.from;
  }, [setLoopState]);

  /** The timed sleep: fade over its last seconds, then pause. Called on every position, and by a backstop timer. */
  const checkSleep = React.useCallback(() => {
    const sl = sleep.current;
    if (sl.mode !== "time") return;
    const b = backend.current;
    const left = sl.endsAt - Date.now();
    if (left <= 0) {
      if (sleepTimer.current) clearTimeout(sleepTimer.current);
      sleepTimer.current = null;
      setSleepState({ mode: "off" });
      // The phone's player may have paused already, by its own timer.
      if (b?.playing()) b.pause();
      b?.setVolume(1);
    } else if (left < FADE_MS && !nativeSleeps.current) {
      b?.setVolume(Math.max(0.05, left / FADE_MS));
    }
  }, [setSleepState]);

  /** Everything that follows from where the recitation is: shared by both backends. */
  const onPosition = React.useCallback((ms: number, url?: string | null) => {
    checkSleep();
    const t = timingRef.current;
    const b = backend.current;
    if (!t || !b) return;
    // The run has moved on to the next surah and the reader has not turned to it yet.
    if (url != null && url !== t.audioUrl) return;
    last.current.ms = ms;
    if (stopAt.current != null && ms >= stopAt.current) {
      // A single word was asked for: stop on it, with it still marked.
      stopAt.current = null;
      b.pause();
      return;
    }
    const rep = repeatLeft.current;
    if (rep) {
      const verse = t.verses.find((v) => v.a === rep.ayah);
      if (verse && ms >= verse.to - 40) {
        if (rep.left !== 0) {
          if (rep.left > 0) rep.left -= 1;
          b.seek(verse.from);
          return;
        }
        repeatLeft.current = null;
      }
    }
    const lp = loop.current;
    if (lp) {
      const lastVerse = t.verses.find((v) => v.a === lp.to);
      if (lastVerse && ms >= lastVerse.to - 40) {
        const again = loopAgain();
        if (again != null) b.seek(again);
        else b.pause();
        return;
      }
    }
    const where = locate(t, ms);
    const a = where?.a ?? last.current.a;
    const w = where?.w ?? null;
    if (a !== last.current.a || w !== last.current.w) {
      const ayahChanged = a !== last.current.a;
      last.current.a = a;
      last.current.w = w;
      onWordRef.current(a, w);
      if (ayahChanged) {
        setView((v) => ({ ...v, ayah: a }));
        const mode = viewRef.current.repeat;
        if (a != null && mode !== 0 && repeatLeft.current?.ayah !== a) repeatLeft.current = { ayah: a, left: mode === -1 ? -1 : mode - 1 };
      }
    }
    setProgress(t.durationMs ? ms / t.durationMs : 0);
  }, [checkSleep, loopAgain]);

  /** A new surah of the run has begun: nothing of the last one stays marked. */
  const resetMarks = React.useCallback(() => {
    last.current = { a: null, w: null, ms: 0 };
    repeatLeft.current = null;
    if (loop.current) {
      loop.current = null;
      setView((v) => ({ ...v, loop: null }));
    }
    stopAt.current = null;
    onWordRef.current(null, null);
    setProgress(0);
    setView((v) => ({ ...v, ayah: null }));
  }, []);

  /** The run is over (surah `s` was its last). */
  const onEnded = React.useCallback((s: number) => {
    // The repeated passage ends with the surah: from its first ayah again, unless that was the last time.
    if (loop.current && s === opts.current.surah) {
      const again = loopAgain();
      if (again != null) {
        void backend.current?.play(again);
        return;
      }
    }
    last.current = { a: null, w: null, ms: 0 };
    onWordRef.current(null, null);
    setView((v) => ({ ...v, ayah: null, playing: false, waiting: false }));
    if (sleep.current.mode === "surah") {
      setSleepState({ mode: "off" });
      return;
    }
    // Carry on where the next file was not known when the run began (offline, or still loading).
    if (opts.current.continuous && s < 114) {
      autoplay.current = s + 1;
      opts.current.onSurah(s + 1);
    }
  }, [setSleepState, loopAgain]);

  // The web backend: an audio element read every frame.
  const makeWebBackend = React.useCallback((): Backend => {
    const audio = new Audio();
    audio.preload = "none";
    let frame = 0;
    /** The surah of the file in the element. */
    let runSurah = opts.current.surah;
    /** The file the element went on to by itself, until the reader turns to its surah. */
    let carriedTo: string | null = null;
    const loop = () => {
      onPosition(audio.currentTime * 1000, audio.getAttribute("src"));
      frame = requestAnimationFrame(loop);
    };
    audio.addEventListener("play", () => {
      setView((v) => ({ ...v, playing: true, error: false }));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    });
    audio.addEventListener("pause", () => {
      setView((v) => ({ ...v, playing: false, waiting: false }));
      cancelAnimationFrame(frame);
    });
    audio.addEventListener("waiting", () => setView((v) => ({ ...v, waiting: true })));
    audio.addEventListener("playing", () => setView((v) => ({ ...v, waiting: false })));
    audio.addEventListener("error", () => setView((v) => ({ ...v, playing: false, waiting: false, error: true })));
    audio.addEventListener("ended", () => {
      const next = following(runSurah)[0];
      if (!next) {
        onEnded(runSurah);
        return;
      }
      // On to the next surah, in the same element (it may already play without a new tap).
      runSurah = next.s;
      carriedTo = next.url;
      resetMarks();
      audio.src = next.url;
      audio.playbackRate = viewRef.current.rate;
      void audio.play().catch(() => setView((v) => ({ ...v, playing: false, waiting: false, error: true })));
      opts.current.onSurah(next.s);
    });
    return {
      async play(fromMs) {
        const t = timingRef.current;
        if (!t) return;
        carriedTo = null;
        runSurah = opts.current.surah;
        let from = fromMs;
        if (audio.getAttribute("src") !== t.audioUrl) {
          audio.src = t.audioUrl;
          // A new element after the page was left and come back to: on from where it had stopped.
          from ??= last.current.ms || undefined;
        }
        if (from != null) audio.currentTime = from / 1000;
        audio.playbackRate = viewRef.current.rate;
        try {
          await audio.play();
        } catch {
          setView((v) => ({ ...v, error: true }));
        }
      },
      pause: () => audio.pause(),
      seek: (ms) => {
        audio.currentTime = ms / 1000;
      },
      setRate: (rate) => {
        audio.playbackRate = rate;
      },
      setVolume: (volume) => {
        audio.volume = volume;
      },
      playing: () => !audio.paused,
      holds(url) {
        if (carriedTo !== url) return false;
        carriedTo = null;
        return true;
      },
      reshape() {
        // Nothing is queued on the web: the next file is chosen when one ends.
      },
      sleepAt: async () => false,
      dispose() {
        cancelAnimationFrame(frame);
        audio.pause();
        audio.removeAttribute("src");
      },
    };
  }, [onPosition, onEnded, following, resetMarks]);

  // The phone backend: the native player, polled while the page is on screen.
  const makeNativeBackend = React.useCallback((): Backend => {
    let session: NativeRecitationSession | null = null;
    let poll: ReturnType<typeof setInterval> | undefined;
    let active = false;
    /** The surahs handed to the player, and which of them it is on. */
    let run: RunItem[] = [];
    let at = 0;
    // After a jump the player can still report the old place for a moment:
    // those readings are skipped, so a repeat is not counted twice.
    let seekTarget: number | null = null;
    let seekDeadline = 0;
    const jump = (ms: number) => {
      seekTarget = ms;
      seekDeadline = Date.now() + 1200;
      return nativeSeek(ms);
    };
    const stopPolling = () => {
      if (poll) clearInterval(poll);
      poll = undefined;
    };
    /** The player went on to item `index` of the run by itself. */
    const moved = (index: number) => {
      if (index === at || !run[index]) return;
      at = index;
      seekTarget = null;
      resetMarks();
      if (sleep.current.mode === "surah") {
        // The run was handed over before «at the end of the surah» was chosen.
        setSleepState({ mode: "off" });
        end();
        setView((v) => ({ ...v, playing: false, waiting: false }));
        return;
      }
      opts.current.onSurah(run[index]!.s);
    };
    const startPolling = () => {
      stopPolling();
      poll = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        void nativePlaybackPosition().then((pos) => {
          if (!pos || !active) return;
          // Events can be missed while the page slept: the player's own index is the truth.
          if (pos.index >= 0 && pos.index !== at) moved(pos.index);
          if (seekTarget != null) {
            if (Math.abs(pos.positionMs - seekTarget) > 1500 && Date.now() < seekDeadline) return;
            seekTarget = null;
          }
          onPosition(pos.positionMs, run[at]?.url ?? null);
        });
      }, 120);
    };
    const end = () => {
      active = false;
      stopPolling();
      const s = session;
      session = null;
      s?.pause();
    };
    const begin = async (start: number) => {
      const t = timingRef.current;
      if (!t) return;
      run = [{ s: opts.current.surah, url: t.audioUrl, title: meta.current.title }, ...following(opts.current.surah)];
      at = 0;
      setView((v) => ({ ...v, waiting: true, error: false }));
      session = await startNativeRecitation(
          {
            verses: run.map((item) => ({ id: `q2:${item.url}`, url: item.url, title: item.title, artist: meta.current.artist, album: "القرآن الكريم — أثر" })),
            startIndex: 0,
            rate: viewRef.current.rate,
            volume: 1,
            repeat: "none",
            startPositionMs: start > 0 ? start : undefined,
          },
          {
            onVerse: (index) => moved(index),
            onState: (state) => {
              setView((v) => ({ ...v, playing: state === "playing" || state === "buffering", waiting: state === "buffering" }));
            },
            onEnded: () => {
              active = false;
              session = null;
              stopPolling();
              onEnded(run[at]?.s ?? opts.current.surah);
            },
            onError: () => setView((v) => ({ ...v, error: true, playing: false, waiting: false })),
            onInterrupted: () => {
              // The radio or another recitation took the player.
              active = false;
              session = null;
              stopPolling();
              setView((v) => ({ ...v, playing: false, waiting: false }));
            },
          },
        );
        if (!session) {
          // An app build from before the native player: use the web one.
          backend.current = makeWebBackend();
          setView((v) => ({ ...v, native: false }));
          await backend.current.play(start);
          return;
        }
        active = true;
        // Started part-way (a word, an ayah, a resume): until the player reports that place,
        // its first readings can still say 0:00, which would light the first word.
        if (start > 0) {
          seekTarget = start;
          seekDeadline = Date.now() + 2500;
        }
        setView((v) => ({ ...v, playing: true }));
        startPolling();
        // A new run cancels the phone's sleep timer: set it again for this one.
        const sl = sleep.current;
        if (sl.mode === "time") nativeSleeps.current = await nativeSleepAt(sl.endsAt);
    };
    return {
      async play(fromMs) {
        const t = timingRef.current;
        if (!t) return;
        const start = fromMs ?? last.current.ms;
        // The surahs queued after this one are still the ones it should carry on into
        // (a repeat just set queues none): otherwise the run is handed over again.
        const queued = run.slice(at + 1).map((item) => item.url).join(" ");
        const wanted = following(run[at]?.s ?? opts.current.surah).map((item) => item.url).join(" ");
        if (session && active && run[at]?.url === t.audioUrl && queued === wanted) {
          // Paused from the lock screen or headphones: carry on from there.
          if (fromMs != null) await jump(fromMs);
          if (session.paused) session.resume();
          return;
        }
        await begin(start);
      },
      pause() {
        end();
        setView((v) => ({ ...v, playing: false, waiting: false }));
      },
      seek: (ms) => {
        void jump(ms);
      },
      setRate: (rate) => session?.setRate(rate),
      setVolume: (volume) => {
        if (session) session.volume = volume;
      },
      playing: () => active && !session?.paused,
      holds: (url) => active && run[at]?.url === url,
      reshape() {
        const t = timingRef.current;
        if (!session || !active || !t || run[at]?.url !== t.audioUrl) return;
        const want = following(run[at]!.s).map((item) => item.url).join(" ");
        const have = run.slice(at + 1).map((item) => item.url).join(" ");
        if (want === have) return;
        if (session.paused) {
          // Paused: the next tap starts the run as it should be, from the same place.
          end();
          setView((v) => ({ ...v, playing: false, waiting: false }));
          return;
        }
        // The player cannot change a queue it is playing: hand it the run again from here.
        // The new run takes the player over from this one, without stopping it first.
        void begin(last.current.ms);
      },
      sleepAt: (atMs) => (active || atMs === 0 ? nativeSleepAt(atMs) : Promise.resolve(false)),
      dispose: end,
    };
  }, [onPosition, onEnded, makeWebBackend, following, resetMarks, setSleepState]);

  React.useEffect(() => {
    backend.current = hasNativeRecitation() ? makeNativeBackend() : makeWebBackend();
    return () => {
      backend.current?.dispose();
      backend.current = null;
      // The page may be come back to: it says that nothing plays any more.
      setView((v) => (v.playing || v.waiting ? { ...v, playing: false, waiting: false } : v));
    };
  }, [makeNativeBackend, makeWebBackend]);

  // A new surah or reciter: start from the beginning next time; unless the
  // recitation carried on into this surah by itself, which goes on. (Coming back
  // to the page is neither: it stands where it had stopped.)
  const timed = React.useRef<Q2SurahTiming | null | undefined>(null);
  React.useEffect(() => {
    if (!timing || timed.current === timing) return;
    timed.current = timing;
    const b = backend.current;
    if (b?.holds(timing.audioUrl)) return;
    b?.pause();
    resetMarks();
    if (autoplay.current === opts.current.surah) {
      autoplay.current = null;
      void b?.play(0);
    } else {
      autoplay.current = null;
    }
  }, [timing, resetMarks]);

  // «تابع إلى السورة التالية» changed while playing: the phone's queue follows.
  const continuousSeen = React.useRef(options.continuous);
  React.useEffect(() => {
    if (continuousSeen.current === options.continuous) return;
    continuousSeen.current = options.continuous;
    backend.current?.reshape();
  }, [options.continuous]);

  // The sleep timer ends with the recitation it was set for, as the page is left.
  React.useEffect(() => () => {
    if (sleepTimer.current) clearTimeout(sleepTimer.current);
    sleepTimer.current = null;
    if (sleep.current.mode !== "off") setSleepState({ mode: "off" });
  }, [setSleepState]);

  React.useEffect(() => {
    if (!("mediaSession" in navigator) || !view.playing || view.native) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album: "القرآن الكريم — أثر" });
    } catch {
      // Not supported here.
    }
  }, [title, artist, view.playing, view.native]);

  /** Going to an ayah outside the repeated passage ends the repeat. */
  const leaveLoop = React.useCallback((ayah: number) => {
    const lp = loop.current;
    if (!lp || (ayah >= lp.from && ayah <= lp.to)) return;
    loop.current = null;
    setLoopState(null);
  }, [setLoopState]);

  const api = React.useMemo(() => ({
    toggle() {
      const b = backend.current;
      if (!b) return;
      if (b.playing()) b.pause();
      else void b.play();
    },
    playFrom(ayah: number) {
      const verse = timingRef.current?.verses.find((v) => v.a === ayah);
      stopAt.current = null;
      repeatLeft.current = null;
      leaveLoop(ayah);
      if (verse) void backend.current?.play(verse.from);
    },
    /** Say one word in the reciter's voice, then stop. */
    playWord(ayah: number, word: number) {
      const t = timingRef.current;
      const span = t ? wordSpan(t, ayah, word) : null;
      if (!span) return false;
      repeatLeft.current = null;
      stopAt.current = span[1] + 60;
      void backend.current?.play(Math.max(0, span[0] - 20));
      return true;
    },
    step(delta: 1 | -1) {
      const t = timingRef.current;
      const current = last.current.a ?? viewRef.current.ayah ?? 0;
      const target = t?.verses.find((v) => v.a === current + delta);
      if (target) {
        repeatLeft.current = null;
        leaveLoop(target.a);
        void backend.current?.play(target.from);
      }
    },
    /** «كرّر مقطعًا»: ayahs from…to, `times` times in all (−1: until stopped), starting now. */
    setLoop(from: number, to: number, times: number) {
      const t = timingRef.current;
      const first = t?.verses.find((v) => v.a === from);
      if (!t || !first || to < from) return;
      stopAt.current = null;
      repeatLeft.current = null;
      loop.current = { from, to, left: times === -1 ? -1 : times - 1 };
      setLoopState({ from, to, times, round: 1 });
      // Nothing queued after the surah while it repeats: the phone's player is handed the surah alone.
      void backend.current?.play(first.from);
    },
    stopLoop() {
      if (!loop.current) return;
      loop.current = null;
      setLoopState(null);
      // The surahs after this one are queued again (when «تابع» is on).
      backend.current?.reshape();
    },
    setRate(rate: number) {
      backend.current?.setRate(rate);
      setView((v) => ({ ...v, rate }));
    },
    setRepeat(repeat: RepeatMode) {
      repeatLeft.current = null;
      setView((v) => ({ ...v, repeat }));
      const a = last.current.a;
      if (a != null && repeat !== 0) repeatLeft.current = { ayah: a, left: repeat === -1 ? -1 : repeat - 1 };
    },
    pause() {
      backend.current?.pause();
    },
    /** The sleep timer: minutes, «at the end of the surah», or 0 to cancel. */
    setSleep(choice: number | "surah") {
      const b = backend.current;
      if (sleepTimer.current) clearTimeout(sleepTimer.current);
      sleepTimer.current = null;
      if (sleep.current.mode === "time") {
        b?.setVolume(1);
        void b?.sleepAt(0);
      }
      nativeSleeps.current = false;
      if (choice === 0) setSleepState({ mode: "off" });
      else if (choice === "surah") setSleepState({ mode: "surah" });
      else {
        const endsAt = Date.now() + choice * 60_000;
        setSleepState({ mode: "time", endsAt, minutes: choice });
        // A backstop for when no positions arrive (the page hidden); the phone's player keeps it too.
        sleepTimer.current = setTimeout(checkSleep, choice * 60_000 + 500);
        void b?.sleepAt(endsAt).then((ok) => {
          nativeSleeps.current = ok;
        });
      }
      // «At the end of the surah» hands the phone no next surah; the other choices do.
      b?.reshape();
    },
  }), [checkSleep, setSleepState, setLoopState, leaveLoop]);

  return { view, progress, ...api };
}
