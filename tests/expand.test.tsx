// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "node:fs";
import { Expand } from "@/components/ui/Expand";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("sections open and close in place (Expand)", () => {
  it("draws its content only while open, keeps the padding inside, and cannot be reached when closed", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<Expand open={false} id="p" className="px-4 pb-4"><p>محتوى</p></Expand>));
    const box = host.querySelector("#p") as HTMLElement;
    expect(box.hasAttribute("data-open")).toBe(false);
    expect(box.hasAttribute("inert")).toBe(true);
    expect(box.textContent).toBe("");
    act(() => root.render(<Expand open id="p" className="px-4 pb-4"><p>محتوى</p></Expand>));
    expect(box.hasAttribute("data-open")).toBe(true);
    expect(box.hasAttribute("inert")).toBe(false);
    expect(box.textContent).toBe("محتوى");
    // The padding is on the content, inside the part that collapses: a closed section is 0 high.
    expect(box.querySelector(".expand-inner > .px-4")).not.toBeNull();
    act(() => root.unmount());
  });

  it("a section that starts open is simply there; only a tap animates it", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<Expand open id="q"><p>مفتوح</p></Expand>));
    const box = host.querySelector("#q") as HTMLElement;
    expect(box.textContent).toBe("مفتوح");
    expect(box.hasAttribute("data-instant")).toBe(false); // removed once drawn, so later taps animate
    act(() => root.unmount());
  });

  it("uses the app's spring and its lengths, and pages in the frame fade once", () => {
    const css = fs.readFileSync("src/styles/globals.css", "utf8");
    expect(css).toMatch(/\.expand\[data-open\] \{[^}]*grid-template-rows: 1fr;[^}]*var\(--dur-open\) var\(--ease-spring\)/);
    expect(css).toMatch(/@starting-style \{\s*\.expand\[data-open\]:not\(\[data-instant\]\)/);
    expect(css).toContain(".route-page-wrapper .page-enter {\n  animation: none;");
  });

  it("the sections that used to pop open use it", () => {
    for (const f of ["src/pages/SeerahTimeline.tsx", "src/pages/ProphetStories.tsx", "src/pages/KnowledgeSection.tsx", "src/pages/PrayerGuide.tsx", "src/components/qadaa/QadaaGuidance.tsx", "src/components/hadith/TakhrijCard.tsx", "src/components/hadith/SharhSection.tsx", "src/components/layout/AppShell.tsx", "src/pages/Leaderboard.tsx", "src/pages/PrayerTimes.tsx", "src/pages/Sebha.tsx", "src/components/hadith/HadithSearchPanel.tsx", "src/components/hadith/HadithOfflineCard.tsx", "src/pages/Ruqyah.tsx", "src/pages/Companions.tsx"]) {
      expect(fs.readFileSync(f, "utf8"), f).toMatch(/<Expand\s+open=/);
    }
  });
});
