import * as React from "react";
import { PresenceContext } from "framer-motion";
import { flushSync } from "react-dom";
import { NavigationType, Routes, UNSAFE_LocationContext as LocationContext, useLocation, useNavigationType, type Location } from "react-router-dom";
import { LastMove } from "@/components/AppRouter";
import { cardsOf } from "@/components/ufuq/cards";
import { NOTHING_KEPT, show, tidy, type Kept, type KeptScreen } from "@/lib/keptScreens";
import { arrives, beforeChange, isSeen, leaves, play, type Level } from "@/lib/screenMotion";
import { screenFinder, type Frame } from "@/lib/screens";
import { useNoorStore } from "@/store/noorStore";

/**
 * What is inside goes on seeing its own address, whatever is shown over it: a
 * screen beneath does not turn into another, nor is it drawn again with each
 * move. (`<Routes location>` gives an address too, but a new one each time.)
 */
function At({ location, children }: { location: Location; children: React.ReactNode }) {
  const value = React.useMemo(() => ({ location, navigationType: NavigationType.Pop }), [location]);
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

/**
 * Something that is on the glass or waits beneath it, out of sight, with its
 * timers, sounds and listeners stopped (React's Activity). It is there again in
 * one frame, as it was left. To the browser it is drawn anew then, and all that
 * makes an entrance would make it once more: that is over at once.
 */
function Kept({ level, on, back, cards, keys, children }: { level: Level; on: boolean; back: boolean; cards?: string; keys?: string; children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  // How it comes and goes: screenMotion.ts. (What ends here runs once React has hidden it, and before anything is drawn.)
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!on || !el) return;
    if (level === "screen") arrives(el);
    return () => leaves(el, level);
  }, [on, level]);
  React.useLayoutEffect(() => {
    if (!on || !back) return;
    for (const animation of box.current?.getAnimations?.({ subtree: true }) ?? []) {
      const { effect } = animation;
      if (!(animation instanceof CSSAnimation) || !(effect instanceof KeyframeEffect) || effect.getComputedTiming().endTime === Infinity) continue;
      // (A screen opened just now in a frame that is come back to is new.)
      if (!effect.target?.closest(".screen:not([data-back])")) animation.finish();
    }
  }, [on, back]);
  return (
    <div ref={box} className={`kept ${level}`} data-on={on ? "" : undefined} data-back={back ? "" : undefined} data-cards={cards} data-keys={keys}>
      <div className="held">
        <PresenceContext.Provider value={GOES_ON}>
          <React.Activity mode={on ? "visible" : "hidden"}>{children}</React.Activity>
        </PresenceContext.Provider>
      </div>
    </div>
  );
}
/** The same for what Framer Motion moves: shown again, it goes on from where it was, and not from its `initial`. */
const GOES_ON = { id: "kept", isPresent: true, keepValuesOnRemount: true, register: () => () => undefined };

const Screen = React.memo(function Screen({ screen, on, pages }: { screen: KeptScreen; on: boolean; pages: React.ReactNode }) {
  return (
    <Kept level="screen" on={on} back={screen.back} cards={cardsOf(screen.location.pathname) ?? undefined} keys={screen.keys.join(" ")}>
      <div className="route-page-wrapper">
        <At location={screen.location}>
          <Routes>{pages}</Routes>
        </At>
      </div>
    </Kept>
  );
});

type FrameProps = { frame: Frame; screens: KeptScreen[]; on: number };

/** A frame with its screens. It waits too, beneath a page of another frame (the app under the Quran's reader). */
const Framed = React.memo(
  function Framed({ frame, screens, on }: FrameProps) {
    const last = screens.reduce((a, b) => (b.turn > a.turn ? b : a));
    // Once hidden, a frame is one that is come back to.
    const shown = last.id === on;
    const [back, setBack] = React.useState(false);
    if (!shown && !back) setBack(true);
    return (
      <Kept level="frame" on={shown} back={back}>
        <At location={last.location}>
          {frame.around(screens.map((screen) => <Screen key={screen.id} screen={screen} on={screen === last} pages={frame.pages} />))}
        </At>
      </Kept>
    );
  },
  (was, is) =>
    was.frame === is.frame &&
    was.screens.length === is.screens.length &&
    was.screens.every((screen, i) => screen === is.screens[i]) &&
    was.screens.some((s) => s.id === was.on) === is.screens.some((s) => s.id === is.on),
);

/** Says when another screen (or the next of its row, in the same one) is about to be put in the page: the only time to see how it stands. React has no hook for it. */
class BeforeChange extends React.Component<{ on: number; path: string; tell: (stays: boolean) => void }> {
  override getSnapshotBeforeUpdate(was: { on: number; path: string }) {
    const { on, path, tell } = this.props;
    if (was.on !== on || was.path !== path) tell(was.on === on);
    return null;
  }
  override componentDidUpdate() {}
  override render() {
    return null;
  }
}

/**
 * The app's screens in their frames (the first frame that has a route for an
 * address draws it). Which are kept alive beneath the one on the glass:
 * src/lib/keptScreens.ts.
 */
export function KeptScreens({ frames }: { frames: readonly Frame[] }) {
  const location = useLocation();
  const inPlace = useNavigationType() === NavigationType.Replace;
  const move = React.useContext(LastMove);
  // In another design every screen is drawn anew: only the one on the glass is.
  const design = useNoorStore((s) => s.prefs.designMode);
  const kindOf = React.useMemo(() => screenFinder(frames), [frames]);
  const [state, setState] = React.useState<State>({ kept: NOTHING_KEPT, live: null, location: null, design, from: null });
  let { kept, live, from } = state;
  const onGlass = () => kept.screens.find((s) => s.id === kept.on) ?? null;
  if (state.location !== location || state.design !== design) {
    from = state.design === design ? onGlass() : null;
    live = move?.live ?? null;
    kept = show(from ? kept : { ...kept, screens: [] }, location, live, kindOf, { inPlace, seen: isSeen(move?.way) });
    setState({ kept, live, location, design, from });
  }
  const to = onGlass()!;
  const stays = tidy(kept, live) === kept;
  React.useLayoutEffect(() => {
    const left = () => flushSync(() => setState((now) => ({ ...now, kept: tidy(now.kept, now.live) })));
    queueMicrotask(() => play(stays ? undefined : left));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each move
  }, [kept.on, to.location.pathname]);
  return (
    <>
      <BeforeChange
        on={kept.on}
        path={to.location.pathname}
        tell={(stays) => beforeChange(from && move ? move.way : "still", from?.frame === to.frame ? "screen" : "frame", from?.location.pathname ?? "", to.location.pathname, stays)}
      />
      {frames.map((frame) => {
        const screens = kept.screens.filter((s) => s.frame === frame.id);
        return screens.length ? <Framed key={frame.id} frame={frame} screens={screens} on={kept.on} /> : null;
      })}
    </>
  );
}

type State = {
  kept: Kept;
  /** The places that could be come back to as this was shown. */
  live: ReadonlySet<string> | null;
  location: Location | null;
  design: string | undefined;
  /** The screen that was on the glass before. */
  from: KeptScreen | null;
};
