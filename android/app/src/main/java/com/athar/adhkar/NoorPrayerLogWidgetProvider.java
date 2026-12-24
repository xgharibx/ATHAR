package com.athar.adhkar;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.content.ContextCompat;
import java.util.Date;

/**
 * «صلواتي اليوم» (4×1, and taller): the five prayers, and a touch on one records
 * it without opening Athar. A second touch takes it back. A prayer whose time
 * has not come can't be touched. The record itself is kept by PrayerLog.
 */
public class NoorPrayerLogWidgetProvider extends AtharWidgetProvider {
    static final String ACTION_SET = "com.athar.adhkar.PRAYER_SET";
    private static final String EXTRA_PRAYER = "prayer";
    private static final String EXTRA_DAY = "day";
    private static final String EXTRA_DONE = "done";
    private static final String[] NAMES = { "الفجر", "الظهر", "العصر", "المغرب", "العشاء" };
    private static final int[] CELL = { R.id.pl_cell_0, R.id.pl_cell_1, R.id.pl_cell_2, R.id.pl_cell_3, R.id.pl_cell_4 };
    private static final int[] MARK = { R.id.pl_mark_0, R.id.pl_mark_1, R.id.pl_mark_2, R.id.pl_mark_3, R.id.pl_mark_4 };
    private static final int[] NAME = { R.id.pl_name_0, R.id.pl_name_1, R.id.pl_name_2, R.id.pl_name_3, R.id.pl_name_4 };
    private static final int[] TIME = { R.id.pl_time_0, R.id.pl_time_1, R.id.pl_time_2, R.id.pl_time_3, R.id.pl_time_4 };

    @Override
    protected AtharWidgetSpec getSpec() {
        return new AtharWidgetSpec(R.layout.widget_prayer_log, "صلواتي اليوم", new String[] { "افتح أثر مرة ليبدأ" }, "صلواتي اليوم", "/prayer-times");
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            try {
                render(context, manager, id);
            } catch (Throwable t) {
                android.util.Log.e("PrayerLogWidget", "render failed", t);
            }
        }
    }

    /** A touch, by way of WidgetActionReceiver, which only Athar itself can call. */
    static void handleWidgetAction(Context context, Intent intent) {
        String prayer = intent.getStringExtra(EXTRA_PRAYER);
        String day = intent.getStringExtra(EXTRA_DAY);
        if (prayer == null || day == null) return;
        if (PrayerLog.set(context, day, prayer, intent.getBooleanExtra(EXTRA_DONE, true), "widget")) WearSync.sendLog(context);
        refresh(context);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        for (int id : manager.getAppWidgetIds(new ComponentName(context, NoorPrayerLogWidgetProvider.class))) {
            try {
                render(context, manager, id);
            } catch (Throwable ignored) {
                // The next refresh draws it.
            }
        }
    }

    private static PendingIntent touch(Context context, int widgetId, int slot, String day, boolean done) {
        Intent intent = new Intent(context, WidgetActionReceiver.class)
            .setAction(ACTION_SET)
            .putExtra(EXTRA_PRAYER, PrayerLog.PRAYERS[slot])
            .putExtra(EXTRA_DAY, day)
            .putExtra(EXTRA_DONE, done);
        return PendingIntent.getBroadcast(context, widgetId * 16 + slot, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void render(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer_log);
        PrayerLog.Board board = PrayerLog.board(context, new Date());
        int theme = WidgetCanvas.widgetTheme(context, appWidgetId);
        int[] sz = WidgetCanvas.sizeDp(context, manager, appWidgetId, 250, 80);
        // A low row has room for the marks and the names alone; most have room for the times too, and a taller one for the heading.
        boolean times = sz[1] >= 82;
        boolean head = sz[1] >= 116;

        WidgetCanvas.ClockSky sky = WidgetCanvas.clockPhase();
        views.setImageViewBitmap(R.id.pl_sky, WidgetCanvas.sky(context, sz[0], sz[1], sky.fromPhase, sky.toPhase, sky.blend, WidgetCanvas.outerCornerRadiusDp(context), theme));
        WidgetStars.apply(context, views, R.id.pl_stars_flipper, new int[] { R.id.pl_stars, R.id.pl_stars_2, R.id.pl_stars_3 },
            WidgetCanvas.isThemeDark(theme), sz[0], sz[1], System.currentTimeMillis() / 60000);

        // Said in every theme, not only in the light one: a widget keeps the colours of the theme it had before.
        int ink = WidgetInk.pick(context, theme, R.color.widget_text_primary, R.color.widget_l_text_primary);
        int gold = WidgetInk.pick(context, theme, R.color.widget_text_accent, R.color.widget_l_text_accent);
        int soft = WidgetInk.pick(context, theme, R.color.widget_text_secondary, R.color.widget_l_text_secondary);
        int count = 0;
        for (int i = 0; i < 5; i++) {
            boolean done = board.done[i];
            boolean come = board.on && board.come[i];
            boolean lit = done || come;
            int mark = WidgetInk.pick(context, theme, lit ? R.color.widget_text_accent : R.color.widget_text_secondary, lit ? R.color.widget_l_text_accent : R.color.widget_l_text_secondary);
            if (done) count++;
            views.setTextViewText(NAME[i], NAMES[i]);
            views.setTextColor(NAME[i], ink);
            views.setTextColor(TIME[i], soft);
            views.setTextViewText(TIME[i], clock(board.times[i]));
            views.setViewVisibility(TIME[i], times ? View.VISIBLE : View.GONE);
            views.setImageViewResource(MARK[i], done ? R.drawable.ic_log_done : R.drawable.ic_log_open);
            views.setInt(MARK[i], "setColorFilter", mark);
            views.setInt(MARK[i], "setImageAlpha", lit ? 255 : 110);
            views.setContentDescription(CELL[i], NAMES[i] + (done ? "، سُجّلت. المس للتراجع" : come ? "، المس لتسجيلها" : "، لم يحن وقتها"));
            views.setOnClickPendingIntent(CELL[i], lit ? touch(context, appWidgetId, i, board.day, !done) : openApp(context, appWidgetId * 31 + i, "/prayer-times"));
        }
        views.setViewVisibility(R.id.pl_head, head ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.pl_sub, !board.on ? "افتح أثر مرة ليبدأ" : ar(count) + " من ٥");
        views.setOnClickPendingIntent(R.id.pl_head, openApp(context, appWidgetId * 31 + 7, "/prayer-times"));
        views.setTextColor(R.id.pl_title, gold);
        views.setTextColor(R.id.pl_sub, soft);
        manager.updateAppWidget(appWidgetId, views);
    }

    /** «٤:١٥» out of "16:15". */
    static String clock(String hhmm) {
        int at = PrayerLog.minutes(hhmm);
        if (at < 0) return "";
        int hour = at / 60 % 12 == 0 ? 12 : at / 60 % 12;
        return ar(hour) + ":" + (at % 60 < 10 ? "٠" : "") + ar(at % 60);
    }

    private static String ar(int n) {
        StringBuilder out = new StringBuilder();
        for (char c : Integer.toString(n).toCharArray()) out.append((char) ('٠' + (c - '0')));
        return out.toString();
    }
}
