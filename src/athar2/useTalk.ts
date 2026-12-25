/**
 * A page's look at one talk (running.ts holds the talk itself, and goes on with
 * it when the page is gone). With an `id` it is that talk; without one, a talk
 * that has not begun.
 */
import * as React from "react";
import { openTalk, readyNames, Running, runningOf, type TalkOptions } from "./running";
import type { Talk } from "./talks";

export { CHECKED, fromTheShelves, grow, leaveLately, speaksOf } from "./running";
export type { TalkOptions } from "./running";

const NONE: Talk = { id: "", title: "", turns: [], createdAt: 0, updatedAt: 0 };
const silent = () => () => undefined;

export function useTalk({ id = null, ...options }: TalkOptions & { id?: string | null } = {}) {
  /** The talk that has not begun. Once it has, it gets its address, and another one waits in its place. */
  const [fresh, setFresh] = React.useState(() => new Running()), [found, setFound] = React.useState<{ id: string; running: Running | null } | null>(null);
  const running = id === null ? fresh : runningOf(id) ?? (found?.id === id ? found.running : null);
  const talk = React.useSyncExternalStore(running?.subscribe ?? silent, running?.snapshot ?? (() => NONE), running?.snapshot ?? (() => NONE));
  React.useEffect(readyNames, []);
  React.useEffect(() => { if (id === null || runningOf(id)) return; let here = true; void openTalk(id).then((r) => { if (here) setFound({ id, running: r }); }); return () => { here = false; }; }, [id]);
  React.useLayoutEffect(() => { if (id === null) setFresh((f) => (f.talk.turns.length ? new Running() : f)); }, [id]);
  // Its page's own ways: they are taken away with the page, and the talk goes on without them.
  React.useLayoutEffect(() => { if (running) running.here = options; });
  React.useLayoutEffect(() => () => { if (running) running.here = { timings: running.here.timings }; }, [running]);

  const now = React.useRef(running);
  React.useLayoutEffect(() => { now.current = running; });
  const hands = React.useMemo(() => {
    const at = () => now.current;
    return {
      worldNow: () => (at() ?? new Running()).worldNow(), door: (text: string, heard?: string[]) => at()?.door(text, heard) ?? null, ask: (text: string, heard?: string[]) => at()?.ask(text, heard) ?? null,
      check: (message: string, pictured?: boolean, alone?: boolean) => at()?.check(message, pictured, alone), readOn: (turn: string) => at()?.readOn(turn), again: (turn: string) => at()?.again(turn), choose: (...a: Parameters<Running["choose"]>) => at()?.choose(...a),
      letGo: (...a: Parameters<Running["letGo"]>) => at()?.letGo(...a), undo: (turn: string, deed: string) => at()?.undo(turn, deed) ?? null, stop: () => at()?.stop(),
      /** Another talk in the place of the one that has not begun: for a page that has no addresses. */
      start: () => { const r = new Running(); now.current = r; setFresh(r); },
    };
  }, []);
  return { ...hands, running, talk, asking: talk.turns.some((t) => t.state === "asking"), /** Its address leads to nothing: it was deleted, or is another account's. */ lost: id !== null && found?.id === id && !found.running && !runningOf(id), /** It is being brought from the phone's store. */ coming: id !== null && !running };
}
