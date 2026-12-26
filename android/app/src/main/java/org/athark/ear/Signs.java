package org.athark.ear;

/**
 * What says something without words: the knock on wood, and drops of water. One drop: I hear you. Two: I have found
 * where you are. Three: it is done. Falling drops: I have stopped. The same sounds as the page's own
 * (src/hifz2/voice.ts, lesson/tones.ts), made here because the page is asleep.
 */
public final class Signs {
    private Signs() {}

    public static final int RATE = 44_100;
    /** In a pocket they come through cloth, or over the street: a little louder than on the page. */
    private static final double LOUDER = 1.7;

    private static short[] empty(double seconds) {
        return new short[(int) (seconds * RATE)];
    }

    /** A tone whose height goes from {@code hz} to {@code to} within {@code slide} seconds, rises to {@code loud} within {@code rise} and is gone after {@code lasts}. */
    private static void tone(short[] out, double at, double hz, double to, double slide, double loud, double rise, double lasts) {
        double phase = 0;
        for (int i = (int) (at * RATE), k = 0; i < out.length && k < (lasts + 0.02) * RATE; i++, k++) {
            final double t = k / (double) RATE;
            phase += 2 * Math.PI * (t < slide ? hz * Math.pow(to / hz, t / slide) : to) / RATE;
            final double g = t < rise ? 0.0001 * Math.pow(loud / 0.0001, t / rise) : t < lasts ? loud * Math.pow(0.0001 / loud, (t - rise) / (lasts - rise)) : 0;
            final double v = out[i] / 32767.0 + Math.sin(phase) * g * LOUDER;
            out[i] = (short) Math.round(32767 * Math.max(-1, Math.min(1, v)));
        }
    }

    /** One soft knock, like a knuckle on wood; or two. */
    public static short[] knock(boolean twice) {
        final short[] out = empty(twice ? 0.32 : 0.14);
        for (double at = 0; at < (twice ? 0.2 : 0.1); at += 0.18) {
            tone(out, at, 392 * 1.35, 392, 0.03, 0.22, 0.004, 0.09);
            tone(out, at, 784 * 1.35, 784, 0.03, 0.08, 0.004, 0.05);
        }
        return out;
    }

    /** Drops one after the other: when (s), how high (Hz), how loud. */
    private static short[] drops(double[]... list) {
        final short[] out = empty(list[list.length - 1][0] + 0.16);
        for (double[] d : list) tone(out, d[0], d[1], d[1] * 1.9, 0.055, d[2], 0.006, 0.12);
        return out;
    }
    public static short[] hears() {
        return drops(new double[] {0, 620, 0.2});
    }
    public static short[] found() {
        return drops(new double[] {0, 560, 0.13}, new double[] {0.11, 760, 0.15});
    }
    public static short[] done() {
        return drops(new double[] {0, 480, 0.14}, new double[] {0.14, 640, 0.15}, new double[] {0.28, 860, 0.17});
    }
    public static short[] stops() {
        return drops(new double[] {0, 640, 0.16}, new double[] {0.15, 440, 0.15});
    }
}
