//
//  WatchPrayer.swift
//  The day's prayer times on the Apple Watch: the same payload the iPhone
//  widgets read (noor_widget_prayer_v2, written by src/lib/prayerWidget.ts),
//  sent over by WatchBridge on the iPhone and kept in the watch's App Group so
//  the watch-face complications (AtharWatchWidgets) read it too.
//
//  Shared by the watch app and its complications.
//

import Foundation

enum WatchPrayer {
    static let group = "group.com.athar.adhkar"
    static let key = "noor_widget_prayer_v2"

    struct Payload: Decodable {
        struct Prayer: Decodable {
            let name: String
            let nameAr: String
            let time: String
        }
        let prayers: [Prayer]
    }

    struct Slot: Identifiable, Hashable {
        let name: String
        let nameAr: String
        let date: Date
        var id: Date { date }
    }

    static var defaults: UserDefaults { UserDefaults(suiteName: group) ?? .standard }

    static func save(json: String) {
        defaults.set(json, forKey: key)
    }

    static var hasTimes: Bool { !(payload()?.prayers.isEmpty ?? true) }

    private static func payload() -> Payload? {
        guard let data = defaults.string(forKey: key)?.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Payload.self, from: data)
    }

    /// The prayers on `day`. The iPhone sends one day at a time; until it sends
    /// the next, the watch keeps the same times, which move by a minute or two
    /// a day.
    static func slots(on day: Date = Date()) -> [Slot] {
        guard let payload = payload() else { return [] }
        return payload.prayers.compactMap { prayer in
            let parts = prayer.time.split(separator: ":").compactMap { Int($0.prefix(2)) }
            guard parts.count >= 2,
                  let date = Calendar.current.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: day)
            else { return nil }
            return Slot(name: prayer.name, nameAr: prayer.nameAr, date: date)
        }
        .sorted { $0.date < $1.date }
    }

    /// The next prayer after `now`; after Isha, tomorrow's Fajr.
    static func next(after now: Date = Date()) -> Slot? {
        if let upcoming = slots(on: now).first(where: { $0.date > now }) { return upcoming }
        guard let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: now) else { return nil }
        return slots(on: tomorrow).first
    }
}
