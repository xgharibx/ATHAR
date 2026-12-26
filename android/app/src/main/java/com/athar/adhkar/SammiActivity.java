package com.athar.adhkar;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.service.quicksettings.TileService;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

/**
 * «سمّع لي»: Athar listens at once, from wherever the reciter begins. It is opened by its name: said to the phone's
 * assistant («افتح سمّع لي»), or touched on the home screen, in the quick settings or under the app's own icon. It says
 * in a few words that it listens, and leaves: the rest is on the card of the locked screen (EarService).
 */
public class SammiActivity extends Activity {
    /** The name on the home screen, which an assistant can open. There only when the person asked for it. */
    static final String NAME = "com.athar.adhkar.Sammi";
    /** So long it stays when it listens (ms), and so long it waits for it at most. */
    private static final int STAYS = 2200, WAITS = 12_000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private TextView head, line;
    private GradientDrawable ring;
    private long since, heardAt;
    private boolean asked;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        if (!EarService.can(this)) {
            // The first time: the page asks for the microphone, and brings the listener's file.
            startActivity(new Intent(this, AtharActivity.class).setAction(Intent.ACTION_VIEW)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra(AtharWidgetProvider.EXTRA_ROUTE, EarService.ROUTE));
            finish();
            return;
        }
        show();
    }

    private void show() {
        final float dp = getResources().getDisplayMetrics().density;
        final LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        root.setBackgroundColor(Color.BLACK);
        if (Build.VERSION.SDK_INT >= 29) root.setForceDarkAllowed(false);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.BLACK));
        root.setPadding((int) (28 * dp), (int) (28 * dp), (int) (28 * dp), (int) (28 * dp));
        // The microphone in its circle, as on the section's own page.
        ring = new GradientDrawable();
        ring.setShape(GradientDrawable.OVAL);
        ring.setStroke((int) (2 * dp), 0xff4d4636);
        final ImageView mic = new ImageView(this);
        mic.setImageResource(R.drawable.ic_tile_sammi);
        mic.setColorFilter(0xffe8d5a0);
        mic.setBackground(ring);
        mic.setPadding((int) (34 * dp), (int) (34 * dp), (int) (34 * dp), (int) (34 * dp));
        final LinearLayout.LayoutParams at = new LinearLayout.LayoutParams((int) (112 * dp), (int) (112 * dp));
        at.bottomMargin = (int) (26 * dp);
        root.addView(mic, at);
        head = text(26, 0xffe8d5a0);
        line = text(18, 0xffd8dfdc);
        line.setPadding(0, (int) (14 * dp), 0, 0);
        line.setLineSpacing(0, 1.35f);
        root.addView(head);
        root.addView(line);
        root.setOnClickListener(v -> finish());
        setContentView(root);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
    }
    private TextView text(int size, int color) {
        final TextView t = new TextView(this);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setTextDirection(View.TEXT_DIRECTION_RTL);
        return t;
    }

    /** In front of the person: only now may the microphone be opened. */
    @Override
    protected void onResume() {
        super.onResume();
        if (isFinishing() || since > 0) return;
        since = System.currentTimeMillis();
        look.run();
    }
    /** Begins, or goes on. One that has just ended is waited for: it is still writing down. */
    private void asks() {
        if (EarService.ending()) return;
        asked = true;
        since = System.currentTimeMillis();
        if (!EarService.running()) EarService.begin(this, null);
        else if (paused()) EarService.ask(EarService.TOGGLE);
    }
    private static boolean paused() {
        final JSONObject s = EarService.state();
        return s != null && "paused".equals(s.optString("phase"));
    }

    private final Runnable look = new Runnable() {
        @Override
        public void run() {
            if (isFinishing()) return;
            if (!asked) asks();
            final long now = System.currentTimeMillis();
            final JSONObject s = EarService.state();
            final String phase = s == null ? "opening" : s.optString("phase");
            final boolean hears = "listening".equals(phase) || "speaking".equals(phase);
            // It began, and is gone already: another app has the microphone.
            final boolean lost = asked && !EarService.running() && now - since > 900;
            if ((hears || lost) && heardAt == 0) heardAt = now;
            // It is lit when it listens.
            ring.setStroke((int) (2 * getResources().getDisplayMetrics().density), hears ? 0xff5a9f79 : 0xff4d4636);
            ring.setColor(hears ? 0xff234834 : Color.TRANSPARENT);
            head.setText(hears ? R.string.pocket_hears : lost ? R.string.pocket_busy : R.string.pocket_soon);
            line.setText(hears ? R.string.sammi_begin : lost ? R.string.sammi_lost : R.string.pocket_opening);
            if (heardAt > 0 && now - heardAt > STAYS || now - since > WAITS) {
                finish();
                return;
            }
            main.postDelayed(this, 150);
        }
    };

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    // ── Its other doors ──

    /** Shown to the phone, or hidden from it. */
    static void door(Context context, String name, boolean open) {
        context.getPackageManager().setComponentEnabledSetting(new ComponentName(context.getPackageName(), name),
            open ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, PackageManager.DONT_KILL_APP);
    }
    static boolean open(Context context, String name) {
        return context.getPackageManager().getComponentEnabledSetting(new ComponentName(context.getPackageName(), name)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    /** The tile shows whether it is listening: it is looked at again. */
    static void tell(Context context) {
        try {
            if (open(context, SammiTileService.class.getName())) TileService.requestListeningState(context, new ComponentName(context, SammiTileService.class));
        } catch (RuntimeException e) {
            // Not among this person's tiles.
        }
    }
}
