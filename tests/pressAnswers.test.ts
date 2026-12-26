/**
 * Whatever can be pressed says that it was (src/styles/press.css), a screen has
 * one arrow back, and the open tab has its mark on every phone.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string, end: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name), end) : e.name.endsWith(end) ? [join(dir, e.name)] : []));
const read = (path: string) => readFileSync(path, "utf8");
const bare = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const press = bare(read("src/styles/press.css"));

/** «:active», and what the app marks under a finger (src/lib/tapped.ts). */
const HELD = ":is(:active, [data-pressed])";

/** What is pressed has the look of its own that the styles give it: the last part of each «…:active» selector. */
function withPressOfTheirOwn(): Set<string> {
  const own = new Set<string>();
  for (const path of files("src", ".css")) {
    if (path.endsWith("press.css")) continue;
    for (const [, selectors] of bare(read(path)).replaceAll(HELD, ":active").matchAll(/([^{};]*:active[^{};]*)\{/g)) {
      for (const selector of selectors!.split(",")) {
        const at = selector.indexOf(":active");
        if (at >= 0) own.add(selector.slice(0, at).trim().split(/\s+/).at(-1)!);
      }
    }
  }
  return own;
}
/** Dimmed with the rest all the same. */
const DIMMED_TOO = new Set([
  "&", // «hover» and «active» of a utility
  "button", // the look for the young: every button of it moves as well
  ".glass-card", // a card of الإعجاز, no control
  ".fab", // stands still for whoever asked for less motion
]);

describe("whatever can be pressed says that it was", () => {
  it("knows every control with a press of its own, and none that has gone", () => {
    const listed = new Set(/:where\(\s*(\.a2-offer[\s\S]*?)\)/.exec(press)![1]!.split(",").map((s) => s.trim()));
    const own = [...withPressOfTheirOwn()].filter((s) => !DIMMED_TOO.has(s));
    expect(own.filter((s) => !listed.has(s))).toEqual([]);
    expect([...listed].filter((s) => !own.includes(s))).toEqual([]);
    expect(own.length).toBeGreaterThan(35);
  });

  it("goes by the finger and not by «:active» alone, which Android gives only once the finger has left", () => {
    for (const path of files("src", ".css")) {
      // (Of a card whose button is pressed the browser says «:active» too: the shared rule asks for that alone.)
      const css = bare(read(path)).replaceAll(HELD, "").replace(':has(:is(button, a[href], [role="button"]):active)', "");
      expect(css, path).not.toMatch(/:active(?![\w-])/);
    }
    expect(read("src/styles/globals.css")).toContain(`@custom-variant active (&${HELD});`);
  });

  it("is loaded, and what is pressed looks as what stays lit until its page is there", () => {
    expect(read("src/main.tsx")).toContain('import "./styles/press.css";');
    // One rule for both: two would be laid over each other as the finger lifts.
    expect(press).toMatch(/\),\s*\[data-lit\] \{\s*filter: opacity\(0\.62\);/);
    expect(read("src/lib/tapped.ts")).toContain('const LIT = "opacity(0.62)"');
    for (const path of files("src", ".css")) if (!path.endsWith("press.css")) expect(bare(read(path)), path).not.toContain("[data-lit]");
  });
});

describe("one arrow back on a screen", () => {
  /** Those with a reason of their own. */
  const ELSEWHERE: Record<string, string> = {
    "Sebha.tsx": "!garden && (", // drawn in the classic design alone
    "Settings.tsx": 'className="settings-back"', // hidden by its own rule in «أفق»
    "Shorts.tsx": "shorts-back", // full screen: the bar is away
    "NotFound.tsx": "الصفحة السابقة", // a way out in words, in the middle of the page
  };
  it("a page's own steps aside where the bar has one", () => {
    let marked = 0;
    for (const path of files("src/pages", ".tsx")) {
      const text = read(path);
      const name = path.split(/[\\/]/).at(-1)!;
      for (const { index } of text.matchAll(/onClick=\{goBack\}/g)) {
        // The whole tag it stands in.
        const tag = text.slice(text.lastIndexOf("<", index), text.indexOf(">\n", index) + 1 || undefined);
        if (tag.includes("data-page-back")) marked++;
        else expect(text, `${path}: mark its arrow data-page-back (ufuq.css)`).toContain(ELSEWHERE[name] ?? "a reason of its own");
      }
    }
    expect(marked).toBeGreaterThanOrEqual(24);
    expect(read("src/styles/ufuq.css")).toMatch(/:root\[data-design="ufuq"\] \[data-page-back\] \{\s*display: none;/);
  });
});

it("the mark of the open tab lies in its tab, and not beneath a bar with no blur", () => {
  const css = bare(read("src/styles/ufuq.css"));
  expect(/\n\.u-tab \{([^}]*)\}/.exec(css)![1]).toContain("isolation: isolate");
  expect(/\n\.u-tab-pill \{([^}]*)\}/.exec(css)![1]).toContain("z-index: -1");
});
