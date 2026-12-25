// @vitest-environment jsdom
/**
 * The shared pop-up kit: one timing and curve for every sheet, cover and menu,
 * and Android's back button closes whatever is open on top before it leaves
 * the page. These guard the kit and the surfaces built on it.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path/posix";
import { describe, expect, it } from "vitest";
import { CURVE, DUR_CLOSE, DUR_INSTANT, DUR_OPEN, DUR_QUICK, DUR_SLOW, FLICK, SPRING } from "@/lib/motion";
import { handleBack, openCount, previewBack, pushBack } from "@/lib/backStack";
import { scrollLockCount } from "@/lib/scrollLock";

const read = (p: string) => readFileSync(p, "utf8");

function filesMatching(dir: string, re: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return filesMatching(p, re);
    return re.test(name) ? [p] : [];
  });
}
const sourceFiles = (dir: string) => filesMatching(dir, /\.tsx?$/);
const cssFiles = (dir: string) => filesMatching(dir, /\.css$/);

describe("motion values", () => {
  it("are defined once, in code and in CSS, with the same numbers", () => {
    const css = read("src/styles/globals.css");
    expect(css).toContain(`--dur-open: ${DUR_OPEN}ms;`);
    expect(css).toContain(`--dur-close: ${DUR_CLOSE}ms;`);
    expect(css).toContain(`--dur-quick: ${DUR_QUICK}ms;`);
    expect(css).toContain(`--dur-slow: ${DUR_SLOW}ms;`);
    expect(css).toContain(`--dur-instant: ${DUR_INSTANT}ms;`);
    expect(css).toContain(`--spring: ${SPRING};`);
    for (const [name, points] of Object.entries(CURVE)) {
      if (name === "spring") continue;
      expect(css).toContain(`--ease-${name}: cubic-bezier(${points.join(", ")});`);
    }
    expect(FLICK).toBeGreaterThan(0);
  });

  it("time every interaction in the stylesheets (ambient loops of 0.8 s and more are their own)", () => {
    const literal: string[] = [];
    for (const p of cssFiles("src")) {
      for (const m of read(p).matchAll(/\b(?:transition|animation|transition-duration|animation-duration)\s*:([^;{}]*)[;}]/g)) {
        // The first time in each comma part is its length; later ones are delays.
        for (const part of m[1]!.split(/,(?![^(]*\))/)) {
          const t = part.match(/(?<![\w.(-])(\d*\.?\d+)(ms|s)\b/);
          // After a named length, a time is a delay.
          if (!t || part.slice(0, t.index).includes("var(--dur-")) continue;
          const ms = Number(t[1]) * (t[2] === "ms" ? 1 : 1000);
          if (ms >= 40 && ms < 800) literal.push(`${p}: ${part.trim()}`);
        }
      }
    }
    expect(literal).toEqual([]);
  });

  it("time the screens' own motion too: framer-motion and Tailwind use the named lengths and curves", () => {
    // Choreographed explanatory animations (the Miracles visuals) keep their own
    // timing, and sound notes are not motion; the app's own surfaces do not.
    const exempt = (p: string) => p.startsWith(join("src", "ijaz", "components", "visuals")) || p.endsWith(join("lib", "dhikrCatalog.ts")) || p.endsWith(join("lib", "motion.ts"));
    const short: string[] = [];
    const curves: string[] = [];
    const classes: string[] = [];
    for (const p of sourceFiles("src")) {
      const src = read(p);
      if (/\bease:\s*\[/.test(src) && !p.endsWith(join("lib", "motion.ts"))) curves.push(p);
      if (!exempt(p)) {
        for (const m of src.matchAll(/\bduration:\s*([0-9]*\.[0-9]+)\b/g)) if (Number(m[1]) >= 0.04 && Number(m[1]) < 0.8) short.push(`${p}: ${m[0]}`);
      }
      for (const m of src.matchAll(/(?<![\w-])duration-(\d+)\b/g)) if (Number(m[1]) < 800) classes.push(`${p}: ${m[0]}`);
    }
    expect(short).toEqual([]);
    expect(curves).toEqual([]);
    expect(classes).toEqual([]);
  });

  it("are the only curves the app writes: no literal cubic-bezier outside the definitions", () => {
    const defs = new Set(["src/styles/globals.css", "src/lib/motion.ts"]);
    const files = [...sourceFiles("src"), ...cssFiles("src")].filter((p) => !defs.has(p));
    const literal = files.filter((p) => /cubic-bezier\(/.test(read(p)));
    expect(literal).toEqual([]);
    // globals.css: only the variable definitions themselves.
    const globals = read("src/styles/globals.css").split("\n").filter((l) => l.includes("cubic-bezier("));
    expect(globals.every((l) => /^\s*--(spring|ease-[a-z]+):/.test(l))).toBe(true);
  });

  it("drive the shared sheet's animations, which do not hold their end (a held one outranks the finger)", () => {
    const css = read("src/styles/globals.css");
    expect(css).toContain("--animate-athar-modal-sheet: athar-modal-sheet var(--dur-open) var(--ease-spring) backwards;");
    expect(css).toContain("--animate-athar-modal-fade: athar-modal-fade var(--dur-open) ease backwards;");
    const drag = read("src/hooks/useSheetDrag.ts");
    expect(drag).toContain('from "@/lib/motion"');
    expect(drag).toContain("SHEET_OUT_MS = DUR_CLOSE");
    // The Quran's sheet moves with the same hook, not a copy of it.
    const q2 = read("src/quran2/components/ui.tsx");
    expect(q2).toContain("useSheetDrag({ sheet: ref, handle: gripRef, backdrop: backRef");
    expect(q2).not.toMatch(/addEventListener\("touch(start|move)"/);
  });

  it("counts a throw only while the finger is still moving when it lets go", () => {
    const drag = read("src/hooks/useSheetDrag.ts");
    expect(drag).toContain("performance.now() - lastT < HELD_MS && speed > FLICK");
  });
});

describe("back closes what is open first", () => {
  it("closes the newest first, then leaves back to the screens (none beneath the home)", () => {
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
    expect(window.__atharBack?.()).toBe("root");
  });

  it("is asked by Android's back button before the page goes back", () => {
    const java = read("android/app/src/main/java/com/athar/adhkar/AtharActivity.java");
    const js = java.slice(java.indexOf("private void handleAtharBackPressed()"));
    // The page answers, and only a page that is not the app's own falls to the browser's history.
    expect(js.indexOf("if(window.__atharBack){return window.__atharBack();}")).toBeGreaterThan(0);
    expect(js.indexOf("window.__atharBack()")).toBeLessThan(js.indexOf("history.back()"));
    expect(read("src/main.tsx")).toContain('from "@/lib/backStack";');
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

describe("one of each, shared by every surface", () => {
  it("one scroll lock, counted, so sheets over covers close in any order", () => {
    expect(scrollLockCount()).toBe(0);
    const writers = sourceFiles("src").filter((p) => /style\.overflow = "hidden"/.test(read(p)));
    expect(writers).toEqual(["src/lib/scrollLock.ts"]);
    for (const p of ["src/components/ui/Modal.tsx", "src/components/ui/Cover.tsx", "src/components/ui/SidePanel.tsx", "src/quran2/components/ui.tsx"]) {
      expect(read(p)).toContain("useScrollLock(");
    }
  });

  it("one Escape: the back stack's, so no surface on the kit listens for it itself", () => {
    expect(read("src/lib/backStack.ts")).toContain('if (e.key !== "Escape" || e.isComposing || openCount() === 0) return;');
    for (const p of [
      "src/components/ui/Cover.tsx", "src/components/ui/SidePanel.tsx", "src/components/ui/FocusManagedDialog.tsx",
      "src/components/ui/PressMenu.tsx", "src/quran2/components/ui.tsx", "src/components/listen/FullPlayer.tsx",
      "src/components/layout/QuickTasbeehFab.tsx", "src/components/layout/FloatingMedia.tsx", "src/components/layout/FloatingNav.tsx",
      "src/components/shorts/ShortsLibrary.tsx", "src/athar2/TalksPanel.tsx", "src/athar2/Sheets.tsx",
    ]) {
      expect(read(p), p).not.toMatch(/key === "Escape"/);
    }
  });

  it("one focus trap", () => {
    const definers = sourceFiles("src").filter((p) => /const FOCUSABLE_SELECTOR|function getFocusableElements/.test(read(p)));
    expect(definers).toEqual(["src/lib/focusTrap.ts"]);
  });

  it("named layers instead of numbers on the kit and its users", () => {
    const css = read("src/styles/globals.css");
    for (const name of ["chrome", "sheet", "cover", "cover-sheet"]) expect(css).toMatch(new RegExp(`--z-${name}: \\d+;`));
    expect(read("src/components/ui/Modal.tsx")).toContain("z-(--z-sheet)");
    const numbered = sourceFiles("src").filter((p) => /z-1000[01]\b|z-\[1000[01]\]/.test(read(p)));
    expect(numbered).toEqual([]);
  });

  it("menus fold away and panels slide away instead of vanishing", () => {
    expect(read("src/components/layout/FloatingNav.tsx")).toContain("usePresence(moreOpen, DUR_QUICK)");
    expect(read("src/components/ui/PressMenu.tsx")).toContain("usePresence(open, DUR_QUICK)");
    expect(read("src/components/ui/SidePanel.tsx")).toContain("usePresence(props.open, DUR_CLOSE)");
    expect(read("src/styles/globals.css")).toContain(".floating-nav-more-menu[data-leaving]");
    expect(read("src/styles/pressMenu.css")).toContain(".press-menu[data-leaving]");
    // The video overlay leaves through its parent's AnimatePresence, not one of its own.
    expect(read("src/ijaz/components/ui/VideoOverlay.tsx")).not.toContain("<AnimatePresence");
  });

  it("the quick tasbeeh, the media panel, the Shorts library and the AI panels are on the kit", () => {
    expect(read("src/components/layout/QuickTasbeehFab.tsx")).toContain('<Modal open={open} onClose={() => setOpen(false)} ariaLabel="تسبيح سريع">');
    expect(read("src/components/layout/FloatingMedia.tsx")).toContain('<Modal open={open} onClose={() => setOpen(false)} ariaLabel="السماع">');
    expect(read("src/components/shorts/ShortsLibrary.tsx")).toContain('<Cover open={open} onClose={onClose} label="مكتبة المقاطع" className="shorts-lib">');
    expect(read("src/athar2/TalksPanel.tsx")).toContain("<SidePanel open={open} onClose={onClose}");
    for (const p of ["src/athar2/Sheets.tsx", "src/athar2/AboutSheet.tsx", "src/athar2/OldTalks.tsx"]) expect(read(p), p).toContain("<Modal open={");
  });
});

describe("option C: each phone feels like itself", () => {
  it("Android: the surface on top follows the back gesture, and springs back when it is cancelled", () => {
    const seen: Array<number | null> = [];
    const off = pushBack(() => undefined, (p) => seen.push(p));
    previewBack(0.25);
    window.__atharBackPreview?.(0.6);
    window.__atharBackPreview?.("cancel");
    expect(seen).toEqual([0.25, 0.6, null]);
    off();
    const java = read("android/app/src/main/java/com/athar/adhkar/AtharActivity.java");
    expect(java).toContain("public void handleOnBackProgressed(@NonNull BackEventCompat backEvent)");
    expect(java).toContain("public void handleOnBackCancelled()");
    expect(java).toContain("window.__atharBackPreview&&window.__atharBackPreview(");
    expect(read("android/app/src/main/AndroidManifest.xml")).toContain('android:enableOnBackInvokedCallback="true"');
    // Every kit surface hands its element to the back stack to move.
    expect(read("src/components/ui/Modal.tsx")).toContain("useBackClose(props.open, dragClose, { ref: sheetRef, stays: props.stays });");
    expect(read("src/components/ui/Cover.tsx")).toContain("useBackClose(props.open, close, { ref });");
    expect(read("src/quran2/components/ui.tsx")).toContain("useBackClose(open, close, { ref });");
    expect(read("src/components/ui/SidePanel.tsx")).toContain('useBackClose(props.open, close, { ref: panelRef, toward: "start" });');
  });

  it("iPhone: a full-screen cover pushes the page back into a card", () => {
    expect(read("src/main.tsx")).toContain("document.documentElement.dataset.platform = nativePlatform();");
    const cover = read("src/components/ui/Cover.tsx");
    expect(cover).toContain("useCardStack(props.open);");
    expect(cover).toContain('document.documentElement.dataset.platform !== "ios"');
    const css = read("src/styles/globals.css");
    expect(css).toContain('html[data-platform="ios"][data-cover-stack] #root {');
    expect(css).toContain('html[data-platform="ios"] .cover-card {');
  });

  it("a tall sheet pulled up by its grip takes the whole height, and comes back down before it closes", () => {
    const drag = read("src/hooks/useSheetDrag.ts");
    expect(drag).toContain("if (raw < -EXPAND_PULL && !expanded && height >= window.innerHeight * TALL && height < window.innerHeight * 0.97)");
    expect(drag).toContain("} else if (dy > 24 && expanded && !far && !flicked) {");
    expect(read("src/styles/globals.css")).toContain("[data-sheet-expanded] {");
  });

  it("a track's ⋯ is the iPhone's own action sheet; Android keeps the app's sheet", () => {
    expect(read("src/components/listen/TrackRow.tsx")).toContain("chooseTrackAction(track, navigate).then((shown) => { if (!shown) setActions(true); })");
    expect(read("src/lib/listen/trackActions.ts")).toContain("await nativeChoose({ title:");
    expect(read("android/app/src/main/java/com/athar/adhkar/NativeUIPlugin.java")).not.toContain("BottomSheetDialog");
    const ios = read("ios/App/App/NativeUIPlugin.swift");
    expect(ios).toContain("preferredStyle: .actionSheet");
    expect(ios).toContain("popover.sourceView = host.view");
  });
});

describe("the player", () => {
  it("opens and closes the full player on the shared cover", () => {
    const full = read("src/components/listen/FullPlayer.tsx");
    expect(full).toContain("<Cover");
    expect(full).not.toContain("createPortal");
    const cover = read("src/components/ui/Cover.tsx");
    expect(cover).toContain("useBackClose(props.open, close, { ref });");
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
    // (A sheet of a page that waits out of sight is still in the document: it does not count.)
    expect(css).toMatch(/body:has\(\[role="dialog"\]\[data-state="open"\]:not\([^{]*\)\) \.ls-mini:not\(\.is-ufuq\)/);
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
