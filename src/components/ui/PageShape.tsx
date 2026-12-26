/**
 * The shape of what is coming, while it is fetched: the rows of a list, the
 * lines of a text, or the cards of a page. What comes then takes its place, and
 * nothing jumps. It is only drawn if that takes a moment: from the phone itself
 * it is there before anybody would see a shape. (Styles: shape.css.)
 */
type Of = "rows" | "text" | "cards";
const HOW_MANY: Record<Of, number> = { rows: 9, text: 9, cards: 4 };

export function PageShape({ of = "rows", count = HOW_MANY[of], card = "glass-strong", label = "جارٍ التحميل…", className }: {
  of?: Of;
  count?: number;
  /** The class of the cards that come: the shape stands on the same ground. */
  card?: string;
  /** Said to who cannot see it. */
  label?: string;
  className?: string;
}) {
  return (
    <div className={`shape is-${of}${className ? ` ${className}` : ""}`} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={of === "text" ? "shape-line" : `shape-part ${card}`} aria-hidden="true">
          {of === "text" ? null : <span><i /><i /><i /></span>}
        </div>
      ))}
    </div>
  );
}
