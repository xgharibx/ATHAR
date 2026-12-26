package com.athar.adhkar;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;

/**
 * «حفظك اليوم» (4×2): the day's wird of «الحفظ والتسميع», how long it is and where it
 * begins, with the hadith cards due today beside it, how much of the mushaf is held, and a bar.
 *
 * The app writes noor_widget_q2_hifz_v1 (src/hifz2/native.ts), its words included: what to say
 * until the next day begins, and what from then on. So it is right on days the app is not opened.
 */
public class NoorQ2HifzWidgetProvider extends AtharWidgetProvider {

    private static final String WIDGET_KEY = "noor_widget_q2_hifz_v1";
    private static final int TOTAL_PAGES = 604;

    @Override
    protected AtharWidgetSpec getSpec() {
        return new AtharWidgetSpec(
            R.layout.widget_q2_hifz,
            "حفظك اليوم",
            new String[] { "اتلُ، وأثر يسمعك كلمةً كلمة" },
            "افتح",
            "/quran/hifz"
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

    private static String todayKey() {
        Calendar now = Calendar.getInstance();
        return String.format(Locale.US, "%04d-%02d-%02d",
            now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1, now.get(Calendar.DAY_OF_MONTH));
    }

    private void updateLive(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_q2_hifz);

        float progress = 0f;
        String big = "اتلُ";
        String line = "وأثر يسمعك كلمةً كلمة";
        String held = "";
        String share = "";
        String cards = "";
        try {
            String json = WidgetData.readJson(context, WIDGET_KEY);
            JSONObject payload = json != null ? new JSONObject(json) : null;
            if (payload != null) {
                JSONObject face = payload.optJSONObject(System.currentTimeMillis() < payload.optLong("until", 0) ? "today" : "later");
                if (face != null) {
                    big = face.optString("big", big);
                    line = face.optString("line", line);
                }
                // Before the app's first run after an update: what the section before this one wrote.
                int pages = Math.max(0, Math.min(TOTAL_PAGES, payload.optInt("pages", payload.optInt("memorised", 0))));
                if (pages > 0) {
                    progress = pages / (float) TOTAL_PAGES;
                    held = arabicDigits(pages) + (pages >= 3 && pages <= 10 ? " صفحات في حفظك" : " صفحة في حفظك");
                    share = arabicDigits(Math.max(1, Math.round(progress * 100))) + "٪ من المصحف";
                }
                // The hadith side of «مراجعة اليوم»: cards due by today (yyyy-MM-dd).
                int due = 0;
                String today = todayKey();
                JSONArray hadithDues = payload.optJSONArray("hadithDues");
                for (int i = 0; hadithDues != null && i < hadithDues.length(); i++) {
                    if (hadithDues.optString(i, "9999").compareTo(today) <= 0) due++;
                }
                if (due > 0) cards = due == 1 ? "وبطاقة حديث" : due == 2 ? "وبطاقتا حديث" : "و" + arabicDigits(due) + (due % 100 >= 3 && due % 100 <= 10 ? " بطاقات حديث" : " بطاقة حديث");
            }
        } catch (Exception ignored) {
            // What is known already is shown.
        }
        views.setTextViewText(R.id.q2hifz_ayahs_read, big);
        views.setTextViewText(R.id.q2hifz_goal_label, line);
        views.setTextViewText(R.id.q2hifz_surah_name, held);
        views.setTextViewText(R.id.q2hifz_ayah_ref, cards);
        views.setTextViewText(R.id.q2hifz_progress_label, share);

        views.setViewVisibility(R.id.q2hifz_bar, progress > 0 ? View.VISIBLE : View.INVISIBLE);
        views.setImageViewBitmap(R.id.q2hifz_bar, WidgetCanvas.barEmerald(context, 300, 10, progress));

        int theme = WidgetCanvas.widgetTheme(context, appWidgetId);
        boolean widgetDark = WidgetCanvas.isThemeDark(theme);
        int[] sz = WidgetCanvas.sizeDp(context, manager, appWidgetId, 250, 150);
        // On a low one there is room for the day's portion alone.
        views.setViewVisibility(R.id.q2hifz_foot, sz[1] >= 172 ? View.VISIBLE : View.GONE);
        WidgetCanvas.ClockSky sky = WidgetCanvas.clockPhase();
        views.setImageViewBitmap(R.id.q2hifz_sky,
            WidgetCanvas.sky(context, sz[0], sz[1], sky.fromPhase, sky.toPhase, sky.blend,
                WidgetCanvas.outerCornerRadiusDp(context), theme));
        WidgetStars.apply(context, views, R.id.q2hifz_stars_flipper,
            new int[]{ R.id.q2hifz_stars, R.id.q2hifz_stars_2, R.id.q2hifz_stars_3 },
            widgetDark, sz[0], sz[1], System.currentTimeMillis() / 60000);

        views.setOnClickPendingIntent(R.id.q2hifz_root, openApp(context, appWidgetId * 29, "/quran/hifz"));

        WidgetInk.apply(context, views, theme,
            new int[]{ R.id.q2hifz_ayahs_read },
            new int[]{ R.id.q2hifz_goal_label, R.id.q2hifz_ayah_ref, R.id.q2hifz_surah_name, R.id.q2hifz_progress_label },
            new int[]{ R.id.q2hifz_title });

        manager.updateAppWidget(appWidgetId, views);
    }

    /** Arabic-Indic digits, as everywhere in the app. */
    private static String arabicDigits(int n) {
        String s = Integer.toString(n);
        StringBuilder out = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            out.append(c >= '0' && c <= '9' ? (char) ('٠' + (c - '0')) : c);
        }
        return out.toString();
    }
}
