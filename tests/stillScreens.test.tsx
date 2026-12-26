// @vitest-environment jsdom
/**
 * A screen nobody is touching should not be redrawn. Before this round the
 * classic home redrew itself about a hundred times a second while it sat
 * still (an endless flower and ring on the design switch, a Lottie pulse, a
 * glowing button), the prayer times page repainted its countdown dot on every
 * frame, and each finished dhikr card re-styled the page sixty times a second.
 * A tap also saved the whole store three times where once is enough.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { DesignSwitch } from "@/components/layout/DesignSwitch";
import { useNoorStore } from "@/store/noorStore";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule whose selector list mentions `needle`, with its declarations. */
function rulesWith(css: string, needle: string): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = [];
  for (const m of strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].includes(needle)) out.push({ selector: m[1].trim(), body: m[2] });
  }
  return out;
}

function keyframes(css: string, name: string): string {
  const text = strip(css);
  const at = text.indexOf(`@keyframes ${name}`);
  if (at < 0) throw new Error(`no @keyframes ${name}`);
  let i = text.indexOf("{", at) + 1;
  let depth = 1;
  const start = i;
  while (depth && i < text.length) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") depth -= 1;
    i += 1;
  }
  return text.slice(start, i - 1);
}

describe("the classic floating nav slides, it never fades", () => {
  const globals = read("src/styles/globals.css");

  it("every rule that hides it moves it and hides it, without touching opacity", () => {
    const rules = rulesWith(globals, ".floating-nav-row").filter(({ body }) => /visibility:\s*hidden|nav-hidden/.test(body) || /opacity/.test(body));
    // The rule set that hides the bar: scrolling, dialogs, focus modes, full-screen surfaces.
    expect(rules.length).toBeGreaterThanOrEqual(7);
    for (const { selector, body } of rules) {
      expect(body, selector).not.toMatch(/opacity/);
      expect(body, selector).toMatch(/visibility:\s*hidden/);
      expect(body, selector).toMatch(/translateY\(1[24]0%\)/);
    }
  });

  it("the bar itself does not transition opacity, and comes back visible at once", () => {
    const base = rulesWith(globals, ".floating-nav-row").find(({ selector }) => selector === ".floating-nav-row")!;
    // The shared slide length; back visible at once.
    expect(base.body).toMatch(/transform var\(--dur-open\)/);
    expect(base.body).toMatch(/visibility 0s/);
    expect(base.body).not.toMatch(/opacity/);
    const hidden = rulesWith(globals, ".floating-nav-row.nav-hidden")[0];
    // Hidden only once the slide has finished: the same named length as the slide.
    expect(hidden.body).toMatch(/transform var\(--dur-open\)/);
    expect(hidden.body).toMatch(/visibility 0s linear var\(--dur-open\)/);
  });

  it("the quick buttons beside it keep their fade (they are not frosted)", () => {
    const fab = rulesWith(globals, ".fab").filter(({ selector }) => selector.includes("data-sheet"));
    expect(fab.some(({ body }) => /opacity: 0/.test(body))).toBe(true);
  });
});

describe("nothing on a still screen repaints itself forever", () => {
  const globals = read("src/styles/globals.css");
  const paint = /box-shadow|background-position|stroke-dashoffset|filter|color/;

  it("the countdown's live dot pulses with a growing copy of itself", () => {
    const frames = keyframes(globals, "countdownPing");
    expect(frames).toMatch(/transform: scale/);
    expect(frames).not.toMatch(paint);
    const dot = rulesWith(globals, ".countdown-live-dot").find(({ selector }) => selector === ".countdown-live-dot")!;
    expect(dot.body).not.toMatch(/animation/);
    const ring = rulesWith(globals, ".countdown-live-dot::after")[0];
    expect(ring.body).toMatch(/countdownPing 1\.6s ease-out infinite/);
  });

  it("a new button's halo breathes by fading a layer, not by animating its shadow", () => {
    const frames = keyframes(globals, "new-glow-breathe");
    expect(frames).toMatch(/opacity/);
    expect(frames).not.toMatch(paint);
    const glow = rulesWith(globals, ".new-glow").find(({ selector }) => selector === ".new-glow")!;
    expect(glow.body).not.toMatch(/animation/);
    expect(rulesWith(globals, ".new-glow::after")[0].body).toMatch(/new-glow-breathe 3\.2s/);
  });

  it("the frosted streak badge stays still while a glow layer around it breathes", () => {
    const frames = keyframes(globals, "streakGlow");
    expect(frames).toMatch(/opacity/);
    expect(frames).not.toMatch(paint);
    const badge = rulesWith(globals, ".streak-fire").find(({ selector }) => selector === ".streak-fire")!;
    expect(badge.body).not.toMatch(/animation|opacity|filter/);
    expect(rulesWith(globals, ".streak-fire::after")[0].body).toMatch(/streakGlow 2s/);
  });

  it("the focus-mode exit and the update pill pulse with a spreading ring, not an animated shadow", () => {
    for (const name of ["focusModePulse", "update-pill-breathe"]) {
      const frames = keyframes(globals, name);
      expect(frames, name).toMatch(/transform: scale/);
      expect(frames, name).not.toMatch(paint);
    }
    expect(rulesWith(globals, ".focus-mode-exit::after")[0].body).toMatch(/focusModePulse/);
    const pill = rulesWith(globals, ".update-pill").find(({ selector }) => selector === ".update-pill")!;
    expect(pill.body).not.toMatch(/animation/);
    expect(rulesWith(globals, ".update-pill::after")[0].body).toMatch(/update-pill-breathe/);
  });

  it("a sheet's stars twinkle by fading, not through a brightness filter", () => {
    for (const name of ["sheet-stars-twinkle-a", "sheet-stars-twinkle-b"]) {
      const frames = keyframes(globals, name);
      expect(frames, name).toMatch(/opacity/);
      expect(frames, name).not.toMatch(paint);
    }
    expect(strip(globals)).not.toMatch(/sheet-stars-twinkle\s/);
  });

  it("a finished dhikr card has no shimmer", () => {
    expect(strip(globals)).not.toMatch(/doneShimmer|\.done-shimmer/);
    expect(read("src/components/dhikr/DhikrCard.tsx")).not.toMatch(/done-shimmer/);
  });

  it("the design switch's ring plays a few times; its flower keeps growing and resting", () => {
    const css = strip(read("src/styles/designSwitch.css"));
    expect(css).toMatch(/ds-ring 2\.8s ease-out 4 both/);
    // The flower loops for as long as the switch is shown (asked for), moving
    // only small shapes; reduce-motion stops it.
    expect(css).toMatch(/ds-stem 4\.8s ease-in-out infinite/);
    expect(css).toMatch(/ds-bloom 4\.8s var\(--ease-[a-z]+\) infinite/);
    for (const name of ["ds-leaf", "ds-bloom"]) expect(keyframes(css, name), name).not.toMatch(paint);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.ds-flower\.is-growing \*/);
    expect(read("src/components/layout/DesignSwitch.tsx")).toMatch(/<Flower growing \/>/);
  });

  it("the flower's moving parts are whole drawings, which the compositor can move", () => {
    // A part inside a drawing cannot be: it made the browser lay out and repaint every page on every frame.
    const flower = /function Flower[\s\S]*?\n}/.exec(read("src/components/layout/DesignSwitch.tsx"))![0];
    const moving = [...strip(read("src/styles/designSwitch.css")).matchAll(/\.ds-flower\.is-growing \.([\w-]+) \{/g)].map((m) => m[1]);
    expect(moving).toHaveLength(4);
    for (const part of moving) expect(flower, part).toMatch(new RegExp(`<svg className="[^"]*\\b${part}"`));
    expect(flower).not.toMatch(/<(path|g|ellipse)[^>]*ds-(stem|leaf|bloom)/);
  });

  it("a finger that starts on the home's strip of sections can still scroll the page", () => {
    expect(read("src/pages/Home.tsx")).toMatch(/touchAction: draggingStripId \? "none" : "pan-x pan-y"/);
  });

  it("the classic home has no pulsing circle behind its greeting", () => {
    expect(read("src/pages/Home.tsx")).not.toMatch(/HomePulse|home-pulse/);
    expect(read("package.json")).not.toMatch(/lottie-react/);
  });
});

describe("the design switch's hint", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const setDesign = (designMode: "classic" | "ufuq") =>
    useNoorStore.setState((s) => ({ prefs: { ...s.prefs, designMode } }));
  const button = () => host.querySelector<HTMLButtonElement>(".ds-switch")!;

  it("shows in the classic design until the switch has been found", () => {
    setDesign("classic");
    act(() => root.render(<DesignSwitch />));
    expect(button().classList.contains("is-new")).toBe(true);
    expect(host.querySelector(".ds-flower.is-growing")).not.toBeNull();
  });

  it("does not show in «أفق», and being there counts as having found it", () => {
    setDesign("ufuq");
    act(() => root.render(<DesignSwitch />));
    expect(button().classList.contains("is-new")).toBe(false);
    // The flower itself keeps growing in both designs; only the hint ring is off.
    expect(host.querySelector(".ds-flower.is-growing")).not.toBeNull();
    expect(localStorage.getItem("athar_design_switch_seen")).toBe("1");
  });
});

describe("a tap saves once, not three times", () => {
  beforeEach(() => {
    useNoorStore.getState().ensureDailyResets();
    useNoorStore.setState({ progress: {}, sectionResume: {} });
  });

  function countUpdates(run: () => void): number {
    let updates = 0;
    const unsub = useNoorStore.subscribe(() => { updates += 1; });
    try {
      run();
    } finally {
      unsub();
    }
    return updates;
  }

  it("a count and today's activity are one update", () => {
    const day = new Date();
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    const before = useNoorStore.getState().activity[key] ?? 0;
    const updates = countUpdates(() => {
      useNoorStore.getState().increment({ sectionId: "sunan_test", index: 0, target: 3 });
    });
    expect(updates).toBe(1);
    expect(useNoorStore.getState().progress["sunan_test:0"]).toBe(1);
    expect(useNoorStore.getState().activity[key]).toBe(before + 1);
  });

  it("a finished count does not update anything", () => {
    useNoorStore.getState().increment({ sectionId: "sunan_test", index: 1, target: 1 });
    expect(countUpdates(() => {
      useNoorStore.getState().increment({ sectionId: "sunan_test", index: 1, target: 1 });
    })).toBe(0);
  });

  it("remembering the same place again updates nothing", () => {
    const { setSectionResume } = useNoorStore.getState();
    expect(countUpdates(() => setSectionResume("morning", 4, "2026-12-07"))).toBe(1);
    expect(countUpdates(() => setSectionResume("morning", 4, "2026-12-07"))).toBe(0);
    expect(countUpdates(() => setSectionResume("morning", 5, "2026-12-07"))).toBe(1);
    expect(useNoorStore.getState().sectionResume.morning).toEqual({ index: 5, dayKey: "2026-12-07" });
  });

  it("only the day's first tasbeeh tap records the day", () => {
    const { recordTasbeehActivity } = useNoorStore.getState();
    useNoorStore.setState({ tasbeehLastActiveDate: null });
    expect(countUpdates(() => recordTasbeehActivity("2026-12-07"))).toBe(1);
    expect(countUpdates(() => recordTasbeehActivity("2026-12-07"))).toBe(0);
    expect(useNoorStore.getState().tasbeehLastActiveDate).toBe("2026-12-07");
  });
});

