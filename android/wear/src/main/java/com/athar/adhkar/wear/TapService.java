package com.athar.adhkar.wear;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;

import com.google.android.gms.wearable.MessageEvent;
import com.google.android.gms.wearable.WearableListenerService;

/**
 * The sheikh's tap on the wrist: someone recites with the phone in a pocket, and a word wants their attention
 * (WearTap on the phone). One tremor: there is something here. Two: he reminds you. A soft one: his voice is coming.
 */
public class TapService extends WearableListenerService {
    static final String PATH = "/athar/tap";

    @Override
    public void onMessageReceived(MessageEvent event) {
        final byte[] how = event.getData();
        if (PATH.equals(event.getPath()) && how != null && how.length > 0) tap(this, how[0]);
    }

    @SuppressWarnings("deprecation")
    static void tap(Context context, int how) {
        final Vibrator v = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        final long[] times = how == 2 ? new long[] {0, 70, 120, 70} : how == 3 ? new long[] {0, 30} : new long[] {0, 90};
        final int[] strong = how == 2 ? new int[] {0, 255, 0, 255} : how == 3 ? new int[] {0, 120} : new int[] {0, 255};
        final VibrationEffect e = VibrationEffect.createWaveform(times, strong, -1);
        // As an alarm may: the watch often lies silent, and whoever asked for this tap wants to feel it.
        if (Build.VERSION.SDK_INT >= 33) v.vibrate(e, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
        else v.vibrate(e, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
    }
}
