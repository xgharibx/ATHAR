/** What a sheikh has marked so far, by word. */
import { RIGHT, type Says, type SheikhMark } from "./post";

export type Marks = Map<number, { says: Says; note: string }>;

/** The marks as they are sent and kept. */
export const marksOf = (marks: Marks): SheikhMark[] => [...marks].sort((a, b) => a[0] - b[0]).map(([word, m]) => ({ word, says: m.says, ...(m.note.trim() && m.says !== RIGHT ? { note: m.note.trim() } : {}) }));
