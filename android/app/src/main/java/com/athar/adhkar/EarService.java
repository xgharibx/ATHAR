package com.athar.adhkar;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;

import org.athark.ear.Listener;
import org.athark.ear.Pocket;
import org.athark.ear.Quran;
import org.athark.ear.Sheikh;
import org.athark.ear.Signs;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * «في جيبي»: Athar goes on listening with the phone locked, and even when the app is swept away. It holds the
 * microphone (EarSitting), the sheikh (org.athark.ear.Pocket), his voice (PocketVoice) and the card on the locked
 * screen (PocketCard), and writes down what was recited (PocketStore); the page makes a record of it when it is next
 * awake (src/hifz2/pocket.ts).
 *
 * It begins from the open app, from «سمّع لي» (SammiActivity) or from its tile, and from nowhere else.
 */
public class EarService extends Service {
    static final String BEGIN = "com.athar.adhkar.EAR_BEGIN", TOGGLE = "com.athar.adhkar.EAR_TOGGLE", HELP = "com.athar.adhkar.EAR_HELP",
        FINISH = "com.athar.adhkar.EAR_FINISH", HOLD = "com.athar.adhkar.EAR_HOLD";
    /** What to recite (JSON): { ranges, title, lead }; nothing: from anywhere. */
    static final String WHAT = "what";
    static final String ROUTE = "/quran/hifz/pocket";

    private static final String TAG = "AtharPocket";
    private static final int TICK = 200, DRAFT = 15_000;
    /** The sound kept around a slip, before and after it (frames), and how many of them. */
    private static final int CLIP_BEFORE = 70, CLIP_AFTER = 80, CLIPS = 80;
    /** Stopped this long, by the person or by a call, and it is over (ms). */
    private static final int WAITS = 20 * 60_000;
    /** Nobody recites for longer in one go (ms). */
    private static final long LONGEST = 5 * 60 * 60_000L;

    /** Whoever shows how it stands: the page, when it is awake. */
    interface Watcher {
        void changed(JSONObject state);
    }

    private static volatile EarService now;
    static volatile Watcher watcher;
    /** The reciter's own sound around each slip, by sitting and word: in memory only, for «اسمع نفسك», until the app is closed. */
    static final Map<Long, Map<Integer, short[]>> clips = new HashMap<>();

    /** The sheikh's own thread: everything that is decided is decided here. */
    private HandlerThread thread;
    private Handler brain;
    /** Loading, and opening and closing the microphone. */
    private final ExecutorService slow = Executors.newSingleThreadExecutor();
    private PowerManager.WakeLock awake;
    private PocketStore.Wish wish;
    private JSONObject what;
    private Quran quran;
    private Pocket pocket;
    /** Made on one thread, and let go of on another. */
    private volatile EarSitting ear;
    private volatile Tape tape;
    private volatile PocketVoice voice;
    private PocketCard card;
    private boolean opening, wasPlaced;
    private volatile boolean over;
    /** The listener's parts are ours until we are gone. */
    private volatile boolean holds;
    private long draftAt, stoppedAt;
    private String said = "";
    /** Why it could not go on, for the page: «busy», «stopped», «model». */
    private String trouble = "";

    // ── From outside ──

    static boolean running() {
        return now != null;
    }

    /** It is there, but it is over: what was said last is being understood and written down. */
    static boolean ending() {
        final EarService s = now;
        return s != null && s.over;
    }

    /** May it begin: the microphone allowed, and the listener's file on the phone? */
    static boolean can(Context context) {
        return context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED && EarParts.hasModel(context);
    }

    /** Begins, from something the person has just touched. False when the phone does not let it. */
    static boolean begin(Context context, String what) {
        try {
            final Intent i = new Intent(context, EarService.class).setAction(BEGIN).putExtra(WHAT, what);
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(i);
            else context.startService(i);
            return true;
        } catch (RuntimeException e) {
            Log.w(TAG, "not from here", e);
            return false;
        }
    }

    /** {@link #TOGGLE}, {@link #HELP}, {@link #FINISH} or {@link #HOLD}, if it is there. */
    static void ask(String action) {
        final EarService s = now;
        if (s != null) s.asked(action);
    }

    /** How it stands, or null when it is not there. */
    static JSONObject state() {
        final EarService s = now;
        return s == null ? null : s.last;
    }
    private volatile JSONObject last;

    // ── Its life ──

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("ear-sheikh", Process.THREAD_PRIORITY_AUDIO);
        thread.start();
        brain = new Handler(thread.getLooper());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        final String action = intent == null ? null : intent.getAction();
        if (BEGIN.equals(action)) {
            if (now == null) begins(intent.getStringExtra(WHAT));
        } else if (action != null && now != null) asked(action);
        // A touch on a card that was left behind.
        else if (now == null) stopSelf();
        return START_NOT_STICKY;
    }

    private void begins(String text) {
        try {
            what = text == null ? new JSONObject() : new JSONObject(text);
        } catch (JSONException e) {
            what = new JSONObject();
        }
        wish = PocketStore.wish(this);
        card = new PocketCard(this, brain, new PocketCard.Asks() {
            @Override
            public void toggle() {
                asked(TOGGLE);
            }
            @Override
            public void help() {
                asked(HELP);
            }
            @Override
            public void finish() {
                asked(FINISH);
            }
        });
        try {
            final Notification n = card.first(face());
            if (Build.VERSION.SDK_INT >= 30) startForeground(PocketCard.ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(PocketCard.ID, n);
        } catch (RuntimeException e) {
            // The phone does not let it listen now: nobody has the app before them. The page says so.
            Log.w(TAG, "not allowed", e);
            trouble = "stopped";
            over = true;
            tell();
            card.close();
            stopSelf();
            return;
        }
        now = this;
        opening = true;
        // The sound of the last two sittings is enough.
        synchronized (clips) {
            if (clips.size() > 1) clips.clear();
        }
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "athar:pocket");
        awake.acquire(LONGEST);
        PocketStore.finishDraft(this);
        tell();
        slow.execute(this::open);
    }

    /** Off the main thread: the listener takes a second or two. */
    private void open() {
        try {
            final EarParts parts = EarParts.hold(this);
            holds = true;
            // «انتهيت» was touched while it was loading: the microphone is not opened any more.
            if (over) return;
            quran = parts.quran;
            final int[][] ranges = PocketStore.ranges(what);
            if (wish.mine) PocketStore.makeRoom(this);
            tape = wish.mine ? Tape.on(PocketStore.tape(this, 0)) : null;
            final EarSitting s = new EarSitting(this, parts, PocketStore.words(ranges), wish.habits, EarSitting.sparing(), tape, page);
            if (!s.start()) {
                s.close();
                if (tape != null) tape.drop();
                fails("busy");
                return;
            }
            ear = s;
            brain.post(() -> listens(ranges));
        } catch (Exception | LinkageError e) {
            Log.e(TAG, "it does not begin", e);
            fails(EarParts.hasModel(this) ? "stopped" : "model");
        }
    }

    private void fails(String why) {
        brain.post(() -> {
            trouble = why;
            tell();
            leave();
        });
    }

    private void listens(int[][] ranges) {
        // «انتهيت» was touched while it was opening.
        if (over) return;
        final long t = clock();
        voice = new PocketVoice(this, quran, wish.reciter, wish.knocks, wish.buzzes, brain);
        pocket = new Pocket(quran, ranges, wish.level, wish.voice, wish.stops, hands);
        pocket.startedAt = System.currentTimeMillis();
        opening = false;
        voice.sign(Signs.hears(), 0, 40);
        if (ranges != null && wish.voice) voice.bring(ranges);
        pocket.begin(t, what.optBoolean("lead"));
        draftAt = stoppedAt = t;
        brain.postDelayed(tick, TICK);
        after();
        SammiActivity.tell(this);
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (over || pocket == null) return;
            final long t = clock();
            pocket.tick(t);
            if (pocket.phase != Pocket.PAUSED) stoppedAt = t;
            else if (t - stoppedAt > WAITS) {
                ends();
                return;
            }
            if (t - draftAt > DRAFT && pocket.begun() && pocket.phase != Pocket.PAUSED) {
                draftAt = t;
                PocketStore.draft(EarService.this, pocket, wish, what, t);
            }
            after();
            brain.postDelayed(this, TICK);
        }
    };

    /** After whatever has happened: is it over, is the place known now, what stands on the card? */
    private void after() {
        if (over || pocket == null) return;
        if (pocket.placed && pocket.last >= 0 && !wasPlaced) {
            wasPlaced = true;
            // Only for whoever began somewhere: in a passage he knows it from the first.
            if (PocketStore.ranges(what) == null) voice.sign(Signs.found(), 0, 30, 90, 30);
        }
        voice.line(pocket.phase == Pocket.LISTENING || pocket.phase == Pocket.SPEAKING);
        if (pocket.due() >= 0) {
            brain.removeCallbacks(wake);
            brain.postDelayed(wake, Math.max(0, pocket.due() - clock()));
        }
        tell();
        if (pocket.phase == Pocket.DONE) ends();
    }
    private final Runnable wake = () -> {
        if (over || pocket == null) return;
        pocket.wake(clock());
        after();
    };

    /** The end: by itself, with «انتهيت», or because the microphone is gone for good. */
    private void ends() {
        if (over) return;
        final long t = clock();
        if (pocket != null) {
            pocket.end(t);
            // The card and the page say so at once: understanding what was said last can take a moment.
            tell();
        }
        over = true;
        brain.removeCallbacks(tick);
        brain.removeCallbacks(wake);
        final EarSitting s = ear;
        if (voice != null) {
            voice.sign(Signs.done(), 0, 60, 80, 60, 80, 60);
            voice.line(false);
        }
        slow.execute(() -> {
            final List<Listener.Recited> recited = s == null ? null : s.close();
            // What the listener still told on its way out has reached the sheikh by then.
            brain.post(() -> {
                if (pocket != null && pocket.begun()) {
                    final long at = PocketStore.keep(this, pocket, wish, what, recited, tape, t);
                    if (at > 0) getSystemService(NotificationManager.class).notify(PocketCard.OVER_ID, PocketCard.plain(this)
                        .setContentTitle(getString(R.string.pocket_over, PocketStore.name(quran, wish, pocket), PocketStore.sum(pocket)))
                        .setAutoCancel(true)
                        .setContentIntent(PocketCard.open(this, "/quran/hifz/record/" + at)).build());
                } else PocketStore.dropDraft(this);
                // Nothing was recited, or it could not be kept.
                //noinspection ResultOfMethodCallIgnored
                PocketStore.tape(this, 0).delete();
                // Let the drops fall to their end.
                brain.postDelayed(this::leave, 700);
            });
        });
    }

    /** Nothing is left to do. */
    private void leave() {
        over = true;
        now = null;
        tell();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        over = true;
        now = null;
        brain.removeCallbacksAndMessages(null);
        final EarSitting s = ear;
        ear = null;
        final PocketVoice v = voice;
        slow.execute(() -> {
            if (s != null) s.close();
            if (v != null) v.close();
            if (holds) EarParts.release();
            EarParts.letGo();
        });
        slow.shutdown();
        SammiActivity.tell(this);
        if (card != null) card.close();
        if (awake != null && awake.isHeld()) awake.release();
        thread.quitSafely();
        super.onDestroy();
    }

    // ── What is asked of it ──

    private void asked(String action) {
        brain.post(() -> {
            if (over) return;
            if (FINISH.equals(action)) {
                ends();
                return;
            }
            if (pocket == null) return;
            final long t = clock();
            if (HELP.equals(action)) {
                if (pocket.phase != Pocket.PAUSED) pocket.help(t);
                else if (!pocket.taken) goesOn();
            } else if (pocket.phase == Pocket.PAUSED && !pocket.taken) {
                if (TOGGLE.equals(action)) goesOn();
            } else {
                pocket.pause(t);
                PocketStore.draft(this, pocket, wish, what, t);
                draftAt = t;
                voice.sign(Signs.stops(), 0, 40, 60, 90);
            }
            after();
            SammiActivity.tell(this);
        });
    }

    /** The microphone back, and on from where it stopped. */
    private void goesOn() {
        final EarSitting s = ear;
        slow.execute(() -> {
            final boolean back = s != null && s.rest(false);
            brain.post(() -> {
                if (over || pocket == null) return;
                if (!back) {
                    trouble = "busy";
                    tell();
                    return;
                }
                trouble = "";
                pocket.resume(clock());
                voice.sign(Signs.hears(), 0, 40);
                after();
                SammiActivity.tell(this);
            });
        });
    }

    // ── What the listener tells ──

    private final EarSitting.Page page = new EarSitting.Page() {
        @Override
        public void news(List<Listener.Event> events, Listener.View view, int behindMs) {
            brain.post(() -> {
                if (pocket == null) return;
                pocket.news(events, view, behindMs, clock());
                after();
            });
        }
        @Override
        public void level(float level) {
            brain.post(() -> {
                if (pocket != null) pocket.level(level, clock());
            });
        }
        @Override
        public void trouble(String why) {
            brain.post(() -> {
                if (over || pocket == null) return;
                if ("call".equals(why)) pocket.call(true, clock());
                else if ("back".equals(why)) {
                    pocket.call(false, clock());
                    if (pocket.phase == Pocket.LISTENING) voice.sign(Signs.hears(), 0, 40);
                } else if ("others".equals(why)) {
                    // Another app plays something of its own: that is no recitation.
                    if (pocket.phase == Pocket.LISTENING || pocket.phase == Pocket.SPEAKING) {
                        pocket.pause(clock());
                        SammiActivity.tell(EarService.this);
                    }
                } else {
                    trouble = why;
                    ends();
                    return;
                }
                after();
            });
        }
    };

    // ── What the sheikh does ──

    private final Pocket.Hands hands = new Pocket.Hands() {
        @Override
        public void say(int[] words) {
            voice.say(words, ok -> {
                pocket.said(ok, clock());
                after();
            });
            WearTap.tap(EarService.this, wish.wrist, WearTap.VOICE);
        }
        @Override
        public void tap(boolean twice) {
            voice.knock(twice);
            WearTap.tap(EarService.this, wish.wrist, twice ? WearTap.TWICE : WearTap.ONCE);
            // What he will say if nobody goes on: the words before, and then the word.
            final Sheikh.Moment m = pocket.sheikh.open;
            if (m == null || !wish.voice) return;
            final int first = m.words[0];
            final int[] before = new int[3];
            int n = 0;
            for (int w = first - 3; w < first; w++) if (w >= 0 && quran.surahOfAyah(quran.ayahOf(w)) == quran.surahOfAyah(quran.ayahOf(Math.max(0, first - 1)))) before[n++] = w;
            voice.prepare(Arrays.copyOf(before, n));
            voice.prepare(Arrays.copyOf(m.words, Math.min(3, m.words.length)));
        }
        @Override
        public void hush() {
            voice.hush();
        }
        @Override
        public void near(int word) {
            // Nothing yet: his recording is fetched when somebody stops, and a word a second would be the whole of it.
        }
        @Override
        public void deafen(boolean on) {
            if (ear != null) ear.deafen(on);
        }
        @Override
        public void rest() {
            final EarSitting s = ear;
            slow.execute(() -> {
                if (s != null) s.rest(true);
            });
        }
        @Override
        public void keep(int word, int at) {
            final EarSitting s = ear;
            final long mine = pocket.startedAt;
            // What comes after it is still to be heard.
            brain.postDelayed(() -> {
                final short[] pcm = s == null ? null : s.clip(Math.max(0, at - CLIP_BEFORE), at + CLIP_AFTER);
                if (pcm == null) return;
                synchronized (clips) {
                    if (!clips.containsKey(mine)) clips.put(mine, new HashMap<>());
                    final Map<Integer, short[]> its = clips.get(mine);
                    if (its != null && its.size() < CLIPS && !its.containsKey(word)) its.put(word, pcm);
                }
            }, 300);
        }
    };

    // ── How it stands ──

    private static long clock() {
        return SystemClock.elapsedRealtime();
    }

    /** The phone's sound is turned all the way down, and nothing else was asked for: an alert would reach nobody. */
    private boolean mute() {
        return !wish.buzzes && !wish.wrist && getSystemService(AudioManager.class).getStreamVolume(AudioManager.STREAM_MUSIC) == 0;
    }

    private PocketCard.Face face() {
        final PocketCard.Face f = new PocketCard.Face();
        final Pocket p = pocket;
        final String title = what.optString("title");
        if (p == null || !p.placed || p.last < 0) f.title = !title.isEmpty() ? title : getString(opening || p == null ? R.string.pocket_soon : R.string.pocket_anywhere);
        else f.title = PocketStore.place(quran, wish, p.last);
        f.paused = p != null && p.phase == Pocket.PAUSED;
        f.line = getString(!trouble.isEmpty() ? R.string.pocket_busy : p == null ? R.string.pocket_opening
            : p.phase == Pocket.PAUSED ? (p.taken ? R.string.pocket_taken : R.string.pocket_paused)
            : p.phase == Pocket.SPEAKING ? R.string.pocket_speaking
            : p.phase == Pocket.DONE || over ? R.string.pocket_done
            : p.resting ? R.string.pocket_resting
            : p.placed ? R.string.pocket_hears : R.string.pocket_seeks);
        if (p != null) {
            final int[] n = PocketStore.counts(p);
            final int alerts = n[0] + n[1];
            if (p.phase == Pocket.LISTENING && mute()) f.line += "  ·  " + getString(R.string.pocket_mute);
            else if (p.phase == Pocket.LISTENING && alerts > 0) f.line += "  ·  " + PocketStore.alerts(alerts);
            final int[] far = PocketStore.far(what, p);
            if (far != null && far[0] > 0) {
                // As much of it as was recited, in the reciter's own time.
                final double pace = Math.max(200, p.took(clock()) / (double) far[0]);
                f.done = (long) (far[0] * pace);
                f.all = (long) (far[1] * pace);
            }
        }
        return f;
    }

    private void tell() {
        if (card != null && !over) card.show(face());
        final JSONObject s = PocketStore.state(pocket, what, trouble, mute(), opening, over || now == null, clock());
        final String text = s.toString();
        last = s;
        if (text.equals(said)) return;
        said = text;
        final Watcher w = watcher;
        if (w != null) w.changed(s);
    }
}
