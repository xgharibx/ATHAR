/** The head of a full page: the way back, its name, and something beside it. */
import type * as React from "react";
import { ArrowRight } from "lucide-react";
import { goBack } from "@/lib/backStack";

export function Top({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="hz-top">
      <button type="button" className="hz-icon" aria-label="رجوع" onClick={goBack}><ArrowRight size={20} aria-hidden="true" /></button>
      <h1>{title}</h1>
      {children}
    </header>
  );
}
