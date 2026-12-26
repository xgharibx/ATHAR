package com.athar.adhkar;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Plays the Adhan as an alarm sound — heard on silent and Do Not Disturb,
 * at the alarm volume — with a full-screen Stop screen over the lock screen
 * (AdhanAlarmActivity) and a Stop button on the notification.
 */
public class AdhanAlarmService extends Service {
    static final String ACTION_START = "com.athar.adhkar.ADHAN_ALARM_START";
    static final String ACTION_STOP = "com.athar.adhkar.ADHAN_ALARM_STOP";
    static final String ACTION_SNOOZE = "com.athar.adhkar.WAKE_SNOOZE";
    static final String WAKE_CHANNEL_ID = "athar-wake-alarm-v1";
    static final String CHANNEL_ID = "athar-adhan-alarm-v1";
    private static final int NOTIFICATION_ID = 7311;
    /** Never ring for longer than the Adhan itself plus a margin. */
    private static final long MAX_RING_MS = 5 * 60_000L;
    /** An alarm that wakes goes on longer; then it says that it was missed. */
    private static final long MAX_WAKE_MS = 10 * 60_000L;
    private static final int MISSED_ID = 7312;

    private MediaPlayer player;
    private Vibrator vibrator;
    private String ringing = "";
    private float level = 1f;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopRinging();
            return START_NOT_STICKY;
        }
        if (ACTION_SNOOZE.equals(intent.getAction())) {
            // Pressed again after it stopped, there is nothing to put off.
            if (player != null || vibrator != null) WakeAlarms.snooze(this, ringing);
            stopRinging();
            return START_NOT_STICKY;
        }
        if (intent.getBooleanExtra(WakeAlarms.EXTRA_WAKE, false)) {
            wake(intent.getStringExtra(AdhanAlarm.EXTRA_TITLE));
            return START_NOT_STICKY;
        }
        String title = intent.getStringExtra(AdhanAlarm.EXTRA_TITLE);
        if (title == null || title.isEmpty()) title = "حان وقت الصلاة";
        String sound = intent.getStringExtra(AdhanAlarm.EXTRA_SOUND);

        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(this, title, false), type);
        // Whoever is reciting listens to the adhan now, and so does «في جيبي».
        EarService.ask(EarService.HOLD);
        play(sound);
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(this::stopRinging, MAX_RING_MS);
        return START_NOT_STICKY;
    }

    /** «صحّني»: the phone's own alarm sound, again and again, rising over half a minute, until it is stopped or put off. */
    private void wake(String title) {
        ringing = title == null || title.isEmpty() ? getString(R.string.wake_alarm_title) : title;
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(this, ringing, true), type);
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        Uri tone = null;
        try {
            tone = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM);
        } catch (RuntimeException ignored) {
            // The phone's own sound can't be read: the reminders' birds ring instead.
        }
        if (tone == null || !loop(tone)) loop(Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.birds));
        vibrate();
        handler.postDelayed(this::louder, 3_000);
        handler.postDelayed(this::missed, MAX_WAKE_MS);
    }

    private boolean loop(Uri sound) {
        releasePlayer();
        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            player.setDataSource(this, sound);
            player.setLooping(true);
            level = 0.25f;
            player.setVolume(level, level);
            player.prepare();
            player.start();
            return true;
        } catch (Exception e) {
            releasePlayer();
            return false;
        }
    }

    private void louder() {
        if (player == null) return;
        level = Math.min(1f, level + 0.08f);
        player.setVolume(level, level);
        if (level < 1f) handler.postDelayed(this::louder, 3_000);
    }

    @SuppressWarnings("deprecation")
    private void vibrate() {
        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator == null) return;
        AudioAttributes alarm = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
        long[] beat = { 0, 700, 900 };
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) vibrator.vibrate(VibrationEffect.createWaveform(beat, 0), alarm);
        else vibrator.vibrate(beat, 0, alarm);
    }

    /** Nobody stopped it: it goes quiet, and stays in the shade to be seen. */
    private void missed() {
        String title = ringing;
        stopRinging();
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        PendingIntent open = PendingIntent.getActivity(this, MISSED_ID,
            new Intent(this, AtharActivity.class).putExtra(AtharWidgetProvider.EXTRA_ROUTE, "/reminders"),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        manager.notify(MISSED_ID, new NotificationCompat.Builder(this, WAKE_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_athar_notification)
            .setContentTitle(getString(R.string.wake_alarm_missed, title))
            .setContentText(getString(R.string.wake_alarm_missed_text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build());
    }

    private void play(String sound) {
        releasePlayer();
        int resource = sound == null ? 0 : getResources().getIdentifier(sound, "raw", getPackageName());
        if (resource == 0) resource = R.raw.adhan_ahmad_al_nafees;
        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build());
            player.setDataSource(this, Uri.parse("android.resource://" + getPackageName() + "/" + resource));
            player.setOnCompletionListener(done -> stopRinging());
            player.prepare();
            player.start();
        } catch (Exception e) {
            stopRinging();
        }
    }

    private void releasePlayer() {
        if (player == null) return;
        try {
            player.stop();
        } catch (IllegalStateException ignored) {
            // Not started.
        }
        player.release();
        player = null;
    }

    private void stopRinging() {
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        if (vibrator != null) vibrator.cancel();
        vibrator = null;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
        sendBroadcast(new Intent(AdhanAlarmActivity.ACTION_FINISH).setPackage(getPackageName()));
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        if (vibrator != null) vibrator.cancel();
        super.onDestroy();
    }

    static void ensureChannel(Context context, boolean wake) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        String id = wake ? WAKE_CHANNEL_ID : CHANNEL_ID;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(id) != null) return;
        NotificationChannel channel = new NotificationChannel(id,
            context.getString(wake ? R.string.wake_alarm_channel : R.string.adhan_alarm_channel), NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription(context.getString(wake ? R.string.wake_alarm_channel_description : R.string.adhan_alarm_channel_description));
        // The service plays the sound; the notification itself is silent.
        channel.setSound(null, null);
        channel.setBypassDnd(true);
        manager.createNotificationChannel(channel);
    }

    private static Notification notification(Context context, String title, boolean wake) {
        ensureChannel(context, wake);
        Intent screen = new Intent(context, AdhanAlarmActivity.class)
            .putExtra(AdhanAlarm.EXTRA_TITLE, title)
            .putExtra(WakeAlarms.EXTRA_WAKE, wake)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        PendingIntent full = PendingIntent.getActivity(context, NOTIFICATION_ID, screen,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(context, NOTIFICATION_ID,
            new Intent(context, AdhanAlarmService.class).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, wake ? WAKE_CHANNEL_ID : CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_athar_notification)
            .setContentTitle(title)
            .setContentText(context.getString(wake ? R.string.wake_alarm_title : R.string.adhan_alarm_text))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(full)
            .setFullScreenIntent(full, true)
            .addAction(0, context.getString(wake ? R.string.wake_alarm_awake : R.string.adhan_alarm_stop), stop)
            .setDeleteIntent(stop);
        if (wake) {
            builder.addAction(0, context.getString(R.string.wake_alarm_snooze), PendingIntent.getService(context, NOTIFICATION_ID + 100,
                new Intent(context, AdhanAlarmService.class).setAction(ACTION_SNOOZE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        return builder.build();
    }
}
