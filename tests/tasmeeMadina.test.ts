// @vitest-environment node
/**
 * Reading for the tajweed on «مصحف المدينة»: drawn on the printed pages, the engine
 * following live on every device, and the view kept as chosen.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ourN } from "@/quran2/tasmee/glyphWords";

const read = (f: string) => readFileSync(f, "utf8");

describe("«ميزان التجويد» على مصحف المدينة", () => {
  it("is the default view, and the session can switch to flowing text and back", () => {
    expect(read("src/quran2/store.ts")).toContain('tasmeeView: "madina",');
    const session = read("src/quran2/pages/TajweedSession.tsx");
    expect(session).toContain('{view === "madina" ? (');
    expect(session).toContain("<TasmeeMadina");
    expect(session).toContain('aria-label={view === "madina" ? "اعرض النص متصلًا" : "اعرضه على مصحف المدينة"}');
    expect(read("src/quran2/pages/Tajweed.tsx")).toContain('<Choices label="أين تقرأ"');
  });

  it("draws hidden words as blanks on their printed lines, and the verdict where each word stands", () => {
    const view = read("src/quran2/tasmee/TasmeeMadina.tsx");
    expect(view).toContain("glyphClass={glyphClass}");
    expect(view).toContain("onGlyph={onGlyph}");
    const css = read("src/quran2/quran2.css");
    for (const cls of [".q2-glyph.tm-hidden", ".q2-glyph.tm-said", ".q2-glyph.tm-jali", ".q2-glyph.tm-khafi", ".q2-tasmee-madina .q2-glyph.is-out"]) {
      expect(css).toContain(cls);
    }
    expect(read("src/quran2/reader/MadinaPageView.tsx")).toContain("onClick={() => (onGlyph ? onGlyph(g) : onAyah(g.s, g.a))}");
  });

  it("maps the page's words to the app's where Tanzil joins two words", () => {
    expect(ourN({ s: 2, a: 181, n: 3 })).toBe(3);
    expect(ourN({ s: 2, a: 181, n: 5 })).toBe(4);
    expect(ourN({ s: 1, a: 2, n: 4 })).toBe(4);
  });

  it("listens with the engine alone, loaded as the screen opens", () => {
    const session = read("src/quran2/pages/TajweedSession.tsx");
    expect(session).toContain("if (engineReady) prepareEngine();");
    expect(session).not.toMatch(/SpeechRecognition|speechRecognition|createReciteTracker/);
    expect(read("src/quran2/tajweed/engine.ts")).toContain("export function prepareEngine(): void {");
  });

  it("captures the voice without the phone's noise suppression and gain control", () => {
    expect(read("src/quran2/tajweed/capture.ts")).toContain("audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },");
  });
});
