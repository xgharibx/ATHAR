// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";
import { cleanNumberText, toLatinDigits } from "@/lib/digits";
import { NumberField } from "@/components/ui/NumberField";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("typed numbers on a phone set to Arabic", () => {
  it("reads Arabic and Persian digits as Western ones", () => {
    expect(toLatinDigits("١٢٣")).toBe("123");
    expect(toLatinDigits("۴۵")).toBe("45");
    expect(cleanNumberText("١2٣ آية")).toBe("123");
    expect(cleanNumberText("٣٫٥", true)).toBe("3.5");
    expect(cleanNumberText("1.2.3", true)).toBe("1.23");
  });

  it("the ayah box can be cleared and typed in, Arabic digits included", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    function Ayah() {
      const [ayah, setAyah] = React.useState(1);
      // The page falls back to 1 when the box is empty, as the tafsir page does.
      return <NumberField aria-label="رقم الآية" value={ayah} min={1} max={286} onChange={(e) => setAyah(Number(e.target.value) || 1)} />;
    }
    act(() => root.render(<Ayah />));
    const box = host.querySelector("input")!;
    expect(box.type).toBe("text");
    expect(box.inputMode).toBe("numeric");
    const type = (text: string) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      act(() => {
        set.call(box, text);
        box.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    act(() => box.focus());
    expect(box.value).toBe("1");
    type("");
    expect(box.value).toBe(""); // empty while typing, not back to 1
    type("1");
    type("12");
    expect(box.value).toBe("12");
    type("١٢٥");
    expect(box.value).toBe("125");
    act(() => box.blur());
    expect(box.value).toBe("125");
    act(() => box.focus());
    type("");
    act(() => box.blur());
    expect(box.value).toBe("1"); // left empty: the page's value again
    act(() => root.unmount());
  });

  it("no page uses a type=number box any more", () => {
    const found: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx$/.test(e.name) && /<input[^>]*type="number"/s.test(fs.readFileSync(p, "utf8"))) found.push(p);
      }
    };
    walk(path.join(process.cwd(), "src"));
    expect(found).toEqual([]);
    // The shared Input sends its number type to the same box.
    expect(fs.readFileSync("src/components/ui/Input.tsx", "utf8")).toContain('if (props.type === "number")');
  });

  it("drop-down lists and menus use the iPhone's own; Android keeps the app's sheets", () => {
    const read = (f: string) => fs.readFileSync(f, "utf8");
    expect(read("src/components/ui/Pickers.tsx")).toContain("nativePickOne(");
    expect(read("src/pages/HadithReader.tsx")).toContain("nativeChoose(");
    expect(read("src/pages/Home.tsx")).toContain("nativeChoose(");
    expect(read("src/components/ui/PressMenu.tsx")).not.toContain("nativeChoose");
    expect(read("src/components/ui/Pickers.tsx")).toContain("if (!hasNativeMenus()) return setOpen(true);");
    expect(read("android/app/src/main/java/com/athar/adhkar/NativeUIPlugin.java")).not.toContain("setSingleChoiceItems(");
    expect(read("ios/App/App/NativeUIPlugin.swift")).toContain('CAPPluginMethod(name: "pickOne"');
  });
});
