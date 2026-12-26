/** The voice as nine small bars. They are moved directly, ten times a second, without drawing the page again. */
import * as React from "react";

const N = 9;

export function Bars({ source, still = false }: { source: { watchLevel: (f: (level: number) => void) => () => void }; still?: boolean }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const bars = Array.from(box.children) as HTMLElement[];
    const past = new Array<number>(N).fill(0);
    const draw = () => bars.forEach((b, i) => (b.style.transform = `scaleY(${(0.16 + 0.84 * past[i]!).toFixed(3)})`));
    draw();
    return source.watchLevel((level) => {
      past.unshift(level);
      past.length = N;
      draw();
    });
  }, [source]);
  return (
    <span className={`hz-bars${still ? " is-still" : ""}`} ref={ref} aria-hidden="true">
      {Array.from({ length: N }, (_, i) => <i key={i} />)}
    </span>
  );
}
