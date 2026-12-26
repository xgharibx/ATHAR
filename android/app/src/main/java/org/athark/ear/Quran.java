package org.athark.ear;

/**
 * Every word of the Quran with its sounds in four forms: going on, starting a breath, ending one, alone. The file is
 * public/data/hifz2/words.bin, made by code from the app's own tajweed data (tools/scripts/hifz2/words.mjs).
 */
public final class Quran {
    public static final int GOING = 0, STARTING = 1, ENDING = 2, ALONE = 3;
    /** All the words, and after them the opening: five of the isti'adha and four of the basmala. */
    public final int words, opening;
    public static final int ISTIADHA = 5, BASMALA = 4;
    final byte[] sounds;
    final int[] formAt;
    final byte[] formLength;
    /** The first word of each ayah (6,237 entries), and of each surah's first ayah (115). */
    final int[] ayahAt, surahAt;
    private final int[] ayahOf;

    public Quran(byte[] b) {
        if (b[0] != 'A' || b[1] != 'T' || b[2] != 'H' || b[3] != '2')
            throw new IllegalArgumentException("not the Quran's sound file");
        int p = 4;
        words = u16(b, p) | u16(b, p + 2) << 16;
        p += 4;
        opening = u16(b, p);
        p += 2;
        surahAt = new int[115];
        for (int s = 0; s < 114; s++) {
            surahAt[s + 1] = surahAt[s] + u16(b, p);
            p += 2;
        }
        int ayahs = surahAt[114];
        ayahAt = new int[ayahs + 1];
        for (int a = 0; a < ayahs; a++) {
            ayahAt[a + 1] = ayahAt[a] + u16(b, p);
            p += 2;
        }
        if (ayahAt[ayahs] != words) throw new IllegalArgumentException("words do not add up");
        int all = words + opening;
        ayahOf = new int[words];
        for (int a = 0; a < ayahs; a++)
            for (int w = ayahAt[a]; w < ayahAt[a + 1]; w++) ayahOf[w] = a;
        formAt = new int[all * 4];
        formLength = new byte[all * 4];
        // Sounds are read in place: a form is a stretch of the file itself.
        for (int w = 0; w < all; w++) {
            int same = b[p++] & 255;
            for (int v = 0; v < 4; v++) {
                int j = v == 0 ? 0 : same >> (v - 1) * 2 & 3;
                if (j > 0) {
                    formAt[w * 4 + v] = formAt[w * 4 + j - 1];
                    formLength[w * 4 + v] = formLength[w * 4 + j - 1];
                } else {
                    int n = b[p++] & 255;
                    formAt[w * 4 + v] = p;
                    formLength[w * 4 + v] = (byte) n;
                    p += n;
                }
            }
        }
        sounds = b;
    }

    private static int u16(byte[] b, int p) {
        return b[p] & 255 | (b[p + 1] & 255) << 8;
    }

    public int ayahs() {
        return ayahAt.length - 1;
    }
    public int ayahOf(int w) {
        return ayahOf[w];
    }
    public int surahOfAyah(int a) {
        int s = 0;
        while (surahAt[s + 1] <= a) s++;
        return s + 1;
    }
    public int numberInSurah(int a) {
        return a - surahAt[surahOfAyah(a) - 1] + 1;
    }
    /** The first word of ayah {@code a} of surah {@code s}, both counted from 1. */
    public int first(int s, int a) {
        return ayahAt[surahAt[s - 1] + a - 1];
    }
    /** One past its last word. */
    public int after(int s, int a) {
        return ayahAt[surahAt[s - 1] + a];
    }
    public boolean opensAyah(int w) {
        return w < words && ayahAt[ayahOf[w]] == w;
    }
    public boolean endsAyah(int w) {
        return w < words && ayahAt[ayahOf[w] + 1] == w + 1;
    }
    /** "2:58:3" for a word, or "opening:1". */
    public String key(int w) {
        if (w >= words) return "opening:" + (w - words + 1);
        int a = ayahOf[w];
        return surahOfAyah(a) + ":" + numberInSurah(a) + ":" + (w - ayahAt[a] + 1);
    }
    String form(int w, int v) {
        return Sounds.line(sounds, formAt[w * 4 + v], formLength[w * 4 + v]);
    }
}
