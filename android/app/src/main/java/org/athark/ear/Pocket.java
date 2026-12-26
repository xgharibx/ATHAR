package org.athark.ear;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;

/**
 * «في جيبي»: a whole sitting by ear only, with no page. The listener tells, the sheikh decides, the reciter's voice
 * helps, and what happened is kept for the record. Nothing here listens, sounds or shows by itself, and time is told to
 * it, so an hour of it can be played in a test.
 *
 * The twin of src/hifz2/sitting.ts, without what only a page needs (how each word looks). Both play
 * tests/fixtures/hifz2/pocket.txt and must do the same. Everything is called from one thread.
 */
public final class Pocket {
    /** What a sitting can sound like, and what it asks of the ear. */
    public interface Hands {
        /** Say these words in the reciter's voice, then call {@link Pocket#said}. */
        void say(int[] words);
        void tap(boolean twice);
        void hush();
        /** The reciter's sound around this word may be needed soon. */
        void near(int word);
        /** Hear nothing for a while: the reciter's voice is sounding. */
        void deafen(boolean on);
        /** Let go of the microphone. */
        void rest();
        /** The sound around this frame may be asked for afterwards. */
        void keep(int word, int at);
    }

    public static final int LISTENING = 0, SPEAKING = 1, PAUSED = 2, DONE = 3;

    /** The room's echo of the reciter's voice (ms). */
    public static final int ECHO = 180;
    /** The end of a passage was said and the voice went on past it: it is over all the same (ms). */
    private static final int PAST = 3500;
    /** Something else is being recited: only when it has held this long, and until it has stopped this long (ms). */
    private static final int OFF = 1200, ON = 2500;
    /** So much sound may wait to be understood (ms). With more than this the ear is late, as on a busy phone. */
    private static final int LATE = 2500;
    /** This long without a voice, and the sitting is over (ms). */
    public static final int LEFT = 150_000;
    /** And this long without a recitation: people talk, and nobody recites any more (ms). */
    public static final int TALK = 300_000;

    // ── What the card shows ──

    public int phase = LISTENING;
    /** A call, or another app, has the microphone. */
    public boolean taken;
    public boolean placed, away, faint, resting;
    /** The first word of what is being recited, the last one said and the one waited for (-1: none yet). */
    public int first = -1, last = -1, next = -1;

    public final Sheikh sheikh;
    private final Quran q;
    private final int[][] ranges;
    private final boolean voice;
    private final Hands hands;
    private final Meter meter = new Meter();
    private final Steady steady;
    private final Set<Integer> given = new HashSet<>();
    /** How the listener last told of each word: the draft is made of it. */
    private final TreeMap<Integer, Byte> seen = new TreeMap<>();
    private final ArrayDeque<Sheikh.Act> pending = new ArrayDeque<>();
    private final List<Long> lost = new ArrayList<>();

    /** When it began by the phone's own clock (ms since 1970); by ours: when the first word was heard, how long the pauses were, and when the last one began. */
    public long startedAt;
    private long begunAt = -1, awayFor, awayAt = -1, overAt = -1, heardAt, waitsAt, saidAt = -1, offAt = -1, onAt = -1;
    /** The next place the reciter has led into already, and the one to lead into. */
    private int led = -1, turning = -1;
    private boolean noisy, recalling, ended;
    /** How much sound waited to be understood when the ear last told of anything, and when that was. */
    private long behind, newsAt = -1;
    /** When the reciter's voice stops echoing, and the ear opens again. */
    private long echoUntil = -1;

    /** {@code ranges}: stretches of words to recite in order, [from, to); null: from wherever the reciter begins. {@code stops}: the words after which the mushaf lets one stop. */
    public Pocket(Quran q, int[][] ranges, Sheikh.Level level, boolean voice, Stops stops, Hands hands) {
        this.q = q;
        this.ranges = ranges;
        this.voice = voice;
        this.hands = hands;
        steady = new Steady(this::next);
        sheikh = new Sheikh(level, new Sheikh.Words() {
            @Override public int next(int w) {
                return Pocket.this.next(w);
            }
            @Override public boolean endsAyah(int w) {
                return q.endsAyah(w);
            }
            @Override public boolean mayStop(int w) {
                return stops != null && stops.after(w);
            }
            @Override public boolean endsSurah(int w) {
                // In a passage, the end is where the passage ends.
                return ranges == null && q.endsAyah(w) && (w + 1 >= q.words || q.numberInSurah(q.ayahOf(w + 1)) == 1);
            }
            @Override public boolean sameSurah(int a, int b) {
                return same(a, b);
            }
            @Override public boolean passage() {
                return ranges != null;
            }
        });
        if (ranges != null) {
            placed = true;
            first = next = ranges[0][0];
        }
    }

    public interface Stops {
        boolean after(int word);
    }

    /** The next word of these stretches. */
    private int next(int w) {
        if (ranges == null) return w < 0 || w + 1 >= q.words ? -1 : w + 1;
        if (w < 0) return ranges.length > 0 ? ranges[0][0] : -1;
        for (int i = 0; i < ranges.length; i++) {
            if (w >= ranges[i][0] && w < ranges[i][1]) return w + 1 < ranges[i][1] ? w + 1 : i + 1 < ranges.length ? ranges[i + 1][0] : -1;
        }
        return -1;
    }

    private boolean same(int a, int b) {
        return a >= 0 && b >= 0 && a < q.words && b < q.words && q.surahOfAyah(q.ayahOf(a)) == q.surahOfAyah(q.ayahOf(b));
    }

    // ── Its life ──

    /** The microphone is open. {@code lead}: he says the words before the first place too. */
    public void begin(long clock, boolean lead) {
        heardAt = waitsAt = clock;
        if (voice && ranges != null) hands.near(ranges[0][0]);
        if (lead && ranges != null) lead(ranges[0][0], clock);
    }

    public void pause(long clock) {
        if (phase != LISTENING && phase != SPEAKING && !(phase == PAUSED && taken)) return;
        quiet();
        hands.rest();
        if (awayAt < 0) awayAt = clock;
        phase = PAUSED;
        taken = false;
    }

    /** The microphone is back. */
    public void resume(long clock) {
        if (phase != PAUSED) return;
        awayFor += clock - awayAt;
        awayAt = -1;
        heardAt = waitsAt = clock;
        sheikh.speaks(false, clock);
        hands.deafen(false);
        phase = LISTENING;
        taken = false;
    }

    /** A call takes the microphone, and gives it back. */
    public void call(boolean on, long clock) {
        if (ended) return;
        if (on) {
            quiet();
            if (awayAt < 0) awayAt = clock;
            phase = PAUSED;
            taken = true;
        } else if (phase == PAUSED && taken) resume(clock);
    }

    /** The voice stops, and nothing comes of it. */
    private void quiet() {
        pending.clear();
        echoUntil = -1;
        hands.hush();
    }

    /** Nothing more is heard, nothing more is said. What the ear still tells is taken in, for the record. */
    public void end(long clock) {
        if (ended) return;
        ended = true;
        if (awayAt >= 0) awayFor += clock - awayAt;
        awayAt = -1;
        if (overAt < 0) overAt = clock;
        quiet();
        phase = DONE;
    }

    /** How long the recitation took (ms), or has taken so far. */
    public long took(long clock) {
        if (begunAt < 0) return 0;
        final long over = overAt >= 0 ? overAt : awayAt >= 0 ? awayAt : clock;
        return Math.max(0, over - begunAt - awayFor);
    }

    /** What was recited as far as this side knows it: kept now and then, in case the phone closes the app in the middle. */
    public Listener.Recited draft() {
        final Listener.Recited r = new Listener.Recited();
        r.words = new int[seen.size()];
        r.at = new int[seen.size()];
        r.state = new byte[seen.size()];
        int i = 0;
        for (java.util.Map.Entry<Integer, Byte> e : seen.entrySet()) {
            r.words[i] = e.getKey();
            r.state[i++] = e.getValue();
        }
        return r;
    }

    /** Has anything been recited? */
    public boolean begun() {
        return begunAt >= 0;
    }

    // ── What the reciter may ask ──

    /** «ذكّرني». */
    public void help(long clock) {
        if (phase == LISTENING) act(sheikh.help(clock), clock);
    }

    // ── What the ear tells ──

    /** The voice's level, 0 to 1, about ten times a second. */
    public void level(double level, long clock) {
        meter.add(level, clock);
    }

    /** What happened, and where the reciter is. {@code behind}: how much sound was heard and is not understood yet (ms). */
    public void news(List<Listener.Event> events, Listener.View view, int behind, long clock) {
        // What was heard and is not understood yet counts as silence only as far as it was one.
        final long told = clock - Math.max(0, Math.min(behind, meter.quietFor(clock)));
        final int heard = view.last >= 0 ? view.words[view.last] : -1;
        boolean certain = false, done = false;
        for (Listener.Event e : events) {
            certain |= e.kind == Listener.PLACE;
            done |= e.kind == Listener.DONE;
        }
        final int at = steady.at(heard < q.words ? heard : -1, clock, certain);
        final boolean opens = heard >= q.words;
        final List<Listener.Event> mine = new ArrayList<>();
        for (Listener.Event e : events) {
            if (e.kind == Listener.SLIP && given.contains(e.word)) continue;
            // The isti'adha stands in an-Nahl as well, and the basmala in an-Naml: whoever says them has gone nowhere.
            if (e.kind == Listener.ELSEWHERE && (opens || goesPast(e.word))) continue;
            mine.add(e);
        }
        final List<Sheikh.Act> acts = sheikh.news(mine, view, at == heard || in(view.words, at) ? at : -1, told);
        for (Listener.Event e : mine) if (e.kind == Listener.SLIP || e.kind == Listener.UNCLEAR) hands.keep(e.word, e.at);
        if (at != last || view.quiet == 0) heardAt = clock;
        if (at >= 0 && begunAt < 0) begunAt = clock;
        if (at != last) saidAt = clock;
        if (view.off) {
            onAt = -1;
            if (offAt < 0) offAt = clock;
        } else if (offAt >= 0) {
            if (onAt < 0) onAt = clock;
            if (at != last || clock - onAt > ON) offAt = -1;
        }
        for (int i = 0; i < view.words.length; i++) {
            final int w = view.words[i];
            if (w < q.words && (view.state[i] != Listener.COMING || seen.containsKey(w))) seen.put(w, view.state[i]);
        }
        if (ended) return;
        noisy = view.noisy;
        this.behind = behind;
        newsAt = clock;
        for (Listener.Event e : mine) if (e.kind == Listener.UNCLEAR) lost.add(clock);
        if (voice && at >= 0 && at != last) hands.near(at);
        placed = ranges != null || view.placed && at >= 0;
        if (ranges == null && view.from >= 0) first = view.from;
        last = at;
        next = next(at);
        away = offAt >= 0 && clock - offAt > OFF;
        turning = ranges != null && at >= 0 && next >= 0 && next != at + 1 ? next : -1;
        faint = lost.size() > 1 && clock - lost.get(lost.size() - 2) < 45_000;
        if (!given.contains(at) && view.quiet == 0) resting = false;
        if (done || ranges != null && at >= 0 && next < 0 && clock - saidAt > PAST) {
            overAt = clock;
            phase = DONE;
            return;
        }
        act(acts, clock);
    }

    private static boolean in(int[] list, int x) {
        for (int w : list) if (w == x) return true;
        return false;
    }

    /** Whoever goes on reciting past the end of a place has not strayed. */
    private boolean goesPast(int word) {
        final int at = steady.word;
        return ranges != null && at >= 0 && next(at) != at + 1 && word > at && word - at < 40;
    }

    /** Is there a voice that was heard and is not understood yet? Until it is, the silence after it says nothing: the word that is waited for may have been said. */
    private boolean late(long clock) {
        final long waits = newsAt < 0 ? 0 : behind + clock - newsAt;
        return waits > LATE && (noisy || !meter.heard() || waits > meter.quietFor(clock));
    }

    /** Time passes: five times a second. */
    public void tick(long clock) {
        wake(clock);
        if (phase != LISTENING) return;
        // Where it is not quiet, only the listener knows whose voice it is.
        final long still = noisy ? Long.MAX_VALUE : meter.quietFor(clock);
        final boolean speaks = still < 300;
        final boolean late = late(clock);
        if (turning >= 0 && led != turning) {
            if (!speaks && !late && meter.quietFor(clock) > 700) lead(turning, clock);
        } else act(sheikh.tick(clock, speaks, late ? 0 : still), clock);
        final long recited = Math.max(waitsAt, sheikh.recitedAt);
        if (phase == LISTENING && (clock - heardAt > LEFT || clock - recited > TALK)) {
            overAt = clock - recited > TALK ? recited : heardAt;
            phase = DONE;
        }
    }

    // ── What the sheikh does ──

    /** From one place to the next, the reciter says the words before it, and you go on. It is no alert. */
    private void lead(int next, long clock) {
        if (led == next) return;
        led = next;
        final int[] before = new int[3];
        int n = 0;
        for (int w = next - 3; w < next; w++) if (w >= 0 && same(w, next)) before[n++] = w;
        if (voice && n > 0) speak(Arrays.copyOf(before, n), false, clock);
    }

    private void act(List<Sheikh.Act> acts, long clock) {
        if (phase != LISTENING) return;
        pending.addAll(acts);
        go(clock);
    }

    private void go(long clock) {
        while (phase == LISTENING && !pending.isEmpty()) {
            final Sheikh.Act a = pending.poll();
            if (a.kind == Sheikh.TAP) hands.tap(false);
            else if (a.kind == Sheikh.REST) resting = true;
            else {
                if (a.kind == Sheikh.GIVE) for (int w : a.words) given.add(w);
                if (voice) speak(a.words, a.kind == Sheikh.RECALL, clock);
                else hands.tap(a.kind == Sheikh.RECALL);
            }
        }
        if (phase != LISTENING && phase != SPEAKING) pending.clear();
    }

    private void speak(int[] words, boolean recall, long clock) {
        sheikh.speaks(true, clock);
        hands.deafen(true);
        phase = SPEAKING;
        recalling = recall;
        hands.say(words);
    }

    /** The reciter's voice has ended. {@code ok}: it was heard; if not, a knock takes its place. */
    public void said(boolean ok, long clock) {
        if (phase != SPEAKING || echoUntil >= 0) return;
        if (!ok && sheikh.open != null) hands.tap(recalling);
        echoUntil = clock + ECHO;
    }

    /** When {@link #wake} has something to do, or -1. */
    public long due() {
        return echoUntil;
    }

    /** The echo of the reciter's voice is over: the ear opens again. */
    public void wake(long clock) {
        if (echoUntil < 0 || clock < echoUntil) return;
        echoUntil = -1;
        sheikh.speaks(false, clock);
        heardAt = waitsAt = clock;
        if (phase != SPEAKING) return;
        hands.deafen(false);
        phase = LISTENING;
        go(clock);
    }
}
