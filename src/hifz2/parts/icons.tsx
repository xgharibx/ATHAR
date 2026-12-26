/** The section's own small signs: waiting, a knock, the word given, the fork, a question. */
import type * as React from "react";

const Sign = ({ children, size = 20 }: { children: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
type Props = { size?: number };

export const WaitSign = (p: Props) => (
  <Sign {...p}>
    <circle cx="6" cy="12" r="1.5" fill="currentColor" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    <circle cx="18" cy="12" r="1.5" fill="currentColor" />
  </Sign>
);
export const KnockSign = (p: Props) => (
  <Sign {...p}>
    <circle cx="10" cy="14" r="2.8" fill="currentColor" />
    <path d="M10 7.2a6.8 6.8 0 0 1 6.8 6.8M10 3.4A10.6 10.6 0 0 1 20.6 14" />
  </Sign>
);
export const GivenSign = (p: Props) => (
  <Sign {...p}>
    <path d="M20 12H5M11 6l-6 6 6 6" />
  </Sign>
);
export const ForkSign = (p: Props) => (
  <Sign {...p}>
    <path d="M12 21v-7M12 14c0-4-6-4-6-10M12 14c0-4 6-4 6-10" />
  </Sign>
);
/** The mushaf as one voice: strokes around a ring. */
export const RingSign = (p: Props) => (
  <Sign {...p}>
    <path d="M12 7V3M15.5 8.5l2.4-2.4M17 12h4M15.5 15.5l1.7 1.7M12 17v4M8.5 15.5l-2.4 2.4M7 12H4.5M8.5 8.5L6.8 6.8" />
  </Sign>
);
/** The sheikh's pen. */
export const PenSign = (p: Props) => (
  <Sign {...p}>
    <path d="M5 19l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18l-4 1zM14 7l3 3" />
  </Sign>
);
export const AskSign = (p: Props) => (
  <Sign {...p}>
    <path d="M9 9a3 3 0 1 1 4 2.8c-.8.4-1 .9-1 2" />
    <circle cx="12" cy="17.6" r=".7" fill="currentColor" />
  </Sign>
);
