package com.athar.adhkar;

import android.content.Context;
import java.util.Calendar;
import java.util.Date;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Prayers recorded without opening Athar: from the «صلواتي اليوم» widget and
 * from the watch (WearTasbeehService).
 *
 * A press joins the queue of «صلّيتُ» (NotificationActionReceiver), which the app
 * applies the moment it is open, or when it next opens. What is shown is the
 * app's own record of the last two days (src/lib/outsidePrayers.ts) with the
 * presses still in the queue laid over it, so the two can't disagree. Pressing
 * again takes it back in the same way.
 *
 *   { "on": true, "owner": "local", "days": { "2026-12-23": ["Fajr", "Dhuhr"] } }
 */
final class PrayerLog {
    static final String KEY = "noor_widget_prayer_log_v1";
    static final String[] PRAYERS = { "Fajr", "Dhuhr", "Asr", "Maghrib", "Isha" };
    static final String ACTION = "prayer_set";
    private static final String TIMES = "noor_widget_prayer_v2";

    /** The five prayers of one day, as they stand now. */
    static final class Board {
        /** False until the app has written its record: nothing can be recorded for nobody. */
        boolean on;
        String day = "";
        final String[] times = { "", "", "", "", "" };
        final boolean[] done = new boolean[5];
        final boolean[] come = new boolean[5];
    }

    private PrayerLog() {}

    private static JSONObject read(Context context, String key) {
        try {
            String json = WidgetData.readJson(context, key);
            return json == null ? null : new JSONObject(json);
        } catch (JSONException e) {
            return null;
        }
    }

    static Board board(Context context, Date now) {
        Board board = new Board();
        JSONObject log = read(context, KEY);
        JSONObject times = read(context, TIMES);
        JSONArray prayers = times == null ? null : times.optJSONArray("prayers");
        for (int i = 0; prayers != null && i < prayers.length(); i++) {
            JSONObject prayer = prayers.optJSONObject(i);
            int at = prayer == null ? -1 : indexOf(prayer.optString("name"));
            if (at >= 0) board.times[at] = prayer.optString("time", "");
        }
        // The day of the prayers goes from Fajr to Fajr: after midnight, the Isha is still yesterday's.
        board.day = WidgetDayFreshness.currentIbadahDayKey(now, board.times[0]);
        for (int i = 0; i < 5; i++) board.come[i] = hasCome(board.times[0], board.times[i], now);
        if (log == null || !log.optBoolean("on", false)) return board;
        board.on = true;
        JSONObject days = log.optJSONObject("days");
        JSONArray done = days == null ? null : days.optJSONArray(board.day);
        for (int i = 0; done != null && i < done.length(); i++) {
            int at = indexOf(done.optString(i));
            if (at >= 0) board.done[at] = true;
        }
        layPresses(context, board, log.optString("owner", "local"));
        return board;
    }

    /** The presses the app has not heard of yet, the last one of each prayer winning. */
    private static void layPresses(Context context, Board board, String owner) {
        String raw = context.getSharedPreferences(NotificationActionReceiver.PREFS, Context.MODE_PRIVATE)
            .getString(NotificationActionReceiver.KEY_QUEUE, "[]");
        try {
            JSONArray queue = new JSONArray(raw);
            for (int i = 0; i < queue.length(); i++) {
                JSONObject item = queue.optJSONObject(i);
                JSONObject extra = item == null || !ACTION.equals(item.optString("actionId")) ? null : item.optJSONObject("extra");
                int at = extra == null ? -1 : indexOf(extra.optString("prayerName"));
                if (at >= 0 && board.day.equals(extra.optString("dateISO")) && owner.equals(extra.optString("accountOwner"))) {
                    board.done[at] = extra.optBoolean("done");
                }
            }
        } catch (JSONException ignored) {
            // The app's own record alone.
        }
    }

    /** The day as it stands, for the watch. */
    static String forWatch(Context context) {
        Board board = board(context, new Date());
        JSONArray done = new JSONArray();
        for (int i = 0; i < 5; i++) if (board.done[i]) done.put(PRAYERS[i]);
        try {
            return new JSONObject().put("on", board.on).put("day", board.day).put("done", done).toString();
        } catch (JSONException e) {
            return "{}";
        }
    }

    static int indexOf(String prayer) {
        for (int i = 0; i < PRAYERS.length; i++) if (PRAYERS[i].equals(prayer)) return i;
        return -1;
    }

    /** Whether a prayer's time has come in the day that began at this Fajr. Between midnight and Fajr, all of them have. */
    static boolean hasCome(String fajr, String time, Date now) {
        int at = minutes(time);
        int dawn = minutes(fajr);
        if (at < 0) return false;
        Calendar clock = Calendar.getInstance();
        clock.setTime(now);
        int minute = clock.get(Calendar.HOUR_OF_DAY) * 60 + clock.get(Calendar.MINUTE);
        // An Isha after midnight belongs to the end of the day.
        if (dawn >= 0 && at < dawn) at += 1440;
        if (dawn >= 0 && minute < dawn) minute += 1440;
        return minute >= at;
    }

    static int minutes(String hhmm) {
        if (hhmm == null || !hhmm.trim().matches("([01]?\\d|2[0-3]):[0-5]\\d.*")) return -1;
        String[] parts = hhmm.trim().split(":");
        return Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1].substring(0, 2));
    }

    /** Records a prayer, or takes it back. False when there is nothing to do: its time has not come, or it stands so already. */
    static synchronized boolean set(Context context, String day, String prayer, boolean done, String from) {
        int at = indexOf(prayer);
        Board board = board(context, new Date());
        if (at < 0 || !board.on || !board.day.equals(day) || !board.come[at] || board.done[at] == done) return false;
        JSONObject log = read(context, KEY);
        if (log == null) return false;
        try {
            long now = System.currentTimeMillis();
            NotificationActionReceiver.append(context, new JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("actionId", ACTION)
                .put("at", now)
                .put("extra", new JSONObject().put("prayerName", prayer).put("dateISO", day).put("done", done)
                    .put("from", from).put("at", now).put("accountOwner", log.optString("owner", "local"))));
        } catch (Exception e) {
            return false;
        }
        NotificationActionReceiver.Listener app = NotificationActionReceiver.listener;
        if (app != null) app.queued();
        return true;
    }
}
