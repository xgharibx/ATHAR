package com.athar.adhkar;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Calendar;
import java.util.Date;

/** Which prayers can be recorded at this hour: none before its time, and after midnight the night's Isha still can. */
public class PrayerLogTest {
    private static final String FAJR = "05:12";

    private static Date at(int hour, int minute) {
        Calendar clock = Calendar.getInstance();
        clock.set(2026, Calendar.DECEMBER, 23, hour, minute, 0);
        return clock.getTime();
    }

    @Test
    public void aPrayerComesAtItsMinuteAndNotBefore() {
        assertFalse(PrayerLog.hasCome(FAJR, "14:42", at(14, 41)));
        assertTrue(PrayerLog.hasCome(FAJR, "14:42", at(14, 42)));
        assertTrue(PrayerLog.hasCome(FAJR, FAJR, at(5, 12)));
        assertFalse(PrayerLog.hasCome(FAJR, "18:24", at(5, 12)));
    }

    @Test
    public void betweenMidnightAndFajrTheWholeDayHasCome() {
        for (String time : new String[] { FAJR, "11:53", "14:42", "17:00", "18:24" }) assertTrue(time, PrayerLog.hasCome(FAJR, time, at(1, 30)));
        // In a northern summer the Isha itself is after midnight.
        assertTrue(PrayerLog.hasCome("02:40", "00:20", at(0, 30)));
        assertFalse(PrayerLog.hasCome("02:40", "00:20", at(0, 10)));
        assertFalse(PrayerLog.hasCome("02:40", "00:20", at(15, 0)));
    }

    @Test
    public void aTimeThatIsMissingOrWrongNeverComes() {
        for (String time : new String[] { "", "--:--", "25:00", null }) assertFalse(PrayerLog.hasCome(FAJR, time, at(23, 59)));
        assertEquals(882, PrayerLog.minutes("14:42 (EET)"));
        assertEquals("٢:٤٢", NoorPrayerLogWidgetProvider.clock("14:42"));
        assertEquals("١٢:٠٥", NoorPrayerLogWidgetProvider.clock("00:05"));
    }
}
