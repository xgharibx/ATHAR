package com.athar.adhkar.wear;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.ComplicationType;
import androidx.wear.watchface.complications.data.LongTextComplicationData;
import androidx.wear.watchface.complications.data.PlainComplicationText;
import androidx.wear.watchface.complications.data.ShortTextComplicationData;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService;
import androidx.wear.watchface.complications.datasource.ComplicationRequest;

/**
 * The next prayer on the watch face: short («العصر ٣:١٥») or long
 * («العصر · ٣:١٥»). The watch asks again every ten minutes (manifest), so it
 * moves on after each adhan. A tap opens the prayer screen.
 */
public class PrayerComplicationService extends ComplicationDataSourceService {

    private static PlainComplicationText plain(String text) {
        return new PlainComplicationText.Builder(text).build();
    }

    @Nullable
    private static PendingIntent open(@Nullable Context context) {
        if (context == null) return null;
        return PendingIntent.getActivity(context, 0, new Intent(context, PrayerActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Nullable
    private static ComplicationData build(@Nullable Context context, ComplicationType type, @Nullable String[] next) {
        String name = next == null ? "أثر" : next[0];
        String time = next == null ? "--" : next[1];
        if (type == ComplicationType.SHORT_TEXT) {
            return new ShortTextComplicationData.Builder(plain(time), plain("الصلاة القادمة " + name))
                .setTitle(plain(name))
                .setTapAction(open(context))
                .build();
        }
        if (type == ComplicationType.LONG_TEXT) {
            return new LongTextComplicationData.Builder(plain(name + " · " + time), plain("الصلاة القادمة " + name))
                .setTitle(plain("الصلاة القادمة"))
                .setTapAction(open(context))
                .build();
        }
        return null;
    }

    @Override
    public void onComplicationRequest(@NonNull ComplicationRequest request, @NonNull ComplicationRequestListener listener) {
        try {
            listener.onComplicationData(build(this, request.getComplicationType(), NextPrayer.find(PrayerStore.load(this))));
        } catch (Exception ignored) {
            // The watch asks again later.
        }
    }

    @Nullable
    @Override
    public ComplicationData getPreviewData(@NonNull ComplicationType type) {
        return build(null, type, new String[] {"العصر", "٣:١٥"});
    }
}
