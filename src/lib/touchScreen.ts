import { Capacitor } from "@capacitor/core";

/**
 * Is this used with a finger? The installed app always is. There the browser is
 * not to be asked: a phone with a pen or a mouse joined to it, and Android's
 * own emulator, say that their pointer is a fine one, and the app was a web
 * page to them (its text was selected, its keyboard stayed).
 */
export function isTouchScreen(): boolean {
  return Capacitor.isNativePlatform() || globalThis.matchMedia?.("(pointer: coarse)")?.matches === true;
}
