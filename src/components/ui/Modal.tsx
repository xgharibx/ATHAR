/**
 * Modal — centered on desktop, bottom-sheet on mobile.
 *
 * Why both? On a long scrollable list like the Quran page, a centred modal
 * positions itself in the middle of the *whole viewport* which can feel
 * disconnected from the row the user just tapped. A bottom sheet slides up
 * from the bottom and keeps the row visible above it.
 *
 * Behaviour:
 *  - Mobile (<sm): sheet pinned to the bottom of the viewport with rounded
 *    top corners. Max height 88vh so the user can still see the list above.
 *  - Desktop (>=sm): centred modal like a classic dialog.
 *  - Backdrop blur + click-to-dismiss on both.
 */
import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X as XIcon } from "lucide-react";
import { sheetEventProps } from "@/components/ui/FocusManagedDialog";
import { useOnBody } from "@/hooks/useOnBody";
import { slideSheetOut, useSheetDrag } from "@/hooks/useSheetDrag";
import { useBackClose } from "@/lib/backStack";
import { useScrollLock } from "@/lib/scrollLock";

function isPhoneSheet(): boolean {
  return Boolean(globalThis.matchMedia?.("(max-width: 639px)")?.matches);
}

export function Modal(props: {
  open: boolean;
  onClose: () => void;
  /** Accessible title announced for the dialog. */
  ariaLabel: string;
  children: React.ReactNode;
  /** Optional className applied to the panel */
  className?: string;
  /** Optional className applied to the portal wrapper when this modal must sit above another overlay. */
  portalClassName?: string;
  /** Maximum height class. Mobile default: max-h-[88vh]; desktop: max-h-[85vh]. */
  maxHeightClass?: string;
  /** Focus the sheet itself on open, not its first button (no focus outline on a button nobody chose). */
  focusSheetOnOpen?: boolean;
  /** Stays open when a widget or a notification opens another screen (closeEverything). */
  stays?: boolean;
}) {
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const sheetRef = React.useRef<HTMLDivElement>(null);
  const handleRef = React.useRef<HTMLDivElement>(null);
  const backdropRef = React.useRef<HTMLDivElement>(null);

  // On a phone the sheet slides away when closed (by X, the backdrop, back, or
  // a pull), still showing what it held, instead of vanishing.
  const [mounted, setMounted] = React.useState(props.open);
  const [kept, setKept] = React.useState<React.ReactNode>(props.children);
  if (props.open && !mounted) setMounted(true);
  if (props.open && kept !== props.children) setKept(props.children);
  const leaving = mounted && !props.open;
  React.useEffect(() => {
    if (!leaving) return;
    const done = () => setMounted(false);
    if (isPhoneSheet()) slideSheetOut(sheetRef.current, backdropRef.current, done);
    else done();
  }, [leaving]);
  // Opened again: drop the offsets a drag or a slide left behind.
  React.useLayoutEffect(() => {
    if (!props.open) return;
    for (const el of [sheetRef.current, backdropRef.current]) {
      if (!el) continue;
      el.style.transition = "";
      el.style.transform = "";
      el.style.opacity = "";
    }
  }, [props.open]);
  const onCloseRef = React.useRef(props.onClose);
  React.useLayoutEffect(() => {
    onCloseRef.current = props.onClose;
  });
  const dragClose = React.useCallback(() => onCloseRef.current(), []);
  // Android's back button closes the sheet on top first.
  useBackClose(props.open, dragClose, { ref: sheetRef, stays: props.stays });
  useSheetDrag({ sheet: sheetRef, handle: handleRef, backdrop: backdropRef, enabled: props.open && mounted, onClose: dragClose });

  useScrollLock(props.open);
  useOnBody("sheet", mounted && "open");

  if (!mounted) return null;

  return (
    <Dialog.Root open={mounted} onOpenChange={(open) => { if (!open && props.open) props.onClose(); }}>
      <Dialog.Portal>
        <div className={["fixed inset-0 z-(--z-sheet) sm:flex sm:items-center sm:justify-center", props.portalClassName ?? ""].join(" ")} dir="rtl">
          <Dialog.Overlay
            ref={backdropRef}
            aria-hidden="true"
            onClick={() => { if (props.open) props.onClose(); }}
            style={{ touchAction: "none" }}
            className="absolute inset-0 bg-black/20 animate-athar-modal-fade"
          />
          <Dialog.Content
            ref={sheetRef}
            tabIndex={-1}
            onOpenAutoFocus={(event) => {
              restoreFocusRef.current = document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
              if (props.focusSheetOnOpen) {
                event.preventDefault();
                sheetRef.current?.focus({ preventScroll: true });
              }
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const restoreTarget = restoreFocusRef.current;
              if (restoreTarget?.isConnected) restoreTarget.focus({ preventScroll: true });
            }}
            className={[
              "absolute inset-x-0 bottom-0 flex w-full max-w-none flex-col overflow-hidden rounded-t-3xl border border-(--stroke) isolate bg-[color-mix(in_srgb,var(--bg)_90%,transparent)] backdrop-blur-[16px] shadow-[0_-12px_40px_-12px_rgba(0,0,0,0.45)]",
              "max-h-[88vh] animate-athar-modal-sheet",
              "sm:relative sm:inset-auto sm:mx-auto sm:my-auto sm:max-h-[85vh] sm:w-full sm:max-w-xl sm:rounded-3xl sm:shadow-[0_24px_70px_-12px_rgba(0,0,0,0.45)]",
              props.className ?? "",
              leaving ? "pointer-events-none" : "",
            ].join(" ")}
            // `--kb`: on iPhone the keyboard covers the page, so a sheet with a field lifts above it.
            // No focus ring on the panel itself: it takes focus only so the first button need not.
            style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0px)", bottom: "var(--kb, 0px)", maxHeight: "calc(88dvh - var(--kb, 0px))", overscrollBehavior: "contain", outline: "none" }}
            data-no-swipe
            {...sheetEventProps}
          >
            {/* The sheet is glass, but a blurred backdrop smears the sky into nothing, so it brings its own stars. */}
            <div aria-hidden="true" className="sheet-stars pointer-events-none absolute inset-0 -z-10" />
            <Dialog.Title className="sr-only">{props.ariaLabel}</Dialog.Title>
            {/* The handle: pull the sheet down by it (or by its content from the top). */}
            <div ref={handleRef} data-sheet-handle="" className="flex justify-center pt-2.5 pb-2 sm:hidden" style={{ touchAction: "none", cursor: "grab" }}>
              <div className="h-1.5 w-10 rounded-full bg-(--muted-2)/40" />
            </div>
            {leaving ? kept : props.children}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
      <style>{`
        @keyframes athar-modal-fade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes athar-modal-sheet {
          from { transform: translateY(100%) }
          to { transform: translateY(0) }
        }
        @keyframes athar-modal-pop {
          from { transform: scale(0.96); opacity: 0 }
          to { transform: scale(1); opacity: 1 }
        }
      `}</style>
    </Dialog.Root>
  );
}

export const ModalCloseButton = (props: { onClose: () => void; label?: string }) => (
  <button type="button" onClick={props.onClose} aria-label={props.label ?? "إغلاق"}
    className="grid h-9 w-9 place-items-center rounded-xl border border-(--stroke) bg-(--card) transition hover:bg-(--card-2)">
    <XIcon className="h-4 w-4" aria-hidden="true" />
  </button>
);
