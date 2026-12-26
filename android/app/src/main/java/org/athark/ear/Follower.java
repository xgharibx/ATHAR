package org.athark.ear;

import java.util.Arrays;

/**
 * Where is the reciter? A walk over a map of what a reciter may do: go on, stop and go on, go back, leave words out, or
 * say something that is not there. It takes the model's sounds one frame at a time (50 a second) and keeps the
 * likeliest walk. It looks at a stretch of words that slides along the mushaf, so it can go on for hours.
 */
public final class Follower {
    /** What each thing costs. Tuned on real recitations; see DETAILS.md. */
    public static final class Costs {
        public double floor = -7, back = 7, backWord = 0.03, skip = 8, perWord = 0.7, ayah = 9, fill = 13, fillFrame = 1.2,
                abrupt = 1.5, soft = 2.2, join = 1, beam = 90;
        /** Words of the opening (isti'adha, basmala) and between surahs may be left out for nothing. */
        public boolean freeOpening = true;
        /**
         * Next to nothing for each of them that is said: what could be either (the basmala where al-Fatiha's first
         * ayah is asked for, or its third) is the passage itself.
         */
        public double opening = 0.01;
    }

    /**
     * How a word was reached: from the start, going on, going back, back from other words, after other words, words
     * left out, others in their place.
     */
    public static final int START = 0, ON = 1, BACK = 2, BACK_FROM_OTHER = 3, AFTER_OTHER = 4, LEFT_OUT = 5, REPLACED = 6;

    private static final double NONE = -1e9;
    private final Quran quran;
    private final Costs o;

    // The words in sight. A slot is a word's place on the whole road; slot = base + its place here.
    private int count, base;
    private int[] word = new int[0];
    private boolean[] free = new boolean[0];
    private boolean[] opens = new boolean[0];
    // Each word's four forms, their sounds, and for every sound a voiced state (A) and a silent one after it (B).
    private int[] start = new int[0], len = new int[0];
    private int[] label = new int[0];
    private boolean[] soft = new boolean[0];
    private double[] A = new double[0], B = new double[0];
    private int[] hA = new int[0], hB = new int[0];
    private int states;
    // Between words: silent after word k-1 (pause[k]), or saying something else there (fill[k]).
    private double[] pause = new double[0], fill = new double[0];
    private int[] hP = new int[0], hF = new int[0];
    private double[] go = new double[0], st = new double[0], inG = new double[0], inS = new double[0];
    private int[] hgo = new int[0], hst = new int[0], hG = new int[0], hS = new int[0];
    private byte[] wG = new byte[0], wS = new byte[0];
    private double best;
    private int frame;
    private final double[] heard = new double[Sounds.CLASSES];

    // What was walked: one record for each word begun, pointing to the one before it.
    private int[] rSlot = new int[1 << 14], rTime = new int[1 << 14], rPrev = new int[1 << 14], rId = new int[1 << 14];
    private byte[] rForm = new byte[1 << 14], rHow = new byte[1 << 14];
    private int records, nextId;

    private Saved saved;

    public Follower(Quran quran, Costs costs) {
        this.quran = quran;
        this.o = costs;
    }

    /**
     * Begin at these words. {@code first} is where the reciter most likely starts; {@code slot} is the first word's
     * place on the road.
     */
    public void open(int[] words, boolean[] isFree, int slot, int first, int atFrame) {
        count = words.length;
        base = slot;
        frame = atFrame;
        best = 0;
        records = 0;
        lay(words, isFree);
        Arrays.fill(A, 0, states, NONE);
        Arrays.fill(B, 0, states, NONE);
        Arrays.fill(pause, 0, count + 1, NONE);
        Arrays.fill(fill, 0, count + 1, NONE);
        Arrays.fill(hP, 0, count + 1, -1);
        Arrays.fill(hF, 0, count + 1, -1);
        pause[first] = 0;
    }

    /** Let the walk also start before word {@code i} of the stretch, at a cost. Only before the first frame. */
    public void mayStart(int i, double cost) {
        if (-cost > pause[i]) pause[i] = -cost;
    }
    /** Let it also start there after something that is not on the road. */
    public void mayStartLate(int i, double cost) {
        if (-cost > fill[i]) fill[i] = -cost;
    }

    private void lay(int[] words, boolean[] isFree) {
        final int n = words.length;
        if (word.length < n) {
            int c = n + 64;
            word = new int[c];
            free = new boolean[c];
            opens = new boolean[c];
            start = new int[c * 4];
            len = new int[c * 4];
            inG = new double[c];
            inS = new double[c];
            hG = new int[c];
            hS = new int[c];
            wG = new byte[c];
            wS = new byte[c];
        }
        if (pause.length < n + 1) {
            int c = n + 65;
            pause = new double[c];
            fill = new double[c];
            hP = new int[c];
            hF = new int[c];
            go = new double[c];
            st = new double[c];
            hgo = new int[c];
            hst = new int[c];
        }
        System.arraycopy(words, 0, word, 0, n);
        System.arraycopy(isFree, 0, free, 0, n);
        int s = 0;
        for (int k = 0; k < n; k++)
            for (int v = 0; v < 4; v++) s += quran.formLength[word[k] * 4 + v];
        if (label.length < s) {
            int c = s + 512;
            label = new int[c];
            soft = new boolean[c];
            A = new double[c];
            B = new double[c];
            hA = new int[c];
            hB = new int[c];
        }
        s = 0;
        for (int k = 0; k < n; k++) {
            opens[k] = quran.opensAyah(word[k]);
            for (int v = 0; v < 4; v++) {
                int f = word[k] * 4 + v, at = quran.formAt[f], l = quran.formLength[f];
                start[k * 4 + v] = s;
                len[k * 4 + v] = l;
                for (int i = 0; i < l; i++) {
                    int c = quran.sounds[at + i];
                    label[s] = c;
                    soft[s] = Sounds.SOFT[c];
                    s++;
                }
            }
        }
        states = s;
    }

    /** Move along: forget the first {@code drop} words and see these after the last. */
    public void slide(int drop, int[] more, boolean[] moreFree) {
        int keep = count - drop, from = drop < count ? start[drop * 4] : states, n = keep + more.length;
        int kept = states - from;
        double[] a = Arrays.copyOfRange(A, from, states), b = Arrays.copyOfRange(B, from, states);
        int[] ha = Arrays.copyOfRange(hA, from, states), hb = Arrays.copyOfRange(hB, from, states);
        double[] pa = Arrays.copyOfRange(pause, drop, count + 1), fi = Arrays.copyOfRange(fill, drop, count + 1);
        int[] hp = Arrays.copyOfRange(hP, drop, count + 1), hf = Arrays.copyOfRange(hF, drop, count + 1);
        int[] w = new int[n];
        boolean[] f = new boolean[n];
        System.arraycopy(word, drop, w, 0, keep);
        System.arraycopy(more, 0, w, keep, more.length);
        System.arraycopy(free, drop, f, 0, keep);
        System.arraycopy(moreFree, 0, f, keep, more.length);
        lay(w, f);
        count = n;
        base += drop;
        System.arraycopy(a, 0, A, 0, kept);
        System.arraycopy(b, 0, B, 0, kept);
        System.arraycopy(ha, 0, hA, 0, kept);
        System.arraycopy(hb, 0, hB, 0, kept);
        Arrays.fill(A, kept, states, NONE);
        Arrays.fill(B, kept, states, NONE);
        System.arraycopy(pa, 0, pause, 0, keep + 1);
        System.arraycopy(fi, 0, fill, 0, keep + 1);
        System.arraycopy(hp, 0, hP, 0, keep + 1);
        System.arraycopy(hf, 0, hF, 0, keep + 1);
        Arrays.fill(pause, keep + 1, n + 1, NONE);
        Arrays.fill(fill, keep + 1, n + 1, NONE);
    }

    public int count() {
        return count;
    }
    public int base() {
        return base;
    }
    public int frame() {
        return frame;
    }
    public int records() {
        return records;
    }

    private int record(int k, int v, int prev, byte how) {
        if (records == rSlot.length) {
            int c = records * 2;
            rSlot = Arrays.copyOf(rSlot, c);
            rTime = Arrays.copyOf(rTime, c);
            rPrev = Arrays.copyOf(rPrev, c);
            rId = Arrays.copyOf(rId, c);
            rForm = Arrays.copyOf(rForm, c);
            rHow = Arrays.copyOf(rHow, c);
        }
        rSlot[records] = base + k;
        rForm[records] = (byte) v;
        rTime[records] = frame;
        rPrev[records] = prev;
        rHow[records] = how;
        rId[records] = nextId++;
        return records++;
    }

    /** One frame of the model: 43 log-probabilities from {@code lp[at]}. */
    public void step(float[] lp, int at) {
        final int N = count, C = Sounds.CLASSES;
        final double[] em = heard;
        final double floor = o.floor;
        double top = -1e9;
        for (int c = 0; c < C; c++) {
            double v = lp[at + c];
            if (v > top) top = v;
            em[c] = v > floor ? v : floor;
        }
        final double blank = em[0], cut = best - o.beam;
        final boolean quiet = lp[at] >= top - 1e-6;

        // From where may each word be reached, as of the frame before: going on, or having stopped?
        for (int k = 0; k <= N; k++) {
            go[k] = NONE;
            hgo[k] = -1;
            st[k] = pause[k];
            hst[k] = hP[k];
        }
        for (int k = 0; k < N; k++) for (int v = 0; v < 4; v++) {
            final int q = k * 4 + v, z = start[q] + len[q] - 1;
            double x = A[z];
            int h = hA[z];
            if (B[z] > x) {
                x = B[z];
                h = hB[z];
            }
            if (soft[z] && len[q] > 1) {
                double y = (A[z - 1] >= B[z - 1] ? A[z - 1] : B[z - 1]) - o.soft;
                if (y > x) {
                    x = y;
                    h = A[z - 1] >= B[z - 1] ? hA[z - 1] : hB[z - 1];
                }
            }
            if (x <= cut) continue;
            if (v < 2) {
                if (x > go[k + 1]) {
                    go[k + 1] = x;
                    hgo[k + 1] = h;
                }
                if (x - o.abrupt > st[k + 1]) {
                    st[k + 1] = x - o.abrupt;
                    hst[k + 1] = h;
                }
            } else if (x > st[k + 1]) {
                st[k + 1] = x;
                hst[k + 1] = h;
            }
        }
        if (o.freeOpening) for (int k = 0; k < N; k++) if (free[k]) {
            if (st[k] > st[k + 1]) {
                st[k + 1] = st[k];
                hst[k + 1] = hst[k];
            }
            if (go[k] > go[k + 1]) {
                go[k + 1] = go[k];
                hgo[k + 1] = hgo[k];
            }
        }

        // Into each word: from the one before, from further on (going back), from further before (words left out), or out of other words.
        double bk = NONE;
        int hbk = -1;
        boolean bkF = false;
        for (int j = N - 1; j >= 0; j--) {
            bk -= o.backWord;
            if (st[j + 1] > bk) {
                bk = st[j + 1];
                hbk = hst[j + 1];
                bkF = false;
            }
            if (fill[j + 1] > bk) {
                bk = fill[j + 1];
                hbk = hF[j + 1];
                bkF = true;
            }
            if (go[j + 1] - o.join > bk) {
                bk = go[j + 1] - o.join;
                hbk = hgo[j + 1];
                bkF = false;
            }
            inS[j] = bk - o.back;
            hS[j] = hbk;
            wS[j] = (byte) (bkF ? BACK_FROM_OTHER : BACK);
            inG[j] = NONE;
            hG[j] = -1;
            wG[j] = START;
        }
        double fw = NONE;
        int hfw = -1;
        boolean fwF = false;
        for (int j = 0; j < N; j++) {
            double s = inS[j], g = inG[j];
            int hs = hS[j], hg = hG[j];
            byte ws = wS[j], wg = wG[j];
            if (st[j] > s) {
                s = st[j];
                hs = hst[j];
                ws = ON;
            }
            if (go[j] > g) {
                g = go[j];
                hg = hgo[j];
                wg = ON;
            }
            if (fill[j] > s) {
                s = fill[j];
                hs = hF[j];
                ws = AFTER_OTHER;
            }
            if (fill[j] - o.join > g) {
                g = fill[j] - o.join;
                hg = hF[j];
                wg = AFTER_OTHER;
            }
            if (opens[j] && go[j] - o.join > s) {
                s = go[j] - o.join;
                hs = hgo[j];
                ws = ON;
            }
            if (fw > NONE) {
                final double x = fw - o.skip;
                final byte w = (byte) (fwF ? REPLACED : LEFT_OUT);
                if (x > s) {
                    s = x;
                    hs = hfw;
                    ws = w;
                }
                if (x > g) {
                    g = x;
                    hg = hfw;
                    wg = w;
                }
                if (opens[j] && fw - o.ayah > s) {
                    s = fw - o.ayah;
                    hs = hfw;
                    ws = w;
                }
            }
            final double said = o.freeOpening && free[j] ? o.opening : 0;
            inS[j] = s - said;
            hS[j] = hs;
            wS[j] = ws;
            inG[j] = g - said;
            hG[j] = hg;
            wG[j] = wg;
            // From now on word j-1's end is a place to leave words out from.
            final double c = st[j] > go[j] ? st[j] : go[j], y = c > fill[j] ? c : fill[j];
            if (!(o.freeOpening && free[j])) fw -= o.perWord;
            if (fw < NONE) fw = NONE;
            if (y > fw) {
                fw = y;
                if (fill[j] >= c) {
                    hfw = hF[j];
                    fwF = true;
                } else {
                    hfw = st[j] >= go[j] ? hst[j] : hgo[j];
                    fwF = false;
                }
            }
        }

        // Inside the words.
        double nb = NONE;
        for (int k = 0; k < N; k++) for (int v = 0; v < 4; v++) {
            final int q = k * 4 + v, a = start[q], z = a + len[q];
            final boolean fresh = (v & 1) == 1;
            final double en = fresh ? inS[k] : inG[k];
            for (int i = z - 1; i >= a; i--) {
                final double stay = A[i], sil = B[i];
                double x = stay;
                int h = hA[i];
                if (sil > x) {
                    x = sil;
                    h = hB[i];
                }
                if (i > a) {
                    final double y = A[i - 1] >= B[i - 1] ? A[i - 1] : B[i - 1];
                    if (y > x) {
                        x = y;
                        h = A[i - 1] >= B[i - 1] ? hA[i - 1] : hB[i - 1];
                    }
                    if (i > a + 1 && soft[i - 1]) {
                        final double g = (A[i - 2] >= B[i - 2] ? A[i - 2] : B[i - 2]) - o.soft;
                        if (g > x) {
                            x = g;
                            h = A[i - 2] >= B[i - 2] ? hA[i - 2] : hB[i - 2];
                        }
                    }
                }
                boolean begun = false;
                if (i == a && en > x) {
                    x = en;
                    begun = true;
                }
                final double b = stay > sil ? stay : sil;
                final int bh = stay > sil ? hA[i] : hB[i];
                if (b > cut) {
                    B[i] = b + blank;
                    hB[i] = bh;
                    if (B[i] > nb) nb = B[i];
                } else B[i] = NONE;
                if (x > cut) {
                    A[i] = x + em[label[i]];
                    hA[i] = begun ? record(k, v, fresh ? hS[k] : hG[k], fresh ? wS[k] : wG[k]) : h;
                    if (A[i] > nb) nb = A[i];
                } else A[i] = NONE;
            }
        }

        // Silence after a word, and words that are not on the road.
        final double other = top - (quiet ? 0.06 : o.fillFrame);
        for (int k = 0; k <= N; k++) {
            double f = fill[k];
            int fh = hF[k];
            final double x = (st[k] > go[k] ? st[k] : go[k]) - o.fill;
            if (x > f) {
                f = x;
                fh = st[k] >= go[k] ? hst[k] : hgo[k];
            }
            fill[k] = f > cut ? f + other : NONE;
            hF[k] = fh;
            pause[k] = st[k] > cut ? st[k] + blank : NONE;
            hP[k] = hst[k];
            if (pause[k] > nb) nb = pause[k];
            if (fill[k] > nb) nb = fill[k];
        }
        best = nb;
        frame++;
    }

    // The likeliest walk now.
    private int bestRecord;
    private boolean offText, resting;

    /** The record of the last word of the likeliest walk, or -1. With {@code ended}, only walks that finished their word count. */
    public int look(boolean ended) {
        double e = NONE;
        int h = -1;
        boolean off = false, rest = false;
        if (ended) {
            for (int k = 0; k <= count; k++) {
                if (pause[k] > e) {
                    e = pause[k];
                    h = hP[k];
                    off = false;
                }
                if (fill[k] > e) {
                    e = fill[k];
                    h = hF[k];
                    off = true;
                }
            }
            for (int q = 0; q < count * 4; q++) {
                int z = start[q] + len[q] - 1;
                if (A[z] > e) {
                    e = A[z];
                    h = hA[z];
                    off = false;
                }
                if (B[z] > e) {
                    e = B[z];
                    h = hB[z];
                    off = false;
                }
            }
        } else {
            for (int i = 0; i < states; i++) {
                if (A[i] > e) {
                    e = A[i];
                    h = hA[i];
                }
                if (B[i] > e) {
                    e = B[i];
                    h = hB[i];
                }
            }
            for (int k = 0; k <= count; k++) {
                if (pause[k] > e) {
                    e = pause[k];
                    h = hP[k];
                    off = false;
                    rest = true;
                }
                if (fill[k] > e) {
                    e = fill[k];
                    h = hF[k];
                    off = true;
                    rest = false;
                }
            }
        }
        bestRecord = h;
        offText = off;
        resting = rest;
        return h;
    }

    /** Is the reciter, by the last look, saying something that is not on this road? */
    public boolean offText() {
        return offText;
    }
    /** Is the reciter silent after a finished word? A long madd or ghunna inside a word is not that. */
    public boolean resting() {
        return resting;
    }
    public double score() {
        return best;
    }

    public int slotOf(int r) {
        return rSlot[r];
    }
    public int formOf(int r) {
        return rForm[r];
    }
    public int timeOf(int r) {
        return rTime[r];
    }
    public int howOf(int r) {
        return rHow[r];
    }
    public int before(int r) {
        return rPrev[r];
    }
    /** A number that stays the record's own, also after tidying. */
    public int idOf(int r) {
        return rId[r];
    }

    /** Forget every record that no living walk leads back to. */
    public void tidy() {
        final byte[] used = new byte[records];
        for (int i = 0; i < states; i++) {
            if (A[i] > NONE / 2) mark(used, hA[i]);
            if (B[i] > NONE / 2) mark(used, hB[i]);
        }
        for (int k = 0; k <= count; k++) {
            if (pause[k] > NONE / 2) mark(used, hP[k]);
            if (fill[k] > NONE / 2) mark(used, hF[k]);
        }
        final int[] to = new int[records];
        int n = 0;
        for (int r = 0; r < records; r++) {
            if (used[r] == 0) {
                to[r] = -1;
                continue;
            }
            to[r] = n;
            rSlot[n] = rSlot[r];
            rForm[n] = rForm[r];
            rTime[n] = rTime[r];
            rHow[n] = rHow[r];
            rId[n] = rId[r];
            rPrev[n] = rPrev[r] < 0 ? -1 : to[rPrev[r]];
            n++;
        }
        move(hA, states, to);
        move(hB, states, to);
        move(hP, count + 1, to);
        move(hF, count + 1, to);
        records = n;
    }

    private static void move(int[] h, int n, int[] to) {
        for (int i = 0; i < n; i++) h[i] = h[i] < 0 || h[i] >= to.length ? -1 : to[h[i]];
    }

    private void mark(byte[] used, int r) {
        while (r >= 0 && used[r] == 0) {
            used[r] = 1;
            r = rPrev[r];
        }
    }

    /** Keep this moment, to try the newest sounds before they are settled. */
    public void save() {
        if (saved == null) saved = new Saved();
        Saved s = saved;
        if (s.A.length < states) {
            s.A = new double[A.length];
            s.B = new double[A.length];
            s.hA = new int[A.length];
            s.hB = new int[A.length];
        }
        if (s.pause.length < count + 1) {
            s.pause = new double[pause.length];
            s.fill = new double[pause.length];
            s.hP = new int[pause.length];
            s.hF = new int[pause.length];
        }
        System.arraycopy(A, 0, s.A, 0, states);
        System.arraycopy(B, 0, s.B, 0, states);
        System.arraycopy(hA, 0, s.hA, 0, states);
        System.arraycopy(hB, 0, s.hB, 0, states);
        System.arraycopy(pause, 0, s.pause, 0, count + 1);
        System.arraycopy(fill, 0, s.fill, 0, count + 1);
        System.arraycopy(hP, 0, s.hP, 0, count + 1);
        System.arraycopy(hF, 0, s.hF, 0, count + 1);
        s.best = best;
        s.frame = frame;
        s.records = records;
    }

    /** Back to the moment that was kept. */
    public void restore() {
        Saved s = saved;
        System.arraycopy(s.A, 0, A, 0, states);
        System.arraycopy(s.B, 0, B, 0, states);
        System.arraycopy(s.hA, 0, hA, 0, states);
        System.arraycopy(s.hB, 0, hB, 0, states);
        System.arraycopy(s.pause, 0, pause, 0, count + 1);
        System.arraycopy(s.fill, 0, fill, 0, count + 1);
        System.arraycopy(s.hP, 0, hP, 0, count + 1);
        System.arraycopy(s.hF, 0, hF, 0, count + 1);
        best = s.best;
        frame = s.frame;
        records = s.records;
    }

    private static final class Saved {
        double[] A = new double[0], B = new double[0], pause = new double[0], fill = new double[0];
        int[] hA = new int[0], hB = new int[0], hP = new int[0], hF = new int[0];
        double best;
        int frame, records;
    }
}
