package com.athar.adhkar;

import android.content.Context;

import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.PutDataRequest;
import com.google.android.gms.wearable.Wearable;

/**
 * Hands the prayer times to Athar on a Wear OS watch (the wear module), where
 * the next prayer shows above the tasbeeh. Phones without Google Play
 * services (Huawei) have no watch link; nothing happens there.
 */
final class WearSync {
    static final String PRAYER_PATH = "/athar/prayer";
    static final String TASBEEH_PATH = "/athar/tasbeeh";
    /** A prayer recorded on the watch, or taken back there: { day, prayer, done }. */
    static final String PRAYED_PATH = "/athar/prayed";
    private static final String LOG_PATH = "/athar/log";
    private static final String PRAYER_KEY = "noor_widget_prayer_v2";

    private WearSync() {}

    /** Which prayers are recorded, for the watch to show and to change. Sent once the app has written its record: until then the watch only shows the times. */
    static void sendLog(Context context) {
        try {
            if (WidgetData.readJson(context, PrayerLog.KEY) == null) return;
            PutDataMapRequest request = PutDataMapRequest.create(LOG_PATH);
            request.getDataMap().putString("json", PrayerLog.forWatch(context));
            // Without this, an answer that changes nothing would not reach the watch.
            request.getDataMap().putLong("at", System.currentTimeMillis());
            Wearable.getDataClient(context).putDataItem(request.asPutDataRequest().setUrgent());
        } catch (RuntimeException ignored) {
            // No Google Play services, or no watch.
        }
    }

    static void sendPrayer(Context context) {
        sendLog(context);
        try {
            String json = WidgetData.readJson(context, PRAYER_KEY);
            if (json == null) return;
            PutDataMapRequest request = PutDataMapRequest.create(PRAYER_PATH);
            request.getDataMap().putString("json", json);
            PutDataRequest data = request.asPutDataRequest().setUrgent();
            Wearable.getDataClient(context).putDataItem(data);
        } catch (RuntimeException ignored) {
            // No Google Play services, or no watch.
        }
    }
}
