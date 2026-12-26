package org.athark.ear;

import java.util.function.IntUnaryOperator;

/**
 * Where the recitation stands. The listener thinks aloud: for a moment it may take a stammer, or another voice in the
 * room, for a step to another ayah, and take it back half a second later. Going on is taken at once; a step back or a
 * leap only when it has held for a second. The twin of src/hifz2/steady.ts.
 */
public final class Steady {
    private static final int HOLDS = 1000;
    /** So many words further on is still going on: some were said fast, or left out. */
    private static final int GOES_ON = 6;

    /** The word the recitation stands at, or -1. */
    public int word = -1;
    private final IntUnaryOperator next;
    /** A step to somewhere else that is being waited for: its word, and since when. */
    private int step = -1;
    private long since;

    public Steady(IntUnaryOperator next) {
        this.next = next;
    }

    private boolean goesOn(int from, int to) {
        int w = from;
        for (int i = 0; i <= GOES_ON; i++) {
            if (w == to) return true;
            if ((w = next.applyAsInt(w)) < 0) return false;
        }
        return false;
    }

    /** The word the listener takes for the last one said. {@code certain}: it has told that this is the place. */
    public int at(int w, long clock, boolean certain) {
        if (w < 0) return word;
        if (certain || word < 0 || goesOn(word, w) || goesOn(w, word) && word - w <= 2) {
            step = -1;
            word = w;
        } else if (step < 0 || !goesOn(step, w)) {
            step = w;
            since = clock;
        } else if (clock - since >= HOLDS) {
            step = -1;
            word = w;
        } else {
            step = w;
        }
        return word;
    }

    /** Nothing is known any more. */
    public void forget() {
        word = step = -1;
    }
}
