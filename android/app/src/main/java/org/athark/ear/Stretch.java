package org.athark.ear;

import java.util.Arrays;

/**
 * One unbroken recitation: a part of the road and everything known of it. The first nine slots are the opening,
 * which may be left out.
 */
final class Stretch {
    /** The isti'adha and the basmala, before every recitation. */
    static final int OPENING = Quran.ISTIADHA + Quran.BASMALA;
    /** How far back and ahead the follower sees. */
    private static final int BEHIND = 260, AHEAD = 380;

    interface OnRight {
        void heard(int slot);
    }

    private final Road road;
    private final int[] own;
    private final int lo;
    final int total;
    /** The walk: each entry is a word said, at its slot, in one of its four forms, at a time; `how` it was reached. */
    int n;
    int[] slot = new int[256], form = new int[256], time = new int[256], how = new int[256], id = new int[256];
    /** The furthest slot reached so far, at each entry; and how many frames of sound there had been by then. */
    int[] far = new int[256], sounds = new int[256];
    /** 0 not judged, 1 right, 1 + reason wrong. */
    byte[] verdict = new byte[256];
    Evidence.Finding[] finding = new Evidence.Finding[256];
    Judge.Heard[][] kept = new Judge.Heard[256][];
    // Each slot: how often it was said, and rightly; what was told of it; how long a gap has been waiting.
    final byte[] said, right, told, held;
    /**
     * `vague`: heard too poorly to say anything of it. `plain`: each of its sounds was heard, so the page may show it before
     * it is judged. `doubted`: judged not to be as it is, and nothing told of it yet.
     */
    final boolean[] cleared, mended, vague, plain, doubted;
    /** When it was first said, or -1. */
    final int[] saidAt;
    boolean off, rest;
    /** Called when a slot is heard right. */
    OnRight onRight = k -> { };

    Stretch(Road road, int[] own, int lo, int hi) {
        this.road = road;
        this.own = own;
        this.lo = lo;
        total = hi - lo + OPENING;
        said = new byte[total];
        right = new byte[total];
        told = new byte[total];
        held = new byte[total];
        cleared = new boolean[total];
        mended = new boolean[total];
        vague = new boolean[total];
        plain = new boolean[total];
        doubted = new boolean[total];
        saidAt = new int[total];
        Arrays.fill(saidAt, -1);
    }

    int word(int k) {
        return k < OPENING ? road.quran.words + k : own != null ? own[k - OPENING] : road.words[lo + k - OPENING];
    }
    boolean free(int k) {
        return k < OPENING || own == null && road.free[lo + k - OPENING];
    }

    /** Set the follower at the beginning. */
    void open(Follower f, int frame) {
        int c = Math.min(total, OPENING + AHEAD);
        f.open(words(0, c), frees(0, c), 0, 0, frame);
    }
    /**
     * Set the follower near a place of the road: the reciter began there or a few words away, likeliest at an
     * ayah's beginning, perhaps after saying something else; or further back.
     */
    void openNear(Follower f, int frame, int at, boolean back) {
        final int here = OPENING + at - lo, c = Math.min(total, here + 130);
        int first = here;
        double least = 1e9;
        final double[] cost = new double[c];
        Arrays.fill(cost, 1e9);
        for (int i = Math.max(OPENING, here - 4); i <= Math.min(c - 1, here + 4); i++) {
            final int w = word(i), d = Math.abs(i - here);
            cost[i] = (w < road.quran.words && road.quran.opensAyah(w) ? 0 : 2) + 0.3 * d;
            if (cost[i] < least) {
                least = cost[i];
                first = i;
            }
        }
        if (back)
            for (int i = OPENING; i < here - 4; i++) cost[i] = 3 + 0.1 * (here - i);
        f.open(words(0, c), frees(0, c), 0, first, frame);
        for (int i = OPENING; i < c; i++) {
            if (cost[i] >= 1e8) continue;
            f.mayStart(i, cost[i]);
            if (Math.abs(i - here) <= 4) f.mayStartLate(i, cost[i] + 3);
        }
    }

    int since = -1;
    /** The place is certain: the recitation begins after the last leap before it. */
    void holds() {
        int i = n - 1;
        while (i > 0 && slot[i] - far[i - 1] <= 3 && slot[i] - slot[i - 1] >= -40) i--;
        since = i < 0 ? 0 : time[i];
    }
    /**
     * The entry the recitation begins with, or -1. Before the place is certain: the first from which three words
     * follow each other.
     */
    int begun() {
        for (int i = 0; i < n; i++) {
            if (since >= 0 ? time[i] >= since - 5 : i + 2 < n && slot[i + 1] == slot[i] + 1 && slot[i + 2] == slot[i] + 2)
                return i;
            if (since < 0 && i > 400) break;
        }
        return -1;
    }
    /**
     * The first word of what was recited from entry {@code b} on: where it began, or further back if the reciter went
     * there since and said three words in a row (one alone may be a stammer, or another voice). -1 before it has begun.
     */
    int first(int b) {
        if (b < 0 || b >= n) return -1;
        int k = slot[b];
        for (int i = b + 1; i + 2 < n; i++)
            if (slot[i] < k && slot[i + 1] == slot[i] + 1 && slot[i + 2] == slot[i] + 2) k = slot[i];
        return k;
    }

    /** Every word as it was said from entry {@code b} on, with the isti'adha and the basmala right before it. */
    void walk(int b, Listener.Recited r) {
        int i = b < 0 ? n : b;
        while (i > 0 && free(slot[i - 1])) i--;
        r.word = new int[n - i];
        for (int k = i; k < n; k++) r.word[k - i] = word(slot[k]);
        r.time = Arrays.copyOfRange(time, i, n);
        r.verdict = Arrays.copyOfRange(verdict, i, n);
    }

    int[] words(int a, int b) {
        int[] w = new int[b - a];
        for (int i = a; i < b; i++) w[i - a] = word(i);
        return w;
    }
    boolean[] frees(int a, int b) {
        boolean[] w = new boolean[b - a];
        for (int i = a; i < b; i++) w[i - a] = free(i);
        return w;
    }

    /** Slide the words in sight along with the reciter. */
    void along(Follower f) {
        if (n == 0) return;
        int here = slot[n - 1], end = f.base() + f.count();
        if (end >= total || here < end - AHEAD / 2) return;
        int drop = Math.max(0, Math.min(f.count(), here - BEHIND - f.base())), to = Math.min(total, here + AHEAD);
        if (to > end) f.slide(drop, words(end, to), frees(end, to));
    }

    void say(int k, int v, int t, int h, int i, int heard) {
        if (n == slot.length) {
            int c = n * 2;
            slot = Arrays.copyOf(slot, c);
            form = Arrays.copyOf(form, c);
            time = Arrays.copyOf(time, c);
            how = Arrays.copyOf(how, c);
            id = Arrays.copyOf(id, c);
            far = Arrays.copyOf(far, c);
            sounds = Arrays.copyOf(sounds, c);
            verdict = Arrays.copyOf(verdict, c);
            finding = Arrays.copyOf(finding, c);
            kept = Arrays.copyOf(kept, c);
        }
        slot[n] = k;
        form[n] = v;
        time[n] = t;
        how[n] = h;
        id[n] = i;
        sounds[n] = heard;
        verdict[n] = 0;
        finding[n] = null;
        kept[n] = null;
        far[n] = n == 0 ? k : Math.max(k, far[n - 1]);
        n++;
        if (said[k] < 100) said[k]++;
        if (saidAt[k] < 0) saidAt[k] = t;
    }
    void unsay() {
        n--;
        int k = slot[n];
        if (said[k] > 0) said[k]--;
        if (said[k] == 0) saidAt[k] = -1;
        if (verdict[n] == 1 && right[k] > 0) right[k]--;
    }
    void judged(int i, int v, Evidence.Finding f) {
        verdict[i] = (byte) v;
        finding[i] = f;
        doubted[slot[i]] = v > 1;
        if (v == 1 && right[slot[i]] < 100) {
            right[slot[i]]++;
            onRight.heard(slot[i]);
        }
    }
    /** Is this word being said again, and not judged yet? */
    boolean pending(int k) {
        for (int i = n - 1; i >= Math.max(0, n - 60); i--)
            if (slot[i] == k && verdict[i] == 0) return true;
        return false;
    }
    /**
     * When the last right word ended that was followed by its own next one: up to there the reciter was surely
     * here. -1 when there is none.
     */
    int solid() {
        for (int i = n - 1; i > 0; i--)
            if (slot[i] == slot[i - 1] + 1 && verdict[i - 1] == 1 && !free(slot[i - 1]))
                return time[i];
        return -1;
    }
    /** The first entry at or after this frame. */
    int firstAfter(int frame) {
        int i = n;
        while (i > 0 && time[i - 1] >= frame) i--;
        return i;
    }
    /** The entry that first went past word k, or -1. */
    int firstBeyond(int k) {
        int i = n - 1;
        if (i < 0 || far[i] <= k) return -1;
        while (i > 0 && far[i - 1] > k) i--;
        return i;
    }
    /** How many words past k were said since, one after the other. */
    int beyond(int k) {
        final int i = firstBeyond(k);
        if (i < 0) return 0;
        int c = 0, run = 0;
        for (int j = i; j < n; j++) {
            if (slot[j] <= k) {
                run = 0;
                continue;
            }
            run = j > i && slot[j] == slot[j - 1] + 1 ? run + 1 : 1;
            c = Math.max(c, run);
        }
        return c;
    }
    /** The last entry that has a neighbour beside it in the walk: a lone word may be only a stammer. */
    int sure() {
        for (int i = n - 1; i > Math.max(0, n - 6); i--)
            if (slot[i - 1] == slot[i] - 1) return i;
        return n - 1;
    }
}
