package org.athark.ear;

/**
 * Sound in, the model's sounds out. Every step it listens to the last few seconds, with a little of what follows, and
 * settles only the new part. If the phone is slow the steps grow by themselves, so it never falls behind for long.
 */
public final class Hearing {
    /** The model: 80 bands by an even number of moments in, half as many frames of 43 log-probabilities out. */
    public interface Model {
        float[] hear(float[] mel, int moments);
    }

    /** Seconds, in frames of 20 ms. */
    public static final class Windows {
        public int behind = 300, ahead = 30, hop = 20, most = 100, edge = 20;
    }

    private static final int FRAME = 320, KEEP = 60 * 50;
    /** So much of the time it has for a step may be spent on it, over this many steps. */
    private static final double BUSY = 0.75;
    private static final int OVER = 12;
    private final Model model;
    private final Windows w;
    private final Listener listener;
    private final Mel mel = new Mel();
    private final float[] sound = new float[KEEP * FRAME];
    private long samples;
    private final float[] moments = new float[KEEP * 2 * Mel.BANDS];
    private long made;
    private final float[] x = new float[Mel.SIZE];
    private long settled;
    /** Since the last look at the pace: steps, the time they took (ns), and the sound they settled (frames). */
    private int steps;
    private long took, had;

    public Hearing(Model model, Windows windows, Listener listener) {
        this.model = model;
        this.w = windows;
        this.listener = listener;
        listener.second = this::again;
        listener.loud = this::loud;
    }

    /** How loud a frame is, in decibels. */
    private synchronized float loud(int frame) {
        double e = 0;
        for (int i = 0; i < FRAME; i++) {
            final float v = sound[(int) (((long) frame * FRAME + i) % sound.length)];
            e += v * v;
        }
        return (float) (10 * Math.log10(e / FRAME + 1e-10));
    }

    /** New sound, 16 kHz, between -1 and 1. */
    public synchronized void feed(short[] pcm, int n) {
        for (int i = 0; i < n; i++) sound[(int) ((samples + i) % sound.length)] = pcm[i] / 32768f;
        samples += n;
    }
    public synchronized long heard() {
        return samples / FRAME;
    }
    public long settled() {
        return settled;
    }

    /** When it is asked to hurry, all but the last tenth of a second is settled: in that much a voice may have begun again. */
    private static final int SOON = 5;
    /** Asked to hurry: what was heard before this frame is settled without waiting for what follows. */
    private long soon;

    /**
     * The voice has stopped: what was said is settled now. Nothing is added to the sound, so whoever goes on in that
     * very moment is heard as they are.
     */
    public synchronized void hurry() {
        soon = samples / FRAME - SOON;
    }

    /**
     * One step, when there is enough new sound. False when it must wait. With {@code last}, what is left is settled
     * without waiting for more.
     */
    public boolean step(boolean last) {
        final long have, quick;
        synchronized (this) {
            have = samples / FRAME;
            quick = soon;
        }
        final long sure = have - (last ? 0 : w.ahead);
        long hop = Math.min(w.most, Math.max(sure, quick) - settled);
        if (hop < (last ? 1 : quick > sure ? 5 : w.hop)) return false;
        if (!last) hop -= hop % 5;
        final long began = System.nanoTime();
        final long from = Math.max(0, settled - w.behind), to = Math.min(have, settled + hop + w.ahead);
        float[] lp = run(from, to, 0);
        int skip = w.edge + (int) (settled - from);
        listener.hear(lp, skip, (int) hop);
        settled += hop;
        listener.peek(lp, skip + (int) hop, (int) (to - settled));
        keepUp(System.nanoTime() - began, hop);
        return true;
    }

    /**
     * Too slow for this phone? Then it listens less far back: six seconds, then four, then three. Each costs a little:
     * of a thousand right words one or two more are doubted.
     */
    private void keepUp(long ns, long frames) {
        took += ns;
        had += frames;
        if (++steps < OVER) return;
        if (took > BUSY * had * 20_000_000L) w.behind = w.behind > 200 ? 200 : 150;
        steps = 0;
        took = had = 0;
    }

    /** The longest stretch that is heard again: the model needs as many times longer as it is longer than a step's. */
    private static final int MOST = 750;

    /**
     * The same moment heard again, with sound on both sides of it. The second time ({@code view} 1) the model begins
     * elsewhere, by half a frame as well: what it only fancied it will not fancy again.
     */
    private float[] again(int from, int to, int view) {
        final long have;
        synchronized (this) {
            have = samples / FRAME;
        }
        long a = Math.max(0, from - (view == 0 ? 150 : 85)), b = Math.min(have, to + (view == 0 ? 75 : 50));
        if (to > have || a < have - KEEP + 100 || b - a > MOST) return null;
        float[] lp = run(a, b, view), out = new float[(to - from) * Sounds.CLASSES];
        System.arraycopy(lp, (w.edge + (int) (from - a)) * Sounds.CLASSES, out, 0, out.length);
        return out;
    }

    /** The sound of frames [from, to), as long as it is still kept (the last minute): to let the reciter hear himself. Null when it is not. */
    public synchronized short[] clip(long from, long to) {
        final long a = Math.max(0, from) * FRAME, b = Math.min(to * FRAME, samples);
        if (b <= a || a < samples - sound.length) return null;
        final short[] out = new short[(int) (b - a)];
        for (int i = 0; i < out.length; i++) out[i] = (short) Math.round(sound[(int) ((a + i) % sound.length)] * 32768f);
        return out;
    }

    private float[] run(long from, long to, int half) {
        // Moments whose sound is all here are computed once and kept; the last two or three are made up with silence, for now.
        final long have;
        synchronized (this) {
            have = samples;
        }
        // the last moment that has all of its sound
        final long whole = (have - Mel.HALF) / Mel.HOP;
        for (; made <= whole; made++) {
            cut(made, have);
            mel.moment(x, moments, slot(made));
        }
        final int n = (int) (to - from) * 2, edge = w.edge * 2, T = n + 2 * edge;
        float[] in = new float[Mel.BANDS * T], one = new float[Mel.BANDS];
        float max = -10;
        for (int i = 0; i < n; i++) {
            final long m = from * 2 + half + i;
            final float[] src;
            final int at;
            if (m < made) {
                src = moments;
                at = slot(m);
            } else {
                cut(m, have);
                mel.moment(x, one, 0);
                src = one;
                at = 0;
            }
            for (int b = 0; b < Mel.BANDS; b++) {
                float v = src[at + b];
                in[b * T + edge + i] = v;
                if (v > max) max = v;
            }
        }
        final float low = max - 8;
        for (int b = 0; b < Mel.BANDS; b++) {
            final int row = b * T;
            for (int i = 0; i < T; i++) {
                float v = i < edge || i >= edge + n ? -10 : in[row + i];
                in[row + i] = ((v < low ? low : v) + 4) / 4;
            }
        }
        return model.hear(in, T);
    }

    private static int slot(long moment) {
        return (int) (moment % (KEEP * 2)) * Mel.BANDS;
    }

    /** The 400 samples around a moment, with silence where there is no sound yet. */
    private synchronized void cut(long moment, long have) {
        final long a = moment * Mel.HOP - Mel.HALF;
        for (int i = 0; i < Mel.SIZE; i++) {
            long s = a + i;
            x[i] = s < 0 || s >= have ? 0 : sound[(int) (s % sound.length)];
        }
    }
}
