import * as React from "react";
import { parseColor, skyPalette, type SkyPalette } from "./sky/skyMath";

function readPalette(): SkyPalette {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const color = (name: string) => parseColor(style.getPropertyValue(name));
  return skyPalette(root.classList, color("--bg") ?? [7, 8, 11], color("--accent") ?? [255, 215, 128], color("--accent-2") ?? [154, 230, 255]);
}

/** The sky's colours, taken from the theme that is on <html> now (`theme` alone does not say: «سماء» changes with the prayers). */
export function useSkyPalette(): SkyPalette {
  const [palette, setPalette] = React.useState(readPalette);
  React.useLayoutEffect(() => {
    let key = JSON.stringify(palette);
    const read = () => {
      const next = readPalette();
      const nextKey = JSON.stringify(next);
      if (nextKey === key) return;
      key = nextKey;
      setPalette(next);
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    return () => watch.disconnect();
    // The observer keeps its own key; it starts once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return palette;
}
