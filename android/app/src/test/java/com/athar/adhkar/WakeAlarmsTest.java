package com.athar.adhkar;

import org.junit.Test;

import static org.junit.Assert.assertEquals;

import java.util.Calendar;
import java.util.TimeZone;

/** When «صحّني» rings next: a wrong answer here is a missed suhoor. */
public class WakeAlarmsTest {
    private static final TimeZone CAIRO = TimeZone.getTimeZone("Africa/Cairo");

    private static long at(int year, int month, int day, int hour, int minute) {
        Calendar moment = Calendar.getInstance(CAIRO);
        moment.clear();
        moment.set(year, month - 1, day, hour, minute, 0);
        return moment.getTimeInMillis();
    }

    private static boolean[] on(int... chosen) {
        boolean[] days = new boolean[7];
        for (int day : chosen) days[day] = true;
        return days;
    }

    @Test
    public void everyDayIsTodayUntilItsHourThenTomorrow() {
        assertEquals(at(2026, 12, 23, 4, 30), WakeAlarms.nextClock(4, 30, null, at(2026, 12, 23, 4, 29), CAIRO));
        // At the very moment it rings, the next one is tomorrow's: it is not set twice.
        assertEquals(at(2026, 12, 24, 4, 30), WakeAlarms.nextClock(4, 30, null, at(2026, 12, 23, 4, 30), CAIRO));
        assertEquals(at(2027, 1, 1, 0, 5), WakeAlarms.nextClock(0, 5, null, at(2026, 12, 31, 23, 59), CAIRO));
    }

    @Test
    public void daysOfTheWeekCountFromSundayAndComeRound() {
        // 23 December 2026 is a Wednesday (3).
        assertEquals(at(2026, 12, 25, 9, 0), WakeAlarms.nextClock(9, 0, on(5), at(2026, 12, 23, 12, 0), CAIRO));
        assertEquals(at(2026, 12, 30, 9, 0), WakeAlarms.nextClock(9, 0, on(3), at(2026, 12, 23, 12, 0), CAIRO));
        assertEquals(at(2026, 12, 24, 9, 0), WakeAlarms.nextClock(9, 0, on(1, 4), at(2026, 12, 23, 12, 0), CAIRO));
        assertEquals(-1, WakeAlarms.nextClock(9, 0, new boolean[7], at(2026, 12, 23, 12, 0), CAIRO));
    }

    @Test
    public void onceIsThatHourWhereverThePhoneIsAndNeverAfterIt() {
        long now = at(2026, 12, 23, 12, 0);
        assertEquals(at(2026, 12, 24, 5, 0), WakeAlarms.onDate("2026-12-24", 5, 0, now, CAIRO));
        assertEquals(-1, WakeAlarms.onDate("2026-12-23", 5, 0, now, CAIRO));
        assertEquals(-1, WakeAlarms.onDate("tomorrow", 5, 0, now, CAIRO));
        // Two hours to the west, five in the morning comes two hours later.
        TimeZone west = TimeZone.getTimeZone("Europe/London");
        assertEquals(2 * 3_600_000L, WakeAlarms.onDate("2026-12-24", 5, 0, now, west) - WakeAlarms.onDate("2026-12-24", 5, 0, now, CAIRO));
    }

    @Test
    public void theNightTheClockMovesStillWakesOnce() {
        // Egypt moves its clock at midnight on the last Friday of April: 00:30 does not exist that night.
        long before = at(2027, 4, 29, 23, 0);
        long next = WakeAlarms.nextClock(4, 0, null, before, CAIRO);
        Calendar rung = Calendar.getInstance(CAIRO);
        rung.setTimeInMillis(next);
        assertEquals(4, rung.get(Calendar.HOUR_OF_DAY));
        assertEquals(30, rung.get(Calendar.DAY_OF_MONTH));
    }
}
