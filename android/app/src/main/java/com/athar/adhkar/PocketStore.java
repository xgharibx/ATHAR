package com.athar.adhkar;

import android.content.Context;
import android.util.Base64;
import android.util.Log;

import org.athark.ear.Evidence;
import org.athark.ear.Listener;
import org.athark.ear.Pocket;
import org.athark.ear.Quran;
import org.athark.ear.Sheikh;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.BitSet;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * What «في جيبي» keeps while the page is asleep: how this person wants to be helped, as the page last said it
 * (src/hifz2/pocket.ts), and what was recited, until the page takes it into its records. Files of the app's own; the
 * sound is among them only for whoever chose to keep their voice (Tape).
 */
final class PocketStore {
    private PocketStore() {}

    private static final String TAG = "AtharPocket", WISH = "wish.json", DRAFT = "draft.json";
    private static final String[] CAUSES = {"silence", "slip", "elsewhere"}, ENDINGS = {null, "mended", "given", "passed", "moved"};
    /** So many recitations wait for the page at most. */
    private static final int WAIT = 60;
    /** And so much of their sound. */
    private static final long TAPES = 500L << 20;

    /** How this person wants to be helped. */
    static final class Wish {
        Sheikh.Level level = Sheikh.Level.SHEIKH;
        /** Help in the reciter's voice; or by knocks only. */
        boolean voice = true;
        int reciter = 6;
        /** An alert is a knock, a tremor of the phone, or both; and a tap on the watch. */
        boolean knocks = true, buzzes, wrist;
        /** «مصحفي بصوتي»: the sound is kept until the page has taken its part. */
        boolean mine;
        Evidence.Habits habits;
        /** Where the mushaf lets one stop, and what the surahs are called. */
        Pocket.Stops stops;
        String[] names = {};
    }

    private static File folder(Context context) {
        final File f = new File(context.getNoBackupFilesDir(), "pocket");
        //noinspection ResultOfMethodCallIgnored
        f.mkdirs();
        return f;
    }

    // ── How to be helped ──

    static void setWish(Context context, JSONObject wish) throws IOException {
        write(new File(folder(context), WISH), wish.toString());
    }

    static Wish wish(Context context) {
        final Wish w = new Wish();
        try {
            final JSONObject o = new JSONObject(read(new File(folder(context), WISH)));
            w.level = Sheikh.Level.valueOf(o.optString("level", "sheikh").toUpperCase(Locale.ROOT));
            w.voice = o.optBoolean("voice", true);
            w.reciter = o.optInt("reciter", 6);
            w.knocks = o.optBoolean("knocks", true);
            w.buzzes = o.optBoolean("buzzes", false);
            w.wrist = o.optBoolean("wrist", false);
            w.mine = o.optBoolean("mine", false);
            w.habits = EarPlugin.habits(o.optJSONObject("habits"));
            final byte[] bits = Base64.decode(o.optString("stops"), Base64.DEFAULT);
            if (bits.length > 0) {
                final BitSet all = BitSet.valueOf(bits);
                w.stops = all::get;
            }
            final JSONArray names = o.optJSONArray("names");
            if (names != null) {
                w.names = new String[names.length()];
                for (int i = 0; i < w.names.length; i++) w.names[i] = names.getString(i);
            }
        } catch (IOException | JSONException | IllegalArgumentException e) {
            // Nothing was said yet: as a sheikh does.
        }
        return w;
    }

    // ── What to recite ──

    static int[][] ranges(JSONObject what) {
        final JSONArray list = what.optJSONArray("ranges");
        if (list == null || list.length() == 0) return null;
        final int[][] out = new int[list.length()][];
        for (int i = 0; i < out.length; i++) {
            final JSONArray r = list.optJSONArray(i);
            out[i] = new int[] {r.optInt(0), r.optInt(1)};
        }
        return out;
    }
    static int[] words(int[][] ranges) {
        if (ranges == null) return null;
        int n = 0;
        for (int[] r : ranges) n += r[1] - r[0];
        final int[] out = new int[n];
        n = 0;
        for (int[] r : ranges) for (int w = r[0]; w < r[1]; w++) out[n++] = w;
        return out;
    }
    /** How many words of it have been recited, and how many there are; null when it has no end that is known. */
    static int[] far(JSONObject what, Pocket p) {
        final int[][] ranges = ranges(what);
        if (ranges == null) return null;
        int done = 0, all = 0;
        for (int[] r : ranges) {
            if (p.last >= r[0] && p.last < r[1]) done = all + p.last - r[0] + 1;
            all += r[1] - r[0];
        }
        return new int[] {done, all};
    }

    // ── What was recited ──

    /** Kept now and then, in case the phone closes the app in the middle. */
    static void draft(Context context, Pocket p, Wish wish, JSONObject what, long clock) {
        try {
            write(new File(folder(context), DRAFT), record(p, wish, what, Collections.singletonList(p.draft()), clock).toString());
        } catch (IOException | JSONException e) {
            Log.w(TAG, "no draft", e);
        }
    }
    static void dropDraft(Context context) {
        //noinspection ResultOfMethodCallIgnored
        new File(folder(context), DRAFT).delete();
    }
    /** What was cut off some other time becomes a recitation like the others. */
    static void finishDraft(Context context) {
        final File draft = new File(folder(context), DRAFT);
        if (EarService.running() && EarService.state() != null) return;
        // Of one that was cut off it is not known which word is where.
        //noinspection ResultOfMethodCallIgnored
        tape(context, 0).delete();
        if (!draft.isFile()) return;
        try {
            final long at = new JSONObject(read(draft)).getLong("at");
            if (!draft.renameTo(new File(folder(context), at + ".json"))) dropDraft(context);
        } catch (IOException | JSONException e) {
            dropDraft(context);
        }
    }

    /** It is over. Its number (when it began, ms since 1970), or 0 when it could not be kept. */
    static long keep(Context context, Pocket p, Wish wish, JSONObject what, List<Listener.Recited> recited, Tape tape, long clock) {
        try {
            final List<Listener.Recited> all = recited == null || recited.isEmpty() ? Collections.singletonList(p.draft()) : recited;
            // The sound first: whoever finds the record finds it.
            final boolean sound = tape != null && tape(context, 0).renameTo(tape(context, p.startedAt));
            final JSONObject record = record(p, wish, what, all, clock);
            if (sound) record.put("levels", Base64.encodeToString(tape.levels(), Base64.NO_WRAP));
            write(new File(folder(context), p.startedAt + ".json"), record.toString());
            dropDraft(context);
            return p.startedAt;
        } catch (IOException | JSONException e) {
            Log.e(TAG, "not kept", e);
            return 0;
        }
    }

    /** Those the page has not taken yet, the oldest first. */
    static JSONArray records(Context context) {
        if (!EarService.running()) finishDraft(context);
        final File[] files = folder(context).listFiles((d, name) -> name.matches("\\d+\\.json"));
        final JSONArray out = new JSONArray();
        if (files == null) return out;
        Arrays.sort(files, (a, b) -> Long.compare(number(a), number(b)));
        for (int i = Math.max(0, files.length - WAIT); i < files.length; i++) {
            try {
                out.put(new JSONObject(read(files[i])));
            } catch (IOException | JSONException e) {
                // It cannot be read, and its sound is nobody's.
                taken(context, number(files[i]));
            }
        }
        return out;
    }
    static void taken(Context context, long at) {
        //noinspection ResultOfMethodCallIgnored
        new File(folder(context), at + ".json").delete();
        //noinspection ResultOfMethodCallIgnored
        tape(context, at).delete();
    }

    /** The sound of a recitation (Tape), by its number; 0: of the one that is going on. */
    static File tape(Context context, long at) {
        return new File(folder(context), at + ".pcm");
    }
    /** And of one with the page open, by its number (EarPlugin). */
    static File frontTape(Context context, int number) {
        return new File(folder(context), "front-" + number + ".pcm");
    }
    static void dropFrontTapes(Context context) {
        final File[] files = folder(context).listFiles((d, name) -> name.startsWith("front"));
        //noinspection ResultOfMethodCallIgnored
        if (files != null) for (File f : files) f.delete();
    }
    /** Before another begins: the page has not been there for a long while, and the oldest sounds make room. */
    static void makeRoom(Context context) {
        final File[] files = folder(context).listFiles((d, name) -> name.matches("\\d+\\.pcm"));
        if (files == null) return;
        Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        long sum = 0;
        for (File f : files) {
            sum += f.length();
            //noinspection ResultOfMethodCallIgnored
            if (sum > TAPES) f.delete();
        }
    }
    private static long number(File f) {
        return Long.parseLong(f.getName().replace(".json", ""));
    }

    private static JSONObject record(Pocket p, Wish wish, JSONObject what, List<Listener.Recited> recited, long clock) throws JSONException {
        final JSONArray stretches = new JSONArray(), pauses = new JSONArray();
        for (Listener.Recited r : recited) {
            final StringBuilder state = new StringBuilder();
            for (byte b : r.state) state.append(b);
            stretches.put(new JSONObject().put("words", numbers(r.words)).put("at", numbers(r.at)).put("state", state.toString()).put("walk", EarPlugin.walk(r)));
        }
        for (Sheikh.Pause x : p.sheikh.pauses) pauses.put(new JSONObject().put("word", x.word).put("ms", x.ms).put("at", x.at));
        return new JSONObject()
            .put("at", p.startedAt).put("ms", p.took(clock)).put("level", wish.level.name().toLowerCase(Locale.ROOT))
            .put("ranges", what.optJSONArray("ranges"))
            .put("moments", moments(p.sheikh.over())).put("quietly", moments(p.sheikh.quietly))
            .put("pauses", pauses).put("caught", new JSONArray(p.sheikh.caught)).put("recited", stretches);
    }
    private static JSONArray moments(List<Sheikh.Moment> list) throws JSONException {
        final JSONArray out = new JSONArray();
        for (Sheikh.Moment m : list) {
            final JSONObject o = new JSONObject().put("id", m.id).put("cause", CAUSES[m.cause]).put("words", numbers(m.words))
                .put("reason", m.reason).put("sound", m.sound).put("heard", m.heard).put("at", m.at).put("rung", m.rung);
            if (m.there >= 0) o.put("there", m.there);
            if (m.ending > 0) o.put("ending", ENDINGS[m.ending]);
            if (m.as != null) {
                final JSONArray as = new JSONArray();
                for (byte b : m.as) as.put(b);
                o.put("as", as);
            }
            out.put(o);
        }
        return out;
    }
    private static JSONArray numbers(int[] list) {
        final JSONArray out = new JSONArray();
        for (int x : list) out.put(x);
        return out;
    }

    // ── In words ──

    private static String surah(Wish wish, int s) {
        return s <= wish.names.length ? wish.names[s - 1] : String.valueOf(s);
    }
    /** «الملك، الآية ١٧». */
    static String place(Quran q, Wish wish, int word) {
        final int a = q.ayahOf(word);
        return surah(wish, q.surahOfAyah(a)) + "، الآية " + NotificationText.arabicDigits(String.valueOf(q.numberInSurah(a)));
    }
    /** What was recited, from its first word to its last: «الملك ١–١٤», «الملك ٣ إلى القلم ٥». */
    static String name(Quran q, Wish wish, Pocket p) {
        final Listener.Recited r = p.draft();
        int first = -1, last = -1;
        for (int i = 0; i < r.words.length; i++) {
            if (r.state[i] == Listener.COMING || r.state[i] == Listener.MISSED) continue;
            if (first < 0) first = r.words[i];
            last = r.words[i];
        }
        if (first < 0) return "";
        final int a = q.ayahOf(first), b = q.ayahOf(last), s = q.surahOfAyah(a), z = q.surahOfAyah(b);
        final String from = NotificationText.arabicDigits(String.valueOf(q.numberInSurah(a))), to = NotificationText.arabicDigits(String.valueOf(q.numberInSurah(b)));
        return surah(wish, s) + " " + (s != z ? from + " إلى " + surah(wish, z) + " " + to : a == b ? from : from + "–" + to);
    }

    /** A number and what it counts, as Arabic counts: one, two, 3 to 10, 11 to 99, and the hundreds. */
    private static String count(int n, String one, String two, String few, String many, String hundreds) {
        if (n == 1) return one;
        if (n == 2) return two;
        final int rest = n % 100;
        return NotificationText.arabicDigits(String.valueOf(n)) + " " + (rest >= 3 && rest <= 10 ? few : rest > 10 ? many : hundreds);
    }
    static String alerts(int n) {
        return count(n, "تنبيه واحد", "تنبيهان", "تنبيهات", "تنبيهًا", "تنبيه");
    }

    /** How often he was alerted, and how often a word was given, as the record will count them. */
    static int[] counts(Pocket p) {
        int alerts = 0, given = 0;
        for (Sheikh.Moment m : p.sheikh.over()) {
            if (m.rung == 3) given++;
            else if (!(m.cause == Sheikh.STRAYED && m.ending == Sheikh.MOVED)) alerts++;
        }
        return new int[] {alerts, given};
    }
    /** «تنبيهان، وفُتح عليك مرة». */
    static String sum(Pocket p) {
        final int[] n = counts(p);
        final List<String> out = new ArrayList<>();
        if (n[0] > 0) out.add(alerts(n[0]));
        if (n[1] > 0) out.add("فُتح عليك " + count(n[1], "مرة", "مرتين", "مرات", "مرة", "مرة"));
        return out.isEmpty() ? "بلا تنبيه" : String.join("، و", out);
    }

    // ── For the page ──

    /** How it stands. {@code there}: it is going on at all. */
    static JSONObject state(Pocket p, JSONObject what, String trouble, boolean mute, boolean opening, boolean over, long clock) {
        final JSONObject o = new JSONObject();
        try {
            o.put("there", !over).put("trouble", trouble).put("title", what.optString("title")).put("mute", mute);
            o.put("phase", over ? "over" : opening || p == null ? "opening" : new String[] {"listening", "speaking", "paused", "done"}[p.phase]);
            if (p == null) return o;
            final int[] n = counts(p), far = far(what, p);
            o.put("at", p.startedAt).put("placed", p.placed && p.last >= 0).put("last", p.last).put("taken", p.taken).put("resting", p.resting)
                .put("away", p.away).put("alerts", n[0]).put("given", n[1]).put("seconds", p.took(clock) / 1000);
            if (far != null) o.put("done", far[0]).put("all", far[1]);
        } catch (JSONException e) {
            Log.w(TAG, "no state", e);
        }
        return o;
    }

    // ── Files ──

    private static String read(File f) throws IOException {
        try (FileInputStream in = new FileInputStream(f)) {
            final byte[] b = new byte[(int) f.length()];
            int n = 0;
            for (int k; n < b.length && (k = in.read(b, n, b.length - n)) > 0;) n += k;
            return new String(b, 0, n, StandardCharsets.UTF_8);
        }
    }
    /** Whole or not at all. */
    private static void write(File f, String text) throws IOException {
        final File part = new File(f.getPath() + ".part");
        try (FileOutputStream out = new FileOutputStream(part)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
        if (!part.renameTo(f)) throw new IOException("not kept");
    }
}
