/**
 * A section's own colour as the colour of words. On the classic's light and paper
 * themes a bright orange or green can hardly be read, so there it is mixed with
 * the theme's ink (--ink-share, livingSky.css). Everywhere else it is unchanged.
 */
export const ink = (color: string) => `color-mix(in srgb, ${color} var(--ink-share, 100%), var(--fg))`;
