/**
 * Asking by voice: it hears one question or request, and hands it to the page
 * as if it had been typed. The answer is written there. No machine reads it
 * aloud; only its ayahs are heard, from a reciter (recital.ts). The voice stays
 * open where the phone needs a word more: which of several, or yes or no.
 */
import * as React from "react";
import { holdScreenAwake } from "@/lib/screenAwake";
import { fold } from "../../supabase/functions/athar2/words";
import { askVoice } from "./askVoice";
import { dialectHere, type EarKind, earsHere, type HeardSound, listen, type Listening, type Unheard, writtenBetter } from "./ear";
import { holdSound, letSound } from "./held";
import { answerOf, type Heard, whatWasMeant } from "./mishear";
import { hushRecital, wake } from "./recital";
import type { Talk } from "./talks";
import { understand, type World } from "./understand";

export type VoiceStage =
  | { at: "off" }
  /** `sure`: what it is asking about, while it waits for yes or no. `which`: «نعم» to several choices does not say which. */
  | { at: "hearing"; words: string; ready: boolean; sure?: string; which?: boolean }
  /** The sound is being written down. */
  | { at: "writing" }
  /** What was heard is being taken in. */
  | { at: "waiting" }
  | { at: "rest"; why?: Unheard };

type Options = {
  talk: Talk; worldNow: () => World;
  door: (text: string, heard?: string[]) => string | null; ask: (text: string, heard?: string[]) => string | null; stop: () => void;
  /** This turn was asked by voice. */
  asked: (id: string) => void;
};
const BYE = /^(?:(?:خلاص|كفايه|كفايه كده|انهاء|انهي|اقفل|اغلق|مع السلامه|سلام|شكرا|شكرا لك|جزاك الله خيرا|بس كده|بس|stop|close|bye|thanks|thank you)(?: يا اثر| شكرا| كده)?)$/;

export function useVoice(options: Options) {
  const here = React.useRef(options);
  React.useLayoutEffect(() => { here.current = options; });
  const [stage, setStageState] = React.useState<VoiceStage>({ at: "off" }), stageRef = React.useRef(stage);
  const setStage = React.useCallback((s: VoiceStage) => { stageRef.current = s; setStageState(s); }, []);
  /** Which of its turns this is: what an older one brings is not heard. */
  const run = React.useRef(0), ear = React.useRef<Listening | null>(null), ears = React.useRef<EarKind[] | null>(null), level = React.useRef<(n: number) => void>(() => undefined), awake = React.useRef<(() => void) | null>(null);

  const quietDown = React.useCallback(() => { run.current++; ear.current?.drop(); ear.current = null; level.current(0); }, []);
  const end = React.useCallback(() => { quietDown(); if (stageRef.current.at !== "off") setStage({ at: "off" }); awake.current?.(); awake.current = null; letSound(); }, [quietDown, setStage]);
  // Leaving the page ends it.
  React.useEffect(() => () => { quietDown(); awake.current?.(); letSound(); }, [quietDown]);

  const hearRef = React.useRef<(more?: { sure?: string; which?: boolean }) => void>(() => undefined);
  /** The turn that was handed over last: a quick «نعم» may be heard before the page has drawn the question it answers. */
  const lastHanded = React.useRef<string | null>(null);
  /** An answer may still be on its way when they ask something else: it is stopped, and what came of it stays on the page. */
  const makeRoom = React.useCallback(async (): Promise<void> => {
    const turns = () => here.current.talk.turns, busy = () => turns().some((t) => t.state === "asking"), undrawn = () => lastHanded.current !== null && !turns().some((t) => t.id === lastHanded.current);
    if (busy()) here.current.stop();
    for (let i = 0; i < 40 && (busy() || undrawn()); i++) await new Promise((r) => setTimeout(r, 25));
    lastHanded.current = null;
  }, []);
  /** It is on the page now, and answered there. Where the phone has a question of its own, their word is waited for. */
  const handed = React.useCallback((id: string | null, text: string) => {
    if (!id) return setStage({ at: "rest", why: "broken" });
    lastHanded.current = id;
    here.current.asked(id);
    const u = understand(text, here.current.worldNow());
    if (u && "ask" in u) hearRef.current(); else end();
  }, [end, setStage]);
  const took = React.useCallback(async (got: HeardSound): Promise<void> => {
    const mine = run.current, sure = stageRef.current.at === "hearing" ? stageRef.current.sure : undefined;
    await makeRoom();
    if (mine !== run.current) return;
    const { worldNow, door, ask, talk } = here.current;
    let heard: Heard = got, text = got.text.trim();
    if (sure) { const said = answerOf(got, ["نعم", "لا"]); if (said === 0) return handed(door(sure, []), sure); if (said === "no" || said === 1) return hearRef.current(); }
    if (BYE.test(fold(text))) return end();
    // The phone's own question: one of its choices, in the person's words.
    const last = talk.turns.at(-1), asks = last?.by === "phone" ? last.shown.find((s) => s.piece.type === "ask") : undefined, pick = asks ? answerOf(got, asks.labels ?? asks.piece.options ?? []) : null;
    if (asks && typeof pick === "number") { const option = asks.piece.options?.[pick]; if (option) return handed(door(option, []) ?? ask(option, []), option); }
    // «لا» leaves it, and «نعم» to several does not say which: neither is a question for Athar.
    if (asks && pick === "no") return end();
    if (asks && pick === "yes") return hearRef.current({ which: true });
    // Or what was missing, in words of their own: «الساعة عشرة» after «في أي ساعة أذكّرك؟».
    if (asks && last && text) { const whole = `${last.question} ${text}`, u = understand(whole, worldNow()); if (u && "do" in u) return handed(door(whole, []), whole); }
    let meant = whatWasMeant(heard, worldNow());
    if (!meant && got.sound) {
      setStage({ at: "writing" });
      heard = await writtenBetter(got);
      if (mine !== run.current) return;
      text = heard.text.trim(); meant = whatWasMeant(heard, worldNow());
    }
    if (!text) return setStage({ at: "rest", why: "silence" });
    if (meant?.sure) return handed(door(meant.say, heard.others), meant.say);
    // Heard crookedly, and it would change something: they are asked first, on the screen.
    if (meant) return hearRef.current({ sure: meant.say });
    handed(ask(text, heard.others), text);
  }, [end, handed, makeRoom, setStage]);

  /** Hears one question. */
  const hear = React.useCallback((more: { sure?: string; which?: boolean } = {}) => {
    quietDown();
    const mine = run.current;
    setStage({ at: "hearing", words: "", ready: false, ...more });
    void (async () => {
      const list = (ears.current ??= await earsHere());
      if (mine !== run.current) return;
      const kind = list[0];
      if (!kind) return setStage({ at: "rest", why: "none" });
      const now = () => mine === run.current;
      const one = ear.current = listen({
        kind, locale: dialectHere(), onLevel: (n) => { if (now()) level.current(n); },
        onReady: () => { if (now() && stageRef.current.at === "hearing") setStage({ ...stageRef.current, ready: true }); },
        onWords: (words) => { if (now() && stageRef.current.at === "hearing") setStage({ ...stageRef.current, words, ready: true }); },
        onWriting: () => { if (now()) setStage({ at: "writing" }); },
      });
      const got = await one.over;
      if (!now() || got === null) return;
      ear.current = null; level.current(0);
      if (typeof got !== "string") {
        // The stage may have gone to «writing» meanwhile: the question it asked is not forgotten.
        setStage(more.sure ? { at: "hearing", words: got.text, ready: true, sure: more.sure } : { at: "waiting" });
        return void took(got);
      }
      // This ear knows no Arabic, or has no way to its own server: the next one tries.
      if ((got === "language" || got === "none" || (got === "network" && kind === "browser" && navigator.onLine !== false)) && list.length > 1) { ears.current = list.slice(1); return hearRef.current(more); }
      setStage({ at: "rest", why: got });
    })();
  }, [quietDown, setStage, took]);
  React.useLayoutEffect(() => { hearRef.current = hear; });

  /** Begins, from a touch. `said`: a question that was already spoken, to Siri. */
  const begin = React.useCallback((said?: string) => {
    hushRecital(); wake(); holdSound(); awake.current ??= holdScreenAwake(); quietDown();
    if (!said) { hear(); return; }
    setStage({ at: "waiting" });
    void took({ text: said, others: [] });
  }, [hear, quietDown, setStage, took]);
  /** A touch on the mark: I am done, stop hearing, or hear me. */
  const tap = React.useCallback(() => {
    const now = stageRef.current;
    if (now.at === "hearing") { if (now.words) ear.current?.finish(); else { quietDown(); setStage({ at: "rest" }); } return; }
    wake(); hear();
  }, [hear, quietDown, setStage]);
  const answer = React.useCallback((yes: boolean) => {
    const now = stageRef.current, say = now.at === "hearing" ? now.sure : undefined;
    if (!say) return;
    quietDown();
    if (yes) handed(here.current.door(say, []), say); else hear();
  }, [handed, hear, quietDown]);
  /** Quiet, without closing. */
  const rest = React.useCallback(() => { if (stageRef.current.at === "off") return; quietDown(); setStage({ at: "rest" }); }, [quietDown, setStage]);

  // A call has come, or the page went out of sight: nothing listens for a page that is not seen.
  React.useEffect(() => {
    if (stage.at === "off") return;
    let off: { remove(): Promise<void> } | null = null, gone = false;
    const hidden = () => { if (document.hidden) rest(); };
    document.addEventListener("visibilitychange", hidden);
    void askVoice()?.addListener("ear", ({ state }) => { if (state === "interrupted") rest(); }).then((h) => { if (gone) void h.remove(); else off = h; }, () => undefined);
    return () => { gone = true; document.removeEventListener("visibilitychange", hidden); void off?.remove(); };
    // Once for as long as it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage.at === "off", rest]);

  /** The loudness, for whoever draws it. */
  const follow = React.useCallback((draw: (n: number) => void) => { level.current = draw; return () => { level.current = () => undefined; }; }, []);
  return { stage, follow, begin, tap, answer, end };
}
export type Voice = ReturnType<typeof useVoice>;
