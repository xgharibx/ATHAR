/**
 * One way to share, everywhere.
 *
 * The web path (`navigator.share`) is not available in the Capacitor Android
 * WebView at all, so "share as photo" fell through to an <a download> click
 * that a WebView has nowhere to put — a button that produced no sheet and no
 * file. Native goes through ShareBridge (see ShareBridgePlugin.java, written
 * by hand because @capacitor/share's build.gradle breaks current AGP).
 *
 * Order matters: native bridge → Web Share with files → Web Share text-only →
 * download. Each step is a genuine fallback, not a guess.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import toast from "react-hot-toast";
import { downloadBlob } from "@/lib/download";
import { allKnownStoreLinks, storeListingUrl } from "@/lib/storeIdentity";

/** Where the app can be installed. Appended to anything shared. */
export const STORE_LINKS = {
  android: "https://play.google.com/store/apps/details?id=com.athar.adhkar",
  web: "https://www.athark.org",
} as const;

/**
 * The invitation appended to shared content.
 *
 * Kept to three short lines on purpose. The point of sharing a dhikr is the
 * dhikr; a long advert underneath it makes the whole message read as promotion
 * and people stop sending them. This is the pattern the well-behaved Arabic
 * Islamic apps use — one line of identity, one link, nothing else.
 */
// The invite names the store THIS install came from. A Huawei user handed a
// Play link has nothing to tap, and neither does anyone they forward it to.
export function appInvite(): string {
  return `\n\n— تطبيق أثر، أذكار وقرآن\n${storeListingUrl()}`;
}

/** Append the invitation unless the text already carries it. */
export function withInvite(text: string): string {
  if (allKnownStoreLinks().some((link) => text.includes(link))) return text;
  return `${text}${appInvite()}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(new Error("could not read blob"));
    r.readAsDataURL(blob);
  });
}

type ShareBridge = {
  shareImage(o: { base64: string; filename?: string; text?: string; title?: string }): Promise<void>;
  saveImage(o: { base64: string; filename?: string }): Promise<void>;
  shareText(o: { text: string; title?: string }): Promise<void>;
  shareFile(o: { base64: string; filename: string; mimeType: string; title?: string; text?: string }): Promise<void>;
};

let cachedBridge: ShareBridge | null | undefined;

/**
 * The native bridge, or null off-device.
 *
 * **Deliberately not async.** `registerPlugin()` returns a Proxy that answers
 * ANY property access with a native method call — including `.then`. Returning
 * it from an async function therefore made JavaScript treat it as a thenable:
 * it read `.then`, got back something callable, and invoked it as a promise,
 * which asked Android for a plugin method literally named `then`. That
 * rejected with `"ShareBridge.then()" is not implemented on android`, and
 * because the unwrapping happens outside the function body, the try/catch
 * never saw it. `await nativeBridge()` thus threw instead of yielding a bridge,
 * and EVERY share and save on Android failed silently — the button did nothing
 * at all, which is exactly what it looked like.
 *
 * Cached as well, so repeat calls stop tripping Capacitor's "already
 * registered" warning.
 */
function nativeBridge(): ShareBridge | null {
  if (cachedBridge !== undefined) return cachedBridge;
  if (!Capacitor.isNativePlatform()) {
    cachedBridge = null;
    return null;
  }
  try {
    cachedBridge = registerPlugin<ShareBridge>("ShareBridge");
  } catch {
    cachedBridge = null;
  }
  return cachedBridge;
}

export type ShareResult = "shared" | "downloaded" | "failed";
export type FileShareResult = ShareResult | "cancelled";
export type SaveResult = "saved" | "shared" | "downloaded" | "failed";

/** Share a file on native/web, or download it in a desktop browser. */
export async function shareFileBlob(
  blob: Blob,
  opts: { filename?: string; title?: string; /** Goes with the file where the other app takes it: under a picture or a video in a messenger. */ text?: string } = {},
): Promise<FileShareResult> {
  const filename = opts.filename ?? "athar-file";
  const words = opts.text ? { text: opts.text } : {};
  const mimeType = blob.type || "application/octet-stream";
  const title = opts.title ?? "أثر";

  const bridge = nativeBridge();
  if (bridge) {
    try {
      await bridge.shareFile({ base64: await blobToBase64(blob), filename, mimeType, title, ...words });
      return "shared";
    } catch {
      // A native WebView has no download manager, so never claim success by
      // falling back to an <a download> click that cannot save the file.
      return "failed";
    }
  }
  // nativeBridge() intentionally caches registration errors as null, but an
  // Android/iOS WebView still cannot save through <a download>.
  if (Capacitor.isNativePlatform()) return "failed";

  let file: File | undefined;
  try {
    if (typeof File === "function") file = new File([blob], filename, { type: mimeType });
  } catch {
    // If this browser cannot construct File objects, use its download path.
  }
  const webNavigator = typeof navigator === "undefined"
    ? undefined
    : navigator as unknown as {
        share?: (data: ShareData) => Promise<void>;
        canShare?: (data: ShareData) => boolean;
      };
  let webShare: ((data: ShareData) => Promise<void>) | undefined;
  let canShareFile = false;
  try {
    webShare = webNavigator?.share;
    canShareFile = Boolean(
      file && typeof webShare === "function" && webNavigator?.canShare?.({ files: [file] }),
    );
  } catch {
    // Older browsers may expose canShare but reject file capability checks.
  }
  if (canShareFile) {
    try {
      await webShare!.call(navigator, { files: [file!], title, ...words });
      return "shared";
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return "cancelled";
      // Made after the touch, and the browser's sheet wants a fresh one: the file is put among the downloads.
      if (!(error instanceof Error && error.name === "NotAllowedError")) return "failed";
    }
  }

  try {
    downloadBlob(filename, blob);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/** Share an image, with the text (and app invitation) alongside it. */
export async function shareImageBlob(
  blob: Blob,
  opts: { filename?: string; text?: string; title?: string } = {},
): Promise<ShareResult> {
  const filename = opts.filename ?? "athar.png";
  const text = withInvite(opts.text ?? "");
  const title = opts.title ?? "أثر";

  const bridge = nativeBridge();
  if (bridge) {
    try {
      await bridge.shareImage({ base64: await blobToBase64(blob), filename, text, title });
      return "shared";
    } catch {
      // fall through — a cancelled sheet and a broken bridge look the same, so
      // the web paths below are still worth trying.
    }
  }

  const file = new File([blob], filename, { type: blob.type || "image/png" });
  if (typeof navigator !== "undefined" && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      return "shared";
    } catch {
      return "failed"; // user dismissed, or the sheet refused
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/** Share plain text, with the app invitation appended (`invite`: not under a message to one person). */
export async function shareText(raw: string, title = "أثر", invite = true): Promise<ShareResult> {
  const text = invite ? withInvite(raw) : raw;

  const bridge = nativeBridge();
  if (bridge) {
    try {
      await bridge.shareText({ text, title });
      return "shared";
    } catch {
      /* fall through */
    }
  }

  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ text, title });
      return "shared";
    } catch (error) {
      // Closing the browser's sheet is not a failure.
      if (error instanceof Error && error.name === "AbortError") return "shared";
      return "failed";
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return "downloaded"; // copied — the caller words it
  } catch {
    return "failed";
  }
}

/**
 * Share from any button: the phone's own share sheet in the app (with the
 * app's link added), the browser's where it has one, and otherwise a copy that
 * says so. Never throws.
 */
export async function shareOrCopy(raw: string, opts: { title?: string; copiedMessage?: string } = {}): Promise<ShareResult> {
  const result = await shareText(raw, opts.title ?? "أثر");
  if (result === "downloaded") toast.success(opts.copiedMessage ?? "تم النسخ");
  else if (result === "failed") toast.error("تعذّرت المشاركة");
  return result;
}

/**
 * Put an image where the user can find it again.
 *
 * Every caller used to do this with an <a download> click and then report
 * success unconditionally. In the Capacitor WebView there is no download
 * manager for that click to reach, so on Android and iOS the button produced
 * no file and a message saying it had — the single most misleading thing the
 * app did.
 *
 * Three honest outcomes, in order of preference:
 *   - Android: written straight into Pictures/Athar via MediaStore.
 *   - iOS: no bridge implementation exists, so the share sheet is offered
 *     instead; "Save Image" there is one tap and genuinely saves.
 *   - Web: the <a download> that does work in a real browser.
 *
 * The result says which of those actually happened, so callers can stop
 * claiming a download that never occurred.
 */
export async function saveImageBlob(
  blob: Blob,
  opts: { filename?: string; text?: string; title?: string } = {},
): Promise<SaveResult> {
  const filename = opts.filename ?? "athar.png";

  const bridge = nativeBridge();
  if (bridge) {
    try {
      await bridge.saveImage({ base64: await blobToBase64(blob), filename });
      return "saved";
    } catch {
      // No saveImage on this platform (iOS has no bridge at all). Offering the
      // share sheet is the nearest real thing — it can save to Photos/Files.
      const shared = await shareImageBlob(blob, opts);
      return shared === "failed" ? "failed" : shared;
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/** The message that matches what actually happened. */
export function saveResultMessage(r: SaveResult): { ok: boolean; text: string } {
  switch (r) {
    case "saved":
      return { ok: true, text: "تم حفظ الصورة في المعرض" };
    case "downloaded":
      return { ok: true, text: "تم تنزيل الصورة" };
    case "shared":
      return { ok: true, text: "تمت المشاركة" };
    default:
      return { ok: false, text: "تعذّر حفظ الصورة" };
  }
}

/**
 * Give the Android app the Web Share API it lacks.
 *
 * Dozens of screens share with `navigator.share(...)` and copy the text when
 * it is missing, which it always is in the Android app's web view: there,
 * "share" quietly became "copied". This fills `navigator.share` and
 * `navigator.canShare` in with the phone's own share menu (ShareBridge), so
 * every one of those buttons opens it. Where the web view has its own Web
 * Share (iPhone), nothing changes.
 */
export function installNativeWebShare(): void {
  if (typeof navigator === "undefined" || !Capacitor.isNativePlatform()) return;
  if (typeof navigator.share === "function") return;
  const bridge = nativeBridge();
  if (!bridge) return;

  const share = async (data: ShareData = {}): Promise<void> => {
    const title = data.title || "أثر";
    const parts = [data.text, data.url].filter((part): part is string => Boolean(part && part.trim()));
    // A link already inside the text is not repeated.
    const text = parts.length === 2 && parts[0].includes(parts[1]) ? parts[0] : parts.join("\n");
    const file = data.files?.[0];
    if (file) {
      const base64 = await blobToBase64(file);
      if (file.type.startsWith("image/")) {
        await bridge.shareImage({ base64, filename: file.name || "athar.png", text, title });
      } else {
        await bridge.shareFile({ base64, filename: file.name || "athar-file", mimeType: file.type || "application/octet-stream", title });
      }
      return;
    }
    if (!text) throw new TypeError("Nothing to share");
    await bridge.shareText({ text, title });
  };
  const canShare = (data: ShareData = {}): boolean =>
    Boolean(data.text || data.url || data.title || (data.files && data.files.length > 0));

  try {
    Object.defineProperty(navigator, "share", { configurable: true, writable: true, value: share });
    Object.defineProperty(navigator, "canShare", { configurable: true, writable: true, value: canShare });
  } catch {
    // A read-only navigator: the screens keep copying instead.
  }
}
