import * as React from "react";
import { cn } from "@/lib/utils";
import { DateField, TimeField } from "@/components/ui/Pickers";
import { NumberField } from "@/components/ui/NumberField";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, ...props }, ref) => {
  // Dates and times open the app's own sheet instead of the system dialog.
  if (props.type === "date" || props.type === "time") {
    const field = cn(
      "form-field-readable w-full rounded-2xl border border-(--stroke) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition",
      className,
    );
    const onChange = props.onChange as unknown as ((e: { target: { value: string } }) => void) | undefined;
    return props.type === "date" ? (
      <DateField
        value={String(props.value ?? "")}
        onChange={onChange}
        min={props.min as string | undefined}
        max={props.max as string | undefined}
        className={field}
        disabled={props.disabled}
        aria-label={props["aria-label"]}
      />
    ) : (
      <TimeField
        value={String(props.value ?? "")}
        onChange={onChange}
        className={field}
        disabled={props.disabled}
        aria-label={props["aria-label"]}
      />
    );
  }
  // Numbers: Western digits on every phone, Arabic digits typed are turned into them.
  if (props.type === "number") {
    const { type: _type, value, ...rest } = props;
    return (
      <NumberField
        ref={ref}
        {...rest}
        value={value as string | number | undefined}
        className={cn(
          "form-field-readable w-full rounded-2xl border border-(--stroke) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition",
          className,
        )}
      />
    );
  }
  return (
    <input
      ref={ref}
      className={cn(
        "form-field-readable w-full rounded-2xl border border-(--stroke) px-4 py-3 text-sm outline-hidden focus:border-accent-40 transition",
        className
      )}
      {...props}
    />
  );
});
Input.displayName = "Input";
