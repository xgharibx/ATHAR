/**
 * One of a few choices, as an iOS segmented control: the options share one
 * track and a raised thumb slides to the chosen one. A radio group for
 * screen readers; the arrow keys move between options.
 */
import * as React from "react";
import "@/styles/segmented.css";

export function SegmentedControl<T extends string | number>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: React.ReactNode }>;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "md";
}) {
  const index = Math.max(0, props.options.findIndex((o) => o.value === props.value));
  const count = props.options.length;
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step = e.key === "ArrowRight" ? (rtl ? -1 : 1) : e.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + count) % count;
    props.onChange(props.options[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div
      className={["seg", props.size === "sm" ? "seg-sm" : "", props.className ?? ""].join(" ")}
      role="radiogroup"
      aria-label={props.label}
      aria-disabled={props.disabled || undefined}
      style={{ "--seg-n": count, "--seg-i": index } as React.CSSProperties}
      onKeyDown={onKey}
    >
      <span className="seg-thumb" aria-hidden="true" />
      {props.options.map((option, i) => (
        <button
          key={String(option.value)}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === index}
          tabIndex={i === index ? 0 : -1}
          disabled={props.disabled}
          onClick={() => props.onChange(option.value)}
          className={i === index ? "is-active" : undefined}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
