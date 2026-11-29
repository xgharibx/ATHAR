package com.athar.adhkar;

import com.getcapacitor.PluginCall;

/**
 * Reading numbers sent from the page.
 *
 * Capacitor's PluginCall.getLong returns the value only when it arrived as a
 * Long, but a number from JavaScript arrives as an Integer whenever it fits
 * (a time in milliseconds, up to ~24 days, always does), or as a Double. So
 * getLong silently returned its default for every real value: the Quran
 * player started every word, ayah and resume from 0:00, and a jump while
 * playing went back to the start.
 */
final class PluginArgs {

    private PluginArgs() {}

    /** A whole number sent from the page, whatever number type it arrived as. */
    static long getLong(PluginCall call, String name, long fallback) {
        Object value = call.getData().opt(name);
        if (value instanceof Number) {
            double number = ((Number) value).doubleValue();
            if (!Double.isNaN(number) && !Double.isInfinite(number)) return ((Number) value).longValue();
        }
        return fallback;
    }
}
