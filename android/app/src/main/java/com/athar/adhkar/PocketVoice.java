package com.athar.adhkar;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.net.ConnectivityManager;
import android.os.Build;
import android.os.Handler;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;

import org.athark.ear.Quran;
import org.athark.ear.Signs;

import java.io.IOException;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/**
 * What «في جيبي» sounds and feels like, with the phone locked: the knock, the drops, the reciter's own words, and a tap
 * on the leg. Only a reciter ever reads the Quran here. It is asked, and answers, on the sheikh's own thread.
 */
final class PocketVoice {
    /** He has said the words, or could not. */
    interface Said {
        void over(boolean ok);
    }
    /** Hears what is played, for the films and tests of a debug build (src/debug). */
    interface Tape {
        void played(short[] pcm, int rate);
    }

    static volatile Tape tape;

    private static final String TAG = "AtharPocket";
    /** Longer than this without his voice, and a knock takes its place (ms). */
    private static final int TOO_LATE = 2500;
    private static final AudioAttributes SOUND = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();

    private final Context context;
    private final Handler brain;
    private final PocketSound sound;
    private final boolean knocks, buzzes;
    private final Vibrator vibrator;
    /** Fetching what may be needed, and what is needed now: one may not wait for the other. */
    private final ExecutorService ahead = Executors.newSingleThreadExecutor(), now = Executors.newSingleThreadExecutor();

    private AudioTrack playing;
    private int turn;
    /** Words made ready before they were asked for, the latest few. */
    private final Map<String, PocketSound.Phrase> ready = new LinkedHashMap<String, PocketSound.Phrase>() {
        @Override
        protected boolean removeEldestEntry(Entry<String, PocketSound.Phrase> eldest) {
            return size() > 6;
        }
    };

    PocketVoice(Context context, Quran quran, int reciter, boolean knocks, boolean buzzes, Handler brain) {
        this.context = context;
        this.brain = brain;
        this.knocks = knocks;
        this.buzzes = buzzes;
        sound = new PocketSound(context, quran, reciter);
        vibrator = vibrator(context);
    }

    @SuppressWarnings("deprecation")
    private static Vibrator vibrator(Context context) {
        if (Build.VERSION.SDK_INT >= 31) {
            final VibratorManager all = context.getSystemService(VibratorManager.class);
            return all == null ? null : all.getDefaultVibrator();
        }
        return (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
    }

    // ── His words ──

    /** The sound around this word may be needed: it is fetched before it is asked for. */
    void near(int word) {
        run(ahead, () -> {
            try {
                sound.near(word);
            } catch (IOException e) {
                Log.i(TAG, "not at hand yet: " + e.getMessage());
            }
        });
    }

    /** A passage that was chosen, all of it, while the phone is on a connection that costs nothing: it may be recited where there is none. */
    void bring(int[][] ranges) {
        final ConnectivityManager net = context.getSystemService(ConnectivityManager.class);
        if (net == null || net.isActiveNetworkMetered()) return;
        run(ahead, () -> {
            try {
                sound.all(ranges);
            } catch (IOException e) {
                Log.i(TAG, "not all of it: " + e.getMessage());
            }
        });
    }

    /** These words in his voice. {@code said} is told once, on the sheikh's thread; not at all when it is hushed. */
    void say(int[] words, Said said) {
        hush();
        final int mine = turn;
        final Runnable late = () -> {
            if (mine != turn) return;
            turn++;
            said.over(false);
        };
        brain.postDelayed(late, TOO_LATE);
        final PocketSound.Phrase had = ready.get(Arrays.toString(words));
        if (had != null) {
            brain.removeCallbacks(late);
            play(had.pcm, had.rate, () -> said.over(true), () -> said.over(false));
            return;
        }
        run(now, () -> {
            PocketSound.Phrase p = null;
            try {
                p = sound.phrase(words);
            } catch (IOException e) {
                Log.i(TAG, "his voice cannot be had: " + e.getMessage());
            }
            final PocketSound.Phrase got = p;
            brain.post(() -> {
                if (mine != turn) return;
                brain.removeCallbacks(late);
                if (got == null) {
                    turn++;
                    said.over(false);
                } else play(got.pcm, got.rate, () -> said.over(true), () -> said.over(false));
            });
        });
    }

    /** They will most likely be asked for in a moment. */
    void prepare(int[] words) {
        if (words.length == 0 || ready.containsKey(Arrays.toString(words))) return;
        run(now, () -> {
            try {
                final PocketSound.Phrase p = sound.phrase(words);
                brain.post(() -> ready.put(Arrays.toString(words), p));
            } catch (IOException e) {
                Log.i(TAG, "not ready: " + e.getMessage());
            }
        });
    }

    /** Whatever he was saying is over, and nothing comes of it. */
    void hush() {
        turn++;
        stop();
    }

    // ── Signs ──

    void knock(boolean twice) {
        if (knocks) play(Signs.knock(twice), Signs.RATE, null, null);
        if (buzzes) buzz(twice ? new long[] {0, 60, 130, 60} : new long[] {0, 70}, 200);
    }
    /** Drops of water; with {@code buzz}, in milliseconds of rest and of tremor, for whoever feels and does not hear. */
    void sign(short[] drops, long... buzz) {
        play(drops, Signs.RATE, null, null);
        if (buzzes && buzz.length > 0) buzz(buzz, 120);
    }

    /** As an alarm is allowed to: whoever chose to be tapped on the leg wants it on silent too. */
    @SuppressWarnings("deprecation")
    private void buzz(long[] times, int strength) {
        if (vibrator == null || !vibrator.hasVibrator()) return;
        if (Build.VERSION.SDK_INT < 26) {
            vibrator.vibrate(times, -1, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
            return;
        }
        final int[] strong = new int[times.length];
        for (int i = 1; i < strong.length; i += 2) strong[i] = strength;
        final VibrationEffect e = VibrationEffect.createWaveform(times, strong, -1);
        if (Build.VERSION.SDK_INT >= 33) vibrator.vibrate(e, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
        else vibrator.vibrate(e, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
    }

    // ── Sounding ──

    /**
     * Silence, for as long as he listens. With it the line to the earphones stays open: over Bluetooth a knock would else
     * be over before the line is. And the phone gives the earphones' button to whoever is sounding; to nobody else, then,
     * not to the app's own player that lies there paused.
     */
    private AudioTrack line;
    private boolean noLine;

    void line(boolean open) {
        if (open == (line != null) || open && noLine) return;
        if (!open) {
            end(line);
            line = null;
            return;
        }
        try {
            final short[] nothing = new short[Signs.RATE];
            final AudioTrack t = track(nothing, Signs.RATE);
            t.setLoopPoints(0, nothing.length, -1);
            t.play();
            line = t;
        } catch (IllegalStateException | IllegalArgumentException | UnsupportedOperationException e) {
            Log.w(TAG, "no line", e);
            noLine = true;
        }
    }

    private static AudioTrack track(short[] pcm, int rate) {
        final AudioTrack t = new AudioTrack.Builder().setAudioAttributes(SOUND)
            .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.length * 2).build();
        if (t.write(pcm, 0, pcm.length) == pcm.length) return t;
        t.release();
        throw new IllegalStateException("not all of it");
    }

    private void stop() {
        final AudioTrack was = playing;
        playing = null;
        if (was != null) end(was);
    }
    private static void end(AudioTrack was) {
        try {
            was.pause();
            was.flush();
        } catch (IllegalStateException e) {
            // Over already.
        }
        was.release();
    }

    /** One sound at a time. {@code over} when it has ended by itself, {@code not} when the phone cannot play it. */
    private void play(short[] pcm, int rate, Runnable over, Runnable not) {
        stop();
        final int mine = turn;
        AudioTrack t = null;
        try {
            t = track(pcm, rate);
            t.play();
        } catch (IllegalStateException | IllegalArgumentException | UnsupportedOperationException e) {
            Log.w(TAG, "no sound", e);
            if (t != null) t.release();
            if (not != null) brain.post(() -> {
                if (mine == turn) not.run();
            });
            return;
        }
        final Tape ear = tape;
        if (ear != null) ear.played(pcm, rate);
        final AudioTrack its = t;
        playing = its;
        // By the clock: the phone's own marker does not always come.
        brain.postDelayed(() -> {
            if (playing == its) stop();
            if (over != null && mine == turn) over.run();
        }, pcm.length * 1000L / rate + 60);
    }

    void close() {
        hush();
        line(false);
        sound.close();
        ahead.shutdownNow();
        now.shutdownNow();
        if (vibrator != null) vibrator.cancel();
    }

    private static void run(ExecutorService where, Runnable what) {
        try {
            where.execute(what);
        } catch (RejectedExecutionException e) {
            // It is closing.
        }
    }
}
