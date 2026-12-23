package com.athar.adhkar;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.widget.RemoteViews;

import org.json.JSONObject;

/**
 * Daily Adhkar Progress Widget (4×2) — premium redesign.
 *
 * Live data from noor_widget_adhkar_v1 rendered as Canvas gradient bars:
 * sunrise gold for الصباح, dusk indigo for المساء, with soft glow.
 */
public class NoorAdhkarWidgetProvider extends AtharWidgetProvider {

    private static final String WIDGET_KEY = "noor_widget_adhkar_v1";

    @Override
    protected AtharWidgetSpec getSpec() {
        return new AtharWidgetSpec(
            R.layout.widget_adhkar_progress,
            "أذكاري اليوم",
            new String[] { "افتح التطبيق لمزامنة التقدم" },
            "افتح الأذكار",
            "/c/morning"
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
        RemoteViews views = new RemoteViews(
            context.getPackageName(), R.layout.widget_adhkar_progress);

        views.setTextViewText(R.id.adhkar_date, dateLine());

        float morningP = 0f;
        float eveningP = 0f;
        try {
            String json = WidgetData.readJson(context, WIDGET_KEY);
            if (json != null) {
                JSONObject payload  = new JSONObject(json);
                JSONObject morning  = payload.optJSONObject("morning");
                JSONObject evening  = payload.optJSONObject("evening");

                int morningDone  = morning  != null ? morning.optInt("done", 0)   : 0;
                int morningTotal = morning  != null ? morning.optInt("total", 31) : 31;
                int eveningDone  = evening  != null ? evening.optInt("done", 0)   : 0;
                int eveningTotal = evening  != null ? evening.optInt("total", 30) : 30;

                views.setTextViewText(R.id.adhkar_morning_count, morningDone + "/" + morningTotal);
                views.setTextViewText(R.id.adhkar_evening_count, eveningDone + "/" + eveningTotal);
                morningP = morningTotal > 0 ? morningDone / (float) morningTotal : 0f;
                eveningP = eveningTotal > 0 ? eveningDone / (float) eveningTotal : 0f;
            } else {
                views.setTextViewText(R.id.adhkar_morning_count, "افتح التطبيق");
                views.setTextViewText(R.id.adhkar_evening_count, "--");
            }
        } catch (Exception e) {
            views.setTextViewText(R.id.adhkar_morning_count, "--");
            views.setTextViewText(R.id.adhkar_evening_count, "--");
        }

        views.setImageViewBitmap(R.id.adhkar_morning_bar, WidgetCanvas.barGold(context, 300, 9, morningP));
        views.setImageViewBitmap(R.id.adhkar_evening_bar, WidgetCanvas.barDusk(context, 300, 9, eveningP));

        // Living sky: no prayer-schedule data here, so the mood is derived
        // purely from wall-clock time instead of the actual next prayer.
        int theme = WidgetCanvas.widgetTheme(context, appWidgetId);
        boolean widgetDark = WidgetCanvas.isThemeDark(theme);
        int[] sz = WidgetCanvas.sizeDp(context, manager, appWidgetId, 250, 110);
        WidgetCanvas.ClockSky sky = WidgetCanvas.clockPhase();
        views.setImageViewBitmap(R.id.adhkar_sky,
            WidgetCanvas.sky(context, sz[0], sz[1], sky.fromPhase, sky.toPhase, sky.blend,
                WidgetCanvas.outerCornerRadiusDp(context), theme));
        // Stars in every phase: both dark themes are near-black at every
        // hour now, so gating stars to night left daytime widgets as a flat
        // color with no stars at all (owner-reported). Light theme only opts out.
        WidgetStars.apply(context, views, R.id.adhkar_stars_flipper,
            new int[]{ R.id.adhkar_stars, R.id.adhkar_stars_2, R.id.adhkar_stars_3 },
            widgetDark, sz[0], sz[1], System.currentTimeMillis() / 60000);

        // The adhkar of the moment of the tap: morning until Asr, evening after
        // (WidgetRoutes). Each half of the widget also opens its own adhkar.
        PendingIntent nowPi = openApp(context, appWidgetId * 20, WidgetRoutes.ADHKAR_NOW);
        views.setOnClickPendingIntent(R.id.adhkar_root, nowPi);
        views.setOnClickPendingIntent(R.id.adhkar_open_btn, nowPi);
        PendingIntent morningPi = openApp(context, appWidgetId * 20 + 1, "/c/morning");
        PendingIntent eveningPi = openApp(context, appWidgetId * 20 + 2, "/c/evening");
        views.setOnClickPendingIntent(R.id.adhkar_morning_count, morningPi);
        views.setOnClickPendingIntent(R.id.adhkar_morning_bar, morningPi);
        views.setOnClickPendingIntent(R.id.adhkar_evening_count, eveningPi);
        views.setOnClickPendingIntent(R.id.adhkar_evening_bar, eveningPi);

        // The text's ink for the chosen theme, set in every one of them (see WidgetInk).
        WidgetInk.apply(context, views, theme,
            new int[]{ R.id.adhkar_title },
            new int[]{ R.id.adhkar_date },
            new int[]{ R.id.adhkar_morning_label, R.id.adhkar_morning_count });
        WidgetInk.applyAccents(context, views, theme,
            null, new int[]{ R.id.adhkar_evening_label, R.id.adhkar_evening_count });

        manager.updateAppWidget(appWidgetId, views);
    }
}
