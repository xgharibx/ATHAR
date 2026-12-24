package com.athar.adhkar.wear;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.Calendar;
import java.util.List;

/**
 * The first screen of Athar on the watch, like the Apple Watch app: the next
 * prayer with a live countdown, today's five prayers (the next one in gold,
 * those gone by dimmed), and the way to the tasbeeh. The crown or bezel
 * scrolls. The times come from the phone (PrayerStore).
 */
public class PrayerActivity extends Activity implements SharedPreferences.OnSharedPreferenceChangeListener {
    static final int GOLD = Color.parseColor("#E2BD6B");
    private static final int DIM = Color.parseColor("#80FFFFFF");
    private static final int SOFT = Color.parseColor("#B3FFFFFF");

    private final Handler handler = new Handler(Looper.getMainLooper());
    private ScrollView scroll;
    private StarsView stars;
    private TextView labelView;
    private TextView nameView;
    private TextView countdownView;
    private TextView emptyView;
    private LinearLayout rows;
    private List<NextPrayer.Slot> slots;
    private int shownNext = Integer.MIN_VALUE;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            renderCountdown();
            handler.postDelayed(this, 1000 - System.currentTimeMillis() % 1000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int width = getResources().getDisplayMetrics().widthPixels;
        boolean round = getResources().getConfiguration().isScreenRound();
        // Inside the round face: the largest square fits 14.6% in from each side.
        int side = round ? (int) (width * 0.146f) : dp(10);
        int top = round ? (int) (width * 0.12f) : dp(10);

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        column.setPadding(side, top, side, top + dp(18));

        labelView = text(13, SOFT, false);
        labelView.setText(R.string.next_prayer);
        nameView = text(24, GOLD, true);
        countdownView = text(20, Color.WHITE, true);
        countdownView.setFontFeatureSettings("tnum");
        emptyView = text(14, Color.WHITE, false);
        emptyView.setText(R.string.open_phone);
        emptyView.setPadding(0, dp(6), 0, dp(6));

        rows = new LinearLayout(this);
        rows.setOrientation(LinearLayout.VERTICAL);
        rows.setPadding(0, dp(8), 0, dp(4));

        TextView tasbeeh = text(15, GOLD, true);
        tasbeeh.setText(R.string.tasbeeh);
        GradientDrawable pill = new GradientDrawable();
        pill.setCornerRadius(dp(24));
        pill.setColor(Color.parseColor("#1FE2BD6B"));
        pill.setStroke(dp(1), Color.parseColor("#66E2BD6B"));
        tasbeeh.setBackground(pill);
        tasbeeh.setMinHeight(dp(48));
        tasbeeh.setPadding(dp(18), dp(10), dp(18), dp(10));
        tasbeeh.setOnClickListener(view -> startActivity(new Intent(this, TasbeehActivity.class)));
        LinearLayout.LayoutParams pillParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        pillParams.topMargin = dp(10);

        column.addView(labelView);
        column.addView(nameView);
        column.addView(countdownView);
        column.addView(emptyView);
        column.addView(rows, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        column.addView(tasbeeh, pillParams);

        scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setFocusable(true);
        scroll.setFocusableInTouchMode(true);
        scroll.addView(column);

        // The night sky stays put behind the list as it scrolls.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        stars = new StarsView(this);
        root.addView(stars, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(scroll, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
    }

    @Override
    protected void onResume() {
        super.onResume();
        PrayerStore.prefs(this).registerOnSharedPreferenceChangeListener(this);
        render();
        PrayerStore.fetchFromPhone(this);
        // The crown or bezel scrolls the screen that has focus.
        scroll.requestFocus();
        handler.post(tick);
        stars.start();
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(tick);
        stars.stop();
        PrayerStore.prefs(this).unregisterOnSharedPreferenceChangeListener(this);
    }

    @Override
    public void onSharedPreferenceChanged(SharedPreferences prefs, String key) {
        render();
    }

    private void render() {
        slots = NextPrayer.slots(PrayerStore.load(this));
        boolean empty = slots.isEmpty();
        labelView.setVisibility(empty ? View.GONE : View.VISIBLE);
        nameView.setVisibility(empty ? View.GONE : View.VISIBLE);
        countdownView.setVisibility(empty ? View.GONE : View.VISIBLE);
        emptyView.setVisibility(empty ? View.VISIBLE : View.GONE);
        shownNext = Integer.MIN_VALUE;
        renderCountdown();
    }

    /** The countdown every second; the names and rows only when the next prayer changes. */
    private void renderCountdown() {
        if (slots == null || slots.isEmpty()) {
            rows.removeAllViews();
            return;
        }
        Calendar now = Calendar.getInstance();
        int next = NextPrayer.nextIndex(slots, NextPrayer.nowMinutes(now));
        long left = NextPrayer.millisUntil(slots, now);
        countdownView.setText(getString(R.string.in_time, NextPrayer.countdown(left)));
        if (next == shownNext) return;
        shownNext = next;
        NextPrayer.Slot upcoming = slots.get(next < 0 ? 0 : next);
        nameView.setText(upcoming.nameAr);
        rows.removeAllViews();
        boolean log = PrayerLog.on(this);
        String day = PrayerLog.day(slots, now);
        for (int i = 0; i < slots.size(); i++) {
            NextPrayer.Slot slot = slots.get(i);
            int color = i == next ? GOLD : (next < 0 || i < next ? DIM : Color.WHITE);
            View row = row(slot, color, i == next);
            if (log) mark((LinearLayout) row, slot, day, PrayerLog.hasCome(slots, slot, now));
            rows.addView(row);
        }
    }

    private View row(NextPrayer.Slot slot, int color, boolean bold) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setMinimumHeight(dp(30));
        String clock = NextPrayer.clockWithPeriod(slot.time);
        row.setContentDescription(slot.nameAr + " " + clock);
        TextView name = text(15, color, bold);
        name.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        TextView time = text(15, color, bold);
        time.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        time.setText(clock);
        name.setText(slot.nameAr);
        row.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        row.addView(time, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return row;
    }

    /** Before the prayer's name, whether it is recorded; a touch on the row records it, and a second takes it back. */
    private void mark(LinearLayout row, NextPrayer.Slot slot, String day, boolean come) {
        boolean done = PrayerLog.done(this, day, slot.name);
        ImageView mark = new ImageView(this);
        mark.setImageResource(done ? R.drawable.ic_log_done : R.drawable.ic_log_open);
        mark.setColorFilter(done || come ? GOLD : Color.WHITE);
        mark.setImageAlpha(done || come ? 255 : 90);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(dp(22), dp(22));
        params.setMarginEnd(dp(8));
        row.addView(mark, 0, params);
        // A finger needs more room than the eye.
        row.setMinimumHeight(dp(44));
        String said = slot.nameAr + " " + NextPrayer.clockWithPeriod(slot.time);
        row.setContentDescription(getString(done ? R.string.prayer_recorded : come ? R.string.prayer_not_recorded : R.string.prayer_not_yet, said));
        if (!done && !come) return;
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(view -> {
            view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            PrayerLog.press(this, day, slot.name, !done);
        });
    }

    private TextView text(float size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private int dp(float value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }
}
