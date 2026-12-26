// @vitest-environment jsdom
/**
 * What a person feels without naming it: the keyboard's key says «بحث» and puts
 * the keyboard away, a page shows its shape while it is fetched, the adhkar
 * stand still as they open, and nothing green shows behind Android's bars.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Capacitor } from "@capacitor/core";
import { PageShape } from "@/components/ui/PageShape";
import { installAppShellBehaviour } from "@/lib/appShellBehaviour";
import { isTouchScreen } from "@/lib/touchScreen";

const read = (path: string) => readFileSync(path, "utf8");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));

/** Each `<input …>` of a file, whole. */
function boxes(code: string): string[] {
  return [...code.matchAll(/<(?:input|Input)\b/g)].map(({ index }) => {
    let depth = 0;
    for (let j = index; j < code.length; j++) {
      if (code[j] === "{") depth++;
      else if (code[j] === "}") depth--;
      else if (code[j] === ">" && depth === 0 && code[j - 1] !== "=") return code.slice(index, j + 1);
    }
    return "";
  });
}

describe("the key of the keyboard, where one searches", () => {
  it("says «بحث» in every search box", () => {
    let n = 0;
    for (const path of files("src")) {
      for (const box of boxes(read(path))) {
        if (!/type="search"|["`]ابحث/.test(box)) continue;
        n++;
        expect(box, path).toContain('enterKeyHint="search"');
      }
    }
    expect(n).toBeGreaterThan(25);
  });

  describe("pressed", () => {
    let stop = () => {};
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("coarse") }));
      document.body.innerHTML = '<input id="find" enterkeyhint="search"><input id="name">';
      for (const el of document.querySelectorAll("input")) Object.defineProperty(el, "enterKeyHint", { value: el.getAttribute("enterkeyhint") ?? "" });
      stop = installAppShellBehaviour();
    });
    afterEach(() => { stop(); vi.useRealTimers(); vi.unstubAllGlobals(); });
    const enter = (id: string, more: KeyboardEventInit = {}) => {
      const box = document.getElementById(id)!;
      box.focus();
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...more }));
      vi.runAllTimers();
      return document.activeElement === box;
    };
    it("puts the keyboard away, and only there", () => {
      expect(enter("find")).toBe(false);
      expect(enter("name")).toBe(true);
    });
    it("not while a word is still being put together", () => expect(enter("find", { isComposing: true })).toBe(true));
  });
});

describe("a touch screen", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it("is what the installed app is on, whatever the browser says of the pointer", () => {
    // A phone with a pen or a mouse joined to it, and Android's emulator.
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(isTouchScreen()).toBe(false);
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    expect(isTouchScreen()).toBe(true);
    const stop = installAppShellBehaviour();
    expect(document.documentElement.classList.contains("app-shell-touch")).toBe(true);
    stop();
  });
  it("on the website, what the browser says", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse") }));
    expect(isTouchScreen()).toBe(true);
  });
  it("is asked in one place, and the styles go by its answer", () => {
    const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : /\.(tsx?|css)$/.test(e.name) ? [join(dir, e.name)] : []));
    const asking = sources("src").filter((path) => /pointer: ?coarse\)/.test(read(path).replace(/\/\*[\s\S]*?\*\//g, "")));
    expect(asking).toEqual([join("src", "lib", "touchScreen.ts")]);
    expect(read("src/styles/globals.css")).toContain(":where(.app-shell-touch) body {");
  });
});

describe("the shape of a page", () => {
  it("stands on the ground of the cards that come, and says in words what it is", () => {
    const html = renderToStaticMarkup(<PageShape count={2} card="ls-card" />);
    expect(html).toContain('role="status"');
    expect(html).toContain("جارٍ التحميل…");
    expect(html.match(/shape-part ls-card/g)).toHaveLength(2);
    expect(renderToStaticMarkup(<PageShape of="text" count={3} />).match(/shape-line/g)).toHaveLength(3);
  });
  it("is not seen where the page comes at once", () => {
    expect(read("src/main.tsx")).toContain('import "./styles/shape.css";');
    expect(read("src/styles/shape.css")).toMatch(/animation: shape-comes var\(--dur-open\) ease 150ms backwards/);
  });
  it("no section waits with a bare line of words in place of its page", () => {
    for (const path of [...files("src/pages/listen"), "src/pages/HadithReader.tsx", "src/pages/HadithBookView.tsx"]) {
      expect(read(path), path).not.toMatch(/>\s*جار[ٍي] (التحميل|فتح الكتاب)…\s*</);
    }
  });
});

describe("the adhkar stand still as they open", () => {
  it("the first cards are never held at a guessed height", () => {
    expect(read("src/components/dhikr/DhikrCard.tsx")).toMatch(/\(props\.position \?\? index\) > 2 && "cv-auto"/);
  });
  it("the line above them is there from the first drawing", () => {
    expect(read("src/components/dhikr/DhikrList.tsx")).toContain('React.useState(() => (isDailySectionLocked ? untilRenewed(fajrTime) : ""))');
  });
});

it("behind Android's bars is the colour of the theme, and not that of the launch", () => {
  const java = read("android/app/src/main/java/com/athar/adhkar/NativeUIPlugin.java");
  const paint = java.slice(java.indexOf("private void paintCanvas()"), java.indexOf("public void copyText"));
  // The window itself: the page is kept off the bars there, and nothing else lies behind them.
  expect(paint).toContain("getActivity().getWindow().getDecorView().setBackgroundColor(canvasColor)");
  // Capacitor paints it in the launch colour with every style of the bars, and when the phone changes.
  expect(read("node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/plugin/SystemBars.java")).toContain(
    "getDecorView().setBackgroundColor(getThemeColor(getContext(), android.R.attr.windowBackground))",
  );
  expect(paint).toMatch(/handleOnConfigurationChanged[\s\S]*post\(this::paintCanvas\)/);
  const theme = read("src/hooks/useApplyTheme.ts");
  expect(theme.indexOf("SystemBars.setStyle(")).toBeLessThan(theme.indexOf("setCanvasColor(color, !!style)"));
});
