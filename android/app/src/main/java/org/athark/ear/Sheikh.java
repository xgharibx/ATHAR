package org.athark.ear;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * When to speak. The listener says what it heard; this decides what a sheikh would do with it: wait, tap once, say
 * again the last words that were right, and only then give the next one. Two alerts and then the word («فتح») is
 * Al-Azhar's rule for its international competition. It never speaks over the reciter: the tap may come while they go
 * on, a voice only when they stop.
 *
 * The twin of src/hifz2/sheikh.ts, for when the phone is locked and the page asleep. A rule changed in one is changed
 * in the other: both play tests/fixtures/hifz2/pocket.txt and must do the same, to the tenth of a second. (A lesson's
 * turns, which wait otherwise, are the page's alone.)
 */
public final class Sheikh {
    /** «ليّن», «كالشيخ», «كالمسابقة». */
    public enum Level { GENTLE, SHEIKH, CONTEST }

    public static final int SILENCE = 0, SLIPPED = 1, STRAYED = 2;
    /** How a moment ended: put right by the reciter, or after the word was given; passed over; or the reciter chose to go on elsewhere. */
    public static final int MENDED = 1, GIVEN = 2, PASSED = 3, MOVED = 4;

    /** Something that was helped with, or waits for the record. */
    public static final class Moment {
        public int id, cause;
        /** The words it is about, by their place in the Quran. The first is the one a sheikh would give. */
        public int[] words;
        /** What was wrong ({@link Listener#LETTER}…), the sound asked for and the one heard; 0 when it is a silence. */
        public int reason, sound, heard;
        /** Where the reciter slid to, or -1. */
        public int there = -1;
        /** For a changed word: its sounds as they were said. */
        public byte[] as;
        /** In the recitation's time, frames of 20 ms. */
        public int at;
        /** How far help has gone: nothing, a tap, the last words again, the word itself. */
        public int rung;
        /** 0 while it is going on. */
        public int ending;

        private boolean has(int word) {
            for (int w : words) if (w == word) return true;
            return false;
        }
        private int last() {
            int m = words[0];
            for (int w : words) m = Math.max(m, w);
            return m;
        }
    }

    /** A silence longer than the reciter's usual one, that they came out of alone. */
    public static final class Pause {
        public final int word, ms, at;
        Pause(int word, int ms, int at) {
            this.word = word;
            this.ms = ms;
            this.at = at;
        }
    }

    public static final int TAP = 0, RECALL = 1, GIVE = 2, REST = 3;

    /** A tap; these words again, the last ones that were right; these words given; or nothing more until the voice comes back. */
    public static final class Act {
        public final int kind;
        public final int[] words;
        Act(int kind, int... words) {
            this.kind = kind;
            this.words = words;
        }
    }

    /** What it must know of the Quran and of what is being recited. */
    public interface Words {
        /** The word that comes after this one in what is being recited; before anything is said (-1), the first. -1 when there is none, or it is not known. */
        int next(int word);
        boolean endsAyah(int word);
        /** May one stop after it: an ayah's end, or a sign for it in the mushaf? */
        boolean mayStop(int word);
        /** Does a surah? Whoever stops there has finished, and is left alone. */
        boolean endsSurah(int word);
        boolean sameSurah(int a, int b);
        /** Is this the way through a passage, to its end? */
        boolean passage();
    }

    /** How long to wait inside an ayah, and at its end (ms): so many times the reciter's own usual silence, within bounds. {@code long}: what the record calls a pause. */
    private static final int USUAL = 900, NEXT_RUNG = 3000, A_BREATH = 500, TOLD_AFTER = 1000, ONE_MOMENT = 100, PASSED_BY = 7, GIVES = 3;
    private static final int[] INSIDE = {3, 2600, 6000, 1700}, AT_THE_END = {4, 4500, 9000, 2900};
    private static final double[] PATIENCE = {1.5, 1, 0.8};
    /**
     * So much sound since the last three words that are known (ms), and the reciter talks with someone: a silence in that
     * is no stop, and nothing is said until he recites again. Among 96 people who recited it never came to more than
     * 3.6 s, and once to 6.4 in 44 minutes of juz ʿAmma by many voices; in a chat it only grows.
     */
    private static final int TALKS = 5000;

    /** When there was no talk last (clock; -1: not yet). */
    public long recitedAt = -1;

    public final List<Moment> moments = new ArrayList<>();
    public final List<Pause> pauses = new ArrayList<>();
    /** Words put right by the reciter before anything was said («تدارك»). */
    public final List<Integer> caught = new ArrayList<>();
    /** Slips this level does not speak of. */
    public final List<Moment> quietly = new ArrayList<>();
    /** The moment being helped with, if any. */
    public Moment open;

    private final Level level;
    private final Words words;
    private int nextId = 1;
    /** The last word said, how long ago the voice stopped (ms), and when we were told (clock, ms). */
    private int last = -1;
    private long quiet, toldAt;
    /** The recitation's own time (frames). */
    private int now;
    private boolean placed, off, speaking, resting;
    /** The reciter's own silences, the latest ones: inside ayahs, and between them. */
    private final List<Long> breaths = new ArrayList<>(), rests = new ArrayList<>();
    /** The silence going on: after which word, how long it has become, and when it began (frames). */
    private int stoppedAfter = -1, stoppedAt;
    private long stopped = -1;
    /** When the last word came, when a voice of his last ended, and when the open moment's last rung was taken (clock); and how far the reciter had come then. */
    private long cameAt = -1, spokeAt = -1, rungAt;
    private int since = -1;
    /** Words given in a row with nothing said in between; and how many moments there had been when the last word was said. */
    private int givenInARow, answered;
    /** He talks with someone. */
    private boolean talks;

    public Sheikh(Level level, Words words) {
        this.level = level;
        this.words = words;
    }

    /** The slips each level speaks of; the others wait for the record. */
    private boolean speaksOf(int reason) {
        return reason == Listener.LEFT_OUT || reason == Listener.ANOTHER
            || reason == Listener.LETTER && level != Level.GENTLE
            || reason == Listener.VOWEL && level == Level.CONTEST;
    }

    /** How long this reciter is waited for, inside an ayah or at its end (ms). */
    public double patience(boolean afterAyah) {
        final int[] how = afterAyah ? AT_THE_END : INSIDE;
        return Math.min(how[2], Math.max(how[1], usual(afterAyah) * how[0])) * PATIENCE[level.ordinal()];
    }

    /** What the listener tells: what happened, and where the reciter is ({@code last}, a word, or -1). */
    public List<Act> news(List<Listener.Event> events, Listener.View view, int last, long clock) {
        final List<Act> acts = new ArrayList<>();
        follow(view, last, clock);
        for (Listener.Event e : events) {
            if (e.kind == Listener.PLACE) moved();
            else if (e.kind == Listener.SLIP) slipped(e, clock, acts);
            else if (e.kind == Listener.ELSEWHERE) slid(e, clock, acts);
            else if (e.kind == Listener.MENDED) mended(e.word);
            else if (e.kind == Listener.HIMSELF) caught.add(e.word);
            else if (e.kind == Listener.DONE) end(PASSED);
        }
        return acts;
    }

    /** Time passes: called a few times a second. {@code voice} tells that someone is speaking this very moment: then nothing is said. */
    public List<Act> tick(long clock, boolean voice, long still) {
        final List<Act> acts = new ArrayList<>();
        if (voice || speaking || resting || !placed) return acts;
        final long q = Math.min(still, quiet + (clock - toldAt));
        final Moment m = open;
        if (talks && (m == null || m.cause != STRAYED)) return acts;
        if (m == null) {
            if (!off && last >= 0 && !words.endsSurah(last) && q >= patience(breathes(last))) waiting(clock, acts);
        } else if (q >= (m.cause == SILENCE || m.rung > 1 ? NEXT_RUNG : A_BREATH) && clock - rungAt >= NEXT_RUNG) {
            climb(clock, acts);
        }
        return acts;
    }

    /** «ذكّرني»: help now, one rung at a time, the tap left out. */
    public List<Act> help(long clock) {
        final List<Act> acts = new ArrayList<>();
        if (speaking) return acts;
        resting = false;
        givenInARow = 0;
        if (open == null) {
            waiting(clock, acts);
            if (acts.isEmpty()) return acts;
            acts.clear();
        }
        climb(clock, acts);
        return acts;
    }

    /** A voice is sounding: the reciter is not heard, and time stands still. */
    public void speaks(boolean on, long clock) {
        speaking = on;
        if (on) return;
        quiet = 0;
        toldAt = clock;
        rungAt = clock;
        spokeAt = clock;
    }

    /** The sitting is over: what happened in it. Whoever stops after an ayah has most likely finished there, so what was waited for after their last word is no stop. */
    public List<Moment> over() {
        if (last < 0 || !words.endsAyah(last)) return moments;
        final List<Moment> out = new ArrayList<>();
        for (int i = 0; i < moments.size(); i++) if (i < answered || moments.get(i).cause != SILENCE) out.add(moments.get(i));
        return out;
    }

    // ── Where the reciter is ──

    private void follow(Listener.View view, int at, long clock) {
        now = view.now;
        placed = view.placed;
        off = view.off;
        talks = view.talk * 20 >= TALKS;
        if (!talks) recitedAt = clock;
        if (at >= 0 && at != last) {
            came(at);
            last = at;
            cameAt = clock;
        }
        // A word that has just come was said a moment ago. The listener may take a voice that sinks for the room's, but it is no silence.
        // And since he spoke himself, only the silence after him counts: the reciter was listening.
        long q = view.quiet * 20L;
        if (cameAt >= 0) q = Math.min(q, clock - cameAt + TOLD_AFTER);
        if (spokeAt >= 0) q = Math.min(q, Math.max(0, clock - spokeAt));
        // A silence that ended: usual, or longer than usual?
        if (stopped >= 0 && q < stopped) {
            final int word = words.next(stoppedAfter);
            // Only silences that nobody broke into tell how the reciter breathes.
            if (open == null && word >= 0) {
                final boolean end = breathes(stoppedAfter);
                if (stopped >= Math.max((end ? AT_THE_END : INSIDE)[3], usual(end) * 2)) pauses.add(new Pause(word, (int) stopped, stoppedAt));
                else {
                    final List<Long> mine = end ? rests : breaths;
                    mine.add(stopped);
                    if (mine.size() > 20) mine.remove(0);
                }
            }
            stopped = -1;
        }
        if (q >= 250 && at >= 0) {
            stopped = Math.max(q, stopped);
            stoppedAfter = at;
            stoppedAt = view.now - view.quiet;
        }
        quiet = q;
        toldAt = clock;
    }

    private boolean breathes(int word) {
        return words.endsAyah(word) || words.mayStop(word);
    }

    private long usual(boolean afterAyah) {
        final List<Long> mine = afterAyah ? rests : breaths;
        if (mine.size() < 4) return USUAL;
        final long[] s = new long[mine.size()];
        for (int i = 0; i < s.length; i++) s[i] = mine.get(i);
        Arrays.sort(s);
        return s[s.length >> 1];
    }

    /** A word was said. */
    private void came(int word) {
        answered = moments.size();
        givenInARow = 0;
        resting = false;
        final Moment m = open;
        if (m == null) return;
        if (m.cause != SLIPPED) {
            // Going on, or going back to gather the thread first: it is over with the word it was waiting for.
            if (word >= m.words[0]) end(m.rung == 3 ? GIVEN : MENDED);
        } else if (m.rung == 3 && word > m.last()) end(GIVEN);
        else if (word > since + PASSED_BY) end(PASSED);
    }

    // ── What happened ──

    private void slipped(Listener.Event e, long clock, List<Act> acts) {
        final boolean speaks = speaksOf(e.reason);
        final List<Moment> list = speaks ? moments : quietly;
        final Moment near = list.isEmpty() ? null : list.get(list.size() - 1);
        if (near != null && near.cause == SLIPPED && near.ending == 0 && Math.abs(near.at - e.at) <= ONE_MOMENT) {
            if (!near.has(e.word)) {
                near.words = Arrays.copyOf(near.words, near.words.length + 1);
                near.words[near.words.length - 1] = e.word;
                Arrays.sort(near.words);
            }
            return;
        }
        final Moment m = moment(SLIPPED, e.at, e.word);
        m.reason = e.reason;
        m.sound = e.sound;
        m.heard = e.heard;
        m.as = e.as;
        if (speaks) begin(m, clock, acts);
        else {
            m.id = nextId++;
            quietly.add(m);
        }
    }

    /** The reciter has gone on in another place. */
    private void slid(Listener.Event e, long clock, List<Act> acts) {
        final int next = words.next(last);
        if (next < 0) return;
        final Moment m = moment(STRAYED, e.at, next);
        m.there = e.word;
        begin(m, clock, acts);
    }

    /** Another recitation, or the reciter went on where they slid to. */
    private void moved() {
        end(MOVED);
        stopped = -1;
        givenInARow = 0;
    }

    private void mended(int word) {
        for (List<Moment> list : Arrays.asList(quietly, moments)) {
            for (int i = list.size() - 1; i >= 0; i--) {
                final Moment m = list.get(i);
                if (m.cause != SLIPPED || !m.has(word)) continue;
                if (m.ending == 0 || m.ending == PASSED) m.ending = m.rung == 3 ? GIVEN : MENDED;
                if (open == m) open = null;
                return;
            }
        }
    }

    // ── The ladder ──

    private static Moment moment(int cause, int at, int... words) {
        final Moment m = new Moment();
        m.cause = cause;
        m.at = at;
        m.words = words;
        return m;
    }

    /** The reciter has stopped before the next word. */
    private void waiting(long clock, List<Act> acts) {
        final int next = words.next(last);
        if (next >= 0) begin(moment(SILENCE, now, next), clock, acts);
    }

    private void begin(Moment m, long clock, List<Act> acts) {
        end(PASSED);
        m.id = nextId++;
        m.rung = 1;
        moments.add(m);
        open = m;
        rungAt = clock;
        since = Math.max(last, m.last());
        acts.add(new Act(TAP));
    }

    private void end(int how) {
        if (open != null && open.ending == 0) open.ending = how;
        open = null;
    }

    private void climb(long clock, List<Act> acts) {
        final Moment m = open;
        rungAt = clock;
        final int first = m.words[0];
        if (m.rung == 1) {
            m.rung = 2;
            final int[] before = new int[3];
            int n = 0;
            for (int w = first - 3; w < first; w++) if (w >= 0 && words.sameSurah(w, first - 1)) before[n++] = w;
            if (n > 0) {
                acts.add(new Act(RECALL, Arrays.copyOf(before, n)));
                return;
            }
        }
        if (m.rung == 2) {
            m.rung = 3;
            givenInARow++;
            acts.add(new Act(GIVE, Arrays.copyOf(m.words, Math.min(3, m.words.length))));
            return;
        }
        // Still silent after the word was given: the next, then a few at once, and then rest.
        if (givenInARow >= (words.passage() || !words.endsAyah(last) ? GIVES : 1)) {
            end(GIVEN);
            resting = true;
            acts.add(new Act(REST));
            return;
        }
        final int[] some = further(clock);
        if (some.length > 0) acts.add(new Act(GIVE, some));
    }

    /** The word after the one just given; and once more, three together. */
    private int[] further(long clock) {
        final int[] some = new int[givenInARow >= 2 ? 3 : 1];
        int n = 0, w = words.next(open.last());
        while (n < some.length && w >= 0 && (n == 0 || words.sameSurah(w, some[0]))) {
            some[n++] = w;
            w = words.next(w);
        }
        end(GIVEN);
        final int[] given = Arrays.copyOf(some, n);
        if (n == 0) return given;
        begin(moment(SILENCE, now, given), clock, new ArrayList<>());
        open.rung = 3;
        givenInARow++;
        return given;
    }
}
