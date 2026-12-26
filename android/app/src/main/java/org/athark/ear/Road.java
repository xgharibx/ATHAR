package org.athark.ear;

/** The mushaf as one road: all its words, with the basmala between surahs, which may be said or not. */
final class Road {
    final Quran quran;
    final int[] words;
    final boolean[] free;
    /** Where each word stands on the road. */
    final int[] placeOf;

    Road(Quran quran) {
        this.quran = quran;
        final int n = quran.words + 112 * Quran.BASMALA;
        words = new int[n];
        free = new boolean[n];
        placeOf = new int[quran.words];
        int p = 0;
        for (int w = 0; w < quran.words; w++) {
            if (quran.opensAyah(w)) {
                final int a = quran.ayahOf(w), surah = quran.surahOfAyah(a);
                if (quran.surahAt[surah - 1] == a && surah != 1 && surah != 9) {
                    for (int b = 0; b < Quran.BASMALA; b++) {
                        words[p] = quran.words + Quran.ISTIADHA + b;
                        free[p++] = true;
                    }
                }
            }
            placeOf[w] = p;
            words[p++] = w;
        }
    }
}
