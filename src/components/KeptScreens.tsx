import * as React from "react";
import { PresenceContext } from "framer-motion";
import {
  createRoutesFromElements,
  matchRoutes,
  NavigationType,
  Routes,
  UNSAFE_LocationContext as LocationContext,
  useLocation,
  useNavigationType,
  type Location,
} from "react-router-dom";
import { LivePlaces } from "@/components/AppRouter";
import { NOTHING_KEPT, show, type Kept, type KeptScreen } from "@/lib/keptScreens";
import { useNoorStore } from "@/store/noorStore";

/** One of the app's frames (App.tsx): what stays round its screens (the bars), and the routes of the screens in it. */
export type Frame = { id: string; around: (screens: React.ReactNode) => React.ReactNode; pages: React.ReactNode };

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
function Kept({ className, on, back, children }: { className: string; on: boolean; back: boolean; children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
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
    <div ref={box} className={`kept ${className}`} data-on={on ? "" : undefined} data-back={back ? "" : undefined}>
      <PresenceContext.Provider value={GOES_ON}>
        <React.Activity mode={on ? "visible" : "hidden"}>{children}</React.Activity>
      </PresenceContext.Provider>
    </div>
  );
}
/** The same for what Framer Motion moves: shown again, it goes on from where it was, and not from its `initial`. */
const GOES_ON = { id: "kept", isPresent: true, keepValuesOnRemount: true, register: () => () => undefined };

const Screen = React.memo(function Screen({ screen, on, pages }: { screen: KeptScreen; on: boolean; pages: React.ReactNode }) {
  return (
    <Kept className="screen" on={on} back={screen.back}>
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
      <Kept className="frame" on={shown} back={back}>
        <At location={last.location}>
          {frame.around(screens.map((screen) => <Screen key={screen.id} screen={screen} on={screen.id === on} pages={frame.pages} />))}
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

/** Which frame a screen is drawn in, and the route it is of. */
function sorter(frames: readonly Frame[]) {
  const tables = frames.map((frame) => ({ id: frame.id, routes: createRoutesFromElements(frame.pages) }));
  return (path: string) => {
    for (const { id, routes } of tables) {
      const found = matchRoutes(routes, path);
      if (found) return { frame: id, sort: `${id}:${found.map((m) => m.route.path ?? "").join("/")}` };
    }
    return { frame: frames.at(-1)!.id, sort: path };
  };
}

/**
 * The app's screens in their frames (the first frame that has a route for an
 * address draws it). Which are kept alive beneath the one on the glass:
 * src/lib/keptScreens.ts.
 */
export function KeptScreens({ frames }: { frames: readonly Frame[] }) {
  const location = useLocation();
  const inPlace = useNavigationType() === NavigationType.Replace;
  const live = React.useContext(LivePlaces);
  // In another design every screen is drawn anew: only the one on the glass is.
  const design = useNoorStore((s) => s.prefs.designMode);
  const sortOf = React.useMemo(() => sorter(frames), [frames]);
  const [state, setState] = React.useState<{ kept: Kept; location: Location | null; design: typeof design }>({ kept: NOTHING_KEPT, location: null, design });
  let { kept } = state;
  if (state.location !== location || state.design !== design) {
    kept = show(state.design === design ? kept : { ...kept, screens: [] }, location, live, sortOf, inPlace);
    setState({ kept, location, design });
  }
  return frames.map((frame) => {
    const screens = kept.screens.filter((s) => s.frame === frame.id);
    return screens.length ? <Framed key={frame.id} frame={frame} screens={screens} on={kept.on} /> : null;
  });
}
