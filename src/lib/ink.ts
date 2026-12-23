/**
 * A section's own colour as the colour of words. On the classic's light and paper
 * themes a bright orange or green can hardly be read, so there it is mixed with
 * the theme's ink (--ink-share, livingSky.css). Everywhere else it is unchanged.
 */
export const ink = (color: string) => `color-mix(in srgb, ${color} var(--ink-share, 100%), var(--fg))`;

/**
 * The same for the colours the classic design keeps as they are: only on the clear cards of «أفق» are they
 * mixed with the ink (--clear-ink, ufuq.css), for there the garden is behind them.
 */
export const clearInk = (color: string) => `color-mix(in srgb, ${color} var(--clear-ink, 100%), var(--fg))`;
/** A section's own colour behind white words: on the clear cards deep enough for them (--clear-fill). Elsewhere unchanged. */
export const clearFill = (color: string) => `color-mix(in srgb, ${color} var(--clear-fill, 100%), #0b1424)`;
