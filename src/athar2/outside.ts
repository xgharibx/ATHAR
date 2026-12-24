/**
 * «اسأل أثر» from outside its page. On a phone it is reached from the share menu
 * of any app, from words selected in any app, from a button in the quick settings
 * or the Control Center, from the icon's long press, and by Siri. All of them lead
 * to one place.
 *
 * What another app sent is only shown: the person reads it and says what to ask.
 */
import * as React from "react";
import { Capacitor, type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import { followPrayers } from "@/lib/outsidePrayers";

const KINDS = ["ask", "say", "talk", "share", "select", "picture"] as const;
/** "ask": only the wish to ask. "talk": the wish to speak. "say": a question said to Siri. "share", "select": a text from another app. "picture": a picture from another app. "here": opened on its own page, to paste into. */
export type Arrived = { kind: (typeof KINDS)[number] | "here"; text: string; /** The phone kept only its beginning. */ cut: boolean; /** As a data URL. */ picture?: string };
export type TileAnswer = "added" | "already" | "no" | "unavailable";
type AskDoors = {
  /** The icon's long press, on Android. */
  ready(): Promise<void>;
  /** `picture`: a JPEG, in base 64. */
  take(): Promise<{ kind?: string; text?: string; cut?: boolean; picture?: string }>;
  paste(): Promise<{ text?: string }>;
  /** Only an iPhone reads Arabic in pictures by itself, from iOS 18. */
  reads(): Promise<{ arabic?: boolean }>;
  readPicture(options: { data: string }): Promise<{ text?: string; unsure?: boolean }>;
  keyboard(): Promise<void>;
  addTile(): Promise<{ result: TileAnswer }>;
  addWidget(): Promise<{ result: "asked" | "unavailable" }>;
  callSomeone(): Promise<void>;
  addListener(event: "arrived", heard: () => void): Promise<PluginListenerHandle>;
};
let plugin: AskDoors | null = null;
const native = (): AskDoors | null => (Capacitor.isNativePlatform() ? (plugin ??= registerPlugin<AskDoors>("AskDoors")) : null);

/** As the app opens on a phone: its doors are made ready, and what the widget and the watch show of the prayers is kept as the app has it. */
export async function readyOutside(): Promise<void> {
  followPrayers();
  try { await native()?.ready(); } catch { /* an older app has no doors */ }
  // A reminder set for an account that is no longer the one in use is taken away.
  void import("./reviseReminder").then((m) => m.tidyReviseReminder(), () => undefined);
}

/** What came while the page was being put up anew: the phone hands it over only once, so it waits here for a moment. */
let missed: { arrived: Arrived; at: number } | null = null;
const SOON = 5_000;
/** Hears what comes from outside while the page is open, and what was waiting for it. */
export function useArrivals(heard: (arrived: Arrived) => void): void {
  const now = React.useRef(heard);
  React.useLayoutEffect(() => { now.current = heard; });
  React.useEffect(() => {
    const doors = native();
    if (!doors) return;
    let gone = false, listening: PluginListenerHandle | null = null;
    const take = () => void doors.take().then(({ kind, text, cut, picture }) => {
      const known = KINDS.find((k) => k === kind), waited = missed && Date.now() - missed.at < SOON ? missed.arrived : null;
      const arrived: Arrived | null = known ? { kind: known, text: (text ?? "").trim(), cut: cut === true, ...(picture ? { picture: `data:image/jpeg;base64,${picture}` } : {}) } : waited;
      if (gone) { if (known && arrived) missed = { arrived, at: Date.now() }; return; }
      missed = null;
      if (arrived) now.current(arrived);
    }, () => undefined);
    void doors.addListener("arrived", take).then((h) => { if (gone) void h.remove(); else listening = h; }, () => undefined);
    take();
    return () => { gone = true; void listening?.remove(); };
  }, []);
}
/** The keyboard, for a box the page has just focused: a phone brings it up by itself only after a touch. */
export const bringKeyboard = (): void => { void native()?.keyboard().catch(() => undefined); };
export async function addTile(): Promise<TileAnswer> { try { return (await native()?.addTile())?.result ?? "unavailable"; } catch { return "unavailable"; } }
export async function addWidget(): Promise<boolean> { try { return (await native()?.addWidget())?.result === "asked"; } catch { return false; } }
/**
 * «اتصل بشخص تثق به»: the phone's dialler, with its favourites and last calls.
 * An iPhone opens none without a number, so there it is the phone's own list of
 * people. False when this phone could do neither, and the person must be told.
 */
export async function callSomeone(): Promise<boolean> {
  if (Capacitor.getPlatform() === "ios") { try { await native()!.callSomeone(); return true; } catch { return false; } }
  window.location.href = "tel:";
  return true;
}

/** What the person last copied, when they press «الصق». Null when the phone or the browser won't give it. */
export async function pasted(): Promise<string | null> {
  try { const text = Capacitor.isNativePlatform() ? (await native()!.paste()).text : await navigator.clipboard.readText(); return text?.trim() || null; } catch { return null; }
}
/** Whether this phone can read Arabic in a picture by itself. */
export async function readsOnPhone(): Promise<boolean> { if (Capacitor.getPlatform() !== "ios") return false; try { return (await native()?.reads())?.arabic === true; } catch { return false; } }
/** The words in a picture, read on the phone. Null when it can't. */
export async function readOnPhone(data: string): Promise<{ text: string; unsure: boolean } | null> {
  if (!(await readsOnPhone())) return null;
  try { const { text, unsure } = await native()!.readPicture({ data }); return { text: (text ?? "").trim(), unsure: unsure === true }; } catch { return null; }
}

/** The longest message that is looked into at once: what the phone's doors hand over. */
export const MESSAGE_MOST = 6_000;
/** As much as one question holds, with room for what is asked about it. */
export const TEXT_MOST = 1_400;
const LINK = /https?:\/\/\S+|www\.\S+/gi;
/** A text without its links, which it cannot open; the lines and words stay as they came. */
export const readable = (text: string): string => text.replace(LINK, " ").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
export const onlyLinks = (text: string): boolean => text.trim() !== "" && !/[\p{L}]{2}/u.test(readable(text));
/** What can be asked about it. Whether it is sound is first looked up on the phone itself. */
export const ASK_OF: Array<{ name: string; about: (text: string) => string }> = [
  { name: "ما معنى هذا الكلام؟", about: (t) => `ما معنى هذا الكلام؟ «${t}»` },
];
