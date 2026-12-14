/**
 * A box for typing a number, the same on every phone.
 *
 * A `type="number"` box was a problem on phones set to Arabic: Android's web
 * view showed its value in Arabic digits (١) while the keyboard typed Western
 * ones (1), so what was typed next was lost. And a box whose page fell back to
 * 1 the moment it was emptied could never be cleared to type another number.
 *
 * This one is a plain text box with the number keypad: it always shows Western
 * digits, turns Arabic and Persian digits into them as they are typed, keeps
 * only digits (and one point with `decimal`), and may stay empty while it is
 * being typed in; when it loses focus it shows the page's value again.
 * `min`, `max` and `step` are accepted for the page's own sake and not used:
 * the page keeps the number in range, as before.
 */
import * as React from "react";
import { cleanNumberText } from "@/lib/digits";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "inputMode"> & {
  value: number | string | null | undefined;
  /** Allows one decimal point. */
  decimal?: boolean;
};

export const NumberField = React.forwardRef<HTMLInputElement, Props>(function NumberField(
  { value, decimal = false, onChange, onFocus, onBlur, min: _min, max: _max, step: _step, ...rest },
  ref,
) {
  // What is typed while the box has focus; the page's value otherwise.
  const [draft, setDraft] = React.useState<string | null>(null);
  const shown = draft ?? (value == null ? "" : cleanNumberText(String(value), decimal));
  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode={decimal ? "decimal" : "numeric"}
      autoComplete="off"
      value={shown}
      onFocus={(e) => {
        setDraft(shown);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
      onChange={(e) => {
        const clean = cleanNumberText(e.target.value, decimal);
        e.target.value = clean;
        setDraft(clean);
        onChange?.(e);
      }}
    />
  );
});
