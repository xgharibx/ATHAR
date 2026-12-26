/** A slider that runs from right to left, as Arabic does. `onDone`: the finger has left it. */
import { Slider } from "@/components/ui/Slider";

export function Range({ label, value, min, max, step = 1, onChange, onDone, say }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onDone?: (v: number) => void; say: (v: number) => string }) {
  return <Slider dir="rtl" className="hz-range" value={[value]} min={min} max={max} step={step} onValueChange={(v) => v[0] !== undefined && onChange(v[0])} onValueCommit={(v) => v[0] !== undefined && onDone?.(v[0])} aria-label={`${label}: ${say(value)}`} />;
}
