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
 */
export function usePageAudio(ayahs: PageAyah[], reciter: number, talqeenTimes = 3, follow = false, media?: { title: string; artist: string }) {
  const surahs = React.useMemo(() => [...new Set(ayahs.map((x) => x.ayah.s))], [ayahs]);
  const queries = useQueries({
    queries: surahs.map((s) => ({
      queryKey: ["q2", "timing", reciter, s],
      queryFn: () => loadSurahTiming(reciter, s),
      staleTime: Infinity,
      gcTime: Infinity,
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
  const mediaRef = React.useRef(media);
  const cfg = React.useRef({ loop: false, talqeen: false, times: talqeenTimes, follow });
  const cursor = React.useRef({ part: 0, rep: 0, gap: 0 as ReturnType<typeof setTimeout> | 0 });
  const api = React.useRef<{ start: (part: number) => void; stop: () => void }>({ start: () => {}, stop: () => {} });
  const [phase, setPhase] = React.useState<PagePhase>("idle");
  const [current, setCurrent] = React.useState<string | null>(null);
  const [loop, setLoopState] = React.useState(false);
  const [talqeen, setTalqeenState] = React.useState(false);

  React.useLayoutEffect(() => {
    plansRef.current = plans;
    mediaRef.current = media;
    cfg.current.times = talqeenTimes;
    cfg.current.follow = follow;
  }, [plans, talqeenTimes, follow, media]);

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
    const start = (part: number) => {
      const p = plan()?.[part];
      if (!p) return stop();
      clearGap();
      cursor.current.part = part;
      if (audio.src !== p.url) audio.src = p.url;
      audio.currentTime = p.from / 1000;
      setPhase("reciting");
      setCurrent(cfg.current.talqeen || cfg.current.follow ? p.key : null);
      void audio.play().catch(stop);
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
    const nativeStart = async (): Promise<boolean> => {
      const merged = plansRef.current?.page;
      const byAyah = plansRef.current?.ayahs;
      if (!merged?.length || !byAyah) return false;
      nativeStop();
      const mine = run;
      ranOnUnseen = false;
      setPhase("reciting");
      setCurrent(cfg.current.follow ? byAyah[0]?.key ?? null : null);
      const meta = mediaRef.current;
      const started = await startNativeRecitation(
        {
          verses: merged.map((p) => ({ id: `q2page:${p.key}`, url: p.url, title: meta?.title ?? "القرآن الكريم", artist: meta?.artist ?? "", album: "القرآن الكريم — أثر" })),
          startIndex: 0,
          rate: 1,
          volume: 1,
          repeat: "none",
          startPositionMs: merged[0]!.from,
        },
        {
          onVerse: () => {},
          onState: () => {},
          onEnded: () => {
            if (mine !== run) return;
            nativeStop();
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
            if (pos.index === 0 && pos.positionMs < part.from - 1500) return;
            settled = true;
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

    api.current = {
      start: (part) => {
        if (hasNativeRecitation() && !cfg.current.talqeen) {
          audio.pause();
          void nativeStart().then((ok) => {
            if (!ok) start(part);
          });
          return;
        }
        start(part);
      },
      stop: () => {
        nativeStop();
        stop();
      },
    };
    const onTime = () => {
      const parts = plan();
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
      else stop();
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
    return () => {
      nativeStop();
      clearGap();
      cancelAnimationFrame(frame);
      audio.pause();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("play", onPlay);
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
