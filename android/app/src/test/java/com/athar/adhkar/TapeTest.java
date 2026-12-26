package com.athar.adhkar;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.io.IOException;

/** The sitting's own sound, frame for frame: in memory, or in a file for whoever keeps their voice. */
public class TapeTest {
    @Rule public final TemporaryFolder folder = new TemporaryFolder();

    /** What src/hifz2/mine/tape.ts makes of the same sound (tests/hifz2Android.test.ts holds it to these). */
    private static final int[] LEVELS = {0, 62, 109, 130, 161, 190};
    private static final double[] LOUD = {0, 0.02, 0.3, 1, 6, 32};

    private static short[] block(int frame, double loud) {
        final short[] pcm = new short[Tape.FRAME];
        for (int i = 0; i < pcm.length; i++) pcm[i] = (short) Math.max(-32768, Math.min(32767, Math.round((((frame * Tape.FRAME + i) * 7919L) % 2001 - 1000) * loud)));
        return pcm;
    }

    @Test
    public void knowsHowLoudEachFrameWas() {
        final Tape t = Tape.inMemory();
        for (int f = 0; f < LOUD.length; f++) t.add(block(f, LOUD[f]), Tape.FRAME);
        final byte[] levels = t.levels();
        assertEquals(LEVELS.length, levels.length);
        for (int f = 0; f < LEVELS.length; f++) assertEquals("frame " + f, LEVELS[f], levels[f] & 255);
    }

    @Test
    public void holdsTheLastQuarterOfAnHourInMemory() {
        final Tape t = Tape.inMemory();
        // Tenths of a second, as the microphone gives them: sixteen minutes.
        final short[] part = new short[1600];
        for (int k = 0; k < 9600; k++) {
            part[0] = (short) (k % 30_000);
            t.add(part, part.length);
        }
        assertNull(t.read(0, 5));
        assertEquals((short) 9000, t.read(9000 * 5, 9000 * 5 + 5)[0]);
        // Over the edge of two of its pieces, and up to the last frame there is.
        final short[] over = t.read(44_998, 45_003);
        assertEquals(5 * Tape.FRAME, over.length);
        assertEquals((short) 9000, over[2 * Tape.FRAME]);
        assertEquals(Tape.FRAME, t.read(47_999, 48_000).length);
        assertNull(t.read(47_990, 48_001));
        assertEquals(48_000, t.levels().length);
        t.drop();
        assertEquals(0, t.levels().length);
    }

    @Test
    public void isAFileForWhoeverKeepsTheirVoiceAndGoneWhenItIsLetGoOf() throws IOException {
        final File f = new File(folder.getRoot(), "front.pcm");
        final Tape t = Tape.on(f);
        for (int k = 0; k < 100; k++) t.add(block(k, 1), Tape.FRAME);
        // Read while it is still being written.
        assertArrayEquals(block(40, 1), t.read(40, 41));
        assertNull(t.read(99, 101));
        t.add(block(100, 1), 77);
        t.end();
        t.add(block(0, 1), Tape.FRAME);
        assertEquals((100L * Tape.FRAME + 77) * 2, f.length());
        // By itself, when the page asks for it on another day.
        assertArrayEquals(block(99, 1), Tape.read(f, 99, 100));
        assertNull(Tape.read(f, 99, 101));
        assertNull(Tape.read(new File(folder.getRoot(), "none.pcm"), 0, 1));
        t.drop();
        assertFalse(f.exists());
        assertTrue(folder.getRoot().exists());
    }
}
