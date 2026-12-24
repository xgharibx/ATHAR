package com.athar.adhkar.wear;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

import androidx.wear.tiles.TileService;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester;

import com.google.android.gms.wearable.DataItem;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.Wearable;

/**
 * The prayer times the phone last sent, kept on the watch, so the tile and the
 * watch-face complication can show the next prayer without the app open.
 */
final class PrayerStore {
    private static final String PREFS = "athar_wear_prayer";
    private static final String KEY = "json";

    private PrayerStore() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String load(Context context) {
        return prefs(context).getString(KEY, null);
    }

    /** Save new times and redraw the tile and the complication. */
    static void save(Context context, String json) {
        if (json == null || json.equals(load(context))) return;
        prefs(context).edit().putString(KEY, json).apply();
        refresh(context);
    }

    /** Ask the watch's copy of the phone's data for the latest times (WearSync on the phone). */
    static void fetchFromPhone(Context context) {
        Context app = context.getApplicationContext();
        fetch(app, TasbeehActivity.PRAYER_PATH, json -> save(app, json));
        fetch(app, PrayerLog.LOG_PATH, json -> PrayerLog.save(app, json));
        PrayerLog.flush(app);
    }

    private interface Heard {
        void json(String json);
    }

    private static void fetch(Context app, String path, Heard heard) {
        try {
            Uri uri = new Uri.Builder().scheme("wear").path(path).build();
            Wearable.getDataClient(app).getDataItems(uri).addOnSuccessListener(items -> {
                for (DataItem item : items) {
                    String json = DataMapItem.fromDataItem(item).getDataMap().getString("json");
                    if (json != null) heard.json(json);
                }
                items.release();
            });
        } catch (RuntimeException ignored) {
            // No phone link on this watch.
        }
    }

    static void refresh(Context context) {
        try {
            TileService.getUpdater(context).requestUpdate(PrayerTileService.class);
            ComplicationDataSourceUpdateRequester
                .create(context, new ComponentName(context, PrayerComplicationService.class))
                .requestUpdateAll();
        } catch (RuntimeException ignored) {
            // Nothing on the watch face uses them yet.
        }
    }
}
