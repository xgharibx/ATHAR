package org.athark.ear;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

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
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;

/**
 * The listener on recorded inputs. The website's TypeScript twin is held to the
 * same file (tests/hifz2Ear.test.ts, tests/fixtures/hifz2/README.md), so the two
 * cannot drift apart.
 */
public class ListenerTest {
    private static final File REPO = new File("../..");

    private static byte[] read(InputStream from) throws IOException {
        try (InputStream in = from) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] piece = new byte[1 << 16];
            for (int n; (n = in.read(piece)) > 0;) out.write(piece, 0, n);
            return out.toByteArray();
        }
    }

    private static byte[] unpacked(String path) throws IOException {
        return read(new GZIPInputStream(Files.newInputStream(new File(REPO, path).toPath())));
    }

    /** Log-probabilities, kept as sixteenths. */
    private static float[] sounds(ByteBuffer b, int frames) {
        float[] out = new float[frames * Sounds.CLASSES];
        for (int i = 0; i < out.length; i++) out[i] = -(b.get() & 255) / 16f;
        return out;
    }

    @Test
    public void givesTheRecordedAnswers() throws IOException {
        Quran quran = new Quran(unpacked("public/data/hifz2/words.bin.gz"));
        assertEquals(77_433, quran.words);
        Atlas atlas = new Atlas(quran);
        Evidence table;
        try (InputStream in = Files.newInputStream(new File(REPO, "public/data/hifz2/voices.txt").toPath())) {
            table = new Evidence(in, quran);
        }
        List<String> expected = Files.readAllLines(new File(REPO, "tests/fixtures/hifz2/ear.expected.txt").toPath(), StandardCharsets.UTF_8);
        List<String> told = new ArrayList<>();
        ByteBuffer b = ByteBuffer.wrap(unpacked("tests/fixtures/hifz2/ear.bin.gz")).order(ByteOrder.LITTLE_ENDIAN);
        for (int clips = b.get(); clips > 0; clips--) told.addAll(listen(b, quran, atlas, table));
        assertEquals(String.join("\n", expected), String.join("\n", told));
    }

    /** A lesson's turns in one recitation: from which frame each begins, and its words in al-Baqarah 58. */
    private static final int[][] TURNS = {{0, 1, 7}, {440, 8, 13}, {700, 14, 18}, {1200, 19, 20}};

    @Test
    public void takesTurns() throws IOException {
        Quran quran = new Quran(unpacked("public/data/hifz2/words.bin.gz"));
        Evidence table;
        try (InputStream in = Files.newInputStream(new File(REPO, "public/data/hifz2/voices.txt").toPath())) {
            table = new Evidence(in, quran);
        }
        ByteBuffer b = ByteBuffer.wrap(unpacked("tests/fixtures/hifz2/ear.bin.gz")).order(ByteOrder.LITTLE_ENDIAN);
        Clip c = null;
        for (int clips = b.get(); clips > 0; clips--) {
            Clip x = new Clip(b);
            if (x.name.equals("hifz-train-036")) c = x;
        }
        final Clip clip = c;
        Listener listener = new Listener(quran, new Atlas(quran), table, new Follower.Costs(), new Listener.Manner());
        listener.second = (x, y, view) -> clip.again.get(x + "-" + y + "-" + view);
        listener.loud = t -> -(clip.loud[t] & 255) / 2f;
        List<String> told = new ArrayList<>();
        int at = 0;
        listener.passage(words(clip, TURNS[0]));
        for (int t = 0; t < clip.frames; t += 20) {
            if (at + 1 < TURNS.length && TURNS[at + 1][0] == t) {
                over(listener, quran, told);
                listener.turnTo(words(clip, TURNS[++at]));
                told.add("turn " + listener.view().words.length + " " + listener.view().last);
            }
            listener.hear(clip.lp, t, Math.min(20, clip.frames - t));
            listener.peek(clip.lp, t + 20, Math.min(15, Math.max(0, clip.frames - t - 20)));
            for (Listener.Event e : listener.drain()) {
                told.add(e.kind + " " + quran.key(e.word) + " " + e.reason + " " + e.at + " " + e.now + " " + e.sound + " " + e.heard + " " + joined(e.as));
            }
        }
        over(listener, quran, told);
        List<String> expected = Files.readAllLines(new File(REPO, "tests/fixtures/hifz2/turns.expected.txt").toPath(), StandardCharsets.UTF_8);
        assertEquals(String.join("\n", expected), String.join("\n", told));
    }

    /** Words that are said before reciting and are Quran as well, as in tests/hifz2Ear.test.ts: heard as clearly as can be, they are the passage where it asks for them. */
    @Test
    public void theBasmalaMayBeThePassage() throws IOException {
        Quran q = new Quran(unpacked("public/data/hifz2/words.bin.gz"));
        int[] first = {q.first(1, 1), q.first(1, 2)}, third = {q.first(1, 3), q.first(1, 4)}, alone = {q.first(55, 1), q.first(55, 2)}, ikhlas = {q.first(112, 1), q.first(112, 2)};
        int[] basmala = {q.words + Quran.ISTIADHA, q.words + Quran.ISTIADHA + Quran.BASMALA};
        assertEquals("1:1:1 1111", heard(q, first, first));
        assertEquals("1:3:1 11", heard(q, third, third));
        assertEquals("55:1:1 1", heard(q, alone, alone));
        assertEquals("112:1:1 1111", heard(q, ikhlas, basmala, ikhlas));
    }

    /** Asked to hurry, the listener settles what was said, and nothing is added to the sound: a voice may go on in that very moment. */
    @Test
    public void hurryingAddsNothingToTheSound() throws IOException {
        Quran q = new Quran(unpacked("public/data/hifz2/words.bin.gz"));
        Evidence table;
        try (InputStream in = Files.newInputStream(new File(REPO, "public/data/hifz2/voices.txt").toPath())) {
            table = new Evidence(in, q);
        }
        Listener l = new Listener(q, new Atlas(q), table, new Follower.Costs(), new Listener.Manner());
        l.anywhere();
        Hearing h = new Hearing((mel, moments) -> {
            float[] lp = new float[moments / 2 * Sounds.CLASSES];
            java.util.Arrays.fill(lp, -12);
            for (int t = 0; t < moments / 2; t++) lp[t * Sounds.CLASSES] = 0;
            return lp;
        }, new Hearing.Windows(), l);
        long[] settled = new long[61];
        for (int t = 1, k = 0; t <= 60; t++) {
            short[] pcm = new short[1600];
            for (int i = 0; i < pcm.length; i++) pcm[i] = (short) (Math.sin(k++ / 7.0) * 8000);
            h.feed(pcm, pcm.length);
            if (t == 20 || t == 21 || t == 50) h.hurry();
            while (h.step(false)) { /* on */ }
            settled[t] = h.settled();
        }
        assertEquals(95, settled[20]);
        assertEquals(100, settled[21]);
        assertEquals(100, settled[27]);
        assertEquals(120, settled[30]);
        assertEquals(245, settled[50]);
        assertEquals(300, h.heard());
        short[] all = h.clip(0, 300);
        assertEquals(96_000, all.length);
        for (int k = 0; k < all.length; k++) assertEquals(Math.sin(k / 7.0) * 8000, all[k], 1.01);
    }

    /** «ومن يرد ثواب الدنيا نؤته منها», by someone who says «تواب»: told, until they say that this is how they say it. */
    @Test
    public void whatSomeoneSaysOfTheirTongueIsBelieved() throws IOException {
        Quran q = new Quran(unpacked("public/data/hifz2/words.bin.gz"));
        final int thaa = 4, taa = 3, raa = 10, ghayn = 19, faa = 20;
        int[] words = new int[6];
        for (int i = 0; i < words.length; i++) words[i] = q.first(3, 145) + 10 + i;
        List<Integer> frames = new ArrayList<>();
        for (int w : words) {
            int f = w * 4 + (w == words[0] ? Quran.STARTING : w == words[5] ? Quran.ENDING : Quran.GOING);
            for (int i = 0; i < q.formLength[f]; i++) {
                int sound = q.sounds[q.formAt[f] + i];
                for (int k = 0; k < 4; k++) frames.add(sound == thaa ? taa : sound);
                frames.add(0);
            }
        }
        for (int k = 0; k < 75; k++) frames.add(0);
        float[] lp = new float[frames.size() * Sounds.CLASSES];
        java.util.Arrays.fill(lp, -12);
        for (int t = 0; t < frames.size(); t++) lp[t * Sounds.CLASSES + frames.get(t)] = -0.001f;
        String slip = "113111 " + (words[0] + 2) + " 4>3";
        assertEquals(slip, tongue(q, words, lp));
        assertEquals(slip, tongue(q, words, lp, new int[] {raa, ghayn}, new int[] {thaa, faa}));
        assertEquals("111111", tongue(q, words, lp, new int[] {thaa, taa}));
    }

    private static String tongue(Quran q, int[] words, float[] lp, int[]... believed) throws IOException {
        Evidence table;
        try (InputStream in = Files.newInputStream(new File(REPO, "public/data/hifz2/voices.txt").toPath())) {
            table = new Evidence(in, q);
        }
        Listener l = new Listener(q, new Atlas(q), table, new Follower.Costs(), new Listener.Manner());
        l.second = (from, to, view) -> java.util.Arrays.copyOfRange(lp, from * Sounds.CLASSES, to * Sounds.CLASSES);
        l.passage(words);
        for (int[] x : believed) l.believe(x[0], x[1]);
        l.turnTo(words);
        for (int t = 0, n = lp.length / Sounds.CLASSES; t < n; t += 20) l.hear(lp, t, Math.min(20, n - t));
        StringBuilder out = new StringBuilder();
        for (byte x : l.recited().get(0).state) out.append(x);
        for (Listener.Event e : l.drain()) if (e.kind == Listener.SLIP) out.append(' ').append(e.word).append(' ').append(e.sound).append('>').append(e.heard);
        return out.toString();
    }

    /** What is recited of these words when each of these parts is heard, sound by sound, with a breath after it. */
    private static String heard(Quran q, int[] passage, int[]... parts) throws IOException {
        List<Integer> frames = new ArrayList<>();
        for (int[] p : parts) {
            for (int w = p[0]; w < p[1]; w++) {
                int f = w * 4 + (p[1] - p[0] == 1 ? Quran.ALONE : w == p[0] ? Quran.STARTING : w == p[1] - 1 ? Quran.ENDING : Quran.GOING);
                for (int i = 0; i < q.formLength[f]; i++) {
                    for (int k = 0; k < 4; k++) frames.add((int) q.sounds[q.formAt[f] + i]);
                    frames.add(0);
                }
            }
            for (int k = 0; k < 30; k++) frames.add(0);
        }
        for (int k = 0; k < 45; k++) frames.add(0);
        float[] lp = new float[frames.size() * Sounds.CLASSES];
        java.util.Arrays.fill(lp, -12);
        for (int t = 0; t < frames.size(); t++) lp[t * Sounds.CLASSES + frames.get(t)] = -0.001f;
        Evidence table;
        try (InputStream in = Files.newInputStream(new File(REPO, "public/data/hifz2/voices.txt").toPath())) {
            table = new Evidence(in, q);
        }
        Listener l = new Listener(q, new Atlas(q), table, new Follower.Costs(), new Listener.Manner());
        int[] words = new int[passage[1] - passage[0]];
        for (int i = 0; i < words.length; i++) words[i] = passage[0] + i;
        l.passage(words);
        for (int t = 0; t < frames.size(); t += 20) l.hear(lp, t, Math.min(20, frames.size() - t));
        StringBuilder out = new StringBuilder();
        for (Listener.Recited r : l.recited()) {
            out.append(out.length() == 0 ? "" : " | ").append(q.key(r.words[0])).append(' ');
            for (byte x : r.state) out.append(x);
        }
        return out.toString();
    }

    /** Words of the passage's first ayah, counted from one. */
    private static int[] words(Clip c, int[] turn) {
        int[] words = new int[turn[2] - turn[1] + 1];
        for (int i = 0; i < words.length; i++) words[i] = c.from + turn[1] - 1 + i;
        return words;
    }

    private static void over(Listener listener, Quran quran, List<String> told) {
        for (Listener.Recited r : listener.recited()) {
            StringBuilder state = new StringBuilder(), at = new StringBuilder();
            for (byte x : r.state) state.append(x);
            for (int x : r.at) at.append(at.length() == 0 ? "" : ".").append(x);
            told.add("recited " + r.words.length + " " + quran.key(r.words[0]) + " " + state + " " + at);
        }
    }

    /** A recorded recitation: what the model gave, how loud it was, and the moments that were heard again. */
    private static final class Clip {
        final String name;
        final int from, to, frames;
        final float[] lp;
        final byte[] loud;
        final Map<String, float[]> again = new LinkedHashMap<>();

        Clip(ByteBuffer b) {
            byte[] n = new byte[b.get()];
            b.get(n);
            name = new String(n, StandardCharsets.UTF_8);
            from = b.getInt();
            to = b.getInt();
            frames = b.getInt();
            lp = sounds(b, frames);
            loud = new byte[frames];
            b.get(loud);
            for (int i = b.getInt(); i > 0; i--) {
                int x = b.getInt(), y = b.getInt(), view = b.get(), there = b.get();
                again.put(x + "-" + y + "-" + view, there == 1 ? sounds(b, y - x) : null);
            }
        }
    }

    private static List<String> listen(ByteBuffer b, Quran quran, Atlas atlas, Evidence table) {
        final Clip c = new Clip(b);
        final String name = c.name;
        final int from = c.from, to = c.to, frames = c.frames;
        final float[] lp = c.lp;
        final byte[] loud = c.loud;
        final Map<String, float[]> again = c.again;

        Listener listener = new Listener(quran, atlas, table, new Follower.Costs(), new Listener.Manner());
        List<String> asked = new ArrayList<>(), told = new ArrayList<>();
        listener.second = (x, y, view) -> {
            String key = x + "-" + y + "-" + view;
            asked.add(key);
            assertTrue(name + " asked to hear " + key + " again", again.containsKey(key));
            return again.get(key);
        };
        listener.loud = t -> -(loud[t] & 255) / 2f;
        if (to > from) {
            int[] words = new int[to - from];
            for (int i = 0; i < words.length; i++) words[i] = from + i;
            listener.passage(words);
        } else {
            listener.anywhere();
        }
        // When each word came back on the page.
        Map<Integer, Integer> shown = new HashMap<>();
        for (int t = 0; t < frames; t += 20) {
            int step = Math.min(20, frames - t);
            listener.hear(lp, t, step);
            listener.peek(lp, t + step, Math.min(15, frames - t - step));
            Listener.View view = listener.view();
            for (int i = 0; i < view.words.length; i++) {
                if (view.state[i] == Listener.SAID) shown.putIfAbsent(view.words[i], t + step);
            }
            for (Listener.Event e : listener.drain()) {
                told.add(name + " " + e.kind + " " + quran.key(e.word) + " " + e.reason + " " + e.at + " " + e.now + " " + e.sound + " " + e.heard + " " + joined(e.as));
            }
        }
        for (Listener.Recited r : listener.recited()) {
            StringBuilder state = new StringBuilder(), at = new StringBuilder();
            for (byte x : r.state) state.append(x);
            for (int x : r.at) at.append(at.length() == 0 ? "" : ".").append(x);
            told.add(name + " recited " + r.words.length + " " + quran.key(r.words[0]) + " " + state + " " + at);
            StringBuilder walk = new StringBuilder();
            for (int i = 0; i < r.word.length; i++) walk.append(i == 0 ? "" : " ").append(r.word[i]).append('.').append(r.time[i]).append('.').append(r.verdict[i]);
            told.add(name + " walk " + walk);
            StringBuilder when = new StringBuilder();
            for (int w : r.words) when.append(when.length() == 0 ? "" : ".").append(shown.getOrDefault(w, -1));
            told.add(name + " shown " + when);
        }
        assertEquals(new ArrayList<>(again.keySet()), asked);
        return told;
    }

    private static String joined(byte[] a) {
        if (a == null) return "-";
        StringBuilder s = new StringBuilder();
        for (byte x : a) s.append(s.length() == 0 ? "" : ".").append(x);
        return s.toString();
    }
}
