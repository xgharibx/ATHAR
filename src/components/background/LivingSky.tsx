/**
 * The classic design's sky: stars at three depths wheeling slowly round the
 * pole, the Milky Way arching over the whole of it, tonight's Moon, clouds that
 * light up as they pass it, and mist low down, all in the theme's own colour. The
 * stars go out behind every word.
 *
 * `whole={false}`: only the stars, over a page that paints its own colours.
 */
import * as React from "react";
import { eveningFigures } from "@/components/ufuq/garden/gardenMath";
import type { SkyPalette } from "./sky/skyMath";
import { SkyEngine } from "./sky/SkyEngine";
import { Resting } from "@/lib/resting";

export type LivingSkyProps = {
  palette: SkyPalette;
  whole?: boolean;
  /** The page has settled, so the graphics chip may start. */
  ready: boolean;
  moving: boolean;
  meteors?: boolean;
  dark?: boolean;
  /** Today's tasbeeh: that many gold stars stay in the sky, up to a hundred. */
  dayTotal?: number;
  roots: () => Array<Element | null | undefined>;
  onMoving?: (painted: boolean) => void;
};

export default function LivingSky({ palette, whole = true, ready, moving, meteors = false, dark = true, dayTotal = 0, roots, onMoving }: LivingSkyProps) {
  const host = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<SkyEngine | null>(null);
  const first = React.useRef({ palette, whole, ready, moving, meteors, dark, dayTotal, roots, onMoving });

  // (Out of sight with its page it stands still by itself, and goes on when that is come back to.)
  const [resting] = React.useState(() => new Resting<SkyEngine>((sky) => sky.destroy()));
  React.useLayoutEffect(() => {
    const date = new Date();
    const sky = resting.take() ?? new SkyEngine(host.current!, { ...first.current, date, figures: eveningFigures(date.getMonth()) });
    engine.current = sky;
    return () => {
      engine.current = null;
      resting.put(sky);
    };
  }, [resting]);

  React.useEffect(() => {
    first.current = { ...first.current, palette, meteors, dark, ready, moving };
    engine.current?.setOptions({ palette, meteors, dark });
    engine.current?.setMoving(ready, moving);
  }, [palette, meteors, dark, ready, moving]);

  React.useEffect(() => {
    first.current = { ...first.current, dayTotal };
    engine.current?.setDayTotal(dayTotal);
  }, [dayTotal]);

  return <div ref={host} className="absolute inset-0 overflow-hidden" data-living-sky="" />;
}
