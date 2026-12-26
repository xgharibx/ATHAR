package org.athark.ear;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * The listener. It takes the model's sounds as they come, follows the reciter, judges each word once it has settled,
 * and tells what is worth telling: where the reciter is, a word left out or said wrongly, a slip into another place, a
 * silence. Before it tells of a slip it listens to that moment again, and of a changed word twice; the slip must still
 * be there each time.
 */
public final class Listener {
    /**
     * The same moment heard again, more carefully: frames [from, to), or null when it cannot be. Each {@code view} of
     * it is a little different.
     */
    public interface Second {
        float[] again(int from, int to, int view);
    }

    /**
     * HIMSELF: a word said wrongly that the reciter went back for and said rightly, before anything was told. UNCLEAR:
     * something was wrong there, but it was heard too poorly to blame anyone.
     */
    public static final int PLACE = 1, SLIP = 2, MENDED = 3, ELSEWHERE = 4, WAITING = 5, DONE = 6, SPARED = 7, HIMSELF = 8,
            UNCLEAR = 9;
    public static final int LEFT_OUT = 1, ANOTHER = 2, LETTER = 3, VOWEL = 4;
    /**
     * Why a place is told: the first one; another recitation begun after a pause or after the isti'adha; or a slide
     * into another place in the flow.
     */
    public static final int FIRST = 0, ANEW = 1, ASTRAY = 2;

    /** Something that happened. Times are in frames of 20 ms: {@code at} in the recitation, {@code now} when it was told. */
    public static final class Event {
        public int kind, word, reason, at, now;
        /** For a changed word: the sound asked for, the one heard, and all the word's sounds as they were said. */
        public int sound, heard;
        public byte[] as;
        @Override public String toString() {
            return kind + " " + word + " " + reason + " " + at + " " + now;
        }
    }

    /** How a word stands on the page. */
    public static final byte COMING = 0, SAID = 1, SAID_JUST_NOW = 2, WRONG = 3, MISSED = 4, WAS_MENDED = 5, VAGUE = 6;

    /** What the page shows. */
    public static final class View {
        /** The words in sight, by their place in the Quran, and how each one stands. */
        public int[] words = new int[0];
        public byte[] state = new byte[0];
        /** The word just said, by its place among them. */
        public int now, last = -1;
        /** The first word of this recitation, by its place in the Quran; -1 before it has begun. */
        public int from = -1;
        /** Is it known where the reciter is? If not yet: the places it could be, when the same words stand in several. */
        public boolean placed;
        public int[] maybe = new int[0];
        public boolean off, noisy;
        /** How long the reciter has been silent (frames). */
        public int quiet;
        /**
         * How much sound there has been since the last three words that are known, or since the first (frames). It stays
         * small for whoever recites, also when he says his last words again and again; whoever talks makes it grow.
         */
        public int talk;
    }

    /**
     * A stretch as it was recited: each of its words in order, when it was first said (frames, -1 if it was not), and
     * how it stood at the end. And the walk itself, for whoever keeps the sound: word after word as it was said, also
     * what was said twice; its place in the Quran (the isti'adha and the basmala come after the last word), when it
     * began, and how it was: 0 not judged, 1 right, more than that not as it is.
     */
    public static final class Recited {
        public int[] words, at;
        public byte[] state;
        public int[] word = new int[0], time = new int[0];
        public byte[] verdict = new byte[0];
    }

    /** The rules of when to speak, in frames of 20 ms. */
    public static final class Manner {
        public int hold = 2, beyond = 2, leap = 2, settle = 20, silence = 80, silenceAtEnd = 200, lost = 100, begin = 60;
        public int rest = 60, patience = 50, pause = 90, anew = 150, move = 40, follow = 400;
        /**
         * How many times a moment is heard again before a changed word is told. Once is enough for a word left out: a
         * second time never cleared one.
         */
        public int views = 2;
        public double evidence = 5;
        /** How unsure the hearing may be before nobody is blamed (natural log). */
        public double murk = 0.25, noisy = 0.04, strict = -0.25;
        /** By how much quieter than the reciter another voice is, and by how much louder a nearer one (decibels). */
        public double quieter = 8, nearer = 6;
    }

    private static final int RING = 6000, C = Sounds.CLASSES;
    private final Quran quran;
    private final Atlas atlas;
    private final Aside aside;
    private final Follower follower, small;
    private final Judge judge = new Judge();
    private Evidence evidence;
    private final Evidence table;
    public final Manner manner;
    /** How this person speaks, from earlier sittings. */
    public Evidence.Habits habits;
    Second second;
    /** How loud each frame is (decibels). */
    public interface Loud {
        float at(int frame);
    }
    Loud loud;

    private final Road road;
    private final float[] ring = new float[RING * C], level = new float[RING];
    /** How loud this reciter's right words are; and the loudest sound so far, until some are known. */
    private double own = Double.NaN, loudest = -99;
    private int now, lastSound = -1, firstSound = -1;
    /** How many frames of sound there have been, all in all, and how many there had been at each frame. */
    private int sounds;
    private final int[] soundsAt = new int[RING];
    private boolean anywhere;
    private int[] passage = new int[0];
    private Stretch s;
    private int offSince = -1;
    private boolean offTold;
    private int waitedAt = -1;
    private boolean done;
    private final ArrayDeque<Event> events = new ArrayDeque<>();
    private volatile View view = new View();
    /** The stretches left behind when the reciter moved to another place. */
    private final List<Recited> past = new ArrayList<>();
    private int noisyAt = -1;
    private boolean noisyNow;

    public Listener(Quran quran, Atlas atlas, Evidence table, Follower.Costs costs, Manner manner) {
        this.table = table;
        evidence = table.fresh(null);
        this.quran = quran;
        this.atlas = atlas;
        aside = new Aside(quran);
        this.manner = manner;
        follower = new Follower(quran, costs);
        small = new Follower(quran, costs);
        road = new Road(quran);
    }

    /** Listen to these words, in this order. */
    public void passage(int[] words) {
        anywhere = false;
        passage = words;
        fresh();
        s = stretch(words, 0, words.length);
        s.open(follower, now);
        show(null, 0, NONE);
    }
    /**
     * The same reciter, and other words to say now: a lesson's next turn. What was learned of
     * the voice stays, how loud it is and how it says each sound.
     */
    public void turnTo(int[] words) {
        final double loud = own, most = loudest;
        final Evidence learned = evidence;
        passage(words);
        own = loud;
        loudest = most;
        evidence = learned;
    }
    /** «قلتُها صحيحة»: from now on this is how they say that sound. */
    public void believe(int sound, int heard) {
        evidence.believe(sound, heard);
    }
    /** Listen from wherever the reciter begins. */
    public void anywhere() {
        anywhere = true;
        passage = new int[0];
        fresh();
        s = null;
    }
    /** The place was wrong: look for it again from what is said from now on. */
    public void lookAgain() {
        if (!anywhere) return;
        leave();
        s = null;
        firm = offTold = false;
        begins = offSince = strayedTo = firstSound = since = -1;
        show(null, 0, NONE);
    }

    /** Keep what was recited on the stretch being left. */
    private void leave() {
        if (s != null && (firm || !anywhere) && s.n > 0) past.add(recitedOn(s));
    }

    private Stretch stretch(int[] own, int lo, int hi) {
        final Stretch x = new Stretch(road, own, lo, hi);
        x.onRight = this::heardRight;
        return x;
    }

    private void fresh() {
        own = Double.NaN;
        loudest = -99;
        since = begins = strayedTo = -1;
        firm = announced = false;
        offSince = -1;
        offTold = false;
        waitedAt = -1;
        done = false;
        firstSound = -1;
        lastSound = -1;
        sounds = 0;
        past.clear();
        evidence = table.fresh(habits);
    }

    public View view() {
        return view;
    }

    /** New settled sounds: {@code n} frames of {@code lp} from frame {@code skip}. */
    public void hear(float[] lp, int skip, int n) {
        for (int i = 0; i < n; i++) {
            final int t = now + i, at = (skip + i) * C;
            System.arraycopy(lp, at, ring, t % RING * C, C);
            level[t % RING] = loud == null ? 0 : loud.at(t);
            if (top(lp, at) != 0) loudest = Math.max(loudest - 0.01, near(t));
            if (top(lp, at) != 0 && mine(t)) {
                if (firstSound < 0 || t - lastSound > manner.pause) {
                    latest = t - 5;
                    if (anywhere && s != null && begins < 0) {
                        begins = latest;
                        beganAfter = s.n - 1;
                        rested = t - lastSound;
                        announced = false;
                    }
                }
                lastSound = t;
                sounds++;
                if (firstSound < 0) firstSound = t;
            }
            soundsAt[t % RING] = sounds;
            if (s != null) follower.step(lp, at);
        }
        now += n;
        if (anywhere && s != null) nearer();
        if (s == null) place();
        else {
            walk();
            judgeSettled();
            if (anywhere) {
                if (!firm) confirm();
                else if (begins >= 0) resume();
            }
            if (!anywhere || firm) decide();
            wander();
        }
        silence();
        if (s != null) {
            s.along(follower);
            if (follower.records() > 60_000) follower.tidy();
        }
        show(null, 0, NONE);
    }

    /**
     * The newest sounds, not settled yet: only to show words sooner, and only those that simply go on from the last one. A
     * step back or a leap waits until it is settled.
     */
    public void peek(float[] lp, int skip, int n) {
        if (s == null || n <= 0) return;
        follower.save();
        for (int i = 0; i < n; i++) follower.step(lp, (skip + i) * C);
        int r = follower.look(false), n0 = 0;
        final int[] seen = new int[64], form = new int[64], time = new int[64];
        for (; r >= 0 && n0 < seen.length && (s.n == 0 || follower.idOf(r) > s.id[s.n - 1]); r = follower.before(r)) {
            seen[n0] = follower.slotOf(r);
            form[n0] = follower.formOf(r);
            time[n0++] = follower.timeOf(r);
        }
        follower.restore();
        // The newest first, as they are shown.
        final int[] more = new int[n0];
        int k = 0, at = s.n > 0 ? s.slot[s.n - 1] : -1;
        for (int i = n0 - 1; i >= 0 && (at < 0 || seen[i] == at + 1); i--) {
            at = seen[i];
            k++;
        }
        for (int i = 0; i < k; i++) more[i] = seen[n0 - k + i];
        // The words said last, in their order, and where the last of them ends.
        final int first = Math.max(0, s.n - 8), all = s.n - first + k;
        final int[] q = new int[all], f = new int[all], t = new int[all + 1];
        for (int i = first; i < s.n; i++) {
            q[i - first] = s.slot[i];
            f[i - first] = s.form[i];
            t[i - first] = s.time[i];
        }
        for (int i = 0; i < k; i++) {
            q[s.n - first + i] = seen[n0 - 1 - i];
            f[s.n - first + i] = form[n0 - 1 - i];
            t[s.n - first + i] = time[n0 - 1 - i];
        }
        t[all] = n0 > k ? time[n0 - 1 - k] : now + n;
        show(more, k, plainly(q, f, t, lp, skip));
    }

    /**
     * Which of the words said last were heard sound by sound? They come back on the page at once. A word that was said
     * otherwise has a sound that is missing: it waits to be judged, and is never shown before it is asked for. `lp` has the
     * sounds that are not settled yet.
     */
    private int[] plainly(int[] slot, int[] form, int[] time, float[] lp, int skip) {
        final int[] out = new int[slot.length];
        int found = 0;
        for (int j = 0; j < slot.length; j++) {
            final int k = slot[j];
            if (s.plain[k] || s.right[k] > 0 || s.free(k) || time[j] < now - RING + 10) continue;
            final int w = s.word(k);
            if (w >= quran.words) continue;
            final int a = Math.max(0, time[j] - 3), b = Math.min(time[j + 1], a + 750);
            if (b <= a) continue;
            final float[] part = new float[(b - a) * C];
            for (int t = a; t < b; t++) {
                if (t < now) System.arraycopy(ring, t % RING * C, part, (t - a) * C, C);
                else System.arraycopy(lp, (skip + t - now) * C, part, (t - a) * C, C);
            }
            final int f = w * 4 + form[j];
            final Judge.Heard[] h = judge.sounds(part, quran.sounds, quran.formAt[f], quran.formLength[f], 0, b - a);
            if (h == null) continue;
            boolean plain = true;
            for (Judge.Heard x : h) plain &= x.sure > PLAIN;
            if (!plain) continue;
            // What is not settled yet is only shown; it is looked at again once it is.
            if (time[j] < now) s.plain[k] = true;
            out[found++] = k;
        }
        return Arrays.copyOf(out, found);
    }

    /** A word may be shown before it is judged when none of its sounds was heard less surely than this (natural log). */
    private static final double PLAIN = -1.2;
    /**
     * A word that is neither plain nor judged is shown all the same after this long; one that is doubted waits longer
     * (frames).
     */
    private static final int LATE = 150, LATER = 400;
    private static final int[] NONE = new int[0];
    private static final float[] SILENCE = new float[C];
    static {
        Arrays.fill(SILENCE, -12);
        SILENCE[0] = 0;
    }
    /** The loudest within a tenth of a second or so: a quiet letter stands beside its vowel. */
    private double near(int t) {
        double m = -99;
        for (int i = Math.max(0, Math.max(t - 6, now - RING + 1)); i <= t; i++)
            m = Math.max(m, level[i % RING]);
        return m;
    }
    private double nearBoth(int t, int to) {
        double m = -99;
        for (int i = Math.max(0, t - 6); i <= Math.min(to - 1, t + 6); i++)
            m = Math.max(m, level[i % RING]);
        return m;
    }
    /** Are quieter voices left out? Only where it is not quiet: whoever is alone may speak softly, or move away from the phone. */
    private boolean apart() {
        return manner.quieter > 0 && loud != null && noisy();
    }
    /** Is this the reciter's own voice, or someone's farther away? */
    private boolean mine(int t) {
        return !apart() || near(t) > (Double.isNaN(own) ? loudest : own) - manner.quieter;
    }

    private static int top(float[] lp, int at) {
        int m = 0;
        for (int c = 1; c < C; c++)
            if (lp[at + c] > lp[at + m]) m = c;
        return m;
    }

    /** Frames [a, b) of what was heard, in one piece. */
    private float[] frames(int a, int b) {
        float[] o = new float[(b - a) * C];
        for (int t = a; t < b; t++) System.arraycopy(ring, t % RING * C, o, (t - a) * C, C);
        return o;
    }

    // ——— Where? ———

    /** The first frame of what has no place yet, or of the stretch being walked. */
    private int since = -1;
    /** Of the last search: how many sounds were looked for, and whether they were everything said since then. */
    private int searched;
    private boolean whole;
    private List<Atlas.Place> found = new ArrayList<>();
    /** A place found from a few words holds only when more words agree; until then nothing is told as a slip. */
    private boolean firm;
    private int placedAt, came;
    /** When the reciter began again after a pause, until it is known where; and the last entry of the walk before it. */
    private int begins = -1, beganAfter, rested;
    /** The isti'adha or the basmala was said since then. */
    private boolean announced;
    /** When a slide into another place was told, and which place. */
    private int strayed, strayedTo = -1;
    /** When sound last came after a pause. */
    private int latest;
    private static final int BACK = 2500;

    private void place() {
        if (firstSound < 0) return;
        if (since < 0) since = Math.max(0, firstSound - 5);
        if (now - firstSound < manner.begin) return;
        final Atlas.Place p = search();
        if (p != null) settleAt(p, FIRST);
    }

    /**
     * A clearly louder voice for two seconds, where it is not quiet: until now it was someone farther away who was
     * followed. Whoever is nearer is the reciter.
     */
    private void nearer() {
        if (manner.quieter <= 0 || Double.isNaN(own) || now < 120 || !noisy()) return;
        int n = 0, over = 0, first = -1;
        for (int t = Math.max(0, now - 150); t < now; t++) if (top(ring, t % RING * C) != 0) {
            n++;
            if (near(t) > own + manner.nearer) {
                over++;
                if (first < 0) first = t;
            }
        }
        if (n < 25 || over < 0.7 * n) return;
        while (first > Math.max(0, now - 500) && near(first - 1) > own + manner.nearer / 2) first--;
        s = null;
        firm = false;
        own = Double.NaN;
        loudest = -99;
        since = Math.max(0, first - 5);
        firstSound = latest = first;
        begins = -1;
        offTold = false;
        offSince = strayedTo = -1;
    }

    /** The sounds of frames [a, b), each once, without those of a voice farther away. */
    private int heard(int a, int b, byte[] line, int[] when) {
        final float[] lp = frames(a, b);
        if (apart()) {
            final double least = (Double.isNaN(own) ? loudest : own) - manner.quieter;
            for (int t = a; t < b; t++)
                if (nearBoth(t, b) <= least) System.arraycopy(SILENCE, 0, lp, (t - a) * C, C);
        }
        return Atlas.line(lp, 0, b - a, line, when);
    }

    /**
     * Look for what was said since the last pause, then for the last eight seconds; if they could be two places, for
     * the last sixteen. What is only said around a recitation is set aside for good.
     */
    private Atlas.Place search() {
        since = Math.max(since, now - BACK);
        final byte[] line = new byte[800];
        final int[] when = new int[800];
        final int n = heard(since, now, line, when);
        int k = aside.in(line, n);
        if (k > 0) {
            final int t = k < n ? since + when[k] - 2 : now;
            for (int i = 0; i < n; i++) when[i] += since - t;
            since = t;
        }
        if (aside.still) return null;
        final int all = k;
        int before = -1;
        searched = 0;
        for (int last : new int[] { Math.min(400, now - latest), 400, 800 }) {
            k = all;
            while (k < n && when[k] < now - since - last) k++;
            if (k == before) continue;
            before = k;
            if (n - k < 8) continue;
            searched = n - k;
            whole = k == all;
            final List<Atlas.Place> f = found = atlas.find(Arrays.copyOfRange(line, k, n), searched, 6);
            if (Atlas.sure(f, searched) && !aside.twin(f.get(0))) return f.get(0);
        }
        return null;
    }

    /**
     * Does what was said before the last pause belong right before this place? Then the recitation began there, and
     * only now is it known where.
     */
    private boolean joins(Atlas.Place p) {
        final int from = Math.max(since, latest - 600);
        final byte[] line = new byte[300];
        final int n = heard(from, latest, line, null);
        if (n < 8) return false;
        for (Atlas.Place x : atlas.find(line, n, 6))
            if (x.cost < 0.35 && x.from >= p.from - 90 && x.to <= p.from + 3) return true;
        return false;
    }

    private void settleAt(Atlas.Place p, int how) {
        if (latest > since + 60 && now - latest > 20 && !joins(p)) {
            since = latest;
            whole = true;
        }
        final Stretch a = stretch(null, Math.max(0, road.placeOf[p.from] - (whole ? 12 : 70)), road.words.length);
        a.openNear(follower, since, road.placeOf[p.from], !whole);
        for (int t = since; t < now; t++) follower.step(ring, t % RING * C);
        leave();
        s = a;
        offSince = -1;
        offTold = false;
        waitedAt = begins = -1;
        firm = false;
        placedAt = now;
        came = how;
        walk();
        judgeSettled();
        int b = s.begun();
        while (b >= 0 && b < s.n && s.free(s.slot[b])) b++;
        if (b >= s.n) b = -1;
        int w = b >= 0 ? s.word(s.slot[b]) : p.from;
        if (b < 0) {
            for (int d = 1; d <= 4 && !quran.opensAyah(w); d++) {
                if (quran.opensAyah(p.from + d)) w = p.from + d;
                else if (p.from >= d && quran.opensAyah(p.from - d)) w = p.from - d;
            }
        }
        tell(PLACE, w, how, since);
    }

    /** Look for the place again as more is said: does it hold, or was it another? */
    private void confirm() {
        if (now - placedAt > 500) {
            firm = true;
            s.holds();
            return;
        }
        final Atlas.Place p = search();
        if (p == null || searched < 28 && now - lastSound < 100) return;
        if (here(p)) {
            firm = true;
            s.holds();
        } else settleAt(p, came);
    }

    /**
     * After a pause the reciter goes on, goes back a little, or begins something else. The next words are looked for in
     * the whole Quran too, and until it is known, nothing said since the pause is judged.
     */
    private void resume() {
        if (s.n == 0) return;
        // Four words in a row, not far from where the pause was: that is here.
        if (s.time[s.n - 1] >= begins - 10 && s.free(s.slot[s.n - 1]) && s.n > 1 && s.free(s.slot[s.n - 2]))
            announced = true;
        int run = s.free(s.slot[s.n - 1]) ? 0 : 1;
        while (run > 0 && run < 4 && !s.free(s.slot[s.n - run - 1 < 0 ? 0 : s.n - run - 1]) && s.n - run > 0
                && s.slot[s.n - run] == s.slot[s.n - run - 1] + 1 && s.time[s.n - run - 1] >= begins - 10)
            run++;
        final int from = s.slot[s.n - Math.max(1, run)], before = beganAfter >= 0 && beganAfter < s.n ? s.slot[beganAfter] : from;
        final boolean near = from - before <= 3 && before - from <= 60;
        if (near && run >= 4) {
            begins = -1;
            return;
        }
        // Two or three so far: most likely going on. Wait for the next.
        if (near && run >= 2 && !s.off) return;
        if (now - begins > 1000 && !s.off && run >= 3) {
            begins = -1;
            return;
        }
        if (now - begins > BACK) begins = now - BACK;
        if (now - begins < manner.begin) return;
        final int keep = since;
        since = begins;
        final Atlas.Place p = search();
        announced |= since > begins;
        final boolean said = announced;
        if (p == null) {
            begins = since;
            since = keep;
            return;
        }
        if (here(p)) {
            final int b = begins;
            begins = -1;
            // Here, but only after the isti'adha or the basmala and further on: another recitation, not words left out.
            since = keep;
            if (said) for (int i = 1; i < s.n; i++) if (s.time[i] >= b - 5) {
                if (s.slot[i] - s.far[i - 1] > 3) {
                    s.since = s.time[i];
                    tell(PLACE, s.word(s.slot[i]), ANEW, s.time[i]);
                }
                break;
            }
            return;
        }
        if (fitsHere(p, beganAfter)) {
            since = keep;
            return;
        }
        boolean opens = false;
        for (int d = -3; d <= 3; d++) opens |= p.from + d >= 0 && quran.opensAyah(p.from + d);
        moved(p, begins, keep, said || opens && rested >= manner.anew);
    }

    /**
     * Another place. A new recitation moves the page there. A slide in the flow is told, and the page stays where it
     * was, as a sheikh's finger would: most come back. Whoever goes on there is followed.
     */
    private void moved(Atlas.Place p, int from, int keep, boolean anew) {
        if (anew || s.n - Math.max(0, s.begun()) < 12) {
            settleAt(p, anew ? ANEW : ASTRAY);
            return;
        }
        if (!offTold) {
            offTold = true;
            since = keep;
            if (strayedTo >= 0 && Math.abs(p.from - strayedTo) < 20 && now - strayed < 1000) return;
            strayed = now;
            strayedTo = p.from;
            tell(ELSEWHERE, p.from, 0, from);
            return;
        }
        if (now - strayed < manner.follow) {
            since = keep;
            return;
        }
        settleAt(p, ASTRAY);
    }

    /**
     * The words fit another place best, but nearly as well right after what was said before: then the reciter most
     * likely goes on, and it is better to wait.
     */
    private boolean fitsHere(Atlas.Place p, int entry) {
        if (s.n == 0) return false;
        final int e = s.slot[Math.max(0, Math.min(entry, s.n - 1))];
        for (Atlas.Place x : found) {
            if (x.cost >= p.cost + 0.25) continue;
            for (int k = Math.max(Stretch.OPENING, e - 60); k <= Math.min(s.total - 1, e + 12); k++) {
                final int w = s.word(k);
                if (w >= x.from && w <= x.to) return true;
            }
        }
        return false;
    }

    /** Is the walk now where the atlas says? */
    private boolean here(Atlas.Place p) {
        if (s.n == 0) return false;
        for (int i = s.n - 1; i >= Math.max(0, s.n - 3); i--) {
            final int w = s.word(s.slot[i]);
            if (w >= p.from - 3 && w <= p.to + 3) return true;
        }
        return false;
    }

    /**
     * Saying something that is not here: is it another place? It is looked for once two seconds of sound went by
     * without a right word followed by its own next one.
     */
    private void wander() {
        final int solid = s.solid();
        if (anywhere && (solid < 0 || begins >= 0)) return;
        final int from = Math.max(solid, Math.max(since, 0));
        if (from != offSince) {
            offSince = from;
            if (now - lastSound < 60 && now - from < 30) offTold = false;
        }
        if (offTold && !anywhere || lastSound - from < manner.lost || now - lastSound > 60) return;
        final int before = since;
        since = from;
        final Atlas.Place p = search();
        final int began = since;
        if (p == null || here(p) || fitsHere(p, s.firstAfter(from) - 1)) {
            since = before;
            return;
        }
        if (anywhere) {
            moved(p, from, before, began > from);
            return;
        }
        since = before;
        boolean here = false;
        for (int w : passage) if (w >= p.from && w <= p.to) {
            here = true;
            break;
        }
        if (!here) {
            offTold = true;
            tell(ELSEWHERE, p.from, 0, from);
        }
    }

    /** Before words are told as left out: were the words since then said in another place altogether? */
    private boolean elsewhere(int from) {
        final int before = since;
        since = Math.max(from, now - 400);
        final Atlas.Place p = search();
        if (p == null || here(p) || fitsHere(p, s.firstAfter(from) - 1)) {
            since = before;
            return false;
        }
        if (anywhere) {
            moved(p, from, before, false);
            return true;
        }
        since = before;
        for (int w : passage)
            if (w >= p.from && w <= p.to) return false;
        if (!offTold) {
            offTold = true;
            offSince = from;
            tell(ELSEWHERE, p.from, 0, from);
        }
        return true;
    }

    // ——— The walk so far ———

    private int[] stack = new int[256];

    private void walk() {
        int r = follower.look(false), top = 0, keep = 0;
        s.off = follower.offText();
        s.rest = follower.resting();
        for (int x = r; x >= 0; x = follower.before(x)) {
            int i = Arrays.binarySearch(s.id, 0, s.n, follower.idOf(x));
            if (i >= 0) {
                keep = i + 1;
                break;
            }
            if (top == stack.length) stack = Arrays.copyOf(stack, top * 2);
            stack[top++] = x;
        }
        while (s.n > keep) s.unsay();
        while (top > 0) {
            int x = stack[--top];
            s.say(follower.slotOf(x), follower.formOf(x), follower.timeOf(x), follower.howOf(x), follower.idOf(x), soundsAt[Math.max(0, follower.timeOf(x)) % RING]);
        }
    }

    private void judgeSettled() {
        evidence.other = noisy() ? manner.strict : -2.5;
        for (int i = Math.max(0, s.n - 60); i < s.n; i++) {
            if (s.verdict[i] != 0) continue;
            boolean settled = i + 2 < s.n || i + 1 < s.n && now - s.time[i + 1] >= manner.settle
                    || i + 1 == s.n && s.rest && now - lastSound >= manner.rest;
            if (!settled) continue;
            int slot = s.slot[i], w = s.word(slot);
            if (w >= quran.words) {
                s.judged(i, 1, null);
                continue;
            }
            int a = s.time[i], b = Math.min(i + 1 < s.n ? s.time[i + 1] : now, a + 750);
            if (a < now - RING + 10) {
                s.judged(i, 1, null);
                continue;
            }
            final int early = i > 0 ? Math.max(0, Math.min(Math.min(24, a - now + RING - 2), a - s.time[i - 1] - 2)) : 0;
            final float[] part = frames(a - early, Math.max(a + 1, b));
            final int[] at = { early };
            Judge.Heard[] h = lay(part, w * 4 + s.form[i], at, early + Math.max(1, b - a));
            int[] before = edge(i - 1, i, true), after = edge(i + 1, i, false);
            Evidence.Finding f = h == null ? null
                    : evidence.weigh(h, Judge.said(part, at[0], early + Math.max(1, b - a)), before, after, quran.opensAyah(w),
                            manner.evidence);
            if (h != null) {
                if (f == null) evidence.learn(h, before, after);
                else s.kept[i] = h;
            }
            s.judged(i, f == null ? 1 : 1 + f.reason, f);
            if (f == null && loud != null) {
                double m = -99;
                for (int t = a; t < Math.max(a + 1, b); t++) m = Math.max(m, level[t % RING]);
                own = Double.isNaN(own) ? m : own + 0.12 * (m - own);
            }
        }
    }

    /**
     * Lay a word over its frames, from {@code at[0]} to {@code end}. When its first sound was not heard, another may
     * have been said there and have gone to the word before: then it begins as much earlier as makes the rest of it
     * fit. {@code at[0]} becomes where it begins.
     */
    private Judge.Heard[] lay(float[] lp, int form, int[] at, int end) {
        final int t = at[0], room = at.length > 1 ? at[1] : t;
        Judge.Heard[] h = judge.sounds(lp, quran.sounds, quran.formAt[form], quran.formLength[form], t, end);
        if (h == null || h[0].sure > -5) return h;
        double best = sum(h) + 3;
        for (int back = 4; back <= room; back += 4) {
            final Judge.Heard[] g = judge.sounds(lp, quran.sounds, quran.formAt[form], quran.formLength[form], t - back, end);
            if (g != null && sum(g) > best) {
                best = sum(g);
                h = g;
                at[0] = t - back;
            }
        }
        return h;
    }
    private static double sum(Judge.Heard[] h) {
        double o = 0;
        for (Judge.Heard x : h) o += Math.max(-9, x.sure);
        return o;
    }

    /** The two sounds next to a word, on the side of entry {@code j}: they may leak into its edge. */
    private int[] edge(int j, int i, boolean before) {
        if (j >= 0 && j < s.n) return sounds(s.word(s.slot[j]), s.form[j], before);
        int k = s.slot[i] + (before ? -1 : 1);
        return k < 0 || k >= s.total ? null : sounds(s.word(k), Quran.GOING, before);
    }
    private int[] sounds(int w, int v, boolean last) {
        int f = w * 4 + v, p = quran.formAt[f], n = quran.formLength[f];
        int[] o = new int[Math.min(2, n)];
        for (int i = 0; i < o.length; i++) o[i] = quran.sounds[last ? p + n - 1 - i : p + i];
        return o;
    }

    // ——— What to tell ———

    private void decide() {
        // Nobody told us where the recitation begins. What came before the place was known cannot be blamed.
        final int begun = anywhere ? s.begun() : 0;
        if (s.n == 0 || begun < 0) return;
        int first = s.slot[begun], far = s.far[s.n - 1];
        // Words left out: something later was said twice over, and it stayed so.
        for (int k = Math.max(first, far - 400); k <= far; k++) {
            if (s.free(k)) continue;
            if (s.said[k] > 0 || s.told[k] != 0 || s.cleared[k]) {
                s.held[k] = 0;
                if (s.said[k] > 0) heardRight(k);
                continue;
            }
            // A long leap needs more proof than one word left out: the same few words often come again further on.
            int end = k;
            while (end < far && s.said[end + 1] == 0 && !s.free(end + 1)) end++;
            if (s.beyond(k) >= manner.beyond + Math.min(end - k, manner.leap)) {
                if (++s.held[k] < manner.hold) {
                    k = end;
                    continue;
                }
            } else {
                s.held[k] = 0;
                k = end;
                continue;
            }
            int i = s.firstBeyond(k);
            boolean replaced = i >= 0 && s.how[i] == Follower.REPLACED;
            // Whoever went back is putting it right: wait until they pass here again.
            if (s.slot[s.n - 1] <= end) {
                s.held[k] = 0;
                k = end;
                continue;
            }
            // After a pause: not before it is known where the reciter is.
            if (begins >= 0 && i >= 0 && s.time[i] >= begins - 10) {
                k = end;
                continue;
            }
            if (end - k >= manner.leap && i >= 0 && elsewhere(s.time[i])) return;
            // Nobody asked for a passage, and page after page was passed over: that is a move, not words left out.
            if (anywhere && end - k >= manner.move && i >= 0) {
                s.since = s.time[i];
                tell(PLACE, s.word(s.slot[i]), quran.opensAyah(s.word(s.slot[i])) ? ANEW : ASTRAY, s.time[i]);
                return;
            }
            final Again again = again(k, end, 0), third = manner.views > 1 && noisy() ? again(k, end, 1) : null;
            for (int q = k; q <= end; q++) {
                if (s.told[q] != 0 || s.cleared[q]) continue;
                if (again != null && again.there[q - k] && again.found[q - k] == null
                        || third != null && third.there[q - k] && third.found[q - k] == null) {
                    s.cleared[q] = true;
                    tell(SPARED, s.word(q), replaced ? ANOTHER : LEFT_OUT, i >= 0 ? s.time[i] : now);
                    continue;
                }
                if (murky(i >= 0 ? s.time[i] : now)) {
                    s.cleared[q] = s.vague[q] = true;
                    tell(UNCLEAR, s.word(q), replaced ? ANOTHER : LEFT_OUT, i >= 0 ? s.time[i] : now);
                    continue;
                }
                s.told[q] = (byte) (replaced ? ANOTHER : LEFT_OUT);
                tell(SLIP, s.word(q), s.told[q], i >= 0 ? s.time[i] : now);
            }
            k = end;
        }
        // Words said, but not as they are.
        for (int i = Math.max(begun, s.n - 60); i < s.n; i++) {
            // Said rightly before, and now otherwise? Then only another word of the Quran counts.
            int k = s.slot[i];
            if (k < first || s.verdict[i] < 2 || s.told[k] != 0 || s.cleared[k] || s.right[k] > 0 && !s.finding[i].word
                    || s.pending(k))
                continue;
            // Whoever goes back right after it has noticed: wait for the second time. Said rightly then, it was never a slip to tell.
            if (i + 1 < s.n && s.slot[i + 1] <= k) {
                int j = i + 1;
                while (j < s.n && s.slot[j] < k) j++;
                if (j == s.n) continue;
                if (s.slot[j] == k) {
                    if (s.verdict[j] == 1) {
                        s.cleared[k] = true;
                        learn(i);
                        tell(HIMSELF, s.word(k), s.verdict[i] - 1, s.time[i]);
                    }
                    continue;
                }
            }
            // A letter or a vowel can wait a little: the reciter may put it right unasked.
            if (s.verdict[i] - 1 >= LETTER && i + 1 < s.n && now - s.time[i + 1] < manner.patience
                    || begins >= 0 && s.time[i] >= begins - 10)
                continue;
            // A changed word stands between its own neighbours; a lone word that nearly fits is most likely from somewhere else.
            if (!(i + 1 < s.n ? s.slot[i + 1] == k + 1 || s.slot[i + 1] <= k && k - s.slot[i + 1] < 12
                    : i > 0 && s.slot[i - 1] == k - 1))
                continue;
            Evidence.Finding f = s.finding[i];
            boolean spare = false;
            for (int v = 0; v < manner.views && !spare; v++) {
                final Again again = again(k, k, v);
                spare = again != null && again.there[0] && !Evidence.agree(f, again.found[0]);
            }
            if (spare) {
                s.cleared[k] = true;
                learn(i);
                tell(SPARED, s.word(k), f.reason, s.time[i]);
                continue;
            }
            if (murky(s.time[i])) {
                s.cleared[k] = s.vague[k] = true;
                s.kept[i] = null;
                tell(UNCLEAR, s.word(k), f.reason, s.time[i]);
                continue;
            }
            learn(i);
            s.told[k] = (byte) f.reason;
            Event e = tell(SLIP, s.word(k), f.reason, s.time[i]);
            e.sound = f.sound;
            e.heard = f.heard;
            e.as = f.as;
        }
    }

    /** How surely the sounds of frames [a, b) were heard, on the whole: 0 is certain, less is not (natural log). */
    private double sure(int a, int b) {
        int last = 0, n = 0;
        double sum = 0, top = 0;
        for (int t = Math.max(0, Math.max(a, now - RING)); t < Math.min(b, now); t++) {
            final int at = t % RING * C, m = top(ring, at);
            if (m != 0) {
                final double p = Math.max(-3, ring[at + m]);
                if (m != last) {
                    sum += top;
                    n++;
                    top = p;
                } else top = Math.max(top, p);
            }
            last = m;
        }
        return n == 0 ? 0 : (sum + top) / n;
    }
    /** Another voice, or any noise, makes everything unsure: the last 24 seconds tell it. */
    private boolean noisy() {
        if (noisyAt != now) {
            noisyAt = now;
            noisyNow = manner.noisy > 0 && -sure(now - 1200, now) > manner.noisy;
        }
        return noisyNow;
    }
    /**
     * Was it heard too poorly there to blame anyone? The stretch itself speaks, and twice as much the last 24 seconds:
     * another voice, or a noisy room, makes everything unsure.
     */
    private boolean murky(int at) {
        return manner.murk > 0 && -(sure(at - 75, at + 50) + 2 * sure(now - 1200, now)) > manner.murk;
    }

    private void learn(int i) {
        if (s.kept[i] != null) {
            evidence.learn(s.kept[i], edge(i - 1, i, true), edge(i + 1, i, false));
            s.kept[i] = null;
        }
    }

    private void heardRight(int k) {
        if (s.told[k] != 0 && !s.mended[k] && s.right[k] > 0) {
            s.mended[k] = true;
            tell(MENDED, s.word(k), s.told[k], now);
        }
    }

    /** Listen again to the moment of slots [from, to]: which of them are there after all? Null when it cannot be done. */
    private static final class Again {
        boolean[] there;
        Evidence.Finding[] found;
    }
    private Again again(int from, int to, int view) {
        if (second == null || to - from > 12 || manner.views < 1) return null;
        int a = -1, b = -1;
        for (int i = s.n - 1; i >= 0; i--) {
            if (s.slot[i] > to && b < 0 || s.slot[i] > to && i < b) b = i;
            if (s.slot[i] <= to && s.slot[i] >= from) {
                if (a < 0) a = i;
                b = Math.max(b, i);
            }
            if (s.slot[i] < from) {
                if (a < 0 || i < a) a = i;
                break;
            }
        }
        if (a < 0) a = 0;
        if (b < 0) b = s.n - 1;
        int i0 = Math.max(0, a - 1), i1 = Math.min(s.n - 1, b + 1);
        int f0 = Math.max(0, s.time[i0] - 4), f1 = i1 + 1 < s.n ? s.time[i1 + 1] : now;
        if (f1 - f0 > 900) {
            f0 = Math.max(f0, s.time[a] - 4);
            f1 = Math.min(f1, f0 + 900);
        }
        int lo = Math.min(s.slot[i0], from), hi = Math.max(s.slot[i1], to);
        if (hi - lo > 40 || f1 - f0 < 10) return null;
        float[] lp = second.again(f0, f1, view);
        if (lp == null) return null;
        int n = hi - lo + 1;
        int[] w = new int[n];
        boolean[] free = new boolean[n];
        for (int i = 0; i < n; i++) {
            w[i] = s.word(lo + i);
            free[i] = s.free(lo + i);
        }
        small.open(w, free, lo, 0, 0);
        for (int i = 1; i < n; i++) small.mayStart(i, 0.5 * i);
        for (int t = 0; t < f1 - f0; t++) small.step(lp, t * C);
        Again o = new Again();
        boolean[] there = o.there = new boolean[to - from + 1];
        o.found = new Evidence.Finding[there.length];
        int end = f1 - f0;
        for (int r = small.look(true); r >= 0; end = small.timeOf(r), r = small.before(r)) {
            int k = small.slotOf(r);
            if (k < from || k > to || there[k - from]) continue;
            int x = s.word(k), f = x * 4 + small.formOf(r), t = small.timeOf(r), p = small.before(r);
            int early = p >= 0 ? Math.max(0, Math.min(24, t - small.timeOf(p) - 2)) : 0;
            final int[] at = { t, early };
            Judge.Heard[] h = lay(lp, f, at, Math.max(t + 1, end));
            if (h == null) continue;
            there[k - from] = true;
            final int[] before = k > lo ? sounds(s.word(k - 1), Quran.GOING, true) : null;
            final int[] after = k < hi ? sounds(s.word(k + 1), Quran.GOING, false) : null;
            o.found[k - from] = evidence.weigh(h, Judge.said(lp, at[0], Math.max(t + 1, end)), before, after, quran.opensAyah(x),
                    manner.evidence - 1);
        }
        return o;
    }

    private void silence() {
        if (s == null || s.n == 0 || lastSound < 0) return;
        int last = s.slot[s.sure()], w = s.word(last), quiet = now - lastSound;
        if (!anywhere && last == s.total - 1 && !done && quiet >= 50) {
            done = true;
            tell(DONE, w, 0, lastSound);
            return;
        }
        if (waitedAt == lastSound || done || s.off) return;
        if (quiet >= (w < quran.words && quran.endsAyah(w) ? manner.silenceAtEnd : manner.silence) && last + 1 < s.total) {
            waitedAt = lastSound;
            tell(WAITING, s.word(last + 1), 0, lastSound);
        }
    }

    private Event tell(int kind, int word, int reason, int at) {
        Event e = new Event();
        e.kind = kind;
        e.word = word;
        e.reason = reason;
        e.at = at;
        e.now = now;
        events.add(e);
        return e;
    }

    // ——— For the page and the record ———

    private byte stateOf(Stretch s, int q) {
        if (s.told[q] != 0)
            return s.mended[q] ? WAS_MENDED : s.told[q] <= ANOTHER && s.said[q] == 0 ? MISSED : WRONG;
        if (s.vague[q]) return VAGUE;
        if (s.said[q] == 0 && !s.cleared[q]) return COMING;
        final boolean known = s.cleared[q] || s.right[q] > 0 || s.plain[q] || now - s.saidAt[q] > (s.doubted[q] ? LATER : LATE);
        return known ? SAID : SAID_JUST_NOW;
    }

    private Recited recitedOn(Stretch s) {
        final int begun = anywhere ? s.begun() : 0;
        final int first = s.first(begun), from = first < 0 ? s.total : first, to = s.far[s.n - 1] + 1;
        final Recited r = new Recited();
        int n = 0;
        for (int q = from; q < to; q++) if (!s.free(q)) n++;
        r.words = new int[n];
        r.at = new int[n];
        r.state = new byte[n];
        n = 0;
        for (int q = from; q < to; q++) {
            if (s.free(q)) continue;
            r.words[n] = s.word(q);
            r.at[n] = s.saidAt[q];
            final byte state = stateOf(s, q);
            r.state[n++] = state == SAID_JUST_NOW ? SAID : state;
        }
        s.walk(begun, r);
        return r;
    }

    /** Everything recited in this sitting, stretch by stretch. */
    public List<Recited> recited() {
        final List<Recited> all = new ArrayList<>(past);
        if (s != null && s.n > 0) all.add(recitedOn(s));
        return all;
    }

    /**
     * The places it could be, while the same words stand in several: the middle word of each, the likeliest first, four
     * at most.
     */
    private int[] maybe() {
        if (!anywhere || s != null || searched < 12 || found.size() < 2 || found.get(0).cost > 0.3) return new int[0];
        final int[] near = new int[4];
        int n = 0;
        for (Atlas.Place p : found) if (n < 4 && p.cost < found.get(0).cost + 0.12) near[n++] = (p.from + p.to) >> 1;
        return n < 2 ? new int[0] : Arrays.copyOf(near, n);
    }

    /** `more` are `k` words that are not settled yet, the last one first; `plain` those that were heard plainly. */
    private void show(int[] more, int k, int[] plain) {
        final View v = new View();
        v.now = now;
        v.placed = s != null;
        v.maybe = maybe();
        v.off = s != null && s.off;
        v.noisy = noisyNow;
        v.quiet = lastSound < 0 ? 0 : now - lastSound;
        v.talk = sounds - (s != null && s.n > 0 ? s.sounds[Math.max(0, s.n - 3)] : 0);
        if (s != null && s.n > 0) {
            final int begun = s.first(anywhere ? s.begun() : 0), first = begun < 0 ? s.slot[0] : begun, far = s.far[s.n - 1];
            // A lone word somewhere else may be a stammer, or another voice: the page goes there with the second one.
            final int at = s.sure(), here = k > 0 && at == s.n - 1 ? more[0] : s.slot[at];
            int soon = Math.min(far, here + 240);
            for (int i = 0; i < k; i++) soon = Math.max(soon, more[i]);
            final int lo = Math.max(first, here - 240), hi = Math.min(s.total, soon + 60);
            v.words = s.words(lo, hi);
            v.state = new byte[hi - lo];
            for (int q = lo; q < hi; q++) v.state[q - lo] = stateOf(s, q);
            for (int i = 0; i < k; i++) {
                final int q = more[i];
                if (q >= lo && q < hi && v.state[q - lo] == COMING) v.state[q - lo] = SAID_JUST_NOW;
            }
            for (int q : plain) if (q >= lo && q < hi && v.state[q - lo] == SAID_JUST_NOW) v.state[q - lo] = SAID;
            v.last = here - lo;
            int opens = begun;
            while (opens >= 0 && opens < s.total && s.free(opens)) opens++;
            if (opens >= 0 && opens < s.total) v.from = s.word(opens);
        } else if (s != null) {
            final int n = Math.min(s.total - Stretch.OPENING, 60);
            v.words = s.words(Stretch.OPENING, Stretch.OPENING + n);
            v.state = new byte[n];
        }
        view = v;
    }

    /** Every event so far, taken out. */
    public List<Event> drain() {
        List<Event> l = new ArrayList<>(events);
        events.clear();
        return l;
    }
}
