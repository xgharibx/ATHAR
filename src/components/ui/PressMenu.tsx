/**
 * The menu a long press opens, in the manner of iOS: the page blurs, a preview
 * of what was pressed lifts up, and its actions are listed under it. Tap
 * outside, back or Escape closes it, folding it away; the first action takes
 * the focus.
 */
import * as React from "react";
import { createPortal } from "react-dom";
import "@/styles/pressMenu.css";
import { useBackClose } from "@/lib/backStack";
import { usePresence } from "@/hooks/usePresence";
import { DUR_QUICK } from "@/lib/motion";

export type PressMenuAction = {
  key: string;
  label: string;
  icon?: React.ReactNode;
  tone?: "danger";
  onClick: () => void;
};

export function PressMenu(props: { open: boolean; onClose: () => void; label: string; preview: React.ReactNode; actions: PressMenuAction[] }) {
  const firstRef = React.useRef<HTMLButtonElement>(null);
  const { open, onClose } = props;
  useBackClose(open, onClose);
  // Still drawn while it folds away.
  const { mounted, leaving } = usePresence(open, DUR_QUICK);
  React.useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    firstRef.current?.focus({ preventScroll: true });
    return () => back?.focus?.({ preventScroll: true });
  }, [open]);
  if (!mounted) return null;
  return createPortal(
    <div className="press-menu" dir="rtl" role="presentation" data-leaving={leaving || undefined} onClick={onClose} onContextMenu={(e) => e.preventDefault()}>
      <div className="press-menu-stack" onClick={(e) => e.stopPropagation()}>
        <div className="press-menu-preview">{props.preview}</div>
        <div className="press-menu-list" role="menu" aria-label={props.label}>
          {props.actions.map((action, i) => (
            <button
              key={action.key}
              ref={i === 0 ? firstRef : undefined}
              type="button"
              role="menuitem"
              className={`press-menu-item${action.tone === "danger" ? " is-danger" : ""}`}
              onClick={() => {
                onClose();
                action.onClick();
              }}
            >
              <span>{action.label}</span>
              {action.icon}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
