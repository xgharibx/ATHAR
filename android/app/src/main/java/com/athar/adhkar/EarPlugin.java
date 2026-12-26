package com.athar.adhkar;

import android.Manifest;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.athark.ear.Evidence;
import org.athark.ear.Hearing;
import org.athark.ear.Listener;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/**
 * The ear of «الحفظ والتسميع» on Android (src/hifz2/ear/nativeEar.ts): the
 * listener (org.athark.ear) with the phone's own microphone and processor.
 *
 *   status() → { model }                       putModel({ data, offset, total }) → { done }
 *   prepare()                                  removeModel()
 *   open({ ranges, habits, tape }) → { tape }  ranges of words [from, to), or none to find the place; its tape's number
 *     events: "news" { seq, events, view, behind }, "level" { level 0–1 }, "trouble" { what }
 *   since({ seq }) → what was told after that  deafen({ on }), rest({ on }), lookAgain(), clip({ from, to })
 *   hurry(), settle() → { recited }, turn({ ranges })   a lesson's turns, one after the other with the same microphone
 *   believe({ ways })                          «قلتُها صحيحة»: how they say these sounds, [the sound, what is heard]
 *   close() → { recited, frames }
 *   tape({ tape, from, to }) → { pcm }, dropTape({ tape })   the sitting's own sound, for whoever keeps it (Tape): it
 *     stays after the end, also while the next one is going on, until the page has taken its part
 *   levels({ tape }) → { levels }              how loud each of its frames was
 */
@CapacitorPlugin(
    name = "AtharEar",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class EarPlugin extends Plugin {
    /** The model and the words stay loaded this long after a sitting, for the next one. */
    private static final long KEEP_MS = 3 * 60_000L;

    private final Handler main = new Handler(Looper.getMainLooper());
    /** One thing at a time, off the main thread: loading, opening, closing. */
    private final ExecutorService turn = Executors.newSingleThreadExecutor();
    private volatile EarSitting sitting;
    /** The sound of the sittings that the page has not let go of, by number: seen by {@link #turn} only. */
    private final Map<Integer, Tape> tapes = new HashMap<>();
    private int lastTape;
    private final Runnable letGo = () -> turn.execute(() -> {
        if (sitting == null) EarParts.letGo();
    });

    /** What was told since the sitting began, for a page that was asleep. */
    private final List<JSObject> told = new ArrayList<>();
    private int seq;
    private Listener.View view = new Listener.View();
    private int behind;

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(new JSObject().put("model", EarParts.hasModel(getContext())));
    }

    @PluginMethod
    public void putModel(PluginCall call) {
        String data = call.getString("data", "");
        long offset = call.getInt("offset", 0);
        long total = call.getInt("total", 0);
        turn.execute(() -> {
            try {
                call.resolve(new JSObject().put("done", EarParts.putModel(getContext(), data, offset, total)));
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void removeModel(PluginCall call) {
        turn.execute(() -> {
            if (sitting == null) EarParts.removeModel(getContext());
            call.resolve();
        });
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        turn.execute(() -> {
            try {
                EarParts.get(getContext());
                keepAWhile();
                call.resolve();
            } catch (Exception | LinkageError e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphoneCallback");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void microphoneCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) begin(call);
        else call.reject("denied");
    }

    /** The sitting is over, and what it was told is given back. Off the main thread. */
    private List<Listener.Recited> shut() {
        if (sitting == null) return Collections.emptyList();
        final List<Listener.Recited> recited = sitting.close();
        sitting = null;
        EarParts.release();
        return recited;
    }

    private void begin(PluginCall call) {
        turn.execute(() -> {
            final int number = ++lastTape;
            try {
                shut();
                // Only one of the two listens: «في جيبي» waits until it is asked to go on.
                EarService.ask(EarService.HOLD);
                synchronized (told) {
                    told.clear();
                    seq = 0;
                    view = new Listener.View();
                }
                main.removeCallbacks(letGo);
                int[] words = words(call.getArray("ranges", null));
                Evidence.Habits habits = habits(call.getObject("habits", null));
                String kind = call.getString("tape", "");
                Tape tape = "file".equals(kind) ? Tape.on(PocketStore.frontTape(getContext(), number)) : null;
                if (tape == null && !kind.isEmpty()) tape = Tape.inMemory();
                if (tape != null) tapes.put(number, tape);
                sitting = new EarSitting(getContext(), EarParts.hold(getContext()), words, habits, new Hearing.Windows(), tape, page);
                if (sitting.start()) {
                    call.resolve(new JSObject().put("tape", number));
                    return;
                }
                shut();
                drop(number);
                keepAWhile();
                call.reject("busy");
            } catch (Exception | LinkageError e) {
                shut();
                drop(number);
                keepAWhile();
                call.reject("stopped: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deafen(PluginCall call) {
        EarSitting s = sitting;
        if (s != null) s.deafen(Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    @PluginMethod
    public void rest(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        turn.execute(() -> {
            EarSitting s = sitting;
            if (s != null && !s.rest(on)) call.reject("busy");
            else call.resolve();
        });
    }

    @PluginMethod
    public void lookAgain(PluginCall call) {
        EarSitting s = sitting;
        if (s != null) s.lookAgain();
        call.resolve();
    }

    /** The sound of a moment, 16-bit, for the reciter to hear afterwards. It goes to the page's memory and nowhere else. */
    @PluginMethod
    public void clip(PluginCall call) {
        EarSitting s = sitting;
        call.resolve(sound(s == null ? null : s.clip(call.getInt("from", 0), call.getInt("to", 0))));
    }

    /** A part of the sitting's own sound, frames [from, to), 16-bit; nothing when it is not there (any more). */
    @PluginMethod
    public void tape(PluginCall call) {
        final int number = call.getInt("tape", 0), from = call.getInt("from", 0), to = call.getInt("to", 0);
        turn.execute(() -> {
            final Tape t = tapes.get(number);
            call.resolve(sound(t == null ? null : t.read(from, to)));
        });
    }

    @PluginMethod
    public void levels(PluginCall call) {
        final int number = call.getInt("tape", 0);
        turn.execute(() -> {
            final Tape t = tapes.get(number);
            call.resolve(new JSObject().put("levels", t == null ? "" : Base64.encodeToString(t.levels(), Base64.NO_WRAP)));
        });
    }

    /** 16-bit sound for the page, or nothing. */
    static JSObject sound(short[] pcm) {
        final JSObject o = new JSObject();
        if (pcm == null) return o;
        final ByteBuffer b = ByteBuffer.allocate(pcm.length * 2).order(ByteOrder.LITTLE_ENDIAN);
        b.asShortBuffer().put(pcm);
        return o.put("pcm", Base64.encodeToString(b.array(), Base64.NO_WRAP));
    }

    @PluginMethod
    public void dropTape(PluginCall call) {
        final int number = call.getInt("tape", 0);
        turn.execute(() -> {
            drop(number);
            call.resolve();
        });
    }

    private void drop(int number) {
        final Tape t = tapes.remove(number);
        if (t != null) t.drop();
    }

    /** Nobody is left who would ask for them. */
    private void dropAll() {
        for (Tape t : tapes.values()) t.drop();
        tapes.clear();
    }

    /** The app begins: what was left when the phone closed it in the middle of a sitting goes. */
    @Override
    public void load() {
        turn.execute(() -> PocketStore.dropFrontTapes(getContext()));
    }

    @PluginMethod
    public void since(PluginCall call) {
        int after = call.getInt("seq", 0);
        synchronized (told) {
            JSONArray events = new JSONArray();
            for (JSObject e : told) if (e.optInt("seq") > after) events.put(e.opt("event"));
            call.resolve(news(seq, events, view, behind));
        }
    }

    @PluginMethod
    public void hurry(PluginCall call) {
        EarSitting s = sitting;
        if (s != null) s.hurry();
        call.resolve();
    }

    @PluginMethod
    public void settle(PluginCall call) {
        turn.execute(() -> {
            EarSitting s = sitting;
            call.resolve(new JSObject().put("recited", recited(s == null ? Collections.emptyList() : s.settle())));
        });
    }

    @PluginMethod
    public void turn(PluginCall call) {
        turn.execute(() -> {
            try {
                EarSitting s = sitting;
                int[] words = words(call.getArray("ranges", null));
                if (s == null || words == null) {
                    call.reject("no sitting");
                    return;
                }
                s.turn(words);
                call.resolve();
            } catch (JSONException e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void believe(PluginCall call) {
        try {
            JSArray list = call.getArray("ways", new JSArray());
            int[][] ways = new int[list.length()][];
            for (int i = 0; i < ways.length; i++) ways[i] = new int[] { list.getJSONArray(i).getInt(0), list.getJSONArray(i).getInt(1) };
            EarSitting s = sitting;
            if (s != null) s.believe(ways);
            call.resolve();
        } catch (JSONException e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void close(PluginCall call) {
        turn.execute(() -> {
            EarSitting s = sitting;
            JSObject o = new JSObject();
            o.put("recited", recited(shut()));
            if (s != null) o.put("frames", s.frames());
            keepAWhile();
            call.resolve(o);
        });
    }

    private void keepAWhile() {
        main.removeCallbacks(letGo);
        main.postDelayed(letGo, KEEP_MS);
    }

    /**
     * The shell calls this when a page begins (Bridge.reset): the one before it is gone, and with it whoever would have
     * closed its sitting. The microphone is let go of, also when it was still being opened.
     */
    @Override
    public void removeAllListeners() {
        super.removeAllListeners();
        try {
            turn.execute(() -> {
                dropAll();
                if (sitting == null) return;
                shut();
                keepAWhile();
            });
        } catch (RejectedExecutionException e) {
            // The app is closing, and has closed it already.
        }
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacks(letGo);
        turn.execute(() -> {
            shut();
            dropAll();
            EarParts.letGo();
        });
        turn.shutdown();
    }

    // ── What the sitting tells ──

    private final EarSitting.Page page = new EarSitting.Page() {
        @Override
        public void news(List<Listener.Event> events, Listener.View now, int behindMs) {
            JSObject n;
            synchronized (told) {
                seq++;
                JSONArray list = new JSONArray();
                for (Listener.Event e : events) {
                    JSObject x = event(e);
                    list.put(x);
                    told.add(new JSObject().put("seq", seq).put("event", x));
                }
                view = now;
                behind = behindMs;
                n = EarPlugin.news(seq, list, now, behindMs);
            }
            notifyListeners("news", n);
        }

        @Override
        public void level(float level) {
            notifyListeners("level", new JSObject().put("level", (double) level));
        }

        @Override
        public void trouble(String what) {
            // Before one's eyes, whatever else begins to sound is the person's own doing.
            if (!"others".equals(what)) notifyListeners("trouble", new JSObject().put("what", what));
        }
    };

    private static JSObject news(int seq, JSONArray events, Listener.View v, int behind) {
        JSObject x = new JSObject();
        x.put("words", numbers(v.words));
        x.put("state", digits(v.state));
        x.put("now", v.now);
        x.put("last", v.last);
        x.put("from", v.from);
        x.put("placed", v.placed);
        x.put("maybe", numbers(v.maybe));
        x.put("off", v.off);
        x.put("noisy", v.noisy);
        x.put("talk", v.talk);
        x.put("quiet", v.quiet);
        return new JSObject().put("seq", seq).put("events", events).put("view", x).put("behind", behind);
    }

    private static JSObject event(Listener.Event e) {
        JSObject x = new JSObject();
        x.put("kind", e.kind);
        x.put("word", e.word);
        x.put("reason", e.reason);
        x.put("at", e.at);
        x.put("now", e.now);
        x.put("sound", e.sound);
        x.put("heard", e.heard);
        if (e.as != null) {
            JSONArray as = new JSONArray();
            for (byte b : e.as) as.put(b);
            x.put("as", as);
        }
        return x;
    }

    private static JSONArray recited(List<Listener.Recited> list) {
        JSONArray all = new JSONArray();
        for (Listener.Recited r : list) {
            JSObject x = new JSObject();
            x.put("words", numbers(r.words));
            x.put("at", numbers(r.at));
            x.put("state", digits(r.state));
            x.put("walk", walk(r));
            all.put(x);
        }
        return all;
    }

    /** Word after word as it was said: which, when, and how. */
    static JSObject walk(Listener.Recited r) {
        return new JSObject().put("word", numbers(r.word)).put("time", numbers(r.time)).put("verdict", digits(r.verdict));
    }

    static JSONArray numbers(int[] a) {
        JSONArray o = new JSONArray();
        for (int x : a) o.put(x);
        return o;
    }

    /** States are 0 to 6, and so are verdicts: one character each. */
    static String digits(byte[] a) {
        StringBuilder s = new StringBuilder(a.length);
        for (byte x : a) s.append((char) ('0' + x));
        return s.toString();
    }

    // ── What the page asks for ──

    private static int[] words(JSArray ranges) throws JSONException {
        if (ranges == null || ranges.length() == 0) return null;
        int n = 0;
        for (int i = 0; i < ranges.length(); i++) n += ranges.getJSONArray(i).getInt(1) - ranges.getJSONArray(i).getInt(0);
        int[] words = new int[n];
        n = 0;
        for (int i = 0; i < ranges.length(); i++) {
            for (int w = ranges.getJSONArray(i).getInt(0); w < ranges.getJSONArray(i).getInt(1); w++) words[n++] = w;
        }
        return words;
    }

    static Evidence.Habits habits(JSONObject o) throws JSONException {
        if (o == null || !o.has("said")) return null;
        Evidence.Habits h = new Evidence.Habits();
        JSONArray said = o.getJSONArray("said");
        for (int i = 0; i < said.length(); i++) h.said(said.getJSONArray(i).getInt(0), said.getJSONArray(i).getDouble(1));
        JSONArray took = o.getJSONArray("took");
        for (int i = 0; i < took.length(); i++) {
            JSONArray t = took.getJSONArray(i);
            h.took(t.getInt(0), t.getInt(1), t.getDouble(2));
        }
        return h;
    }
}
