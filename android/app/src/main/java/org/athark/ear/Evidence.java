package org.athark.ear;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * How strongly a word's sounds speak against it. A sound counts only when another was clearly heard in its place, and
 * then by two questions. How often does that happen to people who recite rightly? Many say غ near خ, nobody says ر as
 * س. And would it make another word of the Quran? Memory slips from «فكلوا» to «وكلوا»; «يوميذ» for «يومئذ» is only a
 * way of speaking. While someone recites, their own way of speaking is learned too.
 */
public final class Evidence {
    public static final class Finding {
        public int reason, sound, heard;
        public double weight;
        /** Every sound that was heard as another. */
        int[] sounds, heards;
        /** Does what was heard make another word of the Quran? */
        public boolean word;
        /** The word's sounds as they were said. */
        public byte[] as;
    }

    /** What each kind of change costs before it counts: how unlikely it is even in a slip (natural log). */
    public static final class Prior {
        public double usual = 1.2, word = 2, vowel = 3, alike = 4.5, noWord = 5.5, more = 3, most = 8, opening = 3;
    }

    private static final int C = Sounds.CLASSES;
    /** For how many right people's sounds, and in how many another was clearly heard: by at least 4, 8 and 12 (natural log). */
    private final float[] said = new float[C];
    private final float[][] took = new float[C * C][];
    private final float[] mySaid = new float[C];
    private final float[] mine = new float[C * C];
    private final long[] words;
    public final Prior prior;

    private static final int WAW = Sounds.of("و"), FA = Sounds.of("ف"), YA = Sounds.of("ي"), TA = Sounds.of("ت"), NOON =
            Sounds.of("ن"), HAMZA = Sounds.of("ء"), HA = Sounds.of("ه"), KAF = Sounds.of("ك"), FATHA = Sounds.of("َ"), DAMMA =
                    Sounds.of("ُ");

    /** Lines of "sound count" and "sound sound n4 n8 n12", by class number. */
    public Evidence(InputStream table, Quran quran) throws IOException {
        BufferedReader r = new BufferedReader(new InputStreamReader(table, StandardCharsets.US_ASCII));
        for (String l; (l = r.readLine()) != null;) {
            String[] f = l.trim().split(" ");
            if (f.length == 2) said[Integer.parseInt(f[0])] = Float.parseFloat(f[1]);
            else if (f.length == 5)
                took[Integer.parseInt(f[0]) * C + Integer.parseInt(f[1])] =
                        new float[] { Float.parseFloat(f[2]), Float.parseFloat(f[3]), Float.parseFloat(f[4]) };
        }
        // Every word of the Quran as it sounds, in all its forms.
        long[] w = new long[quran.words * 4];
        int n = 0;
        for (int i = 0; i < quran.words * 4; i++) {
            long h = hash(quran.sounds, quran.formAt[i], quran.formLength[i]);
            if (n == 0 || w[n - 1] != h) w[n++] = h;
        }
        Arrays.sort(w, 0, n);
        int m = 0;
        for (int i = 0; i < n; i++)
            if (i == 0 || w[i] != w[i - 1]) w[m++] = w[i];
        words = Arrays.copyOf(w, m);
        prior = new Prior();
    }
    private Evidence(Evidence e) {
        System.arraycopy(e.said, 0, said, 0, C);
        System.arraycopy(e.took, 0, took, 0, took.length);
        words = e.words;
        prior = e.prior;
    }

    /** What an earlier sitting learned of how someone speaks: how often a sound was said, and heard as which other. */
    public static final class Habits {
        final float[] said = new float[C], took = new float[C * C];
        public void said(int sound, double times) {
            if (sound > 0 && sound < C) said[sound] = (float) times;
        }
        public void took(int sound, int heard, double times) {
            if (sound > 0 && sound < C && heard > 0 && heard < C) took[sound * C + heard] = (float) times;
        }
    }

    /** The same table, for a new reciter; with what is known of how they speak, when there is any. */
    public Evidence fresh(Habits habits) {
        final Evidence e = new Evidence(this);
        if (habits != null) {
            System.arraycopy(habits.said, 0, e.mySaid, 0, C);
            System.arraycopy(habits.took, 0, e.mine, 0, C * C);
        }
        return e;
    }

    /**
     * Two words are the same when only what the next word decides is different: a long vowel dropped at the end, or how
     * a noon is said.
     */
    private long hash(byte[] b, int from, int n) {
        long h = 0xcbf29ce484222325L;
        if (n > 4 && Sounds.kind(b[from + n - 1]) == Sounds.LONG) n--;
        for (int i = 0; i < n; i++) {
            int c = b[from + i];
            if (Sounds.kind(c) == Sounds.MARK) continue;
            if (c == Sounds.HIDDEN_NOON || c == Sounds.TURNED_NOON) c = NOON;
            h = (h ^ c) * 0x100000001b3L;
        }
        return h ^ h >>> 29;
    }
    private boolean has(byte[] g, int from, int to) {
        return Arrays.binarySearch(words, hash(g, from, to - from)) >= 0;
    }

    /** Is what was heard, just as it was heard, a word of the Quran, or two? «قرية» for «قرن» is not one letter changed. */
    private boolean real(byte[] g, Judge.Heard[] h, Changed z, int[] before, int[] after) {
        if (g == null) return false;
        for (int j = 0; j < z.m; j++) {
            boolean in = false;
            for (byte x : g) in |= x == h[z.at[j]].other;
            if (!in) return false;
        }
        for (int i = 0; i <= 2 && i < g.length; i++) {
            if (i > 0 && !in(before, g[i - 1])) break;
            for (int j = 0; j <= 2; j++) {
                final int end = g.length - j;
                if (end - i < 4 || j > 0 && !in(after, g[end])) break;
                if (has(g, i, end)) return true;
                for (int k = i + 4; k <= end - 4; k++)
                    if (has(g, i, k) && has(g, k, end)) return true;
            }
        }
        return false;
    }
    private static boolean in(int[] a, int x) {
        if (a != null)
            for (int y : a)
                if (x == y) return true;
        return false;
    }

    /** How rarely someone who recites rightly makes {@code c} sound like {@code o} by {@code gap} (natural log, positive). */
    double rarity(int c, int o, double gap, boolean usual) {
        // How often at all; then, of those, how many so strongly. A pair often heard faintly may one day be heard strongly.
        // What memory swaps is not counted: whoever did it in the recordings was not mispronouncing, and no ear confuses و with ف.
        final float[] t = usual ? null : took[c * C + o];
        final float n4 = t == null ? 0 : t[0], n8 = t == null ? 0 : t[1], n12 = t == null ? 0 : t[2];
        double p = (n4 + 0.6) / (said[c] + 300);
        if (gap >= 8) p *= (n8 + 3 * 0.45) / (n4 + 3);
        if (gap >= 12) p *= (n12 + 3 * 0.4) / (n8 + 3);
        // The reciter's own habit: after hearing it from them often enough, it says nothing.
        if (mySaid[c] > 0) p = (p * 200 + mine[c * C + o]) / (200 + mySaid[c]);
        return -Math.log(p);
    }

    /** What memory swaps most: a joining و and ف, a verb's opening letter, «هم» and «كم». */
    private static boolean usual(Judge.Heard[] h, int i) {
        final int c = h[i].sound, o = h[i].other, n = h.length;
        if (i == 0 && (c == WAW || c == FA) && (o == WAW || o == FA)) return true;
        if (i < 4 && verb(c) && verb(o) && i + 1 < n && (h[i + 1].sound == FATHA || h[i + 1].sound == DAMMA))
            return true;
        return i >= n - 5 && i > 1 && (c == HA && o == KAF || c == KAF && o == HA);
    }
    private static boolean verb(int s) {
        return s == YA || s == TA || s == NOON || s == HAMZA;
    }

    /** The sounds of a word in whose place another was clearly heard. */
    private static final class Changed {
        final int[] at;
        int m, bad, letters;
        Changed(int n) {
            at = new int[n];
        }
    }
    private Changed changed(Judge.Heard[] h, int[] before, int[] after) {
        final int n = h.length;
        final Changed o = new Changed(n);
        int last = -1;
        for (int i = 0; i < n; i++) {
            final Judge.Heard x = h[i];
            final int c = x.sound, y = x.other;
            final byte k = Sounds.kind(c);
            if (Sounds.letter(c)) o.letters++;
            if (!clear(x, usual(h, i) && !(c == HA && y == KAF) ? SOFTLY : 5) || k == Sounds.MARK || c == Sounds.HIDDEN_NOON
                    || c == Sounds.TURNED_NOON || leaks(h, i, before, after)) {
                last = -1;
                continue;
            }
            // A vowel is only ever mistaken for another vowel; a length says nothing.
            if (k == Sounds.LONG || k == Sounds.VOWEL && Sounds.kind(y) != Sounds.VOWEL) continue;
            if (k == Sounds.LETTER && (Sounds.kind(y) != Sounds.LETTER || y == Sounds.HIDDEN_NOON || y == Sounds.TURNED_NOON))
                continue;
            // One foreign sound over two of ours is one event.
            if (y == last) continue;
            last = y;
            // The last vowel says nothing by itself: people stop as they like.
            if (k == Sounds.VOWEL && i == n - 1 && o.m == 0) continue;
            if (k == Sounds.LETTER) o.bad++;
            o.at[o.m++] = i;
        }
        return o;
    }

    /**
     * Weigh a word. {@code before} and {@code after} are the sounds next to it, which may leak into its edges. Null
     * when nothing speaks against it.
     */
    public Finding weigh(Judge.Heard[] h, byte[] said, int[] before, int[] after, boolean opensAyah, double need) {
        final Changed z = changed(h, before, after);
        final int m = z.m;
        final int[] at = z.at;
        if (m == 0) return null;
        int made = m <= 5 ? another(h, at, m) : 0;
        if (Integer.bitCount(made) < m && m < 30 && real(said, h, z, before, after))
            made = (1 << m) - 1;
        double sum = 0, most = 0;
        int which = -1;
        boolean strange = false;
        for (int j = 0; j < m; j++) {
            final int i = at[j], c = h[i].sound, o = h[i].other;
            final boolean vowel = Sounds.kind(c) == Sounds.VOWEL, word = (made >> j & 1) == 1;
            double e = rarity(c, o, h[i].otherSure - h[i].sure, usual(h, i))
                    - (vowel ? word ? prior.word : prior.vowel : alike(c, o) ? prior.alike : !word ? strange ? prior.more
                            : prior.noWord : usual(h, i) ? prior.usual : prior.word);
            if (opensAyah && i == 0) e -= prior.opening;
            e = Math.min(prior.most, e);
            if (e <= 0) continue;
            // That a word was said which is not in the Quran at all is unlikely once, not once for each of its letters.
            if (!vowel && !word && !alike(c, o)) strange = true;
            sum += e;
            if (e > most) {
                most = e;
                which = i;
            }
        }
        if (which < 0 || sum < need) return null;
        Finding f = new Finding();
        f.weight = sum;
        f.sound = h[which].sound;
        f.heard = h[which].other;
        f.word = made != 0;
        f.sounds = new int[m];
        f.heards = new int[m];
        f.as = new byte[h.length];
        for (int i = 0; i < h.length; i++) f.as[i] = (byte) h[i].sound;
        for (int j = 0; j < m; j++) {
            f.sounds[j] = h[at[j]].sound;
            f.heards[j] = h[at[j]].other;
            f.as[at[j]] = (byte) h[at[j]].other;
        }
        f.reason = z.bad >= 2 && 2 * z.bad >= z.letters ? Listener.ANOTHER : Sounds.kind(f.sound) == Sounds.VOWEL ? Listener.VOWEL
                : Listener.LETTER;
        return f;
    }

    /** Which of the changed sounds, taken as they were heard, make another word of the Quran? The largest such set, as bits. */
    private int another(Judge.Heard[] h, int[] at, int m) {
        final byte[] w = new byte[h.length];
        int best = 0;
        for (int set = 1; set < 1 << m; set++) {
            if (Integer.bitCount(set) <= Integer.bitCount(best)) continue;
            for (int i = 0; i < w.length; i++) w[i] = (byte) h[i].sound;
            for (int j = 0; j < m; j++)
                if ((set >> j & 1) == 1) w[at[j]] = (byte) h[at[j]].other;
            if (Arrays.binarySearch(words, hash(w, 0, w.length)) >= 0) best = set;
        }
        return best;
    }

    /** Letters that one ear takes for another, and that people of different countries say in each other's place. */
    private static final String[] ALIKE = { "تطدض", "سصزث", "ذظزضدث", "هحخ", "هفثذ", "ءعه", "كق", "غخحع", "منں۾", "بم", "نل" };
    private static final boolean[] NEAR = new boolean[C * C];
    static {
        for (String g : ALIKE)
            for (char a : g.toCharArray())
                for (char b : g.toCharArray())
                    NEAR[Sounds.of("" + a) * C + Sounds.of("" + b)] = true;
    }
    static boolean alike(int a, int b) {
        return a == b || NEAR[a * C + b];
    }

    /** Does the second hearing of a word tell what the first told? If not, it was not clear. */
    static boolean agree(Finding a, Finding b) {
        if (a == null || b == null) return false;
        if (a.reason == Listener.ANOTHER && b.reason == Listener.ANOTHER) return true;
        // What was said instead may be heard otherwise the second time; that the right sound was not there is what counts.
        for (int x : b.sounds)
            if (x == a.sound) return true;
        return false;
    }

    /**
     * For what memory swaps most, how faintly the right sound may still have been heard (natural log). Not for a ه
     * heard as ك: the model does that by itself.
     */
    private static final double SOFTLY = 3.5;
    /** How surely the other sound must have been heard (natural log): more surely where the room is not quiet. */
    double other = -2.5;
    boolean clear(Judge.Heard x, double least) {
        return x.other > 0 && x.sure < -least && x.otherSure - x.sure > least - 1 && x.otherSure > other;
    }

    /** Is the other sound only a neighbour of this one, heard early or late? Never past an edge that was clearly heard. */
    static boolean leaks(Judge.Heard[] h, int i, int[] before, int[] after) {
        final int o = h[i].other, n = h.length;
        if (before != null)
            for (int j = 0; j < before.length && i + j < 2; j++)
                if (before[j] == o && !(i > 0 && h[0].sure > -3)) return true;
        if (after != null)
            for (int j = 0; j < after.length && n - 1 - i + j < 2; j++)
                if (after[j] == o && !(i < n - 1 && h[n - 1].sure > -3)) return true;
        for (int d = -1; d <= 1; d += 2) for (int j = i + d, k = 0; k < 3 && j >= 0 && j < n; j += d, k++) {
            if (h[j].sound == o) return true;
            if (h[j].sure > -3) break;
        }
        return false;
    }

    /** Learn how this reciter speaks: from what makes no word of the Quran at once, and only slowly from what does. */
    public void learn(Judge.Heard[] h, int[] before, int[] after) {
        for (Judge.Heard x : h) mySaid[x.sound]++;
        final Changed z = changed(h, before, after);
        if (z.m == 0) return;
        final int made = z.m <= 5 ? another(h, z.at, z.m) : 0;
        for (int j = 0; j < z.m; j++) {
            final Judge.Heard x = h[z.at[j]];
            mine[x.sound * C + x.other] += (made >> j & 1) == 1 ? 0.1f : 1;
        }
    }

    /** They say themselves that this is how they say that sound (as much as {@code learned} in record.ts keeps of it for later). */
    public void believe(int sound, int heard) {
        if (!(sound > 0 && sound < C && heard > 0 && heard < C)) return;
        final int k = sound * C + heard;
        mySaid[sound] = Math.min(300, mySaid[sound] + 30);
        mine[k] = Math.min(250, mine[k] + 25);
    }
}
