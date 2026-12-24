//
//  WatchPrayerLog.swift
//  Which of the day's prayers are recorded, as the iPhone last said, and what
//  was touched here since. Until the iPhone says so, the watch only shows the
//  times. The same as PrayerLog.java on Wear OS.
//

import Foundation

enum WatchPrayerLog {
    /// PrayerLogStore.watchKey on the iPhone.
    static let key = "athar_prayer_log_v1"

    struct Log: Codable {
        var on: Bool
        var day: String
        var done: [String]
    }

    static func load() -> Log? {
        guard let data = WatchPrayer.defaults.string(forKey: key)?.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Log.self, from: data)
    }

    static func save(json: String) {
        WatchPrayer.defaults.set(json, forKey: key)
    }

    /// The day of the prayers, from Fajr to Fajr: after midnight, the Isha is still yesterday's.
    static func day(_ slots: [WatchPrayer.Slot], now: Date) -> String {
        let calendar = Calendar(identifier: .gregorian)
        let beforeDawn = slots.first.map { now < $0.date } ?? false
        let form = DateFormatter()
        form.calendar = calendar
        form.locale = Locale(identifier: "en_US_POSIX")
        form.dateFormat = "yyyy-MM-dd"
        return form.string(from: beforeDawn ? calendar.date(byAdding: .day, value: -1, to: now) ?? now : now)
    }

    /// Whether its time has come in that day. Between midnight and Fajr, all of them have.
    static func hasCome(_ slot: WatchPrayer.Slot, in slots: [WatchPrayer.Slot], now: Date) -> Bool {
        slot.date <= now || (slots.first.map { now < $0.date } ?? false)
    }

    /// Kept here as it was touched, until the iPhone answers with how the day stands.
    static func mark(_ prayer: String, day: String, done: Bool) {
        var log = load() ?? Log(on: true, day: day, done: [])
        if log.day != day { log = Log(on: log.on, day: day, done: []) }
        log.done.removeAll { $0 == prayer }
        if done { log.done.append(prayer) }
        if let data = try? JSONEncoder().encode(log), let json = String(data: data, encoding: .utf8) { save(json: json) }
    }
}
