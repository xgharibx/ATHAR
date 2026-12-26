package org.athark.ear;

/** The 42 sounds the model tells apart. Class 0 is "nothing new", so a sound's class is its place here plus one. */
public final class Sounds {
    private Sounds() {}

    public static final int CLASSES = 43;
    /** The model's own order, one character each. */
    public static final String[] NAMES =
            { "", "ء", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ك",
                    "ل", "م", "ن", "ه", "و", "ي", "ا", "ۦ", "ۥ", "َ", "ُ", "ِ", "۪", "ـ", "ٲ", "ڇ", "ں", "۾", "ۜ", "ؙ" };

    public static final byte LETTER = 0, VOWEL = 1, LONG = 2, MARK = 3;
    static final byte[] KIND = new byte[CLASSES];
    /** Sounds a hurried reciter may swallow: vowels, lengths, and the marks of tajweed. */
    static final boolean[] SOFT = new boolean[CLASSES];
    /** The two nasal letters that stand for a hidden or turned noon. */
    public static final int HIDDEN_NOON = of("ں"), TURNED_NOON = of("۾"), ECHO = of("ڇ");

    static {
        for (String c : new String[] { "َ", "ُ", "ِ" }) KIND[of(c)] = VOWEL;
        for (String c : new String[] { "ا", "ۦ", "ۥ" }) KIND[of(c)] = LONG;
        for (String c : new String[] { "ڇ", "ـ", "ٲ", "ؙ", "۪", "ۜ" }) KIND[of(c)] = MARK;
        for (String c : new String[] { "َ", "ُ", "ِ", "ا", "ۦ", "ۥ", "ڇ", "ـ", "ٲ", "ؙ", "۪", "ۜ", "ں", "۾" })
            SOFT[of(c)] = true;
    }

    public static int of(String c) {
        for (int i = 1; i < NAMES.length; i++)
            if (NAMES[i].equals(c)) return i;
        throw new IllegalArgumentException(c);
    }

    public static byte kind(int c) {
        return KIND[c];
    }

    /** A letter that carries meaning, not one of the hidden noons. */
    static boolean letter(int c) {
        return c > 0 && KIND[c] == LETTER && c != HIDDEN_NOON && c != TURNED_NOON;
    }

    public static String line(byte[] s, int from, int n) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < n; i++) b.append(NAMES[s[from + i]]);
        return b.toString();
    }
}
