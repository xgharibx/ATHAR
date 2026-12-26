package org.athark.ear;

/**
 * What the model sees: 80 bands of loudness, 100 times a second, exactly as it was trained (Whisper's features at 16
 * kHz: a 400-sample Hann window every 160 samples, Slaney bands, log10). Each moment is computed once and kept.
 */
final class Mel {
    static final int BANDS = 80, SIZE = 400, HOP = 160, HALF = SIZE / 2, BINS = HALF + 1;
    private static final double[] WINDOW = new double[SIZE], COS = new double[SIZE], SIN = new double[SIZE];
    private static final int[] FROM = new int[BANDS], COUNT = new int[BANDS];
    private static final float[][] WEIGHT = new float[BANDS][];
    private static final int[] RADIX = { 4, 2, 5, 5 };

    static {
        for (int i = 0; i < SIZE; i++) {
            double a = 2 * Math.PI * i / SIZE;
            WINDOW[i] = 0.5 - 0.5 * Math.cos(a);
            COS[i] = Math.cos(a);
            SIN[i] = -Math.sin(a);
        }
        double[] f = new double[BANDS + 2];
        final double top = 45.245640471924965, step = 200.0 / 3, bend = 1000 / step, log = Math.log(6.4) / 27;
        for (int i = 0; i < f.length; i++) {
            double m = top * i / (BANDS + 1);
            f[i] = m >= bend ? 1000 * Math.exp(log * (m - bend)) : step * m;
        }
        for (int b = 0; b < BANDS; b++) {
            float[] w = new float[BINS];
            int lo = BINS, hi = -1;
            for (int k = 0; k < BINS; k++) {
                double hz = k * 16000.0 / SIZE, v =
                        Math.max(0, Math.min((hz - f[b]) / (f[b + 1] - f[b]), (f[b + 2] - hz) / (f[b + 2] - f[b + 1]))) * 2 / (f[b
                                + 2] - f[b]);
                w[k] = (float) v;
                if (v > 0) {
                    lo = Math.min(lo, k);
                    hi = k;
                }
            }
            FROM[b] = lo;
            COUNT[b] = Math.max(0, hi - lo + 1);
            WEIGHT[b] = new float[COUNT[b]];
            if (COUNT[b] > 0) System.arraycopy(w, lo, WEIGHT[b], 0, COUNT[b]);
        }
    }

    private double[] re = new double[HALF], im = new double[HALF], re2 = new double[HALF], im2 = new double[HALF];
    private final float[] power = new float[BINS];

    /** One moment: 400 samples to 80 numbers, written to {@code out[at..]}. */
    void moment(float[] x, float[] out, int at) {
        for (int i = 0; i < HALF; i++) {
            re[i] = x[2 * i] * WINDOW[2 * i];
            im[i] = x[2 * i + 1] * WINDOW[2 * i + 1];
        }
        fft();
        for (int k = 0; k <= HALF; k++) {
            int a = k % HALF, b = (HALF - k) % HALF;
            double er = (re[a] + re[b]) / 2, ei = (im[a] - im[b]) / 2, or = (im[a] + im[b]) / 2, oi = (re[b] - re[a]) / 2;
            double c = k < SIZE ? COS[k] : 1, s = SIN[k], r = er + or * c - oi * s, i = ei + or * s + oi * c;
            power[k] = (float) (r * r + i * i);
        }
        for (int b = 0; b < BANDS; b++) {
            double sum = 0;
            final float[] w = WEIGHT[b];
            final int f = FROM[b];
            for (int k = 0; k < w.length; k++) sum += w[k] * power[f + k];
            out[at + b] = (float) Math.log10(Math.max(sum, 1e-10));
        }
    }

    /** 200 complex points, by fours, twos and fives (Stockham: no reordering at the end). */
    private void fft() {
        int n = HALF, s = 1;
        for (int r : RADIX) {
            final int m = n / r, turn = SIZE / r, whole = SIZE / n;
            for (int p = 0; p < m; p++) for (int j = 0; j < r; j++) {
                final int tw = p * j * whole % SIZE;
                final double tc = COS[tw], ts = SIN[tw];
                for (int q = 0; q < s; q++) {
                    double sr = 0, si = 0;
                    for (int k = 0; k < r; k++) {
                        final int a = j * k * turn % SIZE, z = q + s * (p + k * m);
                        final double c = COS[a], d = SIN[a];
                        sr += re[z] * c - im[z] * d;
                        si += re[z] * d + im[z] * c;
                    }
                    final int z = q + s * (r * p + j);
                    re2[z] = sr * tc - si * ts;
                    im2[z] = sr * ts + si * tc;
                }
            }
            double[] t = re;
            re = re2;
            re2 = t;
            t = im;
            im = im2;
            im2 = t;
            n = m;
            s *= r;
        }
    }
}
