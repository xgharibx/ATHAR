package org.athark.ear;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** «أين أنا؟»: a few seconds of sound looked for in the whole Quran. */
public final class Atlas {
    public static final class Place {
        public int from, to;
        public double cost;
    }

    private static final int GRAM = 4, BUCKETS = 1 << 18, PAD = 64, SHIFT = 4;
    private final byte[] all;
    private final int length;
    private final int[] at;
    private final int[] head = new int[BUCKETS + 1], list;
    private final float[] votes;
    private final int[] touched;

    public Atlas(Quran q) {
        byte[] line = new byte[900_000];
        int n = 0;
        at = new int[q.words];
        for (int w = 0; w < q.words; w++) {
            int f = w * 4 + (q.endsAyah(w) ? Quran.ENDING : q.opensAyah(w) ? Quran.STARTING : Quran.GOING), p = q.formAt[f], l =
                    q.formLength[f];
            at[w] = n;
            // The lab's line used the going-on form inside an ayah and the ending one at its end.
            for (int i = 0; i < l; i++) {
                byte c = q.sounds[p + i];
                if (c != Sounds.ECHO && (n == 0 || line[n - 1] != c)) line[n++] = c;
            }
        }
        all = line;
        length = n;
        list = new int[n];
        for (int i = 0; i + GRAM <= n; i++) head[key(line, i) + 1]++;
        for (int b = 0; b < BUCKETS; b++) head[b + 1] += head[b];
        int[] next = Arrays.copyOf(head, BUCKETS);
        for (int i = 0; i + GRAM <= n; i++) list[next[key(line, i)]++] = i;
        votes = new float[(n + PAD >> SHIFT) + 80];
        touched = new int[votes.length];
    }

    public int length() {
        return length;
    }

    private static int key(byte[] s, int i) {
        int h = ((s[i] * 43 + s[i + 1]) * 43 + s[i + 2]) * 43 + s[i + 3];
        return (h * 0x9E3779B1) >>> 14;
    }
    private boolean same(int p, byte[] q, int j) {
        return all[p] == q[j] && all[p + 1] == q[j + 1] && all[p + 2] == q[j + 2] && all[p + 3] == q[j + 3];
    }

    private int wordAt(int p) {
        int i = Arrays.binarySearch(at, p);
        if (i >= 0) {
            while (i + 1 < at.length && at[i + 1] == p) i++;
            return i;
        }
        return Math.max(0, -i - 2);
    }

    /** The likeliest places of these sounds, the best first. Cost is the share of sounds that do not fit. */
    public synchronized List<Place> find(byte[] q, int n, int keep) {
        int t = 0;
        final int off = 40;
        for (int j = 0; j + GRAM <= n; j++) {
            int b = key(q, j), lo = head[b], hi = head[b + 1];
            if (hi - lo > 4000) continue;
            int c = 0;
            for (int i = lo; i < hi; i++)
                if (same(list[i], q, j)) c++;
            if (c == 0 || c > 2500) continue;
            float w = (float) (1 / (Math.log(2 + c) / Math.log(2)));
            for (int i = lo; i < hi; i++) if (same(list[i], q, j)) {
                int d = (list[i] - j + PAD >> SHIFT) + off;
                if (votes[d] == 0) touched[t++] = d;
                votes[d] += w;
            }
        }
        // The forty strongest, two neighbours counted together.
        int m = Math.min(40, t);
        int[] top = new int[m];
        float[] sum = new float[m];
        int held = 0;
        for (int i = 0; i < t; i++) {
            float v = votes[touched[i]] + votes[touched[i] + 1];
            if (held == m && v <= sum[m - 1]) continue;
            int k = held < m ? held++ : m - 1;
            while (k > 0 && sum[k - 1] < v) {
                sum[k] = sum[k - 1];
                top[k] = top[k - 1];
                k--;
            }
            sum[k] = v;
            top[k] = touched[i];
        }
        for (int i = 0; i < t; i++) votes[touched[i]] = 0;
        List<Place> out = new ArrayList<>();
        for (int k = 0; k < held; k++) {
            int s = Math.max(0, (top[k] - off) * 16 - PAD - 6), e = Math.min(length, s + n + 44), z = e - s;
            if (z < 1) continue;
            int[] p = new int[z + 1], c = new int[z + 1], pf = new int[z + 1], cf = new int[z + 1];
            for (int i = 0; i <= z; i++) pf[i] = i;
            for (int j = 1; j <= n; j++) {
                c[0] = j;
                cf[0] = 0;
                final byte x = q[j - 1];
                for (int i = 1; i <= z; i++) {
                    int a = p[i - 1] + (all[s + i - 1] == x ? 0 : 1), b = p[i] + 1, d = c[i - 1] + 1;
                    if (a <= b && a <= d) {
                        c[i] = a;
                        cf[i] = pf[i - 1];
                    } else if (b <= d) {
                        c[i] = b;
                        cf[i] = pf[i];
                    } else {
                        c[i] = d;
                        cf[i] = cf[i - 1];
                    }
                }
                int[] u = p;
                p = c;
                c = u;
                u = pf;
                pf = cf;
                cf = u;
            }
            int b = 0;
            for (int i = 1; i <= z; i++)
                if (p[i] < p[b]) b = i;
            Place r = new Place();
            r.cost = (double) p[b] / Math.max(1, n);
            r.from = wordAt(s + pf[b]);
            r.to = wordAt(Math.max(s + pf[b], s + b - 1));
            boolean known = false;
            for (Place o : out) if (r.from <= o.to && r.to >= o.from) {
                known = true;
                if (r.cost < o.cost) {
                    o.cost = r.cost;
                    o.from = r.from;
                    o.to = r.to;
                }
            }
            if (!known) out.add(r);
        }
        out.sort((x, y) -> Double.compare(x.cost, y.cost));
        return out.size() > keep ? new ArrayList<>(out.subList(0, keep)) : out;
    }

    /**
     * Sure only when the best place fits well and stands clear of the second: by an eighth of the {@code n} sounds, and
     * by four of them at least. When it fits almost wholly, four sounds are enough: that is all that parts some twins.
     */
    public static boolean sure(List<Place> f, int n) {
        if (f.isEmpty()) return false;
        final double c = f.get(0).cost, gap = f.size() < 2 ? 1 : f.get(1).cost - c;
        return c < (n < 16 ? 0.2 : 0.35) && (gap > 0.12 || c <= 0.05) && gap * n > 3.5;
    }

    /** The sounds of frames [a, b), each once. Returns how many were written; {@code when} gets the frame of each. */
    public static int line(float[] lp, int a, int b, byte[] out) {
        return line(lp, a, b, out, null);
    }
    static int line(float[] lp, int a, int b, byte[] out, int[] when) {
        int n = 0, last = 0;
        for (int t = a; t < b; t++) {
            int m = 0;
            for (int c = 1; c < Sounds.CLASSES; c++)
                if (lp[t * Sounds.CLASSES + c] > lp[t * Sounds.CLASSES + m]) m = c;
            if (m != 0 && m != last && m != Sounds.ECHO && (n == 0 || out[n - 1] != m) && n < out.length) {
                if (when != null) when[n] = t - a;
                out[n++] = (byte) m;
            }
            last = m;
        }
        return n;
    }
}
