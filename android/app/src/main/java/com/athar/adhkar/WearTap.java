package com.athar.adhkar;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.google.android.gms.wearable.CapabilityClient;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.Wearable;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * The sheikh's tap on the wrist, for whoever recites with the phone in a pocket or a bag. Athar on a Wear OS watch
 * trembles as the phone would (wear/, TapService). Any other watch or band shows, and trembles for, the notices of its
 * phone: it gets one, and a moment later it is gone.
 */
final class WearTap {
    static final String PATH = "/athar/tap";
    /** Which watches have it (wear/src/main/res/values/wear.xml). */
    static final String CAN = "athar_tap";
    static final byte ONCE = 1, TWICE = 2, VOICE = 3;

    private static final String CHANNEL = "athar-wrist-v1";
    private static final int NOTICE = 7344;
    /** Long enough for a band to have shown it (ms). */
    private static final int GONE = 6000;

    private WearTap() {}

    /** Google Play services may take their time, or never answer (ms). */
    private static final int LATE = 1200;

    /** Is there a watch with Athar on it, near enough now? It is told once. */
    static void ask(Context context, Consumer<Boolean> said) {
        final AtomicBoolean told = new AtomicBoolean();
        final Consumer<Boolean> once = there -> {
            if (told.compareAndSet(false, true)) said.accept(there);
        };
        new Handler(Looper.getMainLooper()).postDelayed(() -> once.accept(false), LATE);
        try {
            Wearable.getCapabilityClient(context).getCapability(CAN, CapabilityClient.FILTER_REACHABLE)
                .addOnSuccessListener(who -> once.accept(!who.getNodes().isEmpty())).addOnFailureListener(e -> once.accept(false));
        } catch (RuntimeException e) {
            // No Google Play services.
            once.accept(false);
        }
    }

    static void tap(Context context, boolean wanted, byte how) {
        if (!wanted) return;
        final AtomicBoolean told = new AtomicBoolean();
        final Runnable any = () -> {
            if (told.compareAndSet(false, true)) notice(context, how);
        };
        // A tap that comes late is worse than none.
        new Handler(Looper.getMainLooper()).postDelayed(any, LATE);
        try {
            Wearable.getCapabilityClient(context).getCapability(CAN, CapabilityClient.FILTER_REACHABLE).addOnSuccessListener(who -> {
                if (who.getNodes().isEmpty()) any.run();
                else if (told.compareAndSet(false, true)) for (Node n : who.getNodes()) Wearable.getMessageClient(context).sendMessage(n.getId(), PATH, new byte[] {how});
            }).addOnFailureListener(e -> any.run());
        } catch (RuntimeException e) {
            any.run();
        }
    }

    /** The phone itself neither sounds nor trembles for it: it has done so already. */
    private static void notice(Context context, byte how) {
        final NotificationManager all = context.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT < 26) return;
        final NotificationChannel c = new NotificationChannel(CHANNEL, context.getString(R.string.wrist_channel), NotificationManager.IMPORTANCE_DEFAULT);
        c.setSound(null, null);
        c.enableVibration(false);
        all.createNotificationChannel(c);
        all.notify(NOTICE, new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_athar_notification)
            .setContentTitle(context.getString(how == VOICE ? R.string.wrist_voice : R.string.wrist_tap))
            // Not on the locked screen: the card is there already.
            .setVisibility(Notification.VISIBILITY_SECRET)
            .setTimeoutAfter(GONE).build());
    }
}
