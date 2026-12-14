/**
 * A section that opens and closes in place, the same everywhere: it grows to
 * its content's height with the app's spring and shrinks back when closed
 * (CSS `.expand`, globals.css), instead of appearing and vanishing at once.
 * While closed its content is not drawn (as the sections did before), and
 * while it closes it cannot be reached by tab or a screen reader.
 */
import * as React from "react";
import { usePresence } from "@/hooks/usePresence";
import { DUR_CLOSE } from "@/lib/motion";

export function Expand(props: { open: boolean; id?: string; className?: string; children: React.ReactNode }) {
  const { mounted } = usePresence(props.open, DUR_CLOSE);
  return (
    <div id={props.id} className="expand" data-open={props.open || undefined} inert={!props.open}>
      {/* The padding and spacing live inside, so a closed section is truly 0 high. */}
      <div className="expand-inner">{mounted ? <div className={props.className}>{props.children}</div> : null}</div>
    </div>
  );
}
