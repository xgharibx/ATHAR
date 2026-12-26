package org.athark.ear;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Just enough of how an MP3 file is made to take a few seconds out of the middle of it: where its sound begins, how
 * many bytes a moment takes, and where a frame starts. The twin of src/hifz2/lesson/mp3.ts.
 */
public final class Mp3 {
    private Mp3() {}

    /** Kilobits a second, by the number in a frame's head: for the first kind of file, and for the second. */
    private static final int[] FIRST = {0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320};
    private static final int[] SECOND = {0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160};
    private static final int[][] RATES = {{11025, 12000, 8000}, {}, {22050, 24000, 16000}, {44100, 48000, 32000}};

    public static final class Frame {
        public final int kbps, rate, bytes, channels;
        /** How many samples it gives. */
        public final int samples;
        Frame(int kbps, int rate, int bytes, int channels, int samples) {
            this.kbps = kbps;
            this.rate = rate;
            this.bytes = bytes;
            this.channels = channels;
            this.samples = samples;
        }
    }

    /** The head of a frame at this byte, or null when none is there. */
    public static Frame frameAt(byte[] b, int i) {
        if (i + 4 > b.length || (b[i] & 255) != 0xff || (b[i + 1] & 0xe0) != 0xe0) return null;
        final int kind = b[i + 1] >> 3 & 3, layer = b[i + 1] >> 1 & 3, kbps = (b[i + 2] & 255) >> 4, rate = b[i + 2] >> 2 & 3;
        if (kind == 1 || layer != 1 || kbps == 0 || kbps == 15 || rate == 3) return null;
        final int k = (kind == 3 ? FIRST : SECOND)[kbps], r = RATES[kind][rate];
        return new Frame(k, r, (kind == 3 ? 144 : 72) * k * 1000 / r + (b[i + 2] >> 1 & 1), (b[i + 3] & 255) >> 6 == 3 ? 1 : 2, kind == 3 ? 1152 : 576);
    }

    /** The first byte from {@code from} on where a frame begins, and another right after it; or -1. */
    public static int nextFrame(byte[] b, int from) {
        for (int i = from; i < b.length - 4; i++) {
            final Frame f = frameAt(b, i);
            if (f == null) continue;
            final Frame g = frameAt(b, i + f.bytes);
            if (g != null && g.rate == f.rate) return i;
        }
        return -1;
    }

    /** Only what is sound, frame after frame, in as many parts as it was joined from: where two were joined there may be stray bytes, and a decoder must begin anew. */
    public static List<byte[]> partsOf(byte[] b) {
        final List<byte[]> out = new ArrayList<>();
        for (int from = nextFrame(b, 0); from >= 0;) {
            int to = from;
            for (Frame f = frameAt(b, to); f != null && to + f.bytes <= b.length; f = frameAt(b, to)) to += f.bytes;
            out.add(Arrays.copyOfRange(b, from, to));
            from = to < b.length ? nextFrame(b, to + 1) : -1;
        }
        return out;
    }

    /** Bytes that a tag takes at the head of the file, its picture among them. */
    public static int tagBytes(byte[] b) {
        return b.length > 9 && b[0] == 'I' && b[1] == 'D' && b[2] == '3' ? 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | b[9] & 127) : 0;
    }

    /** Where the sound begins, and how many bytes a millisecond takes. */
    public static final class Layout {
        public final int start;
        public final double perMs;
        public Layout(int start, double perMs) {
            this.start = start;
            this.perMs = perMs;
        }
    }

    /** From the first bytes of its sound (at {@code start} in the file): null when every moment does not take the same, for then nothing can be found by counting. */
    public static Layout layoutOf(byte[] b, int start) {
        final int first = nextFrame(b, 0);
        if (first < 0) return null;
        final Frame f = frameAt(b, first);
        final String head = new String(b, first, Math.min(b.length, first + f.bytes) - first, StandardCharsets.ISO_8859_1);
        if (head.contains("Xing") || head.contains("VBRI")) return null;
        // The first frame may only describe the file; those after it carry the sound.
        for (int i = first + f.bytes;;) {
            final Frame g = frameAt(b, i);
            if (g == null) break;
            if (g.kbps != f.kbps) return null;
            i += g.bytes;
        }
        return new Layout(start + first, f.kbps / 8.0);
    }
}
