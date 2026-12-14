/**
 * «Are you sure?» and «name it»: in the iPhone and Android apps the phone's
 * own alert (NativeUI.confirm / NativeUI.prompt: the system look and colours);
 * in a browser the app's own sheet, <AppDialogHost /> (components/ui/
 * AppDialogs.tsx, mounted once in App.tsx), in place of window.confirm and
 * window.prompt.
 *
 *   if (await askConfirm({ title: "حذف القائمة؟", confirmLabel: "حذف", danger: true })) …
 *   const name = await askText({ title: "اسم القائمة", initial: playlist.name });
 */
import { hasNativeMenus, nativeAskText, nativeConfirm } from "@/lib/nativeUI";

export type ConfirmRequest = {
  kind: "confirm";
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
};
export type TextRequest = {
  kind: "text";
  title: string;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
  resolve: (value: string | null) => void;
};
export type DialogRequest = ConfirmRequest | TextRequest;

let show: ((request: DialogRequest) => void) | null = null;

/** The host registers how to show a question; returns how to unregister. */
export function registerDialogHost(fn: (request: DialogRequest) => void): () => void {
  show = fn;
  return () => {
    if (show === fn) show = null;
  };
}

export function askConfirm(o: Omit<ConfirmRequest, "kind" | "resolve">): Promise<boolean> {
  // In the app: the phone's own alert (the sheet only if it cannot be shown).
  if (hasNativeMenus()) return nativeConfirm(o).then((answer) => answer ?? sheetConfirm(o));
  return sheetConfirm(o);
}

function sheetConfirm(o: Omit<ConfirmRequest, "kind" | "resolve">): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) {
      // No host (a test, or before the app mounts): the browser's own dialog.
      resolve(typeof window !== "undefined" && typeof window.confirm === "function" ? window.confirm(o.body ? `${o.title}\n${o.body}` : o.title) : false);
      return;
    }
    show({ ...o, kind: "confirm", resolve });
  });
}

export function askText(o: Omit<TextRequest, "kind" | "resolve">): Promise<string | null> {
  if (hasNativeMenus()) return nativeAskText(o).then((answer) => (answer === undefined ? sheetText(o) : answer));
  return sheetText(o);
}

function sheetText(o: Omit<TextRequest, "kind" | "resolve">): Promise<string | null> {
  return new Promise((resolve) => {
    if (!show) {
      resolve(typeof window !== "undefined" && typeof window.prompt === "function" ? window.prompt(o.title, o.initial ?? "") : null);
      return;
    }
    show({ ...o, kind: "text", resolve });
  });
}

