package com.athar.adhkar.wear;

import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.WearableListenerService;

/** New prayer times from the phone, received even when the watch app is closed. */
public class PhoneDataService extends WearableListenerService {
    @Override
    public void onDataChanged(DataEventBuffer events) {
        for (DataEvent event : events) {
            if (event.getType() != DataEvent.TYPE_CHANGED) continue;
            String path = event.getDataItem().getUri().getPath();
            boolean log = PrayerLog.LOG_PATH.equals(path);
            if (!log && !TasbeehActivity.PRAYER_PATH.equals(path)) continue;
            String json = DataMapItem.fromDataItem(event.getDataItem()).getDataMap().getString("json");
            if (json == null) continue;
            if (log) PrayerLog.save(this, json);
            else PrayerStore.save(this, json);
        }
    }
}
