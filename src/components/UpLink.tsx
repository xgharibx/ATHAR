import * as React from "react";
import { NavLink, type NavLinkProps } from "react-router-dom";
import { upTo } from "@/lib/appHistory";

/** A plain click or tap: not one that asks the browser for a new tab. */
// eslint-disable-next-line react-refresh/only-export-components
export function plainClick(e: React.MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/**
 * A link to a screen that may already lie beneath this one (the home, the
 * settings, a section's first page): it goes back to it instead of opening it
 * once more on top, where back would return to the page just left.
 */
export function UpLink({ to, onClick, ...rest }: Omit<NavLinkProps, "to"> & { to: string }) {
  return (
    <NavLink
      {...rest}
      to={to}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || !plainClick(e)) return;
        e.preventDefault();
        upTo(to);
      }}
    />
  );
}
