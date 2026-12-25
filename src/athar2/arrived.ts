/** An answer that came when nobody was looking at its talk: the app hears of it by this name (components/companion/AnswerArrived.tsx). */
export const ANSWERED = "athar:answered";
export type Answered = { id: string; title: string; /** Whole, or cut on the way. */ whole: boolean };
/** Where a talk is read. */
export const talkAt = (id: string): string => `/ask?talk=${encodeURIComponent(id)}`;
/** What its history entry says: the page before the first question stands right under it, so that back leads there. */
export const UNDER = { under: true } as const;
