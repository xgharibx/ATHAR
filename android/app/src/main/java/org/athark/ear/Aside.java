package org.athark.ear;

import java.util.Arrays;

/**
 * What people say around their recitation: the isti'adha, the basmala, and «صدق الله العظيم». None of it tells where
 * they are, and each has a near twin inside the Quran («أعوذ بالله أن أكون من الجاهلين»), so it is set aside before the
 * place is looked for. The words come from the Quran's own file, never typed here.
 */
final class Aside {
    private static final int BOTH = 0, SEEK = 1, NAME = 2, END = 3;
    /** The share of each phrase's sounds that may be heard otherwise. The nearest ayah to the last two is at 0.35 and 0.33. */
    private static final double[] NEAR = { 0.36, 0.36, 0.33, 0.28 };
    private final byte[][] phrases;
    // The same words where they are Quran: hearing only them says nothing about the place.
    private final int[] twinFrom, twinTo;
    /** After {@link #in}: a phrase is still being said. */
    boolean still;

    Aside(Quran q) {
        final int o = q.words;
        final int[] seek = { o, o + 1, o + 2, o + 3, o + 4 }, name = { o + 5, o + 6, o + 7, o + 8 };
        // «صَدَقَ ٱللَّهُ» of Al Imran 95, and the last word of al-Baqarah 255.
        final int t = q.first(3, 95) + 1;
        final int[] end = { t, t + 1, q.after(2, 255) - 1 };
        final int[] both = Arrays.copyOf(seek, 9);
        System.arraycopy(name, 0, both, 5, 4);
        phrases = new byte[][] { line(q, both), line(q, seek), line(q, name), line(q, end) };
        twinFrom = new int[] { q.first(16, 98) + 3, q.first(27, 30) + 3, q.first(1, 1) };
        twinTo = new int[] { q.after(16, 98), q.after(27, 30), q.after(1, 1) };
    }

    private static byte[] line(Quran q, int[] words) {
        final byte[] o = new byte[256];
        int n = 0;
        for (int i = 0; i < words.length; i++) {
            final int f = words[i] * 4 + (i == words.length - 1 ? Quran.ENDING : i == 0 ? Quran.STARTING : Quran.GOING);
            for (int j = 0; j < q.formLength[f]; j++) {
                final byte c = q.sounds[q.formAt[f] + j];
                if (c != Sounds.ECHO && (n == 0 || o[n - 1] != c)) o[n++] = c;
            }
        }
        return Arrays.copyOf(o, n);
    }

    /** Is this place hardly more than one of these phrases where the Quran has it? */
    boolean twin(Atlas.Place p) {
        for (int i = 0; i < twinFrom.length; i++)
            if (p.from >= twinFrom[i] && p.from < twinTo[i] && p.to < twinTo[i] + 4) return true;
        return false;
    }

    /** How many of these sounds, from the first on, to set aside. */
    int in(byte[] heard, int n) {
        int from = 0;
        still = false;
        for (int again = 0; again < 4 && from < n; again++) {
            int best = from;
            double fits = 1;
            boolean going = false;
            for (int x = 0; x < phrases.length; x++) {
                final byte[] p = phrases[x];
                final int m = p.length, z = Math.min(n - from, m + 16);
                double[] a = new double[z + 1], b = new double[z + 1];
                // The end of an earlier word may come before the phrase.
                for (int j = 0; j <= z; j++) a[j] = j <= 10 ? j * 0.3 : 1e6;
                double partly = 1e6, tail = 0;
                for (int i = 1; i <= m; i++) {
                    b[0] = i;
                    for (int j = 1; j <= z; j++)
                        b[j] = Math.min(a[j - 1] + (p[i - 1] == heard[from + j - 1] ? 0 : 1), Math.min(a[j], b[j - 1]) + 1);
                    if (z == n - from && i < m)
                        partly = Math.min(partly, b[z] / Math.max(1, Math.min(i, z)));
                    final double[] u = a;
                    a = b;
                    b = u;
                    if (i == m - 4) tail = a[z];
                }
                int e = 0;
                for (int j = 1; j <= z; j++)
                    if (a[j] < a[e]) e = j;
                // Its last sounds are still to come: cut here, and they would be taken for the recitation.
                final boolean cut = e == z && z == n - from && a[z] - tail >= 2;
                if (cut && a[e] / m <= NEAR[x]) going = true;
                final double c = a[e] / m;
                if (!cut && c <= NEAR[x] && (from + e > best || from + e == best && c < fits)) {
                    best = from + e;
                    fits = c;
                }
                if (partly <= NEAR[x] && n - from >= 3) going = true;
            }
            if (best == from) {
                still = going;
                return from;
            }
            from = best;
        }
        return from;
    }

    /** For the tests: how near these sounds come to one of the phrases (0 is the same). */
    double near(byte[] heard, int n, int phrase) {
        final byte[] p = phrases[phrase];
        final int m = p.length, z = Math.min(n, m + 16);
        double[] a = new double[z + 1], b = new double[z + 1];
        for (int j = 0; j <= z; j++) a[j] = j <= 10 ? j * 0.3 : 1e6;
        for (int i = 1; i <= m; i++) {
            b[0] = i;
            for (int j = 1; j <= z; j++)
                b[j] = Math.min(a[j - 1] + (p[i - 1] == heard[j - 1] ? 0 : 1), Math.min(a[j], b[j - 1]) + 1);
            final double[] u = a;
            a = b;
            b = u;
        }
        double e = 1e6;
        for (double x : a) e = Math.min(e, x);
        return e / m;
    }
}
