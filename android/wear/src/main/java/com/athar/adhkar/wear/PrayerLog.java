package com.athar.adhkar.wear;

import android.content.Context;
import android.content.SharedPreferences;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.Wearable;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Which of the day's prayers are recorded, as the phone last said (WearSync
 * there), with the presses made here laid over it. Until the phone says so, the
 * watch only shows the times. A touch records a prayer whose time has come, and
 * a second touch takes it back; with the phone out of reach, the press waits.
 */
final class PrayerLog {
    static final String LOG_PATH = "/athar/log";
    static final String PRAYED_PATH = "/athar/prayed";
    private static final String KEY_LOG = "log";
    private static final String KEY_WAITING = "log_waiting";

    private PrayerLog() {}

    private static JSONObject log(Context context) {
        try {
            return new JSONObject(PrayerStore.prefs(context).getString(KEY_LOG, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static JSONArray waiting(Context context) {
        try {
            return new JSONArray(PrayerStore.prefs(context).getString(KEY_WAITING, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Whether prayers can be recorded from this watch. */
    static boolean on(Context context) {
        return log(context).optBoolean("on", false);
    }

    static void save(Context context, String json) {
        PrayerStore.prefs(context).edit().putString(KEY_LOG, json).apply();
    }

    /** The day of the prayers, from Fajr to Fajr: after midnight, the Isha is still yesterday's. */
    static String day(List<NextPrayer.Slot> slots, Calendar now) {
        Calendar day = (Calendar) now.clone();
        if (!slots.isEmpty() && NextPrayer.nowMinutes(now) < slots.get(0).minutes) day.add(Calendar.DAY_OF_MONTH, -1);
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(day.getTime());
    }

    /** Whether its time has come in that day. Between midnight and Fajr, all of them have. */
    static boolean hasCome(List<NextPrayer.Slot> slots, NextPrayer.Slot slot, Calendar now) {
        int minute = NextPrayer.nowMinutes(now);
        return minute >= slot.minutes || minute < slots.get(0).minutes;
    }

    static boolean done(Context context, String day, String prayer) {
        JSONObject log = log(context);
        boolean done = false;
        JSONArray list = day.equals(log.optString("day")) ? log.optJSONArray("done") : null;
        for (int i = 0; list != null && i < list.length(); i++) if (prayer.equals(list.optString(i))) done = true;
        JSONArray waiting = waiting(context);
        for (int i = 0; i < waiting.length(); i++) {
            JSONObject press = waiting.optJSONObject(i);
            if (press != null && day.equals(press.optString("day")) && prayer.equals(press.optString("prayer"))) done = press.optBoolean("done");
        }
        return done;
    }

    static void press(Context context, String day, String prayer, boolean done) {
        try {
            JSONArray kept = new JSONArray();
            JSONArray waiting = waiting(context);
            for (int i = 0; i < waiting.length(); i++) {
                JSONObject press = waiting.optJSONObject(i);
                // The last touch of a prayer is the one that counts.
                if (press != null && !(day.equals(press.optString("day")) && prayer.equals(press.optString("prayer")))) kept.put(press);
            }
            kept.put(new JSONObject().put("day", day).put("prayer", prayer).put("done", done));
            PrayerStore.prefs(context).edit().putString(KEY_WAITING, kept.toString()).apply();
        } catch (JSONException e) {
            return;
        }
        flush(context);
    }

    /** Hands the phone what waits. Each leaves the list once the phone has it, and its answer (LOG_PATH) shows how the day stands. */
    static void flush(Context context) {
        Context app = context.getApplicationContext();
        List<JSONObject> presses = new ArrayList<>();
        JSONArray waiting = waiting(app);
        for (int i = 0; i < waiting.length(); i++) if (waiting.optJSONObject(i) != null) presses.add(waiting.optJSONObject(i));
        if (presses.isEmpty()) return;
        try {
            Wearable.getNodeClient(app).getConnectedNodes().addOnSuccessListener(nodes -> {
                for (Node node : nodes) {
                    for (JSONObject press : presses) {
                        Wearable.getMessageClient(app).sendMessage(node.getId(), PRAYED_PATH, press.toString().getBytes(StandardCharsets.UTF_8))
                            .addOnSuccessListener(id -> sent(app, press));
                    }
                }
            });
        } catch (RuntimeException ignored) {
            // No phone link on this watch: it waits for the next time.
        }
    }

    private static synchronized void sent(Context context, JSONObject press) {
        JSONArray left = new JSONArray();
        JSONArray waiting = waiting(context);
        for (int i = 0; i < waiting.length(); i++) {
            JSONObject other = waiting.optJSONObject(i);
            if (other != null && !other.toString().equals(press.toString())) left.put(other);
        }
        SharedPreferences.Editor edit = PrayerStore.prefs(context).edit().putString(KEY_WAITING, left.toString());
        // Until the phone answers, the watch keeps what it was told.
        try {
            JSONObject log = log(context);
            String day = press.optString("day");
            String prayer = press.optString("prayer");
            JSONArray before = day.equals(log.optString("day")) ? log.optJSONArray("done") : null;
            JSONArray after = new JSONArray();
            for (int i = 0; before != null && i < before.length(); i++) if (!prayer.equals(before.optString(i))) after.put(before.optString(i));
            if (press.optBoolean("done")) after.put(prayer);
            edit.putString(KEY_LOG, log.put("day", day).put("done", after).toString());
        } catch (JSONException ignored) {
            // The phone's answer will say.
        }
        edit.apply();
    }
}
