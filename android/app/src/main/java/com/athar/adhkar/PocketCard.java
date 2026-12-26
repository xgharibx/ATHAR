package com.athar.adhkar;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.view.KeyEvent;

import java.util.Random;

/**
 * The card on the locked screen: «أثر يسمعك. الملك، الآية ١٧». It is the phone's own card for sound, so its buttons are
 * large, a watch shows it too, and the button on the earphones works: once to stop and go on, twice for «ذكّرني».
 */
final class PocketCard {
    /** What may be asked from outside the app. */
    interface Asks {
        void toggle();
        void help();
        void finish();
    }

    /** What stands on it. */
    static final class Face {
        /** «الملك ١٧», or what to do before it is known where. */
        String title = "";
        /** «أثر يسمعك». */
        String line = "";
        boolean paused;
        /** So much of the passage has been recited, and so much there is (ms, at the reciter's own pace); 0: it has no end that is known. */
        long done, all;

        private boolean says(Face o) {
            return o != null && title.equals(o.title) && line.equals(o.line) && paused == o.paused && all > 0 == o.all > 0;
        }
    }

    static final int ID = 7341, OVER_ID = 7342;
    static final String CHANNEL = "athar-pocket-v1";
    private static final String HELP = "help", FINISH = "finish";
    /** Two touches of the earphones' button within this long are one asking (ms). */
    private static final int TWICE = 380;

    private final Service service;
    private final MediaSession session;
    private final Bitmap sky;
    private Face face;

    PocketCard(Service service, Handler handler, Asks asks) {
        this.service = service;
        sky = sky();
        session = new MediaSession(service, "athar-pocket");
        session.setCallback(new MediaSession.Callback() {
            private int touches;
            private final Runnable count = () -> {
                final int n = touches;
                touches = 0;
                if (n == 1) asks.toggle();
                else if (n > 1) asks.help();
            };

            @Override
            public boolean onMediaButtonEvent(Intent intent) {
                @SuppressWarnings("deprecation") final KeyEvent key = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                if (key == null || key.getAction() != KeyEvent.ACTION_DOWN || key.getRepeatCount() > 0) return true;
                switch (key.getKeyCode()) {
                    case KeyEvent.KEYCODE_HEADSETHOOK:
                    case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                        touches++;
                        handler.removeCallbacks(count);
                        handler.postDelayed(count, TWICE);
                        break;
                    case KeyEvent.KEYCODE_MEDIA_NEXT:
                    case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                        asks.help();
                        break;
                    case KeyEvent.KEYCODE_MEDIA_PLAY:
                        onPlay();
                        break;
                    case KeyEvent.KEYCODE_MEDIA_PAUSE:
                        onPause();
                        break;
                    case KeyEvent.KEYCODE_MEDIA_STOP:
                        asks.finish();
                        break;
                    default:
                }
                return true;
            }
            @Override
            public void onPlay() {
                if (face != null && face.paused) asks.toggle();
            }
            @Override
            public void onPause() {
                if (face != null && !face.paused) asks.toggle();
            }
            @Override
            public void onStop() {
                asks.finish();
            }
            @Override
            public void onCustomAction(String action, Bundle extras) {
                if (HELP.equals(action)) asks.help();
                else if (FINISH.equals(action)) asks.finish();
            }
        }, handler);
    }

    /** What the phone needs at once, when the service begins. */
    Notification first(Face f) {
        channel(service);
        put(f);
        session.setActive(true);
        return note(f);
    }

    /** What stands on the card now. The phone is told only when it is something else; and when only the bar has moved, only that. */
    void show(Face f) {
        if (f.says(face)) {
            // The whole stays as it was told, or the bar would leap.
            if (face.all > 0) f.done = f.done * face.all / Math.max(1, f.all);
            f.all = face.all;
            if (Math.abs(f.done - face.done) < 2500) return;
            face = f;
            moves(f);
            return;
        }
        put(f);
        service.getSystemService(NotificationManager.class).notify(ID, note(f));
    }

    private void put(Face f) {
        face = f;
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, f.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, f.line)
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, sky)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, f.all > 0 ? f.all : -1)
            .build());
        moves(f);
    }

    private void moves(Face f) {
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP)
            // It stands where the reciter stands, and does not move by itself.
            .setState(f.paused ? PlaybackState.STATE_PAUSED : PlaybackState.STATE_PLAYING, f.all > 0 ? f.done : PlaybackState.PLAYBACK_POSITION_UNKNOWN, 0, SystemClock.elapsedRealtime())
            .addCustomAction(new PlaybackState.CustomAction.Builder(HELP, service.getString(R.string.pocket_help), R.drawable.ic_pocket_help).build())
            .addCustomAction(new PlaybackState.CustomAction.Builder(FINISH, service.getString(R.string.pocket_finish), R.drawable.ic_pocket_done).build())
            .build());
    }

    void close() {
        session.setActive(false);
        session.release();
    }

    // ── The notice it is made from ──

    /** Heard and felt by nobody: the sheikh has his own signs. Of ordinary weight all the same, for a quiet one is left out of the locked screen. */
    static void channel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        final NotificationChannel c = new NotificationChannel(CHANNEL, context.getString(R.string.pocket_channel), NotificationManager.IMPORTANCE_DEFAULT);
        c.setSound(null, null);
        c.enableVibration(false);
        c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        context.getSystemService(NotificationManager.class).createNotificationChannel(c);
    }

    @SuppressLint("NewApi")
    static Notification.Builder plain(Context context) {
        return (Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(context, CHANNEL) : legacy(context))
            .setSmallIcon(R.drawable.ic_stat_athar_notification)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false);
    }
    @SuppressWarnings("deprecation")
    private static Notification.Builder legacy(Context context) {
        return new Notification.Builder(context);
    }

    /** Opens a page of the app. */
    static PendingIntent open(Context context, String route) {
        return PendingIntent.getActivity(context, route.hashCode(), new Intent(context, AtharActivity.class)
            .setAction(Intent.ACTION_VIEW)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(AtharWidgetProvider.EXTRA_ROUTE, route), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private PendingIntent asks(String what) {
        return PendingIntent.getService(service, what.hashCode(), new Intent(service, EarService.class).setAction(what), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification.Action action(int icon, int name, String what) {
        return new Notification.Action.Builder(Icon.createWithResource(service, icon), service.getString(name), asks(what)).build();
    }

    private Notification note(Face f) {
        final Notification.Builder b = plain(service)
            .setContentTitle(f.title)
            .setContentText(f.line)
            .setLargeIcon(sky)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setContentIntent(open(service, EarService.ROUTE))
            .setOngoing(!f.paused)
            .setDeleteIntent(asks(EarService.FINISH))
            .addAction(action(R.drawable.ic_pocket_help, R.string.pocket_help, EarService.HELP))
            .addAction(f.paused ? action(R.drawable.ic_pocket_go, R.string.pocket_go, EarService.TOGGLE) : action(R.drawable.ic_pocket_pause, R.string.pocket_pause, EarService.TOGGLE))
            .addAction(action(R.drawable.ic_pocket_done, R.string.pocket_finish, EarService.FINISH))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    // ── Its picture ──

    /** The app's own night: a deep sky, some stars and a new moon, over the hills of the garden. Drawn once. The phone shows its middle, cut to the card: the moon stands there. */
    private static Bitmap sky() {
        final int n = 320;
        final Bitmap b = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
        final Canvas c = new Canvas(b);
        final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new LinearGradient(0, 0, 0, n, new int[] {0xff070d1f, 0xff10203f, 0xff1b3a55}, new float[] {0, 0.6f, 1}, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, n, n, p);
        p.setShader(null);
        final Random r = new Random(17);
        for (int i = 0; i < 70; i++) {
            p.setColor(0xffffffff);
            p.setAlpha(70 + r.nextInt(150));
            c.drawCircle(r.nextInt(n), r.nextInt((int) (n * 0.66f)), 0.6f + r.nextFloat(), p);
        }
        p.setAlpha(255);
        final float x = n * 0.5f, y = n * 0.41f, r0 = n * 0.055f;
        p.setShader(new RadialGradient(x, y, r0 * 2.6f, 0x55e8d5a0, 0x00e8d5a0, Shader.TileMode.CLAMP));
        c.drawCircle(x, y, r0 * 2.6f, p);
        p.setShader(null);
        final Path moon = new Path(), cut = new Path();
        moon.addCircle(x, y, r0, Path.Direction.CW);
        cut.addCircle(x + r0 * 0.47f, y - r0 * 0.33f, r0 * 0.9f, Path.Direction.CW);
        moon.op(cut, Path.Op.DIFFERENCE);
        p.setColor(0xffe8d5a0);
        c.drawPath(moon, p);
        hill(c, p, n, 0.8f, 0.06f, 0.4, 0xff12303a);
        hill(c, p, n, 0.87f, 0.045f, 2.1, 0xff0c2428);
        return b;
    }
    private static void hill(Canvas c, Paint p, int n, float at, float height, double phase, int color) {
        final Path h = new Path();
        h.moveTo(0, n);
        for (int x = 0; x <= n; x += 5) h.lineTo(x, (float) (n * (at + height * Math.sin(phase + x * 2.6 * Math.PI / n))));
        h.lineTo(n, n);
        h.close();
        p.setColor(color);
        c.drawPath(h, p);
    }
}
