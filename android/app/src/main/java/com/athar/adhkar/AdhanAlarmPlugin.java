package com.athar.adhkar;

import android.app.NotificationManager;
import android.content.Intent;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The Adhan alarm from the app's settings (src/lib/adhanAlarm.ts). The alarms
 * themselves follow the prayer plan (PrayerTopUp → AdhanAlarm.sync).
 *
 *   status() → { available, authorized, fullScreen }
 *   requestPermission() → opens the "Alarms & reminders" setting when needed
 *   test({ title }) → rings now
 *   setWakes({ wakes }) → the reminders that wake, all of them (WakeAlarms)
 *   preview({ sound, volume }) → plays a sound the app carries (res/raw) once,
 *     for the settings' preview; "previewEnded" when it ends. stopPreview().
 *     (The web assets leave these sounds out: tools/scripts/prepare-native-web.mjs.)
 */
@CapacitorPlugin(name = "AdhanAlarm")
public class AdhanAlarmPlugin extends Plugin {

    private volatile MediaPlayer previewPlayer;

    /** The sounds a preview may play, by name (the web app's file name without ".mp3"). */
    private static int previewSound(String name) {
        if ("adhan_ahmad_al_nafees".equals(name)) return R.raw.adhan_ahmad_al_nafees;
        if ("birds".equals(name)) return R.raw.birds;
        return 0;
    }

    private JSObject status() {
        JSObject result = new JSObject();
        result.put("available", true);
        result.put("authorized", AdhanAlarm.canRingExactly(getContext()));
        boolean fullScreen = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager manager = getContext().getSystemService(NotificationManager.class);
            fullScreen = manager != null && manager.canUseFullScreenIntent();
        }
        result.put("fullScreen", fullScreen);
        return result;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (!AdhanAlarm.canRingExactly(getContext()) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getContext().startActivity(intent);
            } catch (RuntimeException ignored) {
                // No such settings screen on this phone.
            }
        }
        call.resolve(status());
    }

    @PluginMethod
    public void test(PluginCall call) {
        Intent ring = new Intent(getContext(), AdhanAlarmService.class)
            .setAction(AdhanAlarmService.ACTION_START)
            .putExtra(AdhanAlarm.EXTRA_TITLE, call.getString("title", "تجربة منبّه الأذان"));
        ContextCompat.startForegroundService(getContext(), ring);
        call.resolve();
    }

    @PluginMethod
    public void setWakes(PluginCall call) {
        WakeAlarms.save(getContext(), call.getArray("wakes", new JSArray()));
        call.resolve();
    }

    @PluginMethod
    public void preview(PluginCall call) {
        int resource = previewSound(call.getString("sound", ""));
        if (resource == 0) {
            call.reject("unknown sound");
            return;
        }
        Float volume = call.getFloat("volume", 1f);
        float level = Math.max(0f, Math.min(1f, volume == null ? 1f : volume));
        releasePreview();
        MediaPlayer player = MediaPlayer.create(getContext(), resource);
        if (player == null) {
            call.reject("cannot play");
            return;
        }
        player.setVolume(level, level);
        player.setOnCompletionListener(done -> {
            if (previewPlayer != done) return;
            releasePreview();
            notifyListeners("previewEnded", new JSObject());
        });
        previewPlayer = player;
        player.start();
        call.resolve();
    }

    @PluginMethod
    public void stopPreview(PluginCall call) {
        releasePreview();
        call.resolve();
    }

    private void releasePreview() {
        MediaPlayer player = previewPlayer;
        previewPlayer = null;
        if (player == null) return;
        try {
            player.stop();
        } catch (IllegalStateException ignored) {
            // Already stopped or never prepared.
        }
        player.release();
    }

    @Override
    protected void handleOnDestroy() {
        releasePreview();
        super.handleOnDestroy();
    }
}
