// @vitest-environment jsdom
/**
 * «حمّل التطبيق»: the website on a phone offers the app from that phone's
 * store, with «متابعة على الموقع» to stay; the older «add to home screen»
 * banner is left for computers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { appOfferFor, currentAppOffer, SKIP_DAYS, WENT_DAYS } from "@/lib/getTheApp";
import { GetTheAppPrompt } from "@/components/brand/GetTheAppPrompt";
import { PwaInstallBanner } from "@/components/brand/PwaInstallBanner";
import { APP_STORE_URL, PLAY_LISTING_URL } from "@/lib/storeIdentity";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const PIXEL = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const HUAWEI = "Mozilla/5.0 (Linux; Android 12; HarmonyOS; NOH-AN00; HMSCore 6.13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0 HuaweiBrowser/15.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const DAY = 24 * 60 * 60 * 1000;

function setDevice(ua: string, touch = 5) {
  Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
  Object.defineProperty(window.navigator, "maxTouchPoints", { value: touch, configurable: true });
}

let container: HTMLDivElement;
let root: Root;
function mount(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(node));
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("which store each device is offered", () => {
  it("iPhone and iPad go to the App Store", () => {
    expect(appOfferFor(IPHONE, 5)).toEqual({ store: "ios", url: APP_STORE_URL });
    expect(appOfferFor(IPAD, 5)?.store).toBe("ios");
  });
  it("Android goes to Google Play", () => {
    expect(appOfferFor(PIXEL, 5)).toEqual({ store: "play", url: PLAY_LISTING_URL });
  });
  it("a Huawei phone is offered AppGallery only once the listing exists", () => {
    expect(appOfferFor(HUAWEI, 5, "")).toBeNull();
    expect(appOfferFor(HUAWEI, 5, "C1234")?.url).toBe("https://appgallery.huawei.com/app/C1234");
  });
  it("a computer is offered nothing", () => {
    expect(appOfferFor(MAC, 0)).toBeNull();
  });
});

describe("how often it asks", () => {
  it("not inside the app", () => {
    setDevice(IPHONE);
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    expect(currentAppOffer()).toBeNull();
  });
  it("a skip holds for a week, a store visit for a month, and once a visit", () => {
    setDevice(PIXEL);
    const now = 1_800_000_000_000;
    expect(currentAppOffer(now)).not.toBeNull();
    localStorage.setItem("athar_get_app_skipped_at", String(now));
    expect(currentAppOffer(now + (SKIP_DAYS - 1) * DAY)).toBeNull();
    expect(currentAppOffer(now + (SKIP_DAYS + 1) * DAY)).not.toBeNull();
    localStorage.clear();
    localStorage.setItem("athar_get_app_store_at", String(now));
    expect(currentAppOffer(now + (WENT_DAYS - 1) * DAY)).toBeNull();
    expect(currentAppOffer(now + (WENT_DAYS + 1) * DAY)).not.toBeNull();
    localStorage.clear();
    sessionStorage.setItem("athar_get_app_seen", "1");
    expect(currentAppOffer(now)).toBeNull();
  });
});

describe("the pop-up", () => {
  it("on an iPhone: App Store link, and «متابعة على الموقع» closes it for a week", () => {
    setDevice(IPHONE);
    mount(<GetTheAppPrompt />);
    expect(document.body.textContent).not.toContain("أثر أجمل في تطبيقه");
    act(() => { vi.advanceTimersByTime(1500); });
    const link = document.body.querySelector<HTMLAnchorElement>(`a[href="${APP_STORE_URL}"]`);
    expect(link?.textContent).toContain("حمّل من App Store");
    expect(link?.rel).toContain("noopener");
    const skip = [...document.body.querySelectorAll("button")].find((b) => b.textContent === "متابعة على الموقع");
    expect(skip).toBeDefined();
    act(() => skip!.click());
    expect(Number(localStorage.getItem("athar_get_app_skipped_at"))).toBeGreaterThan(0);
  });
  it("on Android: Google Play link; going to the store is remembered", () => {
    setDevice(PIXEL);
    mount(<GetTheAppPrompt />);
    act(() => { vi.advanceTimersByTime(1500); });
    const link = document.body.querySelector<HTMLAnchorElement>(`a[href="${PLAY_LISTING_URL}"]`);
    expect(link?.textContent).toContain("حمّل من Google Play");
    act(() => link!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    expect(Number(localStorage.getItem("athar_get_app_store_at"))).toBeGreaterThan(0);
  });
  it("sits above the welcome screens", () => {
    setDevice(IPHONE);
    mount(<GetTheAppPrompt />);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(document.body.querySelector(".z-\\(--z-cover-sheet\\)")).not.toBeNull();
  });
});

describe("the «add to home screen» banner", () => {
  function fireInstallPrompt() {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(e, { platforms: ["web"], prompt: async () => {}, userChoice: Promise.resolve({ outcome: "dismissed" }) });
    act(() => { window.dispatchEvent(e); });
  }
  it("stays away on phones that are offered the app", () => {
    setDevice(PIXEL);
    mount(<PwaInstallBanner />);
    fireInstallPrompt();
    expect(container.textContent).toBe("");
  });
  it("still offers installing on a computer", () => {
    setDevice(MAC, 0);
    mount(<PwaInstallBanner />);
    fireInstallPrompt();
    expect(container.textContent).toContain("ثبّت أثر على شاشتك الرئيسية");
  });
});
