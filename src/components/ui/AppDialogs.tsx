/**
 * The sheet for askConfirm / askText (src/lib/appDialogs.ts): the app's own
 * «are you sure?» and «name it», in its theme and language, in place of the
 * phone's bare system dialog. Mounted once (App.tsx).
 */
import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";
import { registerDialogHost, type DialogRequest } from "@/lib/appDialogs";

export function AppDialogHost() {
  const [request, setRequest] = React.useState<DialogRequest | null>(null);
  const [text, setText] = React.useState("");
  const current = React.useRef<DialogRequest | null>(null);

  React.useEffect(
    () =>
      registerDialogHost((next) => {
        // One at a time: a newer question answers the older one with «no».
        const older = current.current;
        if (older?.kind === "confirm") older.resolve(false);
        else if (older) older.resolve(null);
        current.current = next;
        setRequest(next);
        setText(next.kind === "text" ? next.initial ?? "" : "");
      }),
    [],
  );

  const close = (answer: boolean) => {
    const open = current.current;
    if (!open) return;
    current.current = null;
    if (open.kind === "confirm") open.resolve(answer);
    else {
      const value = text.trim();
      open.resolve(answer && value ? value : null);
    }
    setRequest(null);
  };

  return (
    <Modal open={Boolean(request)} onClose={() => close(false)} ariaLabel={request?.title ?? "تأكيد"}>
      {request ? (
        <form
          className="px-5 pt-3 pb-5"
          dir="rtl"
          onSubmit={(e) => {
            e.preventDefault();
            close(true);
          }}
        >
          <h2 className="text-base font-bold text-center leading-relaxed">{request.title}</h2>
          {request.kind === "confirm" && request.body ? (
            <p className="text-sm opacity-70 text-center mt-1.5 leading-relaxed">{request.body}</p>
          ) : null}
          {request.kind === "text" ? (
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={request.placeholder}
              aria-label={request.title}
              className="mt-4 w-full rounded-2xl border border-(--stroke) bg-(--card) px-4 py-3 text-sm outline-none focus:border-(--accent)"
            />
          ) : null}
          <div className="flex gap-2 mt-5">
            <button type="button" onClick={() => close(false)} className="flex-1 rounded-2xl border border-(--stroke) py-3 text-sm">
              {request.kind === "confirm" ? request.cancelLabel ?? "إلغاء" : "إلغاء"}
            </button>
            <button
              type="submit"
              autoFocus={request.kind === "confirm"}
              disabled={request.kind === "text" && !text.trim()}
              className={cn(
                "flex-1 rounded-2xl py-3 text-sm font-semibold disabled:opacity-50",
                request.kind === "confirm" && request.danger ? "bg-(--danger) text-white" : "bg-(--accent) text-(--on-accent)",
              )}
            >
              {request.confirmLabel ?? (request.kind === "confirm" ? "نعم" : "حفظ")}
            </button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
