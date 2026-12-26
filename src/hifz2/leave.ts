import { pageBack } from "@/lib/appHistory";

/**
 * To the screen before this one, from a page whose own back leaves it (usePageMode). The browser's
 * back button has gone a step already when the page is asked, and is sent on again at once
 * (appHistory.ts): the step is taken after that, or it would be two.
 */
export const leavePage = (): void => queueMicrotask(() => void pageBack());
