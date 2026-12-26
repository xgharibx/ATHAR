// @vitest-environment jsdom
/** What stood on the screen is found again, whatever the page's height has become. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spotOnScreen, wayToSpot } from "@/lib/screenSpot";

/** jsdom lays nothing out: each element says itself where it stands (`data-y`) and how high it is (`data-h`). */
const said = (el: HTMLElement, name: string) => Number(el.getAttribute(name) ?? 0);
let atPoint: Element[] = [];
let scrollY = 0;

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetTop", { configurable: true, get(this: HTMLElement) { return said(this, "data-y"); } });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get(this: HTMLElement) { return said(this, "data-h"); } });
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get: () => null });
  Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => atPoint });
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
  document.body.innerHTML = `<main data-h="9000"><header style="position: sticky">سورة البقرة</header>
    <div id="_r_1_"><p data-y="4000" data-h="60">الأولى</p><p data-y="5100" data-h="60">الثانية</p></div>
    <span id="q2-a38" data-y="6000" data-h="60"><b data-y="6010" data-h="30">قلنا اهبطوا</b></span></main>
    <div role="dialog"><p data-h="60">ورقة</p></div>`;
  scrollY = 5000;
});
afterEach(() => {
  for (const name of ["offsetTop", "offsetHeight", "offsetParent"]) Reflect.deleteProperty(HTMLElement.prototype, name);
  Reflect.deleteProperty(document, "elementsFromPoint");
  document.body.innerHTML = "";
});
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;

describe("what stands on the screen", () => {
  it("is found again where it now is, and the way there told", () => {
    atPoint = [$("p:last-child"), $("main")];
    const spot = spotOnScreen()!;
    expect(spot).toMatchObject({ id: "", words: "الثانية", top: 100 });
    expect(wayToSpot(spot)).toBe(0);
    // Opened again, what lies above has another height: it stands 640 px lower.
    $("p:last-child").setAttribute("data-y", "5740");
    expect(wayToSpot(spot)).toBe(640);
  });

  it("goes by an id written in the code, so that something added above does not mislead it", () => {
    atPoint = [$("b"), $("main")];
    const spot = spotOnScreen()!;
    expect(spot).toMatchObject({ id: "q2-a38", path: [0], words: "قلنا اهبطوا" });
    $("main").prepend(document.createElement("section"), document.createElement("section"));
    expect(wayToSpot(spot)).toBe(0);
  });

  it("is nothing when something else came to stand there, or it is not drawn yet", () => {
    atPoint = [$("p:last-child"), $("main")];
    const spot = spotOnScreen()!;
    $("p:last-child").textContent = "الثالثة";
    expect(wayToSpot(spot)).toBeUndefined();
    $("main").replaceChildren();
    expect(wayToSpot(spot)).toBeUndefined();
  });

  it("is found between two columns of cards, wherever the gap between two rows falls", () => {
    // As on «الأسماء الحسنى»: cards of 195 px, 13 px between them, and as much between the columns.
    const grid = $("main");
    const card = $("p:last-child");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 402 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 874 });
    for (let scrolled = 0; scrolled < 208; scrolled++) {
      const at = (x: number, y: number) => ((y + scrolled) % 208 < 195 && Math.abs(x - 201) > 7 ? [card, grid] : [grid]);
      Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: at });
      expect(spotOnScreen()?.words, `scrolled by ${scrolled}`).toBe("الثانية");
    }
  });

  it("is never a bar that stays in place, a sheet over the page, or the whole page", () => {
    for (const el of ["header", "[role=dialog] p", "main"]) {
      atPoint = [$(el)];
      expect(spotOnScreen()).toBeUndefined();
    }
  });
});
