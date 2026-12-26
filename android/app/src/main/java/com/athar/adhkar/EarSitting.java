package com.athar.adhkar;

import android.annotation.SuppressLint;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.util.Log;

import org.athark.ear.Evidence;
import org.athark.ear.Follower;
import org.athark.ear.Hearing;
import org.athark.ear.Listener;

import java.util.Collections;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * One sitting: the microphone on a thread of its own, the listener on another.
 * It lives while the page of «العرض» is open, or «في جيبي» goes on (EarService). Sound is heard and dropped, but for
 * what goes on a tape when the page asked for one.
 */
final class EarSitting {
    /** What the page is told. Called from the sitting's threads. */
    interface Page {
        void news(List<Listener.Event> events, Listener.View view, int behindMs);

        void level(float level);

        /** «busy», «call», «back» or «stopped»; «others» when another app begins to play something of its own. */
        void trouble(String what);
    }

    /** A recording in the microphone's place. Only the tests' own build has one (src/debug). */
    interface Cable {
        /** Write the recording's next samples over the microphone's. */
        void over(short[] pcm, int n);
    }

    static volatile Cable cable;

    private static final String TAG = "AtharEar";
    private static final int RATE = 16_000;
    /** A tenth of a second. */
    private static final int PART = RATE / 10;
    /** A breath of silence where the sound was cut, so that nothing said before runs into what comes after. */
    private static final int GAP = 3 * PART;
    /** Two seconds of silence: with them after it, the last word is judged at once. */
    private static final int AFTER = 2 * RATE;

    private final Context context;
    private final Page page;
    private final Listener listener;
    private final Hearing hearing;
    /** For «مصحفي بصوتي»: whatever the listener is given, and nothing else. */
    private final Tape tape;
    private final Object more = new Object();
    /** What the page asked for, done between two steps: only one thread touches the listener. */
    private final Queue<Runnable> asked = new ConcurrentLinkedQueue<>();
    private final Thread work;
    private volatile Thread capture;
    private volatile boolean open = true;
    private volatile boolean deaf;
    private volatile boolean failed;

    /** With the phone in a pocket the model listens every 0.8 s, and not every 0.4: half the work, and as many slips heard (phase-5/RESULTS.md). */
    static Hearing.Windows sparing() {
        final Hearing.Windows w = new Hearing.Windows();
        w.hop = 40;
        return w;
    }

    EarSitting(Context context, EarParts parts, int[] words, Evidence.Habits habits, Hearing.Windows windows, Tape tape, Page page) {
        this.context = context.getApplicationContext();
        this.page = page;
        this.tape = tape;
        listener = new Listener(parts.quran, parts.atlas, parts.voices, new Follower.Costs(), new Listener.Manner());
        listener.habits = habits;
        hearing = new Hearing(parts.model, windows, listener);
        if (words == null) listener.anywhere();
        else listener.passage(words);
        work = new Thread(this::listen, "ear-listener");
    }

    /** False when the microphone cannot be had. */
    boolean start() {
        AudioRecord record = microphone();
        if (record == null) return false;
        work.start();
        capture(record);
        return true;
    }

    /** Hear nothing for a while: the reciter's voice is playing. */
    void deafen(boolean on) {
        deaf = on;
        if (on) page.level(0);
        else others(true);
    }

    /** Let go of the microphone, or take it back. False when it cannot be had. */
    boolean rest(boolean on) {
        if (on) {
            quiet();
            page.level(0);
            return true;
        }
        if (!open || capture != null) return open;
        AudioRecord record = microphone();
        if (record == null) return false;
        hear(new short[GAP], GAP);
        capture(record);
        return true;
    }

    /** New sound, for the listener, and for the tape: both count the same frames. */
    private void hear(short[] pcm, int n) {
        hearing.feed(pcm, n);
        if (tape != null) tape.add(pcm, n);
    }

    void lookAgain() {
        asked.add(listener::lookAgain);
        wake();
    }

    /** The voice has stopped near the end of a turn: what was said last is understood now, and not a second later. */
    void hurry() {
        if (deaf) return;
        hearing.hurry();
        wake();
    }

    /**
     * A lesson's turn is over: what was said last is judged at once, told, and given back. Nothing is
     * heard until {@code deafen(false)}. Waits for the listener, so not on the main thread.
     */
    List<Listener.Recited> settle() {
        deaf = true;
        final CountDownLatch done = new CountDownLatch(1);
        final AtomicReference<List<Listener.Recited>> said = new AtomicReference<>(Collections.emptyList());
        asked.add(() -> {
            hear(new short[AFTER], AFTER);
            while (hearing.step(false)) tell();
            said.set(listener.recited());
            done.countDown();
        });
        wake();
        try {
            if (!done.await(10, TimeUnit.SECONDS)) Log.w(TAG, "the turn was not settled in time");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return said.get();
    }

    /** The same reciter's next turn: these words now. */
    void turn(int[] words) {
        asked.add(() -> {
            listener.turnTo(words);
            tell();
        });
        wake();
    }

    /** «قلتُها صحيحة»: this is how they say these sounds, the sound and what is heard. */
    void believe(int[][] ways) {
        asked.add(() -> {
            for (int[] w : ways) listener.believe(w[0], w[1]);
        });
        wake();
    }

    short[] clip(int from, int to) {
        return hearing.clip(from, to);
    }

    /** The end: what was said last is settled, and everything recited is given back. Waits for the listener, so not on the main thread. */
    List<Listener.Recited> close() {
        quiet();
        open = false;
        wake();
        try {
            work.join(20_000);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        if (tape != null) tape.end();
        return listener.recited();
    }

    int frames() {
        return (int) hearing.settled();
    }

    private void wake() {
        synchronized (more) {
            more.notifyAll();
        }
    }

    // ── The listener's thread ──

    private void listen() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_DISPLAY);
        try {
            while (open) {
                for (Runnable r; (r = asked.poll()) != null;) r.run();
                if (hearing.step(false)) {
                    tell();
                    continue;
                }
                synchronized (more) {
                    if (open && asked.isEmpty()) more.wait(200);
                }
            }
            while (hearing.step(true)) tell();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException e) {
            Log.e(TAG, "the listener stopped", e);
            fail();
        }
    }

    private void tell() {
        page.news(listener.drain(), listener.view(), (int) (hearing.heard() - hearing.settled()) * 20);
    }

    private void fail() {
        if (failed) return;
        failed = true;
        page.trouble("stopped");
    }

    // ── The microphone's thread ──

    /** The voice as it is: this source is given without noise suppression or gain control where the phone allows it. */
    @SuppressLint("MissingPermission")
    private AudioRecord microphone() {
        int least = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        try {
            AudioRecord record = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(least * 2, RATE * 2 * 2));
            if (record.getState() == AudioRecord.STATE_INITIALIZED) {
                record.startRecording();
                if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) return record;
            }
            record.release();
        } catch (RuntimeException e) {
            Log.w(TAG, "no microphone", e);
        }
        return null;
    }

    /** The wish that others be quiet, while it is granted. */
    private volatile AudioFocusRequest focus;

    /** What plays elsewhere on the phone, music or a radio, waits while someone recites, and may go on after. */
    private synchronized void others(boolean wait) {
        if (Build.VERSION.SDK_INT < 26) return;
        AudioManager sound = context.getSystemService(AudioManager.class);
        AudioFocusRequest had = focus;
        if (wait && had == null) {
            AudioFocusRequest wish = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                    // The page's own voice, the reciter that helps, may take it for a moment: then it is asked for again.
                    .setOnAudioFocusChangeListener(change -> {
                        if (change != AudioManager.AUDIOFOCUS_LOSS) return;
                        focus = null;
                        page.trouble("others");
                    }, new Handler(Looper.getMainLooper()))
                    .build();
            if (sound.requestAudioFocus(wish) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) focus = wish;
        } else if (!wait && had != null) {
            sound.abandonAudioFocusRequest(had);
            focus = null;
        }
    }

    private void capture(AudioRecord record) {
        others(true);
        Thread t = new Thread(() -> read(record), "ear-microphone");
        capture = t;
        t.start();
    }

    private void quiet() {
        others(false);
        Thread t = capture;
        capture = null;
        if (t == null || t == Thread.currentThread()) return;
        try {
            t.join(2_000);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void read(AudioRecord record) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        final Thread me = Thread.currentThread();
        final AtomicBoolean taken = new AtomicBoolean();
        final Object watch = watchCalls(record, taken);
        try {
            final short[] pcm = new short[PART];
            boolean cut = false;
            while (capture == me) {
                int n = record.read(pcm, 0, PART);
                if (n <= 0) {
                    if (capture == me) fail();
                    break;
                }
                if (deaf || taken.get()) {
                    cut = true;
                    continue;
                }
                Cable c = cable;
                if (c != null) c.over(pcm, n);
                if (cut) hear(new short[GAP], GAP);
                cut = false;
                hear(pcm, n);
                page.level(levelOf(pcm, n));
                wake();
            }
        } finally {
            unwatchCalls(watch);
            try {
                record.stop();
            } catch (IllegalStateException e) {
                Log.i(TAG, "stopped already");
            }
            record.release();
        }
    }

    /** The level a voice shows on the meter, as on the website (src/hifz2/ear/webEar.ts): a quiet voice already moves it. */
    private static float levelOf(short[] pcm, int n) {
        double sum = 0;
        for (int i = 0; i < n; i++) sum += (double) pcm[i] * pcm[i];
        return (float) Math.min(1, Math.sqrt(sum / n) / 32768 * 6);
    }

    /** During a call the phone hands the microphone over and gives us silence: the page is told, and nothing is heard meanwhile. */
    private Object watchCalls(AudioRecord record, AtomicBoolean taken) {
        if (Build.VERSION.SDK_INT < 29) return null;
        final int mine = record.getAudioSessionId();
        final AudioManager sound = context.getSystemService(AudioManager.class);
        final Handler main = new Handler(Looper.getMainLooper());
        AudioManager.AudioRecordingCallback watch = new AudioManager.AudioRecordingCallback() {
            @Override
            public void onRecordingConfigChanged(List<AudioRecordingConfiguration> all) {
                for (AudioRecordingConfiguration x : all) {
                    if (Build.VERSION.SDK_INT < 29 || x.getClientAudioSessionId() != mine) continue;
                    boolean silent = x.isClientSilenced();
                    if (taken.compareAndSet(!silent, silent)) page.trouble(silent ? "call" : "back");
                }
            }
        };
        sound.registerAudioRecordingCallback(watch, main);
        // A call may have been going on when it began: that is no change, so nobody tells of it.
        main.post(() -> watch.onRecordingConfigChanged(sound.getActiveRecordingConfigurations()));
        return watch;
    }

    private void unwatchCalls(Object watch) {
        if (watch != null && Build.VERSION.SDK_INT >= 29) {
            context.getSystemService(AudioManager.class).unregisterAudioRecordingCallback((AudioManager.AudioRecordingCallback) watch);
        }
    }
}
