import * as React from "react";
import { useBackClose } from "@/lib/backStack";
import { getFocusableElements, trapTab } from "@/lib/focusTrap";

type FocusManagedDialogProps = Omit<React.HTMLAttributes<HTMLDivElement>, "onKeyDown"> & {
  onClose: () => void;
  /** Stays open when a widget or a notification opens another screen (closeEverything). */
  stays?: boolean;
};

/**
 * React events bubble through the component tree, not the visual one, so a touch
 * inside a sheet reaches handlers on the page that opened it — which is how
 * swiping between tafsirs also turned the Quran page behind. Sheets end that here.
 */
export const stopSheetEvent = (e: { stopPropagation: () => void }) => e.stopPropagation();
export const sheetEventProps = {
  onTouchStart: stopSheetEvent,
  onTouchMove: stopSheetEvent,
  onTouchEnd: stopSheetEvent,
  onTouchCancel: stopSheetEvent,
  onPointerDown: stopSheetEvent,
  onWheel: stopSheetEvent,
};

/** A lightweight non-portal dialog wrapper for existing overlay sheets. */
export function FocusManagedDialog({ onClose, stays, children, ...props }: FocusManagedDialogProps) {
  const dialogRef = React.useRef<HTMLDivElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  // Back and Escape close it (src/lib/backStack.ts).
  useBackClose(true, () => onCloseRef.current(), { stays });

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = getFocusableElements(dialog);
    const initialFocus = dialog.querySelector<HTMLElement>("[data-dialog-initial-focus]");
    const focusTarget = initialFocus && focusables.includes(initialFocus)
      ? initialFocus
      : focusables[0] ?? dialog;
    const inertedElements: Array<{ element: HTMLElement; wasInert: boolean }> = [];

    let current: HTMLElement | null = dialog;
    while (current?.parentElement) {
      const parentElement: HTMLElement = current.parentElement;
      for (const sibling of Array.from(parentElement.children)) {
        if (!(sibling instanceof HTMLElement) || sibling === current || sibling.contains(dialog)) continue;
        const wasInert = sibling.hasAttribute("inert") || sibling.inert;
        inertedElements.push({ element: sibling, wasInert });
        sibling.setAttribute("inert", "");
      }
      if (parentElement === document.body) break;
      current = parentElement;
    }

    const keepFocusInside = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog.contains(event.target)) focusTarget.focus();
    };

    document.addEventListener("focusin", keepFocusInside);
    focusTarget.focus();

    return () => {
      document.removeEventListener("focusin", keepFocusInside);
      for (const { element, wasInert } of inertedElements) {
        if (wasInert) element.setAttribute("inert", "");
        else element.removeAttribute("inert");
      }
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  // Escape and back close it through the back stack (src/lib/backStack.ts).
  const onKeyDown = React.useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    trapTab(event, dialogRef.current);
  }, []);

  return (
    <div
      {...props}
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      data-no-swipe
      tabIndex={-1}
      onKeyDown={onKeyDown}
      {...sheetEventProps}
    >
      {children}
    </div>
  );
}
