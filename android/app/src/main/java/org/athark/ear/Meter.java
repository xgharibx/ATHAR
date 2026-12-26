package org.athark.ear;

/**
 * Is someone speaking this very moment? The listener's news are about a second old, and a voice must never speak over
 * the reciter. So the sound's level answers for now: speech stands well above the quiet of the room, whatever that
 * quiet is. The twin of src/hifz2/meter.ts.
 */
public final class Meter {
    private double floor = 1, peak;
    private long at = -1;
    /** When a voice was last heard (ms), or -1. */
    private long voiceAt = -1;

    /** The level now, 0 to 1. */
    public void add(double level, long clock) {
        final double s = at < 0 ? 0 : Math.min(1, (clock - at) / 1000.0);
        at = clock;
        // The room's quiet is found at once and forgotten slowly; the voice's height fades within some seconds.
        floor = level < floor ? level : floor + (level - floor) * 0.05 * s;
        peak = level > peak ? level : peak + (level - peak) * 0.08 * s;
        final double height = peak - floor;
        if (height > 0.02 && level > floor + 0.25 * height) voiceAt = clock;
    }

    /** Has there been a voice at all? */
    public boolean heard() {
        return voiceAt >= 0;
    }

    /** How long there has been no voice (ms). */
    public long quietFor(long clock) {
        return voiceAt < 0 ? Long.MAX_VALUE : clock - voiceAt;
    }
}
