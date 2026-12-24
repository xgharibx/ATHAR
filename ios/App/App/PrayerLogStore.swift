import Foundation

/**
 * Prayers recorded without opening Athar: by Siri (AskIntents.swift) and from
 * the Apple Watch (WatchBridge.swift). The same as PrayerLog.java on Android.
 *
 * A press joins the queue of «صلّيتُ» (NotificationActionsPlugin), which the app
 * applies the moment it is open, or when it next opens. What is shown is the
 * app's own record of the last two days (src/lib/outsidePrayers.ts) with the
 * presses still in the queue laid over it, so the two can't disagree.
 */
enum PrayerLogStore {
    static let names = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"]
    static let queued = Notification.Name("AtharPrayerQueued")
    /// How the watch finds it in what the iPhone sends (WatchPrayerLog.swift).
    static let watchKey = "athar_prayer_log_v1"
    private static let action = "prayer_set"
    private static let recordKey = "CapacitorStorage.noor_widget_prayer_log_v1"
    private static let timesKey = "CapacitorStorage.noor_widget_prayer_v2"
    private static let queueKey = "athar_notification_actions_v1"
    private static let mostQueued = 50

    private struct Times: Decodable {
        struct Prayer: Decodable {
            let name: String
            let time: String
        }
        let prayers: [Prayer]
    }

    private struct Record: Decodable {
        let on: Bool
        let owner: String
        let days: [String: [String]]
    }

    /// The five prayers of one day, as they stand now.
    struct Board {
        let day: String
        let owner: String
        let times: [String: Int]
        let minute: Int
        var done: Set<String>

        /// Whether a prayer's time has come in the day that began at this Fajr. Between midnight and Fajr, all of them have.
        func hasCome(_ prayer: String) -> Bool {
            guard var at = times[prayer] else { return false }
            let dawn = times["Fajr"] ?? 0
            var now = minute
            // An Isha after midnight belongs to the end of the day.
            if at < dawn { at += 1440 }
            if now < dawn { now += 1440 }
            return now >= at
        }
    }

    private static func read<Value: Decodable>(_ key: String) -> Value? {
        guard let data = UserDefaults.standard.string(forKey: key)?.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Value.self, from: data)
    }

    private static func minutes(_ time: String) -> Int? {
        let parts = time.split(separator: ":").compactMap { Int($0.prefix(2)) }
        guard parts.count >= 2, (0..<24).contains(parts[0]), (0..<60).contains(parts[1]) else { return nil }
        return parts[0] * 60 + parts[1]
    }

    /// Nil until the app has written its record and its times.
    static func board(now: Date = Date()) -> Board? {
        guard let record: Record = read(recordKey), record.on, let saved: Times = read(timesKey), !saved.prayers.isEmpty else { return nil }
        var times: [String: Int] = [:]
        for prayer in saved.prayers where names.contains(prayer.name) { times[prayer.name] = minutes(prayer.time) }
        let calendar = Calendar(identifier: .gregorian)
        let clock = calendar.dateComponents([.hour, .minute], from: now)
        let minute = (clock.hour ?? 0) * 60 + (clock.minute ?? 0)
        // The day of the prayers goes from Fajr to Fajr: after midnight, the Isha is still yesterday's.
        let date = minute < (times["Fajr"] ?? 0) ? calendar.date(byAdding: .day, value: -1, to: now) ?? now : now
        let form = DateFormatter()
        form.calendar = calendar
        form.locale = Locale(identifier: "en_US_POSIX")
        form.dateFormat = "yyyy-MM-dd"
        let day = form.string(from: date)
        var board = Board(day: day, owner: record.owner, times: times, minute: minute, done: Set(record.days[day] ?? []))
        // The presses the app has not heard of yet, the last one of each prayer winning.
        for text in UserDefaults.standard.stringArray(forKey: queueKey) ?? [] {
            guard let data = text.data(using: .utf8),
                  let item = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  item["actionId"] as? String == action,
                  let extra = item["extra"] as? [String: Any],
                  extra["dateISO"] as? String == day,
                  extra["accountOwner"] as? String == record.owner,
                  let prayer = extra["prayerName"] as? String,
                  let done = extra["done"] as? Bool else { continue }
            if done { board.done.insert(prayer) } else { board.done.remove(prayer) }
        }
        return board
    }

    /// Records a prayer, or takes it back. False when there is nothing to do: its time has not come, or it stands so already.
    @discardableResult
    static func set(_ prayer: String, day: String, done: Bool, from: String) -> Bool {
        guard names.contains(prayer), let board = board(), board.day == day, board.hasCome(prayer), board.done.contains(prayer) != done else { return false }
        let now = Date().timeIntervalSince1970 * 1000
        let item: [String: Any] = [
            "id": UUID().uuidString,
            "actionId": action,
            "at": now,
            "extra": ["prayerName": prayer, "dateISO": day, "done": done, "from": from, "at": now, "accountOwner": board.owner] as [String: Any],
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: item), let text = String(data: data, encoding: .utf8) else { return false }
        let queue = (UserDefaults.standard.stringArray(forKey: queueKey) ?? []) + [text]
        UserDefaults.standard.set(Array(queue.suffix(mostQueued)), forKey: queueKey)
        NotificationCenter.default.post(name: queued, object: nil)
        return true
    }

    /// The day as it stands, for the watch: always written in the same order, so that nothing is sent twice.
    static func forWatch() -> String? {
        guard let board = board() else { return nil }
        let done = names.filter { board.done.contains($0) }.map { "\"\($0)\"" }.joined(separator: ",")
        return "{\"on\":true,\"day\":\"\(board.day)\",\"done\":[\(done)]}"
    }
}
