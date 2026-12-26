package org.athark.ear;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPInputStream;

/**
 * The sheikh that goes on with the phone locked plays the same recitations as the page's one (tests/hifz2Pocket.test.ts
 * wrote down its answers), each with its own listener, and must do the same at the same moment.
 */
public class PocketTest {
    private static final File REPO = new File("../..");
    private static final int C = Sounds.CLASSES, FRAME = 20, AHEAD = 30, HOP = 20, BREATH = 15, WORD = 400, ODD = 7, MOST = 20_000;
    private static final int HELP = -1, PAUSE = -2, CALL = -3, BUSY = -4;

    private static byte[] unpacked(String path) throws IOException {
        try (InputStream in = new GZIPInputStream(Files.newInputStream(new File(REPO, path).toPath()))) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] piece = new byte[1 << 16];
            for (int n; (n = in.read(piece)) > 0;) out.write(piece, 0, n);
            return out.toByteArray();
        }
    }
    private static List<String> lines(String path) throws IOException {
        return Files.readAllLines(new File(REPO, path).toPath(), StandardCharsets.UTF_8);
    }

    private final Quran q;
    private final Atlas atlas;
    private final Evidence table;

    public PocketTest() throws IOException {
        q = new Quran(unpacked("public/data/hifz2/words.bin.gz"));
        atlas = new Atlas(q);
        try (InputStream in = Files.newInputStream(new File(REPO, "public/data/hifz2/voices.txt").toPath())) {
            table = new Evidence(in, q);
        }
    }

    /** One of the recitations: what is listened to, and what is said, frame by frame (or done: a negative number, and how long it takes). */
    private static final class Scene {
        String name;
        int[][] ranges;
        Sheikh.Level level = Sheikh.Level.SHEIKH;
        boolean voice = true, lead;
        final Set<Integer> stops = new HashSet<>();
        final List<int[]> script = new ArrayList<>();
    }

    private int word(String key, boolean end) {
        String[] k = key.split(":");
        int s = Integer.parseInt(k[0]), a = Integer.parseInt(k[1]);
        return k.length > 2 ? q.first(s, a) + Integer.parseInt(k[2]) - 1 : end ? q.after(s, a) - 1 : q.first(s, a);
    }
    private int[] range(String text) {
        String[] r = text.split("-");
        return new int[] {word(r[0], false), word(r[r.length - 1], true) + 1};
    }
    private void sound(Scene c, int w, int form) {
        int f = w * 4 + form;
        for (int i = 0; i < q.formLength[f]; i++) {
            for (int k = 0; k < 4; k++) c.script.add(new int[] {q.sounds[q.formAt[f] + i]});
            c.script.add(new int[] {0});
        }
    }

    private List<Scene> scenes() throws IOException {
        List<Scene> out = new ArrayList<>();
        Set<Integer> miss = new HashSet<>();
        Map<Integer, Integer> as = new HashMap<>();
        Scene c = null;
        for (String l : lines("tests/fixtures/hifz2/pocket.txt")) {
            String[] x = l.trim().split(" ");
            String[] rest = Arrays.copyOfRange(x, 1, x.length);
            switch (x[0]) {
                case "scene":
                    out.add(c = new Scene());
                    c.name = l.trim().substring(6);
                    break;
                case "passage":
                    c.ranges = new int[rest.length][];
                    for (int i = 0; i < rest.length; i++) c.ranges[i] = range(rest[i]);
                    break;
                case "level":
                    c.level = Sheikh.Level.valueOf(rest[0].toUpperCase(java.util.Locale.ROOT));
                    break;
                case "voice":
                    c.voice = rest[0].equals("on");
                    break;
                case "lead":
                    c.lead = true;
                    break;
                case "stops":
                    for (String k : rest) c.stops.add(word(k, false));
                    break;
                case "miss":
                    for (String k : rest) miss.add(word(k, false));
                    break;
                case "as":
                    for (String k : rest) as.put(word(k.split("=")[0], false), word(k.split("=")[1], false));
                    break;
                case "opening":
                    for (int i = 0, n = Quran.ISTIADHA + Quran.BASMALA; i < n; i++) sound(c, q.words + i, i == 0 ? Quran.STARTING : i == n - 1 ? Quran.ENDING : Quran.GOING);
                    break;
                case "quiet":
                    for (int i = 0; i < Integer.parseInt(rest[0]) / FRAME; i++) c.script.add(new int[] {0});
                    break;
                case "talk":
                    for (int i = 0; i < Math.ceil(Integer.parseInt(rest[0]) / (double) FRAME / 7); i++) {
                        for (int k = 0; k < 6; k++) c.script.add(new int[] {1 + (i * i * 31 + i * 17) % 37});
                        c.script.add(new int[] {0});
                    }
                    break;
                case "help":
                    c.script.add(new int[] {HELP, 0});
                    break;
                case "pause":
                    c.script.add(new int[] {PAUSE, Integer.parseInt(rest[0])});
                    break;
                case "call":
                    c.script.add(new int[] {CALL, Integer.parseInt(rest[0])});
                    break;
                case "busy":
                    c.script.add(new int[] {BUSY, Integer.parseInt(rest[0])});
                    break;
                case "say":
                    int[] r = range(rest[0]);
                    List<Integer> words = new ArrayList<>();
                    for (int w = r[0]; w < r[1]; w++) if (!miss.contains(w)) words.add(w);
                    for (int i = 0; i < words.size(); i++) {
                        int w = words.get(i);
                        sound(c, as.getOrDefault(w, w), words.size() == 1 ? Quran.ALONE : i == 0 ? Quran.STARTING : i == words.size() - 1 ? Quran.ENDING : Quran.GOING);
                    }
                    miss.clear();
                    as.clear();
                    break;
                default:
            }
        }
        return out;
    }

    /** What a sitting does, written down; the reciter's voice takes its time. */
    private class Diary implements Pocket.Hands {
        final List<String> log = new ArrayList<>();
        long now, voiceEnds = -1;
        boolean deaf;
        Runnable breath = () -> {};
        void note(String x) {
            log.add(now + " " + x);
        }
        @Override public void say(int[] words) {
            StringBuilder b = new StringBuilder("say");
            for (int w : words) b.append(' ').append(q.key(w));
            note(b.toString());
            voiceEnds = now + words.length * WORD + ODD;
        }
        @Override public void tap(boolean twice) {
            note(twice ? "tap tap" : "tap");
        }
        @Override public void hush() {
            voiceEnds = -1;
        }
        @Override public void near(int word) {}
        @Override public void deafen(boolean on) {
            if (deaf && !on) breath.run();
            deaf = on;
        }
        @Override public void rest() {}
        @Override public void keep(int word, int at) {}

        void moments(String what, List<Sheikh.Moment> list) {
            for (Sheikh.Moment m : list) {
                StringBuilder w = new StringBuilder(), as = new StringBuilder();
                for (int x : m.words) w.append(w.length() == 0 ? "" : ",").append(q.key(x));
                if (m.as != null) for (byte x : m.as) as.append(as.length() == 0 ? "" : ".").append(x);
                log.add(String.join(" ", what, "" + m.id, "" + m.cause, w, "" + m.reason, "" + m.sound, "" + m.heard, m.there < 0 ? "-" : q.key(m.there), m.as == null ? "-" : as, "" + m.at, "" + m.rung, "" + m.ending));
            }
        }
        void over(Pocket s) {
            note("over");
            s.end(now);
            log.add("took " + s.took(now));
            moments("moment", s.sheikh.over());
            moments("quietly", s.sheikh.quietly);
            for (Sheikh.Pause p : s.sheikh.pauses) log.add("pause " + q.key(p.word) + " " + p.ms + " " + p.at);
            StringBuilder c = new StringBuilder("caught ");
            for (int i = 0; i < s.sheikh.caught.size(); i++) c.append(i == 0 ? "" : " ").append(q.key(s.sheikh.caught.get(i)));
            log.add(c.toString());
        }
    }

    private static final String[] PHASES = {"listening", "speaking", "paused", "done"};
    private final class Look {
        int last = -1, phase = Pocket.LISTENING;
        boolean resting;
        void at(Pocket s, Diary d) {
            if (s.last != last) d.note("at " + (s.last < 0 ? "-" : q.key(s.last)) + (s.away ? " elsewhere" : ""));
            if (s.resting && !resting) d.note("rests");
            if (s.phase != phase) d.note(PHASES[s.phase]);
            last = s.last;
            resting = s.resting;
            phase = s.phase;
        }
    }

    /** From this moment to a frame later: the voice ends, the echo dies away, and five times a second time passes. */
    private static void passes(Pocket s, Diary d, int ms) {
        final long to = d.now + ms;
        for (;;) {
            final long tick = (d.now / 200 + 1) * 200, voice = d.voiceEnds < 0 ? Long.MAX_VALUE : d.voiceEnds, wake = s.due() < 0 ? Long.MAX_VALUE : s.due();
            final long next = Math.min(tick, Math.min(voice, wake));
            if (next > to) break;
            d.now = next;
            if (next == voice) {
                d.voiceEnds = -1;
                s.said(true, next);
            } else if (next == wake) s.wake(next);
            else s.tick(next);
        }
        d.now = to;
    }

    private List<String> play(Scene c) {
        final Diary d = new Diary();
        final float[] lp = new float[MOST * C];
        Arrays.fill(lp, -12);
        final int[] heard = new int[MOST];
        final int[] n = {0};
        d.breath = () -> {
            for (int i = 0; i < BREATH; i++) lp[n[0]++ * C] = -0.001f;
        };
        Listener l = new Listener(q, atlas, table, new Follower.Costs(), new Listener.Manner());
        l.second = (from, to, view) -> Arrays.copyOfRange(lp, from * C, to * C);
        if (c.ranges == null) l.anywhere();
        else {
            List<Integer> words = new ArrayList<>();
            for (int[] r : c.ranges) for (int w = r[0]; w < r[1]; w++) words.add(w);
            l.passage(words.stream().mapToInt(Integer::intValue).toArray());
        }
        Pocket s = new Pocket(q, c.ranges, c.level, c.voice, w -> c.stops.contains(w), d);
        s.begin(0, c.lead);
        Look look = new Look();
        int at = 0, settled = 0, late = 0;
        long until = -1;
        Runnable wakes = null;
        while (d.now < 400_000 && s.phase != Pocket.DONE) {
            if (until >= 0 && d.now >= until) {
                until = -1;
                wakes.run();
            }
            if (until < 0 && !d.deaf && s.phase != Pocket.PAUSED) {
                if (at == c.script.size()) break;
                int[] x = c.script.get(at++);
                if (x[0] == BUSY) late = x[1] / FRAME;
                else if (x[0] < 0) {
                    d.note(x[0] == HELP ? "help" : x[0] == PAUSE ? "pause" : "call");
                    if (x[0] == HELP) s.help(d.now);
                    else {
                        if (x[0] == PAUSE) s.pause(d.now);
                        else s.call(true, d.now);
                        until = d.now + x[1];
                        wakes = x[0] == PAUSE ? () -> {
                            d.breath.run();
                            s.resume(d.now);
                        } : () -> {
                            s.call(false, d.now);
                            d.breath.run();
                        };
                    }
                } else {
                    heard[n[0]] = x[0];
                    lp[n[0]++ * C + x[0]] = -0.001f;
                    if (n[0] % 5 == 0) {
                        boolean voice = false;
                        for (int i = n[0] - 5; i < n[0]; i++) voice |= heard[i] > 0;
                        s.level(voice ? 0.5 : 0.02, d.now);
                    }
                }
            }
            while (n[0] - settled >= HOP + AHEAD + late) {
                l.hear(lp, settled, HOP);
                settled += HOP;
                l.peek(lp, settled, n[0] - settled);
                s.news(l.drain(), l.view(), (n[0] - settled) * FRAME, d.now);
            }
            look.at(s, d);
            passes(s, d, FRAME);
            look.at(s, d);
        }
        d.over(s);
        return d.log;
    }

    /** A recorded recitation, with only knocks: its frames go on whatever happens. */
    private List<String> playClip(String name) throws IOException {
        ByteBuffer b = ByteBuffer.wrap(unpacked("tests/fixtures/hifz2/ear.bin.gz")).order(ByteOrder.LITTLE_ENDIAN);
        for (int clips = b.get(); clips > 0; clips--) {
            byte[] its = new byte[b.get()];
            b.get(its);
            int from = b.getInt(), to = b.getInt(), frames = b.getInt();
            float[] lp = sounds(b, frames);
            byte[] loud = new byte[frames];
            b.get(loud);
            Map<String, float[]> again = new HashMap<>();
            for (int k = b.getInt(); k > 0; k--) {
                int x = b.getInt(), y = b.getInt(), view = b.get(), there = b.get();
                again.put(x + "-" + y + "-" + view, there != 0 ? sounds(b, y - x) : null);
            }
            if (!new String(its, StandardCharsets.UTF_8).equals(name)) continue;
            Diary d = new Diary();
            Listener l = new Listener(q, atlas, table, new Follower.Costs(), new Listener.Manner());
            l.second = (x, y, view) -> again.get(x + "-" + y + "-" + view);
            l.loud = t -> -(loud[t] & 255) / 2f;
            int[][] ranges = to > from ? new int[][] {{from, to}} : null;
            if (ranges == null) l.anywhere();
            else {
                int[] words = new int[to - from];
                for (int i = 0; i < words.length; i++) words[i] = from + i;
                l.passage(words);
            }
            // The page's one has no mind for the signs of stopping here either.
            Pocket s = new Pocket(q, ranges, Sheikh.Level.CONTEST, false, null, d);
            s.begin(0, false);
            int last = -1;
            for (int t = 0; t < frames && s.phase != Pocket.DONE; t += 5) {
                int least = 255;
                for (int i = t; i < Math.min(frames, t + 5); i++) least = Math.min(least, loud[i] & 255);
                s.level(Math.min(1, 6 * Math.pow(10, -least / 40.0)), d.now);
                if (t % 20 == 0) {
                    int n = Math.min(20, frames - t);
                    l.hear(lp, t, n);
                    l.peek(lp, t + n, Math.min(15, frames - t - n));
                    s.news(l.drain(), l.view(), 300, d.now);
                }
                if (s.last != last) d.note("at " + (s.last < 0 ? "-" : q.key(s.last)) + (s.away ? " elsewhere" : ""));
                last = s.last;
                passes(s, d, 100);
            }
            d.over(s);
            return d.log;
        }
        throw new IllegalArgumentException("no clip " + name);
    }

    private static float[] sounds(ByteBuffer b, int frames) {
        float[] out = new float[frames * C];
        for (int i = 0; i < out.length; i++) out[i] = -(b.get() & 255) / 16f;
        return out;
    }

    @Test
    public void doesWhatThePagesSheikhDoes() throws IOException {
        List<String> out = new ArrayList<>();
        for (Scene c : scenes()) {
            out.add("# " + c.name);
            out.addAll(play(c));
            out.add("");
        }
        for (String l : lines("tests/fixtures/hifz2/pocket.txt")) {
            if (!l.startsWith("clip ")) continue;
            out.add("# " + l.substring(5).trim());
            out.addAll(playClip(l.substring(5).trim()));
            out.add("");
        }
        // The file ends with the last recitation's empty line.
        List<String> expected = new ArrayList<>(lines("tests/fixtures/hifz2/pocket.expected.txt"));
        while (expected.size() < out.size()) expected.add("");
        assertEquals(String.join("\n", expected), String.join("\n", out));
    }
}
