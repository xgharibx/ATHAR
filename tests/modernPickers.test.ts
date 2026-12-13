/**
 * The time and date pickers, lists and «are you sure?» questions look like
 * the app and like current Android, not the 2014 system dialogs.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("Android pickers", () => {
  const plugin = read("android/app/src/main/java/com/athar/adhkar/NativeUIPlugin.java");

  it("are Material 3's clock and calendar, with Arabic titles and buttons", () => {
    expect(plugin).toContain("new MaterialTimePicker.Builder()");
    expect(plugin).toContain("MaterialDatePicker.Builder.datePicker()");
    expect(plugin).not.toMatch(/new (Time|Date)PickerDialog\(/);
    for (const label of ['"اختر الوقت"', '"اختر التاريخ"', '"تم"', '"إلغاء"']) expect(plugin).toContain(label);
    expect(read("android/app/build.gradle")).toContain('"com.google.android.material:material:');
  });

  it("are in the phone's own colours, light or dark as the phone is (not the app's)", () => {
    expect(plugin).not.toMatch(/\.setTheme\(/);
    expect(plugin).not.toContain('call.getBoolean("dark"');
    expect(read("ios/App/App/NativeUIPlugin.swift")).not.toContain("overrideUserInterfaceStyle");
    expect(read("src/lib/nativeUI.ts")).not.toContain("dark:");
  });
});

describe("the phone's own questions", () => {
  it("are Material 3 alerts on Android and UIAlertController on the iPhone, read right to left", () => {
    const android = read("android/app/src/main/java/com/athar/adhkar/NativeUIPlugin.java");
    expect(android).toContain("new MaterialAlertDialogBuilder(getActivity())");
    expect(android).toContain("setLayoutDirection(View.LAYOUT_DIRECTION_RTL)");
    expect(android).toMatch(/public void confirm\(PluginCall call\)/);
    expect(android).toMatch(/public void prompt\(PluginCall call\)/);
    const ios = read("ios/App/App/NativeUIPlugin.swift");
    expect(ios).toContain('CAPPluginMethod(name: "confirm"');
    expect(ios).toContain('CAPPluginMethod(name: "prompt"');
    expect(ios).toContain("UIAlertController(title: title");
    expect(ios).toContain("style: danger ? .destructive : .default");
  });
});

describe("no system dialogs in the pages", () => {
  const files = sourceFiles("src").filter((f) => !f.endsWith(join("ui", "Pickers.tsx")) && !f.endsWith(join("lib", "appDialogs.ts")));

  it("has no bare time or date boxes and no bare lists (they open the phone's old dialogs)", () => {
    for (const file of files) {
      const text = read(file);
      expect(text, file).not.toMatch(/<input[^>]*type="(time|date|datetime-local)"/s);
      expect(text, file).not.toMatch(/<select\b/);
    }
  });

  it("asks with the app's own sheets, not window.confirm or window.prompt", () => {
    for (const file of files) expect(read(file), file).not.toMatch(/window\.(confirm|prompt|alert)\(/);
    expect(read("src/App.tsx")).toContain("<AppDialogHost />");
  });
});
