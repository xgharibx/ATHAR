import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { missing, partsOf, rightsFile } from "../tools/scripts/ios-rights.mjs";

const read = (file: string) => fs.readFileSync(file, "utf8");

describe("the rights of the iPhone app's parts", () => {
  let app = "";
  beforeAll(() => {
    app = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rights-")), "App.app");
    for (const part of ["PlugIns/AtharWidgets.appex", "PlugIns/AtharShare.appex", "Watch/AtharWatch.app/PlugIns/AtharWatchWidgets.appex", "Frameworks/Capacitor.framework"]) fs.mkdirSync(path.join(app, part), { recursive: true });
  });
  afterAll(() => fs.rmSync(path.dirname(app), { recursive: true, force: true }));

  it("are given to what is inside before what holds it, for a signature covers all that is in it", () => {
    const names = partsOf(app).map((p) => path.basename(p));
    expect([...names].sort()).toEqual(["App.app", "AtharShare.appex", "AtharWatch.app", "AtharWatchWidgets.appex", "AtharWidgets.appex"]);
    expect(names.at(-1)).toBe("App.app");
    expect(names.indexOf("AtharWatchWidgets.appex")).toBeLessThan(names.indexOf("AtharWatch.app"));
  });
  it("are read from the very files the project names for them", () => {
    const project = read("ios/App/App.xcodeproj/project.pbxproj"), named = new Set([...project.matchAll(/CODE_SIGN_ENTITLEMENTS = ([^;]+);/g)].map((m) => m[1]!));
    const here = new Set(partsOf(app).map((p) => path.relative("ios/App", rightsFile(p)).replaceAll("\\", "/")));
    expect(here).toEqual(named);
    for (const file of here) expect(read(`ios/App/${file}`), file).toContain("group.com.athar.adhkar");
  });
  it("count as missing when one is not there, or a list lacks what was asked for", () => {
    const asked = { groups: ["group.a"], links: ["applinks:x", "applinks:y"], timely: true };
    expect(missing(asked, { ...asked, more: 1 })).toEqual([]);
    expect(missing(asked, { ...asked, groups: ["group.a", "group.b"] })).toEqual([]);
    expect(missing(asked, {})).toEqual(["groups (group.a)", "links (applinks:x, applinks:y)", "timely"]);
    expect(missing(asked, { ...asked, links: ["applinks:x"], timely: false })).toEqual(["links (applinks:y)", "timely"]);
  });
  it("are given to the archive, looked at in the signed app, and only then is it uploaded", () => {
    const flow = read(".github/workflows/ios-build.yml"), at = (words: string) => { const i = flow.indexOf(words); expect(i, words).toBeGreaterThan(0); expect(flow.indexOf(words, i + 1), words).toBe(-1); return i; };
    const order = [at("CODE_SIGNING_ALLOWED=NO \\\n            archive"), at("ios-rights.mjs give"), at('-exportOptionsPlist "$RUNNER_TEMP/export.plist"'), at("ios-rights.mjs check"), at('-exportOptionsPlist "$RUNNER_TEMP/upload.plist"')];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Nothing after the check is allowed to go on without it, and only «upload» sends anything.
    expect(flow.slice(flow.indexOf("- name: Upload to App Store Connect")).split("\n")[1]!.trim()).toBe("if: ${{ inputs.upload }}"); expect(flow).not.toContain("continue-on-error");
  });
});
