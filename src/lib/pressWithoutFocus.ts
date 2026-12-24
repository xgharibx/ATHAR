import type { MouseEvent } from "react";

/** Only Chromium says whether a mouse event came from a finger, and only Chromium needs to be asked. */
type Pressed = globalThis.MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } | null };

const isTypedIn = (el: Element | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * For `onMouseDown` round many buttons: a finger's press does not give a button the keyboard's focus.
 *
 * On Android every new focus after the page has changed makes the browser go through all of its buttons and fields again.
 * With the 330 of «أذكار الصباح» the page stood still for an eighth of a second and more, at the first count of each
 * dhikr. An iPhone never gives a pressed button the focus.
 *
 * The Tab key and a screen reader focus as they always did, and a field that is being typed in still loses the focus, so
 * its keyboard closes.
 */
export function pressWithoutFocus(e: MouseEvent) {
  if (!(e.nativeEvent as Pressed).sourceCapabilities?.firesTouchEvents) return;
  if (!(e.target instanceof Element) || !e.target.closest("button") || isTypedIn(document.activeElement)) return;
  e.preventDefault();
}
