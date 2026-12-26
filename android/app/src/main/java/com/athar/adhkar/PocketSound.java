package com.athar.adhkar;

import android.content.Context;
import android.media.MediaCodec;
import android.media.MediaFormat;

import org.athark.ear.Cut;
import org.athark.ear.Mp3;
import org.athark.ear.Quran;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * A few words of a reciter, out of his recording of the whole surah (Quran.com's, timed word by word): only the seconds
 * around them are fetched, and kept on the phone. The page does the same for a sitting before one's eyes
 * (src/hifz2/voice.ts); this goes on when the page is asleep. Everything here takes time: never on the main thread.
 */
final class PocketSound {
    /** Al-Husary's murattal, for the reciters whose files cannot be counted out (their moments differ in size). */
    private static final int HUSARY = 6;
    private static final String SOURCE = "https://api.qurancdn.com/api/qdc/audio/reciters/%d/audio_files?chapter=%d&segments=true";
    /** A piece of a recording as it is kept: four seconds or so. And how much is kept in all. */
    private static final int PIECE = 64 * 1024;
    private static final long MOST = 80L << 20;
    /** Enough of a file's beginning to see how it is made. */
    private static final int HEAD = 16_384;
    /** Fetched around the words (ms): the timing is not exact, and how loud he is must be known. */
    private static final int AROUND = 1500;
    /** In four ayahs a word of the mushaf is timed together with the one before it, or not (src/quran2/data/text.ts, JOINED). */
    private static final int[][] JOINED = {{2, 181, 3}, {8, 6, 4}, {13, 37, 8}, {37, 130, 3}};

    /** Words ready to sound. */
    static final class Phrase {
        final short[] pcm;
        final int rate;
        Phrase(short[] pcm, int rate) {
            this.pcm = pcm;
            this.rate = rate;
        }
    }

    /** One surah in one voice: where its file is and how it is made, and of each ayah [word, from, to] (ms). */
    private static final class Surah {
        String name, url;
        Mp3.Layout layout;
        final Map<Integer, double[][]> ayahs = new HashMap<>();
    }

    private final File dir;
    private final Quran q;
    private final int reciter;
    private final Map<Integer, Surah> surahs = new HashMap<>();
    private volatile boolean closed;

    PocketSound(Context context, Quran q, int reciter) {
        dir = new File(context.getCacheDir(), "pocket-sound");
        this.q = q;
        this.reciter = reciter;
    }

    void close() {
        closed = true;
    }

    // ── What is asked of it ──

    /** These words, one after the other in one surah, in his voice. Throws when they cannot be had. */
    Phrase phrase(int[] words) throws IOException {
        final int s = surah(words[0]);
        final Surah x = open(s);
        final double[] first = span(x, words[0]), last = span(x, words[words.length - 1]), next = span(x, words[words.length - 1] + 1);
        if (first == null || last == null || last[1] <= first[0]) throw new IOException("no timing");
        final double from = Math.max(0, first[0] - AROUND), to = last[1] + AROUND;
        final byte[] mp3 = read(x, (long) (x.layout.start + from * x.layout.perMs), (long) (x.layout.start + to * x.layout.perMs));
        final int whole = Mp3.nextFrame(mp3, 0);
        if (whole < 0) throw new IOException("no sound");
        // From the first whole frame on; the moment it stands for is where it was in the file.
        final double began = ((long) (x.layout.start + from * x.layout.perMs) + whole - x.layout.start) / x.layout.perMs / 1000;
        final int[] rate = {0};
        final float[] sound = decode(whole == 0 ? mp3 : Arrays.copyOfRange(mp3, whole, mp3.length), rate);
        final Cut cut = new Cut(sound, rate[0]);
        final double end = sound.length / (double) rate[0];
        final double most = next != null && next[0] >= last[1] - 1 ? next[0] / 1000 - began : last[1] / 1000 - began + 0.4;
        final List<double[]> parts = cut.of(first[0] / 1000 - began, last[1] / 1000 - began, first[1] / 1000 - began, last[0] / 1000 - began, Math.min(end, most));
        if (parts == null) throw new IOException("no voice there");
        return new Phrase(joined(sound, rate[0], parts, cut.gain()), rate[0]);
    }

    /** Have the sound around this word at hand. */
    void near(int word) throws IOException {
        final Surah x = open(surah(word));
        final double[] a = span(x, Math.max(q.first(surah(word), 1), word - 3)), b = span(x, Math.min(lastOf(word), word + 3));
        if (a != null && b != null) read(x, (long) (x.layout.start + Math.max(0, a[0] - AROUND) * x.layout.perMs), (long) (x.layout.start + (b[1] + AROUND) * x.layout.perMs));
    }

    /** All of a passage, so that it can be helped with where there is no connection. Stops when it is closed, or when that would be too much. */
    void all(int[][] ranges) throws IOException {
        long taken = 0;
        for (int[] r : ranges) {
            for (int w = r[0]; w < r[1];) {
                final Surah x = open(surah(w));
                final int end = Math.min(r[1], lastOf(w) + 1);
                final double[] a = span(x, w), b = span(x, end - 1);
                w = end;
                if (a == null || b == null) continue;
                final long to = (long) (x.layout.start + (b[1] + AROUND) * x.layout.perMs);
                for (long from = (long) (x.layout.start + Math.max(0, a[0] - AROUND) * x.layout.perMs); from < to; from += PIECE) {
                    if (closed || (taken += PIECE) > MOST / 2) return;
                    read(x, from, Math.min(to, from + PIECE));
                }
            }
        }
    }

    // ── Where a word is ──

    private int surah(int word) {
        return q.surahOfAyah(q.ayahOf(word));
    }
    private int lastOf(int word) {
        final int s = surah(word);
        return s == 114 ? q.words - 1 : q.first(s + 1, 1) - 1;
    }

    /** When a word is said, in the time of the surah's file (ms); null when it is not timed. */
    private double[] span(Surah x, int word) {
        if (word >= q.words) return null;
        final int ayah = q.ayahOf(word), s = q.surahOfAyah(ayah), a = q.numberInSurah(ayah);
        final double[][] words = x.ayahs.get(a);
        if (words == null || !x.name.endsWith("-" + s)) return null;
        int n = word - q.first(s, a) + 1, most = 0;
        for (double[] w : words) most = Math.max(most, (int) w[0]);
        for (int[] j : JOINED) if (j[0] == s && j[1] == a && most < q.after(s, a) - q.first(s, a) && n > j[2]) n--;
        for (double[] w : words) if (w[0] == n) return new double[] {w[1], w[2]};
        return null;
    }

    private synchronized Surah open(int s) throws IOException {
        Surah x = surahs.get(s);
        if (x == null) {
            x = load(reciter, s);
            if (x.layout == null && reciter != HUSARY) x = load(HUSARY, s);
            if (x.layout == null) throw new IOException("a file that cannot be counted out");
            surahs.put(s, x);
        }
        return x;
    }

    private Surah load(int who, int s) throws IOException {
        final Surah x = new Surah();
        x.name = who + "-" + s;
        final File kept = new File(folder(x), "timing.json");
        byte[] text = kept.isFile() ? bytes(new FileInputStream(kept)) : null;
        final boolean fresh = text == null;
        if (fresh) text = fetch(String.format(java.util.Locale.ROOT, SOURCE, who, s), null);
        try {
            final JSONObject file = new JSONObject(new String(text, StandardCharsets.UTF_8)).getJSONArray("audio_files").getJSONObject(0);
            x.url = file.getString("audio_url");
            final JSONArray verses = file.getJSONArray("verse_timings");
            for (int i = 0; i < verses.length(); i++) {
                final JSONObject v = verses.getJSONObject(i);
                final JSONArray list = v.getJSONArray("segments");
                final List<double[]> words = new ArrayList<>();
                for (int k = 0; k < list.length(); k++) {
                    final JSONArray g = list.getJSONArray(k);
                    if (g.length() == 3) words.add(new double[] {g.getDouble(0), g.getDouble(1), g.getDouble(2)});
                }
                x.ayahs.put(Integer.parseInt(v.getString("verse_key").split(":")[1]), words.toArray(new double[0][]));
            }
        } catch (JSONException | NumberFormatException e) {
            throw new IOException(e);
        }
        if (fresh) write(kept, text);
        byte[] head = read(x, 0, HEAD);
        final int tag = Mp3.tagBytes(head);
        head = tag > HEAD / 2 ? read(x, tag, tag + HEAD) : Arrays.copyOfRange(head, tag, head.length);
        x.layout = Mp3.layoutOf(head, tag);
        return x;
    }

    // ── Pieces of his recording ──

    private File folder(Surah x) {
        return new File(dir, x.name);
    }

    /** Bytes [from, to) of a surah's file, or up to its end: from the phone what is there, and the rest fetched in one go. */
    private byte[] read(Surah x, long from, long to) throws IOException {
        final int first = (int) (from / PIECE), last = (int) ((to - 1) / PIECE);
        final File folder = folder(x);
        for (int i = first; i <= last;) {
            if (piece(folder, i).isFile()) {
                i++;
                continue;
            }
            int j = i;
            while (j < last && !piece(folder, j + 1).isFile()) j++;
            final byte[] got = fetch(x.url, "bytes=" + (long) i * PIECE + "-" + ((long) (j + 1) * PIECE - 1));
            for (int k = i; k <= j; k++) {
                final int p = (k - i) * PIECE;
                if (p < got.length) write(piece(folder, k), Arrays.copyOfRange(got, p, Math.min(got.length, p + PIECE)));
            }
            tidy();
            i = j + 1;
        }
        final ByteArrayOutputStream out = new ByteArrayOutputStream((int) (to - from));
        for (int i = first; i <= last && piece(folder, i).isFile(); i++) {
            final byte[] b = bytes(new FileInputStream(piece(folder, i)));
            final int a = (int) Math.max(0, from - (long) i * PIECE), z = (int) Math.min(b.length, to - (long) i * PIECE);
            if (z > a) out.write(b, a, z - a);
        }
        // It was used just now: it goes last.
        //noinspection ResultOfMethodCallIgnored
        folder.setLastModified(System.currentTimeMillis());
        return out.toByteArray();
    }

    private static File piece(File folder, int i) {
        return new File(folder, i + ".mp3");
    }

    /** What was not used for longest goes first. */
    private void tidy() {
        final File[] all = dir.listFiles();
        if (all == null) return;
        long sum = 0;
        final Map<File, Long> sizes = new HashMap<>(), used = new HashMap<>();
        for (File f : all) {
            long n = 0;
            final File[] in = f.listFiles();
            if (in != null) for (File p : in) n += p.length();
            sizes.put(f, n);
            used.put(f, f.lastModified());
            sum += n;
        }
        if (sum <= MOST) return;
        Arrays.sort(all, (a, b) -> Long.compare(used.get(a), used.get(b)));
        for (int i = 0; i < all.length - 1 && sum > MOST; i++) {
            final File[] in = all[i].listFiles();
            //noinspection ResultOfMethodCallIgnored
            if (in != null) for (File p : in) p.delete();
            //noinspection ResultOfMethodCallIgnored
            all[i].delete();
            sum -= sizes.get(all[i]);
        }
    }

    private static byte[] fetch(String url, String range) throws IOException {
        final HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(5000);
            c.setReadTimeout(7000);
            if (range != null) c.setRequestProperty("Range", range);
            final int said = c.getResponseCode();
            // Past the file's end there is nothing; and the whole file, when a part was asked for, would be hundreds of megabytes.
            if (range != null && said == 416) return new byte[0];
            if (said != (range == null ? 200 : 206)) throw new IOException("HTTP " + said);
            return bytes(c.getInputStream());
        } finally {
            c.disconnect();
        }
    }

    private static byte[] bytes(InputStream from) throws IOException {
        try (InputStream in = from) {
            final ByteArrayOutputStream out = new ByteArrayOutputStream(1 << 16);
            final byte[] some = new byte[1 << 14];
            for (int n; (n = in.read(some)) > 0;) out.write(some, 0, n);
            return out.toByteArray();
        }
    }

    /** Whole or not at all: the phone may close the app in the middle, and the same piece may be fetched twice at once, ahead of time and because it is needed now. */
    private static void write(File file, byte[] b) throws IOException {
        final File folder = file.getParentFile(), part = new File(file.getPath() + "." + Thread.currentThread().getId() + ".part");
        if (folder != null && !folder.isDirectory() && !folder.mkdirs() && !folder.isDirectory()) throw new IOException("no room");
        try (FileOutputStream out = new FileOutputStream(part)) {
            out.write(b);
        }
        if (!part.renameTo(file)) throw new IOException("not kept");
    }

    // ── From the file's bytes to a sound ──

    /** Frames of an MP3 file as samples in one channel, between -1 and 1. */
    private static float[] decode(byte[] mp3, int[] rateOut) throws IOException {
        float[] out = new float[0];
        for (byte[] part : Mp3.partsOf(mp3)) {
            final Mp3.Frame f = Mp3.frameAt(part, 0);
            if (rateOut[0] == 0) rateOut[0] = f.rate;
            if (f.rate != rateOut[0]) continue;
            final float[] some = decodePart(part, f);
            final int had = out.length;
            out = Arrays.copyOf(out, had + some.length);
            System.arraycopy(some, 0, out, had, some.length);
        }
        if (out.length == 0) throw new IOException("nothing decoded");
        return out;
    }

    private static float[] decodePart(byte[] b, Mp3.Frame first) throws IOException {
        int frames = 0;
        for (int p = 0; p < b.length; frames++) {
            final Mp3.Frame f = Mp3.frameAt(b, p);
            if (f == null) break;
            p += f.bytes;
        }
        final float[] out = new float[(frames + 4) * first.samples];
        final MediaCodec codec = MediaCodec.createDecoderByType(MediaFormat.MIMETYPE_AUDIO_MPEG);
        int n = 0;
        try {
            codec.configure(MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_MPEG, first.rate, first.channels), null, null, 0);
            codec.start();
            final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int p = 0, given = 0, channels = first.channels;
            boolean fed = false;
            for (int idle = 0; idle < 200;) {
                if (!fed) {
                    final int in = codec.dequeueInputBuffer(5_000);
                    if (in >= 0) {
                        final Mp3.Frame f = Mp3.frameAt(b, p);
                        final ByteBuffer to = codec.getInputBuffer(in);
                        if (f == null || p + f.bytes > b.length || to == null) {
                            codec.queueInputBuffer(in, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            fed = true;
                        } else {
                            to.clear();
                            to.put(b, p, f.bytes);
                            codec.queueInputBuffer(in, 0, f.bytes, 1_000_000L * given++ * first.samples / first.rate, 0);
                            p += f.bytes;
                        }
                    }
                }
                final int got = codec.dequeueOutputBuffer(info, 5_000);
                if (got == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) channels = codec.getOutputFormat().getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                else if (got >= 0) {
                    idle = 0;
                    final ByteBuffer from = codec.getOutputBuffer(got);
                    if (from != null && info.size > 0) {
                        from.position(info.offset).limit(info.offset + info.size);
                        final java.nio.ShortBuffer s = from.order(ByteOrder.nativeOrder()).asShortBuffer();
                        while (s.remaining() >= channels && n < out.length) {
                            float sum = 0;
                            for (int c = 0; c < channels; c++) sum += s.get();
                            out[n++] = sum / channels / 32768f;
                        }
                    }
                    codec.releaseOutputBuffer(got, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                } else idle++;
            }
        } catch (IllegalStateException e) {
            throw new IOException(e);
        } finally {
            codec.release();
        }
        return Arrays.copyOf(out, n);
    }

    /** The stretches one after the other, with no click where they were cut. */
    private static short[] joined(float[] sound, int rate, List<double[]> parts, double gain) {
        int n = 0;
        for (double[] p : parts) n += Math.max(0, (int) ((p[1] - p[0]) * rate));
        final short[] out = new short[n];
        final int in = (int) (0.012 * rate), fade = (int) (0.03 * rate);
        int o = 0;
        for (double[] p : parts) {
            final int from = Math.max(0, (int) (p[0] * rate)), length = Math.max(0, (int) ((p[1] - p[0]) * rate));
            for (int i = 0; i < length; i++, o++) {
                final double edge = Math.min(1, Math.min(i / (double) in, (length - 1 - i) / (double) fade));
                final double v = from + i < sound.length ? sound[from + i] * gain * Math.max(0, edge) : 0;
                out[o] = (short) Math.round(32767 * Math.max(-1, Math.min(1, v)));
            }
        }
        return out;
    }
}
