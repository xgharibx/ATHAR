/**
 * A page stays alive beneath the one opened over it, and its effects run again
 * when it is come back to (src/hooks/useOnReturn.ts). One that sets something
 * back as it runs would wipe what the person had typed, picked or opened: a
 * half-written note on a hadith, the filter of a search, how far a list was
 * opened. All of those were once wiped so.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = resolve(process.cwd());
/** (Windows writes its paths the other way.) */
const named = (file: string) => relative(root, file).replace(/\\/g, "/");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

/** Nothing, false, "", 0, [], {}, new Set(): what a thing is before anyone has touched it. */
function blank(n: ts.Expression | undefined): boolean {
  if (!n) return true;
  if ([ts.SyntaxKind.NullKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.TrueKeyword].includes(n.kind)) return true;
  if (ts.isStringLiteral(n) || ts.isNumericLiteral(n)) return true;
  if (ts.isArrayLiteralExpression(n)) return n.elements.length === 0;
  if (ts.isObjectLiteralExpression(n)) return n.properties.length === 0;
  return ts.isNewExpression(n) && !n.arguments?.length;
}

/** Every effect that sets something back by itself: its file, and what it sets. */
function setsBack(): string[] {
  const found: string[] = [];
  for (const file of files(join(root, "src"))) {
    const text = readFileSync(file, "utf8");
    if (!text.includes("Effect(")) continue;
    const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n: ts.Node): void => {
      const effect = ts.isCallExpression(n) && /(^|\.)use(Layout)?Effect$/.test(n.expression.getText(src)) ? n.arguments[0] : undefined;
      if (effect && (ts.isArrowFunction(effect) || ts.isFunctionExpression(effect))) {
        const calls = ts.isBlock(effect.body) ? effect.body.statements.flatMap((s) => (ts.isExpressionStatement(s) ? [s.expression] : [])) : [effect.body];
        for (const call of calls) {
          if (ts.isCallExpression(call) && /^set[A-Z]/.test(call.expression.getText(src)) && blank(call.arguments[0])) {
            found.push(`${named(file)} ${call.expression.getText(src)}`);
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
  return [...new Set(found)].sort();
}

/** Those that may: what they set is not the person's, or its page is not kept. */
const MAY = [
  // The question it answered is taken out of its address.
  "src/athar2/AskPage.tsx setParams",
  // A question about deleting the account is put away with its page.
  "src/components/account/AccountPanel.tsx setConfirmDeleteFor",
  "src/components/account/AccountPanel.tsx setShowSignOutAnyway",
  "src/components/brand/GetTheAppPrompt.tsx setAppOfferShowing",
  // The menus of the bars close as another page opens.
  "src/components/layout/FloatingNav.tsx setMoreOpen",
  "src/components/layout/QuickTasbeehFab.tsx setOpen",
  // Only for a day not loaded yet.
  "src/components/ui/DailyCarousel.tsx setHadithLoading",
  // A picker opens on its value.
  "src/components/ui/Pickers.tsx setMode",
  // A playing video is not kept.
  "src/components/video/YouTubeCoursePlayer.tsx setApiFailed",
  "src/components/video/YouTubeCoursePlayer.tsx setEnded",
  "src/components/video/YouTubeCoursePlayer.tsx setNextCountdown",
  "src/hooks/useCloudSync.ts setError",
  "src/hooks/useCloudSync.ts setHasLocalCompanionData",
  "src/hooks/useCloudSync.ts setIncludeCompanionData",
  "src/hooks/useCloudSync.ts setNeedsImportChoice",
  "src/ijaz/components/visuals/MiracleVisualRegistry.tsx setStageVisible",
];

describe("coming back to a page", () => {
  it("wipes nothing the person did: no effect sets it back as it runs (use useOnChange, useAsItOpens or useLoadedFor)", () => {
    const found = setsBack();
    expect(found.filter((f) => !MAY.includes(f))).toEqual([]);
    expect(MAY.filter((f) => !found.includes(f)), "no longer there: take it off the list").toEqual([]);
  });

  it("looks for its parts on the glass: pages that wait stand in the same document", () => {
    // By name in the whole document, only what there is one of: the bars, the page's own elements, what is not React's.
    const lookups = files(join(root, "src"))
      .filter((f) => !/onGlass\.ts$/.test(f))
      .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/document\.querySelector(?:All)?(?:<[^>]*>)?\(\s*["'`]([^"'`]*)["'`]/g)].map((m) => `${named(f)} ${m[1]}`))
      .filter((l) => !/meta\[name|link\[|script\[|style\[|data-app-topbar|floating-nav-item|#feedback/.test(l));
    expect(lookups.sort()).toEqual([
      "src/components/layout/IjazShell.tsx .ijaz-shell",
      // (How one page gives way to the next: it looks at both.)
      "src/lib/screenMotion.ts .q2-backdrop",
      "src/quran2/pages/Reader.tsx .q2-top:focus-within, .q2-player:focus-within",
    ]);
  });
});
