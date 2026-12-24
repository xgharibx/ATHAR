package com.athar.adhkar;

import android.content.Context;
import android.widget.RemoteViews;

import androidx.core.content.ContextCompat;

/**
 * Text-ink helper for the theme-authoritative widget system.
 *
 * COSMIC and EMERALD are dark backgrounds, so their text uses the light
 * @color/widget_text_* / widget_row_* tokens. The opt-in LIGHT theme has a
 * bright background and needs dark ink (widget_l_*). The chosen theme is
 * independent of the system light/dark mode, so the ink can't come from a
 * -night resource qualifier; it is applied here, at render time.
 *
 * It is set in EVERY theme, never only in LIGHT. A launcher applies an update
 * onto the views it already shows, so a colour an update leaves out does not go
 * back to the one in the layout: it stays as the last update set it. That is how
 * a widget taken from LIGHT back to a dark theme kept dark words on a dark sky.
 */
final class WidgetInk {
    private WidgetInk() {}

    /** Set the ink of the given text views, grouped by role. Any array may be
     *  null. In the dark themes a role is the colour the view already has in its
     *  layout; a view whose layout says another colour goes through set(). */
    static void apply(Context ctx, RemoteViews v, int theme,
                      int[] primary, int[] secondary, int[] accent) {
        set(ctx, v, theme, R.color.widget_text_primary,   R.color.widget_l_text_primary,   primary);
        set(ctx, v, theme, R.color.widget_text_secondary, R.color.widget_l_text_secondary, secondary);
        set(ctx, v, theme, R.color.widget_text_accent,    R.color.widget_l_text_accent,    accent);
    }

    /** Extra accent roles (blue / dusk) some widgets use, by the same rule. */
    static void applyAccents(Context ctx, RemoteViews v, int theme,
                             int[] accentBlue, int[] accentDusk) {
        set(ctx, v, theme, R.color.widget_accent_blue, R.color.widget_l_accent_blue, accentBlue);
        set(ctx, v, theme, R.color.widget_accent_dusk, R.color.widget_l_accent_dusk, accentDusk);
    }

    /** One colour for the dark themes and one for LIGHT, on every view given. */
    static void set(Context ctx, RemoteViews v, int theme, int darkRes, int lightRes, int... ids) {
        if (ids == null || ids.length == 0) return;
        int c = pick(ctx, theme, darkRes, lightRes);
        for (int id : ids) v.setTextColor(id, c);
    }

    /** Resolve a color that differs between the dark themes and LIGHT — for
     *  the row-state / dot colors that providers set programmatically. */
    static int pick(Context ctx, int theme, int darkRes, int lightRes) {
        return ContextCompat.getColor(ctx, theme == WidgetCanvas.THEME_LIGHT ? lightRes : darkRes);
    }
}
