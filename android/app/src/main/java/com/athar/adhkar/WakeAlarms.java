package com.athar.adhkar;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.content.ContextCompat;
import java.util.Calendar;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * «صحّني» (src/lib/wakeAlarm.ts): the reminders the person asked to be woken
 * by, and no others. They ring like the phone's own alarm, through silent mode,
 * until they are stopped (AdhanAlarmService, AdhanAlarmActivity).
 *
 * The app hands over the whole list each time. One system alarm clock is set
 * for the next of them, and when it rings, the next is set; so it is after a
 * restart, a change of the clock and an update of the app (AdhanAlarmReceiver).
 *
 *   { title, clock: "04:30", days?: [0..6] }        every day, or on days of the week (Sunday is 0)
 *   { title, clock: "04:30", date: "2026-12-24" }   once
 *   { title, at: [ms, …], zone: "Africa/Cairo" }    by a prayer: moments worked out where the phone was
 */
final class WakeAlarms {
    static final String ACTION_RING = "com.athar.adhkar.WAKE_RING";
    static final String EXTRA_WAKE = "wake";
    static final int SNOOZE_MINUTES = 5;
    private static final String PREFS = "athar_wakes_v1";
    private static final String KEY_WAKES = "wakes";
    private static final String KEY_AGAIN = "again";
    private static final int REQUEST_CODE = 7320;

    private WakeAlarms() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The whole list, in place of the one before it. */
    static void save(Context context, JSONArray wakes) {
        SharedPreferences.Editor edit = prefs(context).edit().putString(KEY_WAKES, wakes.toString());
        // What was put off belongs to a reminder that is no longer there.
        if (wakes.length() == 0) edit.remove(KEY_AGAIN);
        edit.apply();
        sync(context);
    }

    /** Puts what is ringing off for a few minutes. */
    static void snooze(Context context, String title) {
        try {
            JSONObject again = new JSONObject().put("title", title).put("at", System.currentTimeMillis() + SNOOZE_MINUTES * 60_000L);
            prefs(context).edit().putString(KEY_AGAIN, again.toString()).apply();
        } catch (JSONException e) {
            return;
        }
        sync(context);
    }

    /** The next moment at this hour, today or on the days asked for (null: every day); -1 when there is none. */
    static long nextClock(int hour, int minute, boolean[] days, long now, TimeZone zone) {
        for (int ahead = 0; ahead <= 7; ahead++) {
            Calendar at = Calendar.getInstance(zone);
            at.setTimeInMillis(now);
            at.add(Calendar.DAY_OF_MONTH, ahead);
            set(at, hour, minute);
            if (days != null && !days[at.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY]) continue;
            if (at.getTimeInMillis() > now) return at.getTimeInMillis();
        }
        return -1;
    }

    /** That hour on that day, wherever the phone is by then; -1 once it has passed. */
    static long onDate(String dateISO, int hour, int minute, long now, TimeZone zone) {
        if (!dateISO.matches("\\d{4}-\\d{2}-\\d{2}")) return -1;
        Calendar at = Calendar.getInstance(zone);
        at.clear();
        at.set(Integer.parseInt(dateISO.substring(0, 4)), Integer.parseInt(dateISO.substring(5, 7)) - 1, Integer.parseInt(dateISO.substring(8)));
        set(at, hour, minute);
        return at.getTimeInMillis() > now ? at.getTimeInMillis() : -1;
    }

    private static void set(Calendar at, int hour, int minute) {
        at.set(Calendar.HOUR_OF_DAY, hour);
        at.set(Calendar.MINUTE, minute);
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
    }

    private static long nextOf(JSONObject wake, long now, TimeZone zone) {
        JSONArray moments = wake.optJSONArray("at");
        if (moments != null) {
            // In another time zone these are another city's: none until the app works them out again.
            String where = wake.optString("zone", "");
            if (!where.isEmpty() && !where.equals(zone.getID())) return -1;
            long best = -1;
            for (int i = 0; i < moments.length(); i++) {
                long at = moments.optLong(i, -1);
                if (at > now && (best < 0 || at < best)) best = at;
            }
            return best;
        }
        String clock = wake.optString("clock", "");
        if (!clock.matches("([01]\\d|2[0-3]):[0-5]\\d")) return -1;
        int hour = Integer.parseInt(clock.substring(0, 2));
        int minute = Integer.parseInt(clock.substring(3));
        String date = wake.optString("date", "");
        if (!date.isEmpty()) return onDate(date, hour, minute, now, zone);
        JSONArray chosen = wake.optJSONArray("days");
        boolean[] days = null;
        if (chosen != null && chosen.length() > 0) {
            days = new boolean[7];
            for (int i = 0; i < chosen.length(); i++) {
                int day = chosen.optInt(i, -1);
                if (day >= 0 && day < 7) days[day] = true;
            }
        }
        return nextClock(hour, minute, days, now, zone);
    }

    private static JSONArray load(Context context) {
        JSONArray list;
        try {
            list = new JSONArray(prefs(context).getString(KEY_WAKES, "[]"));
        } catch (JSONException e) {
            list = new JSONArray();
        }
        String again = prefs(context).getString(KEY_AGAIN, null);
        if (again != null) {
            try {
                JSONObject put = new JSONObject(again);
                list.put(new JSONObject().put("title", put.getString("title")).put("at", new JSONArray().put(put.getLong("at"))));
            } catch (JSONException ignored) {
                // Nothing was put off.
            }
        }
        return list;
    }

    /** Sets the alarm clock for the next of them, or clears it when there is none. */
    static synchronized void sync(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        long now = System.currentTimeMillis();
        long best = -1;
        String title = "";
        JSONArray list = load(context);
        for (int i = 0; i < list.length(); i++) {
            JSONObject wake = list.optJSONObject(i);
            if (wake == null) continue;
            long at = nextOf(wake, now, TimeZone.getDefault());
            if (at < 0) continue;
            String name = wake.optString("title", "");
            // Two for the same minute ring once, and both are named.
            if (at == best && !name.isEmpty() && !title.contains(name)) title = title.isEmpty() ? name : title + "، " + name;
            if (best < 0 || at < best) {
                best = at;
                title = name;
            }
        }
        if (best < 0) {
            alarms.cancel(ringIntent(context, ""));
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarms.canScheduleExactAlarms()) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, ringIntent(context, title));
            return;
        }
        Intent open = new Intent(context, AtharActivity.class).putExtra(AtharWidgetProvider.EXTRA_ROUTE, "/reminders");
        PendingIntent show = PendingIntent.getActivity(context, REQUEST_CODE, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(best, show), ringIntent(context, title));
    }

    private static PendingIntent ringIntent(Context context, String title) {
        Intent intent = new Intent(context, AdhanAlarmReceiver.class).setAction(ACTION_RING).putExtra(AdhanAlarm.EXTRA_TITLE, title);
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Rings now. An alarm clock may start a foreground service from the background. */
    static void ring(Context context, String title) {
        Intent ring = new Intent(context, AdhanAlarmService.class)
            .setAction(AdhanAlarmService.ACTION_START)
            .putExtra(AdhanAlarm.EXTRA_TITLE, title)
            .putExtra(EXTRA_WAKE, true);
        try {
            ContextCompat.startForegroundService(context, ring);
        } catch (RuntimeException e) {
            // Android refused (no exact-alarm permission): nothing can ring now.
        }
    }
}
