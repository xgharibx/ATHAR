package com.athar.adhkar.wear;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** The day's prayers and the next one, from the phone's prayer times (the widgets' payload). */
final class NextPrayer {
    private NextPrayer() {}

    /** One prayer of the day: its Arabic name and "HH:mm" time. */
    static final class Slot {
        /** "Fajr", "Dhuhr"…, as the phone keeps it. */
        final String name;
        final String nameAr;
        final String time;
        final int minutes;

        Slot(String name, String nameAr, String time, int minutes) {
            this.name = name;
            this.nameAr = nameAr;
            this.time = time;
            this.minutes = minutes;
        }
    }

    /** The prayers the phone sent, in time order; empty when there are none yet. */
    static List<Slot> slots(String json) {
        List<Slot> out = new ArrayList<>();
        if (json == null) return out;
        try {
            JSONArray prayers = new JSONObject(json).optJSONArray("prayers");
            for (int i = 0; prayers != null && i < prayers.length(); i++) {
                JSONObject prayer = prayers.getJSONObject(i);
                String time = prayer.optString("time", "");
                int minutes = minutes(time);
                if (minutes >= 0) out.add(new Slot(prayer.optString("name", ""), prayer.optString("nameAr", ""), time, minutes));
            }
        } catch (Exception e) {
            return new ArrayList<>();
        }
        Collections.sort(out, (a, b) -> Integer.compare(a.minutes, b.minutes));
        return out;
    }

    /** The next prayer's index today, or -1 after the last one (tomorrow's first comes next). */
    static int nextIndex(List<Slot> slots, int nowMinutes) {
        for (int i = 0; i < slots.size(); i++) {
            if (slots.get(i).minutes > nowMinutes) return i;
        }
        return -1;
    }

    static int nowMinutes(Calendar now) {
        return now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
    }

    /**
     * Milliseconds until the next prayer: today's, or tomorrow's first after the
     * last one. The phone sends one day at a time; until it sends the next, the
     * watch keeps the same times, which move by a minute or two a day.
     */
    static long millisUntil(List<Slot> slots, Calendar now) {
        if (slots.isEmpty()) return -1;
        int index = nextIndex(slots, nowMinutes(now));
        Slot slot = slots.get(index < 0 ? 0 : index);
        Calendar at = (Calendar) now.clone();
        if (index < 0) at.add(Calendar.DAY_OF_MONTH, 1);
        at.set(Calendar.HOUR_OF_DAY, slot.minutes / 60);
        at.set(Calendar.MINUTE, slot.minutes % 60);
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
        return Math.max(0, at.getTimeInMillis() - now.getTimeInMillis());
    }

    /** { name, "h:mm" } or null. */
    static String[] find(String json) {
        List<Slot> slots = slots(json);
        if (slots.isEmpty()) return null;
        int index = nextIndex(slots, nowMinutes(Calendar.getInstance()));
        Slot slot = slots.get(index < 0 ? 0 : index);
        return new String[] { slot.nameAr.isEmpty() ? "الفجر" : slot.nameAr, clock(slot.time) };
    }

    static int minutes(String hhmm) {
        try {
            String[] parts = hhmm.split(":");
            int hours = Integer.parseInt(parts[0].trim());
            int mins = Integer.parseInt(parts[1].trim().substring(0, 2));
            if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return -1;
            return hours * 60 + mins;
        } catch (RuntimeException e) {
            return -1;
        }
    }

    /** "15:05" → "٣:٠٥". */
    static String clock(String hhmm) {
        int total = minutes(hhmm);
        if (total < 0) return hhmm;
        int hour = total / 60 % 12 == 0 ? 12 : total / 60 % 12;
        return TasbeehActivity.arabicDigits(hour + ":" + String.format(Locale.US, "%02d", total % 60));
    }

    /** "15:05" → "٣:٠٥ م". */
    static String clockWithPeriod(String hhmm) {
        int total = minutes(hhmm);
        if (total < 0) return hhmm;
        return clock(hhmm) + (total < 12 * 60 ? " ص" : " م");
    }

    /** 8_045_000 ms → "٢:١٤:٠٥"; under an hour → "١٤:٠٥". */
    static String countdown(long millis) {
        long seconds = Math.max(0, millis / 1000);
        long hours = seconds / 3600;
        long mins = seconds / 60 % 60;
        long secs = seconds % 60;
        String latin = hours > 0
            ? String.format(Locale.US, "%d:%02d:%02d", hours, mins, secs)
            : String.format(Locale.US, "%d:%02d", mins, secs);
        return TasbeehActivity.arabicDigits(latin);
    }
}
