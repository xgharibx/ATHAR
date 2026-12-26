package org.athark.ear;

/** The strict half: once the follower says where a word is, each of its sounds is asked for on its own. */
public final class Judge {
    /** One sound of a word: how surely it was heard, and what was heard most in its place. */
    public static final class Heard {
        public int sound, other, at;
        public float sure, otherSure;
    }

    /**
     * A sound that is held is reported again and again with a silence between; it is still one sound. The lab's first
     * judge did not know that.
     */
    public boolean held = true;
    private double[] p = new double[0], q = new double[0];
    private byte[] back = new byte[0];

    /** What was heard there, sound by sound, just as it came. */
    public static byte[] said(float[] lp, int a, int b) {
        final int C = Sounds.CLASSES;
        byte[] o = new byte[Math.max(0, b - a)];
        int n = 0;
        for (int t = a; t < b; t++) {
            int c = 0;
            for (int k = 1; k < C; k++)
                if (lp[t * C + k] > lp[t * C + c]) c = k;
            if (c != 0 && (n == 0 || o[n - 1] != c)) o[n++] = (byte) c;
        }
        return java.util.Arrays.copyOf(o, n);
    }

    /** Lay a word's sounds over frames [a, b) of {@code lp}, and say how each one fared. Null when there is nothing to lay. */
    public Heard[] sounds(float[] lp, byte[] s, int from, int n, int a, int b) {
        final int T = b - a, C = Sounds.CLASSES, S = 2 * n + 1;
        if (T < 1 || n < 1) return null;
        if (p.length < S) {
            p = new double[S];
            q = new double[S];
        }
        if (back.length < T * S) back = new byte[T * S];
        final double none = -1e9;
        for (int i = 0; i < S; i++) p[i] = none;
        p[0] = Math.max(lp[a * C], -9f);
        p[1] = Math.max(lp[a * C + s[from]], -9f);
        for (int t = 1; t < T; t++) {
            final int row = (a + t) * C;
            for (int i = 0; i < S; i++) {
                double x = p[i];
                int k = 0;
                if (i > 0 && p[i - 1] > x) {
                    x = p[i - 1];
                    k = 1;
                }
                if (i > 1 && (i & 1) == 1 && p[i - 2] > x) {
                    x = p[i - 2];
                    k = 2;
                }
                if (held && (i & 1) == 1 && p[i + 1] > x) {
                    x = p[i + 1];
                    k = 3;
                }
                q[i] = x <= none / 2 ? none : x + Math.max((i & 1) == 1 ? lp[row + s[from + (i - 1) / 2]] : lp[row], -9f);
                back[t * S + i] = (byte) k;
            }
            double[] z = p;
            p = q;
            q = z;
        }
        int i = p[S - 1] >= p[S - 2] ? S - 1 : S - 2;
        int[] first = new int[n], last = new int[n];
        for (int k = 0; k < n; k++) first[k] = last[k] = -1;
        for (int t = T - 1; t >= 0; t--) {
            if ((i & 1) == 1) {
                int k = (i - 1) / 2;
                if (last[k] < 0) last[k] = t;
                first[k] = t;
            }
            if (t > 0) {
                final int k = back[t * S + i];
                i = k == 3 ? i + 1 : i - k;
            }
            if (i < 0) i = 0;
        }
        Heard[] out = new Heard[n];
        for (int k = 0; k < n; k++) {
            Heard h = out[k] = new Heard();
            h.sound = s[from + k];
            if (first[k] < 0) {
                h.sure = -9;
                h.at = -1;
                continue;
            }
            float best = -99;
            int at = first[k];
            for (int t = first[k]; t <= last[k]; t++) {
                float v = lp[(a + t) * C + h.sound];
                if (v > best) {
                    best = v;
                    at = t;
                }
            }
            float o = -99;
            int oc = 0;
            int left = k > 0 ? s[from + k - 1] : -1, right = k + 1 < n ? s[from + k + 1] : -1;
            for (int t = Math.max(0, first[k] - 1); t <= Math.min(T - 1, last[k] + 1); t++) for (int c = 1; c < C; c++) if (c !=
                    h.sound && c != left && c != right && lp[(a + t) * C + c] > o) {
                o = lp[(a + t) * C + c];
                oc = c;
            }
            h.sure = best;
            h.other = oc;
            h.otherSure = o;
            h.at = a + at;
        }
        return out;
    }

    // As in the lab: two rules. Kept to compare the two ears; the listener uses Evidence.
    private static final boolean[][] MEMORY = new boolean[Sounds.CLASSES][Sounds.CLASSES];
    static {
        for (String p : new String[] { "يت", "تي", "ين", "ني", "تن", "نت", "ءي", "يء", "ءت", "تء", "ءن", "نء", "وف", "فو" })
            MEMORY[Sounds.of(p.substring(0, 1))][Sounds.of(p.substring(1))] = true;
    }

    /** Most of the letters do not fit: another word was said. */
    static boolean anotherWord(Heard[] h) {
        int n = 0, bad = 0;
        for (Heard x : h) if (Sounds.letter(x.sound)) {
            n++;
            if (x.sure < -5 && x.otherSure - x.sure > 4) bad++;
        }
        return n >= 2 && bad >= 0.67 * n;
    }

    /** One letter or vowel that memory swaps: ي for ت, و for ف, one vowel for another. */
    static boolean slip(Heard[] h) {
        for (int i = 0; i < h.length; i++) {
            Heard x = h[i];
            if (x.sure >= -6 || x.otherSure - x.sure <= 5) continue;
            if (Sounds.kind(x.sound) == Sounds.LETTER && i < 4 && MEMORY[x.sound][x.other])
                return true;
            if (Sounds.kind(x.sound) == Sounds.VOWEL && i < h.length - 1 && x.other > 0 && Sounds.kind(x.other) == Sounds.VOWEL)
                return true;
        }
        return false;
    }
}
