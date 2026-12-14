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
import { hasNativeUI, nativeChoose, nativePlatform } from "@/lib/nativeUI";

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
  // On Android, the phone's own bottom sheet lists the actions. The iPhone keeps
  // this menu: it is drawn as the iPhone's own, which a web page cannot open.
  const [nativeFailed, setNativeFailed] = React.useState(false);
  const useNative = !nativeFailed && nativePlatform() === "android" && hasNativeUI();
  const latest = React.useRef(props);
  React.useEffect(() => {
    latest.current = props;
  });
  React.useEffect(() => {
    if (!open || !useNative) return;
    let alive = true;
    const { label, actions } = latest.current;
    void nativeChoose({ title: label, actions: actions.map((a) => ({ label: a.label, destructive: a.tone === "danger" })) }).then((index) => {
      if (!alive) return;
      if (index === undefined) return setNativeFailed(true);
      latest.current.onClose();
      if (index !== null) actions[index]?.onClick();
    });
    return () => {
      alive = false;
    };
  }, [open, useNative]);
  // Still drawn while it folds away.
  const { mounted, leaving } = usePresence(open, DUR_QUICK);
  React.useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    firstRef.current?.focus({ preventScroll: true });
    return () => back?.focus?.({ preventScroll: true });
  }, [open]);
  if (!mounted || useNative) return null;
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
