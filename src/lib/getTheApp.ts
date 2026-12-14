/**
 * When the website, opened on a phone, offers the app from that phone's store.
 *
 * - iPhone and iPad (iPadOS reports itself as a Mac with touch) → App Store.
 * - Android → Google Play. A Huawei or Honor phone may have no Google Play,
 *   so it is offered AppGallery once the listing exists, and nothing until then.
 * - Never inside the app itself, and not again for a while after «متابعة على
 *   الموقع» (a week) or after going to the store (a month).
 */
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { APP_STORE_URL, HUAWEI_APPGALLERY_APP_ID, PLAY_LISTING_URL } from "@/lib/storeIdentity";

export type AppOffer = { store: "ios" | "play" | "huawei"; url: string };

const SKIPPED_KEY = "athar_get_app_skipped_at";
const WENT_KEY = "athar_get_app_store_at";
const SESSION_KEY = "athar_get_app_seen";
const DAY = 24 * 60 * 60 * 1000;
export const SKIP_DAYS = 7;
export const WENT_DAYS = 30;

export function isAppleTouchDevice(ua: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && maxTouchPoints > 1;
}

/** The store to offer on this device, or null for a computer or an unknown phone. */
export function appOfferFor(ua: string, maxTouchPoints: number, huaweiAppId = HUAWEI_APPGALLERY_APP_ID): AppOffer | null {
  if (isAppleTouchDevice(ua, maxTouchPoints)) return { store: "ios", url: APP_STORE_URL };
  if (!/Android/i.test(ua)) return null;
  if (/HUAWEI|HONOR|HarmonyOS|HMSCore/i.test(ua)) {
    const id = huaweiAppId.trim();
    if (!id) return null;
    return { store: "huawei", url: `https://appgallery.huawei.com/app/${id.startsWith("C") ? id : `C${id}`}` };
  }
  return { store: "play", url: PLAY_LISTING_URL };
}

function read(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Private mode: it simply asks again next time.
  }
}

function within(stamp: string | null, days: number, now: number): boolean {
  const t = Number(stamp);
  return Number.isFinite(t) && t > 0 && now - t < days * DAY;
}

/** Whether to offer the app now (false in the app, on a computer, or while a skip still holds). */
export function currentAppOffer(now = Date.now()): AppOffer | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") return null;
  try {
    if (Capacitor.isNativePlatform()) return null;
  } catch {
    /* treat as web */
  }
  const offer = appOfferFor(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  if (!offer) return null;
  if (read(globalThis.sessionStorage, SESSION_KEY)) return null;
  if (within(read(globalThis.localStorage, SKIPPED_KEY), SKIP_DAYS, now)) return null;
  if (within(read(globalThis.localStorage, WENT_KEY), WENT_DAYS, now)) return null;
  return offer;
}

/** A phone this prompt is for (whatever was chosen before): the older «add to home screen» banner stays away. */
export function isStorePhone(): boolean {
  if (typeof navigator === "undefined") return false;
  try {
    if (Capacitor.isNativePlatform()) return false;
  } catch {
    /* web */
  }
  return appOfferFor(navigator.userAgent, navigator.maxTouchPoints ?? 0) !== null;
}

export function markAppOfferSeen(): void {
  write(globalThis.sessionStorage, SESSION_KEY, "1");
}

export function skipAppOffer(now = Date.now()): void {
  markAppOfferSeen();
  write(globalThis.localStorage, SKIPPED_KEY, String(now));
}

export function wentToStore(now = Date.now()): void {
  markAppOfferSeen();
  write(globalThis.localStorage, WENT_KEY, String(now));
}

// While the offer is up (or about to be), the welcome screens wait: two
// dialogs would fight over focus, and someone about to install the app should
// not set up the website first.
// Known from the first draw, so the welcome screens never flash in first.
let offerShowing = (() => {
  try {
    return currentAppOffer() !== null;
  } catch {
    return false;
  }
})();
const listeners = new Set<() => void>();

export function setAppOfferShowing(showing: boolean): void {
  if (offerShowing === showing) return;
  offerShowing = showing;
  listeners.forEach((l) => l());
}

export function useAppOfferShowing(): boolean {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => offerShowing,
    () => false,
  );
}
