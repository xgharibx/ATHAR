// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SurahBanner } from "@/quran2/reader/SurahBanner";

describe("the Madina page's surah title", () => {
  it("frames the name in a medallion with the place of revelation and the ayah count", () => {
    const html = renderToStaticMarkup(<SurahBanner name="البقرة" ayahs={286} type="medinan" />);
    expect(html).toContain("سورة البقرة");
    expect(html).toContain("مدنية");
    expect(html).toContain("آياتها");
    expect(html).toContain("٢٨٦");
    expect(html).toMatch(/class="q2-sb-medallion"/);
    expect(html).toMatch(/aria-hidden="true"/);
    expect(renderToStaticMarkup(<SurahBanner name="الفاتحة" ayahs={7} type="meccan" />)).toContain("مكية");
  });

  it("is a heading on the page, coloured by the page's tone", () => {
    const view = readFileSync("src/quran2/reader/MadinaPageView.tsx", "utf8");
    expect(view).toMatch(/role="heading" aria-level=\{2\} aria-label=\{`سورة \$\{surah\.name\}`\}/);
    expect(view).not.toMatch(/q2-cartouche/);
    const css = readFileSync("src/quran2/quran2.css", "utf8");
    // A gold for the ornament in each of the three page colours.
    expect(css.match(/--q2-madina-gold:/g)?.length).toBeGreaterThanOrEqual(3);
    expect(css).toMatch(/\.q2-sb-frame \{[^}]*var\(--q2-madina-rule\)/);
    // No eight-pointed star in the ornament.
    expect(readFileSync("src/quran2/reader/SurahBanner.tsx", "utf8")).not.toMatch(/\bstars?\b|نجمة/i);
  });
});
