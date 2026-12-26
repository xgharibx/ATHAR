package org.athark.ear;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

/**
 * How a few words are taken out of a reciter's recording with the phone locked (Mp3, Cut), on the same cases as the
 * page's own code (tests/hifz2Teacher.test.ts); and the signs that say something without words (Signs).
 */
public class SoundTest {
    /** An MP3 of so many seconds, 128 kilobits, 44.1 kHz: only its heads are real. */
    private static byte[] file(double seconds, int tag, int kbps, String head) {
        final int frames = (int) Math.ceil(seconds * 44100 / 1152), bytes = 417;
        final byte[] b = new byte[tag + frames * bytes];
        if (tag > 0) {
            final int n = tag - 10;
            System.arraycopy(new byte[] {0x49, 0x44, 0x33, 3, 0, 0, (byte) (n >> 21 & 127), (byte) (n >> 14 & 127), (byte) (n >> 7 & 127), (byte) (n & 127)}, 0, b, 0, 10);
        }
        for (int i = 0; i < frames; i++) System.arraycopy(new byte[] {(byte) 0xff, (byte) 0xfb, (byte) ((i > 20 ? kbps : 9) << 4), 0}, 0, b, tag + i * bytes, 4);
        final byte[] h = head.getBytes(StandardCharsets.ISO_8859_1);
        System.arraycopy(h, 0, b, tag + 36, h.length);
        return b;
    }

    @Test
    public void whereSoundBeginsAndHowManyBytesAMomentTakes() {
        final byte[] plain = file(10, 0, 9, "Info");
        final Mp3.Frame f = Mp3.frameAt(plain, 0);
        assertArrayEquals(new int[] {128, 44100, 417, 1152}, new int[] {f.kbps, f.rate, f.bytes, f.samples});
        assertNull(Mp3.frameAt(plain, 1));
        assertEquals(417, Mp3.nextFrame(plain, 5));
        final Mp3.Layout l = Mp3.layoutOf(Arrays.copyOf(plain, 16384), 0);
        assertEquals(0, l.start);
        assertEquals(16, l.perMs, 0);
        final byte[] tagged = file(10, 1000, 9, "Info");
        assertEquals(1000, Mp3.tagBytes(tagged));
        assertEquals(1000, Mp3.layoutOf(Arrays.copyOfRange(tagged, 1000, 17384), 1000).start);
    }

    @Test
    public void whereTwoPiecesWereJoinedEachIsReadByItself() {
        final byte[] whole = file(2, 0, 9, "Info"), joined = new byte[417 * 30 - 100 + 22 + 417 * 30 + 50];
        System.arraycopy(whole, 100, joined, 0, 417 * 30 - 100);
        Arrays.fill(joined, 417 * 30 - 100, 417 * 30 - 78, (byte) 0xff);
        System.arraycopy(whole, 417 * 30, joined, 417 * 30 - 78, 417 * 30 + 50);
        final List<byte[]> parts = Mp3.partsOf(joined);
        assertEquals(2, parts.size());
        assertEquals(29 * 417, parts.get(0).length);
        assertEquals(30 * 417, parts.get(1).length);
        for (byte[] p : parts) for (int i = 0; i < p.length; i += 417) assertNotNull(Mp3.frameAt(p, i));
        assertEquals(1, Mp3.partsOf(whole).size());
        assertEquals(0, Mp3.partsOf(new byte[400]).size());
    }

    @Test
    public void nothingIsCountedOutWhereMomentsDifferInSize() {
        assertNull(Mp3.layoutOf(Arrays.copyOf(file(10, 0, 9, "Xing"), 16384), 0));
        assertNull(Mp3.layoutOf(Arrays.copyOf(file(10, 0, 5, "Info"), 16384), 0));
        assertNull(Mp3.layoutOf(new byte[500], 0));
    }

    /** Loudness by hundredths of a second: «v» a voice, «.» a silence, a tenth of a second each. */
    private static Cut loud(String s) {
        final float[] db = new float[s.length() * 10];
        for (int i = 0; i < db.length; i++) db[i] = s.charAt(i / 10) == 'v' ? -20 : -66;
        return new Cut(db, -46.0);
    }
    private static String times(char c, int n) {
        final char[] x = new char[n];
        Arrays.fill(x, c);
        return new String(x);
    }
    private static void cuts(double[][] want, List<double[]> got) {
        assertEquals(want.length, got.size());
        for (int i = 0; i < want.length; i++) assertArrayEquals(want[i], got.get(i), 0.006);
    }

    @Test
    public void aPhraseBeginsAndEndsWithHisVoice() {
        // Half a second of the last phrase's end, two seconds of silence, two words, silence.
        cuts(new double[][] {{2.45, 4.12}}, loud("vvvvv" + times('.', 20) + times('v', 15) + times('.', 20)).of(0, 5.8, 3.2, 3.2, 5.8));
        // A breath after the last word is not his voice.
        cuts(new double[][] {{0, 2.12}}, loud(times('v', 20) + times('.', 15) + "vv" + times('.', 10)).of(0, 4.7, 0.8, 1.2, 4.7));
        // In the middle of his flow it begins at the word itself; and a long silence within becomes a breath.
        cuts(new double[][] {{0.5, 1.12}, {3.67, 5}}, loud(times('v', 10) + times('.', 30) + times('v', 10)).of(0.5, 5, 0.9, 4.2, 5));
        assertNull(loud("..........").of(0, 1, 1, 0, 1));
    }

    @Test
    public void aTimingThatEndsBeforeHisVoiceIsFollowedToItsEndAndNeverIntoTheNextWord() {
        final Cut x = loud(times('v', 15) + times('.', 20));
        Arrays.fill(x.db, 122, 128, -66);
        cuts(new double[][] {{0, 1.12}}, x.of(0, 1, 0.5, 0.6, 1));
        cuts(new double[][] {{0, 1.62}}, x.of(0, 1, 0.5, 0.6, 3.5));
        // Going on without a stop, the next word is where the timing says.
        cuts(new double[][] {{0, 1.32}}, loud(times('v', 30)).of(0, 1, 0.5, 0.6, 1.2));
    }

    private static float[] tone(double height, double burst) {
        final float[] x = new float[24_000];
        for (int i = 0; i < x.length; i++) x[i] = (float) ((i > 12_000 && i < 12_050 ? burst : height) * Math.sin(i * 0.3));
        return x;
    }

    @Test
    public void aQuietRecordingIsMadeLouderButNeverCrackles() {
        assertEquals(2, new Cut(tone(0.1, 0.1), 24_000).gain(), 0.05);
        assertTrue(new Cut(tone(0.1, 0.8), 24_000).gain() * 0.8 <= 0.96);
        assertTrue(new Cut(new float[24_000], 24_000).gain() <= 2.5);
    }

    @Test
    public void theSignsAreShortSoftAndDifferent() {
        final short[][] all = {Signs.knock(false), Signs.knock(true), Signs.hears(), Signs.found(), Signs.done(), Signs.stops()};
        for (short[] s : all) {
            assertTrue(s.length > Signs.RATE / 10 && s.length < Signs.RATE / 2);
            int most = 0;
            for (short v : s) most = Math.max(most, Math.abs(v));
            assertTrue("heard, and not loud: " + most, most > 6_000 && most < 24_000);
            // They end in silence, with no click.
            for (int i = s.length - 200; i < s.length; i++) assertTrue(Math.abs(s[i]) < 40);
            for (short[] o : all) assertTrue(o == s || !Arrays.equals(o, s));
        }
    }
}
