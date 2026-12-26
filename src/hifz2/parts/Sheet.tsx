/** The Quran section's sheet, on solid ground and alone on the screen: the app's bars step aside while it is open, or they would cover its buttons. */
import type * as React from "react";
import { useOnBody } from "@/hooks/useOnBody";
import { Q2Sheet } from "@/quran2/components/ui";

export function Sheet({ children, ...rest }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  useOnBody("sheet", rest.open && "open");
  return (
    <Q2Sheet {...rest}>
      <div className="hz-sheeted">{children}</div>
    </Q2Sheet>
  );
}
