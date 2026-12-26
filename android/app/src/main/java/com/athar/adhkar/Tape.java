package com.athar.adhkar;

import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * The sound of a sitting exactly as the ear took it in (16 kHz, 16 bits), so that a frame of the listener is a frame
 * here: for «مصحفي بصوتي» (src/hifz2/mine). It is in memory only, the last quarter of an hour, and gone when its record
 * is closed; whoever chose to keep their voice has it in a file of the app's own, until the page has taken its part.
 */
final class Tape {
    /** 20 ms. */
    static final int FRAME = 320;

    private static final String TAG = "AtharTape";
    /** Ten seconds in one piece; so many pieces in memory; so many frames in a file: two and a half hours. */
    private static final int PIECE = 500 * FRAME, PIECES = 90, LONGEST = 450_000;
    /** So much room must be left on the phone. */
    private static final long ROOM = 800L << 20;

    private final File file;
    private FileOutputStream out;
    private final byte[] bytes = new byte[32 * FRAME * 2];
    private int waiting;
    private final List<short[]> pieces = new ArrayList<>();
    /** Samples taken in, and how many of them there are in the file. */
    private long samples, written;
    /** How loud each frame was, in halves of a decibel above -100; and the frame that is not full yet. */
    private byte[] levels = new byte[3000];
    private int frames, part;
    private double sum;

    private Tape(File file) {
        this.file = file;
    }

    static Tape inMemory() {
        return new Tape(null);
    }

    /** In a file; null when the phone has no room for it. */
    static Tape on(File file) {
        final File folder = file.getParentFile();
        if (folder == null || !folder.isDirectory() && !folder.mkdirs() || folder.getUsableSpace() < ROOM) return null;
        final Tape t = new Tape(file);
        try {
            t.out = new FileOutputStream(file);
            return t;
        } catch (IOException e) {
            Log.w(TAG, "no file", e);
            return null;
        }
    }

    synchronized void add(short[] pcm, int n) {
        if (file == null) {
            for (int i = 0; i < n; i++, samples++) {
                final int k = (int) (samples % PIECE);
                if (k == 0) {
                    pieces.add(new short[PIECE]);
                    if (pieces.size() > PIECES) pieces.set(pieces.size() - PIECES - 1, null);
                }
                pieces.get(pieces.size() - 1)[k] = pcm[i];
                measure(pcm[i]);
            }
            return;
        }
        for (int i = 0; i < n && out != null; i++) {
            bytes[waiting++] = (byte) pcm[i];
            bytes[waiting++] = (byte) (pcm[i] >> 8);
            samples++;
            measure(pcm[i]);
            if (waiting == bytes.length) flush();
        }
    }

    private void measure(short v) {
        sum += (v / 32768.0) * (v / 32768.0);
        if (++part < FRAME) return;
        if (frames == levels.length) levels = Arrays.copyOf(levels, frames * 2);
        levels[frames++] = (byte) Math.max(0, Math.min(255, Math.round(2 * (100 + 10 * Math.log10(sum / FRAME + 1e-10)))));
        sum = part = 0;
    }

    /** How loud each frame was, as src/hifz2/mine/tape.ts has it: halves of a decibel above -100. */
    synchronized byte[] levels() {
        return Arrays.copyOf(levels, frames);
    }

    private void flush() {
        if (out == null || waiting == 0) return;
        try {
            out.write(bytes, 0, waiting);
            written += waiting / 2;
        } catch (IOException e) {
            // The phone is full: what there is stays.
            Log.w(TAG, "it stops here", e);
            close();
        }
        waiting = 0;
        if (written >= (long) LONGEST * FRAME) close();
    }

    private void close() {
        final FileOutputStream o = out;
        out = null;
        if (o == null) return;
        try {
            o.close();
        } catch (IOException e) {
            Log.w(TAG, "not closed", e);
        }
    }

    /** It is over: nothing more comes. */
    synchronized void end() {
        flush();
        close();
    }

    /** Frames [from, to); null when they are not all there. */
    synchronized short[] read(int from, int to) {
        final long a = (long) from * FRAME, z = (long) to * FRAME;
        if (from < 0 || to <= from || z > samples) return null;
        final short[] pcm = new short[(int) (z - a)];
        if (file == null) {
            for (long i = a; i < z;) {
                final short[] p = pieces.get((int) (i / PIECE));
                if (p == null) return null;
                final int k = (int) (i % PIECE), n = (int) Math.min(PIECE - k, z - i);
                System.arraycopy(p, k, pcm, (int) (i - a), n);
                i += n;
            }
            return pcm;
        }
        flush();
        return read(file, from, to);
    }

    /** From a file that was left by a sitting. */
    static short[] read(File file, int from, int to) {
        final long a = (long) from * FRAME * 2, z = (long) to * FRAME * 2;
        if (from < 0 || to <= from || z > file.length()) return null;
        final byte[] b = new byte[(int) (z - a)];
        try (RandomAccessFile in = new RandomAccessFile(file, "r")) {
            in.seek(a);
            in.readFully(b);
        } catch (IOException e) {
            Log.w(TAG, "not read", e);
            return null;
        }
        final short[] pcm = new short[b.length / 2];
        ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(pcm);
        return pcm;
    }

    /** Nobody needs it any more. */
    synchronized void drop() {
        close();
        waiting = 0;
        samples = written = frames = part = 0;
        sum = 0;
        pieces.clear();
        Arrays.fill(bytes, (byte) 0);
        //noinspection ResultOfMethodCallIgnored
        if (file != null) file.delete();
    }
}
