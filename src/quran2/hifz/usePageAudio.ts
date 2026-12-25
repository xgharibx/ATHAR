/**
 * «القرآن الكريم» — a page in the reciter's voice, two ways:
 *   continuous  the page from first ayah to last, again if asked;
 *   talqeen     each ayah, then a silence as long as the ayah for you to repeat
 *               it, so many times, then the next ayah: the way a teacher
 *               teaches a child, ayah by ayah.
 */
import * as React from "react";
import { useQueries } from "@tanstack/react-query";
import { loadSurahTiming, type Q2SurahTiming } from "../data/timings";
import { hasNativeRecitation, nativePlaybackPosition, nativeSeek, startNativeRecitation, type NativeRecitationSession } from "@/lib/nativeRecitation";
import type { PageAyah } from "../data/pages";
import { forever } from "../hooks";

export type Part = { url: string; from: number; to: number; key: string };

/** The page's audio, ayah by ayah (merge: contiguous ayahs of one file joined). */
export function pagePlan(ayahs: PageAyah[], timings: Map<number, Q2SurahTiming>, merge = true): Part[] | null {
  const parts: Part[] = [];
  for (const { ayah } of ayahs) {
    const t = timings.get(ayah.s);
    const v = t?.verses.find((x) => x.a === ayah.a);
    if (!t || !v) return null;
    const lastPart = parts[parts.length - 1];
    if (merge && lastPart && lastPart.url === t.audioUrl && Math.abs(lastPart.to - v.from) < 1500) lastPart.to = v.to;
    else parts.push({ url: t.audioUrl, from: v.from, to: v.to, key: `${ayah.s}:${ayah.a}` });
  }
  return parts;
}

export type PagePhase = "idle" | "reciting" | "your-turn";

/**
 * `follow`: play ayah by ayah and report the ayah being recited (for a page that lights it).
 * `media`: the title and reciter shown on the lock screen when the phone's player recites.
 *
 * In the app, the page (not talqeen) is recited by the phone's own player, like the
 * surah reader: it carries on with the screen off, with lock-screen and headphone
 * controls. While the page is on screen its position is read a few times a second to
 * light the ayah and to stop at the page's end; if the screen was off when the page
 * ended, the recitation simply carries on. Talqeen (with its silences) and browsers use
 * an audio element.
 *
 * `flow.onReach` (the Madina page): the recitation does not stop at the page's end.
 * When it walks off the shown page it reports the ayah it has reached, and the page
 * turns there (the same recording plays on, without a gap); when a surah's recording
 * ends, the next surah starts once its page is shown. Only a recitation that has just
 * left the shown page moves it: a page the reader turned to themselves stays put.
 * Talqeen and «repeat the page» keep stopping (or looping) at the page.
 */
export function usePageAudio(
  ayahs: PageAyah[],
  reciter: number,
  talqeenTimes = 3,
  follow = false,
  media?: { title: string; artist: string },
  flow?: { onReach?: (key: string) => void },
) {
  const surahs = React.useMemo(() => [...new Set(ayahs.map((x) => x.ayah.s))], [ayahs]);
  const queries = useQueries({
    queries: surahs.map((s) => ({
      queryKey: ["q2", "timing", reciter, s],
      queryFn: () => loadSurahTiming(reciter, s),
      ...forever,
    })),
  });
  const ready = queries.every((q) => q.data);
  const timings = React.useMemo(() => {
    const map = new Map<number, Q2SurahTiming>();
    queries.forEach((q, i) => q.data && map.set(surahs[i]!, q.data));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, surahs]);
  const plans = React.useMemo(
    () => (ready ? { page: pagePlan(ayahs, timings, true), ayahs: pagePlan(ayahs, timings, false) } : null),
    [ready, ayahs, timings],
  );

  const plansRef = React.useRef(plans);
  const timingsRef = React.useRef(timings);
  const flowRef = React.useRef(flow);
  /** The ayah to start from once its page's plan is ready (the next surah). */
  const pending = React.useRef<string | null>(null);
  const mediaRef = React.useRef(media);
  const cfg = React.useRef({ loop: false, talqeen: false, times: talqeenTimes, follow });
  const cursor = React.useRef({ part: 0, rep: 0, gap: 0 as ReturnType<typeof setTimeout> | 0 });
  const api = React.useRef<{ start: (part: number) => void; startAt: (key: string) => void; stop: () => void }>({
    start: () => {},
    startAt: () => {},
    stop: () => {},
  });
  const [phase, setPhase] = React.useState<PagePhase>("idle");
  const [current, setCurrent] = React.useState<string | null>(null);
  const [loop, setLoopState] = React.useState(false);
  const [talqeen, setTalqeenState] = React.useState(false);

  React.useLayoutEffect(() => {
    plansRef.current = plans;
    timingsRef.current = timings;
    flowRef.current = flow;
    mediaRef.current = media;
    cfg.current.times = talqeenTimes;
    cfg.current.follow = follow;
    // The page with the next surah is shown and ready: start it.
    const key = pending.current;
    if (key && plans?.ayahs?.some((p) => p.key === key)) {
      pending.current = null;
      api.current.startAt(key);
    }
  }, [plans, timings, flow, talqeenTimes, follow, media]);

  React.useEffect(() => {
    const audio = new Audio();
    const plan = () => (cfg.current.talqeen || cfg.current.follow ? plansRef.current?.ayahs : plansRef.current?.page) ?? null;
    const clearGap = () => {
      if (cursor.current.gap) clearTimeout(cursor.current.gap);
      cursor.current.gap = 0;
    };
    const stop = () => {
      clearGap();
      audio.pause();
      setPhase("idle");
      setCurrent(null);
    };
    const start = (part: number, fromMs?: number) => {
      const p = plan()?.[part];
      if (!p) return stop();
      clearGap();
      cursor.current.part = part;
      onShownPage();
      if (audio.src !== p.url) audio.src = p.url;
      audio.currentTime = (fromMs ?? p.from) / 1000;
      setPhase("reciting");
      setCurrent(cfg.current.talqeen || cfg.current.follow ? p.key : null);
      void audio.play().catch(stop);
    };
    // ── Carrying on past the page (flow.onReach) ──────────────────────────
    /**
     * Was the recitation, at the last look, on the shown page, and is that page still
     * shown? Only then may it move the page: if the reader turned the page themselves,
     * the recitation plays on where it is and the page stays where they put it.
     */
    let lastOnPage = false;
    let planAtLit: unknown = null;
    const onShownPage = () => {
      lastOnPage = true;
      planAtLit = plansRef.current;
    };
    let reached: string | null = null;
    const continuing = () => Boolean(flowRef.current?.onReach) && !cfg.current.talqeen && !cfg.current.loop;
    const onPage = (key: string) => plansRef.current?.ayahs?.some((p) => p.key === key) ?? false;
    /** The ayah ("s:a") at this point of a recitation file, from the timings loaded. */
    const keyAt = (url: string, ms: number): string | null => {
      for (const [s, t] of timingsRef.current) {
        if (t.audioUrl !== url) continue;
        const v = t.verses.find((x) => ms >= x.from - 60 && ms < x.to);
        return v ? `${s}:${v.a}` : null;
      }
      return null;
    };
    const surahOf = (url: string): number | null => {
      for (const [s, t] of timingsRef.current) if (t.audioUrl === url) return s;
      return null;
    };
    /** The recitation has walked off the shown page to `key`: the page follows it there. */
    const reach = (key: string) => {
      if (!lastOnPage || reached === key) return;
      if (plansRef.current !== planAtLit) {
        // The page was turned by hand: leave it there.
        lastOnPage = false;
        return;
      }
      reached = key;
      lastOnPage = false;
      flowRef.current?.onReach?.(key);
    };
    /** A surah's recording ended: the next surah starts once its page is shown. False: nothing follows. */
    const nextSurah = (url: string): boolean => {
      const s = surahOf(url);
      if (!continuing() || !s || s >= 114) return false;
      const key = `${s + 1}:1`;
      if (onPage(key)) {
        api.current.startAt(key);
        return true;
      }
      pending.current = key;
      onShownPage();
      reach(key);
      // Its page never came (turned away, or no data): stop waiting.
      window.setTimeout(() => {
        if (pending.current !== key) return;
        pending.current = null;
        setPhase("idle");
        setCurrent(null);
      }, 15000);
      return true;
    };

    // ── The phone's own player (the app, not talqeen) ─────────────────────
    let session: NativeRecitationSession | null = null;
    let poll: ReturnType<typeof setInterval> | undefined;
    let ranOnUnseen = false;
    let run = 0;
    const nativeStop = () => {
      run += 1;
      if (poll) clearInterval(poll);
      poll = undefined;
      const s = session;
      session = null;
      s?.pause();
    };
    const nativeStart = async (fromKey?: string): Promise<boolean> => {
      const merged = plansRef.current?.page;
      const byAyah = plansRef.current?.ayahs;
      if (!merged?.length || !byAyah) return false;
      // From an ayah of the page (its part, and its place in that part), or from the top.
      const from = fromKey ? byAyah.find((a) => a.key === fromKey) : undefined;
      const startIndex = from ? Math.max(0, merged.findIndex((p) => p.url === from.url && from.from >= p.from - 5 && from.from < p.to)) : 0;
      nativeStop();
      const mine = run;
      ranOnUnseen = false;
      onShownPage();
      reached = null;
      let lastUrl = merged[startIndex]!.url;
      setPhase("reciting");
      setCurrent(cfg.current.follow ? (from?.key ?? byAyah[0]?.key ?? null) : null);
      const meta = mediaRef.current;
      const started = await startNativeRecitation(
        {
          verses: merged.map((p) => ({ id: `q2page:${p.key}`, url: p.url, title: meta?.title ?? "القرآن الكريم", artist: meta?.artist ?? "", album: "القرآن الكريم — أثر" })),
          startIndex,
          rate: 1,
          volume: 1,
          repeat: "none",
          startPositionMs: from?.from ?? merged[startIndex]!.from,
        },
        {
          onVerse: () => {},
          onState: () => {},
          onEnded: () => {
            if (mine !== run) return;
            nativeStop();
            // Carrying on: the next surah, once its page is shown.
            if (nextSurah(lastUrl)) return;
            setPhase("idle");
            setCurrent(null);
          },
          onError: () => {
            if (mine !== run) return;
            nativeStop();
            setPhase("idle");
            setCurrent(null);
          },
          onInterrupted: () => {
            // The radio or another recitation took the player.
            if (mine !== run) return;
            session = null;
            if (poll) clearInterval(poll);
            poll = undefined;
            setPhase("idle");
            setCurrent(null);
          },
        },
      );
      if (mine !== run) {
        started?.pause();
        return true;
      }
      if (!started) return false;
      session = started;
      // Right after starting, the player can still report 0:00 for a moment: skipped.
      let settled = false;
      poll = setInterval(() => {
        if (document.visibilityState !== "visible") {
          ranOnUnseen = true;
          return;
        }
        void nativePlaybackPosition().then((pos) => {
          if (!pos || mine !== run || !session) return;
          const part = merged[pos.index];
          if (!part) return;
          if (!settled) {
            if (pos.index === startIndex && pos.positionMs < (from?.from ?? part.from) - 1500) return;
            settled = true;
          }
          lastUrl = part.url;
          if (continuing()) {
            // Mapped by recording and time against the page shown now (it may have turned).
            const lit = plansRef.current?.ayahs?.find((a) => a.url === part.url && pos.positionMs >= a.from - 60 && pos.positionMs < a.to);
            if (lit) {
              onShownPage();
              setCurrent(cfg.current.follow ? lit.key : null);
              return;
            }
            const key = keyAt(part.url, pos.positionMs);
            if (key && !onPage(key)) reach(key);
            // Between ayahs, or past the last one: the recording plays on; its end starts the next surah.
            return;
          }
          if (cfg.current.follow) {
            const lit = byAyah.find((a) => a.url === part.url && pos.positionMs >= a.from - 60 && pos.positionMs < a.to);
            setCurrent(lit?.key ?? null);
          }
          if (pos.positionMs < part.to) return;
          // The page went on while the screen was off: a recitation now, not this page's.
          if (ranOnUnseen) return;
          const next = pos.index + 1;
          if (merged[next]) void nativeSeek(merged[next]!.from, next);
          else if (cfg.current.loop) void nativeSeek(merged[0]!.from, 0);
          else {
            nativeStop();
            setPhase("idle");
            setCurrent(null);
          }
        });
      }, 150);
      return true;
    };

    /** In the audio element: the part of this page's plan holding `key`, and where in it that ayah begins. */
    const webStartAt = (key: string) => {
      const parts = plan();
      const ayah = plansRef.current?.ayahs?.find((a) => a.key === key);
      if (!parts || !ayah) return;
      const idx = parts.findIndex((p) => p.url === ayah.url && ayah.from >= p.from - 5 && ayah.from < p.to);
      if (idx < 0) return;
      cursor.current.rep = 0;
      reached = null;
      start(idx, ayah.from);
    };
    api.current = {
      start: (part) => {
        reached = null;
        if (hasNativeRecitation() && !cfg.current.talqeen) {
          audio.pause();
          void nativeStart().then((ok) => {
            if (!ok) start(part);
          });
          return;
        }
        start(part);
      },
      startAt: (key) => {
        pending.current = null;
        if (hasNativeRecitation() && !cfg.current.talqeen) {
          audio.pause();
          void nativeStart(key).then((ok) => {
            if (!ok) webStartAt(key);
          });
          return;
        }
        webStartAt(key);
      },
      stop: () => {
        pending.current = null;
        nativeStop();
        stop();
      },
    };
    const onTime = () => {
      const parts = plan();
      if (parts && !audio.paused && continuing()) {
        // Mapped by recording and time against the page shown now (it may have turned).
        const ms = audio.currentTime * 1000;
        const idx = parts.findIndex((q) => q.url === audio.src && ms >= q.from - 60 && ms < q.to);
        if (idx >= 0) {
          onShownPage();
          if (idx !== cursor.current.part) {
            cursor.current.part = idx;
            setCurrent(cfg.current.follow ? parts[idx]!.key : null);
          }
          return;
        }
        const key = keyAt(audio.src, ms);
        if (key && !onPage(key)) {
          // Walked off the page: it plays on, and the page follows.
          reach(key);
          return;
        }
        if (!lastOnPage) return;
      }
      const p = parts?.[cursor.current.part];
      if (!parts || !p || audio.paused || audio.currentTime * 1000 < p.to) return;
      const following = parts[cursor.current.part + 1];
      if (!cfg.current.talqeen && following && following.url === p.url && Math.abs(following.from - p.to) < 1500) {
        // The next ayah follows in the same recitation: carry on without stopping and
        // jumping back (which stuttered and repeated its first syllable); only the
        // lit ayah moves.
        cursor.current.part += 1;
        setCurrent(cfg.current.follow ? following.key : null);
        return;
      }
      audio.pause();
      if (cfg.current.talqeen) {
        // Your turn: as long as the reciter took, and a little more.
        setPhase("your-turn");
        cursor.current.gap = setTimeout(() => {
          cursor.current.gap = 0;
          if (cursor.current.rep + 1 < cfg.current.times) {
            cursor.current.rep += 1;
            start(cursor.current.part);
          } else {
            cursor.current.rep = 0;
            const next = cursor.current.part + 1;
            if (parts[next]) start(next);
            else if (cfg.current.loop) start(0);
            else stop();
          }
        }, (p.to - p.from) * 1.1 + 700);
        return;
      }
      const next = cursor.current.part + 1;
      if (parts[next]) start(next);
      else if (cfg.current.loop) start(0);
      else if (!nextSurah(p.url)) stop();
    };
    // The recording ran out before the page's end was seen (its last ayah ends the file).
    const onEnded = () => {
      if (cfg.current.talqeen) return;
      if (!nextSurah(audio.src)) stop();
    };
    // Checked every frame while playing, not only on «timeupdate» (about four times a
    // second), so an ayah ends on its last sound and not a quarter-second into the next.
    let frame = 0;
    const tick = () => {
      onTime();
      frame = audio.paused ? 0 : requestAnimationFrame(tick);
    };
    const onPlay = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("ended", onEnded);
    return () => {
      nativeStop();
      clearGap();
      // The page may be come back to: it says that nothing plays any more.
      pending.current = null;
      setPhase("idle");
      setCurrent(null);
      cancelAnimationFrame(frame);
      audio.pause();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("ended", onEnded);
    };
  }, []);

  return {
    ready: Boolean(plans?.page),
    failed: queries.some((q) => q.isError),
    playing: phase !== "idle",
    phase,
    /** The ayah being taught ("s:a"), in talqeen. */
    current,
    loop,
    talqeen,
    toggle() {
      if (phase !== "idle") api.current.stop();
      else {
        cursor.current.rep = 0;
        api.current.start(0);
      }
    },
    /** Recite from this ayah of the shown page ("s:a"). */
    startAt(key: string) {
      cursor.current.rep = 0;
      api.current.startAt(key);
    },
    setLoop(next: boolean) {
      cfg.current.loop = next;
      setLoopState(next);
    },
    setTalqeen(next: boolean) {
      api.current.stop();
      cfg.current.talqeen = next;
      setTalqeenState(next);
    },
  };
}
