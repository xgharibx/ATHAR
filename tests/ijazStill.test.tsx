// @vitest-environment jsdom
/**
 * الإعجاز, and every screen after it, at rest. One visit to the section left
 * the whole app producing 60 frames a second for as long as it was open:
 * GSAP's ScrollTrigger keeps an empty requestAnimationFrame loop alive once
 * registered, and the hero typewriter kept typing after its page had gone.
 * The section's own pages also re-blurred and re-painted glows and gradient
 * text on every frame, and phones first mounted the desktop version of each
 * page. These tests hold those fixes, and one rule for the whole app: an
 * endless CSS animation animates only what the compositor can move alone.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const read = (path: string) => readFileSync(path, "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function walk(dir: string, test: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, test, out);
    else if (test.test(name)) out.push(path);
  }
  return out;
}

/** A controllable IntersectionObserver. */
class FakeIO {
  static all: FakeIO[] = [];
  targets: Element[] = [];
  disconnected = false;
  constructor(public cb: IntersectionObserverCallback, public options?: IntersectionObserverInit) {
    FakeIO.all.push(this);
  }
  observe(el: Element) { this.targets.push(el); }
  unobserve() {}
  disconnect() { this.disconnected = true; }
  takeRecords() { return []; }
  fire(isIntersecting: boolean) {
    this.cb(this.targets.map((target) => ({ target, isIntersecting } as IntersectionObserverEntry)), this as unknown as IntersectionObserver);
  }
}

let root: Root | undefined;
let host: HTMLDivElement | undefined;

beforeEach(() => {
  FakeIO.all = [];
  vi.stubGlobal("IntersectionObserver", FakeIO);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("no frame loop outlives the section", () => {
  it("nothing in the app uses GSAP's ScrollTrigger or react-type-animation", () => {
    const offenders = walk("src", /\.(ts|tsx)$/).filter((file) => /from\s+["'](?:gsap\/ScrollTrigger|react-type-animation)["']/.test(read(file)));
    expect(offenders).toEqual([]);
    expect(read("package.json")).not.toMatch(/react-type-animation/);
  });

  it("a reveal starts once its place is reached, from an observer that also counts places scrolled past", async () => {
    const { onceInView } = await import("@/ijaz/lib/onceInView");
    const el = document.createElement("div");
    const start = vi.fn();
    const stop = onceInView(el, 0.85, start);
    const io = FakeIO.all.at(-1)!;
    // From far above the screen down to 85% of its height.
    expect(io.options?.rootMargin).toBe("1000% 0px -15% 0px");
    io.fire(false);
    expect(start).not.toHaveBeenCalled();
    io.fire(true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(io.disconnected).toBe(true);
    stop();
  });
});

describe("the typewriter", () => {
  const phrases = ["أولى", 300, "ثانية", 300];

  async function mount() {
    const { CinematicTypewriter } = await import("@/ijaz/components/effects/TextEffects");
    act(() => root!.render(<CinematicTypewriter sequences={phrases} speed={90} />));
    return () => host!.querySelector('[aria-hidden="true"]')!.textContent!.replace("|", "");
  }

  it("types, holds, erases and types the next phrase, and reads all of them to a screen reader", async () => {
    vi.useFakeTimers();
    const shown = await mount();
    expect(host!.querySelector(".sr-only")!.textContent).toBe("أولى، ثانية");
    act(() => { vi.advanceTimersByTime(10 * 4 + 5); });
    expect(shown()).toBe("أولى");
    act(() => { vi.advanceTimersByTime(300 + 10 * 4 + 40 + 10 * 5 + 20); });
    expect(shown()).toBe("ثانية");
  });

  it("waits while it is off screen, and stops for good when its page closes", async () => {
    vi.useFakeTimers();
    const shown = await mount();
    act(() => { vi.advanceTimersByTime(15); });
    act(() => { FakeIO.all.at(-1)!.fire(false); });
    act(() => { vi.advanceTimersByTime(30); });
    const paused = shown();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(shown()).toBe(paused);
    expect(vi.getTimerCount()).toBe(0);

    act(() => { FakeIO.all.at(-1)!.fire(true); });
    act(() => { vi.advanceTimersByTime(100); });
    expect(shown().length).toBeGreaterThan(paused.length);

    act(() => root!.unmount());
    root = undefined;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is keyed by its phrases, so a page redraw does not restart it", async () => {
    vi.useFakeTimers();
    const { CinematicTypewriter } = await import("@/ijaz/components/effects/TextEffects");
    act(() => root!.render(<CinematicTypewriter sequences={[...phrases]} speed={90} />));
    act(() => { vi.advanceTimersByTime(25); });
    const before = host!.querySelector('[aria-hidden="true"]')!.textContent;
    act(() => root!.render(<CinematicTypewriter sequences={[...phrases]} speed={90} />));
    expect(host!.querySelector('[aria-hidden="true"]')!.textContent).toBe(before);
  });
});

describe("phones get the phone version from the first render", () => {
  it("useIsMobile is right on the first render", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 767px)",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { useIsMobile } = await import("@/ijaz/hooks/useIsMobile");
    const seen: boolean[] = [];
    function Probe() {
      seen.push(useIsMobile());
      return null;
    }
    act(() => root!.render(<Probe />));
    expect(seen[0]).toBe(true);
  });
});

describe("الإعجاز's glows and gradients at rest", () => {
  const css = strip(read("src/styles/globals.css"));
  const block = (selector: string) => {
    const at = css.indexOf(`${selector} {`);
    if (at < 0) throw new Error(`no rule ${selector}`);
    return css.slice(at, css.indexOf("}", at));
  };
  const frames = (name: string) => {
    const at = css.indexOf(`@keyframes ${name}`);
    return css.slice(at, css.indexOf("}\n", css.indexOf("{", at) + 1) + 1);
  };

  it("background glows breathe by opacity, with their blur set once", () => {
    expect(frames("glowPulse")).not.toMatch(/filter/);
    const home = read("src/ijaz/pages/IjazHome.tsx");
    expect(home).toMatch(/filter: 'blur\(25px\)',\s*animation: `glowPulse/);
  });

  it("the brand star is not blurred away, and the gradient text sweeps a set number of times", () => {
    expect(block(".ijaz-brand-icon")).toMatch(/ijazIconPulse/);
    expect(block(".ijaz-brand-icon")).not.toMatch(/glowPulse/);
    expect(block(".ijaz-brand-text")).toMatch(/ijazShimmerText 6s linear 2;/);
    expect(block(".ijaz-shell .gold-gradient-text")).toMatch(/ijazShimmerText 9s linear 2;/);
    expect(block(".ijaz-shell .breathing-glow")).toMatch(/ijazBreathe 4s ease-in-out 3;/);
    expect(block(".ijaz-shell .verse-glow-pulse")).toMatch(/ijazVerseGlow 3s ease-in-out 3;/);
  });

  it("the reveal no longer animates a blur filter", async () => {
    const source = read("src/ijaz/components/effects/ScrollAnimations.tsx");
    const from = source.slice(source.indexOf("const REVEAL_FROM"), source.indexOf("const REVEAL_TO"));
    expect(from).not.toMatch(/filter/);
  });
});

describe("an endless CSS animation animates only what the compositor moves alone", () => {
  // Transform and opacity animate without repainting. Anything else (shadows,
  // filters, colours, background positions, stroke offsets) repaints the
  // element on every frame for as long as the screen is open.
  const compositor = new Set(["transform", "opacity", "translate", "scale", "rotate", "offset", "visibility", "animation-timing-function"]);
  // Endless only while something is happening, or not used by any screen.
  const allowed: Record<string, string> = {
    ".skeleton": "while content loads",
    ".ai-wait-line": "while an answer is on its way",
    ".q2-listen.is-on": "while the microphone listens",
    ".mushaf-surah-frame": "unused: the old Mushaf reader's styles",
    ".mushaf-surah-frame-name": "unused: the old Mushaf reader's styles",
    ".mushaf-ayah-span.playing": "unused: the old Mushaf reader's styles",
    ".ijaz-shell .text-shimmer": "unused",
  };

  const files = walk("src", /\.css$/);
  const keyframes = new Map<string, string[]>();
  for (const file of files) {
    const text = strip(read(file));
    for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
      let i = m.index! + m[0].length;
      let depth = 1;
      const begin = i;
      while (depth && i < text.length) {
        if (text[i] === "{") depth += 1;
        else if (text[i] === "}") depth -= 1;
        i += 1;
      }
      const props = [...new Set([...text.slice(begin, i).matchAll(/([a-z-]+)\s*:/g)].map((p) => p[1]))];
      keyframes.set(m[1], props);
    }
  }

  it("holds in every stylesheet", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = strip(read(file));
      for (const rule of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const selector = rule[1].trim().replace(/\s+/g, " ");
        for (const decl of rule[2].matchAll(/animation(?:-name)?\s*:\s*([^;]+)/g)) {
          if (!/infinite/.test(decl[1]) && !/animation-iteration-count\s*:\s*infinite/.test(rule[2])) continue;
          for (const [name, props] of keyframes) {
            if (!new RegExp(`(^|[\\s,])${name}([\\s,]|$)`).test(decl[1])) continue;
            const painting = props.filter((p) => !compositor.has(p));
            if (painting.length && !(selector in allowed)) {
              offenders.push(`${relative("src", file)}: ${selector} → ${name} (${painting.join(", ")})`);
            }
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the unused allowances really are unused", () => {
    const code = walk("src", /\.(ts|tsx)$/).map(read).join("\n");
    for (const [selector, why] of Object.entries(allowed)) {
      if (!why.startsWith("unused")) continue;
      // The most specific class: the first one of the last part of the selector.
      const cls = selector.split(" ").at(-1)!.split(".").filter(Boolean)[0];
      expect(code, selector).not.toMatch(new RegExp(`["'\\s]${cls}["'\\s]`));
    }
  });
});
