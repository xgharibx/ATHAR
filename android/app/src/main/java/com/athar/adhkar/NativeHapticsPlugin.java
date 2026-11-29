package com.athar.adhkar;

import android.annotation.TargetApi;
import android.content.Context;
import android.media.AudioManager;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/**
 * The vibration of a count (a dhikr or a tasbeeh), the only one in Athar.
 *
 * - Never while the phone is on silent (ringer mode silent). Vibrate mode
 *   and normal mode vibrate.
 * - Its strength is the user's choice (light, medium, strong), played as:
 *   a click primitive scaled to that strength (Android 11+ phones whose
 *   motor supports it), else a short pulse at that amplitude, else the
 *   phone's own tick / click / heavy click, else a pulse whose length
 *   follows the strength.
 * - A pulse of two or three taps (every 33rd count, a target reached) is one
 *   vibration with its gaps, so the rhythm stays even.
 *
 * It is played as media vibration, not touch feedback: a count is a feature
 * of its own, so it follows Athar's setting rather than the phone's
 * "touch vibration" switch, and still the phone's silent mode.
 *
 * JS side (src/lib/haptics.ts):
 *   registerPlugin("NativeHaptics").pulse({ intensities: [0.4, 0.4], gapMs: 100 })
 */
@CapacitorPlugin(name = "NativeHaptics")
public class NativeHapticsPlugin extends Plugin {

    private Vibrator vibrator;

    @Override
    public void load() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager manager = (VibratorManager) getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            vibrator = manager == null ? null : manager.getDefaultVibrator();
        } else {
            vibrator = legacyVibrator();
        }
    }

    @SuppressWarnings("deprecation")
    private Vibrator legacyVibrator() {
        return (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
    }

    /** The phone is on silent (not vibrate, not normal). */
    private boolean phoneIsSilent() {
        AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        return audio != null && audio.getRingerMode() == AudioManager.RINGER_MODE_SILENT;
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void pulse(PluginCall call) {
        if (vibrator == null || !vibrator.hasVibrator() || phoneIsSilent()) {
            call.resolve();
            return;
        }
        float[] taps = readIntensities(call.getArray("intensities"));
        if (taps.length == 0) {
            call.resolve();
            return;
        }
        int gap = Math.max(40, Math.min(400, call.getInt("gapMs", 100)));
        try {
            play(taps, gap);
        } catch (RuntimeException ignored) {
            // A phone that refuses a vibration should never break counting.
        }
        call.resolve();
    }

    private static float[] readIntensities(JSArray array) {
        if (array == null) return new float[0];
        int count = Math.min(array.length(), 4);
        float[] taps = new float[count];
        for (int i = 0; i < count; i++) {
            double value;
            try {
                value = array.getDouble(i);
            } catch (JSONException e) {
                value = 0.4;
            }
            taps[i] = (float) Math.max(0.05, Math.min(1.0, value));
        }
        return taps;
    }

    /** How long one tap runs the motor when only its length can follow the strength. */
    private static long tapMillis(float intensity) {
        return Math.round(10 + intensity * 22);
    }

    private void play(float[] taps, int gap) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                && vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_CLICK)) {
            VibrationEffect.Composition composition = VibrationEffect.startComposition();
            for (int i = 0; i < taps.length; i++) {
                composition.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, taps[i], i == 0 ? 0 : gap);
            }
            vibrate(composition.compose());
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && vibrator.hasAmplitudeControl()) {
            long[] timings = new long[taps.length * 2];
            int[] amplitudes = new int[taps.length * 2];
            for (int i = 0; i < taps.length; i++) {
                long on = 14 + Math.round(taps[i] * 8);
                timings[i * 2] = i == 0 ? 0 : Math.max(0, gap - (14 + Math.round(taps[i - 1] * 8)));
                amplitudes[i * 2] = 0;
                timings[i * 2 + 1] = on;
                amplitudes[i * 2 + 1] = Math.max(1, Math.min(255, Math.round(taps[i] * 255)));
            }
            vibrate(VibrationEffect.createWaveform(timings, amplitudes, -1));
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && taps.length == 1) {
            float intensity = taps[0];
            int predefined = intensity < 0.55f
                    ? VibrationEffect.EFFECT_TICK
                    : intensity < 0.85f ? VibrationEffect.EFFECT_CLICK : VibrationEffect.EFFECT_HEAVY_CLICK;
            vibrate(VibrationEffect.createPredefined(predefined));
            return;
        }
        long[] pattern = new long[taps.length * 2];
        for (int i = 0; i < taps.length; i++) {
            pattern[i * 2] = i == 0 ? 0 : Math.max(0, gap - tapMillis(taps[i - 1]));
            pattern[i * 2 + 1] = tapMillis(taps[i]);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrate(VibrationEffect.createWaveform(pattern, -1));
        } else {
            legacyVibrate(pattern);
        }
    }

    /** Called only from the Android 8+ branches above. */
    @TargetApi(Build.VERSION_CODES.O)
    private void vibrate(VibrationEffect effect) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA));
        } else {
            vibrator.vibrate(effect);
        }
    }

    @SuppressWarnings("deprecation")
    private void legacyVibrate(long[] pattern) {
        vibrator.vibrate(pattern, -1);
    }
}
