// @vitest-environment jsdom
/**
 * The shared pop-up kit: one timing and curve for every sheet, cover and menu,
 * and Android's back button closes whatever is open on top before it leaves
 * the page. These guard the kit and the surfaces built on it.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DUR_CLOSE, DUR_OPEN, DUR_QUICK, FLICK, SPRING } from "@/lib/motion";
import { handleBack, openCount, pushBack } from "@/lib/backStack";

const read = (p: string) => readFileSync(p, "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("motion values", () => {
  it("are defined once, in code and in CSS, with the same numbers", () => {
    const css = read("src/styles/globals.css");
    expect(css).toContain(`--dur-open: ${DUR_OPEN}ms;`);
    expect(css).toContain(`--dur-close: ${DUR_CLOSE}ms;`);
    expect(css).toContain(`--dur-quick: ${DUR_QUICK}ms;`);
    expect(css).toContain(`--spring: ${SPRING};`);
    expect(FLICK).toBeGreaterThan(0);
  });

  it("drive the shared sheet's animations, which do not hold their end (a held one outranks the finger)", () => {
    const css = read("src/styles/globals.css");
    expect(css).toContain("--animate-athar-modal-sheet: athar-modal-sheet var(--dur-open) var(--ease-spring) backwards;");
    expect(css).toContain("--animate-athar-modal-fade: athar-modal-fade var(--dur-open) ease backwards;");
    const drag = read("src/hooks/useSheetDrag.ts");
    expect(drag).toContain('from "@/lib/motion"');
    expect(drag).toContain("SHEET_OUT_MS = DUR_CLOSE");
    const q2 = read("src/quran2/components/ui.tsx");
    expect(q2).toContain("SHEET_EXIT_MS = DUR_CLOSE");
    expect(q2).toContain("SHEET_FLICK = FLICK");
  });
});

describe("back closes what is open first", () => {
  it("closes the newest first, then reports nothing open", () => {
    const closed: string[] = [];
    const offA = pushBack(() => closed.push("sheet"));
    const offB = pushBack(() => closed.push("menu"));
    expect(openCount()).toBe(2);
    expect(window.__atharBack?.()).toBe("closed");
    expect(closed).toEqual(["menu"]);
    offB();
    expect(handleBack()).toBe(true);
    expect(closed).toEqual(["menu", "sheet"]);
    offA();
    expect(openCount()).toBe(0);
    expect(window.__atharBack?.()).toBe("none");
  });

  it("is asked by Android's back button before the page goes back", () => {
    const java = read("android/app/src/main/java/com/athar/adhkar/AtharActivity.java");
    const js = java.slice(java.indexOf("private void handleAtharBackPressed()"));
    expect(js.indexOf("window.__atharBack()==='closed'")).toBeGreaterThan(0);
    expect(js.indexOf("window.__atharBack()==='closed'")).toBeLessThan(js.indexOf("history.back()"));
    expect(read("src/main.tsx")).toContain('import "@/lib/backStack";');
  });

  it("is registered by every sheet, cover, menu and dialog in the app", () => {
    // Built on the kit, or registering itself.
    const KIT = /useBackClose\(|<Modal\b|<Q2Sheet\b|<Cover\b|<FocusManagedDialog\b/;
    // Back must not open the lock; the install banner is not a pop-up.
    const EXEMPT = new Set(["src/components/security/AppLockGate.tsx", "src/components/brand/PwaInstallBanner.tsx"]);
    const missing = sourceFiles("src")
      .filter((p) => p.endsWith(".tsx") && !EXEMPT.has(p))
      .filter((p) => {
        const src = read(p);
        return /\srole="dialog"|\saria-modal(=|\s)|<Dialog\.Root\b/.test(src) && !KIT.test(src);
      });
    expect(missing).toEqual([]);
  });
});

describe("the player", () => {
  it("opens and closes the full player on the shared cover", () => {
    const full = read("src/components/listen/FullPlayer.tsx");
    expect(full).toContain("<Cover");
    expect(full).not.toContain("createPortal");
    const cover = read("src/components/ui/Cover.tsx");
    expect(cover).toContain("useBackClose(props.open, close)");
    expect(cover).toContain("useSheetDrag(");
    expect(cover).toContain("DUR_OPEN");
    expect(cover).toContain("DUR_CLOSE");
    expect(read("src/styles/listen.css")).not.toContain("ls-rise");
  });

  it("opens from the mini bar by a pull up, and × slides the bar away before it stops", () => {
    const mini = read("src/components/listen/MiniPlayer.tsx");
    expect(mini).toContain("usePullUp(barRef, openFullPlayer)");
    expect(mini).toContain("<FullPlayer open={fullOpen} />");
    expect(mini).toContain('leaving && "is-leaving"');
    expect(mini).toMatch(/stopListen\(\);\s*setLeaving\(false\);/);
    const css = read("src/styles/listen.css");
    expect(css).toContain(".ls-mini.is-leaving {");
    expect(css).toContain("animation: ls-mini-in var(--dur-open) var(--ease-spring);");
    expect(css).toContain('body:has([role="dialog"][data-state="open"]) .ls-mini:not(.is-ufuq)');
  });

  it("keeps its option sheets on the shared sheet", () => {
    expect(read("src/components/listen/FullPlayer.tsx")).toMatch(/<Modal[^>]*portalClassName=\{OVER_PLAYER\}/);
    const actions = read("src/components/listen/TrackActions.tsx");
    expect(actions).toContain("<Modal open={open}");
    expect(actions).not.toContain("createPortal");
  });
});

describe("hand-made sheets moved onto the kit", () => {
  it("prayer times settings and the adhkar editor are shared sheets", () => {
    expect(read("src/pages/PrayerTimes.tsx")).toContain('<Modal open={open} onClose={onClose} ariaLabel="إعدادات مواقيت الصلاة">');
    expect(read("src/components/dhikr/DhikrList.tsx")).toMatch(/<Modal\s+open=\{addOpen\}/);
  });

  it("has no broken backdrop colour class left", () => {
    const bad = sourceFiles("src").filter((p) => read(p).includes("bg-[var(--card)]0"));
    expect(bad).toEqual([]);
  });
});
