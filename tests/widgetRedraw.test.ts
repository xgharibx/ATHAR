import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const java = (name: string) => read(`android/app/src/main/java/com/athar/adhkar/${name}.java`);
/** The code alone: a comment may name a view or a colour without setting it. */
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");

const providers = [...code(java("WidgetUpdater")).matchAll(/(\w+)\.class,/g)].map((m) => m[1]!);

/** Every call of `name(`, as its list of arguments. */
function calls(source: string, name: string): string[][] {
  const found: string[][] = [];
  for (let at = source.indexOf(`${name}(`); at >= 0; at = source.indexOf(`${name}(`, at + 1)) {
    const args = [""];
    let depth = 0;
    for (let i = at + name.length; i < source.length; i++) {
      const c = source[i]!;
      if ("([{".includes(c) && depth++ === 0) continue;
      if (")]}".includes(c) && --depth === 0) break;
      if (c === "," && depth === 1) args.push("");
      else args[args.length - 1] += c;
    }
    found.push(args.map((a) => a.trim()));
  }
  return found;
}

const idsIn = (text: string) => [...text.matchAll(/R\.id\.(\w+)/g)].map((m) => m[1]!);
const colour = (text: string) => /R\.color\.(\w+)/.exec(text)?.[1];

/** The dark-theme colour each role of WidgetInk stands for. */
const ROLES = {
  apply: ["widget_text_primary", "widget_text_secondary", "widget_text_accent"],
  applyAccents: ["widget_accent_blue", "widget_accent_dusk"],
};

type Ink = { id: string; dark: string };

/** The views a provider colours through WidgetInk, with the colour each gets in the dark themes. */
function inked(source: string): Ink[] {
  const roles = (Object.keys(ROLES) as (keyof typeof ROLES)[]).flatMap((name) =>
    calls(source, `WidgetInk.${name}`).flatMap((args) =>
      ROLES[name].flatMap((dark, i) => idsIn(args[3 + i] ?? "").map((id) => ({ id, dark }))),
    ),
  );
  const single = calls(source, "WidgetInk.set").flatMap((args) =>
    args.slice(5).flatMap(idsIn).map((id) => ({ id, dark: colour(args[3]!)! })),
  );
  return [...roles, ...single];
}

/** The views a provider colours itself: setTextColor on a view, or on each view of an array. */
function colouredByHand(source: string): string[] {
  return calls(source, "views.setTextColor").flatMap(([target]) => {
    const array = /^(\w+)\[/.exec(target!)?.[1];
    if (!array) return idsIn(target!);
    return idsIn(new RegExp(`\\b${array}\\s*=\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? "");
  });
}

/** id → text colour, for every view of a layout that shows text. */
function textColours(layout: string): Map<string, string> {
  const doc = new JSDOM(read(`android/app/src/main/res/layout/${layout}.xml`), { contentType: "text/xml" }).window.document;
  const texts = [...doc.querySelectorAll("*")].filter((e) => ["TextView", "Chronometer", "Button"].includes(e.tagName));
  return new Map(texts.map((e) => [(e.getAttribute("android:id") ?? "").replace("@+id/", ""), e.getAttribute("android:textColor") ?? ""]));
}

describe("a widget pulled to a new size", () => {
  it("is drawn again at once, whichever widget it is", () => {
    const base = code(java("AtharWidgetProvider"));
    const resized = base.slice(base.indexOf("public void onAppWidgetOptionsChanged(")).split("\n    }")[0]!;
    expect(resized).toContain("super.onAppWidgetOptionsChanged(context, manager, appWidgetId, newOptions);");
    expect(resized).toContain("onUpdate(context, manager, new int[] { appWidgetId });");

    expect(providers.length).toBeGreaterThanOrEqual(15);
    for (const name of providers) {
      const source = code(java(name));
      expect(source, name).toContain(`class ${name} extends AtharWidgetProvider`);
      // Nothing of its own that would stand in the way.
      expect(source, name).not.toContain("onAppWidgetOptionsChanged");
    }
  });

  it("paints its sky at the size the launcher reports", () => {
    for (const name of providers) {
      const source = code(java(name));
      const skies = calls(source, "WidgetCanvas.sky");
      expect(skies.length, name).toBeGreaterThan(0);
      for (const args of skies) expect(args.slice(1, 3), name).toEqual(["sz[0]", "sz[1]"]);
      expect(source, name).toMatch(/int\[\] sz = WidgetCanvas\.sizeDp\(context, manager, appWidgetId,/);
    }
  });
});

describe("a widget given another theme", () => {
  it("has its ink set in every theme, for a launcher keeps the last colour it was given", () => {
    const ink = code(java("WidgetInk"));
    // A way out before the colour is set is how the dark themes were left without one.
    expect(ink).not.toMatch(/if \([^)]*theme[^)]*\)\s*return/);
    expect(ink).toContain("for (int id : ids) v.setTextColor(id, c);");
    expect(ink).toContain("int c = pick(ctx, theme, darkRes, lightRes);");
    for (const dark of [...ROLES.apply, ...ROLES.applyAccents]) {
      expect(ink).toMatch(new RegExp(`R\\.color\\.${dark},\\s+R\\.color\\.${dark.replace("widget_", "widget_l_")},`));
    }
  });

  it("keeps in the dark themes the colours its layout gives it", () => {
    for (const name of providers) {
      const source = code(java(name));
      const layout = textColours(/R\.layout\.(\w+)/.exec(source)![1]!);
      for (const { id, dark } of inked(source)) expect(layout.get(id), `${name}: ${id}`).toBe(`@color/${dark}`);
    }
  });

  it("colours every text that stands on the sky", () => {
    for (const name of providers) {
      const source = code(java(name));
      const done = new Set([...inked(source).map((i) => i.id), ...colouredByHand(source)]);
      const onSky = [...textColours(/R\.layout\.(\w+)/.exec(source)![1]!)].filter(([, c]) => c.startsWith("@color/widget_"));
      expect(onSky.length, name).toBeGreaterThan(1);
      expect(onSky.filter(([id]) => !done.has(id)).map(([id]) => id), name).toEqual([]);
    }
  });

  it("sets by hand only colours that have one for each theme", () => {
    for (const name of providers) {
      const source = code(java(name));
      const byHand = [...calls(source, "views.setTextColor"), ...calls(source, "views.setInt").filter((a) => a[1] === '"setColorFilter"')];
      for (const args of byHand) {
        const value = args.at(-1)!;
        const from = /^\w+$/.test(value) ? new RegExp(`int ${value} = ([^;]+);`).exec(source)?.[1] : value;
        expect(from, `${name}: ${args[0]}`).toMatch(/^WidgetInk\.pick\(context, theme,/);
      }
    }
  });
});

describe("the prayer widgets before the app is opened on a new day", () => {
  it("still take the theme and the size: sky, stars and words", () => {
    const source = code(java("NoorPrayerWidgetProvider"));
    const empty = source.indexOf('"لتحميل المواقيت"');
    // Painted after the two states have parted and met again, so for both of them.
    const sky = source.indexOf("views.setImageViewBitmap(R.id.prayer_sky,");
    expect(empty).toBeGreaterThan(0);
    expect(sky).toBeGreaterThan(empty);
    expect(source.slice(empty, sky)).toContain("\n        }\n");
    expect(calls(source, "WidgetCanvas.sky")).toHaveLength(1);
    expect(source).not.toContain('R.id.noor_widget_root, "setBackgroundResource"');
  });

  it("colour a row that has no time yet", () => {
    const source = code(java("NoorPrayerFullWidgetProvider"));
    const row = source.slice(source.indexOf("static void showPlaceholderRow(")).split("\n    }")[0]!;
    expect(row).toMatch(/setTextColor\(NAME_IDS\[i\], WidgetInk\.pick\(context, theme, R\.color\.widget_row_future,/);
    expect(row).toMatch(/setTextColor\(TIME_IDS\[i\], WidgetInk\.pick\(context, theme, R\.color\.widget_row_future_time,/);
    // The only place that writes such a row.
    expect(source.match(/FALLBACK_NAMES\[i\]\)/g)).toHaveLength(2);
    expect(row).toContain("views.setTextViewText(NAME_IDS[i], FALLBACK_NAMES[i]);");
    const layout = textColours("widget_prayer_full");
    expect(layout.get("name_fajr")).toBe("@color/widget_row_future");
    expect(layout.get("time_fajr")).toBe("@color/widget_row_future_time");
  });
});
