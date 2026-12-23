package com.athar.adhkar;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * Daily Quran Wird Widget (4×2) — premium redesign.
 *
 * Hero ayah count + current surah, emerald Canvas progress bar with glow.
 * Tap continues reading exactly where the user left off (/quran).
 */
public class NoorWirdWidgetProvider extends AtharWidgetProvider {

    private static final String WIDGET_KEY = "noor_widget_wird_v1";

    @Override
    protected AtharWidgetSpec getSpec() {
        return new AtharWidgetSpec(
            R.layout.widget_wird,
            "ورد القرآن",
            new String[] { "افتح التطبيق لمزامنة الورد" },
            "متابعة القراءة",
            "/quran"
        );
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            try {
                updateLive(context, manager, id);
            } catch (Throwable t) {
                // Never surface "couldn't load widget"; skip this id safely.
            }
        }
    }

    private void updateLive(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_wird);

        views.setTextViewText(R.id.wird_date, dateLine());

        float progress = 0f;
        try {
            String json = WidgetData.readJson(context, WIDGET_KEY);
            if (json != null) {
                JSONObject payload  = new JSONObject(json);
                String day          = payload.optString("ibadahDay", payload.optString("day", ""));
                String currentDay   = WidgetDayFreshness.currentIbadahDayKey(
                    new java.util.Date(), payload.optString("fajrTime", ""));
                int ayahsRead       = WidgetDayFreshness.valueForDay(
                    day, currentDay, payload.optInt("ayahsRead", 0));
                int dailyGoal       = Math.max(1, payload.optInt("dailyGoal", 10));
                String currentSurah = payload.optString("currentSurah", "");
                int currentAyah     = payload.optInt("currentAyah", 1);

                progress = Math.min(1f, ayahsRead / (float) dailyGoal);
                int pct = Math.round(progress * 100);

                views.setTextViewText(R.id.wird_ayahs_read, ayahsRead + " آية");
                views.setTextViewText(R.id.wird_goal_label, "الهدف: " + dailyGoal + " آية");
                views.setTextViewText(R.id.wird_surah_name,
                    currentSurah.isEmpty() ? "ابدأ القراءة" : "سورة " + currentSurah + " · " + currentAyah);
                // One line, not two: the ayah reference used to take a row of its own
                // and, at the default 4x2 size, pushed the progress bar out of the box.
                views.setViewVisibility(R.id.wird_ayah_ref, android.view.View.GONE);
                views.setTextViewText(R.id.wird_progress_label,
                    pct >= 100 ? "اكتمل وردك اليوم ✓" : pct + "% من الهدف");
            } else {
                views.setTextViewText(R.id.wird_ayahs_read, "--");
                views.setTextViewText(R.id.wird_goal_label, "افتح التطبيق للمزامنة");
                views.setTextViewText(R.id.wird_surah_name, "ورد القرآن");
                views.setTextViewText(R.id.wird_ayah_ref, "");
                views.setTextViewText(R.id.wird_progress_label, "");
            }
        } catch (Exception e) {
            views.setTextViewText(R.id.wird_ayahs_read, "--");
            views.setTextViewText(R.id.wird_progress_label, "");
        }

        views.setImageViewBitmap(R.id.wird_bar, WidgetCanvas.barEmerald(context, 300, 10, progress));

        // Living sky: no prayer-schedule data here, so the mood is derived
        // purely from wall-clock time instead of the actual next prayer.
        int theme = WidgetCanvas.widgetTheme(context, appWidgetId);
        boolean widgetDark = WidgetCanvas.isThemeDark(theme);
        int[] sz = WidgetCanvas.sizeDp(context, manager, appWidgetId, 250, 110);
        WidgetCanvas.ClockSky sky = WidgetCanvas.clockPhase();
        views.setImageViewBitmap(R.id.wird_sky,
            WidgetCanvas.sky(context, sz[0], sz[1], sky.fromPhase, sky.toPhase, sky.blend,
                WidgetCanvas.outerCornerRadiusDp(context), theme));
        // Stars in every phase: both dark themes are near-black at every
        // hour now, so gating stars to night left daytime widgets as a flat
        // color with no stars at all (owner-reported). Light theme only opts out.
        WidgetStars.apply(context, views, R.id.wird_stars_flipper,
            new int[]{ R.id.wird_stars, R.id.wird_stars_2, R.id.wird_stars_3 },
            widgetDark, sz[0], sz[1], System.currentTimeMillis() / 60000);

        // Straight back to the Mushaf page last read.
        PendingIntent pi = openApp(context, appWidgetId * 21, "/quran/page");
        views.setOnClickPendingIntent(R.id.wird_root, pi);
        views.setOnClickPendingIntent(R.id.wird_open_btn, pi);

        // The text's ink for the chosen theme, set in every one of them (see WidgetInk).
        WidgetInk.apply(context, views, theme,
            new int[]{ R.id.wird_ayahs_read },
            new int[]{ R.id.wird_date, R.id.wird_goal_label, R.id.wird_ayah_ref, R.id.wird_progress_label },
            new int[]{ R.id.wird_title, R.id.wird_surah_name });

        manager.updateAppWidget(appWidgetId, views);
    }
}
