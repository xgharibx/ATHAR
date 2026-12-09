/**
 * Small fixes from the December audit: every page has a heading, small
 * controls get a usable touch area, the iPhone update prompt points at the App
 * Store, and the Android build drops settings Gradle has deprecated.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("headings on pages that had none", () => {
  it.each([
    ["src/pages/Settings.tsx", '<h1 className="sr-only">الإعدادات</h1>'],
    ["src/pages/Shorts.tsx", '<h1 className="sr-only">المقاطع القصيرة</h1>'],
    ["src/pages/VideoLibrary.tsx", '<h1 className="sr-only">{video.title}</h1>'],
  ])("%s", (file, heading) => {
    expect(read(file)).toContain(heading);
  });
});

describe("touch areas", () => {
  it("the Miracles journey dots are named 32 px buttons", () => {
    const src = read("src/ijaz/pages/IjazJourney.tsx");
    expect(src).toContain("aria-label={`السؤال ${(i + 1).toLocaleString('ar-EG')} من ${journeySteps.length.toLocaleString('ar-EG')}");
    expect(src).toContain('aria-current={i === currentStep ? \'step\' : undefined}');
    expect(src).toContain('className="w-8 h-8 grid place-items-center"');
  });

  it("small links and buttons reach at least 32 px", () => {
    expect(read("src/styles/listen.css")).toMatch(/\.ls-more \{[^}]*min-height: 32px;/);
    expect(read("src/styles/ufuq.css")).toMatch(/\.u-section-head button \{[^}]*min-height: 32px;/);
    expect(read("src/components/settings/groups/HomeGroup.tsx").match(/className="w-8 h-8 grid place-items-center rounded-lg disabled:opacity-25"/g)).toHaveLength(2);
    expect(read("src/components/qadaa/QadaaSetup.tsx").match(/type="checkbox" className="w-6 h-6/g)).toHaveLength(3);
    expect(read("src/pages/HadithReader.tsx")).toContain('className="flex max-w-full min-h-8 items-center gap-1.5');
    expect(read("src/pages/VideoLibrary.tsx").match(/min-h-8 hover:opacity-80 transition-opacity press-effect/g)?.length).toBeGreaterThanOrEqual(5);
  });
});

describe("the Android build", () => {
  it("no longer sets the options Gradle deprecated, and keeps resValue working for the store name", () => {
    const props = read("android/gradle.properties");
    for (const flag of ["android.defaults.buildfeatures.resvalues", "android.sdk.defaultTargetSdkToCompileSdkIfUnset", "android.usesSdkInManifest.disallowed", "android.r8.optimizedResourceShrinking"]) {
      expect(props).not.toContain(flag);
    }
    const app = read("android/app/build.gradle");
    expect(app).toMatch(/buildFeatures \{\s*resValues = true\s*\}/);
    expect(app).toContain('resValue "string", "athar_store", storeName');
  });
});
