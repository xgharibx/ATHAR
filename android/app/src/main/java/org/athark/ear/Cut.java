package org.athark.ear;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * A reciter's words, begun and ended where his voice begins and ends. The recording is timed word by word, but the
 * times are not exact, and a word after a silence is given that silence too. So the sound itself is looked at. The twin
 * of src/hifz2/lesson/cut.ts.
 */
public final class Cut {
    private static final double STEP = 0.01;
    /** How loud the words are brought (decibels, on the whole), and how loud their loudest moment may become. */
    private static final double LEVEL = -17, TOP = 0.95;
    /** A letter begins softly, and a voice dies away: so much is left around it (seconds). */
    private static final double BEFORE = 0.05, AFTER = 0.12;
    /** A silence longer than this inside a phrase is made this long; and one as long as this he left on purpose (seconds). */
    private static final double BREATH = 0.45, HIS_SILENCE = 0.8;
    /** Between two sounds of one word there may be so little voice, for so long (hundredths). */
    private static final int DIP = 8;

    /** How loud each hundredth of a second is (decibels), and from where on it is a voice. */
    public final float[] db;
    public final double voice;
    private final double peak;

    public Cut(float[] sound, int rate) {
        final int w = (int) Math.round(rate * STEP);
        db = new float[sound.length / w];
        for (int i = 0; i < db.length; i++) {
            double e = 0;
            for (int k = 0; k < w; k++) e += (double) sound[i * w + k] * sound[i * w + k];
            db[i] = (float) (10 * Math.log10(e / w + 1e-10));
        }
        final float[] sorted = db.clone();
        Arrays.sort(sorted);
        voice = Math.max(at(sorted, 0.92) - 26, Math.min(at(sorted, 0.05) + 9, at(sorted, 0.92) - 12));
        double most = 0;
        for (float v : sound) most = Math.max(most, Math.abs(v));
        peak = most;
    }

    /** For the tests: loudness as it is given. */
    Cut(float[] db, double voice) {
        this.db = db;
        this.voice = voice;
        peak = 0;
    }

    private static double at(float[] sorted, double p) {
        return sorted.length == 0 ? -100 : sorted[(int) Math.floor(p * (sorted.length - 1))];
    }

    /** By how much the sound is multiplied, so that every reciter and every ayah is about as loud. */
    public double gain() {
        double sum = 0;
        int n = 0;
        for (float v : db) {
            if (v < voice) continue;
            sum += Math.pow(10, v / 10);
            n++;
        }
        final double mean = 10 * Math.log10(sum / Math.max(1, n) + 1e-10);
        return Math.min(2.5, Math.min(TOP / Math.max(peak, 0.01), Math.max(0.5, Math.pow(10, (LEVEL - mean) / 20))));
    }

    /** The first silence of at least {@code least} hundredths in [a, b), or null. */
    private int[] silence(int a, int b, double least) {
        for (int i = a; i < b; i++) {
            if (db[i] >= voice) continue;
            int j = i;
            while (j < b && db[j] < voice) j++;
            if (j - i >= least) return new int[] {i, j};
            i = j;
        }
        return null;
    }
    private int frame(double t) {
        return Math.min(db.length, Math.max(0, (int) Math.round(t / STEP)));
    }
    private boolean voiceIn(int a, int b) {
        for (int i = a; i < b; i++) if (db[i] >= voice) return true;
        return false;
    }

    /**
     * What is said between these moments (seconds), without the silences before, after and within, as stretches to be
     * played one after the other. {@code first} is when its first word ends, and {@code last} when its last one begins.
     * {@code most}: the timing may end a word before the voice does; it is followed to its end, up to there. Null when
     * there is no voice in it.
     */
    public List<double[]> of(double from, double to, double first, double last, double most) {
        final double lasts = HIS_SILENCE / STEP;
        final int begins = frame(from);
        int a = begins, b = frame(to);
        for (int i = b, dip = 0; i < frame(most) && dip < DIP; i++) {
            if (db[i] < voice) dip++;
            else {
                b = i + 1;
                dip = 0;
            }
        }
        // The voice that comes after his last silence before the first word…
        for (int[] x = silence(a, frame(first), lasts); x != null && voiceIn(x[1], b); x = silence(a, frame(first), lasts)) a = x[1];
        while (a < b && db[a] < voice) a++;
        if (a >= b) return null;
        // …up to the first one in the last.
        int word = Math.max(a, frame(last));
        while (word < b && db[word] < voice) word++;
        final int[] end = silence(word, b, lasts);
        if (end != null) b = end[0];
        while (b > a + 1 && db[b - 1] < voice) b--;
        final List<double[]> out = new ArrayList<>();
        // Words that begin in the middle of his flow begin there; after a silence, a moment before his voice.
        double start = a - begins > 4 ? Math.max(begins * STEP, a * STEP - BEFORE) : begins * STEP;
        final double gap = (BREATH + BEFORE + AFTER) / STEP;
        for (int[] x = silence(a, b, gap); x != null; x = silence(x[1], b, gap)) {
            out.add(new double[] {start, x[0] * STEP + AFTER});
            start = x[1] * STEP - (BREATH - AFTER);
        }
        out.add(new double[] {start, Math.min(db.length * STEP, b * STEP + AFTER)});
        return out;
    }
}
