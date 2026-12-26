/**
 * «مشكاة» — the section's signature shapes (docs/QURAN_V2_DESIGN.md): the niche
 * (a pointed arch, the mihrab's profile), and the rosette of the Madina mushaf's
 * border.
 */
import * as React from "react";

/** The pointed arch, in a 100 × 140 box: straight sides, an ogee-like point. */
export const ARCH_PATH = "M0 140V60C0 30 20 12 50 0c30 12 50 30 50 60v80z";
const ARCH_INNER = "M5 136V61C5 34 23 17 50 6c27 11 45 28 45 55v75z";

/** A niche: content inside a pointed arch, with a gold hairline. */
export function Niche({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`q2-niche ${className}`} style={style}>
      <div className="q2-niche-fill" aria-hidden="true" />
      <div className="q2-niche-lattice" aria-hidden="true" />
      <svg className="q2-niche-line" viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true">
        <path d={ARCH_PATH} vectorEffect="non-scaling-stroke" />
        <path d={ARCH_INNER} vectorEffect="non-scaling-stroke" className="is-inner" />
      </svg>
      <div className="q2-niche-body">{children}</div>
    </div>
  );
}

/**
 * A small flower of eight rounded petals, the rosette of the Madina mushaf's
 * border, as an ornament or a medallion.
 */
export function Rosette({ size = 14, className = "", filled = true }: { size?: number; className?: string; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <g fill={filled ? "currentColor" : "none"} stroke={filled ? "none" : "currentColor"} strokeWidth="1">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
          <ellipse key={r} cx="12" cy="6.4" rx="2.6" ry="4.9" transform={`rotate(${r} 12 12)`} opacity={r % 90 === 0 ? 1 : 0.62} />
        ))}
      </g>
      <circle cx="12" cy="12" r="2.4" fill={filled ? "var(--q2-card, #fff)" : "currentColor"} />
    </svg>
  );
}
