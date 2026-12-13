package com.athar.adhkar.wear;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;

import java.util.Random;

/**
 * The night sky behind the watch's screens, as in the phone app's «أفق»:
 * stars that twinkle and drift slowly to the side, a few warm ones among
 * them, and now and then a shooting star. The same sky as the Apple Watch app
 * (StarSky in AtharWatchApp.swift).
 *
 * Battery: about 30 frames a second only while the screen is in front
 * (start() in onResume, stop() in onPause); the watch face takes over in
 * ambient mode, so the sky is never drawn there. With the phone's animations
 * turned off (Remove animations) the stars stay still.
 */
public class StarsView extends View {
    /** One star: where (0..1 of the screen), how big and bright, how it twinkles and moves. */
    private static final class Star {
        float x, y, radius, alpha, period, phase, speed;
        boolean warm;
    }

    private static final int COUNT = 64;
    private static final long FRAME_MS = 33;
    /** A shooting star every this many milliseconds, on average; each crosses in SHOOT_MS. */
    private static final long SHOOT_EVERY_MS = 14_000;
    private static final long SHOOT_MS = 900;

    private final Star[] stars = new Star[COUNT];
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint sky = new Paint();
    private final Paint trail = new Paint(Paint.ANTI_ALIAS_FLAG);
    /** A soft halo for the brighter stars: light at the centre, nothing at the edge (radius 1, scaled per star). */
    private final RadialGradient haloWhite = halo(Color.WHITE);
    private final RadialGradient haloWarm = halo(Color.rgb(255, 233, 176));
    private final Matrix haloAt = new Matrix();
    private final Random random = new Random(1447);
    private final float density;
    private boolean running;
    private long shootStart = -1;
    private long nextShoot;
    private float shootX, shootY, shootAngle;

    private final Runnable frame = new Runnable() {
        @Override
        public void run() {
            invalidate();
            if (running) postDelayed(this, FRAME_MS);
        }
    };

    public StarsView(Context context) {
        super(context);
        density = context.getResources().getDisplayMetrics().density;
        Random place = new Random(29);
        for (int i = 0; i < COUNT; i++) {
            Star star = new Star();
            star.x = place.nextFloat();
            star.y = place.nextFloat();
            // Most small and faint, a few larger and bright.
            float size = place.nextFloat();
            star.radius = (0.45f + size * size * 1.25f) * density;
            star.alpha = 0.35f + place.nextFloat() * 0.6f;
            star.period = 2400 + place.nextFloat() * 3800;
            star.phase = place.nextFloat() * (float) (Math.PI * 2);
            // The larger, the nearer: they drift faster (2 to 6 dp a second).
            star.speed = (2f + size * 4f) * density / 1000f;
            star.warm = place.nextFloat() < 0.22f;
            stars[i] = star;
        }
        trail.setStrokeCap(Paint.Cap.ROUND);
        nextShoot = SystemClock.uptimeMillis() + 4000;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    private static RadialGradient halo(int color) {
        return new RadialGradient(0f, 0f, 1f,
            new int[] { Color.argb(150, Color.red(color), Color.green(color), Color.blue(color)), Color.argb(0, Color.red(color), Color.green(color), Color.blue(color)) },
            null, Shader.TileMode.CLAMP);
    }

    /** Moves the sky while the screen is in front. */
    public void start() {
        if (running || !animationsOn()) {
            invalidate();
            return;
        }
        running = true;
        post(frame);
    }

    public void stop() {
        running = false;
        removeCallbacks(frame);
    }

    @Override
    protected void onDetachedFromWindow() {
        stop();
        super.onDetachedFromWindow();
    }

    private boolean animationsOn() {
        return Settings.Global.getFloat(getContext().getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f;
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        // Black for the screen, a deep blue light from the top, as the night sky of «أفق».
        sky.setShader(new RadialGradient(w / 2f, -h * 0.15f, Math.max(w, h) * 0.95f,
            new int[] { Color.parseColor("#1A2A4D"), Color.parseColor("#0A1226"), Color.BLACK },
            new float[] { 0f, 0.45f, 1f }, Shader.TileMode.CLAMP));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        int w = getWidth();
        int h = getHeight();
        if (w == 0 || h == 0) return;
        canvas.drawRect(0, 0, w, h, sky);
        long now = running ? SystemClock.uptimeMillis() : 0;
        for (Star star : stars) {
            // Drifts to the side and comes back in from the other edge.
            float x = (float) ((star.x * w + (double) star.speed * now) % (w + 4 * density)) - 2 * density;
            float y = star.y * h;
            double twinkle = running ? Math.sin(now * (Math.PI * 2) / star.period + star.phase) : 0.4;
            float alpha = star.alpha * (0.55f + 0.45f * (float) twinkle);
            int color = star.warm ? Color.rgb(255, 233, 176) : Color.WHITE;
            if (star.radius > 1.2f * density) {
                float halo = star.radius * 3.2f;
                haloAt.setScale(halo, halo);
                haloAt.postTranslate(x, y);
                RadialGradient shader = star.warm ? haloWarm : haloWhite;
                shader.setLocalMatrix(haloAt);
                glow.setShader(shader);
                glow.setAlpha(Math.round(Math.max(0f, Math.min(1f, alpha)) * 255));
                canvas.drawCircle(x, y, halo, glow);
            }
            paint.setColor(color);
            paint.setAlpha(Math.round(Math.max(0f, Math.min(1f, alpha)) * 255));
            canvas.drawCircle(x, y, star.radius, paint);
        }
        if (running) drawShootingStar(canvas, now, w, h);
    }

    /** Now and then a shooting star crosses the upper sky, fading as it goes. */
    private void drawShootingStar(Canvas canvas, long now, int w, int h) {
        if (shootStart < 0 && now >= nextShoot) {
            shootStart = now;
            shootX = w * (0.15f + random.nextFloat() * 0.7f);
            shootY = h * (0.08f + random.nextFloat() * 0.3f);
            shootAngle = (float) Math.toRadians(150 + random.nextFloat() * 25);
        }
        if (shootStart < 0) return;
        float t = (now - shootStart) / (float) SHOOT_MS;
        if (t >= 1f) {
            shootStart = -1;
            nextShoot = now + SHOOT_EVERY_MS / 2 + (long) (random.nextFloat() * SHOOT_EVERY_MS);
            return;
        }
        float travel = w * 0.45f;
        float headX = shootX + (float) Math.cos(shootAngle) * travel * t;
        float headY = shootY + (float) Math.sin(shootAngle) * travel * t;
        float length = w * 0.18f;
        float tailX = headX - (float) Math.cos(shootAngle) * length;
        float tailY = headY - (float) Math.sin(shootAngle) * length;
        int fade = Math.round(255 * (t < 0.2f ? t / 0.2f : 1f - (t - 0.2f) / 0.8f));
        trail.setStrokeWidth(1.4f * density);
        trail.setShader(new LinearGradient(headX, headY, tailX, tailY,
            Color.argb(fade, 255, 244, 214), Color.argb(0, 255, 244, 214), Shader.TileMode.CLAMP));
        canvas.drawLine(headX, headY, tailX, tailY, trail);
    }
}
