package com.athar.adhkar;

import android.Manifest;
import android.app.NotificationManager;
import android.app.StatusBarManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;

import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * «في جيبي» and the page (src/hifz2/pocket.ts): the page says how the person wants to be helped, begins it, shows how it
 * stands, and takes what was recited into its records. It goes on without the page (EarService).
 *
 *   settle({ wish })                           how to be helped (PocketStore.Wish)
 *   start({ what })                            { ranges, title, lead }, or nothing: from anywhere. Asks for the microphone.
 *   state() → { there, phase, ... }            event "changed", while the page is awake
 *   act({ what })                              "toggle", "help", "finish" or "hold"
 *   records() → { records }, taken({ at })
 *   heard({ at }) → { words }, clip({ at, word }) → { pcm }   the reciter's own sound around what was marked
 *   tape({ at, from, to }) → { pcm }           a recitation's whole sound, for whoever keeps their voice: until it is taken
 *   doors({ open }) → { name, watch }          the tile and the long press; is «سمّع لي» among the phone's apps, is there a watch?
 *   name({ on }), addTile() → { result }
 */
@CapacitorPlugin(
    name = "AtharPocket",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class PocketPlugin extends Plugin {
    private static final String SHORTCUT = "sammi";

    private final EarService.Watcher mine = this::tell;
    /** Reading a recitation's sound. */
    private final ExecutorService slow = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        slow.shutdown();
        super.handleOnDestroy();
    }

    private void tell(JSONObject state) {
        try {
            notifyListeners("changed", JSObject.fromJSONObject(state));
        } catch (JSONException e) {
            // It is made of plain values.
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        EarService.watcher = mine;
        final JSONObject s = EarService.state();
        if (s != null) tell(s);
    }

    /** A page nobody sees is told nothing: it asks when it is awake again. */
    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (EarService.watcher == mine) EarService.watcher = null;
    }

    @PluginMethod
    public void settle(PluginCall call) {
        try {
            PocketStore.setWish(getContext(), call.getObject("wish", new JSObject()));
            call.resolve();
        } catch (IOException e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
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

    private void begin(PluginCall call) {
        final JSObject what = call.getObject("what", null);
        if (!EarParts.hasModel(getContext())) call.reject("model");
        else if (EarService.running()) call.reject("running");
        else if (EarService.begin(getContext(), what == null ? null : what.toString())) call.resolve();
        else call.reject("stopped");
    }

    @PluginMethod
    public void state(PluginCall call) throws JSONException {
        final JSONObject s = EarService.state();
        call.resolve(s == null ? new JSObject().put("there", false).put("phase", "over") : JSObject.fromJSONObject(s));
    }

    @PluginMethod
    public void act(PluginCall call) {
        final String what = call.getString("what", "");
        EarService.ask("help".equals(what) ? EarService.HELP : "finish".equals(what) ? EarService.FINISH : "hold".equals(what) ? EarService.HOLD : EarService.TOGGLE);
        call.resolve();
    }

    @PluginMethod
    public void records(PluginCall call) {
        call.resolve(new JSObject().put("records", PocketStore.records(getContext())));
    }

    @PluginMethod
    public void taken(PluginCall call) {
        PocketStore.taken(getContext(), PluginArgs.getLong(call, "at", 0));
        // It is among the app's records now: its notice has nothing left to say.
        getContext().getSystemService(NotificationManager.class).cancel(PocketCard.OVER_ID);
        call.resolve();
    }

    @PluginMethod
    public void heard(PluginCall call) {
        final JSArray words = new JSArray();
        synchronized (EarService.clips) {
            final Map<Integer, short[]> its = EarService.clips.get(PluginArgs.getLong(call, "at", 0));
            if (its != null) for (int w : its.keySet()) words.put(w);
        }
        call.resolve(new JSObject().put("words", words));
    }

    /** The sound of a moment, 16-bit, for the reciter to hear afterwards. It is in the phone's memory only, until the app is closed. */
    @PluginMethod
    public void clip(PluginCall call) {
        final short[] pcm;
        synchronized (EarService.clips) {
            final Map<Integer, short[]> its = EarService.clips.get(PluginArgs.getLong(call, "at", 0));
            pcm = its == null ? null : its.get(call.getInt("word", -1));
        }
        call.resolve(EarPlugin.sound(pcm));
    }

    @PluginMethod
    public void tape(PluginCall call) {
        final File file = PocketStore.tape(getContext(), PluginArgs.getLong(call, "at", 0));
        slow.execute(() -> call.resolve(EarPlugin.sound(Tape.read(file, call.getInt("from", 0), call.getInt("to", 0)))));
    }

    // ── Its doors ──

    @PluginMethod
    public void doors(PluginCall call) {
        final Context context = getContext();
        final boolean open = Boolean.TRUE.equals(call.getBoolean("open", true));
        try {
            SammiActivity.door(context, SammiTileService.class.getName(), open);
            if (open) ShortcutManagerCompat.pushDynamicShortcut(context, new ShortcutInfoCompat.Builder(context, SHORTCUT)
                .setShortLabel(context.getString(R.string.sammi_label)).setLongLabel(context.getString(R.string.sammi_label))
                .setIcon(IconCompat.createWithResource(context, R.drawable.ic_shortcut_sammi))
                .setIntent(new Intent(context, SammiActivity.class).setAction(Intent.ACTION_VIEW)).setRank(2).build());
            else {
                ShortcutManagerCompat.removeDynamicShortcuts(context, Collections.singletonList(SHORTCUT));
                SammiActivity.door(context, SammiActivity.NAME, false);
            }
        } catch (RuntimeException e) {
            // Launchers may refuse while rate limited; the next time tries again.
        }
        WearTap.ask(context, watch -> call.resolve(new JSObject().put("name", SammiActivity.open(context, SammiActivity.NAME)).put("watch", watch)));
    }

    @PluginMethod
    public void name(PluginCall call) {
        SammiActivity.door(getContext(), SammiActivity.NAME, Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    @PluginMethod
    public void addTile(PluginCall call) {
        final StatusBarManager bar = Build.VERSION.SDK_INT < 33 ? null : getContext().getSystemService(StatusBarManager.class);
        if (bar == null || Build.VERSION.SDK_INT < 33) {
            call.resolve(new JSObject().put("result", "unavailable"));
            return;
        }
        try {
            bar.requestAddTileService(new ComponentName(getContext(), SammiTileService.class), getContext().getString(R.string.sammi_label),
                Icon.createWithResource(getContext(), R.drawable.ic_tile_sammi), getContext().getMainExecutor(),
                r -> call.resolve(new JSObject().put("result", r == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED ? "added"
                    : r == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED ? "already"
                    : r == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED ? "no" : "unavailable")));
        } catch (RuntimeException e) {
            call.resolve(new JSObject().put("result", "unavailable"));
        }
    }
}
