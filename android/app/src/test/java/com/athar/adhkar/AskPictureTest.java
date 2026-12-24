package com.athar.adhkar;

import static org.junit.Assert.assertArrayEquals;

import org.junit.Test;

/** The size a shared picture is opened at: its own shape, and never more than it takes to read it. */
public class AskPictureTest {
    @Test
    public void aLargePictureKeepsItsShape() {
        assertArrayEquals(new int[] { 720, 1600 }, AskPicture.fit(1080, 2400));
        assertArrayEquals(new int[] { 1600, 1200 }, AskPicture.fit(4000, 3000));
    }

    @Test
    public void aSmallOneIsLeftAsItIs() {
        assertArrayEquals(new int[] { 640, 480 }, AskPicture.fit(640, 480));
        assertArrayEquals(new int[] { 1600, 1600 }, AskPicture.fit(1600, 1600));
    }

    @Test
    public void aStripNeverComesToNothing() {
        assertArrayEquals(new int[] { 1600, 1 }, AskPicture.fit(100_000, 3));
    }
}
